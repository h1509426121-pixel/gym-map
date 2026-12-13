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
import { probeDocumentSync, pullDocument, pushDocument, mergeDocuments } from './easy-account-doc.js'
import { activeOwner, setActiveOwner, loadAccountState, saveAccountState, dropAccountState, stashLocalState, takeLocalState, dropLocalState } from './easy-account-scope.js'
import { applyMigratedState } from './easy-migrate-import.js'
import { announceIdentityChange, watchIdentityChanges, freezeWrites } from './easy-account-tabs.js'
import { replaceDocument, switchDocument } from './easy-doc-replace.js'
import { noteLocalDoc } from './easy-local-profiles.js'

/**
 * @param {{store: object, storage?: Storage, client?: object, now?: () => number,
 *          freshState: () => object, restartedState: (cur: object) => object}} options
 *   store 是 zustand 的 useStore（用到 getState().S / getState().update / subscribe）；
 *   freshState / restartedState 由调用方从 store 传入，这个模块自己不依赖 store。
 */
export function createEasyAccount({ store, storage = globalThis.localStorage, client = createAccountClient({ storage }), now = () => Date.now(), freshState, restartedState } = {}) {
  if (!store || typeof store.getState !== 'function') throw new Error('store-required')
  if (typeof freshState !== 'function' || typeof restartedState !== 'function') throw new Error('state-factories-required')
  let account = null          // 服务端确认过的账户身份
  let docSync = 'unknown'     // 'unknown' | 'ready' | 'unavailable'
  let docRev = null
  let lastImport = null
  let lastHealth = null
  let lastError = null
  let saveTimer = null

  const state = () => store.getState().S
  const persistAccount = () => { if (account) saveAccountState(storage, account.user_id, state()) }

  // 其它标签页切换身份时，这个标签页不能把新身份的文档合并进来：先封住自己的写入，再重新加载
  // （原因与顺序见 easy-account-tabs.js）。只在真正的浏览器存储上监听，测试注入的存储不碰全局。
  let realStorage = false
  try { realStorage = storage === globalThis.localStorage } catch { /* storage is not available here */ }
  if (realStorage && typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    watchIdentityChanges(window, { freeze: freezeWrites, reload: () => window.location.reload() })
  }

  // 整份换掉工作副本（lib/easy-doc-replace.js）：被拿掉的记录会进回收站，所以换完把回收站
  // 与冲突版本恢复成目标副本自己的内容。
  const replaceState = next => replaceDocument(store, next)

  if (typeof store.subscribe === 'function') {
    store.subscribe(() => {
      if (!account) return
      clearTimeout(saveTimer)
      saveTimer = setTimeout(persistAccount, 800)
    })
  }

  async function importHistory() {
    if (!account) throw new Error('请先登录')
    const { rows } = await pullAllItems(client.rpc, account.user_id)
    const migrated = migrateAccountRows(rows, { profileId: account.legacy_profile_id, now: now() })
    if (!migrated.state) {
      lastImport = { ok: false, reason: migrated.report.reason, counts: migrated.counts }
      return lastImport
    }
    let applied = null
    store.getState().update(S => { applied = applyMigratedState(S, migrated.state, { now: now() }); Object.assign(S, applied.patch) }, false)
    persistAccount()
    lastImport = { ok: true, counts: migrated.counts, report: migrated.report, added: applied.added, skipped: applied.skipped, at: now() }
    return lastImport
  }

  async function syncHealth() {
    if (!account) throw new Error('请先登录')
    const r = await readAccountHealth(client.rpc, healthReadArgs())
    if (r.binding !== 'bound') { lastHealth = { binding: 'unbound', at: now() }; return lastHealth }
    let out = null
    store.getState().update(S => { out = applyAccountHealth(S, r.payload, { now: now() }) }, false)
    persistAccount()
    lastHealth = { binding: 'bound', out, lastSyncAt: r.lastSyncAt, at: now() }
    return lastHealth
  }

  async function syncDocument() {
    if (!account) throw new Error('请先登录')
    if (docSync === 'unknown') docSync = (await probeDocumentSync(client.rpc)) ? 'ready' : 'unavailable'
    if (docSync !== 'ready') return { available: false }
    // 推的时候云端已经变了：再拉一次、按同一套规则合并、再推；连续三次都撞上就如实报告冲突。
    for (let attempt = 0; attempt < 3; attempt++) {
      const remote = await pullDocument(client.rpc, account.user_id)
      if (remote.state) replaceState(mergeDocuments(state(), remote.state))
      const pushed = await pushDocument(client.rpc, account.user_id, { baseRev: remote.rev, state: state() })
      if (pushed.ok) { docRev = pushed.rev; persistAccount(); return { available: true, rev: docRev } }
    }
    return { available: true, conflict: true }
  }

  function activate(acc) {
    const hadOwner = activeOwner(storage)
    if (!hadOwner) stashLocalState(storage, state())
    account = acc
    setActiveOwner(storage, acc.user_id)
    announceIdentityChange(storage)
    switchDocument(store, loadAccountState(storage, acc.user_id) || freshState(), storage)
    docSync = 'unknown'; docRev = null; lastImport = null; lastHealth = null
  }

  /** 回到本机模式：有本机副本就原样放回去，没有就开一份干净的本机副本（账户数据不会留在里面）。 */
  function backToLocal() {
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

  const guard = fn => async (...args) => {
    lastError = null
    try { return await fn(...args) }
    catch (e) { lastError = loginMessage(e); throw e }
  }

  return Object.freeze({
    status: () => ({ signedIn: !!account, account, docSync, docRev, lastImport, lastHealth, lastError, owner: activeOwner(storage) }),
    importHistory: guard(importHistory),
    syncHealth: guard(syncHealth),
    syncDocument: guard(syncDocument),
    changePassword: guard(async password => { await client.changePassword(password) }),
    /** 启动时恢复会话：会话有效就保持账户模式；会话失效就回到本机模式；网络失败保持现状不清数据。 */
    async restore() {
      const owner = activeOwner(storage)
      if (!owner || !client.localIdentity()) { if (owner) backToLocal(); return null }
      try {
        const acc = await client.restore()
        if (!acc) { backToLocal(); return null }
        account = acc
        return acc
      } catch (e) { lastError = loginMessage(e); return null }
    },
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
      if (account) persistAccount()
      await client.logout()
      if (forget && account) dropAccountState(storage, account.user_id)
      backToLocal()
      return { forgot: !!forget }
    }),
  })
}
