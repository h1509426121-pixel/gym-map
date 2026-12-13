// Easy Pro 统一账户的门面：登录 / 退出 / 读取账户历史 / 设备健康 / 云同步。
//
// 规则（与旧底座一致，不另起一套）：
//   · 一个账户只对应一个本人身份：登录后工作副本就是这个账户的副本，没有训练人选择、没有重复档案；
//   · 本机独立使用模式保留：退出登录后原样回到本机副本；
//   · 账户之间、账户与本机之间不共享副本（lib/easy-account-scope.js）；
//   · 登录后读取该账户的**全部**历史（lib/easy-account-items.js，只读，不写回旧表）；
//   · 新数据的云同步走文档契约（lib/easy-account-doc.js），服务端没部署时如实说「未部署」。

import { createAccountClient, loginMessage } from './easy-account-auth.js'
import { pullAllItems, migrateAccountRows } from './easy-account-items.js'
import { readAccountHealth, applyAccountHealth, healthReadArgs } from './easy-account-health.js'
import { createDocSync } from './easy-account-sync.js'
import { activeOwner, setActiveOwner, loadAccountState, saveAccountState, dropAccountState, stashLocalState, takeLocalState, dropLocalState } from './easy-account-scope.js'
import { applyMigratedState } from './easy-migrate-import.js'
import { announceIdentityChange, watchIdentityChanges, freezeWrites } from './easy-account-tabs.js'
import { switchDocument } from './easy-doc-replace.js'
import { noteLocalDoc } from './easy-local-profiles.js'

// 账户历史（现有账户表）的读取游标：登录时只拉上次之后的新记录，没有新记录就不重读整份。
const itemsCursorKey = owner => `easy_account_items_cursor_v1:${owner}`
// 这台设备是否成功读过这个账户的历史（游标只在读成功并存下副本之后才写）。
const hasReadHistory = (storage, owner) => { try { return Number(storage.getItem(itemsCursorKey(owner))) > 0 } catch { return false } }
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
  let reading = false         // 账户云端历史正在读取（页面据此显示「读取中」）
  let lastError = null
  let saveTimer = null
  let saveFailed = false
  let sync = null             // 云同步闭环（lib/easy-account-sync.js）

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
  const startSync = () => {
    const expected = account
    sync?.stop()
    sync = createDocSync({
      store, rpc: (name, params) => { assertOwner(expected); return client.rpc(name, params) }, ownerId: account.user_id, now,
      // 会话在同步途中失效：账户层尝试恢复（恢复不了就回本机模式），同步引擎自己不重试。
      onChange: s => { if (s.sessionLost) recoverSession().catch(() => {}) },
      ...syncOptions,
    })
    sync.start()
  }
  const stopSync = () => { sync?.stop(); sync = null }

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
    reading = true
    try {
      let cursor = 0
      try { cursor = Number(storage.getItem(itemsCursorKey(owner))) || 0 } catch { cursor = 0 }
      // 上次读过之后云端没有新记录：不重读整份（几年的记录每次登录都重拉一遍没有必要）。
      let pulled = await pullAllItems(client.rpc, owner, { since: cursor })
      assertOwner(expected)
      if (!force && cursor > 0 && pulled.rows.length === 0) {
        lastImport = { ok: true, unchanged: true, at: now() }
        return lastImport
      }
      if (cursor > 0) pulled = await pullAllItems(client.rpc, owner)
      assertOwner(expected)
      const migrated = migrateAccountRows(pulled.rows, { profileId: account.legacy_profile_id, now: now() })
      if (!migrated.state) {
        lastImport = { ok: false, reason: migrated.report.reason, counts: migrated.counts, at: now() }
        return lastImport
      }
      let applied = null
      store.getState().update(S => { applied = applyMigratedState(S, migrated.state, { now: now() }); Object.assign(S, applied.patch) }, false)
      if (!persistAccount()) throw Object.assign(new Error('历史已读取，但设备空间不足，尚未保存副本。'), { code: SAVE_FAILED })
      try { storage.setItem(itemsCursorKey(owner), String(pulled.serverSeq)) } catch { /* 存不下游标：下次登录重读整份，不会丢数据 */ }
      lastImport = { ok: true, counts: migrated.counts, report: migrated.report, added: applied.added, skipped: applied.skipped, at: now() }
      return lastImport
    } catch (e) {
      // 读取失败要留痕：页面据此区分「读取失败」和「确实为空」，并给出重新读取的下一步。
      // 身份已经换掉时不算这个账户的失败（新身份自己的状态保持空白）。
      if (account === expected) lastImport = { ok: false, reason: 'import-failed', error: loginMessage(e), at: now() }
      throw e
    } finally {
      reading = false
    }
  }

  async function syncHealth() {
    if (!account) throw new Error('请先登录')
    const expected = account
    assertOwner(expected)
    const r = await readAccountHealth(client.rpc, healthReadArgs())
    assertOwner(expected)
    if (r.binding !== 'bound') { lastHealth = { binding: 'unbound', at: now() }; return lastHealth }
    let out = null
    store.getState().update(S => { out = applyAccountHealth(S, r.payload, { now: now() }) }, false)
    persistAccount()
    lastHealth = { binding: 'bound', out, lastSyncAt: r.lastSyncAt, at: now() }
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
    docSync = 'unknown'; docRev = null; lastImport = null; lastHealth = null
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
    account = null; docRev = null; lastImport = null; lastHealth = null
    announceIdentityChange(storage)
    switchDocument(store, local || restartedState(state()), storage)
    // 放回来的这份就是当前本机档案的文档（lib/easy-local-profiles.js）：把归属记上，
    // 免得启动恢复把它当成一次没做完的档案切换。
    noteLocalDoc(storage)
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
      startSync()
      return acc
    } catch (e) {
      lastError = loginMessage(e)
      scheduleRestoreRetry()
      return null
    }
  }

  const guard = fn => async (...args) => {
    lastError = null
    try { return await fn(...args) }
    catch (e) { lastError = loginMessage(e); throw e }
  }

  return Object.freeze({
    status: () => ({ signedIn: !!account, account, docSync, docRev, lastImport, lastHealth, lastError, reading, historyRead: !!account && hasReadHistory(storage, account.user_id), saveFailed, sync: waitingForNetwork ? { status: 'offline', pending: true } : sync?.status() ?? null, owner: activeOwner(storage) }),
    /** 当前登录账户的 id（没登录就是 null）。搭子与代记记录按它归属。 */
    ownerId: () => account?.user_id ?? null,
    /** 带身份调用一个已部署 / staged 的 RPC（搭子关系与代记记录用）。没登录直接拒绝。 */
    rpc: (name, params = {}) => { if (!account) throw new Error('请先登录'); return client.rpc(name, params) },
    importHistory: guard(importHistory),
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
      catch (e) { imported = lastImport || { ok: false, reason: 'import-failed', error: loginMessage(e) } }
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
        try { storage.removeItem(itemsCursorKey(account.user_id)) } catch { /* 激活时还会检查副本 */ }
      }
      backToLocal()
      return { forgot: !!forget }
    }),
  })
}
