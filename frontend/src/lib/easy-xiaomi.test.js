import { describe, expect, it } from 'vitest'
import {
  readingValue, parseMeasuredAt, normalizeBodyRecord, normalizeDailyRecord, normalizeXiaomiPayload,
  applyXiaomiPayload, unbindXiaomiDevice, restoreXiaomiDevice, xiaomiSummary, ensureXiaomiFields, XIAOMI_FIELDS,
  deviceReadingsOf,
} from './easy-xiaomi.js'
import { readingsOf, removeWeighIn } from './weigh-ins.js'

// 一份健康数据的形状（与原 Easy Pro 的服务端返回一致）。
const body = (over = {}) => ({
  measured_at: '2026-12-10T07:30:00+08:00', source: 'xiaomi_scale', source_record_id: 'rec-1',
  device: '米家八电极体脂秤 S800', device_id: 'dev-1', time_precision: 'minute', updated_at: '2026-12-10T07:31:00Z',
  weight_kg: 70.4, body_fat_pct: 18.2, skeletal_muscle_mass_kg: 31.2, muscle_mass_kg: 48, fat_mass_kg: 12.8,
  bmi: 22.1, muscle_rate_pct: 68.2, bone_mass_kg: 2.9, visceral_fat_level: 5, basal_metabolism_kcal: 1650,
  body_score: 82, whr: 0.84, lean_mass_kg: 57.6, ...over,
})
const daily = (over = {}) => ({
  summary_date: '2026-12-10', source: 'xiaomi_band', updated_at: '2026-12-10T08:00:00Z',
  sleep_minutes: 430, sleep_score: 81, resting_hr_bpm: 54, steps: 8200, ...over,
})
const payload = (over = {}) => ({ body: [body()], daily: [daily()], last_sync_at: '2026-12-10T08:05:00Z', ...over })
const emptyState = () => ({ unit: 'kg', bodyweight: [], measurements: [], customMeasurements: [] })

describe('readingValue', () => {
  it('takes finite, non-negative numbers and rounds them', () => {
    expect(readingValue(70.444)).toBe(70.44)
    expect(readingValue('12.5')).toBe(12.5)
    expect(readingValue(-1)).toBeNull()
    expect(readingValue('abc')).toBeNull()
    expect(readingValue(null)).toBeNull()
    expect(readingValue(1e9)).toBeNull()
  })
  it('keeps a zero only where zero is a reading', () => {
    expect(readingValue(0)).toBeNull()
    expect(readingValue(0, { zeroOk: true })).toBe(0)
  })
})

describe('parseMeasuredAt', () => {
  it('reads the local day and time, and no time when the precision is a day', () => {
    const at = parseMeasuredAt('2026-12-10T07:30:00+08:00', 'minute')
    expect(at.d).toBe('2026-12-10')
    expect(at.at).toBe('07:30')
    expect(parseMeasuredAt('2026-12-10T07:30:00+08:00', 'date').at).toBeNull()
    expect(parseMeasuredAt('not a date', 'minute')).toBeNull()
  })
})

