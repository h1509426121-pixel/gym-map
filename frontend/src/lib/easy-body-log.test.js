import { describe, expect, it } from 'vitest'
import { BODY_LOG_FIELDS, bodyLogUnit, bodyLogValues, parseBodyLog, saveBodyLog } from './easy-body-log.js'
import { measurementValue, normalizeMeasurementsState } from './measurements.js'
import { readingsOf } from './weigh-ins.js'

// 常用身体数据的记录：体重、体脂率、骨骼肌量、肌肉量、脂肪量；只写填了的项。

const S = over => ({ unit: 'kg', measurements: [], customMeasurements: [], bodyweight: [], ...over })
const texts = over => ({ weight: '', bodyFat: '', 'other:xm-skeletal-muscle': '', 'other:xm-muscle-mass': '', 'other:xm-fat-mass': '', ...over })
const now = Date.parse('2026-12-14T08:30:00')

describe('表单的字段', () => {
  it('就是最常记的五项', () => {
    expect(BODY_LOG_FIELDS.map(f => f.label)).toEqual(['体重', '体脂率', '骨骼肌量', '肌肉量', '脂肪量'])
    expect(BODY_LOG_FIELDS.map(f => bodyLogUnit(S({}), f))).toEqual(['kg', '%', 'kg', 'kg', 'kg'])
    expect(bodyLogUnit(S({ unit: 'lb' }), BODY_LOG_FIELDS[0])).toBe('lb')
  })
})

describe('读表单', () => {
  it('空的项不写，填了的才写', () => {
    expect(parseBodyLog(texts({ weight: '70.26', bodyFat: '15' }))).toEqual({ values: { weight: 70.3, bodyFat: 15 } })
  })

  it('一项都没填就不让保存', () => {
    expect(parseBodyLog(texts())).toEqual({ error: '至少填一项再保存' })
  })

  it('不合理的数字整份拒绝，并说明是哪一项', () => {
    expect(parseBodyLog(texts({ weight: '0' })).error).toMatch(/体重/)
    expect(parseBodyLog(texts({ weight: 'abc' })).error).toMatch(/体重/)
    expect(parseBodyLog(texts({ bodyFat: '120' })).error).toMatch(/体脂率/)
    expect(parseBodyLog(texts({ 'other:xm-muscle-mass': '-3' })).error).toMatch(/肌肉量/)
  })
})

describe('写数据', () => {
  it('体重写进体重记录（手填），体脂率与三项质量写进当天那一条测量', () => {
    const s = S()
    const written = saveBodyLog(s, '2026-12-14', { weight: 70.3, bodyFat: 15, 'other:xm-skeletal-muscle': 33.2, 'other:xm-muscle-mass': 52, 'other:xm-fat-mass': 10.5 }, { now })
    expect(written).toBe(5)
    expect(readingsOf(s.bodyweight[0])[0]).toMatchObject({ w: 70.3 })
    expect(s.bodyweight[0].ins[0].src).toBeUndefined()
    const entry = s.measurements.find(e => e.d === '2026-12-14')
    expect(entry.bodyFat).toBe(15)
    expect(measurementValue(entry, 'other:xm-skeletal-muscle')).toBe(33.2)
    expect(measurementValue(entry, 'other:xm-muscle-mass')).toBe(52)
    expect(measurementValue(entry, 'other:xm-fat-mass')).toBe(10.5)
    // 三项质量用的自定义测量定义补上了，单位和设备读数用的是同一组。
    expect(s.customMeasurements.map(c => c.id)).toEqual(['xm-skeletal-muscle', 'xm-muscle-mass', 'xm-fat-mass'])
    expect(s.customMeasurements.every(c => c.unit === 'kg')).toBe(true)
  })

  it('没填的项不写，也不覆盖当天已有的读数', () => {
    const s = S()
    saveBodyLog(s, '2026-12-14', { weight: 70, bodyFat: 15 }, { now })
    const written = saveBodyLog(s, '2026-12-14', { 'other:xm-fat-mass': 10 }, { now: now + 1000 })
    expect(written).toBe(1)
    expect(readingsOf(s.bodyweight[0])).toHaveLength(1)
    const entry = s.measurements.find(e => e.d === '2026-12-14')
    expect(entry.bodyFat).toBe(15)
    expect(measurementValue(entry, 'other:xm-fat-mass')).toBe(10)
  })

  it('再记一次体重是改手填的那一条，不会多出一条；设备读数不动', () => {
    const s = S({ bodyweight: [{ d: '2026-12-14', w: 70, t: now, ins: [{ id: 'm1', at: '07:00', w: 70, t: now }] }] })
    saveBodyLog(s, '2026-12-14', { weight: 70.4 }, { now: now + 1000 })
    expect(readingsOf(s.bodyweight[0])).toHaveLength(1)
    expect(readingsOf(s.bodyweight[0])[0].w).toBe(70.4)

    const d = S({ bodyweight: [{ d: '2026-12-14', w: 69, t: now, ins: [{ id: 'x1', at: '07:00', w: 69, t: now, src: 'xiaomi_scale' }] }] })
    saveBodyLog(d, '2026-12-14', { weight: 70 }, { now: now + 1000 })
    expect(readingsOf(d.bodyweight[0]).map(r => [r.w, r.src || null])).toEqual([[69, 'xiaomi_scale'], [70, null]])
  })

  it('写完仍然是每天一条测量', () => {
    const s = S()
    saveBodyLog(s, '2026-12-13', { bodyFat: 16 }, { now })
    saveBodyLog(s, '2026-12-14', { bodyFat: 15 }, { now })
    normalizeMeasurementsState(s)
    expect(s.measurements.map(e => e.d)).toEqual(['2026-12-13', '2026-12-14'])
  })

  it('日期不对就什么都不写', () => {
    const s = S()
    expect(saveBodyLog(s, '2026-13-01', { weight: 70 }, { now })).toBe(0)
    expect(s.measurements).toEqual([])
  })
})

describe('打开表单时的预填', () => {
  it('填的是当天真实的读数；设备体重不拿来冒充手填', () => {
    const s = S({
      bodyweight: [{ d: '2026-12-14', w: 69, t: now, ins: [{ id: 'x1', at: '07:00', w: 69, t: now, src: 'xiaomi_scale' }] }],
    })
    saveBodyLog(s, '2026-12-14', { bodyFat: 15, 'other:xm-skeletal-muscle': 33.2 }, { now })
    expect(bodyLogValues(s, '2026-12-14')).toEqual({ weight: null, bodyFat: 15, 'other:xm-skeletal-muscle': 33.2, 'other:xm-muscle-mass': null, 'other:xm-fat-mass': null })
    expect(bodyLogValues(s, '2026-12-13')).toEqual({ weight: null, bodyFat: null, 'other:xm-skeletal-muscle': null, 'other:xm-muscle-mass': null, 'other:xm-fat-mass': null })
  })

  it('手填的体重会预填', () => {
    const s = S()
    saveBodyLog(s, '2026-12-14', { weight: 70.3 }, { now })
    expect(bodyLogValues(s, '2026-12-14').weight).toBe(70.3)
  })
})
