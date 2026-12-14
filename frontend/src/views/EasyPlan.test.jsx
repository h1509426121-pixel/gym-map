// @vitest-environment happy-dom
// 周计划页（/plan）：和训练首页同一套骨架（日期、标题、设置入口、今日 ↔ 周计划切换），
// 周一到周日七行（「本周计划」），点一天就编辑那一天；下面是「我的计划」与两个低频入口（动作库、更多）。
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import EasyTrainingPage from './EasyTrainingPage.jsx'
import { menuSheet, starterPlanSheet } from '../sheets.jsx'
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
  exportPlanFile: vi.fn(), importPlanFile: vi.fn(),
}))
vi.mock('../components/RoutineFromWorkout.jsx', () => ({ routineFromWorkoutSheet: vi.fn() }))

const state = over => ({
  unit: 'kg', weekStart: 1, week: {}, dayPlan: {}, workouts: [],
  routines: [], queue: null, rotation: null, scheduleMode: null, ...over,
})

let host, root
const mount = () => act(() => root.render(<EasyTrainingPage station="week" />))
const click = el => act(() => el.click())
const row = d => host.querySelector(`[data-day="${d}"]`)
const rows = () => [...host.querySelectorAll('[data-day]')]
/** 「我的计划」那一组：按分组标题找。 */
const mine = () => [...host.querySelectorAll('.sect')].find(s => s.querySelector('.sect-t')?.textContent === '我的计划')
/** 最后那一组：动作库与更多两个入口。 */
const entries = () => [...[...host.querySelectorAll('.sect')].at(-1).querySelectorAll('.lrow')]
const buttons = () => [...host.querySelectorAll('button')]
/** 点开某一天，把当天的面板渲染出来，返回它的宿主节点。 */
function openDay(d) {
  click(row(d))
  const opened = useUI.getState().sheets.at(-1)
  expect(opened).toBeTruthy()
  const el = document.createElement('div')
  document.body.appendChild(el)
  const r = createRoot(el)
  act(() => r.render(opened.render(vi.fn())))
  return el
}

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
  useUI.setState({ sheets: [], toastMsg: '', toastAction: null })
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})
afterEach(() => { act(() => root.unmount()); host.remove() })

it('和训练首页同一套骨架：日期、标题、设置入口、今日 ↔ 周计划切换', () => {
  mount()
  expect(host.querySelector('.narrow')).toBeTruthy()
  expect(host.querySelector('.sp-root-kicker').textContent).toMatch(/月.*日 · 周/)
  expect(host.querySelector('.sp-root-title').textContent).toBe('周计划')
  expect(host.querySelector('[aria-label="设置"]')).toBeTruthy()
  const sw = host.querySelector('.seg')
  const tab = label => [...sw.querySelectorAll('button')].find(b => b.textContent === label)
  expect(tab('今日').getAttribute('aria-pressed')).toBe('false')
  expect(tab('周计划').getAttribute('aria-pressed')).toBe('true')
})

it('「本周计划」：周一到周日七行；排了训练的一天写训练名、动作数与组数，没有安排的一天写「自由安排」，今天有标记', () => {
  mount()
  const week = [...host.querySelectorAll('.sect')].find(s => s.querySelector('.sect-t')?.textContent === '本周计划')
  expect(week).toBeTruthy()
  expect(rows().map(r => Number(r.dataset.day))).toEqual([1, 2, 3, 4, 5, 6, 0])
  expect(row(1).textContent).toContain('周一')
  expect(row(1).textContent).toContain('推胸')
  expect(row(1).textContent).toContain('2')
  expect(row(3).textContent).toContain('推胸 + 拉背')
  expect(row(3).textContent).toContain('3')
  expect(row(2).textContent).toContain('周二')
  expect(row(2).textContent).toContain('自由安排')
  expect(row(2).dataset.source).toBe('free')
  expect(row(1).dataset.sets).toBe('2')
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
  // 面板里是 Easy Pro 自己的当天面板：这一天的安排（仅这一天休息、给这一天加动作）与每周的固定安排分开写。
  const day = document.createElement('div')
  const r = createRoot(day)
  act(() => r.render(opened.render(vi.fn())))
  expect(day.textContent).toContain('按每周周三的固定安排')
  expect(day.textContent).toContain('仅这一天休息')
  expect(day.textContent).toContain('推胸')
  expect(day.textContent).toContain('不排固定训练')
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
  const own = host.querySelector('[data-own]')
  expect(own).toBeTruthy()
  expect(own.textContent).toContain('单独安排')
  expect(mine().textContent).not.toContain('单独安排')
  useUI.setState({ sheets: [] })
})

