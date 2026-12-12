import { describe, expect, it } from 'vitest'
import {
  readingValue, parseMeasuredAt, normalizeBodyRecord, normalizeDailyRecord, normalizeXiaomiPayload,
  applyXiaomiPayload, unbindXiaomiDevice, xiaomiSummary, ensureXiaomiFields, XIAOMI_FIELDS,
} from './easy-xiaomi.js'
import { readingsOf } from './weigh-ins.js'

// health_read 的返回形状（与原 Easy Pro 的服务端契约一致）。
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
})
