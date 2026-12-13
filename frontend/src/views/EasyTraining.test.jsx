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
// The sheet the page opened, drawn the way components/Modals.jsx draws it.
const sheets = () => useUI.getState().sheets.map(s => s.render(() => useUI.getState().closeSheet(s.id)))

beforeEach(() => {
  useUI.setState({ startRest: vi.fn(), openSheet: vi.fn(), sheets: [] })
  useStore.setState({ S: state({ active: live() }) })
})

it('训练首页：页面标题是「训练」，日期与训练名称在标题下面；右上角是器械地图与设置', () => {
  render()
  // 页面标题保持「训练」（现网真实浏览器验收按这个名字找标题）。
  expect(container.querySelector('.ep-page-title').textContent).toBe('训练')
  expect(container.querySelector('.ep-page-summary').textContent).toContain('推胸')
  expect(container.querySelector('[aria-label="器械地图"]')).toBeTruthy()
  expect(container.querySelector('[aria-label="设置"]')).toBeTruthy()
  // 今日训练 ↔ 每周计划
  const sw = container.querySelector('.ep-switch')
  expect(sw.querySelector('[data-switch="today"]').getAttribute('aria-pressed')).toBe('true')
  expect(sw.querySelector('[data-switch="week"]').textContent).toBe('每周计划')
  // 今日状态：一行字 + 进度条
  expect(container.querySelector('.ep-today-count').textContent).toContain('1')
  expect(container.querySelector('.ep-progress').getAttribute('aria-valuenow')).toBe('1')
  expect(container.querySelector('.ep-progress').getAttribute('aria-valuemax')).toBe('3')
  // 动作清单：平铺的一行，名称、建议、右侧完成组数
  const row = container.querySelector('.ep-today-row')
  expect(row.querySelector('.ep-today-name').textContent.length).toBeGreaterThan(0)
  expect(row.querySelector('.ep-today-suggest').textContent).toMatch(/^3 组 · /)
  expect(row.querySelector('.ep-today-sets').textContent).toBe('1/3')
  act(() => root.unmount())
})

it('列表里不展开任何输入框：重量、次数与组的编辑只在点开动作之后出现', () => {
  render()
  expect(container.querySelectorAll('.ep-set-input')).toHaveLength(0)
  expect(container.querySelectorAll('.ep-set-check')).toHaveLength(0)
  // 点开动作：打开底部操作面板
  click(container.querySelector('.ep-today-main'))
  expect(useUI.getState().openSheet).toHaveBeenCalled()
  const opened = useUI.getState().openSheet.mock.calls.at(-1)[0]
  const sheetHost = document.createElement('div')
  document.body.appendChild(sheetHost)
  const sheetRoot = createRoot(sheetHost)
  act(() => sheetRoot.render(<MemoryRouter>{opened(() => {})}</MemoryRouter>))
  expect(sheetHost.querySelectorAll('.ep-set-check')).toHaveLength(3)
  expect(sheetHost.querySelector('.ep-set-check').getAttribute('aria-pressed')).toBe('true')
  // 勾一组：写进底座唯一的那份会话
  click(sheetHost.querySelectorAll('.ep-set-check')[1])
  expect(useStore.getState().S.active.entries[0].sets[1].done).toBe(true)
  // 改重量：同样写进这份会话
  const inputs = sheetHost.querySelectorAll('.ep-set-input')
  act(() => {
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    setter.call(inputs[2], '65')
    inputs[2].dispatchEvent(new Event('input', { bubbles: true }))
  })
  expect(useStore.getState().S.active.entries[0].sets[1].w).toBe(65)
  act(() => { sheetRoot.unmount(); sheetHost.remove() })
  act(() => root.unmount())
})

it('全部完成：动作下沉变淡并出现完成标记，状态说今天的训练完成啦', () => {
  useStore.setState({ S: state({ active: { ...live(), entries: [{ ...live().entries[0], sets: live().entries[0].sets.map(s => ({ ...s, done: true })) }] } }) })
  render()
  expect(container.querySelector('.ep-today-list > li').hasAttribute('data-complete')).toBe(true)
  expect(container.querySelector('.ep-today-done')).toBeTruthy()
  expect(text()).toContain('今天的训练完成啦')
  act(() => root.unmount())
})

it('没有计划：说还没有训练计划，不编造训练，这一页只留一个主动作', () => {
  useStore.setState({ S: state({ routines: [], active: null }) })
  render()
  expect(text()).toContain('还没有训练计划')
  expect(container.querySelector('.ep-today-list')).toBeNull()
  expect(container.querySelectorAll('.ep-today-actions .ep-btn-primary')).toHaveLength(1)
  act(() => root.unmount())
})

it('休息日（有计划但今天没排）：只说今天好好休息，不编造训练', () => {
  useStore.setState({ S: state({ active: null, week: {} }) })
  render()
  expect(text()).toContain('今天好好休息')
  expect(container.querySelector('.ep-today-list')).toBeNull()
  act(() => root.unmount())
})

it('还没有会话时点动作：直接开始今天这堂并留在本页', () => {
  const weekday = new Date(iso + 'T12:00:00').getDay()
  useStore.setState({ S: state({ active: null, week: { [weekday]: ['r1'] } }) })
  render()
  expect(useStore.getState().S.active).toBeNull()
  click(container.querySelector('.ep-today-main'))
  expect(useStore.getState().S.active).toBeTruthy()
  expect(useUI.getState().openSheet).toHaveBeenCalled()
  act(() => root.unmount())
})
