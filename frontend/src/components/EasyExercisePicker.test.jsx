// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, expect, it, vi } from 'vitest'
import EasyExercisePicker from './EasyExercisePicker.jsx'
import { DEF, useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { todayISO } from '../lib/format.js'
import { exerciseList } from '../lib/easy-exercise-list.js'

// 完整清单（整库排序）只在真正要显示它的视图里才算：首屏只有几小段，算它是把约 5600 个动作排一遍，
// 实测 4× CPU 降速下打开弹窗要卡 1.5 s。这里包一层计数，别的用例照常走真实实现。
vi.mock('../lib/easy-exercise-list.js', async importOriginal => {
  const actual = await importOriginal()
  return { ...actual, exerciseList: vi.fn(actual.exerciseList) }
})

// 添加动作的统一选择器：首屏只有三个入口和几小段，不一打开就铺开几百个动作；
// 搜索与新建动作在标题右侧；完整动作库通过搜索、分类与「查看全部动作」进入。

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const BENCH = '0027' // 杠铃卧推
const ROW = '0293'   // 哑铃俯身划船
const iso = todayISO()
const state = over => ({
  ...DEF, sound: false, routines: [], week: {}, dayPlan: {}, queue: null, active: null, gymMaps: {},
  workouts: [{ id: 'w1', d: iso, entries: [{ id: BENCH, sets: [{ w: 60, r: 8, done: true }] }] }],
  ...over,
})

let container, root, onPick, onMap, close
const render = async (props = {}) => {
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  await act(async () => {
    root.render(<MemoryRouter><EasyExercisePicker onPick={onPick} onMap={onMap} close={close} {...props} /></MemoryRouter>)
  })
  // 人体轮廓的几何是按需加载的：等它落地，避免用例结束后还有一次渲染。
  for (let i = 0; i < 3; i++) await act(async () => { await new Promise(r => setTimeout(r, 0)) })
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

it('首屏：三个入口 + 几小段，搜索与新建动作不占首屏', async () => {
  await render({ planIds: [ROW] })
  const entries = [...container.querySelectorAll('.ep-picker-entry')].map(b => b.textContent)
  expect(entries).toEqual(['常用动作', '按肌群', '器械地图'])
  const sections = [...container.querySelectorAll('.ep-picker-sec')].map(s => s.getAttribute('aria-label'))
  expect(sections).toContain('最近使用')
  expect(sections).toContain('计划里的动作')
  // 每一段最多五条，不会把整个动作库铺开。
  for (const sec of container.querySelectorAll('.ep-picker-sec')) {
    expect(sec.querySelectorAll('.ep-ex-row').length).toBeLessThanOrEqual(5)
  }
  // 首屏没有搜索框，搜索与新建动作在标题右侧。
  expect(container.querySelector('input[type="search"]')).toBeNull()
  expect(container.querySelector('.ep-picker-links').textContent).toContain('搜索')
  expect(container.querySelector('.ep-picker-links').textContent).toContain('新建动作')
  expect(container.textContent).toContain('查看全部动作')
  act(() => root.unmount())
})

it('点「器械地图」：先关掉弹窗，再交给发起方', async () => {
  await render()
  click([...container.querySelectorAll('.ep-picker-entry')].find(b => b.textContent === '器械地图'))
  expect(close).toHaveBeenCalled()
  expect(onMap).toHaveBeenCalled()
  act(() => root.unmount())
})

it('没有地图入口时只给两个入口', async () => {
  await render({ onMap: null })
  expect([...container.querySelectorAll('.ep-picker-entry')].map(b => b.textContent)).toEqual(['常用动作', '按肌群'])
  act(() => root.unmount())
})

it('搜索：点开才出现输入框，输入后列出搜索结果', async () => {
  await render()
  // 用首屏上显示的那个名字来搜，不依赖测试环境的语言。
  const shown = container.querySelector('.ep-ex-row .ep-ex-name').textContent
  click([...container.querySelectorAll('.ep-picker-links button')].find(b => b.textContent === '搜索'))
  const input = container.querySelector('.searchf input')
  expect(input).toBeTruthy()
  type(input, shown)
  expect(container.textContent).toContain('的搜索结果')
  const rows = container.querySelectorAll('.ep-ex-row')
  expect(rows.length).toBeGreaterThan(0)
  click(rows[0].querySelector('.ep-icon-btn'))
  expect(onPick).toHaveBeenCalled()
  act(() => root.unmount())
})

it('「查看全部动作」进入完整动作库：带部位分类', async () => {
  await render()
  click([...container.querySelectorAll('.btn')].find(b => b.textContent === '查看全部动作'))
  expect(container.querySelector('.ep-picker-bar-title').textContent).toBe('全部动作')
  expect(container.querySelectorAll('.chip').length).toBeGreaterThan(1)
  expect(container.querySelectorAll('.ep-ex-row').length).toBeGreaterThan(5)
  act(() => root.unmount())
})

it('动作行：左侧有图形（不是统一的哑铃占位），右侧一个添加按钮', async () => {
  await render()
  const row = container.querySelector('.ep-ex-row')
  expect(row.querySelector('.ep-ex-fig')).toBeTruthy()
  expect(row.querySelectorAll('.ep-icon-btn')).toHaveLength(1)
  click(row.querySelector('.ep-icon-btn'))
  expect(onPick).toHaveBeenCalled()
  act(() => root.unmount())
})

it('首屏不计算完整清单，进入「查看全部动作」才计算', async () => {
  exerciseList.mockClear()
  await render()
  expect(exerciseList).not.toHaveBeenCalled()
  click([...container.querySelectorAll('.btn')].find(b => b.textContent === '查看全部动作'))
  expect(exerciseList).toHaveBeenCalled()
  act(() => root.unmount())
})
