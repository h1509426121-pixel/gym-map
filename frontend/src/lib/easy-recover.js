// 回收站与冲突版本 —— 被删掉的、或合并不下的记录不丢：它们原样留在状态里，可以恢复。
//
// 回收站（`S.trash`）：一次改动从训练 / 计划里拿掉的记录留一份（`stampTrash`，store 的 update 每次都跑）。
// 跨设备：按 `of:key` 盖章合并 —— 同一条记录只留一份，后删的那次为准。
//
// 冲突版本（`S.conflicts`）：两台设备把同一条记录的同一个字段改成了不同的值，合并只能留一个
// （sync-merge 的 mergeEntry）。被换下来的那个版本原样记在这里，而不是悄悄丢掉。
//
// 恢复一律**生成新的记录 id**：原来的 id 上还挂着删除记录（`S.deleted`），用旧 id 放回去会被同步
// 再次删掉；新 id 则是一条普通的记录。放弃 / 彻底删除不删键，而是写一个带时间戳的空壳
// （`record: null`），这样「已经处理过」在别的设备上也成立，合并时不会把旧条目带回来。

const list = v => (Array.isArray(v) ? v : [])
const isMap = v => !!v && typeof v === 'object' && !Array.isArray(v)
const clone = o => JSON.parse(JSON.stringify(o))

/**
 * 哪些列表进回收站。训练 / 计划恢复为新 id；其余记录被历史训练、动作引用或按天唯一，
 * 必须保留原身份（见 RESTORE_IN_PLACE）。
 */
export const RECOVERABLE = Object.freeze(['workouts', 'routines', 'customEx', 'bodyweight', 'measurements', 'gymCards', 'equipProfiles'])
/** 这些类型沿用原 id / 日期；恢复时只补一条晚于删除的加回印记，不换身份。 */
export const RESTORE_IN_PLACE = new Set(['customEx', 'bodyweight', 'measurements', 'gymCards', 'equipProfiles'])
const BY_DAY = new Set(['bodyweight', 'measurements'])
const NAMES = Object.freeze({
  workouts: '训练', routines: '计划', customEx: '自定义动作', bodyweight: '体重记录',
  measurements: '身体测量', gymCards: '场馆卡', equipProfiles: '器械档案',
})
export const recoverableName = of => NAMES[of] || '记录'
/**
 * 待处理回收站不设条数上限：自动淘汰最旧记录等于让用户无法恢复它。
 * 仅清理已经恢复 / 永久删除的空壳标记；每次删除的记录正文仍原样保留。
 */
export const TRASH_MAX = 50 // retained for old tests/readers; no automatic eviction of records
/** 处理完的空壳留多久（过了就清掉，免得状态越攒越大）。 */
export const CLEARED_KEEP = 90 * 86400000

/** 一条记录在它所属列表里的键：训练没有 id 的老记录按「日期|开始时间」。 */
export const keyOf = (of, x) => {
  if (BY_DAY.has(of)) return String(x?.d)
  return x?.id != null ? String(x.id) : `${x?.d}|${x?.start}`
}

function hashOf(v) {
  const s = JSON.stringify(v) || ''
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  return (h >>> 0).toString(36)
}

/** 一条被拿掉的记录 → 回收站条目。 */
export function trashEntry(of, record, now) {
  const key = keyOf(of, record)
  return { id: `${of}:${key}`, of, key, at: now, record: clone(record), _ts: now }
}

/**
 * 这次改动从训练 / 计划里拿掉的记录，原样留进 `next.trash`（调用方：store 的 update）。
 * 合并、导入备份、登录时对方副本里没有的记录，同样走这里 —— 它们只是被拿掉，不是消失。
 */
export function stampTrash(prev, next, now = Date.now()) {
  if (!isMap(next)) return next
  let trash = isMap(next.trash) ? next.trash : null
  let touched = false
  // 第一次要写的时候才复制一份：没有变化的改动不碰 next.trash。
  const write = () => { if (!touched) { trash = { ...(trash || {}) }; touched = true } }
  for (const of of RECOVERABLE) {
    const before = list(prev?.[of])
    const after = list(next[of])
    if (!before.length || before === after) continue
    const have = new Set(after.filter(x => x && typeof x === 'object').map(x => keyOf(of, x)))
    for (const x of before) {
      if (!x || typeof x !== 'object') continue
      const key = keyOf(of, x)
      if (have.has(key)) continue
      write()
      trash[`${of}:${key}`] = trashEntry(of, x, now)
    }
  }
  if (trash) {
    // 只清理已处理的空壳；未处理记录不按时间或条数淘汰。
    for (const [id, e] of Object.entries(trash)) {
      if (isMap(e) && e.record == null && Number(e._ts) > 0 && now - Number(e._ts) > CLEARED_KEEP) { write(); delete trash[id] }
    }
    // Do not evict record-bearing entries by age or count: that would permanently delete
    // the only recoverable copy. Only handled shells are bounded (above).
  }
  if (touched) next.trash = trash
  return next
}

