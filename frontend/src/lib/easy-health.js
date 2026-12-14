// 轻量健康记录（饮水 / 睡眠 / 营养四项 / 步数）与个人目标，以及旧版健康数据的迁移。
//
// 状态：
//   S.healthDays = { [iso]: { water, sleep, energy, protein, carb, fat, steps, sleepDetails?, more?, _ts } | { gone: true, _ts } }
//   S.healthGoal = null | { type: 'maintain' | 'cut' | 'gain', … }
//
// healthDays 按天逐条盖章（lib/sync-merge.js STAMPED_MAPS），所以「清空一天」写成一条带章的墓碑
// （gone），而不是把键删掉 —— 删掉的键在合并时会被另一台设备还留着的那一天带回来。
// healthGoal 是普通设置，按整项盖章。
//
// 旧版（第三代）的健康数据不在训练备份的 data 里：本机模式在 localStorage，账户模式在
// data._manualHealth（每项一条 { seq, payload: { profileId, part, day, value } }，value === null
// 表示已删除），导出文件是 { version: 3, profileId, profileName, profile, records, library }。
// 两种来源都转成上面的状态：只写读得懂的数值，读不懂的逐条进报告，绝不猜；原数据一律不动。
// 餐食与食物库不迁（第四代没有餐食记录），报告里给出条数 —— 旧版导出文件仍是它们的唯一来源。

import { readingsOf } from './weigh-ins.js'
import { measurementValue } from './measurements.js'
import { xiaomiSummary } from './easy-xiaomi.js'

// 小数位统一为 1：旧版这几个指标就是一位小数，迁移时一位都不改。
export const HEALTH_FIELDS = Object.freeze([
  { id: 'water', name: '饮水', unit: 'ml', max: 10000, decimals: 1 },
  { id: 'sleep', name: '睡眠', unit: '小时', max: 24, decimals: 1 },
  { id: 'energy', name: '热量', unit: 'kcal', max: 10000, decimals: 1 },
  { id: 'protein', name: '蛋白质', unit: 'g', max: 1000, decimals: 1 },
  { id: 'carb', name: '碳水', unit: 'g', max: 1500, decimals: 1 },
  { id: 'fat', name: '脂肪', unit: 'g', max: 1000, decimals: 1 },
  { id: 'steps', name: '步数', unit: '步', max: 100000, decimals: 1 },
])
export const HEALTH_GOALS = Object.freeze([
  { id: 'maintain', name: '维持塑形' },
  { id: 'cut', name: '减脂保肌' },
  { id: 'gain', name: '增肌增重' },
])
/** 饮水快捷加减的容量（ml）。 */
export const WATER_STEPS = Object.freeze([250, 500])

const FIELD_BY_ID = Object.fromEntries(HEALTH_FIELDS.map(f => [f.id, f]))
const GOAL_IDS = HEALTH_GOALS.map(g => g.id)
// 旧版个人目标里的数值字段：[最小, 最大, 小数位]。第四代只把目标类型用在界面上，其余字段
// 原样留着（不丢），读不了的逐条进报告。
const GOAL_NUMBERS = {
  height: [120, 230, 1], birthYear: [1900, 2100, 0], weight: [30, 250, 1], stepsGoal: [0, 100000, 0],
  offset: [-500, 500, 0], fatPercent: [20, 35, 0], extraWater: [0, 2000, 0],
}
const GOAL_ENUMS = { sex: ['m', 'f'], weightMode: ['auto', 'manual'], activity: [1.2, 1.45, 1.6, 1.75] }
// 旧版一天里第四代不显示、但仍然有用的四个数值：原样放进 `more`，不丢。
const LEGACY_MORE = ['trainingMinutes', 'vegetables', 'fruit', 'fiber']
// 旧版一天里跟着餐食 / 目标计算走的字段：没有餐食记录就没有意义，只计数、不迁。
const LEGACY_AUX = ['target', 'nutritionRemainder', 'nutritionOverride', 'waterRevision']

