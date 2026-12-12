// 小米健康（手环 / 八电极体脂秤）—— 客户端数据模型、来源标记与落库。
//
// 服务端契约与原 Easy Pro 完全一致（Supabase RPC `health_read`）：请求体
// `{ p_health_password, p_from, p_to, p_limit }`，返回 `{ body: [...], daily: [...], last_sync_at }`。
// body 一条的字段：measured_at / source('xiaomi_scale'|'xiaomi_band') / source_record_id / device /
// device_id / recorded_timezone / units / time_precision / updated_at / weight_kg / body_fat_pct /
// skeletal_muscle_mass_kg / muscle_mass_kg / fat_mass_kg / bmi / muscle_rate_pct / bone_mass_kg /
// visceral_fat_level / basal_metabolism_kcal / body_score / whr；
// daily 一条：summary_date / source / updated_at / sleep_* / sleep_score / resting_hr_bpm / steps。
//
// 落库规则（数据安全）：
//   · 体重写进 S.bodyweight，带 `src`（来源）与 `sid`（原始记录 id），同一时刻重复导入是更正而不是重复。
//   · **手填的体重永远优先于设备读数**（与上游 mergeDay 同一口径）；设备读数不覆盖手填值。
//   · 小米专有字段用 openGym 的自定义测量承载（customMeasurements + 条目 other），原生参与同步；
//     未知值保持 null，零只在它确实是读数时写入（评分 / 等级 / 步数）。
//   · `lean`（去脂体重）**不换算**成骨骼肌量 —— 服务端没有这个字段，就不猜。
//   · 来源 / 设备 / 原始记录 id / 时间精度放在 S.xiaomiReadings（按天盖章），因为测量条目会被
//     normalizeMeasurementEntry 丢掉未知字段。
//   · 授权口令只留在本机（localStorage），**绝不进同步文档**。

import { isoOf } from './format.js'
import { readingsOf } from './weigh-ins.js'
import { emptyMeasurement, normalizeMeasurementEntry, measurementValue } from './measurements.js'

export const XIAOMI_SOURCES = Object.freeze(['xiaomi_scale', 'xiaomi_band'])

// 小米专有字段 → 自定义测量。unit 只用 openGym 认识的值：kg / % / none。
export const XIAOMI_FIELDS = Object.freeze([
  { id: 'xm-skeletal-muscle', name: '骨骼肌量', unit: 'kg', from: 'skeletal_muscle_mass_kg' },
  { id: 'xm-muscle-mass', name: '肌肉量', unit: 'kg', from: 'muscle_mass_kg' },
  { id: 'xm-fat-mass', name: '脂肪量', unit: 'kg', from: 'fat_mass_kg' },
  { id: 'xm-bone-mass', name: '骨量', unit: 'kg', from: 'bone_mass_kg' },
  { id: 'xm-muscle-rate', name: '肌肉率', unit: '%', from: 'muscle_rate_pct' },
  { id: 'xm-bmi', name: 'BMI', unit: 'none', from: 'bmi' },
  { id: 'xm-visceral-fat', name: '内脏脂肪', unit: 'none', from: 'visceral_fat_level' },
  { id: 'xm-basal', name: '基础代谢', unit: 'none', from: 'basal_metabolism_kcal' },
  { id: 'xm-body-score', name: '身体评分', unit: 'none', from: 'body_score' },
  { id: 'xm-whr', name: '腰臀比', unit: 'none', from: 'whr' },
])
export const XIAOMI_DAILY_FIELDS = Object.freeze([
  { id: 'xm-sleep-score', name: '睡眠评分', unit: 'none', from: 'sleep_score' },
  { id: 'xm-sleep-min', name: '睡眠时长', unit: 'none', from: 'sleep_minutes' },
  { id: 'xm-resting-hr', name: '静息心率', unit: 'none', from: 'resting_hr_bpm' },
  { id: 'xm-steps', name: '步数', unit: 'none', from: 'steps' },
])
const ALL_FIELDS = [...XIAOMI_FIELDS, ...XIAOMI_DAILY_FIELDS]
const FIELD_BY_ID = Object.fromEntries(ALL_FIELDS.map(f => [f.id, f]))

