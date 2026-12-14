// @vitest-environment happy-dom
// 数据首页：训练概览 → 近期进步 → 身体数据（一行摘要）→ 训练历史 / 训练统计 / 健康与营养。
// 什么都没有时只有一张空状态和一个入口；旧记录提示只在需要处理时出现。
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import EasyData from './EasyData.jsx'
import { DEF, useStore } from '../store/useStore.js'
import { todayISO } from '../lib/format.js'

const mocks = vi.hoisted(() => ({ legacy: null }))
vi.mock('../lib/use-easy-legacy-sets.js', () => ({ useEasyLegacySets: () => mocks.legacy }))
vi.mock('../lib/easy-account-status.js', () => ({ useEasyAccountStatus: () => ({ account: null, owner: null }) }))

globalThis.IS_REACT_ACT_ENVIRONMENT = true
const today = todayISO()
const dayAgo = n => { const d = new Date(); d.setDate(d.getDate() - n); return d.toISOString().slice(0, 10) }
const workout = (d, w) => ({
  id: 'w-' + d, d, start: Date.parse(d + 'T12:00:00'), end: Date.parse(d + 'T13:00:00'), name: '推',
  entries: [{ id: '0025', target: { mode: 'reps' }, sets: [{ w, r: 5, done: true }] }],
})
const Where = () => <span data-where>{useLocation().pathname}</span>

let root, host
const render = () => {
  host = document.createElement('div'); document.body.appendChild(host)
  root = createRoot(host)
  act(() => root.render(<MemoryRouter initialEntries={['/data']}><EasyData /><Where /></MemoryRouter>))
}
const text = () => host.textContent
const order = (...parts) => {
  const at = parts.map(p => text().indexOf(p))
  expect(at.every(i => i >= 0), `missing: ${parts.filter((_, i) => at[i] < 0).join('、')}`).toBe(true)
  expect([...at].sort((a, b) => a - b)).toEqual(at)
}
const button = label => [...host.querySelectorAll('button')].find(b => b.textContent.trim() === label)

beforeEach(() => {
  localStorage.clear()
  mocks.legacy = { rows: null, sportDays: [], loading: false, error: false, retry: () => {} }
  useStore.setState({ S: structuredClone(DEF), user: null })
})
afterEach(() => { act(() => root.unmount()); host.remove() })

describe('数据首页', () => {
  it('按 训练概览 → 近期进步 → 身体数据 → 三个入口 排列，身体数据只有一行摘要', () => {
    useStore.setState(s => ({ S: { ...s.S, unit: 'kg', workouts: [workout(dayAgo(1), 50), workout(dayAgo(8), 60)], bodyweight: [{ d: dayAgo(1), w: 70.4 }] } }))
    render()
    order('本周训练', '累计训练', '近期进步 · 近 30 天', '身体数据', '体重 70.4 kg', '训练历史', '训练统计', '健康与营养')
    const overview = host.querySelector('[aria-label="训练概览"]')
    expect(overview).toBeTruthy()
    expect(overview.textContent).toContain('2 天')
    expect(overview.textContent).toContain('2 组')
    // 首页不再画图，也没有第二个记录入口。
    expect(host.querySelectorAll('.ep-weight-chart')).toHaveLength(0)
    expect(button('记录')).toBeUndefined()
    // 没有读数的项目不写进摘要。
    expect(text()).not.toContain('体脂率')
    expect(text()).not.toContain('未记录')
  })

  it('没有任何数据时只有一张空状态和四个入口，不摆 0 天 / 0 组与空白卡片', () => {
    render()
    const empty = host.querySelector('[aria-label="还没有数据"]')
    expect(empty).toBeTruthy()
    expect(host.querySelector('[aria-label="训练概览"]')).toBeNull()
    expect(host.querySelectorAll('.sect-t')).toHaveLength(0)
    // 身体数据也是入口：还没有任何记录时也要能从这里去记。
    expect([...host.querySelectorAll('.lrow-t')].map(t => t.textContent)).toEqual(['身体数据', '训练历史', '训练统计', '健康与营养'])
    expect(text()).not.toContain('0 天')
    // 空状态里的入口只有「去训练」，按下回到训练。
    expect([...empty.querySelectorAll('button')].map(b => b.textContent.trim())).toEqual(['去训练'])
    act(() => button('去训练').click())
    expect(host.querySelector('[data-where]').textContent).toBe('/training')
  })

  it('账户历史还在读时不算「没有数据」', () => {
    mocks.legacy.loading = true
    render()
    expect(host.querySelector('[aria-label="还没有数据"]')).toBeNull()
    expect(host.querySelector('[aria-label="训练概览"]').textContent).toContain('正在读取账户历史…')
  })

  it('旧记录提示只在需要处理时出现', () => {
    render()
    expect(text()).not.toContain('旧版留下的记录')
    localStorage.setItem('gym-map-training-v1', JSON.stringify({
      _schemaVersion: 1, profiles: [{ id: 'p1' }], movements: [], activities: [], sports: [], bodyStats: [], plans: [],
      sets: [{ id: 's1', profileId: 'p1', day: dayAgo(3), movementId: 'm1', weight: 40, reps: 10 }],
    }))
    act(() => root.unmount()); host.remove()
    render()
    expect(text()).toContain('这台设备上有旧版留下的记录（1 组训练）还没并进来')
    expect(button('导入旧版数据')).toBeTruthy()
  })
})
