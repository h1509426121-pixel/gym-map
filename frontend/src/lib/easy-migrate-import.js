// 旧版备份 → 本机状态：把 migrateProfile 的结果**并进**当前状态（只增不删），以及撤销一次导入。
//
// 导入是叠加的：已经有的记录一条都不改、一条都不删。
//   · 训练 / 计划按 id 并入（迁移出来的 id 是 mig-<档案>-…，与现有记录不会撞）。
//   · 体重 / 身体指标按天：这一天已经有记录就跳过，不覆盖。
//   · 每周计划只补空着的日子 —— 你已经排好的那天不动（记为跳过）。
//   · 健康记录按天并入（已有的天不动）；身体目标只在没有设置过时写入。
//   · 旧版按公斤记录；当前档案用磅时，导入的重量换算成磅（一位小数）。
// 每次导入记在这台设备上（localStorage，不进同步文档）：新增了哪些 id / 哪天，可以原样撤销。
// 撤销只删这次导入新增的记录；导入之后你改过它们的，撤销时也会一起删掉（界面上会先说明）。

import { mapEntryWeights, convertBodyWeight } from './units.js'
import { normalizeMeasurementEntry } from './measurements.js'
import { healthGoalOf } from './easy-health.js'

const isMap = v => !!v && typeof v === 'object' && !Array.isArray(v)
const list = v => (Array.isArray(v) ? v : [])
const clone = v => JSON.parse(JSON.stringify(v))

/**
 * 把一份迁移结果并进状态。返回 { patch, added, skipped, counts, at }：patch 只含改动过的字段（给
 * store.update 里的 Object.assign 用），added 是这次新增了什么（撤销时原样传回 revertMigratedImport），
 * skipped 是因为已经存在而跳过的条数，counts 是给界面看的条数。不改传入的任何对象。
 */
export function applyMigratedState(S, migrated, { now = Date.now() } = {}) {
  const patch = {}
  const added = { workoutIds: [], routineIds: [], bodyweightDays: [], measurementDays: [], healthDays: [], weekDays: [], customMeasurements: [], healthGoal: false }
  const skipped = { workouts: 0, routines: 0, bodyweight: 0, measurements: 0, healthDays: 0, planDays: 0 }
  const conflicts = { planDays: [] }
  const unit = S?.unit === 'lb' ? 'lb' : 'kg'
  const conv = v => convertBodyWeight(v, 'kg', unit)

  const haveW = new Set(list(S?.workouts).map(w => w?.id))
  const workouts = list(migrated?.workouts).filter(isMap).filter(w => {
    if (haveW.has(w.id)) { skipped.workouts += 1; return false }
    return true
  }).map(w => ({ ...clone(w), entries: list(w.entries).map(e => mapEntryWeights(e, conv, null, conv)) }))
  if (workouts.length) { patch.workouts = [...list(S?.workouts), ...workouts]; added.workoutIds = workouts.map(w => w.id) }

  const haveB = new Set(list(S?.bodyweight).map(e => e?.d))
  const bodyweight = list(migrated?.bodyweight).filter(isMap).filter(e => {
    if (haveB.has(e.d)) { skipped.bodyweight += 1; return false }
    return true
  }).map(e => ({ ...clone(e), w: conv(e.w) }))
  if (bodyweight.length) { patch.bodyweight = [...list(S?.bodyweight), ...bodyweight]; added.bodyweightDays = bodyweight.map(e => e.d) }

  const defs = list(S?.customMeasurements).map(c => clone(c))
  const newDefs = list(migrated?.customMeasurements).filter(isMap).filter(c => !defs.some(x => x?.id === c.id)).map(c => clone(c))
  const allDefs = [...defs, ...newDefs]
  const haveM = new Set(list(S?.measurements).map(e => e?.d))
  const measurements = list(migrated?.measurements).filter(isMap).filter(e => {
    if (haveM.has(e.d)) { skipped.measurements += 1; return false }
    return true
  }).map(e => normalizeMeasurementEntry(clone(e), allDefs))
  if (measurements.length) { patch.measurements = [...list(S?.measurements), ...measurements]; added.measurementDays = measurements.map(e => e.d) }
  if (newDefs.length) { patch.customMeasurements = allDefs; added.customMeasurements = newDefs.map(c => c.id) }

  const haveR = new Set(list(S?.routines).map(r => r?.id))
  const usableRoutineIds = new Set(haveR)
  const routines = list(migrated?.routines).filter(isMap).filter(r => {
    if (haveR.has(r.id)) { skipped.routines += 1; usableRoutineIds.add(r.id); return false }
    return true
  }).map(r => clone(r))
  for (const r of routines) usableRoutineIds.add(r.id)
  if (routines.length) { patch.routines = [...list(S?.routines), ...routines]; added.routineIds = routines.map(r => r.id) }

  const week = { ...(isMap(S?.week) ? S.week : {}) }
  let weekTouched = false
  for (const [day, ids] of Object.entries(isMap(migrated?.week) ? migrated.week : {})) {
    const mine = list(ids).filter(id => usableRoutineIds.has(id))
    if (!mine.length) continue
    if (list(week[day]).length) {
      skipped.planDays += 1
      conflicts.planDays.push({ day, incoming: mine, existing: list(week[day]) })
      continue
    }
    week[day] = mine
    weekTouched = true
    added.weekDays.push({ day, ids: mine })
  }
  if (weekTouched) patch.week = week

  const healthDays = { ...(isMap(S?.healthDays) ? S.healthDays : {}) }
  let healthTouched = false
  for (const [d, v] of Object.entries(isMap(migrated?.healthDays) ? migrated.healthDays : {})) {
    if (d in healthDays) { skipped.healthDays += 1; continue }
    healthDays[d] = clone(v)
    healthTouched = true
    added.healthDays.push(d)
  }
  if (healthTouched) patch.healthDays = healthDays
  if (isMap(migrated?.healthGoal) && !healthGoalOf(S)) { patch.healthGoal = clone(migrated.healthGoal); added.healthGoal = true }

  // 给界面看的条数：健康记录只数有记录的天（旧版已删除的那天是墓碑，不算一条记录）。
  const counts = {
    workouts: added.workoutIds.length, routines: added.routineIds.length, bodyweight: added.bodyweightDays.length,
    measurements: added.measurementDays.length, planDays: added.weekDays.length,
    healthDays: added.healthDays.filter(d => !healthDays[d]?.gone).length,
  }
  return { patch, added, skipped, conflicts, counts, at: now }
}