const isMap = v => !!v && typeof v === 'object' && !Array.isArray(v)
const list = v => (Array.isArray(v) ? v : [])
const text = v => (typeof v === 'string' && v.trim() !== '' ? v.trim() : null)
const knownSource = v => (XIAOMI_SOURCES.includes(v) ? v : null)
/** 一个真的存在的日期（2026-13-01 这种不存在的日子不算）。 */
const isDay = v => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(v || ''))) return false
  const [y, m, d] = String(v).split('-').map(Number)
  const dt = new Date(y, m - 1, d)
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d
}

/** 设备读数：有限、非负、两位小数；不是数字就是 null（未知保持未知）。 */
export function readingValue(v, { zeroOk = false, max = 100000 } = {}) {
  const n = Number(v)
  if (v == null || v === '' || !Number.isFinite(n) || n < 0 || n > max) return null
  if (n === 0 && !zeroOk) return null
  return Math.round(n * 100) / 100
}

const pad = n => String(n).padStart(2, '0')

/** measured_at → 本机的日期与时刻；时间精度只到天时不编造时刻。 */
export function parseMeasuredAt(measuredAt, precision) {
  const ms = Date.parse(measuredAt)
  if (!Number.isFinite(ms)) return null
  const dt = new Date(ms)
  return { t: ms, d: isoOf(dt), at: precision === 'date' ? null : `${pad(dt.getHours())}:${pad(dt.getMinutes())}` }
}

/** 一条 body 记录 → 规范读数；时间或来源不对的整条丢掉（返回 null）。 */
export function normalizeBodyRecord(record) {
  if (!isMap(record)) return null
  const measuredAt = text(record.measured_at)
  const source = knownSource(text(record.source))
  if (!measuredAt || !source) return null
  const when = parseMeasuredAt(measuredAt, text(record.time_precision))
  if (!when) return null
  const fields = {}
  for (const f of XIAOMI_FIELDS) fields[f.id] = readingValue(record[f.from], { zeroOk: f.unit !== 'kg' })
  return {
    measuredAt, source, ...when,
    sid: text(record.source_record_id),
    device: text(record.device),
    deviceId: text(record.device_id),
    precision: text(record.time_precision),
    updatedAt: text(record.updated_at),
    weight: readingValue(record.weight_kg, { max: 700 }),
    bodyFat: readingValue(record.body_fat_pct, { zeroOk: true, max: 100 }),
    fields,
  }
}

/** 一条 daily 记录 → 规范读数。 */
export function normalizeDailyRecord(record) {
  if (!isMap(record)) return null
  const date = text(record.summary_date)
  const source = knownSource(text(record.source))
  if (!date || !isDay(date) || !source) return null
  const fields = {}
  for (const f of XIAOMI_DAILY_FIELDS) fields[f.id] = readingValue(record[f.from], { zeroOk: true })
  return { date, source, updatedAt: text(record.updated_at), device: text(record.device), deviceId: text(record.device_id), fields }
}

/** 整个 health_read 返回 → 规范读数；同一测量时刻只留 updated_at 最新的一条。 */
export function normalizeXiaomiPayload(payload) {
  const bodyByTime = new Map()
  for (const raw of list(payload?.body)) {
    const row = normalizeBodyRecord(raw)
    if (!row) continue
    const prev = bodyByTime.get(row.measuredAt)
    if (!prev || String(row.updatedAt ?? '') > String(prev.updatedAt ?? '')) bodyByTime.set(row.measuredAt, row)
  }
  const dailyByDate = new Map()
  for (const raw of list(payload?.daily)) {
    const row = normalizeDailyRecord(raw)
    if (!row) continue
    const prev = dailyByDate.get(row.date)
    if (!prev || String(row.updatedAt ?? '') > String(prev.updatedAt ?? '')) dailyByDate.set(row.date, row)
  }
  return {
    body: [...bodyByTime.values()].sort((a, b) => b.t - a.t),
    daily: [...dailyByDate.values()].sort((a, b) => String(b.date).localeCompare(String(a.date))),
    lastSyncAt: text(payload?.last_sync_at),
  }
}

