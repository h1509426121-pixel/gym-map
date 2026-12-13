// Easy Pro 统一账户的门面：登录 / 退出 / 读取账户历史 / 设备健康 / 云同步。
//
// 规则（与旧底座一致，不另起一套）：
//   · 一个账户只对应一个本人身份：登录后工作副本就是这个账户的副本，没有训练人选择、没有重复档案；
//   · 本机独立使用模式保留：退出登录后原样回到本机副本；
//   · 账户之间、账户与本机之间不共享副本（lib/easy-account-scope.js）；
//   · 登录后读取该账户的**全部**历史（lib/easy-account-items.js，只读，不写回旧表）；
//   · 新数据的云同步走文档契约（lib/easy-account-doc.js），服务端没部署时如实说「未部署」。

import { createAccountClient, loginMessage } from './easy-account-auth.js'
import { pullAllItems, migrateAccountRows, buildLegacyBackup } from './easy-account-items.js'
import { legacyMovement } from './easy-legacy-moves.js'
import { readAccountHealth, applyAccountHealth, healthReadArgs } from './easy-account-health.js'
import { createDocSync } from './easy-account-sync.js'
import { activeOwner, setActiveOwner, loadAccountState, saveAccountState, dropAccountState, stashLocalState, takeLocalState, dropLocalState } from './easy-account-scope.js'
import { applyMigratedState } from './easy-migrate-import.js'
import { announceIdentityChange, watchIdentityChanges, freezeWrites } from './easy-account-tabs.js'
import { switchDocument } from './easy-doc-replace.js'
import { noteLocalDoc } from './easy-local-profiles.js'

// 账户历史（现有账户表）的读取游标：登录时只拉上次之后的新记录，没有新记录就不重读整份。
// 导出来给「同步详情 / 诊断」显示用（只读）；读写仍然只在这一份里。
export const itemsCursorKey = owner => `easy_account_items_cursor_v1:${owner}`
const legacyCacheKey = owner => `easy_account_legacy_sets_v1:${owner}`
const LEGACY_FRESH_MS = 5 * 60_000
// 缓存行的形状版本：数据首页按旧版口径统计需要 profileId / perSide / 其它运动日期，
// 更早写下的缓存缺这些字段——按「还没读过」处理，重新只读一遍，不拿旧形状充数。
const LEGACY_CACHE_SHAPE = 2
const isDay = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)
const SAVE_FAILED = 'SAVE_FAILED'
// 启动恢复因网络失败后的重试间隔（联网事件会立刻重试，不等这个时间）。
const RESTORE_RETRY_MS = 30000

/**
 * @param {{store: object, storage?: Storage, client?: object, now?: () => number,
 *          freshState: () => object, restartedState: (cur: object) => object}} options
 *   store 是 zustand 的 useStore（用到 getState().S / getState().update / subscribe）；
 *   freshState / restartedState 由调用方从 store 传入，这个模块自己不依赖 store。
 */