const isMap = v => !!v && typeof v === 'object' && !Array.isArray(v)
const list = v => (Array.isArray(v) ? v : [])
const clone = v => JSON.parse(JSON.stringify(v))
/** 一个真的存在的日期（2026-13-01 这种不存在的日子不算）。 */
const isDay = v => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(v || ''))) return false
  const [y, m, d] = String(v).split('-').map(Number)
  const dt = new Date(y, m - 1, d)
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d
}
const blank = raw => raw == null || String(raw).trim() === ''

/**
 * 一个字段的输入 → { ok, value }。空串是「清空」（value: null）；读不了或超出范围是 ok: false。
 * 数值保留一位小数。
 */
export function readHealthInput(fieldId, raw) {
  const f = FIELD_BY_ID[fieldId]
  if (!f) return { ok: false, value: null }
  if (blank(raw)) return { ok: true, value: null }
  const n = Number(raw)
  if (!Number.isFinite(n) || n < 0 || n > f.max) return { ok: false, value: null }
  const k = 10 ** f.decimals
  return { ok: true, value: Math.round(n * k) / k }
}

/** 这一天（已删除的墓碑不算）。 */
export function healthDayOf(S, iso) {
  const v = isMap(S?.healthDays) ? S.healthDays[iso] : null
  return isMap(v) && !v.gone ? v : null
}

/** 所有有记录的日子，按日期从早到晚。 */
export function healthDaysOf(S) {
  const days = isMap(S?.healthDays) ? S.healthDays : {}
  return Object.entries(days)
    .filter(([d, v]) => isDay(d) && isMap(v) && !v.gone)
    .map(([d, v]) => ({ ...v, d }))
    .sort((a, b) => a.d.localeCompare(b.d))
}

/**
 * 写入一天的若干字段（null / 读不了的值清空该字段）。一天里什么都不剩就写成墓碑。
 * 返回写进去的那一条。必须在 store.update 里调用。
 */
export function setHealthValues(S, iso, patch, { now = Date.now() } = {}) {
  if (!isDay(iso)) return null
  const days = { ...(isMap(S.healthDays) ? S.healthDays : {}) }
  const cur = isMap(days[iso]) && !days[iso].gone ? { ...days[iso] } : {}
  for (const [k, v] of Object.entries(patch || {})) {
    if (!FIELD_BY_ID[k]) continue
    const clean = readHealthInput(k, v)
    if (clean.ok && clean.value != null) cur[k] = clean.value; else delete cur[k]
  }
  const left = Object.keys(cur).filter(k => k !== '_ts').length
  const entry = left ? { ...cur, _ts: now } : { gone: true, _ts: now }
  days[iso] = entry
  S.healthDays = days
  return entry
}

/** 这一天加（减）多少毫升水；减到 0 以下就是清空。返回新的饮水量（清空后为 null）。 */
export function addWater(S, iso, ml, { now = Date.now() } = {}) {
  if (!isDay(iso)) return null
  const step = Number(ml)
  if (!Number.isFinite(step) || step === 0) return healthDayOf(S, iso)?.water ?? null
  const cur = healthDayOf(S, iso)?.water || 0
  const next = Math.min(FIELD_BY_ID.water.max, cur + step)
  setHealthValues(S, iso, { water: next > 0 ? next : null }, { now })
  return next > 0 ? next : null
}

/** 清空一天（写成墓碑，另一台设备还留着的那一天不会把它带回来）。 */
export function deleteHealthDay(S, iso, { now = Date.now() } = {}) {
  if (!isDay(iso) || !isMap(S.healthDays) || !(iso in S.healthDays)) return false
  S.healthDays = { ...S.healthDays, [iso]: { gone: true, _ts: now } }
  return true
}

/** 个人目标（没有设置过就是 null）：增肌 / 减脂 / 维持塑形三选一，一处设置。 */
export function healthGoalOf(S) {
  const g = S?.healthGoal
  return isMap(g) && GOAL_IDS.includes(g.type) ? g : null
}

