// 某一天的有效安排 —— 「今日」「周计划」和导入预览共用这一份解析，所以两页不会各说各的。
//
// 纯函数，只读状态：不碰 DOM、不碰 store（lib/easy-plan-date.js 把它原样再导出给界面用）。

import { effectiveRoutineIds, isPerSide, doneUnits } from './history.js'
import { pinState, queueNext } from './queue.js'
import { todayISO } from './format.js'

const list = v => (Array.isArray(v) ? v : [])

/** 计划里一条动作排了几组：单侧动作两侧各算一组（和训练页的进度同一口径），热身组不计。 */
export const plannedUnits = cfg => Math.max(1, Number(cfg?.sets) || 1) * (isPerSide(cfg) ? 2 : 1)

/** 进行中的训练会话；编辑历史记录、补记过去的训练都不是「正在练」。 */
const liveOf = S => (S?.active && !S.active.editingWorkoutId && !S.active.backfill ? S.active : null)

/**
 * 规则与 lib/history.js 的 effectiveRoutineIds 完全一致（日期覆盖优先于星期模板）：
 *   · `S.dayPlan[iso] === 'rest'` → 明确休息，只影响这一天；
 *   · `S.dayPlan[iso]` 指向某个计划 → 单日覆盖（`own` 是只属于这一天的单独安排）；
 *   · 都没有 → 星期模板；循环计划进行中时，循环里的下一堂排在最前面；
 *   · 覆盖或模板指向已经不存在的计划 → 引用失效（`broken`），页面如实说明，实际仍按能解析到的来。
 *
 * 返回 { iso, weekday, ids, routines, source, broken, own, override, exercises, workSets, live }：
 *   source    'override' | 'template' | 'rest' | 'queue' | 'free' | 'broken'
 *   exercises 动作数；workSets 工作组数（热身组不计）；live 这一天的进行中训练（没有就是 null）。
 */
export function dayArrangement(S, iso, today = todayISO()) {
  const routines = list(S?.routines)
  const find = id => routines.find(r => r?.id === id) || null
  const ov = S?.dayPlan?.[iso]
  const weekday = new Date(iso + 'T12:00:00').getDay()
  const weekdayIds = [].concat(S?.week?.[weekday] || []).filter(Boolean)
  const ids = effectiveRoutineIds(S, iso, today)
  const resolved = ids.map(find).filter(Boolean)
  const pin = ov && ov !== 'rest' ? pinState(S, ov, today, iso) : null
  const queued = pin === 'open' ? ov : queueNext(S, iso, today)
  const broken = []
  let source
  if (ov === 'rest') source = 'rest'
  else if (ov && pin === null) {
    if (find(ov)) source = 'override'
    else { source = 'broken'; broken.push(ov) }
  } else if (queued) source = 'queue'
  else if (resolved.length) source = 'template'
  else if (weekdayIds.length) { source = 'broken'; broken.push(...weekdayIds.filter(id => !find(id))) }
  else source = 'free'

  const A = liveOf(S)
  const onDate = !!A && (A.d ? A.d === iso : iso === today)
  const live = onDate ? {
    name: A.name || '自由训练',
    ids: list(A.routineIds),
    done: list(A.entries).reduce((n, e) => n + list(e?.sets).reduce((m, s) => m + doneUnits(s), 0), 0),
  } : null

  return {
    iso, weekday, ids, routines: resolved, source, broken,
    own: (() => { const id = S?.dayPlan?.[iso]; if (!id || id === 'rest') return null; const r = find(id); return r && typeof r.oneOff === 'string' && r.oneOff === iso ? r : null })(),
    override: ov ?? null,
    exercises: resolved.reduce((n, r) => n + list(r.ex).length, 0),
    workSets: resolved.reduce((n, r) => n + list(r.ex).reduce((m, e) => m + plannedUnits(e), 0), 0),
    live,
  }
}