describe('normalize', () => {
  it('drops a record without a time or a known source, and keeps unknown values unknown', () => {
    expect(normalizeBodyRecord(body({ measured_at: null }))).toBeNull()
    expect(normalizeBodyRecord(body({ source: 'apple_health' }))).toBeNull()
    expect(normalizeBodyRecord(null)).toBeNull()
    const r = normalizeBodyRecord(body({ skeletal_muscle_mass_kg: null, body_score: 0, weight_kg: 0 }))
    expect(r.fields['xm-skeletal-muscle']).toBeNull()
    expect(r.fields['xm-body-score']).toBe(0)
    expect(r.weight).toBeNull()          // 0 kg 不是读数
  })

  it('never turns lean mass into skeletal muscle', () => {
    const r = normalizeBodyRecord(body({ skeletal_muscle_mass_kg: null, lean_mass_kg: 57.6 }))
    expect(r.fields['xm-skeletal-muscle']).toBeNull()
    expect(Object.values(r.fields)).not.toContain(57.6)
  })

  it('keeps the waist-hip ratio at two decimals, outside the one-decimal measurements', () => {
    expect(normalizeBodyRecord(body({ whr: 0.84 })).whr).toBe(0.84)
    expect(normalizeBodyRecord(body({ whr: 0 })).whr).toBeNull()
    const S = emptyState()
    applyXiaomiPayload(S, payload(), { now: 1 })
    expect(S.customMeasurements.some(c => c.id === 'xm-whr')).toBe(false)
    expect(xiaomiSummary(S).readings[0].whr).toBe(0.84)
  })

  it('keeps one record per measurement time, the latest update winning', () => {
    const out = normalizeXiaomiPayload(payload({ body: [body({ updated_at: '2026-12-10T07:31:00Z', weight_kg: 70.4 }), body({ updated_at: '2026-12-10T09:00:00Z', weight_kg: 70.9 })] }))
    expect(out.body).toHaveLength(1)
    expect(out.body[0].weight).toBe(70.9)
    expect(out.lastSyncAt).toBe('2026-12-10T08:05:00Z')
  })

  it('reads a daily record only with a date and a known source', () => {
    expect(normalizeDailyRecord(daily()).fields['xm-sleep-score']).toBe(81)
    expect(normalizeDailyRecord(daily({ summary_date: '2026-13-01' }))).toBeNull()
    expect(normalizeDailyRecord(daily({ source: 'other' }))).toBeNull()
  })

  it('reads the shape the server really returns', () => {
    const server = { ok: true, body_measurements: [body()], daily_summaries: [daily()], last_sync_at: '2026-12-10T08:05:00Z' }
    const out = normalizeXiaomiPayload(server)
    expect(out.body).toHaveLength(1)
    expect(out.daily).toHaveLength(1)
    expect(out.lastSyncAt).toBe('2026-12-10T08:05:00Z')
    expect(normalizeXiaomiPayload([server]).body[0].weight).toBe(70.4)
    expect(normalizeXiaomiPayload({ ok: true, body_measurements: [], daily_summaries: [] }).body).toEqual([])
  })
})