/** 设置个人目标；`goal.type` 必须是三种之一，其余已知字段读得了才留。返回存进去的目标。 */
export function setHealthGoal(S, goal) {
  const clean = cleanGoal(goal)
  if (!clean.goal) return null
  S.healthGoal = clean.goal
  return clean.goal
}

/** 一天里手填的数字排成一行；没有任何数字就是空串。 */
export function dayLine(day) {
  if (!day) return ''
  return HEALTH_FIELDS.filter(f => day[f.id] != null).map(f => `${f.name} ${day[f.id]} ${f.unit}`).join(' · ')
}

/** 一天的一行摘要（给页面标题下的说明用）；这一天没有记录就是空串。 */
export function healthLine(S, iso) {
  return dayLine(healthDayOf(S, iso))
}

/**
 * 记录历史：手动健康记录与身体数据按日期整合，按天一行（从新到旧）。
 *   · manual  这一天手填的健康数字（没有就是 null）
 *   · typed   这一天手填的体重 / 体脂率（没有就是 null）
 *   · device  这一天设备读到的体重 / 体脂率 / 睡眠 / 步数 / 静息心率（没有就是 null）
 * 没有读数的项是 null：不补零、不换算；只留至少有一项可显示的日子。设备读数与手填分开记来源，
 * 页面按来源如实标注。`readings` 是 xiaomiSummary(S).readings，调用方已经算好时直接传进来。
 */
export function healthHistoryOf(S, readings = xiaomiSummary(S).readings) {
  const rows = new Map()
  const rowOf = d => {
    if (!isDay(d)) return null
    let row = rows.get(d)
    if (!row) { row = { d, manual: null, typed: null, device: null }; rows.set(d, row) }
    return row
  }
  for (const day of healthDaysOf(S)) rowOf(day.d).manual = day
  const bodyMeta = isMap(S?.xiaomiReadings) ? S.xiaomiReadings : {}
  const dailyMeta = isMap(S?.xiaomiDaily) ? S.xiaomiDaily : {}
  for (const r of readings) {
    const row = rowOf(r.d)
    if (!row) continue
    const meta = bodyMeta[r.d] || dailyMeta[r.d]
    row.device = {
      source: meta?.source || null, device: meta?.device || null,
      bodyFat: bodyMeta[r.d] ? r.bodyFat ?? null : null,
      sleep: r.values['xm-sleep-min'] ?? null,
      steps: r.values['xm-steps'] ?? null,
      restingHr: r.values['xm-resting-hr'] ?? null,
      weight: null,
    }
  }
  for (const e of list(S?.bodyweight)) {
    if (!e?.d || !isDay(e.d)) continue
    const rs = readingsOf(e)
    const read = rs.find(r => r.src), typed = rs.find(r => !r.src)
    if (read) { const row = rowOf(e.d); row.device = { ...(row.device || { source: null, device: null, bodyFat: null, sleep: null, steps: null, restingHr: null }), weight: read.w } }
    if (typed) { const row = rowOf(e.d); row.typed = { ...(row.typed || {}), weight: typed.w } }
  }
  for (const e of list(S?.measurements)) {
    if (!e?.d || !isDay(e.d) || bodyMeta[e.d]) continue
    const fat = measurementValue(e, 'bodyFat')
    if (fat != null) { const row = rowOf(e.d); row.typed = { ...(row.typed || {}), bodyFat: fat } }
  }
  const shown = row => !!row && (HEALTH_FIELDS.some(f => row.manual?.[f.id] != null) || row.typed?.weight != null || row.typed?.bodyFat != null
    || ['weight', 'bodyFat', 'sleep', 'steps', 'restingHr'].some(k => row.device?.[k] != null))
  return [...rows.values()].filter(shown).sort((a, b) => b.d.localeCompare(a.d))
}

