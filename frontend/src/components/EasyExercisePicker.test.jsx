// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, expect, it, vi } from 'vitest'
import EasyExercisePicker from './EasyExercisePicker.jsx'
import { DEF, useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { todayISO } from '../lib/format.js'

// 添加动作的选择器：一个搜索框、一个器械地图入口、按用途分段的清单。
// 没有占位图片、筛选面板、分类标签与视图切换；清单只含用得上的动作。

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const BENCH = '0027'
const ROW = '0293'
const iso = todayISO()
const state = over => ({
  ...DEF, sound: false, week: {}, dayPlan: {}, queue: null, active: null, gymMaps: {},
  routines: [{ id: 'r1', name: '推', ex: [{ id: ROW }] }],
  workouts: [{ id: 'w1', d: iso, entries: [{ id: BENCH, sets: [{ w: 60, r: 8, done: true }] }] }],
  ...over,
})

let container, root, onPick, onMap, close
const render = (props = {}) => {
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  act(() => root.render(<MemoryRouter><EasyExercisePicker onPick={onPick} onMap={onMap} close={close} {...props} /></MemoryRouter>))
}
const click = el => act(() => el.click())
const type = (input, value) => act(() => {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  setter.call(input, value)
  input.dispatchEvent(new Event('input', { bubbles: true }))
})

beforeEach(() => {
  onPick = vi.fn()
  onMap = vi.fn()
  close = vi.fn()
  useUI.setState({ openSheet: vi.fn(), toast: vi.fn() })
  useStore.setState({ ready: true, S: state({}) })
})

it('首屏：搜索框、器械地图入口、按用途分段；新建动作在标题右侧', () => {
  render({ planIds: [ROW] })
  expect(container.querySelector('input[type="search"]')).toBeTruthy()
  expect(container.querySelector('.ep-picker-search button').textContent).toBe('器械地图')
  expect(container.querySelector('.ep-picker-links').textContent).toContain('新建动作')
  const sections = [...container.querySelectorAll('.ep-picker-sec')].map(s => s.getAttribute('aria-label'))
  expect(sections).toContain('最近使用')
  expect(sections).toContain('计划里的动作')
  // 没有占位图、筛选面板、分类标签与视图切换按钮
  expect(container.querySelector('.ep-ex-fig')).toBeNull()
  expect(container.querySelector('.ep-chip')).toBeNull()
  expect(container.querySelector('.ep-picker-entries')).toBeNull()
  expect(container.querySelector('.ep-picker-bar')).toBeNull()
  expect(container.textContent).not.toContain('筛选')
  expect(container.textContent).not.toContain('查看全部动作')
  act(() => root.unmount())
})

it('点「器械地图」：先关掉弹窗，再交给发起方', () => {
  render()
  click(container.querySelector('.ep-picker-search button'))
  expect(close).toHaveBeenCalled()
  expect(onMap).toHaveBeenCalled()
  act(() => root.unmount())
})

it('没有地图入口时只有搜索框', () => {
  render({ onMap: null })
  expect(container.querySelector('.ep-picker-search button')).toBeNull()
  act(() => root.unmount())
})

it('搜索：输入后列出搜索结果，搜不到时说明', () => {
  render()
  const shown = container.querySelector('.ep-ex-row .ep-ex-name').textContent
  const input = container.querySelector('input[type="search"]')
  type(input, shown)
  expect(container.querySelectorAll('.ep-ex-row').length).toBeGreaterThan(0)
  click(container.querySelector('.ep-ex-row .ep-icon-btn'))
  expect(onPick).toHaveBeenCalled()
  type(input, '不存在的动作xyz')
  expect(container.querySelectorAll('.ep-ex-row')).toHaveLength(0)
  expect(container.textContent).toContain('没有匹配的动作')
  act(() => root.unmount())
})

it('器械地图上的动作按器械分段', () => {
  useStore.setState({ S: state({ gymMaps: { venue: { v: 1, name: '二楼', basemap: { kind: 'none', w: 100, h: 100 }, items: [{ id: 'eq-1', code: 'A3', label: '坐姿划船', exIds: ['0047'] }] } } }) })
  render()
  const sections = [...container.querySelectorAll('.ep-picker-sec')].map(s => s.getAttribute('aria-label'))
  expect(sections).toContain('A3 坐姿划船')
  act(() => root.unmount())
})

it('动作行：中文名、第二行（肌群 · 器械 · 地图位置）、右侧一个添加按钮', () => {
  useStore.setState({ S: state({ gymMaps: { venue: { v: 1, name: '二楼', basemap: { kind: 'none', w: 100, h: 100 }, items: [{ id: 'eq-1', code: 'A3', label: '坐姿划船', exIds: [BENCH] }] } } }) })
  render()
  const row = container.querySelector('.ep-ex-row')
  expect(row.querySelector('.ep-ex-name').textContent.length).toBeGreaterThan(0)
  expect(row.querySelector('.ep-ex-sub').textContent).toContain('A3 坐姿划船')
  expect(row.querySelectorAll('.ep-icon-btn')).toHaveLength(1)
  click(row.querySelector('.ep-icon-btn'))
  expect(onPick).toHaveBeenCalled()
  act(() => root.unmount())
})

it('没有历史、计划、地图与自建动作时只有一句说明，不铺开那五千多个动作', () => {
  useStore.setState({ S: state({ workouts: [], routines: [] }) })
  render()
  expect(container.querySelectorAll('.ep-ex-row')).toHaveLength(0)
  expect(container.textContent).toContain('还没有可添加的动作')
  act(() => root.unmount())
})