describe('applyXiaomiPayload', () => {
  it('adds the Xiaomi fields as custom measurements, once', () => {
    const S = emptyState()
    applyXiaomiPayload(S, payload(), { now: 1 })
    const ids = S.customMeasurements.map(c => c.id)
    expect(ids).toContain('xm-skeletal-muscle')
    expect(ids).toContain('xm-sleep-score')
    applyXiaomiPayload(S, payload(), { now: 2 })
    expect(S.customMeasurements.length).toBe(ids.length)
    expect(ensureXiaomiFields({ customMeasurements: [] })).toBe(XIAOMI_FIELDS.length + 4)
  })

  it('writes the weight with its source and record id, and a second import does not duplicate it', () => {
    const S = emptyState()
    const first = applyXiaomiPayload(S, payload(), { now: 1 })
    expect(first.weights).toBe(1)
    const day = S.bodyweight.find(e => e.d === '2026-12-10')
    expect(readingsOf(day)).toHaveLength(1)
    expect(readingsOf(day)[0]).toMatchObject({ w: 70.4, src: 'xiaomi_scale', sid: 'rec-1' })
    const second = applyXiaomiPayload(S, payload({ body: [body({ weight_kg: 70.9 })] }), { now: 2 })
    expect(second.weights).toBe(0)
    expect(readingsOf(S.bodyweight.find(e => e.d === '2026-12-10'))).toHaveLength(1)
    expect(readingsOf(S.bodyweight.find(e => e.d === '2026-12-10'))[0].w).toBe(70.9)
  })

  it('never overwrites a weight the user typed', () => {
    const S = emptyState()
    S.bodyweight = [{ d: '2026-12-10', w: 69.9, t: 1 }]
    const out = applyXiaomiPayload(S, payload(), { now: 1 })
    expect(out.weights).toBe(0)
    expect(out.skipped).toEqual([{ d: '2026-12-10', field: 'weight', reason: 'manual-wins' }])
    expect(readingsOf(S.bodyweight[0])[0].w).toBe(69.9)
  })

  it('files the body composition under the day, with where it came from', () => {
    const S = emptyState()
    applyXiaomiPayload(S, payload(), { now: 1 })
    const entry = S.measurements.find(e => e.d === '2026-12-10')
    expect(entry.bodyFat).toBe(18.2)
    expect(entry.other.find(o => o.id === 'xm-skeletal-muscle').value).toBe(31.2)
    expect(entry.other.find(o => o.id === 'xm-sleep-score').value).toBe(81)
    expect(S.xiaomiReadings['2026-12-10']).toMatchObject({ source: 'xiaomi_scale', device: '米家八电极体脂秤 S800', sid: 'rec-1', precision: 'minute' })
    expect(Object.values(S.xiaomiDevices).map(d => d.kind).sort()).toEqual(['band', 'scale'])
    expect(S.xiaomiLastSync).toBe('2026-12-10T08:05:00Z')
  })

  it('leaves a value the user typed alone, and lets a newer device reading replace an older one', () => {
    const S = emptyState()
    S.measurements = [{ d: '2026-12-10', bodyFat: 20, other: [{ id: 'xm-skeletal-muscle', name: '骨骼肌量', value: 30, unit: 'kg' }] }]
    applyXiaomiPayload(S, payload(), { now: 1 })
    let entry = S.measurements.find(e => e.d === '2026-12-10')
    expect(entry.bodyFat).toBe(20)
    expect(entry.other.find(o => o.id === 'xm-skeletal-muscle').value).toBe(30)
    // 同一天先有一条更早的设备读数，再来一条更新的：更新覆盖，回退的旧读数不覆盖。
    const S2 = emptyState()
    applyXiaomiPayload(S2, payload({ body: [body({ measured_at: '2026-12-10T07:00:00+08:00', skeletal_muscle_mass_kg: 31 })] }), { now: 1 })
    applyXiaomiPayload(S2, payload({ body: [body({ measured_at: '2026-12-10T09:00:00+08:00', skeletal_muscle_mass_kg: 31.5 })] }), { now: 2 })
    entry = S2.measurements.find(e => e.d === '2026-12-10')
    expect(entry.other.find(o => o.id === 'xm-skeletal-muscle').value).toBe(31.5)
    applyXiaomiPayload(S2, payload({ body: [body({ measured_at: '2026-12-10T08:00:00+08:00', skeletal_muscle_mass_kg: 29 })] }), { now: 3 })
    expect(S2.measurements.find(e => e.d === '2026-12-10').other.find(o => o.id === 'xm-skeletal-muscle').value).toBe(31.5)
  })

  it('writes the weight in the unit of the profile', () => {
    const S = { ...emptyState(), unit: 'lb' }
    applyXiaomiPayload(S, payload(), { now: 1 })
    expect(readingsOf(S.bodyweight.find(e => e.d === '2026-12-10'))[0].w).toBe(155.2)   // 70.4 kg
  })

  it('does not bring back a weight the user deleted', () => {
    const two = [body({ source_record_id: 'rec-1' }), body({ measured_at: '2026-12-10T21:40:00+08:00', source_record_id: 'rec-2', weight_kg: 71 })]
    const S = emptyState()
    applyXiaomiPayload(S, payload({ body: two }), { now: 1 })
    expect(readingsOf(S.bodyweight.find(e => e.d === '2026-12-10'))).toHaveLength(2)
    removeWeighIn(S, '2026-12-10', 'rec-2', Date.parse('2026-12-11T00:00:00Z'))
    const out = applyXiaomiPayload(S, payload({ body: [two[1]] }), { now: 2 })
    expect(out.weights).toBe(0)
    expect(out.skipped).toEqual([{ d: '2026-12-10', field: 'weight', reason: 'removed' }])
    expect(readingsOf(S.bodyweight.find(e => e.d === '2026-12-10')).map(x => x.id)).toEqual(['rec-1'])
    // 整天删掉之后再导入同一份数据，同样不复活。
    const S2 = { ...emptyState(), deleted: { bodyweight: { '2026-12-10': Date.parse('2026-12-11T00:00:00Z') } } }
    const out2 = applyXiaomiPayload(S2, payload(), { now: 1 })
    expect(out2.weights).toBe(0)
    expect(out2.skipped[0].reason).toBe('removed')
    expect(S2.bodyweight).toEqual([])
  })

  it('lets the later reading of a day win, and never lets an older one undo it', () => {
    const S = emptyState()
    applyXiaomiPayload(S, payload({ body: [
      body({ measured_at: '2026-12-10T21:40:00+08:00', source_record_id: 'rec-2', weight_kg: 71, skeletal_muscle_mass_kg: 31.6 }),
      body({ measured_at: '2026-12-10T07:30:00+08:00', source_record_id: 'rec-1', weight_kg: 70.4, skeletal_muscle_mass_kg: 31.2 }),
    ] }), { now: 1 })
    expect(S.measurements.find(e => e.d === '2026-12-10').other.find(o => o.id === 'xm-skeletal-muscle').value).toBe(31.6)
    expect(S.xiaomiReadings['2026-12-10'].measuredAt).toBe('2026-12-10T21:40:00+08:00')
    expect(readingsOf(S.bodyweight.find(e => e.d === '2026-12-10'))).toHaveLength(2)
    applyXiaomiPayload(S, payload({ body: [body({ source_record_id: 'rec-1', skeletal_muscle_mass_kg: 29 })] }), { now: 2 })
    expect(S.measurements.find(e => e.d === '2026-12-10').other.find(o => o.id === 'xm-skeletal-muscle').value).toBe(31.6)
    expect(S.xiaomiReadings['2026-12-10'].measuredAt).toBe('2026-12-10T21:40:00+08:00')
  })

  it('keeps the source of a day that only has band data', () => {
    const S = emptyState()
    applyXiaomiPayload(S, payload({ body: [], daily: [daily({ summary_date: '2026-12-09' })] }), { now: 1 })
    expect(S.xiaomiDaily['2026-12-09']).toMatchObject({ source: 'xiaomi_band' })
    const sum = xiaomiSummary(S)
    expect(sum.readings).toHaveLength(1)
    expect(sum.readings[0]).toMatchObject({ d: '2026-12-09', kind: 'daily', source: 'xiaomi_band' })
    expect(sum.readings[0].values['xm-sleep-score']).toBe(81)
    expect(sum.devices.map(d => d.kind)).toEqual(['band'])
  })

  it('never moves the last sync time backwards', () => {
    const S = emptyState()
    applyXiaomiPayload(S, payload({ last_sync_at: '2026-12-10T08:05:00Z' }), { now: 1 })
    applyXiaomiPayload(S, payload({ last_sync_at: '2026-12-01T08:05:00Z' }), { now: 2 })
    expect(S.xiaomiLastSync).toBe('2026-12-10T08:05:00Z')
    applyXiaomiPayload(S, payload({ last_sync_at: '2026-12-11T08:05:00Z' }), { now: 3 })
    expect(S.xiaomiLastSync).toBe('2026-12-11T08:05:00Z')
  })
})