/** 旧版个人目标 → 第四代的身体目标；读不了的字段逐条进 `pending`。 */
function cleanGoal(raw) {
  const pending = []
  if (!isMap(raw)) return { goal: null, pending }
  // 旧版把目标类型叫 `goal`，第四代存成 `type`。
  const type = GOAL_IDS.includes(raw.type) ? raw.type : GOAL_IDS.includes(raw.goal) ? raw.goal : null
  if (!type) return { goal: null, pending: [{ field: 'goal', value: raw.type ?? raw.goal ?? null, reason: 'unreadable-goal' }] }
  const goal = { type }
  for (const [k, [lo, hi, decimals]] of Object.entries(GOAL_NUMBERS)) {
    if (blank(raw[k])) continue
    const n = Number(raw[k])
    if (!Number.isFinite(n) || n < lo || n > hi) { pending.push({ field: k, value: raw[k], reason: 'unreadable-goal-field' }); continue }
    goal[k] = Math.round(n * 10 ** decimals) / 10 ** decimals
  }
  for (const [k, allowed] of Object.entries(GOAL_ENUMS)) {
    if (blank(raw[k])) continue
    const ok = allowed.some(x => x === raw[k] || (typeof x === 'number' && Number(raw[k]) === x))
    if (ok) goal[k] = typeof allowed[0] === 'number' ? Number(raw[k]) : raw[k]
    else pending.push({ field: k, value: raw[k], reason: 'unreadable-goal-field' })
  }
  // 旧版保存个人目标时必须勾选「适用于一般健康成年人的参考算法」；没勾的只记一笔，不写。
  if (raw.adult === true) goal.adult = true
  else if ('adult' in raw) pending.push({ field: 'adult', value: raw.adult, reason: 'unreadable-goal-field' })
  return { goal, pending }
}

/**
 * 旧版的一天 → 第四代的一天。`row === null` 是旧版里这一天已被删除（写成墓碑）。
 * 返回 { entry, pending, skipped }；entry 为 null 表示这一天什么都没读到（不写）。
 */
function convertDay(day, row, now) {
  const pending = []
  const skipped = { mealItems: 0, aux: 0 }
  if (row === null) return { entry: { gone: true, _ts: now }, pending, skipped }
  if (!isMap(row)) return { entry: null, pending: [{ day, field: null, reason: 'unreadable-row' }], skipped }
  const entry = {}
  const values = isMap(row.values) ? row.values : null
  if (values) {
    for (const f of HEALTH_FIELDS) {
      if (!(f.id in values)) continue
      const r = readHealthInput(f.id, values[f.id])
      if (!r.ok) pending.push({ day, field: f.id, value: values[f.id], reason: 'unreadable-value' })
      else if (r.value != null) entry[f.id] = r.value
    }
    const more = {}
    for (const k of LEGACY_MORE) {
      if (blank(values[k])) continue
      const n = Number(values[k])
      if (!Number.isFinite(n) || n < 0 || n > 1e7) { pending.push({ day, field: k, value: values[k], reason: 'unreadable-value' }); continue }
      more[k] = Math.round(n * 10) / 10
    }
    if (Object.keys(more).length) entry.more = more
  } else {
    pending.push({ day, field: 'values', reason: 'unreadable-row' })
  }
  // 入睡 / 起床 / 夜间清醒：原样保留（页面只显示，不改写）。
  if (isMap(row.sleepDetails)) entry.sleepDetails = clone(row.sleepDetails)
  if (list(row.meals).length) skipped.mealItems = row.meals.length
  for (const k of LEGACY_AUX) if (row[k] != null && (!isMap(row[k]) || Object.keys(row[k]).length)) skipped.aux += 1
  if (!Object.keys(entry).length) return { entry: null, pending, skipped }
  entry._ts = now
  return { entry, pending, skipped }
}

function emptyReport(source) {
  return {
    source, profileId: null, days: 0, tombstones: 0, goal: false, pending: [],
    notMigrated: { mealDays: 0, mealItems: 0, auxFields: 0, library: 0, otherProfiles: 0 },
  }
}

function finishReport(report, days, goal, tally) {
  report.days = Object.values(days).filter(v => isMap(v) && !v.gone).length
  report.tombstones = Object.values(days).filter(v => isMap(v) && v.gone).length
  report.goal = !!goal
  report.notMigrated.mealDays = tally.mealDays
  report.notMigrated.mealItems = tally.mealItems
  report.notMigrated.auxFields = tally.aux
  report.notMigrated.library = tally.library
  return { healthGoal: goal, healthDays: days, report }
}

