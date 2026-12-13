// 统一账户的云同步闭环：改动 → 自动同步；离线 → 挂起；恢复联网 → 补推；冲突 → 拉回合并再推。
//
// 规则：
//   · 只有一套同步：账户的文档契约（lib/easy-account-doc.js）。上游自托管服务器的同步不在本产品里。
//   · 每次同步先拉再决定推不推：合并之后如果和云端的内容一样，就不上传（只接收别的设备的改动时
//     不推）；云端还没有文档、或合并结果里有云端没有的内容，才推。
//   · 基线修订不符（409）不覆盖：再拉一次、按同一套字段级规则合并、再推；连续三次都撞上就停在
//     「冲突」，按退避重试，不无限紧循环。
//   · 网络失败 / 离线：状态如实为「离线」，改动留在本机，按退避重试，联网事件立即补推。
//   · 会话失效不重试（重试也没用），交给账户层处理。
//   · 服务端没部署文档同步：状态为「未部署」，不重试、不假装同步过。
//   · 进行中的训练（`active`）不上传：它是这台设备正在做的事，别的设备拿到会以为自己在训练。

import { probeDocumentSync, pullDocument, pushDocument, mergeDocuments } from './easy-account-doc.js'
import { replaceDocument } from './easy-doc-replace.js'

export const SYNC_DEBOUNCE_MS = 2500
export const SYNC_BACKOFF_MS = [5000, 15000, 45000, 120000, 300000]
// 页面重新可见时最多多久拉一次（别的设备可能刚改过）。
const VISIBLE_PULL_MS = 60000
// 比较「内容」时不算的字段：改动时刻与修订号说的是何时，不是改了什么；进行中的训练不同步。
const VOLATILE = new Set(['_ts', '_rev', 'active'])

const canon = v => {
  if (Array.isArray(v)) return v.map(canon)
  if (!v || typeof v !== 'object') return v
  const out = {}
  for (const k of Object.keys(v).sort()) out[k] = canon(v[k])
  return out
}
/** 内容的规范文本：键序无关、排除只表示「何时」的字段。合并会重排键，原始 JSON 比较会误判成有改动。 */
const contentOf = S => {
  const out = {}
  for (const k of Object.keys(S || {}).sort()) if (!VOLATILE.has(k)) out[k] = canon(S[k])
  return JSON.stringify(out)
}

/** 同步状态 → 一句给用户看的话（数据页与账户页共用，不各写一份）。 */
export function syncStatusText(sync, docSync) {
  if (docSync === 'unavailable') return { text: '服务器尚未部署云同步：新数据先保存在这台设备', tone: 'warn' }
  if (!sync) return { text: '还没有检测云同步', tone: null }
  switch (sync.status) {
    case 'syncing': return { text: '正在与云端同步…', tone: null }
    case 'pending': return { text: '有改动等待同步', tone: null }
    case 'offline': return { text: '当前离线，改动保存在这台设备，联网后自动同步', tone: 'warn' }
    case 'conflict': return { text: '云端一直在被另一台设备修改，稍后自动重试', tone: 'warn' }
    case 'error': return { text: sync.lastError || '同步失败，改动仍在这台设备上', tone: 'warn' }
    case 'synced': return { text: sync.rev != null ? `数据已与云端同步 · 修订 ${sync.rev}` : '数据已与云端同步', tone: 'done' }
    default: return { text: '还没有检测云同步', tone: null }
  }
}

/**
 * 云同步的四句话状态：已同步 / 同步中 / 失败待重试 / 尚未连接。
 * 界面上只给这一种明确状态（账户页首屏、设置首页那一行）；要说清楚原因时再用 syncStatusText。
 */
export function syncStateLabel(sync, docSync) {
  if (docSync === 'unavailable' || !sync) return '尚未连接'
  switch (sync.status) {
    case 'synced': return '已同步'
    case 'syncing':
    case 'pending': return '同步中'
    case 'offline':
    case 'conflict':
    case 'error': return '失败待重试'
    default: return '尚未连接'
  }
}

/**
 * @param {{store: object, rpc: Function, ownerId: string, now?: () => number, events?: object|null,
 *          timers?: object, onChange?: (s: object) => void, merge?: Function, replace?: Function,
 *          debounceMs?: number, backoffMs?: number[]}} options
 */