/** 自定义测量里还没有的小米字段补上（幂等）。 */
export function ensureXiaomiFields(S) {
  const defs = list(S.customMeasurements).slice()
  let added = 0
  for (const f of ALL_FIELDS) {
    if (defs.some(c => c && c.id === f.id)) continue
    defs.push({ id: f.id, name: f.name, unit: f.unit, enabled: true })
    added += 1
  }
  if (added) S.customMeasurements = defs
  return added
}

const deviceKeyOf = r => r.deviceId || r.device || r.source
const deviceOf = r => ({
  id: deviceKeyOf(r),
  name: r.device || (r.source === 'xiaomi_band' ? '小米手环' : '小米体脂秤'),
  model: r.device || null,
  kind: r.source === 'xiaomi_band' ? 'band' : 'scale',
  lastSeenAt: r.measuredAt || r.date,
})

/**
 * 设备体重按「原始记录 id」落进当天的读数：有同一条就更新，没有才新增 —— 重复导入同一份数据
 * 不会多出一条。新增返回 true，更新返回 false。
 */
function upsertDeviceWeight(S, r) {
  const days = list(S.bodyweight).map(e => (isMap(e) ? { ...e } : e))
  let day = days.find(e => e && e.d === r.d)
  if (!day) { day = { d: r.d, w: r.weight, t: r.t, ins: [] }; days.push(day) }
  const ins = (Array.isArray(day.ins) ? day.ins : (Number(day.w) > 0 ? [{ id: '0', at: null, w: Number(day.w), t: day.t }] : [])).map(x => ({ ...x }))
  const at = ins.findIndex(x => (r.sid ? x.sid === r.sid : x.src === r.source && (x.at || '') === (r.at || '')))
  const reading = { id: r.sid || `${r.source}@${r.at || ''}`, at: r.at, w: r.weight, t: r.t, src: r.source, ...(r.sid ? { sid: r.sid } : {}) }
  if (at >= 0) ins[at] = { ...ins[at], ...reading }
  else ins.push(reading)
  day.ins = ins
  day.w = ins[0].w
  S.bodyweight = days
  return at < 0
}

/**
 * 把一份 health_read 返回落进状态（call inside store.update）。返回 { weights, fields, skipped }。
 * skipped 逐条说明为什么没写：手填优先、已有更新的设备读数。
 */