/**
 * 撤销一次导入：只删 `added` 里记的东西，其余一条不动。返回 { patch, removed }。
 * 每周计划只拿掉这次导入加进去的计划 id；自定义测量字段在没有任何记录还在用时才删。
 */
export function revertMigratedImport(S, added) {
  const patch = {}
  const removed = { workouts: 0, routines: 0, bodyweight: 0, measurements: 0, healthDays: 0, planDays: 0 }
  const a = isMap(added) ? added : {}
  const ids = f => new Set(list(a[f]).filter(x => x != null))
  const dropIds = (field, set) => {
    if (!set.size) return
    const kept = list(S?.[field]).filter(x => !set.has(x?.id))
    removed[field] = list(S?.[field]).length - kept.length
    patch[field] = kept
  }
  const dropDays = (field, set, counter) => {
    if (!set.size) return
    const kept = list(S?.[field]).filter(x => !set.has(x?.d))
    removed[counter] = list(S?.[field]).length - kept.length
    patch[field] = kept
  }
  dropIds('workouts', ids('workoutIds'))
  dropIds('routines', ids('routineIds'))
  dropDays('bodyweight', ids('bodyweightDays'), 'bodyweight')
  dropDays('measurements', ids('measurementDays'), 'measurements')

  const weekDays = list(a.weekDays).filter(isMap)
  if (weekDays.length) {
    const week = { ...(isMap(S?.week) ? S.week : {}) }
    for (const { day, ids: gone } of weekDays) {
      const kept = list(week[day]).filter(id => !list(gone).includes(id))
      if (kept.length === list(week[day]).length) continue
      removed.planDays += list(week[day]).length - kept.length
      if (kept.length) week[day] = kept; else delete week[day]
    }
    patch.week = week
  }

  const healthDays = ids('healthDays')
  if (healthDays.size) {
    const days = { ...(isMap(S?.healthDays) ? S.healthDays : {}) }
    for (const d of healthDays) if (d in days) { delete days[d]; removed.healthDays += 1 }
    patch.healthDays = days
  }
  if (a.healthGoal) patch.healthGoal = null

  const defs = ids('customMeasurements')
  if (defs.size) {
    // 只有在没有任何记录还在用时，才删掉这次导入带来的自定义测量字段。
    const used = new Set(list(patch.measurements ?? S?.measurements).flatMap(e => list(e?.other).map(o => o?.id)))
    const still = list(S?.customMeasurements).filter(c => !defs.has(c?.id) || used.has(c?.id))
    if (still.length !== list(S?.customMeasurements).length) patch.customMeasurements = still
  }
  return { patch, removed }
}

// ---- 这台设备上的导入记录（localStorage；不进同步文档） ----------------------------------------

export const IMPORT_LOG_KEY = 'easy_migration_imports_v1'
export const IMPORT_LOG_MAX = 5

export function readImportLog() {
  try {
    const saved = JSON.parse(localStorage.getItem(IMPORT_LOG_KEY) || '[]')
    return Array.isArray(saved) ? saved.filter(isMap).slice(0, IMPORT_LOG_MAX) : []
  } catch { return [] }
}

/** 记一次导入（最新的在前，最多留 IMPORT_LOG_MAX 条）。返回新的清单。 */
export function appendImportLog(entry) {
  const log = [entry, ...readImportLog()].slice(0, IMPORT_LOG_MAX)
  try { localStorage.setItem(IMPORT_LOG_KEY, JSON.stringify(log)) } catch { /* 写不进去就只在这次会话里记得 */ }
  return log
}

export function removeImportLog(id) {
  const log = readImportLog().filter(e => e.id !== id)
  try { localStorage.setItem(IMPORT_LOG_KEY, JSON.stringify(log)) } catch { /* 同上 */ }
  return log
}
