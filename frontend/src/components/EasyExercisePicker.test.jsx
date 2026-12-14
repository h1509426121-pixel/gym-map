// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, expect, it, vi } from 'vitest'
import EasyExercisePicker from './EasyExercisePicker.jsx'
import { DEF, useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { EXDB } from '../lib/exercises.js'
import { t } from '../lib/i18n.js'
import { todayISO } from '../lib/format.js'

// 添加动作的统一选择器：搜索框 + 几个页签（常用 / 最近练过 / 全部 / 按肌群，替换动作时多一个
// 「同肌群」，发起方给了地图入口时多一个「地图」）+ 一份清单。点动作行就是直接添加。
// 用例不依赖界面语言：动作按 id 认（行上的 data-id）。

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const BENCH = '0027'
const ROW = '0293'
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
}
const click = el => act(() => el.click())
const type = (input, value) => act(() => {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  setter.call(input, value)
  input.dispatchEvent(new Event('input', { bubbles: true }))
})
const tabs = () => [...container.querySelectorAll('.chips[aria-label="查找动作的方式"] .chip')]
const rows = () => [...container.querySelectorAll('.ep-ex-row')]
const ids = () => rows().map(r => r.dataset.id)
const pickRow = id => click(container.querySelector(`.ep-ex-row[data-id="${id}"] .ep-ex-main`))
const tab = label => click(tabs().find(b => b.textContent.trim() === label))

beforeEach(() => {
  onPick = vi.fn()
  onMap = vi.fn()
  close = vi.fn()
  useUI.setState({ openSheet: vi.fn(), toast: vi.fn() })
  useStore.setState({ ready: true, S: state({}) })
})

it('首屏：搜索框 + 五个页签；没有收藏、已选、卡片切换、动作阶梯', async () => {
  await render()
  expect(container.querySelector('.searchf input')).toBeTruthy()
  expect(tabs().map(b => b.textContent.trim())).toEqual(['常用', '最近练过', '全部', '按肌群', '地图'])
  // 练过的动作出现在「常用」里，而且只有它。
  expect(ids()).toEqual([BENCH])
  for (const gone of ['收藏', '已选', '卡片', '阶梯', '推荐']) expect(container.textContent).not.toContain(gone)
  expect(container.textContent).toContain('自定义动作')
  act(() => root.unmount())
})

it('点动作行直接添加；右侧的信息按钮看详情，不添加', async () => {
  await render()
  const row = rows()[0]
  expect(row.querySelectorAll('.ep-icon-btn')).toHaveLength(1)
  click(row.querySelector('.ep-icon-btn'))
  expect(onPick).not.toHaveBeenCalled()
  expect(useUI.getState().openSheet).toHaveBeenCalled()
  click(row.querySelector('.ep-ex-main'))
  expect(onPick).toHaveBeenCalledWith(expect.objectContaining({ id: BENCH }), true)
  act(() => root.unmount())
})

it('搜索：输入后列出结果，点结果直接添加', async () => {
  await render()
  tab('全部')
  const name = container.querySelector(`.ep-ex-row[data-id="${ROW}"] .ep-ex-name`).textContent
  type(container.querySelector('.searchf input'), name)
  expect(container.textContent).toContain('的搜索结果')
  expect(ids()).toContain(ROW)
  pickRow(ROW)
  expect(onPick).toHaveBeenCalledWith(expect.objectContaining({ id: ROW }), true)
  act(() => root.unmount())
})

it('最近练过：只列最近 30 天练过的动作', async () => {
  await render()
  tab('最近练过')
  expect(ids()).toEqual([BENCH])
  act(() => root.unmount())
})

it('按肌群：多一排肌群标签，选中后只列那个部位的动作', async () => {
  await render()
  tab('按肌群')
  const groups = [...container.querySelectorAll('.chips[aria-label="肌群"] .chip')]
  expect(groups.length).toBeGreaterThan(1)
  const all = ids()
  // 每个部位都有几十个动作，一页放不完：看的是「换了一批、而且都是这个部位」。
  const neck = groups.find(g => g.textContent.trim() === t('neck'))
  click(neck)
  const some = ids()
  expect(some.length).toBeGreaterThan(0)
  expect(some).not.toEqual(all)
  for (const id of some) expect(EXDB.find(e => e.id === id).bp).toBe('neck')
  act(() => root.unmount())
})

it('全部动作：带筛选入口（器械与动作类型收在这里）', async () => {
  await render()
  tab('全部')
  expect(rows().length).toBeGreaterThan(5)
  expect([...container.querySelectorAll('button')].some(b => b.textContent.startsWith('筛选'))).toBe(true)
  act(() => root.unmount())
})

it('替换动作：默认只列练同一块肌肉的动作，多一个「同肌群」页签，不列被替换的那个', async () => {
  await render({ like: BENCH })
  expect(tabs()[0].textContent.trim()).toBe('同肌群')
  expect(container.textContent).toContain('练同一块肌肉的动作')
  expect(rows().length).toBeGreaterThan(0)
  expect(ids()).not.toContain(BENCH)
  act(() => root.unmount())
})

it('没有地图入口时只有四个页签；点「地图」先关掉弹窗再交给发起方', async () => {
  await render({ onMap: null })
  expect(tabs().map(b => b.textContent.trim())).toEqual(['常用', '最近练过', '全部', '按肌群'])
  act(() => root.unmount())
  await render()
  click(tabs().find(b => b.textContent.includes('地图')))
  expect(close).toHaveBeenCalled()
  expect(onMap).toHaveBeenCalled()
  act(() => root.unmount())
})
