// 常用身体数据的记录：体重、体脂率、骨骼肌量、肌肉量、脂肪量。
//
// 这是数据首页「身体数据」那一行与身体数据详情页的「记录」入口打开的表单（components/EasyBodyLogSheet.jsx）。
// 围度（颈围、腰围……）是另一套测量，留在「测量历史与全部指标」里，不占这个入口。
//
// 写入的位置和设备读数完全一致，所以手填与小米体脂秤的读数落在同一处、同一套口径：
//   体重      S.bodyweight（按档案单位），手填的读数优先于设备读数
//   体脂率    当天测量条目的 bodyFat（%）
//   三项质量  当天测量条目里的自定义测量（kg），与设备读数共用 xm-skeletal-muscle / xm-muscle-mass /
//             xm-fat-mass 三个字段（lib/easy-xiaomi.js）
// 没填的项不写：既不补零，也不覆盖当天已有的读数。

import { XIAOMI_FIELDS } from './easy-xiaomi.js'
import { emptyMeasurement, normalizeMeasurementEntry, measurementValue } from './measurements.js'
import { addWeighIn, editWeighIn, readingsOf, timeOf, dayOf } from './weigh-ins.js'

const list = v => (Array.isArray(v) ? v : [])

/** 一个真的存在的日期（2026-13-01 这种不存在的日子不算）。 */
const isDay = v => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(v || ''))) return false
  const [y, m, d] = String(v).split('-').map(Number)
  const dt = new Date(y, m - 1, d)
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d
}

const xiaomiField = id => XIAOMI_FIELDS.find(f => f.id === id)

/** 表单里的五项。`key` 是测量条目里的键（体脂率是内置字段，三项质量是自定义测量）。 */
export const BODY_LOG_FIELDS = Object.freeze([
  { key: 'weight', label: '体重', weight: true },
  { key: 'bodyFat', label: '体脂率', unit: '%' },
  ...['xm-skeletal-muscle', 'xm-muscle-mass', 'xm-fat-mass'].map(id => {
    const f = xiaomiField(id)
    return { key: 'other:' + f.id, id: f.id, label: f.name, unit: f.unit }
  }),
])

/** 这一项在表单里显示的单位：体重按档案单位，其余是字段自己的单位。 */
export const bodyLogUnit = (S, field) => (field.weight ? (S?.unit === 'lb' ? 'lb' : 'kg') : field.unit)

/** 某一天现有的读数（打开表单时预填；没有就是 null）。体重只预填手填的读数，设备读数不拿来冒充手填。 */
export function bodyLogValues(S, date) {
  const entry = list(S?.measurements).find(e => e?.d === date)
  const day = list(S?.bodyweight).find(e => e?.d === date)
  const manual = day ? readingsOf(day).find(r => !r.src) : null
  const out = {}
  for (const f of BODY_LOG_FIELDS) {
    if (f.weight) { out[f.key] = manual ? manual.w : null; continue }
    out[f.key] = entry ? measurementValue(entry, f.key) : null
  }
  return out
}

const LIMITS = { weight: 700, bodyFat: 100, mass: 700 }

/**
 * 把表单里的文字读成数值。空的项不返回（不写）；填了但不合理的整份拒绝并说明是哪一项。
 * 返回 `{ values }` 或 `{ error }`。
 */
export function parseBodyLog(texts) {
  const values = {}
  for (const f of BODY_LOG_FIELDS) {
    const raw = String(texts?.[f.key] ?? '').trim()
    if (raw === '') continue
    const n = Number(raw)
    const max = f.weight ? LIMITS.weight : f.key === 'bodyFat' ? LIMITS.bodyFat : LIMITS.mass
    const zeroOk = f.key === 'bodyFat'
    if (!Number.isFinite(n) || n < 0 || n > max || (!zeroOk && n === 0)) {
      return { error: `${f.label}请填 0 到 ${max} 之间的数字` }
    }
    values[f.key] = Math.round(n * 10) / 10
  }
  return Object.keys(values).length ? { values } : { error: '至少填一项再保存' }
}

/**
 * 写某一天的身体数据（在 store.update 里调用）。返回写了几个字段。
 * `values` 是 parseBodyLog 的结果：只有给了值的字段会被写。
 */
export function saveBodyLog(s, date, values, { now = Date.now() } = {}) {
  if (!isDay(date)) return 0
  // 三项质量用的自定义测量：没有就补上定义（和设备读数是同一组字段）。
  const defs = list(s.customMeasurements).slice()
  for (const f of BODY_LOG_FIELDS) {
    if (f.id && !defs.some(c => c && c.id === f.id)) defs.push({ id: f.id, name: f.label, unit: f.unit, enabled: true })
  }
  s.customMeasurements = defs

  const measurements = list(s.measurements).map(e => normalizeMeasurementEntry(e, defs))
  let at = measurements.findIndex(e => e.d === date)
  if (at < 0) { measurements.push(emptyMeasurement(date, defs)); at = measurements.length - 1 }
  const entry = { ...measurements[at] }
  let written = 0

  for (const f of BODY_LOG_FIELDS) {
    const v = values[f.key]
    if (v == null) continue
    if (f.weight) {
      // 这一天已经有手填的体重就改它，没有才新增一条；设备读数不动。
      const day = list(s.bodyweight).find(b => b && b.d === date)
      const manual = day ? readingsOf(day).find(r => !r.src) : null
      const ok = manual
        ? editWeighIn(s, date, manual.id, { w: v }, now)
        : addWeighIn(s, { d: date, at: date === dayOf(now) ? timeOf(now) : null, w: v, t: now })
      if (ok) written++
      continue
    }
    if (f.key === 'bodyFat') entry.bodyFat = v
    else {
      const other = list(entry.other).slice()
      const i = other.findIndex(o => o.id === f.id)
      if (i < 0) other.push({ id: f.id, name: f.label, value: v, unit: f.unit })
      else other[i] = { ...other[i], value: v }
      entry.other = other
    }
    written++
  }

  if (written) {
    entry.t = now
    measurements[at] = normalizeMeasurementEntry(entry, defs)
    s.measurements = measurements
  }
  return written
}
