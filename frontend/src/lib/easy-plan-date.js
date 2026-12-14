// 周计划里「给这一天加动作」：写一份只属于这一天的训练，挂在当天的覆盖上（S.dayPlan）。
//
// 为什么不是直接改模板：模板是按星期复用的，改它会悄悄改掉其它日子。所以这里新建一份
// 「当天原有的动作 + 新增的这个」并只挂在那一天上——其它日子、模板本身、任何历史训练记录
// 都不变；撤销也只是拿掉这一天的覆盖和这份单独安排。

import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { effectiveRoutineIds, pickedExerciseConfig } from './history.js'
import { fmtDate, todayISO } from './format.js'

/** 一份安排只属于某一天时带上的日期（'YYYY-MM-DD'）；普通模板是 null。 */
export const oneOffOf = r => (r && typeof r.oneOff === 'string' ? r.oneOff : null)

/** 真正的训练模板（不含某一天的单独安排）：模板管理、星期表与轮换里只列这些。 */
export const plannedRoutines = S => (Array.isArray(S?.routines) ? S.routines.filter(r => !oneOffOf(r)) : [])

/** 某一天现有的单独安排（没有就是 null）。 */
export function oneOffFor(S, iso) {
  const id = S?.dayPlan?.[iso]
  if (!id || id === 'rest') return null
  const r = (S?.routines || []).find(x => x.id === id)
  return r && oneOffOf(r) === iso ? r : null
}

/** 某一天现在排的动作 id（当天覆盖优先，其次按星期排的模板）。 */
export function dateExerciseIds(S, iso) {
  return [...new Set(effectiveRoutineIds(S, iso)
    .map(id => (S?.routines || []).find(r => r.id === id))
    .filter(Boolean)
    .flatMap(r => (Array.isArray(r.ex) ? r.ex : []).map(e => e?.id).filter(Boolean)))]
}

/**
 * 给某一天加一个动作。成功返回 true；动作已经在这天里、或这一天已经过去，返回 false。
 * 不改任何历史记录，不改模板，不改其它日子。
 */
export function addExerciseToDate(iso, exId) {
  if (!iso || !exId) return false
  if (iso < todayISO()) { useUI.getState().toast('过去的日子不能再改安排'); return false }
  let ok = false
  useStore.getState().update(s => {
    const routines = Array.isArray(s.routines) ? s.routines : []
    const own = oneOffFor(s, iso)
    if (own) {
      if (own.ex.some(e => e?.id === exId)) return
      own.ex.push({ id: exId, ...pickedExerciseConfig(exId, undefined, s) })
      ok = true
      return
    }
    const ex = effectiveRoutineIds(s, iso)
      .map(id => routines.find(r => r.id === id))
      .filter(Boolean)
      .flatMap(r => (Array.isArray(r.ex) ? r.ex : []).map(e => ({ ...e })))
    ex.push({ id: exId, ...pickedExerciseConfig(exId, undefined, s) })
    const routine = { id: 'day-' + iso, name: `${fmtDate(iso)} 训练`, emoji: 'calendar', ex, oneOff: iso }
    s.routines = [...routines, routine]
    s.dayPlan = { ...(s.dayPlan || {}), [iso]: routine.id }
    ok = true
  })
  return ok
}

/** 撤销某一天的单独安排：回到这一天的原有安排（模板与历史记录都不动）。 */
export function clearDatePlan(iso) {
  let ok = false
  useStore.getState().update(s => {
    const own = oneOffFor(s, iso)
    if (!own) return
    s.routines = (s.routines || []).filter(r => r.id !== own.id)
    const next = { ...(s.dayPlan || {}) }
    delete next[iso]
    s.dayPlan = next
    ok = true
  })
  return ok
}

/** 这一天明确休息（只影响这一天）：星期模板与训练历史都不动。 */
export function restDate(iso) {
  if (!iso) return false
  let ok = false
  useStore.getState().update(s => {
    s.dayPlan = { ...(s.dayPlan || {}), [iso]: 'rest' }
    ok = true
  })
  return ok
}

/** 拿掉这一天的覆盖（明确休息或指定某个计划），回到星期模板；只属于这一天的安排原样留着。 */
export function clearDateOverride(iso) {
  if (!iso) return false
  let ok = false
  useStore.getState().update(s => {
    if (!s.dayPlan || s.dayPlan[iso] === undefined) return
    const next = { ...s.dayPlan }
    delete next[iso]
    s.dayPlan = next
    ok = true
  })
  return ok
}

// 某一天的有效安排（纯函数）在 lib/day-arrangement.js；这里原样再导出，界面照旧从这里拿。
export { dayArrangement, plannedUnits } from './day-arrangement.js'