export function createEasyAccount({ store, storage = globalThis.localStorage, client = createAccountClient({ storage }), now = () => Date.now(), freshState, restartedState, syncOptions = {} } = {}) {
  if (!store || typeof store.getState !== 'function') throw new Error('store-required')
  if (typeof freshState !== 'function' || typeof restartedState !== 'function') throw new Error('state-factories-required')
  let account = null          // 服务端确认过的账户身份
  let docSync = 'unknown'     // 'unknown' | 'ready' | 'unavailable'
  let docRev = null
  let lastImport = null
  let lastHealth = null
  let lastError = null
  let saveTimer = null
  let saveFailed = false
  let sync = null             // 云同步闭环（lib/easy-account-sync.js）
  // 旧记录（现有账户表）的读取状态：界面靠它区分「正在读取 / 读取失败 / 确实没有记录」。
  // phase: 'idle'（还没读过）| 'reading' | 'ok' | 'failed'
  let history = { phase: 'idle' }
  // 界面订阅：状态一变就通知（账户、读取、同步都要能立刻反映出来，不靠用户碰巧重绘）。
  const listeners = new Set()
  let cached = null

  const state = () => store.getState().S
  // 存不下就如实返回 false：调用方据此拒绝「会丢数据」的动作（退出登录、换身份）。
  const persistAccount = () => {
    if (!account) return true
    const ok = saveAccountState(storage, account.user_id, state())
    saveFailed = !ok
    return ok
  }
  const assertOwner = expected => {
    if (!expected || account !== expected || activeOwner(storage) !== expected.user_id || client.localIdentity() !== expected.user_id) {
      throw Object.assign(new Error('账户已切换，已停止原账户的操作。'), { code: 'SESSION_CHANGED' })
    }
  }
  let legacyRequest = null
  let legacyCache = null
  function legacySnapshot(owner) {
    const key = legacyCacheKey(owner)
    const hit = legacyCache?.key === key ? legacyCache : JSON.parse(storage.getItem(key) || 'null')
    return hit?.key === key && hit?.shape === LEGACY_CACHE_SHAPE && Array.isArray(hit.rows) && Number.isFinite(hit.at) ? hit : null
  }
  function cachedLegacy(expected) {
    if (!expected) return null
    try {
      assertOwner(expected)
      const hit = legacySnapshot(expected.user_id)
      return hit?.profileId === expected.legacy_profile_id ? hit : null
    } catch { return null }
  }
  const snapshotOf = hit => ({ rows: hit.rows, sportDays: Array.isArray(hit.sportDays) ? hit.sportDays : [] })

  function rememberLegacy(expected, pulled) {
    assertOwner(expected)
    const { backup } = buildLegacyBackup(pulled.rows)
    const profileId = expected.legacy_profile_id ?? (backup.profiles.length === 1 ? backup.profiles[0].id : null)
    if ((!profileId || !backup.profiles.some(profile => String(profile.id) === String(profileId))) &&
        (backup.sets.length || backup.profiles.length)) return null
    const names = new Map(backup.movements.map(move => [move.id, move.name]))
    const rows = backup.sets.filter(set => String(set.profileId) === String(profileId)).map(set => ({
      id: set.id,
      profileId: String(set.profileId),
      day: set.day,
      movementId: set.movementId,
      equipmentId: set.equipmentId,
      recordedAt: set.recordedAt,
      rir: set.rir,
      note: /估计|待确认|待核|重量待补/.test(String(set.note || '')) ? '待确认' : undefined,
      name: names.get(set.movementId) || legacyMovement(set.movementId)?.name || set.movementId || '未知动作',
      weight: set.weight,
      reps: set.reps,
      timed: set.movementId === 'preset:plank',
      mode: set.mode,
      setType: set.setType,
      perSide: Boolean(set.perSide),
    }))
    // 旧版统计天数时把「已记录其它运动」的日期也算进去：只留日期，不留内容。
    const sportDays = [...new Set(backup.sports
      .filter(sport => String(sport.profileId) === String(profileId) && isDay(sport.day))
      .map(sport => sport.day))]
    const key = legacyCacheKey(expected.user_id)
    const prior = cachedLegacy(expected)
    if (prior?.seq > pulled.serverSeq) return snapshotOf(prior)
    legacyCache = { key, profileId: expected.legacy_profile_id, rows, sportDays, shape: LEGACY_CACHE_SHAPE, at: now(), seq: pulled.serverSeq }
    try { storage.setItem(key, JSON.stringify(legacyCache)) } catch { /* in-memory cache still works */ }
    return snapshotOf(legacyCache)
  }
  /** 一次账户状态的快照（界面读的就是它）。 */
  const snapshot = () => ({
    signedIn: !!account, account, docSync, docRev, lastImport, lastHealth, lastError, saveFailed, history,
    sync: waitingForNetwork ? { status: 'offline', pending: true } : sync?.status() ?? null,
    owner: activeOwner(storage),
  })
  /** 状态变了：换掉缓存的快照并通知订阅者。 */
  const publish = () => {
    cached = snapshot()
    for (const fn of listeners) { try { fn(cached) } catch { /* a listener must not break the account */ } }
  }
  const startSync = () => {
    const expected = account
    // 先把旧引擎摘掉再停：它停的时候还会发一次「已重置」的状态，不能写到新身份上。
    const old = sync
    sync = null
    old?.stop()
    const engine = createDocSync({
      store, rpc: (name, params) => { assertOwner(expected); return client.rpc(name, params) }, ownerId: account.user_id, now,
      // 会话在同步途中失效：账户层尝试恢复（恢复不了就回本机模式），同步引擎自己不重试。
      // 引擎自己的状态（探测结果、修订号）也要跟着更新：以前只有手动「立即同步」才写回，
      // 页面会一直停在「还没有检测云同步」。
      onChange: s => {
        if (sync !== engine) return
        if (s.available === false) docSync = 'unavailable'
        else if (s.available === true) docSync = 'ready'
        if (s.rev != null) docRev = s.rev
        publish()
        if (s.sessionLost) recoverSession().catch(() => {})
      },
      ...syncOptions,
    })
    sync = engine
    engine.start()
  }
  const stopSync = () => { const old = sync; sync = null; old?.stop() }

  let restoreRetry = null
  let sessionRecovering = false
  let waitingForNetwork = false
  const clearRestoreRetry = () => {
    if (!restoreRetry) return
    try { clearTimeout(restoreRetry.timer) } catch { /* nothing to clear */ }
    try { globalThis.window?.removeEventListener?.('online', restoreRetry.onOnline) } catch { /* nothing to remove */ }
    restoreRetry = null
  }

  /** 同步途中会话失效：先试着恢复会话；恢复不了就把账户副本存好、回到本机模式（不丢数据）。 */
  const recoveries = []
  async function recoverSession() {
    if (sessionRecovering) return
    const expected = account
    sessionRecovering = true
    try {
      // 一分钟内反复失效：不再来回重启引擎，直接回本机模式（数据都在，等用户重新登录）。
      const t = now()
      while (recoveries.length && t - recoveries[0] > 60000) recoveries.shift()
      let acc = null
      try { acc = await client.restore() } catch (e) {
        if (account !== expected || activeOwner(storage) !== expected?.user_id) return
        if (e?.code === 'NETWORK' || e?.status === 0 || e?.status === 429 || e?.status >= 500) {
          stopSync()
          waitingForNetwork = true
          scheduleRestoreRetry(recoverSession)
          return
        }
      }
      if (account !== expected || activeOwner(storage) !== expected?.user_id) return
      waitingForNetwork = false
      clearRestoreRetry()
      if (acc?.user_id !== expected.user_id || recoveries.length >= 2) {
        if (persistAccount()) backToLocal()
        else stopSync()
        return
      }
      recoveries.push(t)
      account = acc
      publish()
      startSync()
    } finally { sessionRecovering = false }
  }

  // 其它标签页切换身份时，这个标签页不能把新身份的文档合并进来：先封住自己的写入，再重新加载
  // （原因与顺序见 easy-account-tabs.js）。只在真正的浏览器存储上监听，测试注入的存储不碰全局。
  let realStorage = false
  try { realStorage = storage === globalThis.localStorage } catch { /* storage is not available here */ }
  if (realStorage && typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    watchIdentityChanges(window, { freeze: freezeWrites, reload: () => window.location.reload() })
  }

  // 整份换掉工作副本由 lib/easy-doc-replace.js 负责（身份切换用 switchDocument，同步合并用 replaceDocument）。

  if (typeof store.subscribe === 'function') {
    store.subscribe(() => {
      if (!account) return
      clearTimeout(saveTimer)
      saveTimer = setTimeout(persistAccount, 800)
    })
  }

  async function importHistory({ force = false } = {}) {
    if (!account) throw new Error('请先登录')
    const expected = account
    assertOwner(expected)
    const owner = account.user_id
    const repairKey = `easy_account_builtin_history_v1:${owner}`
    history = { phase: 'reading', at: now() }
    publish()
    try {
      let cursor = 0
      try { cursor = Number(storage.getItem(itemsCursorKey(owner))) || 0 } catch { cursor = 0 }
      // 上次读过之后云端没有新记录：不重读整份（几年的记录每次登录都重拉一遍没有必要）。
      let repaired = false
      try { repaired = storage.getItem(repairKey) === '1' } catch { /* retry on next launch */ }
      const replay = force || (cursor > 0 && !repaired && !state()?.workouts?.length)
      let pulled = await pullAllItems(client.rpc, owner, { since: replay ? 0 : cursor })
      assertOwner(expected)
      if (!replay && cursor > 0 && pulled.rows.length === 0) {
        lastImport = { ok: true, unchanged: true, at: now() }
        history = { phase: 'ok', unchanged: true, at: now(), counts: lastImport.counts ?? null }
        publish()
        return lastImport
      }
      if (!replay && cursor > 0) pulled = await pullAllItems(client.rpc, owner)
      assertOwner(expected)
      rememberLegacy(expected, pulled)
      const migrated = migrateAccountRows(pulled.rows, { profileId: account.legacy_profile_id, now: now() })
      if (!migrated.state) {
        lastImport = { ok: false, reason: migrated.report.reason, counts: migrated.counts }
        // 读到了记录、但认不出是这个人的档案：这不是「没有记录」，界面必须照实说。
        history = { phase: 'failed', reason: migrated.report.reason, counts: migrated.counts, at: now() }
        publish()
        return lastImport
      }
      let applied = null
      store.getState().update(S => { applied = applyMigratedState(S, migrated.state, { now: now() }); Object.assign(S, applied.patch) }, false)
      if (!persistAccount()) throw Object.assign(new Error('历史已读取，但设备空间不足，尚未保存副本。'), { code: SAVE_FAILED })
      try { storage.setItem(itemsCursorKey(owner), String(pulled.serverSeq)) } catch { /* 存不下游标：下次登录重读整份，不会丢数据 */ }
      try { storage.setItem(repairKey, '1') } catch { /* 已有训练记录时不触发重读 */ }
      lastImport = { ok: true, counts: migrated.counts, report: migrated.report, added: applied.added, skipped: applied.skipped, at: now() }
      history = { phase: 'ok', at: now(), counts: migrated.counts, added: applied.added, skipped: applied.skipped, report: migrated.report }
      publish()
      return lastImport
    } catch (e) {
      // 读取失败：界面要显示「没读到」和原因，而不是让用户看着空历史猜。
      if (account === expected) { history = { phase: 'failed', reason: 'import-failed', error: loginMessage(e), at: now() }; publish() }
      throw e
    }
  }

  /**
   * 读这个账户的原始旧记录（训练组 + 已记录其它运动的日期）。
   * 刚读过（缓存还新鲜）就直接用缓存；同一账户并发只拉一次；换号 / 退出后旧请求不再写入。
   */
  async function readLegacySnapshot({ force = false } = {}) {
    const expected = account
    if (!expected) throw new Error('请先登录')
    assertOwner(expected)
    const hit = cachedLegacy(expected)
    if (!force && hit && now() >= hit.at && now() - hit.at < LEGACY_FRESH_MS) return snapshotOf(hit)
    if (legacyRequest?.expected === expected) return legacyRequest.promise
    const request = pullAllItems(client.rpc, expected.user_id).then(pulled => {
      const snapshot = rememberLegacy(expected, pulled)
      if (!snapshot) throw new Error('无法确认旧训练档案归属')
      return snapshot
    }).finally(() => {
      if (legacyRequest?.promise === request) legacyRequest = null
    })
    legacyRequest = { expected, promise: request }
    return request
  }

  /**
   * 这台设备还没成功读过这个账户的历史（没有读取游标）时读一次。
   * 启动恢复会话后调用：上次登录时读取失败、或换了设备登录过的人，不会一直停在空历史。
   */
  async function ensureHistory() {
    if (!account || history.phase === 'reading') return null
    let cursor = 0
    try { cursor = Number(storage.getItem(itemsCursorKey(account.user_id))) || 0 } catch { cursor = 0 }
    if (cursor > 0) {
      try {
        if (state()?.workouts?.length || storage.getItem(`easy_account_builtin_history_v1:${account.user_id}`) === '1') return null
      } catch { /* 仍可试读 */ }
    }
    try { return await importHistory() } catch { return null }
  }

  async function syncHealth() {
    if (!account) throw new Error('请先登录')
    const expected = account
    assertOwner(expected)
    const r = await readAccountHealth(client.rpc, healthReadArgs())
    assertOwner(expected)
    if (r.binding !== 'bound') { lastHealth = { binding: 'unbound', at: now() }; publish(); return lastHealth }
    let out = null
    store.getState().update(S => { out = applyAccountHealth(S, r.payload, { now: now() }) }, false)
    persistAccount()
    lastHealth = { binding: 'bound', out, lastSyncAt: r.lastSyncAt, at: now() }
    publish()
    return lastHealth
  }

  /** 立刻同步一次。返回 { available, rev, pulled, pushed, conflict, offline, error }。 */
  async function syncDocument() {
    if (!account) throw new Error('请先登录')
    if (waitingForNetwork) {
      await recoverSession()
      if (!sync) return waitingForNetwork ? { offline: true } : { error: 'session' }
    }
    if (!sync) startSync()
    // 同步途中会话失效可能已经把引擎停掉（回到本机模式）：先抓住这次的引擎，结束后不再假设它还在。
    const engine = sync
    const out = await engine.syncNow()
    if (sync === engine) {
      const s = engine.status()
      docSync = s.available === false ? 'unavailable' : s.available === true ? 'ready' : 'unknown'
      docRev = s.rev
      publish()
    }
    return out
  }

  function activate(acc) {
    const hadOwner = activeOwner(storage)
    // 换身份前把当前账户的副本存好；存不下就拒绝切换（否则这份账户数据会被下一份文档盖掉）。
    if (account && !persistAccount()) throw Object.assign(new Error('这台设备的存储空间不够，当前账户的副本没能存下来。为避免丢失数据，先不切换身份。'), { code: SAVE_FAILED })
    if (!hadOwner && !stashLocalState(storage, state())) throw Object.assign(new Error('设备空间不足，无法保存本机副本，暂不切换账户。'), { code: SAVE_FAILED })
    clearRestoreRetry()
    waitingForNetwork = false
    recoveries.length = 0
    account = acc
    setActiveOwner(storage, acc.user_id)
    announceIdentityChange(storage)
    const saved = loadAccountState(storage, acc.user_id)
    if (!saved) {
      try { storage.removeItem(itemsCursorKey(acc.user_id)) } catch { /* 存储不可用 */ }
    }
    switchDocument(store, saved || freshState(), storage)
    docSync = 'unknown'; docRev = null; lastImport = null; lastHealth = null; history = { phase: 'idle' }
    publish()
    startSync()
  }

  /** 回到本机模式：有本机副本就原样放回去，没有就开一份干净的本机副本（账户数据不会留在里面）。 */
  function backToLocal() {
    stopSync()
    clearRestoreRetry()
    waitingForNetwork = false
    const local = takeLocalState(storage)
    setActiveOwner(storage, null)
    dropLocalState(storage)
    account = null; docRev = null; lastImport = null; lastHealth = null; history = { phase: 'idle' }
    announceIdentityChange(storage)
    switchDocument(store, local || restartedState(state()), storage)
    // 放回来的这份就是当前本机档案的文档（lib/easy-local-profiles.js）：把归属记上，
    // 免得启动恢复把它当成一次没做完的档案切换。
    noteLocalDoc(storage)
    publish()
  }

  /** 启动恢复的网络重试：过一会儿或联网时再试一次；期间不清数据、不回本机。 */
  function scheduleRestoreRetry(retry = restoreAccount) {
    if (restoreRetry || !activeOwner(storage)) return
    const onOnline = () => { clearRestoreRetry(); retry().catch(() => {}) }
    const timer = setTimeout(onOnline, RESTORE_RETRY_MS)
    try { timer?.unref?.() } catch { /* browser timers have no unref */ }
    restoreRetry = { timer, onOnline }
    try { globalThis.window?.addEventListener?.('online', onOnline) } catch { /* no window: 只靠定时器 */ }
  }

  /** 启动时恢复会话：会话有效就保持账户模式并开始同步；会话失效回到本机模式；网络失败稍后重试。 */
  async function restoreAccount() {
    const owner = activeOwner(storage)
    if (!owner || owner !== client.localIdentity()) { if (owner) backToLocal(); return null }
    try {
      const acc = await client.restore()
      if (activeOwner(storage) !== owner) return null
      clearRestoreRetry()
      if (acc?.user_id !== owner) { backToLocal(); return null }
      account = acc
      // 这台设备以前成功读过这个账户的历史（留有游标）：旧记录已经在这份副本里。
      // 没有游标就是还没读成功，交给 ensureHistory() 再读一次，界面显示「正在读取」。
      let cursor = 0
      try { cursor = Number(storage.getItem(itemsCursorKey(owner))) || 0 } catch { cursor = 0 }
      history = cursor > 0 ? { phase: 'ok', restored: true, at: now() } : { phase: 'idle' }
      publish()
      startSync()
      return acc
    } catch (e) {
      lastError = loginMessage(e)
      scheduleRestoreRetry()
      publish()
      return null
    }
  }

  const guard = fn => async (...args) => {
    lastError = null
    try { return await fn(...args) }
    catch (e) { lastError = loginMessage(e); throw e }
    finally { publish() }
  }

  return Object.freeze({
    /** 当前状态（每次调用都是一份新的快照；界面请用 subscribe + snapshot）。 */
    status: snapshot,
    /** 订阅状态变化；返回取消订阅的函数。 */
    subscribe: fn => { listeners.add(fn); return () => { listeners.delete(fn) } },
    /** 给 useSyncExternalStore 用的缓存快照：只有状态变了才会换对象。 */
    snapshot: () => cached ?? (cached = snapshot()),
    /** 当前登录账户的 id（没登录就是 null）。搭子与代记记录按它归属。 */
    ownerId: () => account?.user_id ?? null,
    /** 带身份调用一个已部署 / staged 的 RPC（搭子关系与代记记录用）。没登录直接拒绝。 */
    rpc: (name, params = {}) => { if (!account) throw new Error('请先登录'); return client.rpc(name, params) },
    importHistory: guard(importHistory),
    cachedLegacySets: () => cachedLegacy(account)?.rows ?? null,
    /** 这个账户已经读到的旧记录（原始训练组 + 已记录其它运动的日期）；没读过就是 null。 */
    cachedLegacySnapshot: () => { const hit = cachedLegacy(account); return hit ? snapshotOf(hit) : null },
    // Preview only the device's last confirmed scope while the same local session is restoring.
    // Record details and network operations still require the confirmed account.
    previewLegacyRecovery() {
      try {
        const owner = activeOwner(storage)
        if (account || !owner || client.localIdentity() !== owner) return null
        return legacySnapshot(owner)?.rows.map(({ id, day, movementId, equipmentId, recordedAt, rir, note, reps, setType, name }) =>
          ({ id, day, movementId, equipmentId, recordedAt, rir, note, reps, setType, name })) ?? null
      } catch { return null }
    },
    /** 读这个账户的原始旧记录（训练组 + 其它运动日期）。刚读过就先用缓存；同一账户并发只拉一次。 */
    readLegacySnapshot,
    async readLegacySets({ force = false } = {}) {
      return (await readLegacySnapshot({ force })).rows
    },
    ensureHistory,
    syncHealth: guard(syncHealth),
    syncDocument: guard(syncDocument),
    changePassword: guard(async password => { await client.changePassword(password) }),
    /** 按数字账号邀请搭子时用：把对方的账号解析成登录邮箱（不展示给用户，只交给服务端查找）。 */
    resolveAccountEmail: guard(async accountNumber => client.resolveAccountEmail(accountNumber)),
    /** 启动时恢复会话（见 restoreAccount）。 */
    restore: restoreAccount,
    login: guard(async (number, password) => {
      const acc = await client.login(number, password)
      activate(acc)
      let imported = null
      try { imported = await importHistory() }
      catch (e) { imported = { ok: false, reason: 'import-failed', error: loginMessage(e) } }
      return { account: acc, imported }
    }),
    register: guard(async (number, password) => {
      const acc = await client.register(number, password)
      activate(acc)
      return { account: acc, imported: null }
    }),
    /**
     * 退出登录，回到本机模式。`forget` 为真时连这个账户在这台设备上的副本一起删掉
     * （共享设备、转让手机前用）：这台设备上还没同步到云端的数据会一起消失，调用方必须先说清楚。
     */
    logout: guard(async ({ forget = false } = {}) => {
      // 退出前必须把账户副本存下来；存不下就拒绝退出（`forget` 是用户明确放弃这份本机副本的出口）。
      if (account && !forget && !persistAccount()) throw Object.assign(new Error('这台设备的存储空间不够，账户副本没能存下来。为避免丢失数据，先不退出登录。'), { code: SAVE_FAILED })
      await client.logout()
      if (forget && account) {
        dropAccountState(storage, account.user_id)
        if (legacyCache?.key === legacyCacheKey(account.user_id)) legacyCache = null
        try { storage.removeItem(legacyCacheKey(account.user_id)) } catch { /* no cached history */ }
        try { storage.removeItem(itemsCursorKey(account.user_id)) } catch { /* 激活时还会检查副本 */ }
      }
      backToLocal()
      return { forgot: !!forget }
    }),
  })
}
