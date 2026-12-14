// 小米健康（手环 / 八电极体脂秤）—— 客户端数据模型、来源标记与落库。
//
// 读数来自一份健康数据 JSON：`{ body_measurements: [...], daily_summaries: [...], last_sync_at }`
// （`body` / `daily` 这两个短名也认，方便导入旧导出文件）。账户读取由 easy-account-health.js 提供， 旧的口令读取（`health_read` + `p_health_password`）已经删除。
// body 一条的字段：measured_at / source('xiaomi_scale'|'xiaomi_band'|'mi_fitness_cloud') / source_record_id / device /
// device_id / recorded_timezone / units / time_precision / updated_at / weight_kg / body_fat_pct /
// skeletal_muscle_mass_kg / muscle_mass_kg / fat_mass_kg / bmi / muscle_rate_pct / bone_mass_kg /
// visceral_fat_level / basal_metabolism_kcal / body_score / whr；
// daily 一条：summary_date / source / updated_at / sleep_* / sleep_score / resting_hr_bpm / steps。
//
// 落库规则（数据安全）：
//   · 体重写进 S.bodyweight，带 `src`（来源）与 `sid`（原始记录 id），同一时刻重复导入是更正而不是重复；
//     体重按**档案的单位**写入（设备报的是公斤）。
//   · **手填的体重永远优先于设备读数**（与上游 mergeDay 同一口径）；设备读数不覆盖手填值。
//   · 已被用户删掉的读数不复活：整天删除（`S.deleted.bodyweight`）或单条删除（`gone`）晚于这次测量时跳过。
//   · 小米专有字段用 openGym 的自定义测量承载（customMeasurements + 条目 other），原生参与同步；
//     未知值保持 null，零只在它确实是读数时写入（评分 / 等级 / 步数）。
//   · `lean`（去脂体重）**不换算**成骨骼肌量 —— 服务端没有这个字段，就不猜。
//   · 来源 / 设备 / 原始记录 id / 时间精度 / 腰臀比放在 S.xiaomiReadings（体脂秤等按天盖章）与
//     S.xiaomiDaily（手环日摘要按天盖章），因为测量条目会被 normalizeMeasurementEntry 丢掉未知字段。
//   · 「解绑」只是把这台设备从本机列表里拿掉（快照留在 S.xiaomiUnbound，可放回）；服务端绑定没有变，
//     历史读数与来源标记一律保留。
//   · 这里不保存任何口令或连接凭据。

import { readingsOf, addWeighIn } from './weigh-ins.js'
import { emptyMeasurement, normalizeMeasurementEntry, measurementValue } from './measurements.js'
import { cnDate } from './easy-date.js'

// 真实采集端写入的行标的是 mi_fitness_cloud；xiaomi_scale / xiaomi_band 是旧契约的设备标签。
export const XIAOMI_SOURCES = Object.freeze(['xiaomi_scale', 'xiaomi_band', 'mi_fitness_cloud'])
const LB_PER_KG = 2.2046226218

/** 来源与设备种类在页面上的名字（设备页与设备详情页共用一份）。 */
export const SOURCE_LABEL = Object.freeze({ xiaomi_scale: '小米体脂秤', xiaomi_band: '小米手环', mi_fitness_cloud: '小米运动健康' })
export const KIND_LABEL = Object.freeze({ scale: '体脂秤', band: '手环', cloud: '云端同步' })

