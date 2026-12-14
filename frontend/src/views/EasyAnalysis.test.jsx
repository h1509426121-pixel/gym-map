// @vitest-environment happy-dom
// 训练统计：训练周报、单动作重量趋势、个人最佳、每周肌群训练量与其它运动；训练概览与近期进步只在
// 数据首页，本周计划在周计划页，这一页不重复；底座详细统计（/stats）没有入口。
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import EasyAnalysis from './EasyAnalysis.jsx'
import { DEF, useStore } from '../store/useStore.js'

vi.mock('../sheets.jsx', () => ({ exerciseHistorySheet: vi.fn() }))
vi.mock('../components/ActivitySheet.jsx', () => ({ distText: () => '', activitySheet: vi.fn() }))

globalThis.IS_REACT_ACT_ENVIRONMENT = true
const dayAgo = n => { const d = new Date(); d.setDate(d.getDate() - n); return d.toISOString().slice(0, 10) }
const workout = (n, w) => ({
  id: 'w' + n, d: dayAgo(n), start: Date.now() - n * 86400000, end: Date.now() - n * 86400000 + 3600000, name: '推',
  entries: [{ id: '0025', target: { mode: 'reps' }, sets: [{ w, r: 5, done: true }] }],
})

let root, host
const render = () => {
  host = document.createElement('div'); document.body.appendChild(host)
  root = createRoot(host)
  act(() => root.render(<MemoryRouter><EasyAnalysis /></MemoryRouter>))
}

beforeEach(() => { useStore.setState({ S: { ...structuredClone(DEF), unit: 'kg', workouts: [] }, user: null }) })
afterEach(() => { act(() => root.unmount()); host.remove() })

describe('训练统计', () => {
  it('有记录时：周报、力量趋势、个人最佳、肌群训练量与其它运动；没有重复的概览、近期进步、年度活动与本周计划', () => {
    useStore.setState(s => ({ S: { ...s.S, workouts: [workout(9, 50), workout(2, 60)] } }))
    render()
    const text = host.textContent
    expect(host.querySelector('.sp-title').textContent).toBe('训练统计')
    expect(host.querySelector('[aria-label="训练周报"]')).toBeTruthy()
    expect(text).toContain('力量趋势')
    expect(text).toContain('个人最佳')
    expect(host.querySelector('[aria-label="肌群训练量"]')).toBeTruthy()
    expect(host.querySelector('[aria-label="其它运动"]')).toBeTruthy()
    expect(host.querySelectorAll('.lrow').length).toBeGreaterThan(0)
    const headings = [...host.querySelectorAll('.card h2, .sect-t')].map(h => h.textContent)
    for (const gone of ['训练概览', '最近进步', '年度活动', '结构平衡', '本周计划']) expect(headings.some(h => h.includes(gone))).toBe(false)
  })

  it('没有记录时每个卡片只留一句话', () => {
    render()
    expect(host.querySelector('[aria-label="训练周报"]').textContent).toContain('暂无完成组记录')
    expect(host.textContent).toContain('同一动作练过两次以上，这里会画出估算最大重量的走势。')
    expect(host.textContent).toContain('完成训练后，这里会列出每个动作的历史最佳。')
    expect(host.textContent).toContain('近 30 天还没有已完成的正式组。')
    expect(host.textContent).toContain('还没有登记其它运动')
  })

  it('底座详细统计没有入口：不去力量等级、耗时排行、布局自定义与计算器', () => {
    render()
    const buttons = [...host.querySelectorAll('button')].map(b => b.textContent.trim())
    for (const gone of ['详细图表与趋势', '力量等级', '耗时排行', '自定义', '计算器']) expect(buttons.some(b => b.includes(gone))).toBe(false)
  })
})
