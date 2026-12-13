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

beforeEach(() => {
  useUI.setState({ startRest: vi.fn(), openSheet: vi.fn() })
  useStore.setState({ S: state({ active: live() }) })
})

it('训练首页：日期与标题、肌群、完成组数与进度条、平铺动作列表、地图与设置入口', () => {
  render()
  // 左上角日期与训练标题
  expect(container.querySelector('.ep-page-title').textContent).toContain('推胸')
  // 右上角器械地图与设置
  expect(container.querySelector('[aria-label="器械地图"]')).toBeTruthy()
  expect(container.querySelector('[aria-label="设置"]')).toBeTruthy()
  // 今日训练 ↔ 每周计划 切换栏
  const sw = container.querySelector('.ep-switch')
  expect(sw.querySelector('[data-switch="today"]').getAttribute('aria-pressed')).toBe('true')
  expect(sw.querySelector('[data-switch="week"]').textContent).toBe('每周计划')
  // 完成组数 / 总组数 与进度条
  expect(container.querySelector('.ep-today-count').textContent).toContain('1')
  expect(container.querySelector('.ep-progress').getAttribute('aria-valuenow')).toBe('1')
  expect(container.querySelector('.ep-progress').getAttribute('aria-valuemax')).toBe('3')
  // 平铺动作行：名称、建议次数、右侧完成组数
  const row = container.querySelector('.ep-today-row')
  expect(row.querySelector('.ep-today-name').textContent.length).toBeGreaterThan(0)
  expect(row.querySelector('.ep-today-suggest').textContent).toMatch(/^3 组 · /)
  expect(row.querySelector('.ep-today-sets').textContent).toBe('1/3')
  act(() => root.unmount())
})

it('点开动作就能记组：勾一组后进度实时更新，不需要进入训练会话页', () => {
  render()
  click(container.querySelector('.ep-today-main'))
  const checks = container.querySelectorAll('.ep-set-check')
  expect(checks).toHaveLength(3)
  expect(checks[0].getAttribute('aria-pressed')).toBe('true')
  click(checks[1])
  expect(useStore.getState().S.active.entries[0].sets[1].done).toBe(true)
  expect(container.querySelector('.ep-progress').getAttribute('aria-valuenow')).toBe('2')
  expect(container.querySelector('.ep-today-sets').textContent).toBe('2/3')
  // 改重量：写进同一份会话
  const inputs = container.querySelectorAll('.ep-set-input')
  act(() => {
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    setter.call(inputs[2], '65')
    inputs[2].dispatchEvent(new Event('input', { bubbles: true }))
  })
  expect(useStore.getState().S.active.entries[0].sets[1].w).toBe(65)
  act(() => root.unmount())
})

it('全部完成：动作下沉变淡并出现绿色完成标记，文案说今天的训练完成啦', () => {
  useStore.setState({ S: state({ active: { ...live(), entries: [{ ...live().entries[0], sets: live().entries[0].sets.map(s => ({ ...s, done: true })) }] } }) })
  render()
  expect(container.querySelector('.ep-today-list > li').hasAttribute('data-complete')).toBe(true)
  expect(container.querySelector('.ep-today-done')).toBeTruthy()
  expect(text()).toContain('今天的训练完成啦')
  act(() => root.unmount())
})

it('休息日：说今天好好休息，不编造训练', () => {
  useStore.setState({ S: state({ routines: [], active: null }) })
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
  expect(container.querySelectorAll('.ep-set-check').length).toBeGreaterThan(0)
  act(() => root.unmount())
})
