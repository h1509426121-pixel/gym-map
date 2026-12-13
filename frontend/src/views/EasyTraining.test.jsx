// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, expect, it, vi } from 'vitest'
import EasyTrainingPage from './EasyTrainingPage.jsx'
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
  act(() => root.render(<MemoryRouter><EasyTrainingPage station="today" /></MemoryRouter>))
}
const click = el => act(() => el.click())
const text = () => container.textContent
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
  // 左上角日期与可识别的页面标题
  expect(container.querySelector('.sp-root-kicker').textContent).toMatch(/月.*日 · 周/)
  expect(container.querySelector('.sp-root-title').textContent).toBe('训练')
  // 右上角器械地图与设置
  expect(container.querySelector('[aria-label="器械地图"]')).toBeTruthy()
  expect(container.querySelector('[aria-label="设置"]')).toBeTruthy()
  // 今日 ↔ 周计划 切换栏
  const sw = container.querySelector('.seg')
  const tab = label => [...sw.querySelectorAll('button')].find(b => b.textContent === label)
  expect(tab('今日').getAttribute('aria-pressed')).toBe('true')
  expect(tab('周计划').getAttribute('aria-pressed')).toBe('false')
  // 动作行：名称、建议重量次数、右侧完成组数；首页不铺输入框
  const row = container.querySelector('.ep-today-row')
  expect(row.querySelector('.ep-today-name').textContent.length).toBeGreaterThan(0)
  expect(row.querySelector('.ep-today-suggest').textContent).toMatch(/^3 组 · /)
  expect(row.querySelector('.ep-today-sets').textContent).toBe('1/3')
  expect(container.querySelector('.ep-set-input')).toBeNull()
  // 今日完成组数与总组数 + 横向进度条；训练标题写在标题下面
  const progress = container.querySelector('.ep-today-progress')
  expect(progress.querySelector('.ep-today-count strong').textContent).toBe('1')
  expect(progress.querySelector('.ep-today-count').textContent).toContain('/ 3 组')
  expect(progress.querySelector('.ep-progress').getAttribute('aria-valuenow')).toBe('1')
  expect(container.querySelector('.sp-root-head .small.dim').textContent).toBe('推胸')
  // 没有「继续训练」这种入口：有没有没记完的训练，这一页都只有清单、记录和保存；热身组在记组面板里
  expect(text()).not.toContain('继续训练')
  expect(text()).not.toContain('热身建议')
  expect(text()).toContain('结束并保存')
  act(() => root.unmount())
})

it('点动作打开记组面板：勾一组、改重量都写进同一份会话，首页的组数跟着变', () => {
  render()
  click(container.querySelector('.ep-today-main'))
  const panel = openPanel()
  const checks = panel.host.querySelectorAll('.chk')
  expect(checks).toHaveLength(3)
  expect(checks[0].getAttribute('aria-checked')).toBe('true')
  click(checks[1])
  expect(useStore.getState().S.active.entries[0].sets[1].done).toBe(true)
  expect(container.querySelector('.ep-today-sets').textContent).toBe('2/3')
  // 改重量：写进同一份会话
  const inputs = panel.host.querySelectorAll('.ep-set-input')
  act(() => {
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    setter.call(inputs[2], '65')
    inputs[2].dispatchEvent(new Event('input', { bubbles: true }))
  })
  expect(useStore.getState().S.active.entries[0].sets[1].w).toBe(65)
  // 面板里有加组、加热身组与动作指导；不再从这里跳进完整训练页（那不再是另一种记录模式）
  expect(panel.host.textContent).toContain('加一组')
  expect(panel.host.textContent).toContain('加热身组')
  expect(panel.host.textContent).toContain('动作指导')
  expect(panel.host.textContent).not.toContain('完整训练页')
  act(() => panel.root.unmount())
  act(() => root.unmount())
})

it('全部完成：动作下沉变淡并出现绿色完成标记', () => {
  useStore.setState({ S: state({ active: { ...live(), entries: [{ ...live().entries[0], sets: live().entries[0].sets.map(s => ({ ...s, done: true })) }] } }) })
  render()
  expect(container.querySelector('.ep-today-list > [data-complete]')).toBeTruthy()
  expect(container.querySelector('.ep-today-done')).toBeTruthy()
  act(() => root.unmount())
})

it('没有今日训练：只显示「今日休息」和一个「添加动作」入口', () => {
  useStore.setState({ S: state({ routines: [], active: null }) })
  render()
  expect(text()).toContain('今日休息')
  expect(text()).toContain('添加动作')
  expect(container.querySelector('.ep-today-list')).toBeNull()
  expect(text()).not.toContain('继续训练')
  act(() => root.unmount())
})

it('还没有会话时点动作：直接开始今天这堂并留在本页，再打开记组面板', () => {
  const weekday = new Date(iso + 'T12:00:00').getDay()
  useStore.setState({ S: state({ active: null, week: { [weekday]: ['r1'] } }) })
  render()
  expect(useStore.getState().S.active).toBeNull()
  click(container.querySelector('.ep-today-main'))
  expect(useStore.getState().S.active).toBeTruthy()
  const panel = openPanel()
  expect(panel.host.querySelectorAll('.chk').length).toBeGreaterThan(0)
  act(() => panel.root.unmount())
  act(() => root.unmount())
})