/**
 * 旧版本机模式导出的健康文件（{ version: 3, profileId, profileName, profile, records, library }）
 * → { healthGoal, healthDays, report }。`profileId` 给定时必须与文件里的归属一致，否则报错
 * （不猜归属）。读不了的数值逐条进 `report.pending`，餐食与食物库只计数。
 */
export function migrateHealthExport(json, { profileId = null, now = Date.now() } = {}) {
  if (!isMap(json) || json.version !== 3 || !isMap(json.records)) throw new Error('not-a-health-export')
  const owner = typeof json.profileId === 'string' && json.profileId ? json.profileId : null
  if (profileId && owner && profileId !== owner) throw new Error('profile-mismatch')
  const report = emptyReport('export')
  report.profileId = owner
  const days = {}
  const tally = { mealDays: 0, mealItems: 0, aux: 0, library: 0 }
  for (const [day, row] of Object.entries(json.records)) {
    if (!isDay(day)) { report.pending.push({ day, field: null, reason: 'bad-date' }); continue }
    const out = convertDay(day, row, now)
    report.pending.push(...out.pending)
    if (out.skipped.mealItems) { tally.mealDays += 1; tally.mealItems += out.skipped.mealItems }
    tally.aux += out.skipped.aux
    if (out.entry) days[day] = out.entry
  }
  const goal = cleanGoal(json.profile)
  report.pending.push(...goal.pending)
  if (list(json.library).length) tally.library = json.library.length
  else if (isMap(json.library)) tally.library = Object.keys(json.library).length
  return finishReport(report, days, goal.goal, tally)
}

/**
 * 旧版账户模式的健康记录（data._manualHealth：{ [itemId]: { seq, payload: { profileId, part, day, value } } }）
 * → { healthGoal, healthDays, report }。`profileId` 必须给出：别的档案的记录一条也不碰，只计数。
 * `value === null` 的一天写成墓碑（保持「已删除」）。
 */
export function migrateManualHealth(records, { profileId = null, now = Date.now() } = {}) {
  if (!isMap(records)) throw new Error('not-manual-health')
  if (!profileId) throw new Error('profile-required')
  const report = emptyReport('manual')
  report.profileId = profileId
  const days = {}
  const tally = { mealDays: 0, mealItems: 0, aux: 0, library: 0 }
  let goal = null, goalSeq = -1
  for (const [id, row] of Object.entries(records)) {
    const payload = isMap(row) && isMap(row.payload) ? row.payload : null
    if (!payload || typeof payload.profileId !== 'string') { report.pending.push({ id, field: null, reason: 'unreadable-item' }); continue }
    if (payload.profileId !== profileId) { report.notMigrated.otherProfiles += 1; continue }
    const part = payload.part
    if (part === 'day') {
      if (!isDay(payload.day)) { report.pending.push({ id, field: null, reason: 'bad-date' }); continue }
      if (payload.value !== null && !isMap(payload.value)) { report.pending.push({ id, field: null, reason: 'unreadable-item' }); continue }
      const out = convertDay(payload.day, payload.value, now)
      report.pending.push(...out.pending.map(p => ({ id, ...p })))
      if (out.skipped.mealItems) { tally.mealDays += 1; tally.mealItems += out.skipped.mealItems }
      tally.aux += out.skipped.aux
      if (out.entry) days[payload.day] = out.entry
    } else if (part === 'profile') {
      const seq = Number(row.seq) || 0
      if (seq < goalSeq) continue
      const clean = cleanGoal(payload.value)
      report.pending.push(...clean.pending.map(p => ({ id, ...p })))
      goalSeq = seq
      goal = clean.goal
    } else if (part === 'library') {
      tally.library += list(payload.value).length || (isMap(payload.value) ? Object.keys(payload.value).length : 0)
    } else {
      report.pending.push({ id, field: null, reason: 'unknown-part' })
    }
  }
  return finishReport(report, days, goal, tally)
}