export function applyXiaomiPayload(S, payload, { now = Date.now() } = {}) {
  const { body, daily, lastSyncAt } = normalizeXiaomiPayload(payload)
  ensureXiaomiFields(S)
  const defs = list(S.customMeasurements)
  const skipped = []
  let weights = 0, fields = 0

  const measurements = list(S.measurements).map(e => normalizeMeasurementEntry(e, defs))
  const indexOfDay = d => measurements.findIndex(e => e.d === d)
  const sources = { ...(isMap(S.xiaomiReadings) ? S.xiaomiReadings : {}) }
  const devices = { ...(isMap(S.xiaomiDevices) ? S.xiaomiDevices : {}) }

  // 设备读数不覆盖手填值；同一天已有的设备读数只有**更新**（measured_at 更晚）才覆盖。
  // 字段为空一律可写；字段有值时，只有「这一天已经是设备来源」且「这条读数更新」才写。
  const writeField = (d, measuredAt, set) => {
    let i = indexOfDay(d)
    if (i < 0) { measurements.push(emptyMeasurement(d, defs)); i = measurements.length - 1 }
    const entry = { ...measurements[i] }
    const meta = sources[d]
    const newer = !!meta && !!measuredAt && String(measuredAt) > String(meta.measuredAt || '')
    const before = JSON.stringify(entry)
    set(entry, { can: current => current == null || newer })
    if (JSON.stringify(entry) !== before) { measurements[i] = normalizeMeasurementEntry(entry, defs); fields += 1 }
  }

  for (const r of body) {
    if (r.weight != null) {
      const day = list(S.bodyweight).find(e => e && e.d === r.d)
      const manual = day && readingsOf(day).some(x => !x.src)
      if (manual) skipped.push({ d: r.d, field: 'weight', reason: 'manual-wins' })
      else if (upsertDeviceWeight(S, r)) weights += 1
    }
    writeField(r.d, r.measuredAt, (entry, { can }) => {
      if (can(entry.bodyFat) && r.bodyFat != null) entry.bodyFat = r.bodyFat
      const other = list(entry.other).slice()
      for (const [id, v] of Object.entries(r.fields)) {
        if (v == null) continue
        const at = other.findIndex(o => o.id === id)
        if (at < 0) { other.push({ id, name: FIELD_BY_ID[id].name, value: v, unit: FIELD_BY_ID[id].unit }); continue }
        if (can(other[at].value)) other[at] = { ...other[at], value: v }
      }
      entry.other = other
    })
    const key = deviceKeyOf(r)
    devices[key] = { ...(devices[key] || {}), ...deviceOf(r), _ts: now }
    sources[r.d] = { source: r.source, device: r.device, deviceId: r.deviceId, sid: r.sid, precision: r.precision, measuredAt: r.measuredAt, _ts: now }
  }

  for (const r of daily) {
    writeField(r.date, null, (entry, { can }) => {
      const other = list(entry.other).slice()
      for (const [id, v] of Object.entries(r.fields)) {
        if (v == null) continue
        const at = other.findIndex(o => o.id === id)
        if (at < 0) { other.push({ id, name: FIELD_BY_ID[id].name, value: v, unit: FIELD_BY_ID[id].unit }); continue }
        if (can(other[at].value)) other[at] = { ...other[at], value: v }
      }
      entry.other = other
    })
    const key = deviceKeyOf(r)
    devices[key] = { ...(devices[key] || {}), ...deviceOf(r), _ts: now }
  }

  S.measurements = measurements
  S.xiaomiReadings = sources
  S.xiaomiDevices = devices
  if (lastSyncAt) S.xiaomiLastSync = lastSyncAt
  return { weights, fields, skipped, devices: Object.keys(devices).length, lastSyncAt }
}

/** 解绑一台设备：设备从列表里去掉，历史读数与来源标记保留。 */
export function unbindXiaomiDevice(S, deviceId, { now = Date.now() } = {}) {
  if (!isMap(S.xiaomiDevices) || !(deviceId in S.xiaomiDevices)) return false
  const next = { ...S.xiaomiDevices }
  delete next[deviceId]
  S.xiaomiDevices = next
  S.xiaomiUnbound = { ...(isMap(S.xiaomiUnbound) ? S.xiaomiUnbound : {}), [deviceId]: { at: now, _ts: now } }
  return true
}

/** 页面要读的汇总：设备、最近读数（带数值与来源）、字段定义。 */
export function xiaomiSummary(S) {
  const devices = Object.values(isMap(S.xiaomiDevices) ? S.xiaomiDevices : {})
    .map(d => ({ id: d.id, name: d.name, model: d.model, kind: d.kind, lastSeenAt: d.lastSeenAt }))
    .sort((a, b) => String(b.lastSeenAt || '').localeCompare(String(a.lastSeenAt || '')))
  const byDay = new Map(list(S.measurements).map(e => [e.d, e]))
  const weightOf = d => {
    const day = list(S.bodyweight).find(e => e && e.d === d)
    const r = day ? readingsOf(day).find(x => x.src && x.src.startsWith('xiaomi')) || readingsOf(day)[0] : null
    return r ? { w: r.w, at: r.at, src: r.src || null } : null
  }
  const readings = Object.entries(isMap(S.xiaomiReadings) ? S.xiaomiReadings : {}).map(([d, meta]) => {
    const entry = byDay.get(d)
    const values = {}
    for (const f of ALL_FIELDS) { const v = entry ? measurementValue(entry, 'other:' + f.id) : null; if (v != null) values[f.id] = v }
    return { d, source: meta.source, device: meta.device, sid: meta.sid, precision: meta.precision, measuredAt: meta.measuredAt, weight: weightOf(d), bodyFat: entry ? entry.bodyFat : null, values }
  }).sort((a, b) => String(b.d).localeCompare(String(a.d)))
  return { devices, readings, fields: ALL_FIELDS, lastSyncAt: S.xiaomiLastSync || null }
}
