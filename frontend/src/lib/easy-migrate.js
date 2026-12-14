// 旧版 Easy Pro（schema 1）→ 第四代状态文档的迁移。
//
// 这一层只做**没有歧义**的转换，并且**从不猜测**：
//   · 训练组按 (档案, 日期) 聚合成一次训练，动作按出现顺序成条目，**保留原 set id**（写在 `sid` 上）。
//   · 计重语义显式换算并逐条记录：total / bar 原样是总重量；dumbbell（每只）写成 openGym 的
//     `dbLoad: 'each'`；body 写成自重动作（w 是附加重量）；assisted 只有映射到的动作本身是助力类
//     才写；plates（每侧挂片）**必须给出杠铃重量**才换算成总重量，否则不写。
//   · 计时动作（movement.timed，或 `preset:plank`）的旧版 `reps` 是**秒数**，写成 openGym 的
//     `{ sec, w }` 行 + `mode: 'time'`。
//   · 单侧动作（set.perSide / movement.perSide）的旧版 `reps` 是**每侧次数**，写成一条 openGym 的
//     `sides: { L, R }` 行（标量 r 是两侧之和，由 lib/workout-model.js 的 syncSideAggregate 算）。
//     「既计时又单侧」在 openGym 里是另一种排法（每组左右各一行），不迁。
//   · 身体指标（体脂 / 骨骼肌 / 胸围 / 腰围 / 臀围）→ openGym 测量记录；骨骼肌量不在内置字段里，
//     写成自定义测量 `xm-skeletal-muscle`（与小米健康读到的同一个量共用同一个字段）。
//   · 个性化计划日 → openGym 的 routines + week（周一=1 … 周六=6、周日=0）。组数取 `targetSets`
//     或目标文本开头的「N 组」；读不出、映射不到动作、或单侧写法有歧义的条目进 `planPending`。
//   · 健康记录（账户模式在 `backup._manualHealth`，本机模式是另给的一份导出文件 `healthExport`）
//     → `healthDays` / `healthGoal`（lib/easy-health.js）：只迁饮水 / 睡眠 / 营养四项 / 步数与身体目标，
//     餐食与食物库不迁、只计数。
//   · 未知计重方式、没能映射到动作库的动作、读不出的数值……一律进报告（`pending` / `planPending` /
//     `metricPending`），原记录留在报告里，**不写进新状态、不丢弃**。
//   · 计划版本历史、其它运动、更正备份、待同步队列本刀不迁，报告里给出条数。
//
// 报告带校验值（已迁移与未迁移各自的 set id 哈希、Σ 重量×次数），便于人工核对「一条不少、一条没改」。
// `complete` 恒为 false：本工具不声称迁移已完成。

import { EXIDX, isAssisted, isBodyweightEq } from './exercises.js'
import { LEGACY_MOVE_EXIDS } from './easy-gymmap-venue.js'
import { legacyMovement } from './easy-legacy-moves.js'
import { migrateHealthExport, migrateManualHealth } from './easy-health.js'
import { normalizeMeasurementEntry } from './measurements.js'
import { syncSideAggregate } from './workout-model.js'

export const MIGRATION_VERSION = 2
const MODES = ['total', 'plates', 'dumbbell', 'assisted', 'bar', 'body']
// 旧版身体指标 → openGym 测量。骨骼肌量复用小米健康那条自定义测量（同 id、同单位），不另起字段。
const MUSCLE_FIELD = { id: 'xm-skeletal-muscle', name: '骨骼肌量', unit: 'kg' }
const METRIC_KEYS = ['bodyFat', 'skeletalMuscle', 'chest', 'waist', 'hips']
// 能写进测量记录的范围；超出范围的读数不写、逐条进报告（长度与重量必须大于 0，与 measurements.js 一致）。
const METRIC_RANGE = { bodyFat: [0, 100], skeletalMuscle: [0, 300], chest: [0, 500], waist: [0, 500], hips: [0, 500] }
const DAY_NAMES = ['', '周一', '周二', '周三', '周四', '周五', '周六', '周日']

