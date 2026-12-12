// Easy Pro 训练计划导入 —— 完整预览 + 「新增到我的计划 / 替换现有计划」两种真实操作。
//
// 上游的导入只有「新增」（lib/plan-share.js mergePlan：一律新 uid 追加，从不覆盖），预览也只有一行
// 汇总。Easy Pro 需要先看清单、再二选一，并且替换必须可逆：
//
//   · 新增：沿用上游 mergePlan，不动现有计划。
//   · 替换：本文件的 replacePlan —— 先把现有计划整份快照进 S.planBackups（可恢复），再把计划换成
//     文件里的计划；**同名计划沿用原 id**，这样按计划统计的进阶历史（lib/progression.js 的
//     sessionsFor）不会因为一次导入而断掉；指针（week / dayPlan / rotation / queue / programmes）
//     一并改写，指向已不存在计划的都清掉。
//   · 两种操作都**绝不写 S.workouts**：历史训练记录不属于计划，导入计划不能改它。
//
// 纯函数：只改传入的草稿（store.update 的 mut），不碰 DOM、不依赖组件。

import { canonicalExId } from './exercises.js'
import { uid } from './format.js'
import { modeOf } from './history.js'
import { t } from './i18n-core.js'
import { importedProgramme, programmeRoutineIds } from './programmes.js'
import { REST } from './rotation.js'
import { convertedBundle, cleanCustom } from './plan-share.js'

export const PLAN_BACKUP_MAX = 5
const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0]   // 周一 → 周日
const clone = v => (v === undefined ? v : JSON.parse(JSON.stringify(v)))
const isMap = v => !!v && typeof v === 'object' && !Array.isArray(v)
const list = v => (Array.isArray(v) ? v : [])
const nameKey = v => String(v ?? '').trim().toLowerCase()

/** 一条动作处方的可读文本：组数 × 次数 / 时长 / 距离，重量与休息。 */
export function prescription(e, unit = 'kg') {
  const mode = modeOf(e)
  const sets = Number(e?.sets) || 0
  let text
  if (mode === 'cardio') text = `${sets || 1} 组 · ${Number(e?.min) || 0} 分钟`
  else if (mode === 'time') text = `${sets} 组 × ${Number(e?.sec) || 0} 秒`
  else if (mode === 'distance') text = `${sets} 组 × ${Number(e?.m) || 0} 米`
  else text = `${sets} 组 × ${Number(e?.reps) || 0} 次${Number(e?.weight) > 0 ? ` · ${e.weight} ${unit}` : ''}`
  if (Number(e?.restSec) > 0) text += ` · 休息 ${e.restSec} 秒`
  else if (e?.restOff === true) text += ' · 不计时'
  return text
}

/**
 * 导入预览：逐计划、逐动作给出名称与处方，计划排在哪几天，以及文件里没能识别的动作。
 * nameOf 由调用方给（动作名要过语言包）。
 */
export function planPreview(bundle, { nameOf = id => String(id) } = {}) {
  const unit = bundle?.unit === 'lb' ? 'lb' : 'kg'
  const week = isMap(bundle?.week) ? bundle.week : {}
  const dayIds = d => [].concat(week[d] || [])
  const routines = list(bundle?.routines).map(r => ({
    id: r?.id,
    name: r?.name || t('Shared routine'),
    days: WEEK_ORDER.filter(d => dayIds(d).includes(r?.id)),
    exercises: list(r?.ex).map(e => ({
      id: e?.id,
      name: nameOf(e?.id),
      text: prescription(e, unit),
      prog: !!e?.prog,
      note: typeof e?.note === 'string' ? e.note : '',
    })),
  }))
  return {
    name: bundle?.name || '',
    unit,
    routines,
    exerciseCount: routines.reduce((n, r) => n + r.exercises.length, 0),
    scheduledDays: WEEK_ORDER.filter(d => dayIds(d).length).length,
    dropped: list(bundle?.droppedList).map(d => ({ id: d?.id ?? null, name: d?.name || '', routine: d?.routine || '' })),
    programmes: list(bundle?.programmes).map(p => (typeof p?.name === 'string' ? p.name : '')).filter(Boolean),
  }
}

/** 现有计划的整份快照，替换前写入、恢复时读回。不含训练记录。 */
function snapshotOf(s, now) {
  return {
    at: now,
    routines: clone(list(s.routines)),
    week: clone(isMap(s.week) ? s.week : {}),
    dayPlan: clone(isMap(s.dayPlan) ? s.dayPlan : {}),
    rotation: clone(s.rotation ?? null),
    queue: clone(s.queue ?? null),
    programmes: clone(isMap(s.programmes) ? s.programmes : {}),
    programme: clone(s.programme ?? null),
    _ts: now,
  }
}

/**
 * 用文件里的计划替换现有计划（call inside store.update）。
 *
 * 返回 { routines, ids, kept, removed, backupId, programmes }：
 *   kept    沿用了原 id 的计划（进阶历史不断）
 *   removed 被替换掉、不再存在的原计划 id
 *   backupId 快照 id，restorePlanBackup(s, backupId) 可整体还原
 */