/**
 * 一个被换下来的版本 → 冲突条目。id 只由这个版本自己决定（所属列表、原记录 id、它的编辑时间、
 * 内容的哈希），所以两台设备合出的是同一条；合并过的地方再合一次也不会多出一条。
 */
export function conflictEntry(of, key, version) {
  const record = clone(version)
  const at = Number(version?._ts) || 0
  return { id: `${of}:${key}:${at}:${hashOf(record)}`, of, key: String(key), at, record, _ts: at }
}

/** 把一条冲突条目记进映射：同一条已处理过（空壳）或已有更新的，就不覆盖。 */
export function addConflict(map, entry) {
  const cur = isMap(map) ? map[entry.id] : null
  if (cur && (Number(cur._ts) || 0) >= (Number(entry._ts) || 0)) return map
  return { ...(isMap(map) ? map : {}), [entry.id]: entry }
}

/**
 * 恢复：作为一条新记录放回它的列表（新 id），原条目记为已处理。返回放回去的记录；没有可恢复的
 * 条目时返回 null。
 */
export function restoreEntry(S, mapName, id, now = Date.now()) {
  const map = isMap(S?.[mapName]) ? S[mapName] : null
  const entry = map?.[id]
  if (!isMap(entry) || entry.record == null || !RECOVERABLE.includes(entry.of)) return null
  const record = clone(entry.record)
  const inPlace = mapName === 'trash' && RESTORE_IN_PLACE.has(entry.of)
  const fresh = inPlace ? null : `${entry.key}~r${now.toString(36)}`
  if (!inPlace) record.id = fresh
  // 新 id 的副本不带原版本戳；原地恢复则保留原始内容与时间，另用更晚的 deleted 加回印记
  // 告诉其他设备「这条记录是在删除之后恢复的」，不能只靠旧的 _ts / t。
  if (!inPlace) { delete record._ts; delete record._f; delete record._u }
  const target = list(S[entry.of]).slice()
  const alreadyThere = x => x && typeof x === 'object' && keyOf(entry.of, x) === (inPlace ? entry.key : fresh)
  if (target.some(alreadyThere)) return null
  // 时钟回拨时也必须晚于原删除印记和记录自身时间，否则下一次合并仍会把它删掉。
  const deletedAt = Number(S.deleted?.[entry.of]?.[entry.key]) || 0
  const restoredAt = Math.max(now, Math.abs(deletedAt) + 1, (Number(record._ts) || 0) + 1, (Number(record.t) || 0) + 1)
  if (inPlace) {
    if (BY_DAY.has(entry.of)) record.t = restoredAt
    else record._ts = restoredAt
    S.deleted = {
      ...(isMap(S.deleted) ? S.deleted : {}),
      [entry.of]: { ...(isMap(S.deleted?.[entry.of]) ? S.deleted[entry.of] : {}), [entry.key]: -restoredAt },
    }
  }
  target.push(record)
  if (entry.of === 'workouts') target.sort((a, b) => (a.d === b.d ? (a.start || 0) - (b.start || 0) : a.d < b.d ? -1 : 1))
  if (BY_DAY.has(entry.of)) target.sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : 0))
  S[entry.of] = target
  S[mapName] = { ...map, [id]: { ...entry, record: null, cleared: true, _ts: restoredAt } }
  return record
}

/** 原地恢复是否会撞上同 ID / 同日的现有记录；调用方据此提示，绝不静默覆盖。 */
export function restoreEntryExists(S, mapName, id) {
  const entry = isMap(S?.[mapName]) ? S[mapName][id] : null
  if (!isMap(entry) || entry.record == null || mapName !== 'trash' || !RESTORE_IN_PLACE.has(entry.of)) return false
  return list(S[entry.of]).some(x => x && typeof x === 'object' && keyOf(entry.of, x) === String(entry.key))
}

/** 放弃 / 彻底删除：条目留一个带时间戳的空壳。 */
export function discardEntry(S, mapName, id, now = Date.now()) {
  const map = isMap(S?.[mapName]) ? S[mapName] : null
  const entry = map?.[id]
  if (!isMap(entry) || entry.record == null) return false
  S[mapName] = { ...map, [id]: { ...entry, record: null, cleared: true, _ts: now } }
  return true
}

/** 页面要读的清单：还没处理的回收站条目与冲突版本，新的在前。 */
export function recoverableOf(S) {
  const rows = mapName => Object.values(isMap(S?.[mapName]) ? S[mapName] : {})
    .filter(e => isMap(e) && e.record != null)
    .sort((a, b) => (Number(b._ts) || 0) - (Number(a._ts) || 0))
  return { trash: rows('trash'), conflicts: rows('conflicts') }
}
