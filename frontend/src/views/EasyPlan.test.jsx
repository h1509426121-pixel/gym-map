// @vitest-environment happy-dom
// 周计划页（/plan）：和训练首页同一套骨架（日期、标题、设置入口、今日 ↔ 周计划切换），
// 周一到周日七行，点一天就设置那天的计划；下面是「我的计划」与两个低频入口。
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import EasyTrainingPage from './EasyTrainingPage.jsx'
import { menuSheet } from '../sheets.jsx'
import { useUI } from '../store/useUI.js'
import { addExerciseToDate } from '../lib/easy-plan-date.js'
import { todayISO } from '../lib/format.js'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const mocks = vi.hoisted(() => {
  const state = { S: null, nav: null }
  state.snapshot = () => ({
    S: state.S,
    update: mut => { const next = structuredClone(state.S); mut(next); state.S = next },
  })
  return state
})
vi.mock('../store/useStore.js', () => {
  const useStore = selector => (selector ? selector(mocks.snapshot()) : mocks.snapshot())
  useStore.getState = mocks.snapshot
  return { useStore, DEF: {}, hasData: () => false }
})
vi.mock('react-router-dom', () => ({ useNavigate: () => mocks.nav }))
vi.mock('../sheets.jsx', () => ({
  dayAssignSheet: vi.fn(), starterPlanSheet: vi.fn(), menuSheet: vi.fn(),
  planHasRoutines: s => (s.routines || []).some(r => r.ex.length),
  exportPlanFile: vi.fn(), printWholePlan: vi.fn(), importPlanFile: vi.fn(),
}))
vi.mock('../components/StartSheets.jsx', () => ({ startPickerSheet: vi.fn() }))
vi.mock('../components/RoutineFromWorkout.jsx', () => ({ routineFromWorkoutSheet: vi.fn() }))

const state = over => ({
  unit: 'kg', weekStart: 1, week: {}, dayPlan: {}, workouts: [],
  routines: [], queue: null, rotation: null, scheduleMode: null, ...over,
})

let host, root
const mount = () => act(() => root.render(<EasyTrainingPage station="week" />))
const click = el => act(() => el.click())
const row = d => host.querySelector(`.ep-week-days [data-day="${d}"]`)
const rows = () => [...host.querySelectorAll('.ep-week-days [data-day]')]

beforeEach(() => {
  vi.clearAllMocks()
  mocks.nav = vi.fn()
  mocks.S = state({
    week: { 1: ['r1'], 3: ['r1', 'r2'] },
    routines: [
      { id: 'r1', name: '推胸', emoji: null, ex: [{ id: 'a' }, { id: 'b' }] },
      { id: 'r2', name: '拉背', emoji: null, ex: [{ id: 'c' }] },
    ],
  })
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})
afterEach(() => { act(() => root.unmount()); host.remove() })

it('和训练首页同一套骨架：日期、标题、设置入口、今日 ↔ 周计划切换', () => {
  mount()
  expect(host.querySelector('.ep-page').className).toContain('ep-plan')
  expect(host.querySelector('.ep-page-date').textContent).toMatch(/月.*日 · 周/)
  expect(host.querySelector('.ep-page-title').textContent).toBe('周计划')
  expect(host.querySelector('[aria-label="设置"]')).toBeTruthy()
  const sw = host.querySelector('.ep-switch')
  expect(sw.querySelector('[data-switch="today"]').textContent).toBe('今日')
  expect(sw.querySelector('[data-switch="week"]').textContent).toBe('周计划')
  expect(sw.querySelector('[data-switch="week"]').getAttribute('aria-pressed')).toBe('true')
  expect(sw.querySelector('[data-switch="today"]').getAttribute('aria-pressed')).toBe('false')
})

it('周一到周日七行；排了计划的一天写计划名和动作数，没排的一天写「休息」，今天有标记', () => {
  mount()
  expect(rows().map(r => Number(r.dataset.day))).toEqual([1, 2, 3, 4, 5, 6, 0])
  expect(row(1).textContent).toContain('周一')
  expect(row(1).textContent).toContain('推胸')
  expect(row(1).textContent).toContain('2')
  expect(row(3).textContent).toContain('推胸 + 拉背')
  expect(row(3).textContent).toContain('3')
  expect(row(2).textContent).toContain('周二')
  expect(row(2).textContent).toContain('休息')
  const today = new Date(todayISO() + 'T12:00:00').getDay()
  expect(row(today).textContent).toContain('今天')
  expect(row((today + 1) % 7).textContent).not.toContain('今天')
})