export function createDocSync({ store, rpc, ownerId, now = () => Date.now(), events = typeof window !== 'undefined' ? window : null, timers = globalThis, onChange = () => {}, merge = mergeDocuments, replace = replaceDocument, debounceMs = SYNC_DEBOUNCE_MS, backoffMs = SYNC_BACKOFF_MS }) {
  let status = 'idle'        // idle | syncing | synced | pending | offline | conflict | error | unavailable
  let rev = null
  let lastSyncedAt = null
  let lastError = null
  let available = null       // null = 还没探测
  let sessionLost = false    // 最近一次失败是会话失效（账户层据此尝试恢复或回本机）
  let attempts = 0
  let generation = 0
  let running = null
  let again = false
  let debounce = null
  let retry = null
  let unsubscribe = null
  let started = false
  let lastContent = null
  let lastPullAt = 0

  const snapshot = () => ({ status, rev, lastSyncedAt, lastError, available, sessionLost, pending: status === 'pending' || status === 'offline' || status === 'conflict' || status === 'error' })
  const emit = () => { try { onChange(snapshot()) } catch { /* a listener must not break the loop */ } }
  const set = next => { if (status !== next) { status = next; emit() } }
  const online = () => !(events?.navigator && events.navigator.onLine === false)

  const clearTimers = () => {
    if (debounce) { timers.clearTimeout(debounce); debounce = null }
    if (retry) { timers.clearTimeout(retry); retry = null }
  }

  function scheduleRetry() {
    if (retry || !started) return
    const wait = backoffMs[Math.min(attempts, backoffMs.length - 1)]
    attempts += 1
    retry = timers.setTimeout(() => { retry = null; run().catch(() => {}) }, wait)
  }

  function finish(confirmed) {
    attempts = 0
    lastError = null
    sessionLost = false
    lastSyncedAt = now()
    lastContent = confirmed
    if (lastContent !== contentOf(store.getState().S)) {
      set('pending')
      schedule(0)
    } else set('synced')
  }

  async function run() {
    if (running) { again = true; return running }
    const epoch = generation
    const cancelled = { cancelled: true }
    const send = (name, params) => {
      if (generation !== epoch) throw new Error('同步已停止')
      return rpc(name, params)
    }
    // 先登记任务，再检查是否离线。同步返回的分支也必须能在 finally 清掉 running。
    running = Promise.resolve().then(async () => {
      if (generation !== epoch) return cancelled
      try {
        if (!online()) { set('offline'); return { available: available !== false, offline: true } }
        if (available === null) {
          const ready = await probeDocumentSync(send)
          if (generation !== epoch) return cancelled
          available = ready
        }
        if (!available) { set('unavailable'); return { available: false } }
        set('syncing')
        let pulled = false
        for (let i = 0; i < 3; i++) {
          const remote = await pullDocument(send, ownerId)
          if (generation !== epoch) return cancelled
          lastPullAt = now()
          const before = store.getState().S
          if (remote.state) {
            const next = merge(before, remote.state)
            // 进行中的训练是这台设备的事：合并结果里保留本机的那一份。
            if (before.active !== undefined) next.active = before.active; else delete next.active
            if (contentOf(next) !== contentOf(before)) { replace(store, next); pulled = true }
          }
          const current = store.getState().S
          // 合并结果和云端一样：不推（云端已经有了）。
          const confirmed = contentOf(current)
          if (remote.state && confirmed === contentOf(remote.state)) { rev = remote.rev; finish(confirmed); return { available: true, rev, pulled, pushed: false } }
          const payload = { ...current }
          delete payload.active
          const out = await pushDocument(send, ownerId, { baseRev: remote.rev, state: payload })
          if (generation !== epoch) return cancelled
          if (out.ok) { rev = out.rev; finish(confirmed); return { available: true, rev, pulled, pushed: true } }
        }
        lastError = '云端一直在被另一台设备修改，这次没有同步成功。'
        set('conflict')
        scheduleRetry()
        return { available: true, conflict: true }
      } catch (e) {
        if (generation !== epoch) return cancelled
        lastError = String(e?.message || e)
        if (e?.code === 'SESSION_REQUIRED' || e?.status === 401 || e?.code === 'SESSION_CHANGED') {
          // 会话失效：重试也没用，交给账户层（尝试恢复；恢复不了就回到本机模式）。
          sessionLost = true
          set('error')
          return { available: true, error: 'session' }
        }
        sessionLost = false
        if (e?.code === 'NETWORK' || e?.status === 0) set('offline')
        else set('error')
        scheduleRetry()
        return { available: true, error: lastError }
      } finally {
        if (generation === epoch) {
          running = null
          if (again) { again = false; schedule(0) }
        }
      }
    })
    return running
  }

  function check() {
    if (lastContent && contentOf(store.getState().S) === lastContent) return
    set('pending')
    run().catch(() => {})
  }

  function schedule(ms = debounceMs) {
    if (!started) return
    if (debounce) timers.clearTimeout(debounce)
    debounce = timers.setTimeout(() => { debounce = null; check() }, ms)
  }

  const onOnline = () => { if (!started) return; attempts = 0; clearTimers(); run().catch(() => {}) }
  const onOffline = () => { if (started) set('offline') }
  const onVisible = () => {
    if (!started || events?.document?.visibilityState !== 'visible') return
    if (now() - lastPullAt < VISIBLE_PULL_MS) return
    run().catch(() => {})
  }

  return Object.freeze({
    status: snapshot,
    /** 立刻同步一次（同一时刻只有一次在跑；跑的时候又来一次，结束后补一次）。 */
    syncNow: () => run(),
    /** 开始：订阅改动、监听联网与页面可见，并立刻同步一次。返回这一次同步的结果。 */
    start() {
      if (started) return running ?? Promise.resolve(null)
      started = true
      if (typeof store.subscribe === 'function') unsubscribe = store.subscribe(() => schedule())
      if (events?.addEventListener) {
        events.addEventListener('online', onOnline)
        events.addEventListener('offline', onOffline)
        events.document?.addEventListener?.('visibilitychange', onVisible)
      }
      return run().catch(() => null)
    },
    stop() {
      if (!started) return
      generation++
      running = null; again = false
      started = false
      clearTimers()
      unsubscribe?.(); unsubscribe = null
      if (events?.removeEventListener) {
        events.removeEventListener('online', onOnline)
        events.removeEventListener('offline', onOffline)
        events.document?.removeEventListener?.('visibilitychange', onVisible)
      }
      status = 'idle'; rev = null; lastSyncedAt = null; lastError = null; available = null; sessionLost = false; attempts = 0; lastContent = null
      emit()
    },
  })
}