const isMap = v => !!v && typeof v === 'object' && !Array.isArray(v)
const list = v => (Array.isArray(v) ? v : [])
const num = v => (v == null || v === '' ? null : Number(v))
const isDay = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)

/** 32 位 FNV-1a：只用来比对两份清单是否一致，不是安全哈希。 */
export function checksum(ids) {
  let h = 0x811c9dc5
  for (const id of ids) {
    const s = String(id)
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0 }
    h ^= 0x2c
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return h.toString(16).padStart(8, '0')
}

/** 旧动作 → openGym 动作 id：先按 slug（preset:xxx），再按动作中文名；都必须真的在动作库里。 */
export function resolveExercise(movement, moveExIds = LEGACY_MOVE_EXIDS) {
  if (!movement) return null
  const id = String(movement.id || '')
  const bySlug = id.startsWith('preset:') ? list(moveExIds[id.slice(7)]) : []
  const byName = list(moveExIds[String(movement.name || '').trim()])
  for (const exId of [...bySlug, ...byName]) if (EXIDX[exId]) return exId
  return null
}

/** 旧版里这个动作是否按时间记录（平板支撑是唯一写死的计时动作）。 */
const isTimedMove = (movement, movementId) => Boolean(movement?.timed || movementId === 'preset:plank')

/** 计重换算：返回 { w, target, conversion }，换不了就 { pending }。 */
function loadOf(set, exId, barWeights) {
  const mode = String(set.mode || '')
  if (!MODES.includes(mode)) return { pending: 'mode' }
  const weight = num(set.weight)
  if (weight != null && (!Number.isFinite(weight) || weight < 0 || weight > 2000)) return { pending: 'weight' }
  const target = {}
  let w = null
  let conversion = null
  if (mode === 'total' || mode === 'bar') {
    if (weight == null) return { pending: 'weight' }
    w = weight
  } else if (mode === 'body') {
    if (!isBodyweightEq(exId)) return { pending: 'body-mismatch' }
    target.bodyweight = true
    w = weight ?? 0
  } else if (mode === 'dumbbell') {
    if (weight == null) return { pending: 'weight' }
    target.dbLoad = 'each'
    w = weight
    conversion = { from: 'dumbbell', to: 'dbLoad:each', detail: `每只 ${weight} kg` }
  } else if (mode === 'assisted') {
    if (weight == null) return { pending: 'weight' }
    if (!isAssisted(exId)) return { pending: 'assisted-mismatch' }
    w = weight
  } else {
    if (weight == null) return { pending: 'weight' }
    const bar = num(barWeights[set.equipmentId] ?? barWeights[set.movementId] ?? barWeights['*'])
    if (bar == null || !(bar >= 0)) return { pending: 'plates-no-bar' }
    w = bar + 2 * weight
    conversion = { from: 'plates', to: 'total', detail: `${bar} + 2 × ${weight} = ${w}` }
  }
  return { w, target, conversion }
}

/** 一组记录 → openGym 的组行；换不了就说明原因。`mode` 是这一行所属条目的记录方式。 */
export function convertSet(set, movement, exId, barWeights = {}) {
  const reps = num(set.reps)
  if (!Number.isInteger(reps) || reps < 1 || reps > 999) return { pending: 'reps' }
  const mode = String(set.mode || '')
  if (!MODES.includes(mode)) return { pending: 'mode' }
  const setType = set.setType === 'warmup' ? 'warmup' : set.setType === 'work' ? 'work' : null
  if (!setType) return { pending: 'set-type' }
  const load = loadOf(set, exId, barWeights)
  if (load.pending) return load
  const timed = isTimedMove(movement, set.movementId)
  const perSide = Boolean(set.perSide || movement?.perSide)
  if (timed && perSide) return { pending: 'timed-per-side' }
  const effort = set.rir != null && Number.isFinite(Number(set.rir)) ? { rir: Number(set.rir) } : {}
  const tail = { ...(setType === 'warmup' ? { phase: 'warmup' } : {}), ...(set.note ? { note: String(set.note) } : {}) }
  if (timed) {
    // 旧版计时动作的 reps 是秒数；openGym 的计时行是 { sec, w }。
    return { row: { sec: reps, w: load.w, done: true, sid: set.id, ...tail, ...effort }, target: load.target, mode: 'time', conversion: load.conversion }
  }
  if (perSide) {
    // 旧版单侧记录的 reps 是每侧次数；openGym 的单侧行两侧分开记，标量 r 是两侧之和。
    const side = { w: load.w, r: reps, done: true, ...effort }
    const row = syncSideAggregate({ sid: set.id, sides: { L: side, R: { ...side } }, ...tail })
    return { row, target: { side: true, ...load.target }, mode: 'reps', conversion: load.conversion }
  }
  return { row: { w: load.w, r: reps, done: true, sid: set.id, ...tail, ...effort }, target: load.target, mode: 'reps', conversion: load.conversion }
}

