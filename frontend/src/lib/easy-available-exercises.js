// 可用动作清单 —— 普通添加、替换、搜索、按肌群筛选与「最近练过」共用的唯一一份清单。
//
// 清单里只有两类动作（按动作 id 去重）：
//   1. 当前场馆地图里「已启用」的器材明确关联的动作（map.items[].exIds，item.off !== true）；
//   2. 手动标记为「保留」的动作（S.exKeep）。
// 器材类型相同、练过一次、收藏过、放进过计划，都不会让一个动作自动进清单：清单只认真实的
// 关联与明确的手动保留。切换场馆或把器材停用之后清单要重新计算，所以这里每次都从状态现算，
// 不缓存。
//
// 清单只决定「现在能不能从普通入口选到」；历史记录、已有计划和进行中的训练照旧显示并使用
// 原动作（动作 id 与关联数据都不动）。
import { allExercises } from './exercises.js'
import { mapById } from './easy-gymmap.js'
import { activeMapIdOf } from './easy-venue-active.js'

const list = v => (Array.isArray(v) ? v : [])
const isMap = v => !!v && typeof v === 'object' && !Array.isArray(v)

/* ---------- 手动保留（S.exKeep：{ [动作 id]: true }，逐动作盖章同步） ---------- */

/** 手动保留的动作 id。 */
export const keptIds = S => Object.keys(isMap(S?.exKeep) ? S.exKeep : {}).filter(id => S.exKeep[id] === true)

export const isKept = (S, id) => S?.exKeep?.[id] === true

/** 在状态草稿里标记 / 取消手动保留；返回标记之后的状态。 */
export function setKept(s, id, on) {
  const next = { ...(isMap(s?.exKeep) ? s.exKeep : {}) }
  if (on) next[id] = true; else delete next[id]
  s.exKeep = next
  return !!on
}

/* ---------- 当前场馆里已启用器材关联的动作 ---------- */

/**
 * 当前场馆（默认是地图页正在看的那个）里，已启用器材明确关联的动作 id。
 * 停用的器材（off）不算：它的动作不在清单里，地图上仍能看到这台器械和替代动作。
 */
export function linkedIdsOf(S, mapId = activeMapIdOf(S)) {
  const map = mapId ? mapById(S, mapId) : null
  const out = new Set()
  for (const item of list(map?.items)) {
    if (item?.off === true) continue
    for (const id of list(item?.exIds)) if (id) out.add(id)
  }
  return out
}

/** 清单的动作 id：已启用器材关联 ∪ 手动保留，按 id 去重。 */
export function availableIdsOf(S, mapId = activeMapIdOf(S)) {
  const out = linkedIdsOf(S, mapId)
  for (const id of keptIds(S)) out.add(id)
  return out
}

/**
 * 清单里的动作（`all` 默认是全部动作；已合并走的动作不在其中）。按 `all` 的顺序输出，
 * 每个 id 只出现一次。没有场馆地图、也没有手动保留的动作时是空清单——不会拿「全部动作」
 * 冒充可用清单。
 */
export function availableExercises(S, { all = null, mapId = activeMapIdOf(S) } = {}) {
  const ids = availableIdsOf(S, mapId)
  if (!ids.size) return []
  const seen = new Set()
  const out = []
  for (const ex of all || allExercises(S)) {
    if (!ex?.id || !ids.has(ex.id) || seen.has(ex.id)) continue
    seen.add(ex.id)
    out.push(ex)
  }
  return out
}

/** 清单里有没有这个动作（隐藏掉的动作在普通搜索与筛选里不能再出现）。 */
export const isAvailable = (S, id, mapId = activeMapIdOf(S)) => availableIdsOf(S, mapId).has(id)
