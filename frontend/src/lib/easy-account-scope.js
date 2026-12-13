// 账户与本机模式的数据隔离。
//
// 一个账户只对应一个本人身份；本机独立使用模式照旧保留。两者各有各的状态副本：
//   · 登录后，App 的工作副本就是这个账户的副本（存在 easy_account_state_v1:<账户 id>）；
//   · 本机模式的副本在退出登录时原样放回去（easy_account_local_state_v1）；
//   · 切换账户必须先退出再登录，两个账户的副本从不混在一起。
// 这里的键都只在这台设备上，不进同步文档。

export const LOCAL_STATE_KEY = 'easy_account_local_state_v1'
export const ACTIVE_OWNER_KEY = 'easy_account_active_owner_v1'
export const accountStateKey = ownerId => `easy_account_state_v1:${String(ownerId)}`

export const isMap = v => !!v && typeof v === 'object' && !Array.isArray(v)

export function readJson(storage, key) {
  let text = null
  try { text = storage.getItem(key) } catch { return null }
  if (!text) return null
  try { const v = JSON.parse(text); return isMap(v) ? v : null } catch { return null }
}
/** 存不下（空间不足）时返回 false —— 调用方必须如实告诉用户，不能假装存好了。 */
export function writeJson(storage, key, value) {
  try { storage.setItem(key, JSON.stringify(value)); return true } catch { return false }
}

export const activeOwner = storage => { const v = readJson(storage, ACTIVE_OWNER_KEY); return typeof v?.owner === 'string' ? v.owner : null }
export const setActiveOwner = (storage, ownerId) => { if (ownerId) writeJson(storage, ACTIVE_OWNER_KEY, { owner: String(ownerId) }); else { try { storage.removeItem(ACTIVE_OWNER_KEY) } catch { /* nothing to clear */ } } }

export const loadAccountState = (storage, ownerId) => readJson(storage, accountStateKey(ownerId))
/** 存不下（空间不足）时返回 false —— 调用方必须如实告诉用户，不能假装存好了。 */
export const saveAccountState = (storage, ownerId, state) => writeJson(storage, accountStateKey(ownerId), state)
export const dropAccountState = (storage, ownerId) => { try { storage.removeItem(accountStateKey(ownerId)) } catch { /* nothing to clear */ } }

export const stashLocalState = (storage, state) => writeJson(storage, LOCAL_STATE_KEY, state)
export const takeLocalState = storage => readJson(storage, LOCAL_STATE_KEY)
export const dropLocalState = storage => { try { storage.removeItem(LOCAL_STATE_KEY) } catch { /* nothing to clear */ } }

/** 这台设备上留着哪些账户的副本（诊断用）。 */
export function listAccountStates(storage) {
  const owners = []
  try {
    for (let i = 0; i < storage.length; i++) {
      const k = storage.key(i)
      if (typeof k === 'string' && k.startsWith('easy_account_state_v1:')) owners.push(k.slice('easy_account_state_v1:'.length))
    }
  } catch { /* storage refused: nothing to list */ }
  return owners
}
