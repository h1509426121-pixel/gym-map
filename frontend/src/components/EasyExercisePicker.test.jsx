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
import { rowName } from '../lib/easy-exercise-list.js'
import { writeActiveMapId } from '../lib/easy-venue-active.js'
import { todayISO } from '../lib/format.js'

// 添加动作的统一选择器：搜索框 + 查找方式（可用动作 / 最近练过 / 按肌群；替换动作时多一个「同肌群」；
// 发起方给了地图入口时多一个「地图」）+ 一份可用清单。点动作行就是直接添加。
// 清单只含当前场馆已启用器材关联的动作与手动保留的动作：隐藏的动作不会从搜索、筛选或「最近练过」
// 里再出现。用例不依赖界面语言：动作按 id 认（行上的 data-id）。

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const BENCH = '0027'
const bench = EXDB.find(e => e.id === BENCH)
// 同肌群的另一个动作（替换动作时应该只列它）；不同肌群的一个（划船机上的那个）。
const SAME = EXDB.find(e => e.id !== BENCH && e.tg === bench.tg)
const ROW = EXDB.find(e => e.id !== BENCH && e.id !== SAME.id && e.tg !== bench.tg).id
const HIDDEN = EXDB.find(e => ![BENCH, ROW, SAME.id].includes(e.id) && e.tg !== bench.tg)
const iso = todayISO()
const items = (off = false) => [
  { id: 'eq-1', code: 'A3', label: '卧推架', exIds: [BENCH, SAME.id], off },
  { id: 'eq-2', code: 'B1', label: '划船机', exIds: [ROW] },
  { id: 'eq-3', code: 'C2', label: '停用的', off: true, exIds: [HIDDEN.id] },
]
const venue = (name, its) => ({ v: 1, name, basemap: { kind: 'none', w: 1000, h: 1400 }, items: its })
const state = over => ({
  ...DEF, sound: false, routines: [], week: {}, dayPlan: {}, queue: null, active: null,
  gymMaps: { v1: venue('二楼', items()) },
  // 隐藏的动作练过一次、收藏过：都不该让它出现在清单里。
  workouts: [{ id: 'w1', d: iso, entries: [
    { id: BENCH, sets: [{ w: 60, r: 8, done: true }] },
    { id: HIDDEN.id, sets: [{ w: 40, r: 10, done: true }] },
  ] }],
  favEx: [HIDDEN.id],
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
const search = () => container.querySelector('.searchf input')

beforeEach(() => {
  onPick = vi.fn()
  onMap = vi.fn()
  close = vi.fn()
  writeActiveMapId(null)
  useUI.setState({ openSheet: vi.fn(), toast: vi.fn() })
  useStore.setState({ ready: true, S: state({}) })
})

it('首屏：搜索区固定在弹层里，列表自己滚动；只有可用动作 / 最近练过 / 按肌群（+ 地图）', async () => {
  await render()
  expect(container.querySelector('.picker-search .searchf input')).toBeTruthy()
  expect(container.querySelector('.ep-picker-scroll .ep-picker-list')).toBeTruthy()
  expect(tabs().map(b => b.textContent.trim())).toEqual(['可用动作', '最近练过', '按肌群', '地图'])
  expect(container.textContent).not.toContain('常用')
  expect(container.textContent).not.toContain('全部动作')
  // 已启用器材关联的动作，按 id 去重（卧推架上两个动作、划船机一个）；停用器材上的不算。
  expect(ids().sort()).toEqual([BENCH, SAME.id, ROW].sort())
  expect(ids()).not.toContain(HIDDEN.id)
  expect(container.textContent).toContain('自定义动作')
  expect(container.textContent).toContain('到动作库补充动作')
  act(() => root.unmount())
})

it('点动作行直接添加；右侧的信息按钮看详情，不添加', async () => {
  await render()
  const row = rows().find(r => r.dataset.id === ROW)
  expect(row.querySelectorAll('.ep-icon-btn')).toHaveLength(1)
  click(row.querySelector('.ep-icon-btn'))
  expect(onPick).not.toHaveBeenCalled()
  expect(useUI.getState().openSheet).toHaveBeenCalled()
  click(row.querySelector('.ep-ex-main'))
  expect(onPick).toHaveBeenCalledWith(expect.objectContaining({ id: ROW }), true)
  act(() => root.unmount())
})

it('搜索：只搜可用清单，点结果直接添加', async () => {
  await render()
  type(search(), rowName(EXDB.find(e => e.id === ROW)))
  expect(container.textContent).toContain('的搜索结果')
  expect(ids()).toContain(ROW)
  pickRow(ROW)
  expect(onPick).toHaveBeenCalledWith(expect.objectContaining({ id: ROW }), true)
  act(() => root.unmount())
})

it('已隐藏的动作不会从搜索里重新出现', async () => {
  await render()
  type(search(), rowName(HIDDEN))
  expect(ids()).not.toContain(HIDDEN.id)
  expect(container.textContent).toContain('没有匹配的动作')
  act(() => root.unmount())
})

it('最近练过：只列最近 30 天练过的可用动作', async () => {
  await render()
  tab('最近练过')
  expect(ids()).toEqual([BENCH])
  act(() => root.unmount())
})

it('按肌群：多一排肌群标签，选中后只列那个部位的可用动作', async () => {
  await render()
  tab('按肌群')
  const groups = [...container.querySelectorAll('.chips[aria-label="肌群"] .chip')]
  expect(groups.length).toBeGreaterThan(1)
  const all = ids()
  // 可用清单里只有三个动作：点一个没有它们的部位，清单随之变空，而不是把全部动作搬出来。
  const neck = groups.find(g => g.textContent.trim() === t('neck'))
  click(neck)
  expect(ids()).toEqual([])
  expect(all).toEqual(expect.arrayContaining([BENCH, ROW]))
  act(() => root.unmount())
})

it('替换动作：默认只列可用清单里练同一块肌肉的动作，多一个「同肌群」页签，不列被替换的那个', async () => {
  await render({ like: BENCH })
  expect(tabs()[0].textContent.trim()).toBe('同肌群')
  expect(container.textContent).toContain('练同一块肌肉的动作')
  expect(ids()).toEqual([SAME.id])
  act(() => root.unmount())
})

it('停用器材后重新计算：它的动作不再可用', async () => {
  useStore.setState({ ready: true, S: state({ gymMaps: { v1: venue('二楼', items(true)) } }) })
  await render()
  expect(ids()).toEqual([ROW])
  act(() => root.unmount())
})

it('切换场馆后重新计算', async () => {
  useStore.setState({ ready: true, S: state({ gymMaps: {
    v1: venue('二楼', items()),
    v2: venue('三楼', [{ id: 'eq-9', code: 'D1', label: '深蹲架', exIds: [HIDDEN.id] }]),
  } }) })
  writeActiveMapId('v2')
  await render()
  expect(ids()).toEqual([HIDDEN.id])
  act(() => root.unmount())
})

it('没有地图入口时只有三个页签；点「地图」先关掉弹窗再交给发起方', async () => {
  await render({ onMap: null })
  expect(tabs().map(b => b.textContent.trim())).toEqual(['可用动作', '最近练过', '按肌群'])
  act(() => root.unmount())
  await render()
  click(tabs().find(b => b.textContent.includes('地图')))
  expect(close).toHaveBeenCalled()
  expect(onMap).toHaveBeenCalled()
  act(() => root.unmount())
})

it('管理流程（scope="library"）列完整动作库：全部 / 按肌群，没有可用清单的入口', async () => {
  await render({ scope: 'library', onMap: null })
  expect(tabs().map(b => b.textContent.trim())).toEqual(['全部', '按肌群'])
  expect(rows().length).toBeGreaterThan(5)
  expect(container.textContent).not.toContain('到动作库补充动作')
  type(search(), rowName(HIDDEN))
  expect(ids()).toContain(HIDDEN.id)
  act(() => root.unmount())
})