// ---- 身体指标 -------------------------------------------------------------------------------

/** 一个指标读数：null（没填）、'invalid'（填了但读不了）或数值。 */
function metricValue(key, raw) {
  const v = num(raw)
  if (v == null) return null
  const [lo, hi] = METRIC_RANGE[key]
  if (!Number.isFinite(v) || v < lo || v > hi || (key !== 'bodyFat' && v <= 0)) return 'invalid'
  return v
}

/** 旧版身体指标行 → openGym 测量记录；读不了的字段逐条进 `invalid`。 */
function convertBodyMetrics(bodyRows) {
  const measurements = []
  const invalid = []
  let values = 0
  let hasMuscle = false
  for (const row of bodyRows.filter(b => isDay(b.day))) {
    const raw = { d: row.day }
    const bad = []
    for (const key of METRIC_KEYS) {
      const v = metricValue(key, row[key])
      if (v === null) continue
      if (v === 'invalid') { bad.push(key); continue }
      values += 1
      if (key === 'skeletalMuscle') { hasMuscle = true; raw.other = [{ id: MUSCLE_FIELD.id, name: MUSCLE_FIELD.name, value: v, unit: MUSCLE_FIELD.unit }] }
      else raw[key] = v
    }
    if (bad.length) invalid.push({ id: row.id ?? null, day: row.day, fields: bad })
    if (METRIC_KEYS.some(k => raw[k] != null) || raw.other) measurements.push(normalizeMeasurementEntry(raw, hasMuscle ? [MUSCLE_FIELD] : []))
  }
  measurements.sort((a, b) => a.d.localeCompare(b.d))
  return { measurements, invalid, values, customMeasurements: hasMuscle ? [{ ...MUSCLE_FIELD, enabled: true }] : [] }
}

// ---- 个性化计划 -----------------------------------------------------------------------------

// 与旧版 GymRecordCore.isPlanVersion 相同的判定：带日期的版本快照，不是当前计划。
const isPlanVersion = p => Boolean(p?.version && isMap(p.version.days) && isDay(p.version.from) && p.id === `plan:${p.profileId}:revision:${p.version.from}`)

/** 旧版 customDaysFor：先合并整周 `days`，再让 `planDay` 项覆盖同一天（后者优先）。 */
export function customDaysOf(plans, profileId) {
  const days = {}
  for (const plan of list(plans)) {
    if (!isMap(plan) || plan.profileId !== profileId) continue
    if (!isPlanVersion(plan) && plan.entryType !== 'planDay' && isMap(plan.days)) Object.assign(days, plan.days)
  }
  for (const plan of list(plans)) {
    if (!isMap(plan) || plan.profileId !== profileId) continue
    if ((plan.entryType === 'planDay' || plan.weekday != null) && isMap(plan.dayPlan)) days[String(plan.weekday)] = plan.dayPlan
  }
  return days
}