const pad = n => String(n).padStart(2, '0')
/** 一个时刻：'M月D日 HH:mm'；只有日期时只显示日期；读不出来就原样显示。 */
export function when(value) {
  if (!value) return ''
  if (/^\d{4}-\d{2}-\d{2}$/.test(String(value))) return cnDate(value)
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return String(value)
  return `${d.getMonth() + 1}月${d.getDate()}日 ${pad(d.getHours())}:${pad(d.getMinutes())}`
}
/** 分钟 → 「6 小时 10 分」。 */
export const hm = minutes => {
  const total = Math.max(0, Math.round(minutes))
  const h = Math.floor(total / 60), m = total % 60
  return h ? `${h} 小时${m ? ` ${m} 分` : ''}` : `${m} 分`
}
/** 一个指标的显示文字：数值 + 单位；没有单位或单位是 none 的按指标自己补。 */
export const fieldText = (f, v) => {
  if (f.id === 'xm-sleep-min') return `${hm(v)}`
  const unit = f.unit === 'none' ? { 'xm-resting-hr': ' 次/分', 'xm-steps': ' 步', 'xm-basal': ' 千卡' }[f.id] || '' : f.unit === '%' ? '%' : ' ' + f.unit
  return `${v}${unit}`
}

// 小米专有字段 → 自定义测量。unit 只用 openGym 认识的值：kg / % / none。
// 腰臀比**不**做成自定义测量：openGym 把无单位测量四舍五入到一位小数（0.84 会变成 0.8），
// 所以它原样留在每天的来源标记里（xiaomiSummary 的 `whr`），页面按两位小数显示。
export const XIAOMI_FIELDS = Object.freeze([
  { id: 'xm-skeletal-muscle', name: '骨骼肌量', unit: 'kg', from: 'skeletal_muscle_mass_kg' },
  { id: 'xm-muscle-mass', name: '肌肉量', unit: 'kg', from: 'muscle_mass_kg' },
  { id: 'xm-fat-mass', name: '脂肪量', unit: 'kg', from: 'fat_mass_kg' },
  { id: 'xm-bone-mass', name: '骨量', unit: 'kg', from: 'bone_mass_kg' },
  { id: 'xm-muscle-rate', name: '肌肉率', unit: '%', from: 'muscle_rate_pct' },
  { id: 'xm-bmi', name: '身体质量指数', unit: 'none', from: 'bmi' },
  { id: 'xm-visceral-fat', name: '内脏脂肪', unit: 'none', from: 'visceral_fat_level' },
  { id: 'xm-basal', name: '基础代谢', unit: 'none', from: 'basal_metabolism_kcal' },
  { id: 'xm-body-score', name: '身体评分', unit: 'none', from: 'body_score' },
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
  if (typeof v !== 'number' && (typeof v !== 'string' || !v.trim())) return null
  const n = Number(v)
  if (v == null || v === '' || !Number.isFinite(n) || n < 0 || n > max) return null
  if (n === 0 && !zeroOk) return null
  return Math.round(n * 100) / 100
}

// 与账户接口和手环日摘要一致，跨设备按东八区归日，保留原始时间戳。
export function parseMeasuredAt(measuredAt, precision) {
  if (typeof measuredAt !== 'string' || !isDay(measuredAt.slice(0, 10))) return null
  const zoned = measuredAt.length > 10 && !/(Z|[+-]\d{2}:?\d{2})$/i.test(measuredAt)
    ? measuredAt + '+08:00' : measuredAt
  const ms = Date.parse(zoned)
  if (!Number.isFinite(ms)) return null
  const local = new Date(ms + 8 * 3600000).toISOString()
  return { t: ms, d: local.slice(0, 10), at: precision === 'date' || measuredAt.length === 10 ? null : local.slice(11, 16) }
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
  for (const f of XIAOMI_FIELDS) fields[f.id] = readingValue(record[f.from], { zeroOk: f.unit !== 'kg', max: f.unit === '%' || f.id === 'xm-body-score' ? 100 : f.unit === 'kg' ? 700 : 100000 })
  return {
    measuredAt, source, ...when,
    sid: text(record.source_record_id),
    device: text(record.device),
    deviceId: text(record.device_id),
    precision: text(record.time_precision),
    updatedAt: text(record.updated_at),
    weight: readingValue(record.weight_kg, { max: 700 }),
    bodyFat: readingValue(record.body_fat_pct, { zeroOk: true, max: 100 }),
    // 腰臀比：两位小数原样保留（自定义测量只留一位小数，见 XIAOMI_FIELDS 上方）。
    whr: readingValue(record.whr, { max: 5 }),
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
  const limits = { 'xm-sleep-min': 1440, 'xm-sleep-score': 100, 'xm-resting-hr': 300 }
  for (const f of XIAOMI_DAILY_FIELDS) fields[f.id] = readingValue(record[f.from], { zeroOk: f.id !== 'xm-resting-hr', max: limits[f.id] })
  return { date, source, updatedAt: text(record.updated_at), device: text(record.device), deviceId: text(record.device_id), fields }
}

/** 整份健康数据 → 规范读数；同一测量时刻只留 updated_at 最新的一条。 */
export function normalizeXiaomiPayload(payload) {
  const root = Array.isArray(payload) ? payload[0] : payload
  // 服务端叫 body_measurements / daily_summaries；短名 body / daily 也认（导入的旧文件）。
  const rows = (short, server) => { const x = list(root?.[short]); return x.length ? x : list(root?.[server]) }
  const bodyByTime = new Map()
  for (const raw of rows('body', 'body_measurements')) {
    const row = normalizeBodyRecord(raw)
    if (!row) continue
    const prev = bodyByTime.get(row.t)
    if (!prev || String(row.updatedAt ?? '') > String(prev.updatedAt ?? '')) bodyByTime.set(row.t, row)
  }
  const dailyByDate = new Map()
  for (const raw of rows('daily', 'daily_summaries')) {
    const row = normalizeDailyRecord(raw)
    if (!row) continue
    const prev = dailyByDate.get(row.date)
    if (!prev || String(row.updatedAt ?? '') > String(prev.updatedAt ?? '')) dailyByDate.set(row.date, row)
  }
  return {
    body: [...bodyByTime.values()].sort((a, b) => b.t - a.t),
    daily: [...dailyByDate.values()].sort((a, b) => String(b.date).localeCompare(String(a.date))),
    lastSyncAt: text(root?.last_sync_at),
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
  name: r.device || (r.source === 'xiaomi_band' ? '小米手环' : r.source === 'mi_fitness_cloud' ? '小米运动健康' : '小米体脂秤'),
  model: r.device || null,
  kind: r.source === 'xiaomi_band' ? 'band' : r.source === 'mi_fitness_cloud' ? 'cloud' : 'scale',
  lastSeenAt: r.measuredAt || r.date,
})

/**
 * 设备体重按「原始记录 id」落进当天的读数：有同一条就更新，没有才新增 —— 重复导入同一份数据
 * 不会多出一条。体重按档案的单位写入（设备报的是公斤）；已被用户删掉的读数不复活。
 * 返回 'added' | 'updated' | 'removed'。
 */
function upsertDeviceWeight(S, r, unit) {
  const id = r.sid || `${r.source}@${r.at || ''}`
  const deleted = isMap(S.deleted?.bodyweight) ? S.deleted.bodyweight : {}
  if (Number(deleted[r.d]) > r.t) return 'removed'
  const day = list(S.bodyweight).find(e => e && e.d === r.d)
  if (day && Number(day.gone?.[id]) >= r.t) return 'removed'
  const known = !!day && readingsOf(day).some(x => x.id === id)
  const w = Math.round((unit === 'lb' ? r.weight * LB_PER_KG : r.weight) * 10) / 10
  addWeighIn(S, { d: r.d, at: r.at, w, t: r.t, id, src: r.source, sid: r.sid })
  return known ? 'updated' : 'added'
}

/**
 * 把一份健康数据落进状态（call inside store.update）。返回 { weights, fields, skipped }。
 * skipped 逐条说明为什么没写：手填优先、这条读数已被用户删掉。
 */
export function applyXiaomiPayload(S, payload, { now = Date.now() } = {}) {
  const { body, daily, lastSyncAt } = normalizeXiaomiPayload(payload)
  ensureXiaomiFields(S)
  const defs = list(S.customMeasurements)
  const unit = S.unit === 'lb' ? 'lb' : 'kg'
  const skipped = []
  let weights = 0, fields = 0

  const measurements = list(S.measurements).map(e => normalizeMeasurementEntry(e, defs))
  const indexOfDay = d => measurements.findIndex(e => e.d === d)
  const sources = { ...(isMap(S.xiaomiReadings) ? S.xiaomiReadings : {}) }
  const dailySources = { ...(isMap(S.xiaomiDaily) ? S.xiaomiDaily : {}) }
  const devices = { ...(isMap(S.xiaomiDevices) ? S.xiaomiDevices : {}) }
  const unbound = isMap(S.xiaomiUnbound) ? S.xiaomiUnbound : {}

  // 设备读数不覆盖手填值；同一天已有的设备读数只有**更新**才覆盖。
  // 字段为空一律可写；字段有值时，只有「这一天已经是设备来源」且「这条读数更新」才写。
  const writeField = (d, stamp, meta, set) => {
    let i = indexOfDay(d)
    if (i < 0) { measurements.push(emptyMeasurement(d, defs)); i = measurements.length - 1 }
    const entry = { ...measurements[i] }
    const newer = !!meta && !!stamp && Date.parse(stamp) > Date.parse(meta.measuredAt || meta.updatedAt || '1970-01-01')
    const before = JSON.stringify(entry)
    set(entry, { can: current => current == null || newer })
    if (JSON.stringify(entry) !== before) { measurements[i] = normalizeMeasurementEntry(entry, defs); fields += 1 }
  }
  const fillOther = (entry, values, can) => {
    const other = list(entry.other).slice()
    for (const [id, v] of Object.entries(values)) {
      if (v == null) continue
      const at = other.findIndex(o => o.id === id)
      if (at < 0) { other.push({ id, name: FIELD_BY_ID[id].name, value: v, unit: FIELD_BY_ID[id].unit }); continue }
      if (can(other[at].value)) other[at] = { ...other[at], value: v }
    }
    entry.other = other
  }
  // 已从本机列表移除的设备不再被同步带回来（读数照常落库）；列表里已有的设备保留它见过的最新时刻。
  const noteDevice = (r, key) => {
    if (unbound[key]) return
    const prev = devices[key]
    const next = { ...(prev || {}), ...deviceOf(r), _ts: now }
    if (prev?.lastSeenAt && String(prev.lastSeenAt) > String(next.lastSeenAt || '')) next.lastSeenAt = prev.lastSeenAt
    devices[key] = next
  }

  // 从早到晚写：同一天后来的读数自然盖住先前的，来源标记也停在最新那条。
  for (const r of [...body].reverse()) {
    if (r.weight != null) {
      const day = list(S.bodyweight).find(e => e && e.d === r.d)
      const manual = day && readingsOf(day).some(x => !x.src)
      if (manual) skipped.push({ d: r.d, field: 'weight', reason: 'manual-wins' })
      else {
        const how = upsertDeviceWeight(S, r, unit)
        if (how === 'added') weights += 1
        else if (how === 'removed') skipped.push({ d: r.d, field: 'weight', reason: 'removed' })
      }
    }
    writeField(r.d, r.measuredAt, sources[r.d], (entry, { can }) => {
      if (can(entry.bodyFat) && r.bodyFat != null) entry.bodyFat = r.bodyFat
      fillOther(entry, r.fields, can)
    })
    noteDevice(r, deviceKeyOf(r))
    const prev = sources[r.d]
    if (!prev || r.t >= Date.parse(prev.measuredAt || '1970-01-01')) {
      sources[r.d] = { source: r.source, device: r.device, deviceId: r.deviceId, sid: r.sid, precision: r.precision, measuredAt: r.measuredAt, whr: r.whr ?? prev?.whr ?? null, _ts: now }
    }
  }

  for (const r of [...daily].reverse()) {
    writeField(r.date, r.updatedAt, dailySources[r.date], (entry, { can }) => fillOther(entry, r.fields, can))
    noteDevice(r, deviceKeyOf(r))
    if (!dailySources[r.date] || String(r.updatedAt || '') >= String(dailySources[r.date].updatedAt || '')) {
      dailySources[r.date] = { source: r.source, device: r.device, deviceId: r.deviceId, updatedAt: r.updatedAt, _ts: now }
    }
  }

  S.measurements = measurements
  S.xiaomiReadings = sources
  S.xiaomiDaily = dailySources
  S.xiaomiDevices = devices
  // 「上次同步」是服务端的同步时刻：导入一份更早的导出文件不会把它往回拨。
  if (lastSyncAt && (!text(S.xiaomiLastSync) || String(lastSyncAt) > String(S.xiaomiLastSync))) S.xiaomiLastSync = lastSyncAt
  return { weights, fields, skipped, devices: Object.keys(devices).length, lastSyncAt }
}

/** 落库结果（applyXiaomiPayload 的返回值）→ 一句给用户看的话。读取与导入文件共用。 */
export function describeXiaomiApply(out) {
  const parts = []
  if (out.weights) parts.push(`新增体重 ${out.weights} 条`)
  if (out.fields) parts.push(`更新测量值 ${out.fields} 项`)
  const manual = out.skipped.filter(x => x.reason === 'manual-wins').length
  const removed = out.skipped.filter(x => x.reason === 'removed').length
  if (manual) parts.push(`${manual} 条体重因当天已有手填记录而没有写入`)
  if (removed) parts.push(`${removed} 条体重已被你删除，没有恢复`)
  return parts.length ? parts.join('；') + '。' : '没有新的读数。'
}

/**
 * 把一台设备从本机列表里拿掉：设备快照留在已解绑记录里（可以放回），历史读数与来源标记一律保留。
 * 服务端的绑定没有变 —— 这里只是这台设备上的显示。
 */
export function unbindXiaomiDevice(S, deviceId, { now = Date.now() } = {}) {
  if (!isMap(S.xiaomiDevices) || !(deviceId in S.xiaomiDevices)) return false
  const device = S.xiaomiDevices[deviceId]
  const next = { ...S.xiaomiDevices }
  delete next[deviceId]
  S.xiaomiDevices = next
  S.xiaomiUnbound = { ...(isMap(S.xiaomiUnbound) ? S.xiaomiUnbound : {}), [deviceId]: { at: now, device, _ts: now } }
  return true
}

/** 把已移除的设备放回本机列表。 */
export function restoreXiaomiDevice(S, deviceId, { now = Date.now() } = {}) {
  const unbound = isMap(S.xiaomiUnbound) ? S.xiaomiUnbound : {}
  const entry = unbound[deviceId]
  if (!entry) return false
  const next = { ...unbound }
  delete next[deviceId]
  S.xiaomiUnbound = next
  if (entry.device) S.xiaomiDevices = { ...(isMap(S.xiaomiDevices) ? S.xiaomiDevices : {}), [deviceId]: { ...entry.device, _ts: now } }
  return true
}

/** 页面要读的汇总：设备、已移除的设备、最近读数（带数值与来源）、字段定义。 */
export function xiaomiSummary(S) {
  const devices = Object.values(isMap(S.xiaomiDevices) ? S.xiaomiDevices : {})
    .map(d => ({ id: d.id, name: d.name, model: d.model, kind: d.kind, lastSeenAt: d.lastSeenAt }))
    .sort((a, b) => String(b.lastSeenAt || '').localeCompare(String(a.lastSeenAt || '')))
  const unbound = Object.entries(isMap(S.xiaomiUnbound) ? S.xiaomiUnbound : {})
    .map(([id, u]) => ({ id, name: u.device?.name || id, model: u.device?.model || null, kind: u.device?.kind || 'scale', lastSeenAt: u.device?.lastSeenAt || null, at: u.at || null }))
    .sort((a, b) => String(b.lastSeenAt || '').localeCompare(String(a.lastSeenAt || '')))
  const byDay = new Map(list(S.measurements).map(e => [e.d, e]))
  const weightOf = d => {
    const day = list(S.bodyweight).find(e => e && e.d === d)
    const r = day ? readingsOf(day).find(x => x.src && x.src.startsWith('xiaomi')) || readingsOf(day)[0] : null
    return r ? { w: r.w, at: r.at, src: r.src || null } : null
  }
  const bodyMeta = isMap(S.xiaomiReadings) ? S.xiaomiReadings : {}
  const dailyMeta = isMap(S.xiaomiDaily) ? S.xiaomiDaily : {}
  const days = new Set([...Object.keys(bodyMeta), ...Object.keys(dailyMeta)])
  const readings = [...days].map(d => {
    const meta = bodyMeta[d] || dailyMeta[d]
    const entry = byDay.get(d)
    const values = {}
    for (const f of ALL_FIELDS) { const v = entry ? measurementValue(entry, 'other:' + f.id) : null; if (v != null) values[f.id] = v }
    return {
      d, kind: bodyMeta[d] ? 'body' : 'daily', source: meta.source, device: meta.device, sid: meta.sid || null,
      precision: meta.precision || null, measuredAt: meta.measuredAt || meta.updatedAt || null, whr: meta.whr ?? null,
      weight: weightOf(d), bodyFat: entry ? entry.bodyFat : null, values,
    }
  }).sort((a, b) => String(b.d).localeCompare(String(a.d)))
  return { devices, unbound, readings, fields: ALL_FIELDS, lastSyncAt: S.xiaomiLastSync || null }
}

/** 一天的来源标记属于哪台设备（与 applyXiaomiPayload 的 deviceKeyOf 同一口径）。 */
const keyOfMeta = meta => meta.deviceId || meta.device || meta.source

/**
 * 一台设备的原始读数：按天一行（从新到旧），只列这台设备读到的项 —— 体重、体脂率与身体成分来自
 * 体脂秤那条，睡眠 / 心率 / 步数来自手环那条；同一天两台设备各有一条，各自一行、各自标来源。
 * 没有读到的项是 null：不补零、不换算。
 */
export function deviceReadingsOf(S, deviceId) {
  const bodyMeta = isMap(S?.xiaomiReadings) ? S.xiaomiReadings : {}
  const dailyMeta = isMap(S?.xiaomiDaily) ? S.xiaomiDaily : {}
  const byDay = new Map(list(S?.measurements).map(e => [e.d, e]))
  const weightOf = d => {
    const day = list(S?.bodyweight).find(e => e && e.d === d)
    const r = day ? readingsOf(day).find(x => XIAOMI_SOURCES.includes(x.src)) : null
    return r ? { w: r.w, at: r.at, src: r.src } : null
  }
  const out = []
  for (const d of new Set([...Object.keys(bodyMeta), ...Object.keys(dailyMeta)])) {
    const body = bodyMeta[d] && keyOfMeta(bodyMeta[d]) === deviceId ? bodyMeta[d] : null
    const daily = dailyMeta[d] && keyOfMeta(dailyMeta[d]) === deviceId ? dailyMeta[d] : null
    if (!body && !daily) continue
    const entry = byDay.get(d)
    const values = {}
    for (const f of [...(body ? XIAOMI_FIELDS : []), ...(daily ? XIAOMI_DAILY_FIELDS : [])]) {
      const v = entry ? measurementValue(entry, 'other:' + f.id) : null
      if (v != null) values[f.id] = v
    }
    const meta = body || daily
    out.push({
      d, kind: body ? 'body' : 'daily', source: meta.source, device: meta.device || null,
      measuredAt: (body ? body.measuredAt : daily.updatedAt) || null,
      weight: body ? weightOf(d) : null,
      bodyFat: body && entry ? entry.bodyFat : null,
      whr: body ? body.whr ?? null : null,
      values,
    })
  }
  return out.sort((a, b) => String(b.d).localeCompare(String(a.d)) || (a.kind === 'body' ? -1 : 1))
}
