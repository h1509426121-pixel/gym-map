// Easy Pro 回收站（跨设备）：删掉的记录先放在这里，恢复时生成新的记录 ID，永久删除要用户确认，
// 不自动过期。
//
//   S.trash     = { [id]: { id, kind, key, at, record, _ts } }   // 一条被删掉的记录（内容原样）
//   S.trashGone = { [id]: { at, _ts } }                          // 一条回收站记录被恢复或永久删除
//
// 合并（lib/sync-merge.js mergeStates）：两张表都按 STAMPED_MAPS 逐条合并（谁写得晚听谁的），合并后
// `trashGone[id]._ts > trash[id]._ts` 的条目被去掉 —— 另一台设备上还没同步的旧条目，不会把已经恢复
// 或永久删除的记录带回回收站。原记录的删除印记（`deleted`）一直留着：恢复出来的是一条新记录，
// 原记录在任何设备上都不会复活。
//
// 写入只有三处：store 的 update() 之后（captureTrash）、恢复（restoreFromTrash）、永久删除
// （purgeFromTrash）。重置档案不走 update()，回收站随重置一起清空（RESET_MAPS 含 STAMPED_MAPS）。
import { uid } from './format.js'

const clone = o => JSON.parse(JSON.stringify(o))
const list = v => (Array.isArray(v) ? v : [])
const isMap = v => !!v && typeof v === 'object' && !Array.isArray(v)

// 与 lib/sync-merge.js 的 DEL_LISTS 同一套键（workoutKey 同 lib/delete-workouts.js）。
// 收藏（favEx）只是一串 id，没有内容可留，不进回收站。
export const TRASH_KINDS = {
  workouts: w => (w?.id != null ? w.id : `${w?.d}|${w?.start}`),
  routines: x => x?.id,
  customEx: x => x?.id,
  bodyweight: e => e?.d,
  measurements: e => e?.d,
  gymCards: x => x?.id,
  equipProfiles: x => x?.id,
}
// 按 id 命名的种类，恢复时换新 id；按日期命名的（体重、测量）只能原地恢复。
export const ID_KINDS = new Set(['workouts', 'routines', 'customEx', 'gymCards', 'equipProfiles'])
// 印记最多留多少条，超出后最旧的先掉（与 deleted 的上限同一量级）。
export const TRASH_GONE_MAX = 5000

export const trashId = (kind, key) => `${kind}:${key}`

const byDay = (a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : (Number(a.start) || 0) - (Number(b.start) || 0))
const byDate = (a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : (Number(a.t) || 0) - (Number(b.t) || 0))

const capGone = gone => {
  const keys = Object.keys(gone)
  if (keys.length <= TRASH_GONE_MAX) return gone
  keys.sort((x, y) => (gone[x]._ts || 0) - (gone[y]._ts || 0))
  for (const k of keys.slice(0, keys.length - TRASH_GONE_MAX)) delete gone[k]
  return gone
}

/** 一条记录被恢复或永久删除后留下的印记；`S.trashGone` 不与上一份状态共享。 */
function markGone(S, id, now) {
  S.trashGone = capGone({ ...(isMap(S.trashGone) ? S.trashGone : {}), [id]: { at: now, _ts: now } })
}

/**
 * 把这次改动删掉的记录放进回收站，把又回到列表里的记录从回收站拿掉。
 * 只读 `prev`、只写 `next`（store 的 update() 要求上一份状态原样不动）。Mutates and returns `next`.
 */
export function captureTrash(prev, next, now = Date.now()) {
  if (!next || typeof next !== 'object') return next
  let trash = null
  let touched = false
  const take = () => {
    if (!trash) trash = isMap(next.trash) ? { ...next.trash } : {}
    return trash
  }
  for (const [kind, key] of Object.entries(TRASH_KINDS)) {
    const before = list(prev?.[kind]), after = list(next[kind])
    if (before === after) continue
    const have = new Set(after.filter(x => x != null).map(x => String(key(x))))
    for (const x of before) {
      if (x == null) continue
      const k = String(key(x))
      if (have.has(k)) continue
      const id = trashId(kind, k)
      take()[id] = { id, kind, key: k, at: now, record: clone(x), _ts: now }
      touched = true
    }
    // 又回到列表里的记录不再算已删除（上游的撤销、导入、原地恢复都走这里）。
    for (const x of after) {
      if (x == null) continue
      const id = trashId(kind, String(key(x)))
      if (isMap(next.trash) && id in next.trash) { take(); delete trash[id]; touched = true }
    }
  }
  if (touched) next.trash = trash
  return next
}

/** 回收站里的记录，最近删的在前。 */
export function listTrash(S) {
  const trash = isMap(S?.trash) ? S.trash : {}
  return Object.values(trash)
    .filter(x => isMap(x) && isMap(x.record) && TRASH_KINDS[x.kind])
    .sort((a, b) => (b.at || 0) - (a.at || 0))
}

/**
 * 恢复一条回收站记录：按 id 命名的生成新 id 追加回列表，原记录保持删除；按日期命名的原地恢复
 * （当天的记录已经存在时不覆盖）。成功后回收站条目消失并留下印记。Mutates `S`。
 * 返回 { ok, reason }，reason ∈ 'missing' | 'exists'。
 */
export function restoreFromTrash(S, id, now = Date.now(), makeId = uid) {
  const item = isMap(S?.trash) ? S.trash[id] : null
  if (!item || !isMap(item.record) || !TRASH_KINDS[item.kind]) return { ok: false, reason: 'missing' }
  const { kind, key } = item
  const fresh = clone(item.record)
  const have = list(S[kind]).filter(x => x != null).map(x => String(TRASH_KINDS[kind](x)))
  if (ID_KINDS.has(kind)) {
    let next = String(makeId())
    for (let i = 0; i < 8 && have.includes(next); i++) next = String(makeId())
    if (have.includes(next)) return { ok: false, reason: 'exists' }
    fresh.id = next
    S[kind] = [...list(S[kind]), fresh].sort(kind === 'workouts' ? byDay : () => 0)
  } else {
    if (have.includes(String(key))) return { ok: false, reason: 'exists' }
    // 原地恢复：记录自己的时间必须晚于删除印记，合并时才不会被当成「删除之前编辑的旧副本」再删一次。
    const at = Math.abs(Number(S.deleted?.[kind]?.[key]) || 0)
    fresh.t = Math.max(now, at + 1)
    S[kind] = [...list(S[kind]), fresh].sort(byDate)
  }
  const next = { ...S.trash }
  delete next[id]
  S.trash = next
  markGone(S, id, now)
  return { ok: true, kind, id: ID_KINDS.has(kind) ? fresh.id : key, isNewId: ID_KINDS.has(kind) }
}

/** 永久删除一条回收站记录：内容不再保留，印记留下（另一台设备上的旧条目不会把它带回来）。 */
export function purgeFromTrash(S, id, now = Date.now()) {
  if (!isMap(S?.trash) || !(id in S.trash)) return false
  const next = { ...S.trash }
  delete next[id]
  S.trash = next
  markGone(S, id, now)
  return true
}

/** 合并后的回收站：`trashGone` 比条目新的条目去掉。Mutates and returns `merged`. */
export function applyTrashGone(merged) {
  if (!isMap(merged?.trash)) return merged
  const gone = isMap(merged.trashGone) ? merged.trashGone : {}
  for (const [id, v] of Object.entries(merged.trash)) {
    if ((Number(gone[id]?._ts) || 0) > (Number(v?._ts) || 0)) delete merged.trash[id]
  }
  return merged
}