it('按天设置计划：点哪一天就打开那一天的设置（Easy Pro 自己的当天面板）', () => {
  mount()
  click(row(3))
  const opened = useUI.getState().sheets.at(-1)
  expect(opened).toBeTruthy()
  click(row(0))
  expect(useUI.getState().sheets).toHaveLength(2)
  expect(mocks.nav).not.toHaveBeenCalled()
  // 面板里是 Easy Pro 自己的当天面板：可以安排这一天的训练，也可以直接给这一天加动作。
  const day = document.createElement('div')
  const r = createRoot(day)
  act(() => r.render(opened.render(vi.fn())))
  expect(day.textContent).toContain('这一天的训练')
  expect(day.textContent).toContain('推胸')
  act(() => r.unmount())
  useUI.setState({ sheets: [] })
})

it('给今天加一个动作：只影响今天，周列表显示这一天的单独安排，「我的计划」里不出现', () => {
  const iso = todayISO()
  mount()
  click(row(new Date(iso + 'T12:00:00').getDay()))
  const opened = useUI.getState().sheets.at(-1)
  expect(opened).toBeTruthy()
  act(() => { opened.render(vi.fn()) })
  expect(addExerciseToDate(iso, '0293')).toBe(true)
  mount()
  const own = host.querySelector('.ep-week-days [data-own]')
  expect(own).toBeTruthy()
  expect(own.textContent).toContain('单独安排')
  expect(host.querySelector('.ep-plan-routines').textContent).not.toContain('单独安排')
  useUI.setState({ sheets: [] })
})

it('我的计划：点一个计划进它的编辑页；新建一个空计划并直接进编辑页', () => {
  mount()
  const list = host.querySelector('.ep-plan-routines')
  expect(list.textContent).toContain('推胸')
  expect(list.textContent).toContain('周一、周三')
  click([...list.querySelectorAll('.ep-row')].find(b => b.textContent.includes('拉背')))
  expect(mocks.nav).toHaveBeenCalledWith('/plan/r/r2')
  click([...list.querySelectorAll('button')].find(b => b.textContent.includes('新建计划')))
  expect(mocks.S.routines).toHaveLength(3)
  expect(mocks.S.routines[2]).toMatchObject({ name: '新计划', ex: [] })
  expect(mocks.nav).toHaveBeenLastCalledWith('/plan/r/' + mocks.S.routines[2].id)
})

it('没有计划时只有一句说明和一个新建入口；七个入口仍然在', () => {
  mocks.S = state()
  mount()
  expect(host.querySelector('.ep-plan-routines').textContent).toContain('还没有计划')
  expect(host.querySelector('.ep-week-days').textContent.match(/休息/g)).toHaveLength(7)
  const entries = [...host.querySelectorAll('.ep-entries .ep-row')].map(b => b.textContent)
  expect(entries).toHaveLength(2)
  expect(entries[0]).toContain('动作库')
  expect(entries[1]).toContain('计划工具')
})

it('计划工具收在菜单里：导入导出、打印、扫码、入门计划、从过去的训练、周期化计划', () => {
  mount()
  click([...host.querySelectorAll('.ep-entries .ep-row')].find(b => b.textContent.includes('计划工具')))
  const menu = menuSheet.mock.calls.at(-1)[0]
  const item = label => menu.items.find(i => i.label === label)
  expect(menu.items.map(i => i.label)).toEqual([
    '开始训练', '导入计划', '导出计划', '打印 / 保存为 PDF', '扫码导入', '载入入门计划', '从过去的训练生成计划', '周期化计划',
  ])
  expect(item('导出计划').disabled).toBeFalsy()
  expect(item('打印 / 保存为 PDF').disabled).toBeFalsy()
  // 没有练过：没有可生成计划的训练，这一项不可用；有计划可导出时导出可用。
  expect(item('从过去的训练生成计划').disabled).toBe(true)
  act(() => item('周期化计划').onClick())
  expect(mocks.nav).toHaveBeenCalledWith('/plan/programmes')
})

it('循环计划进行中：如实说明每天练的是循环里的下一堂，并给出管理入口', () => {
  mocks.S = state({
    routines: [{ id: 'r1', name: '推胸', emoji: null, ex: [{ id: 'a' }] }],
    queue: { ids: ['r1'], since: Date.now(), startsOn: todayISO(), rotationId: 'x' },
    rotation: { id: 'x', sequence: ['r1'] },
  })
  mount()
  expect(host.textContent).toContain('循环计划进行中')
  click([...host.querySelectorAll('button')].find(b => b.textContent === '管理循环'))
  expect(mocks.nav).toHaveBeenCalledWith('/plan/loop')
})

it('固定周计划时不提循环', () => {
  mount()
  expect(host.textContent).not.toContain('循环')
})