it('复制到另一天：点一下目标星期，这一天的安排落到那天；撤销放回原样', () => {
  mocks.S = state({
    week: { 1: ['r1', 'r2'], 4: ['r2'] },
    weekApart: { 1: true },
    routines: [
      { id: 'r1', name: '推胸', emoji: null, ex: [{ id: 'a' }] },
      { id: 'r2', name: '拉背', emoji: null, ex: [{ id: 'b' }] },
    ],
  })
  mount()
  const sheet = openDay(1)
  // 目标按这一周的顺序排，不含这一天自己。
  expect([...sheet.querySelectorAll('[data-copy-to]')].map(b => b.textContent)).toEqual(['周二', '周三', '周四', '周五', '周六', '周日'])
  click(sheet.querySelector('[data-copy-to="4"]'))
  expect(mocks.S.week[4]).toEqual(['r1', 'r2'])
  expect(mocks.S.weekApart[4]).toBe(true)
  // 模板本身不动，别的日子不动。
  expect(mocks.S.week[1]).toEqual(['r1', 'r2'])
  expect(mocks.S.routines.map(r => r.id)).toEqual(['r1', 'r2'])
  expect(useUI.getState().toastMsg).toBe('已复制到周四')
  expect(useUI.getState().toastAction.label).toBe('撤销')
  act(() => useUI.getState().runToastAction())
  expect(mocks.S.week[4]).toEqual(['r2'])
  expect(mocks.S.weekApart[4]).toBeUndefined()
})

it('复制到另一天：目标已经是同样的安排时只说一句，不改也不给撤销；休息日没有这个入口', () => {
  mocks.S = state({
    week: { 1: ['r1'], 4: ['r1'] },
    routines: [{ id: 'r1', name: '推胸', emoji: null, ex: [{ id: 'a' }] }],
  })
  mount()
  const sheet = openDay(1)
  click(sheet.querySelector('[data-copy-to="4"]'))
  expect(mocks.S.week[4]).toEqual(['r1'])
  expect(useUI.getState().toastMsg).toBe('周四已经是同样的安排')
  expect(useUI.getState().toastAction).toBeNull()
  const rest = openDay(2)
  expect(rest.querySelector('[data-copy-to]')).toBeNull()
})

it('我的计划：常用模板排在最前面；点一个计划进它的编辑页；新建一个空计划并直接进编辑页', () => {
  mocks.S.routines[1].fav = true
  mount()
  const list = mine()
  expect([...list.querySelectorAll('.lrow-t')].map(t => t.textContent)).toEqual(['拉背', '推胸'])
  expect(list.textContent).toContain('周一、周三')
  click([...list.querySelectorAll('.lrow')].find(b => b.textContent.includes('拉背')))
  expect(mocks.nav).toHaveBeenCalledWith('/plan/r/r2')
  click(buttons().find(b => b.textContent.includes('新建计划')))
  expect(mocks.S.routines).toHaveLength(3)
  expect(mocks.S.routines[2]).toMatchObject({ name: '新计划', ex: [] })
  expect(mocks.nav).toHaveBeenLastCalledWith('/plan/r/' + mocks.S.routines[2].id)
})

it('没有计划时：一句说明、新建入口和只在这种情况下出现的「载入入门计划」；两个入口仍然在', () => {
  mocks.S = state()
  mount()
  expect(mine().textContent).toContain('还没有计划')
  expect(rows().map(r => r.textContent).join('').match(/自由安排/g)).toHaveLength(7)
  expect(buttons().find(b => b.textContent.includes('载入入门计划'))).toBeTruthy()
  const list = entries().map(b => b.textContent)
  expect(list).toHaveLength(2)
  expect(list[0]).toContain('动作库')
  expect(list[1]).toContain('更多')
  click(buttons().find(b => b.textContent.includes('载入入门计划')))
  expect(starterPlanSheet).toHaveBeenCalledOnce()
})

it('有计划时不再提供入门计划', () => {
  mount()
  expect(buttons().find(b => b.textContent.includes('载入入门计划'))).toBeUndefined()
})

it('更多菜单里只有：导入计划、导出计划、从过去的训练生成计划（不从这里开始训练）', () => {
  mount()
  click(entries().find(b => b.textContent.includes('更多')))
  const menu = menuSheet.mock.calls.at(-1)[0]
  const item = label => menu.items.find(i => i.label === label)
  expect(menu.items.map(i => i.label)).toEqual(['导入计划', '导出计划', '从过去的训练生成计划'])
  expect(item('导出计划').disabled).toBeFalsy()
  // 没有练过：没有可生成计划的训练，这一项不可用；有计划可导出时导出可用。
  expect(item('从过去的训练生成计划').disabled).toBe(true)
  expect(host.textContent).not.toContain('开始训练')
  expect(host.textContent).not.toContain('打印')
  expect(host.textContent).not.toContain('扫码')
  expect(host.textContent).not.toContain('周期化')
})

it('循环计划进行中：如实说明每天练的是循环里的下一堂，不再有管理入口', () => {
  mocks.S = state({
    routines: [{ id: 'r1', name: '推胸', emoji: null, ex: [{ id: 'a' }] }],
    queue: { ids: ['r1'], since: Date.now(), startsOn: todayISO(), rotationId: 'x' },
    rotation: { id: 'x', sequence: ['r1'] },
  })
  mount()
  expect(host.textContent).toContain('循环计划进行中')
  expect(buttons().find(b => b.textContent === '管理循环')).toBeUndefined()
  expect(mocks.nav).not.toHaveBeenCalled()
})

it('固定周计划时不提循环', () => {
  mount()
  expect(host.textContent).not.toContain('循环')
})
