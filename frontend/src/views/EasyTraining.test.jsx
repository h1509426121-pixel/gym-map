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

// 记组弹层里的原生记录块按需加载（views/Workout.jsx）。这里只验证弹层把「embedded + 第几个动作」
// 交给它；原生块自己的行为由它自己的用例覆盖。
vi.mock('../views/Workout.jsx', () => ({
  ActiveWorkout: ({ embedded, only }) => <div data-native={embedded ? '1' : undefined} data-only={only}>原生记录块</div>,
  default: () => null,
}))

const iso = todayISO()
const BENCH = '0027' // 杠铃卧推
const ROW = '0293'   // 哑铃俯身划船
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
const weekday = new Date(iso + 'T12:00:00').getDay()

let container, root
const render = () => {
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  act(() => root.render(<MemoryRouter><EasyTrainingPage station="today" /></MemoryRouter>))
}
const click = el => act(() => el.click())
const text = () => container.textContent
const buttonNamed = name => [...container.querySelectorAll('button')].find(b => b.textContent.trim() === name)
/** 底部操作面板：把首页打开的那一层渲染出来，才好点里面的控件。 */
const openPanel = () => {
  const make = useUI.getState().openSheet.mock.calls.at(-1)[0]
  const host = document.createElement('div')
  document.body.appendChild(host)
  const r = createRoot(host)
  act(() => r.render(<MemoryRouter>{make(vi.fn())}</MemoryRouter>))
  return { host, root: r }
}
/** 等按需加载的原生记录块落地。 */
const settle = async () => { for (let i = 0; i < 3; i++) await act(async () => { await new Promise(r => setTimeout(r, 0)) }) }

beforeEach(() => {
  useUI.setState({ startRest: vi.fn(), openSheet: vi.fn(), toast: vi.fn(), closeAll: vi.fn() })
  useStore.setState({ S: state({ active: live() }) })
})

it('训练首页：日期、标题、地图与设置入口、今日/周计划切换、简洁的动作清单', () => {
  render()
  expect(container.querySelector('.sp-root-kicker').textContent).toMatch(/月.*日 · 周/)
  expect(container.querySelector('.sp-root-title').textContent).toBe('训练')
  expect(container.querySelector('[aria-label="器械地图"]')).toBeTruthy()
  expect(container.querySelector('[aria-label="设置"]')).toBeTruthy()
  const sw = container.querySelector('.seg')
  const tab = label => [...sw.querySelectorAll('button')].find(b => b.textContent === label)
  expect(tab('今日').getAttribute('aria-pressed')).toBe('true')
  expect(tab('周计划').getAttribute('aria-pressed')).toBe('false')
  const row = container.querySelector('.ep-today-row')
  expect(row.querySelector('.ep-today-name').textContent.length).toBeGreaterThan(0)
  expect(row.querySelector('.ep-today-suggest').textContent).toMatch(/^3 组 · /)
  expect(row.querySelector('.ep-today-sets').textContent).toBe('1/3')
  expect(container.querySelector('.ep-set-input')).toBeNull()
  const progress = container.querySelector('.ep-today-progress')
  expect(progress.querySelector('.ep-today-count strong').textContent).toBe('1')
  expect(progress.querySelector('.ep-today-count').textContent).toContain('/ 3 组')
  expect(progress.querySelector('.ep-progress').getAttribute('aria-valuenow')).toBe('1')
  expect(container.querySelector('.sp-root-head .small.dim').textContent).toBe('推胸')
  // 只有两个出口：结束并保存、添加动作。没有开始训练、继续训练、热身建议、完整训练页。
  expect(text()).toContain('结束并保存')
  expect(text()).toContain('添加动作')
  for (const gone of ['继续训练', '开始训练', '热身建议', '完整训练页']) expect(text()).not.toContain(gone)
  act(() => root.unmount())
})

it('点动作打开单动作记录弹层：正在练时是原生记录块', async () => {
  render()
  click(container.querySelector('.ep-today-main'))
  const panel = openPanel()
  await settle()
  const native = panel.host.querySelector('[data-native="1"]')
  expect(native).toBeTruthy()
  expect(native.dataset.only).toBe('0')
  expect(panel.host.textContent).toContain('完成')
  act(() => panel.root.unmount())
  act(() => root.unmount())
})

it('还没有会话时点动作：只打开计划预览，不建立会话；点预览里的勾才建立会话并记下这一组', () => {
  useStore.setState({ S: state({ active: null, week: { [weekday]: ['r1'] } }) })
  render()
  expect(useStore.getState().S.active).toBeNull()
  click(container.querySelector('.ep-today-main'))
  // 浏览、查看动作不建立会话
  expect(useStore.getState().S.active).toBeNull()
  const panel = openPanel()
  expect(panel.host.textContent).toContain('点一组后面的勾，开始记录。')
  const checks = panel.host.querySelectorAll('.chk')
  expect(checks).toHaveLength(3)
  expect(checks[0].getAttribute('aria-checked')).toBe('false')
  click(checks[0])
  const A = useStore.getState().S.active
  expect(A).toBeTruthy()
  expect(A.entries[0].id).toBe(BENCH)
  expect(A.entries[0].sets[0].done).toBe(true)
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
  expect(text()).not.toContain('结束并保存')
  act(() => root.unmount())
})

it('打开动作选择器不建立会话；选中计划外的动作才建立会话并加进去', () => {
  const venue = { v1: { v: 1, name: '二楼', basemap: { kind: 'none', w: 1000, h: 1400 }, items: [{ id: 'eq-1', label: '卧推架', exIds: [BENCH, ROW] }] } }
  useStore.setState({ S: state({ active: null, week: { [weekday]: ['r1'] }, gymMaps: venue }) })
  render()
  click(buttonNamed('添加动作'))
  expect(useStore.getState().S.active).toBeNull()
  const panel = openPanel()
  // 可用动作里点今天已经排好的那个：只说一句，不建会话。
  const rows = [...panel.host.querySelectorAll('.ep-ex-row')]
  const planned = rows.find(r => r.dataset.id === BENCH)
  click(planned.querySelector('.ep-ex-main'))
  expect(useStore.getState().S.active).toBeNull()
  expect(useUI.getState().toast).toHaveBeenCalledWith('这个动作已经在今天的训练里')
  // 点一个计划外的动作：现在才建立会话，并把它加进去。
  const other = rows.find(r => r.dataset.id === ROW)
  click(other.querySelector('.ep-ex-main'))
  const A = useStore.getState().S.active
  expect(A).toBeTruthy()
  expect(A.entries.map(e => e.id)).toContain(ROW)
  act(() => panel.root.unmount())
  act(() => root.unmount())
})