export function replacePlan(s, bundle, { now = Date.now() } = {}) {
  const destination = s.unit === 'lb' ? 'lb' : 'kg'
  const source = convertedBundle(bundle, destination)
  const backupId = 'pb-' + now.toString(36) + Math.random().toString(36).slice(2, 6)
  const before = list(s.routines)
  const beforeById = new Map(before.map(r => [r.id, r]))
  const beforeByName = new Map(before.map(r => [nameKey(r.name), r.id]))

  // 自定义动作：和上游一样，同名同部位复用，否则新增。
  s.customEx = list(s.customEx)
  const exIdMap = {}
  for (const c of list(source.customEx)) {
    const same = s.customEx.find(x => nameKey(x.n) === nameKey(c.n) && x.bp === c.bp)
    if (same) { exIdMap[c.id] = same.id; continue }
    const nid = uid()
    exIdMap[c.id] = nid
    const clean = cleanCustom(c)
    s.customEx.push({ ...clean, id: nid, ...(clean.secondaries ? { sm: clean.secondaries } : {}), custom: true })
  }

  // 计划 id：文件里的 id 你已经有且同名 → 沿用；否则同名计划沿用原 id；都没有才新开。
  const taken = new Set()
  const ridMap = {}
  const routines = list(source.routines).map(r => {
    const key = nameKey(r.name)
    let id = null
    if (beforeById.has(r.id) && nameKey(beforeById.get(r.id).name) === key && !taken.has(r.id)) id = r.id
    else if (beforeByName.has(key) && !taken.has(beforeByName.get(key))) id = beforeByName.get(key)
    if (!id) id = uid()
    taken.add(id)
    ridMap[r.id] = id
    return {
      id,
      name: r.name || t('Shared routine'),
      emoji: r.emoji,
      ...(r.prog ? { prog: r.prog } : {}),
      ...(r.excludeFromProgression === true ? { excludeFromProgression: true } : {}),
      ex: list(r.ex).map(e => ({ ...e, id: exIdMap[e.id] || canonicalExId(e.id) })),
    }
  })
  const alive = new Set(routines.map(r => r.id))
  // 原计划 → 新计划（按名字接上），给轮换与旧指针改写用。
  const oldToNew = new Map()
  for (const old of before) {
    if (alive.has(old.id)) { oldToNew.set(old.id, old.id); continue }
    const hit = routines.find(r => nameKey(r.name) === nameKey(old.name))
    if (hit) oldToNew.set(old.id, hit.id)
  }
  const remap = id => (id === REST ? REST : alive.has(id) ? id : oldToNew.get(id) || null)

  // 先快照，再动任何东西：恢复时读回的就是这份。
  const backups = { ...(isMap(s.planBackups) ? s.planBackups : {}), [backupId]: snapshotOf(s, now) }
  const newest = Object.entries(backups).sort((a, b) => (Number(b[1]?.at) || 0) - (Number(a[1]?.at) || 0)).slice(0, PLAN_BACKUP_MAX)
  s.planBackups = Object.fromEntries(newest)

  s.routines = routines

  // 每周安排：文件里怎么排就怎么排（文件没排就清空，替换不混两套计划）。
  const week = {}
  for (const [d, val] of Object.entries(isMap(source.week) ? source.week : {})) {
    const ids = [].concat(val).map(oldId => ridMap[oldId]).filter(Boolean)
    if (ids.length) week[d] = ids
  }
  s.week = week

  // 某一天的临时指定：还指向现有计划的保留，其余清掉。
  const dayPlan = {}
  for (const [iso, id] of Object.entries(isMap(s.dayPlan) ? s.dayPlan : {})) {
    if (id === REST || alive.has(id)) dayPlan[iso] = id
  }
  s.dayPlan = dayPlan

  // 轮换：按名字接上还在的计划；一个都接不上就没有轮换了。
  if (isMap(s.rotation)) {
    const seq = list(s.rotation.sequence).map(remap).filter(x => x != null)
    s.rotation = seq.length ? { ...s.rotation, sequence: seq } : null
  }
  // 浮动周（队列）记录的是「这一周已经练到哪」，换计划后不再成立：一律清空，由用户重新开始一轮。
  s.queue = null

  // 周期计划：原有周期里排的计划都不在了就删掉；正在进行的那个被删就停掉。
  const programmes = {}
  for (const [id, p] of Object.entries(isMap(s.programmes) ? s.programmes : {})) {
    if (programmeRoutineIds(s, p).length) programmes[id] = p
  }
  let imported = 0
  for (const p of list(source.programmes)) {
    const got = importedProgramme(p, ridMap, exIdMap, now)
    if (!got) continue
    programmes[got.id] = got
    imported++
  }
  s.programmes = programmes
  if (isMap(s.programme) && !programmes[s.programme.id]) s.programme = null

  return {
    routines: routines.length,
    ids: routines.map(r => r.id),
    kept: routines.filter(r => beforeById.has(r.id)).map(r => r.id),
    removed: before.filter(r => !alive.has(r.id)).map(r => r.id),
    backupId,
    programmes: imported,
  }
}

/** 把替换前的计划整体还原（call inside store.update）。快照不存在时返回 false。 */
export function restorePlanBackup(s, backupId) {
  const snap = isMap(s.planBackups) ? s.planBackups[backupId] : null
  if (!snap) return false
  s.routines = clone(list(snap.routines))
  s.week = clone(isMap(snap.week) ? snap.week : {})
  s.dayPlan = clone(isMap(snap.dayPlan) ? snap.dayPlan : {})
  s.rotation = clone(snap.rotation ?? null)
  s.queue = clone(snap.queue ?? null)
  s.programmes = clone(isMap(snap.programmes) ? snap.programmes : {})
  s.programme = clone(snap.programme ?? null)
  const rest = { ...s.planBackups }
  delete rest[backupId]
  s.planBackups = rest
  return true
}

/** 现有快照列表，新的在前：{ id, at, routines }。 */
export const planBackupsOf = S => Object.entries(isMap(S?.planBackups) ? S.planBackups : {})
  .map(([id, b]) => ({ id, at: Number(b?.at) || 0, routines: list(b?.routines).length }))
  .sort((a, b) => b.at - a.at)
