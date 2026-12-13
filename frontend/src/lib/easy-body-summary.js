// 数据首页「身体数据」那一行的读取层：体重、体脂率、骨骼肌量各取最新一条真实读数。
//
// 没有读数就是 null（页面写「未记录」），不补零、不臆造；日期写错的未来记录不算最新。
// 纯函数：不碰 DOM、不改状态，时间由调用方注入（today）。

import { measurementValue } from './measurements.js'
import { todayISO } from './format.js'

// 骨骼肌量：旧版体测迁移与小米读数共用同一个自定义测量字段（见 lib/easy-migrate.js、lib/easy-xiaomi.js）。
export const SKELETAL_MUSCLE_KEY = 'other:xm-skeletal-muscle'

const list = v => (Array.isArray(v) ? v : [])
const round1 = n => Math.round(Number(n) * 10) / 10

/** 测量记录里最新的一条有该字段读数的记录。 */
function latestMeasurementOf(S, key, today) {
  let best = null
  for (const entry of list(S?.measurements)) {
    if (!entry?.d || entry.d > today) continue
    const value = measurementValue(entry, key)
    if (value == null) continue
    if (!best || entry.d >= best.d) best = { d: entry.d, value }
  }
  return best
}

/** 体重记录里最新的一天（S.bodyweight 的 w 是当天规则下的那个值）。 */
function latestBodyweightOf(S, today) {
  let best = null
  for (const day of list(S?.bodyweight)) {
    if (!day?.d || day.d > today || !(Number(day.w) > 0)) continue
    if (!best || day.d >= best.d) best = { d: day.d, value: Number(day.w) }
  }
  return best
}

/**
 * 三项各一个读数：{ key, label, value, unit, d }；没有读数时 value 为 null（页面写「未记录」）。
 * 体重按档案单位给；体脂率是百分比；骨骼肌量是字段自己的单位（kg）。
 */
export function bodySummary(S, today = todayISO()) {
  const weight = latestBodyweightOf(S, today)
  const fat = latestMeasurementOf(S, 'bodyFat', today)
  const muscle = latestMeasurementOf(S, SKELETAL_MUSCLE_KEY, today)
  return [
    { key: 'weight', label: '体重', unit: S?.unit === 'lb' ? 'lb' : 'kg', d: weight?.d ?? null, value: weight ? round1(weight.value) : null },
    { key: 'bodyFat', label: '体脂率', unit: '%', d: fat?.d ?? null, value: fat ? round1(fat.value) : null },
    { key: 'muscle', label: '骨骼肌量', unit: 'kg', d: muscle?.d ?? null, value: muscle ? round1(muscle.value) : null },
  ]
}

/** 读数 → 页面上的那行字；没有读数就是「未记录」。 */
export const bodyMetricText = metric => (metric?.value == null ? '未记录' : `${metric.value} ${metric.unit}`)
