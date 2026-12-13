// 动作 ↔ 肌群 ↔ 器械地图：动作库、器械地图、肌肉恢复、今日训练、周计划共用的一套关联。
//
// 三个方向都从同一份数据来，不各算各的：
//   动作 → 肌群        底座的肌群权重（lib/muscles.js）折成 Easy Pro 的 16 个肌群（lib/easy-muscles.js）
//   动作 → 器械        场馆地图上挂了它的那些器械（lib/easy-gymmap.js），不改地图、不猜
//   器械 / 肌群 → 动作  从上面两条反查
//
// 动作清单也只有这一份（relevantExercises）：器械地图关联的动作、历史训练里的动作、计划里的动作、
// 自己建的动作，以及收藏的。底座自带的五千多个动作绝大多数一辈子用不上，不再出现在任何清单里；
// 数据本身一个字不动——历史记录、导出与备份照旧认得它们。

import { allExercises, exOr, isCustomEx } from './exercises.js'
import { musclesOf } from './muscles.js'
import { EASY_BY_ID, SLUG_TO_EASY } from './easy-muscles.js'
import { mapsOf } from './easy-gymmap.js'

const list = v => (Array.isArray(v) ? v : [])

/** 这份档案里「用得上」的动作 id：地图关联、历史、计划（模板、当天单独安排、进行中的训练）、收藏。 */
export function relevantIds(S) {
  const ids = new Set()
  for (const { map } of mapsOf(S)) for (const it of list(map?.items)) for (const id of list(it.exIds)) ids.add(id)
  for (const w of list(S?.workouts)) for (const e of list(w?.entries)) if (e?.id) ids.add(e.id)
  for (const r of list(S?.routines)) for (const e of list(r?.ex)) if (e?.id) ids.add(e.id)
  for (const e of list(S?.active?.entries)) if (e?.id) ids.add(e.id)
  for (const id of list(S?.favEx)) ids.add(id)
  return ids
}

/** Easy Pro 的动作清单：自己建的动作在前，其余按上面的口径取。`all` 只给测试与特殊调用方用。 */
export function relevantExercises(S, { all = null } = {}) {
  const base = all || allExercises(S)
  const ids = relevantIds(S)
  return base.filter(e => isCustomEx(e) || ids.has(e.id))
}

/** 这个动作练到哪些 Easy Pro 肌群，按负荷从大到小；`limit` 给了就只取前几个。 */
export function musclesOfExercise(ex, { limit = 0 } = {}) {
  if (!ex || ex.missing) return []
  const load = {}
  for (const [slug, w] of Object.entries(musclesOf(ex) || {})) {
    const easy = SLUG_TO_EASY[slug]
    if (easy) load[easy] = (load[easy] || 0) + (Number(w) || 0)
  }
  const out = Object.entries(load)
    .filter(([, v]) => v > 0)
    .sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0])))
    .map(([id, v]) => ({ id, name: EASY_BY_ID[id]?.name || id, load: Math.round(v * 10) / 10 }))
  return limit ? out.slice(0, limit) : out
}

export const muscleNamesOfExercise = (ex, opts) => musclesOfExercise(ex, opts).map(m => m.name)

/** 一组动作一共练到哪些肌群（按负荷从大到小），给今日训练、周计划的一天用。 */
export function muscleNamesOfEntries(entries, { limit = 3 } = {}) {
  const load = {}
  for (const e of list(entries)) {
    for (const m of musclesOfExercise(exOr(e?.id))) load[m.id] = (load[m.id] || 0) + m.load
  }
  return Object.entries(load)
    .sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0])))
    .slice(0, limit)
    .map(([id]) => EASY_BY_ID[id]?.name || id)
}

/** 这个动作在器械地图上对应哪几台器械（按场馆与器械的原有顺序，不改地图）。 */
export function gearOf(S, exId) {
  const out = []
  for (const { id: mapId, map } of mapsOf(S)) {
    for (const it of list(map?.items)) {
      if (!list(it.exIds).includes(exId)) continue
      out.push({ mapId, mapName: map?.name || '', itemId: it.id, label: it.label || '', code: it.code || '', zone: it.zone || '', off: !!it.off })
    }
  }
  return out
}

/** 动作行里写的器械位置，例如「A3 坐姿推胸」；没有关联器械（或都不可用）就是空串。 */
export function gearLine(S, exId) {
  const gear = gearOf(S, exId).filter(g => !g.off)
  if (!gear.length) return ''
  const first = gear[0]
  const name = first.code ? `${first.code} ${first.label}` : first.label
  return gear.length > 1 ? `${name} 等 ${gear.length} 台` : name
}

/** 一台器械关联的动作（认不出的 id 不进清单）。 */
export function exercisesOfItem(item) {
  return list(item?.exIds).map(id => exOr(id)).filter(e => e && !e.missing)
}

/** 一份动作清单里练到某个肌群的动作，主要肌群排前面。 */
export function exercisesOfMuscle(exercises, muscleId, { limit = 0 } = {}) {
  if (!muscleId) return list(exercises)
  const out = list(exercises)
    .map(ex => ({ ex, m: musclesOfExercise(ex).find(x => x.id === muscleId) }))
    .filter(x => x.m)
    .sort((a, b) => b.m.load - a.m.load)
    .map(x => x.ex)
  return limit ? out.slice(0, limit) : out
}

/** 把一份动作清单按主要肌群分组（动作库、肌肉恢复页共用）；读不到肌群的动作归在「其它」里。 */
export function groupByMuscle(exercises) {
  const groups = new Map()
  const rest = []
  for (const ex of list(exercises)) {
    const top = musclesOfExercise(ex, { limit: 1 })[0]
    if (!top) { rest.push(ex); continue }
    if (!groups.has(top.id)) groups.set(top.id, { id: top.id, name: top.name, items: [] })
    groups.get(top.id).items.push(ex)
  }
  const out = [...groups.values()].sort((a, b) => b.items.length - a.items.length || a.name.localeCompare(b.name, 'zh-Hans-CN'))
  if (rest.length) out.push({ id: '', name: '其它', items: rest })
  return out
}
