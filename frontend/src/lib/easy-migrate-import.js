// 旧版备份 / 单周计划 → 本机状态：把结果**并进**当前状态（只增不删），以及撤销一次导入。
//
// 导入是叠加的：已经有的记录一条都不改、一条都不删。
//   · 训练 / 计划按 id 并入（迁移出来的 id 是 mig-<档案>-…，与现有记录不会撞）。
//   · 体重 / 身体指标按天：这一天已经有记录就跳过，不覆盖。
//   · 计划模板按「来源 ID → 当前模板 ID」对应：同源且内容一致的复用；你改过的保留现有内容并给出差异。
//   · 每周安排只补空着的日子 —— 你已经排好的那天不动（记为跳过）。补排程用的是上面那份对应关系，
//     所以第二次导入同一份内容时，已经存在的模板照样能把空着的日子补上。
//   · 指定日期的安排（单周计划）：目标日期没有别的安排就写；已有别的安排或明确休息的逐日确认
//     （decisions[日期] = 'keep' 保留现有安排 | 'replace' 仅替换这一天），不确认就不写。
//   · 健康记录按天并入（已有的天不动）；身体目标只在没有设置过时写入。
//   · 旧版按公斤记录；当前档案用磅时，导入的重量换算成磅（一位小数）。
// 每次导入记在这台设备上（localStorage，不进同步文档）：新增了哪些 id / 哪天，可以原样撤销。
// 撤销只删这次导入新增的记录；导入之后你改过它们的，撤销时也会一起删掉（界面上会先说明）。

import { mapEntryWeights, convertBodyWeight } from './units.js'
import { normalizeMeasurementEntry } from './measurements.js'
import { healthGoalOf } from './easy-health.js'
import { dayArrangement } from './day-arrangement.js'
import { todayISO } from './format.js'

const isMap = v => !!v && typeof v === 'object' && !Array.isArray(v)
const list = v => (Array.isArray(v) ? v : [])
const clone = v => JSON.parse(JSON.stringify(v))
const sameIds = (a, b) => a.length === b.length && a.every((id, i) => id === b[i])

const emptyAdded = () => ({ workoutIds: [], routineIds: [], bodyweightDays: [], measurementDays: [], healthDays: [], weekDays: [], dateOverrides: [], customMeasurements: [], healthGoal: false })
const emptySkipped = () => ({ workouts: 0, routines: 0, bodyweight: 0, measurements: 0, healthDays: 0, planDays: 0, dates: 0 })
const emptyCounts = () => ({ workouts: 0, routines: 0, bodyweight: 0, measurements: 0, planDays: 0, dates: 0, healthDays: 0 })

// ---- 模板比对 ---------------------------------------------------------------------------------

const exKey = e => `${e?.id ?? ''}|${e?.point ?? ''}`
const exSig = e => JSON.stringify([e?.sets ?? null, e?.reps ?? null, e?.repsMin ?? null, e?.sec ?? null, e?.mode ?? null, e?.weight ?? null, e?.side ?? null, e?.bodyweight ?? null, e?.dbLoad ?? null, e?.subs ?? null])
const routineSig = r => JSON.stringify([String(r?.name ?? ''), list(r?.ex).map(e => [exKey(e), exSig(e)])])

/** 两份模板的内容是否一致（名字 + 每条动作的处方与器械）。 */
export const sameRoutine = (a, b) => routineSig(a) === routineSig(b)

const exText = e => {
  const n = Number(e?.sets) || 1
  if (e?.mode === 'time') return `${n} 组 × ${e?.sec ?? 45} 秒`
  const lo = Number(e?.repsMin) > 0 && Number(e?.repsMin) < Number(e?.reps) ? `${e.repsMin}–` : ''
  return `${n} 组 × ${lo}${e?.reps ?? 0} 次`
}

