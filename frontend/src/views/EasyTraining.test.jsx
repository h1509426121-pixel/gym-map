// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, expect, it, vi } from 'vitest'
import EasyTraining from './EasyTraining.jsx'
import { DEF, useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { todayISO } from '../lib/format.js'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const iso = todayISO()
const BENCH = '0027' // 杠铃卧推
const routine = { id: 'r1', name: '推胸', emoji: 'arm', ex: [{ id: BENCH, sets: 3, reps: 8, weight: 60 }] }
const live = () => ({
  id: 'a1', d: iso, start: Date.now(), routineIds: ['r1'], name: '推胸', cur: 0,
  entries: [{
    id: BENCH,
    target: { id: BENCH, sets: 3, reps: 8, weight: 60 },
    sets: [{ w: 60, r: 8, done: true, at: 1 }, { w: 60, r: 8, done: false }, { w: 60, r: 8, done: false }],
  }],
})
const state = over => ({
  ...DEF, sound: false, routines: [routine], week: {}, dayPlan: {}, queue: null,
  workouts: [], active: null, gymMaps: {}, ...over,
})

let container, root
const render = () => {
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  act(() => root.render(<MemoryRouter><EasyTraining /></MemoryRouter>))
}
const click = el => act(() => el.click())
const text = () => container.textContent
const rows = () => container.querySelectorAll('.sect-b > .lrow')
/** 记组面板是底部操作面板：把首页打开的那一层渲染出来，才好点里面的控件。 */
const openPanel = () => {
  const make = useUI.getState().openSheet.mock.calls.at(-1)[0]
  const host = document.createElement('div')
  document.body.appendChild(host)
  const r = createRoot(host)
  act(() => r.render(<MemoryRouter>{make(vi.fn())}</MemoryRouter>))
  return { host, root: r }
}

beforeEach(() => {
  useUI.setState({ startRest: vi.fn(), openSheet: vi.fn() })
  useStore.setState({ S: state({ active: live() }) })
})

it('训练首页：日期、标题、地图与设置入口、今日/周计划切换、简洁的动作清单', () => {
  render()
  // 左上角日期与可识别的页面标题（底座页头）
  expect(container.querySelector('.hdr h1').textContent).toBe('训练')
  expect(container.querySelector('.hdr .sub').textContent).toMatch(/月.*日 · 周.*推胸/)
  // 右上角器械地图与设置
  expect(container.querySelector('[aria-label="器械地图"]')).toBeTruthy()
  expect(container.querySelector('[aria-label="设置"]')).toBeTruthy()
  // 今日 ↔ 周计划：底座的分段控件
  const seg = [...container.querySelectorAll('.seg button')]
  expect(seg.map(b => b.textContent)).toEqual(['今日', '周计划'])
  expect(seg[0].getAttribute('aria-pressed')).toBe('true')
  // 动作行：底座的列表行，名称、建议重量次数、右侧完成组数；首页不铺输入框
  const row = rows()[0]
  expect(row.querySelector('.lrow-t').textContent.length).toBeGreaterThan(0)
  expect(row.querySelector('.lrow-s').textContent).toMatch(/^3 组 · /)
  expect(row.querySelector('.lrow-v').textContent).toBe('1/3')
  expect(container.querySelector('.sect-b input')).toBeNull()
  // 今日完成组数与总组数 + 横向进度条
  expect(container.querySelector('.ep-today-count strong').textContent).toBe('1')
  expect(container.querySelector('.ep-today-count').textContent).toContain('/ 3 组')
  expect(container.querySelector('.ep-progress').getAttribute('aria-valuenow')).toBe('1')
  // 有进行中的训练才出现「继续训练」；保存也在这一页，不用先跳进完整训练页
  expect(text()).toContain('继续训练')
  expect(text()).toContain('结束并保存')
  expect(text()).toContain('热身建议')
  act(() => root.unmount())
})

it('点动作打开的是底座的训练组组件：勾一组写进同一份会话，首页的组数跟着变', () => {
  render()
  click(rows()[0].querySelector('.ep-row-main'))
  const panel = openPanel()
  // 底座的组行：每一组一个勾选框
  expect(panel.host.querySelectorAll('.setrow').length).toBe(3)
  const checks = panel.host.querySelectorAll('[role="checkbox"]')
  expect(checks).toHaveLength(3)
  expect(checks[0].getAttribute('aria-checked')).toBe('true')
  click(checks[1])
  expect(useStore.getState().S.active.entries[0].sets[1].done).toBe(true)
  expect(rows()[0].querySelector('.lrow-v').textContent).toBe('2/3')
  // 加组在这里（底座组件自己的按钮；删组与加热身组随训练页的「组快捷按钮」设置出现）
  expect(panel.host.querySelectorAll('.wk-add').length).toBeGreaterThanOrEqual(1)
  // 面板里不再有第二套记组输入框
  expect(panel.host.querySelector('.ep-set-input')).toBeNull()
  act(() => panel.root.unmount())
  act(() => root.unmount())
})

it('全部完成：动作行带上完成标记', () => {
  useStore.setState({ S: state({ active: { ...live(), entries: [{ ...live().entries[0], sets: live().entries[0].sets.map(s => ({ ...s, done: true })) }] } }) })
  render()
  expect(rows()[0].hasAttribute('data-complete')).toBe(true)
  expect(rows()[0].querySelector('.lrow-k')).toBeTruthy()
  act(() => root.unmount())
})

it('没有今日训练：只显示「今日休息」和一个「添加动作」入口', () => {
  useStore.setState({ S: state({ routines: [], active: null }) })
  render()
  expect(text()).toContain('今日休息')
  expect(text()).toContain('添加动作')
  expect(rows()).toHaveLength(0)
  expect(text()).not.toContain('继续训练')
  act(() => root.unmount())
})

it('还没有会话时点动作：直接开始今天这堂并留在本页，再打开记组面板', () => {
  const weekday = new Date(iso + 'T12:00:00').getDay()
  useStore.setState({ S: state({ active: null, week: { [weekday]: ['r1'] } }) })
  render()
  expect(useStore.getState().S.active).toBeNull()
  click(rows()[0].querySelector('.ep-row-main'))
  expect(useStore.getState().S.active).toBeTruthy()
  const panel = openPanel()
  expect(panel.host.querySelectorAll('[role="checkbox"]').length).toBeGreaterThan(0)
  act(() => panel.root.unmount())
  act(() => root.unmount())
})