describe('devices and summary', () => {
  it('unbinds a device without touching the readings', () => {
    const S = emptyState()
    applyXiaomiPayload(S, payload(), { now: 1 })
    const id = Object.keys(S.xiaomiDevices)[0]
    expect(unbindXiaomiDevice(S, id, { now: 2 })).toBe(true)
    expect(S.xiaomiDevices[id]).toBeUndefined()
    expect(S.xiaomiReadings['2026-12-10']).toBeTruthy()
    expect(unbindXiaomiDevice(S, id, { now: 3 })).toBe(false)
  })

  it('summarises devices and readings for the page', () => {
    const S = emptyState()
    applyXiaomiPayload(S, payload(), { now: 1 })
    const sum = xiaomiSummary(S)
    expect(sum.devices.map(d => d.kind).sort()).toEqual(['band', 'scale'])
    expect(sum.readings[0]).toMatchObject({ d: '2026-12-10', source: 'xiaomi_scale', bodyFat: 18.2 })
    expect(sum.readings[0].weight).toMatchObject({ w: 70.4, src: 'xiaomi_scale' })
    expect(sum.readings[0].values['xm-skeletal-muscle']).toBe(31.2)
    expect(sum.lastSyncAt).toBe('2026-12-10T08:05:00Z')
    expect(xiaomiSummary({}).readings).toEqual([])
  })

  it('keeps a removed device out of the list until it is put back', () => {
    const S = emptyState()
    applyXiaomiPayload(S, payload(), { now: 1 })
    const id = Object.keys(S.xiaomiDevices)[0]
    unbindXiaomiDevice(S, id, { now: 2 })
    applyXiaomiPayload(S, payload(), { now: 3 })
    expect(S.xiaomiDevices[id]).toBeUndefined()
    expect(xiaomiSummary(S).unbound.map(d => d.id)).toEqual([id])
    expect(restoreXiaomiDevice(S, id, { now: 4 })).toBe(true)
    expect(S.xiaomiDevices[id].name).toBeTruthy()
    expect(S.xiaomiUnbound[id]).toBeUndefined()
    expect(restoreXiaomiDevice(S, id, { now: 5 })).toBe(false)
  })
})

