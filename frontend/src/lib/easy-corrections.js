// 更正记录时，把改动前的那一版留在这台设备上（localStorage，不进同步文档）。
//
// 口径：
//   · 只在这台设备上：另一台设备看不到这些版本，也就不会因为合并而把旧版带回来。
//   · 每条训练只留最近 MAX_PER_WORKOUT 版；写不进去就只在这次会话里记得（与导入记录同一套做法）。
//   · 留的是整条记录但不含媒体（照片和视频可能很大，恢复时由 session-edit.js 取当前值）。
//   · 这里只读写这台设备的记录，不改 S；把某一版换回去是 session-edit.js 的 restoreWorkoutVersion。

export const CORRECTION_LOG_KEY = 'easy_workout_corrections_v1'
export const MAX_PER_WORKOUT = 5

const list = v => (Array.isArray(v) ? v : [])
const store = () => { try { return globalThis.localStorage ?? null } catch { return null } }

/** 全部更正记录：{ [训练 key]: [{ id, at, before, summary }] }。读不到就是空的。 */
export function readCorrections() {
  const ls = store()
  if (!ls) return {}
  try {
    const saved = JSON.parse(ls.getItem(CORRECTION_LOG_KEY) || '{}')
    return saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {}
  } catch { return {} }
}

function write(all) {
  const ls = store()
  if (!ls) return false
  try { ls.setItem(CORRECTION_LOG_KEY, JSON.stringify(all)); return true } catch { return false }
}

/** 一条训练留着的更正版，最新的在前；坏条目不算。 */
export function correctionsOf(key, all = readCorrections()) {
  return list(all?.[key]).filter(c => c && typeof c === 'object' && c.before && typeof c.before === 'object')
}

/** 一句摘要：几个动作、几组已完成、容量。 */
export function summaryOf(record) {
  const entries = list(record?.entries)
  const sets = entries.reduce((n, e) => n + list(e?.sets).filter(s => s?.done === true).length, 0)
  return { exercises: entries.length, sets, volume: Math.round(Number(record?.vol) || 0) }
}

/**
 * 记一次更正：`before` 是改动前的整条记录（深拷贝、不带媒体），`after` 只留摘要。
 * 返回这条训练现在留着的全部更正版。
 */
export function appendCorrection(key, before, after, now = Date.now()) {
  if (key == null || !before || typeof before !== 'object') return correctionsOf(key)
  const all = readCorrections()
  const entry = {
    id: `${now}-${Math.random().toString(36).slice(2, 8)}`,
    at: now,
    before: JSON.parse(JSON.stringify({ ...before, media: undefined })),
    summary: summaryOf(after),
  }
  all[key] = [entry, ...correctionsOf(key, all)].slice(0, MAX_PER_WORKOUT)
  write(all)
  return all[key]
}

/** 清掉一条训练的更正版（恢复之后或用户自己清空）。 */
export function clearCorrections(key) {
  const all = readCorrections()
  if (!(key in all)) return []
  delete all[key]
  write(all)
  return []
}