// 旧版在没有保存 planDay 时，实际仍会根据训练人的模板推导周一至周日。
// 迁移不能把“没有显式计划项”误当成“没有计划”：只在备份明确带有模板键时还原，
// 未知模板继续列为待确认，避免猜错训练人的课表。
const LEGACY_TEMPLATE_DAYS = {
  balanced: {
    1: [['preset:leg-press', '倒蹬', 3, '10–12'], ['preset:seated-leg-curl', '坐姿腿弯举', 3, '10–15'], ['equipment:eq-16', '器械臀桥', 3, '10–15'], ['preset:core-training', '核心训练', 3, '10–15']],
    2: [['preset:bench-press', '平板杠铃卧推', 3, '8–12'], ['preset:lat-pulldown', '高位下拉', 3, '10–12'], ['preset:chest-supported-row', '胸托划船', 3, '10–12']],
    4: [['preset:leg-press', '倒蹬', 3, '10–12'], ['preset:seated-leg-curl', '坐姿腿弯举', 3, '10–15'], ['equipment:eq-16', '器械臀桥', 3, '10–15'], ['preset:core-training', '核心训练', 3, '10–15']],
    5: [['preset:bench-press', '平板杠铃卧推', 3, '8–12'], ['preset:seated-cable-row', '坐姿绳索划船', 3, '10–12'], ['preset:cable-lateral-raise', '绳索侧平举', 3, '12–15'], ['preset:machine-reverse-fly', '反向飞鸟', 3, '12–15']],
  },
  he: {
    1: [['preset:leg-press', '倒蹬', 2, '10–12'], ['preset:seated-leg-curl', '坐姿腿弯举', 2, '10–15'], ['equipment:eq-16', '器械臀桥', 2, '10–15'], ['equipment:eq-12', '提踵', 2, '12–15'], ['preset:plank', '平板支撑', 1, '30–45 秒']],
    2: [['preset:bench-press', '平板杠铃卧推', 3, '8–12'], ['preset:lat-pulldown', '高位下拉', 3, '10–12'], ['preset:chest-supported-row', '胸托划船', 2, '10–12'], ['preset:pec-deck-fly', '器械夹胸', 1, '12–15']],
    4: [['preset:leg-press', '倒蹬', 2, '10–12'], ['preset:seated-leg-curl', '坐姿腿弯举', 2, '10–15'], ['equipment:eq-16', '器械臀桥', 2, '10–15'], ['equipment:eq-12', '提踵', 1, '12–15'], ['preset:bird-dog', '鸟狗式', 2, '每侧 10 次']],
    5: [['preset:bench-press', '平板杠铃卧推', 3, '8–12'], ['preset:seated-cable-row', '坐姿绳索划船', 2, '10–12'], ['preset:cable-lateral-raise', '绳索侧平举', 2, '12–15'], ['preset:machine-reverse-fly', '反向飞鸟', 1, '12–15'], ['preset:hammer-curl', '哑铃锤式弯举', 1, '10–12']],
  },
}
const legacyTemplateKeyOf = (backup, profile) => {
  const key = profile?.planTemplate || profile?.legacyPlanTemplate || backup?.planTemplate || backup?.legacyPlanTemplate
  return ['balanced', 'he', 'yu'].includes(key) ? key : null
}
function legacyDefaultDaysOf(backup, profile) {
  const key = legacyTemplateKeyOf(backup, profile)
  if (!key) return { key: null, days: null }
  const source = LEGACY_TEMPLATE_DAYS[key] || LEGACY_TEMPLATE_DAYS.he
  const days = {}
  for (const [weekday, moves] of Object.entries(source)) {
    days[weekday] = { title: `${weekday === '1' || weekday === '4' ? '下肢' : '上肢'}训练`, isFreeDay: false, moves: moves.map(([id, name, sets, reps]) => ({ id, name, targetSets: sets, target: `${sets} 组 × ${reps} 次` })) }
  }
  return { key, days }
}

/** 组数：`targetSets` 优先，否则读目标文本开头的「N 组」；读不出就是 null。 */
function targetSetsOf(move) {
  const n = move?.targetSets
  if (Number.isInteger(n) && n > 0 && n <= 99) return n
  const m = String(move?.target ?? '').match(/^(\d+)\s*组/)
  const k = m ? Number(m[1]) : 0
  return k > 0 && k <= 99 ? k : null
}