describe('deviceReadingsOf', () => {
  it('lists one device\'s own readings by day, and leaves the other device\'s out', () => {
    const S = emptyState()
    applyXiaomiPayload(S, payload(), { now: 1 })
    const scale = deviceReadingsOf(S, 'dev-1')
    expect(scale).toHaveLength(1)
    expect(scale[0]).toMatchObject({ d: '2026-12-10', kind: 'body', source: 'xiaomi_scale', weight: { w: 70.4, src: 'xiaomi_scale' }, bodyFat: 18.2, whr: 0.84 })
    expect(scale[0].values['xm-skeletal-muscle']).toBe(31.2)
    expect(scale[0].values['xm-sleep-min']).toBeUndefined()
    const band = deviceReadingsOf(S, 'xiaomi_band')
    expect(band).toHaveLength(1)
    expect(band[0]).toMatchObject({ d: '2026-12-10', kind: 'daily', source: 'xiaomi_band', weight: null, bodyFat: null, whr: null })
    expect(band[0].values).toEqual({ 'xm-sleep-score': 81, 'xm-sleep-min': 430, 'xm-resting-hr': 54, 'xm-steps': 8200 })
    expect(deviceReadingsOf(S, 'nope')).toEqual([])
    expect(deviceReadingsOf({}, 'dev-1')).toEqual([])
  })

  it('orders the days newest first', () => {
    const S = emptyState()
    applyXiaomiPayload(S, payload({ body: [], daily: [daily(), daily({ summary_date: '2026-12-09' })] }), { now: 1 })
    expect(deviceReadingsOf(S, 'xiaomi_band').map(r => r.d)).toEqual(['2026-12-10', '2026-12-09'])
  })
})

it('aligns UTC scale timestamps with the Shanghai summary day and rejects invalid values', () => {
  expect(parseMeasuredAt('2026-12-09T23:30:00Z')).toMatchObject({ d: '2026-12-10', at: '07:30' })
  expect(parseMeasuredAt('2026-02-30T01:00:00Z')).toBeNull()
  expect(parseMeasuredAt('2026-12-09').at).toBeNull()
  expect(normalizeDailyRecord(daily({ steps: ' ', sleep_minutes: 1500, resting_hr_bpm: 0, sleep_score: true })).fields)
    .toEqual({ 'xm-steps': null, 'xm-sleep-min': null, 'xm-resting-hr': null, 'xm-sleep-score': null })
})