/** 现有模板与来源模板的差异（给预览看）：名字、多了 / 少了的动作、处方变了。 */
export function diffRoutine(cur, next) {
  const out = []
  if (String(cur?.name ?? '') !== String(next?.name ?? '')) out.push({ field: 'name', from: String(cur?.name ?? ''), to: String(next?.name ?? '') })
  const a = new Map(list(cur?.ex).map(e => [exKey(e), e]))
  const b = new Map(list(next?.ex).map(e => [exKey(e), e]))
  for (const [k, e] of b) {
    const c = a.get(k)
    if (!c) out.push({ field: 'exercise', id: e?.id, to: exText(e) })
    else if (exSig(c) !== exSig(e)) out.push({ field: 'prescription', id: c?.id, from: exText(c), to: exText(e) })
  }
  for (const [k, e] of a) if (!b.has(k)) out.push({ field: 'exercise', id: e?.id, from: exText(e) })
  return out
}

// ---- 预览之后有没有变 --------------------------------------------------------------------------

/**
 * 这份档案里和导入有关的那部分（计划、排程、进行中的训练）的指纹。预览时记下，保存前再核对：
 * 预览之后档案或排程有变动（换了训练人、别的设备改了计划、这一周有人开始训练），就对不上，
 * 这时要重新预览，不按旧的预览结果保存。
 */
export function importStamp(S) {
  const src = JSON.stringify({
    r: list(S?.routines), w: S?.week ?? null, d: S?.dayPlan ?? null, a: S?.weekApart ?? null, q: S?.queue ?? null, live: !!S?.active,
  })
  let h = 0x811c9dc5
  for (let i = 0; i < src.length; i++) { h ^= src.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0 }
  return h.toString(16).padStart(8, '0')
}

// ---- 并入 -------------------------------------------------------------------------------------

/**
 * 算一次并入：返回 { patch, added, skipped, counts, routines, week, dates, stamp, at }。
 * patch 只含改动过的字段（给 store.update 里的 Object.assign 用），added 是这次新增了什么
 * （撤销时原样传回 revertMigratedImport），skipped 是因为已经存在而跳过的条数，counts 是给界面看的条数。
 * routines / week / dates 是给预览看的逐条结果；decisions 是逐日确认（'keep' | 'replace'）。
 * 不改传入的任何对象。
 */
export function planMigratedImport(S, migrated, { decisions = {}, now = Date.now(), today = todayISO() } = {}) {
  const patch = {}
  const added = emptyAdded()
  const skipped = emptySkipped()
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

  // 计划模板：来源 ID → 当前模板 ID。已有的模板（同一个来源 ID）不重写、不新建，只对应过去。
  const haveR = new Map(list(S?.routines).filter(isMap).map(r => [r.id, r]))
  const routineMap = {}
  const routineInfo = []
  const newRoutines = []
  for (const r of list(migrated?.routines).filter(isMap)) {
    const cur = haveR.get(r.id)
    if (cur) {
      routineMap[r.id] = cur.id
      const same = sameRoutine(cur, r)
      skipped.routines += 1
      routineInfo.push({ sourceId: r.id, id: cur.id, name: cur.name ?? '', status: same ? 'reuse' : 'modified', ...(same ? {} : { diff: diffRoutine(cur, r) }) })
      continue
    }
    newRoutines.push(clone(r))
    routineMap[r.id] = r.id
    routineInfo.push({ sourceId: r.id, id: r.id, name: r.name ?? '', status: 'new' })
  }
  if (newRoutines.length) { patch.routines = [...list(S?.routines), ...newRoutines]; added.routineIds = newRoutines.map(r => r.id) }

  // 每周安排：用对应关系补空着的日子（不是只看这次新建的模板）。
  const week = { ...(isMap(S?.week) ? S.week : {}) }
  let weekTouched = false
  const weekInfo = []
  for (const [day, ids] of Object.entries(isMap(migrated?.week) ? migrated.week : {})) {
    const mine = list(ids).map(id => routineMap[id]).filter(Boolean)
    if (!mine.length) continue
    const cur = list(week[day])
    if (sameIds(cur, mine)) { skipped.planDays += 1; weekInfo.push({ day, ids: mine, status: 'same' }); continue }
    if (cur.length) { skipped.planDays += 1; weekInfo.push({ day, ids: mine, current: cur, status: 'occupied' }); continue }
    week[day] = mine
    weekTouched = true
    added.weekDays.push({ day, ids: mine })
    weekInfo.push({ day, ids: mine, status: 'fill' })
  }
  if (weekTouched) patch.week = week

  // 指定日期的安排：没有别的安排就写；已有别的安排或明确休息的，逐日确认。
  const dayPlan = { ...(isMap(S?.dayPlan) ? S.dayPlan : {}) }
  let datesTouched = false
  const dateInfo = []
  for (const [iso, val] of Object.entries(isMap(migrated?.dayPlan) ? migrated.dayPlan : {})) {
    const arr = dayArrangement(S, iso, today)
    const free = val === 'free'
    const want = free ? [] : list(val).map(id => routineMap[id]).filter(Boolean)
    const info = { iso, free, want, source: arr.source, current: arr.ids, currentNames: arr.routines.map(r => r.name), live: arr.live, status: 'same', decision: null }
    dateInfo.push(info)
    if (!free && !want.length) { info.status = 'skip'; continue }
    const untouched = arr.source === 'free' || (arr.source === 'broken' && !arr.routines.length)
    const status = free ? (untouched ? 'same' : 'conflict') : sameIds(arr.ids, want) ? 'same' : untouched ? 'fill' : 'conflict'
    if (status === 'same') { skipped.dates += 1; continue }
    if (status === 'conflict') {
      info.decision = decisions[iso] === 'replace' ? 'replace' : 'keep'
      if (info.decision === 'keep') { info.status = 'conflict'; skipped.dates += 1; continue }
    }
    const before = dayPlan[iso] ?? null
    let after
    if (free) {
      // 自由安排：星期模板在这一天有训练时，只能用「明确休息」把这一天的固定训练拿掉；否则拿掉覆盖即可。
      const wd = new Date(iso + 'T12:00:00').getDay()
      after = list(S?.week?.[wd]).some(id => haveR.has(id)) ? 'rest' : null
    } else after = want[0]
    if (after == null) delete dayPlan[iso]; else dayPlan[iso] = after
    datesTouched = true
    added.dateOverrides.push({ iso, before, after })
    info.status = status === 'fill' ? 'fill' : 'replaced'
  }
  if (datesTouched) patch.dayPlan = dayPlan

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
    measurements: added.measurementDays.length, planDays: added.weekDays.length, dates: added.dateOverrides.length,
    healthDays: added.healthDays.filter(d => !healthDays[d]?.gone).length,
  }
  return { patch, added, skipped, counts, routines: routineInfo, week: weekInfo, dates: dateInfo, stamp: importStamp(S), at: now }
}

