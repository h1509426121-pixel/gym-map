import { describe, it, expect } from 'vitest'
import { bodySummary, bodyMetricText } from './easy-body-summary.js'

describe('身体数据三项', () => {
  it('没有读数就是「未记录」，不补零', () => {
    const out = bodySummary({ unit: 'kg', bodyweight: [], measurements: [] }, '2026-12-13')
    expect(out.map(m => m.label)).toEqual(['体重', '体脂率', '骨骼肌量'])
    expect(out.every(m => m.value === null)).toBe(true)
    expect(out.map(bodyMetricText)).toEqual(['未记录', '未记录', '未记录'])
  })

  it('各取最新一条真实读数', () => {
    const S = {
      unit: 'kg',
      bodyweight: [{ d: '2026-12-01', w: 74.2 }, { d: '2026-12-12', w: 75.6 }],
      measurements: [
        { d: '2026-12-01', bodyFat: 18.2 },
        { d: '2026-12-12', bodyFat: 18.6, other: [{ id: 'xm-skeletal-muscle', name: '骨骼肌量', value: 32.4, unit: 'kg' }] },
      ],
    }
    const out = bodySummary(S, '2026-12-13')
    expect(out.map(bodyMetricText)).toEqual(['75.6 kg', '18.6 %', '32.4 kg'])
    expect(out[0].d).toBe('2026-12-12')
  })

  it('只有零不是读数：体脂率 0 是读数，体重 0 不是', () => {
    const S = { unit: 'kg', bodyweight: [{ d: '2026-12-12', w: 0 }], measurements: [{ d: '2026-12-12', bodyFat: 0 }] }
    const out = bodySummary(S, '2026-12-13')
    expect(out[0].value).toBeNull()
    expect(out[1].value).toBe(0)
  })

  it('日期写错的未来记录不算最新', () => {
    const S = {
      unit: 'lb',
      bodyweight: [{ d: '2026-12-12', w: 166.5 }, { d: '2026-12-30', w: 170 }],
      measurements: [{ d: '2026-12-30', bodyFat: 20 }],
    }
    const out = bodySummary(S, '2026-12-13')
    expect(out[0].value).toBe(166.5)
    expect(out[0].unit).toBe('lb')
    expect(out[1].value).toBeNull()
  })
})