const TARGET_RE = /^(每侧\s*)?(\d+)(?:\s*[–—\-~至]\s*(\d+))?\s*(次|秒)/
/** 目标文本里「N 组」之后的部分：每侧? 次数或秒数（可带范围）。读不出就是 null。 */
function parseTarget(move) {
  const rest = String(move?.target ?? '').replace(/^\d+\s*组\s*[×xX·*]?\s*/, '')
  const m = rest.match(TARGET_RE)
  if (!m) return null
  const lo = Number(m[2])
  const hi = m[3] == null ? lo : Number(m[3])
  if (!(hi >= lo)) return null
  return { perSide: Boolean(m[1]), lo, hi, unit: m[4] }
}

/** 计划里的一个动作 → openGym 计划条目；换不了就说明原因。 */
function convertPlanMove(move, movement, moveExIds) {
  const exId = resolveExercise(movement, moveExIds)
  if (!exId) return { pending: 'unmapped-move' }
  const sets = targetSetsOf(move)
  if (sets == null) return { pending: 'sets' }
  const t = parseTarget(move)
  if (!t) return { pending: 'target' }
  const timedMove = isTimedMove(movement, move.id)
  if (timedMove && t.unit !== '秒') return { pending: 'timed-mismatch' }
  if (movement?.perSide && !t.perSide) return { pending: 'per-side-ambiguous' }
  const perSide = t.perSide
  if (perSide && t.unit === '秒') return { pending: 'timed-per-side' }
  const ex = { id: exId, sets, mode: t.unit === '秒' ? 'time' : 'reps' }
  if (t.unit === '秒') ex.sec = t.hi
  else {
    // openGym 的单侧条目 reps 是两侧合计（每侧 N 次 → 2N）。
    const k = perSide ? 2 : 1
    ex.reps = t.hi * k
    if (t.lo < t.hi) ex.repsMin = t.lo * k
    if (perSide) ex.side = true
  }
  if (movement?.mode === 'body') ex.bodyweight = true
  if (movement?.mode === 'dumbbell') ex.dbLoad = 'each'
  const alt = move.altId ? resolveExercise({ id: move.altId, name: move.altName }, moveExIds) : null
  if (alt && alt !== exId) ex.subs = [alt]
  return { ex, droppedAlt: move.altId && !alt ? String(move.altId) : null }
}

/**
 * 旧版健康记录 → 第四代的 `healthDays` / `healthGoal`。两个来源都有时，账户记录优先于导出文件
 * （同一档案），导出文件只补账户记录里没有的日子；没有来源就返回 null（不写任何健康字段）。
 */
function migrateHealth(backup, profileId, healthExport, now) {
  const parts = []
  if (isMap(backup._manualHealth)) parts.push(migrateManualHealth(backup._manualHealth, { profileId, now }))
  if (healthExport != null) parts.push(migrateHealthExport(healthExport, { profileId, now }))
  if (!parts.length) return null
  const healthDays = {}
  for (const p of [...parts].reverse()) Object.assign(healthDays, p.healthDays)
  const healthGoal = parts.find(p => p.healthGoal)?.healthGoal || null
  const values = Object.values(healthDays)
  const notMigrated = {}
  for (const p of parts) for (const [k, n] of Object.entries(p.report.notMigrated)) notMigrated[k] = (notMigrated[k] || 0) + n
  return {
    healthGoal, healthDays,
    report: {
      sources: parts.map(p => p.report.source),
      days: values.filter(v => !v.gone).length,
      tombstones: values.filter(v => v.gone).length,
      goal: !!healthGoal,
      pending: parts.flatMap(p => p.report.pending),
      notMigrated,
    },
  }
}

/**
 * 迁移一个档案。`barWeights` 给出杠铃重量（按 equipmentId、movementId 或 '*'），
 * 没有就不换算 plates 记录。`healthExport` 是旧版本机模式导出的健康文件（本机模式的健康数据
 * 不在训练备份里）。返回 { state, report }；state 是不带训练历史的其余字段由应用补齐的片段。
 */