/** 导入预览：不写任何东西，只给出逐条结果与这次预览的指纹（保存前用 applyMigratedState 的 lease 核对）。 */
export function previewMigratedImport(S, migrated, opts = {}) {
  return planMigratedImport(S, migrated, { ...opts, decisions: {} })
}

/**
 * 把一份迁移结果并进状态。`lease` 是预览时的指纹：档案或排程在预览之后变过就返回 { stale: true }，
 * 什么都不写，界面重新预览。`decisions` 是逐日确认（见 planMigratedImport）。
 */
export function applyMigratedState(S, migrated, { now = Date.now(), decisions = {}, lease = null, today = todayISO() } = {}) {
  if (lease && lease !== importStamp(S)) return { stale: true, patch: {}, added: emptyAdded(), skipped: emptySkipped(), counts: emptyCounts(), routines: [], week: [], dates: [], stamp: importStamp(S), at: now }
  return planMigratedImport(S, migrated, { decisions, now, today })
}

/**
 * 撤销一次导入：只删 `added` 里记的东西，其余一条不动。返回 { patch, removed }。
 * 每周安排只拿掉这次导入加进去的计划 id；指定日期的覆盖放回导入前的值；
 * 自定义测量字段在没有任何记录还在用时才删。
 */
export function revertMigratedImport(S, added) {
  const patch = {}
  const removed = { workouts: 0, routines: 0, bodyweight: 0, measurements: 0, healthDays: 0, planDays: 0, dates: 0 }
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

  const dateOverrides = list(a.dateOverrides).filter(isMap)
  if (dateOverrides.length) {
    const dayPlan = { ...(isMap(S?.dayPlan) ? S.dayPlan : {}) }
    for (const { iso, before } of dateOverrides) {
      if (before == null) delete dayPlan[iso]; else dayPlan[iso] = before
      removed.dates += 1
    }
    patch.dayPlan = dayPlan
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
