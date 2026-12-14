// @vitest-environment happy-dom
// 身体数据详情：体重、体脂率、骨骼肌量三条趋势只在这里画；睡眠与心率、设备记录入口也在这里。
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import EasyDataBody from './EasyDataBody.jsx'
import { DEF, useStore } from '../store/useStore.js'
import { todayISO } from '../lib/format.js'

vi.mock('./Measurements.jsx', () => ({ measurementLogSheet: vi.fn() }))

globalThis.IS_REACT_ACT_ENVIRONMENT = true
const today = todayISO()
const dayAgo = n => { const d = new Date(); d.setDate(d.getDate() - n); return d.toISOString().slice(0, 10) }
const measure = (d, bodyFat, muscle) => ({
  d, t: Date.parse(d + 'T12:00:00'), bodyFat,
  other: [{ id: 'xm-skeletal-muscle', name: '骨骼肌量', value: muscle, unit: 'kg' }],
})
const state = over => useStore.setState(s => ({
  S: {
    ...s.S, unit: 'kg', workouts: [], bodyweight: [], measurements: [],
    customMeasurements: [{ id: 'xm-skeletal-muscle', name: '骨骼肌量', unit: 'kg', enabled: true }],
    ...over,
  },
}))

let root, host
const render = () => {
  host = document.createElement('div'); document.body.appendChild(host)
  root = createRoot(host)
  act(() => root.render(<MemoryRouter><EasyDataBody /></MemoryRouter>))
}
const card = label => host.querySelector(`[aria-label="${label}"]`)

beforeEach(() => { useStore.setState({ S: structuredClone(DEF), user: null }) })
afterEach(() => { act(() => root.unmount()); host.remove() })

describe('身体数据详情', () => {
  it('体重、体脂率、骨骼肌量各有一条趋势', () => {
    state({
      bodyweight: [{ d: dayAgo(6), w: 70.6 }, { d: dayAgo(1), w: 70.2 }],
      measurements: [measure(dayAgo(6), 18.9, 32), measure(dayAgo(1), 18.5, 32.4)],
    })
    render()
    expect(card('体重趋势').querySelector('svg').getAttribute('aria-label')).toContain('近 30 天体重趋势，最新 70.2 kg')
    expect(card('体脂率趋势').querySelector('svg').getAttribute('aria-label')).toContain('近 30 天体脂率趋势，最新 18.5 %')
    expect(card('骨骼肌量趋势').querySelector('svg').getAttribute('aria-label')).toContain('近 30 天骨骼肌量趋势，最新 32.4 kg')
  })

  it('只有一条读数的指标只写一句话，没有读数的不摆卡片', () => {
    state({ bodyweight: [{ d: dayAgo(1), w: 70 }], measurements: [measure(dayAgo(1), null, 32.4)] })
    render()
    expect(card('体重趋势').querySelector('svg')).toBeNull()
    expect(card('体重趋势').textContent).toContain('最近一次')
    expect(card('体重趋势').textContent).toContain('70 kg')
    expect(card('骨骼肌量趋势').textContent).toContain('32.4 kg')
    expect(card('体脂率趋势')).toBeNull()
  })

  it('三项都没有时只有一张空状态', () => {
    render()
    expect(card('还没有身体数据')).toBeTruthy()
    expect(host.querySelectorAll('svg.ep-weight-chart')).toHaveLength(0)
  })

  it('睡眠与心率、设备记录留在这一侧', () => {
    state({ healthDays: { [today]: { sleep: 7.5 } } })
    render()
    const sleep = card('最近睡眠与恢复')
    expect(sleep.textContent).toContain('睡眠时长')
    expect(sleep.textContent).toContain('7 小时 30 分')
    expect(sleep.textContent).toContain('手动记录')
    expect(host.textContent).toContain('查看近期设备记录')
  })
})