export function migrateProfile(backup, { profileId = null, barWeights = {}, moveExIds = LEGACY_MOVE_EXIDS, now = Date.now(), healthExport = null } = {}) {
  if (!isMap(backup) || !Array.isArray(backup.profiles) || !Array.isArray(backup.sets)) throw new Error('not-a-backup')
  if (backup._schemaVersion !== undefined && backup._schemaVersion !== 1) throw new Error('unsupported-schema')
  const profiles = backup.profiles.filter(isMap)
  const profile = (profileId && profiles.find(p => p.id === profileId)) || profiles[0]
  if (!profile) throw new Error('no-profile')

  const movements = new Map(list(backup.movements).filter(isMap).map(m => [m.id, m]))
  const own = list(backup.sets).filter(s => isMap(s) && s.profileId === profile.id && isDay(s.day))
  const ordered = own.map((s, i) => [s, i]).sort((a, b) => (a[0].day < b[0].day ? -1 : a[0].day > b[0].day ? 1 : a[1] - b[1])).map(([s]) => s)

  const byDay = new Map()
  const pending = [], conversions = [], unmapped = new Map()
  const migratedIds = [], pendingIds = []
  let sumWR = 0, pendingSumWR = 0, migratedSets = 0

  for (const set of ordered) {
    // 备份里没有这条 movement 行时（账户表只存自定义动作），按旧版应用的内置定义还原；认不出就是 null。
    const movement = movements.get(set.movementId) || legacyMovement(set.movementId)
    const exId = resolveExercise(movement, moveExIds)
    const wr = (num(set.weight) ?? 0) * (num(set.reps) ?? 0)
    if (!exId) {
      const hit = unmapped.get(set.movementId) || { id: set.movementId, name: movement?.name || '', count: 0 }
      hit.count += 1
      unmapped.set(set.movementId, hit)
      pending.push({ id: set.id, day: set.day, movementId: set.movementId, reason: 'unmapped-movement' })
      pendingIds.push(set.id); pendingSumWR += wr
      continue
    }
    const out = convertSet(set, movement, exId, barWeights)
    if (out.pending) {
      pending.push({ id: set.id, day: set.day, movementId: set.movementId, reason: out.pending })
      pendingIds.push(set.id); pendingSumWR += wr
      continue
    }
    migratedIds.push(set.id)
    migratedSets += 1
    // 计时行没有次数，按 0 计。
    sumWR += (out.row.r ?? 0) * out.row.w
    if (out.conversion) conversions.push({ id: set.id, ...out.conversion })
    if (!byDay.has(set.day)) byDay.set(set.day, { order: [], entries: new Map() })
    const bucket = byDay.get(set.day)
    if (!bucket.entries.has(exId)) {
      bucket.entries.set(exId, { id: exId, target: { mode: out.mode, ...out.target }, sets: [] })
      bucket.order.push(exId)
    }
    bucket.entries.get(exId).sets.push(out.row)
  }

  const workouts = [...byDay.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([day, bucket]) => {
    const at = Date.parse(day + 'T12:00:00')
    return { id: `mig-${profile.id}-${day}`, d: day, start: at, end: at, name: '', routineIds: [], entries: bucket.order.map(id => bucket.entries.get(id)) }
  })

  const bodyRows = list(backup.bodyStats).filter(b => isMap(b) && b.profileId === profile.id)
  const bodyweight = bodyRows.filter(b => num(b.weight) > 0 && isDay(b.day))
    .map(b => ({ d: b.day, w: Number(b.weight), t: 0 }))
  const metrics = convertBodyMetrics(bodyRows)

  const plans = list(backup.plans).filter(isMap)
  const explicitDays = customDaysOf(plans, profile.id)
  const legacyDefaults = legacyDefaultDaysOf(backup, profile)
  const customDays = { ...(legacyDefaults.days || {}), ...explicitDays }
  const hadExplicitPlan = Object.keys(explicitDays).length > 0
  const routines = [], week = {}, planPending = [], droppedAlts = []
  let planDays = 0, freeDays = 0, planMoves = 0
  for (const w of [1, 2, 3, 4, 5, 6, 7]) {
    const dayPlan = customDays[String(w)]
    if (!isMap(dayPlan)) continue
    planDays += 1
    if (dayPlan.isFreeDay) { freeDays += 1; continue }
    const ex = []
    for (const move of list(dayPlan.moves).filter(isMap)) {
      const movement = movements.get(move.id) || legacyMovement(move.id) || { id: move.id, name: move.name }
      const out = convertPlanMove(move, movement, moveExIds)
      if (out.pending) {
        planPending.push({ weekday: w, id: move.id, name: move.name || movement.name || '', reason: out.pending })
        continue
      }
      ex.push(out.ex)
      planMoves += 1
      if (out.droppedAlt) droppedAlts.push({ weekday: w, id: move.id, altId: out.droppedAlt })
    }
    if (!ex.length) continue
    const id = `mig-${profile.id}-plan-${w}`
    routines.push({ id, name: String(dayPlan.title ?? '').trim() || DAY_NAMES[w], ex })
    // openGym 的 week 用 getDay() 索引：周一=1 … 周六=6、周日=0。
    week[w === 7 ? 0 : w] = [id]
  }

  const health = migrateHealth(backup, profile.id, healthExport, now)

  const state = {
    unit: 'kg', workouts, bodyweight, measurements: metrics.measurements, customMeasurements: metrics.customMeasurements,
    routines, week, customEx: [], gymMaps: {},
    ...(health ? { healthGoal: health.healthGoal, healthDays: health.healthDays } : {}),
  }
  const report = {
    version: MIGRATION_VERSION,
    at: now,
    complete: false,
    profile: { id: profile.id, name: profile.name || '' },
    source: {
      profiles: profiles.length, sets: own.length, movements: movements.size,
      bodyStats: bodyRows.length, plans: plans.length, sports: list(backup.sports).length,
      activities: list(backup.activities).length, correctionBackups: list(backup.correctionBackups).length,
      manualHealth: isMap(backup._manualHealth) ? Object.keys(backup._manualHealth).length : 0,
    },
    migrated: {
      workouts: workouts.length, entries: workouts.reduce((n, w) => n + w.entries.length, 0), sets: migratedSets, weighIns: bodyweight.length,
      measurements: metrics.measurements.length, metricValues: metrics.values,
      plan: { days: planDays, freeDays, routines: routines.length, moves: planMoves },
    },
    checksums: {
      setIds: checksum([...migratedIds].sort()),
      sumWR: Math.round(sumWR * 100) / 100,
      pendingSetIds: checksum([...pendingIds].sort()),
      pendingSumWR: Math.round(pendingSumWR * 100) / 100,
    },
    conversions,
    pending,
    unmappedMovements: [...unmapped.values()],
    metricPending: metrics.invalid,
    planPending,
    planTemplate: legacyDefaults.key,
    planTemplatePending: !hadExplicitPlan && !legacyDefaults.key ? 'unknown-template' : null,
    planDroppedAlts: droppedAlts,
    health: health ? health.report : null,
    notMigrated: {
      bodyMetricRows: metrics.invalid.length,
      planMoves: planPending.length,
      planVersions: plans.filter(isPlanVersion).length,
      sports: list(backup.sports).length,
      activities: list(backup.activities).length,
      correctionBackups: list(backup.correctionBackups).length,
    },
    notes: [
      '训练时长未知：旧数据没有训练起止时间，迁移后的训练时长为 0。',
      '体重记录没有时间：按当天一条写入，时间戳为 0；身体指标按当天中午写入。',
      '计时动作：旧版 reps 是秒数，写成 openGym 的 sec；Σ(重量×次数) 对计时行按 0 计。',
      '单侧动作：旧版 reps 是每侧次数，写成一条 sides 行，标量 r 是两侧之和。',
      legacyDefaults.key
        ? `旧版模板 ${legacyDefaults.key} 已还原；显式单日/整周覆盖优先，未覆盖日沿用模板。`
        : '未找到可确认的旧版模板；没有臆造默认训练日。',
      '健康记录只迁饮水 / 睡眠 / 营养四项 / 步数与身体目标；餐食、食物库与每天的目标快照不迁（报告里给出条数），旧版导出文件仍是它们的唯一来源。',
      '未迁移的记录原样保留在本报告里，旧版数据仍是唯一来源。',
    ],
  }
  return { state, report }
}
