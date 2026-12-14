// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DEF, useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { addExerciseToDate, clearDateOverride, clearDatePlan, dateExerciseIds, dayArrangement, oneOffFor, oneOffOf, plannedRoutines, restDate } from './easy-plan-date.js'
import { todayView } from './easy-today.js'
import { isoOf, todayISO } from './format.js'

// 「给这一天加动作」：只影响这一天。模板、其它日子、历史训练记录都不变。

const BENCH = '0027' // 杠铃卧推
const ROW = '0293'   // 哑铃俯身划船
const iso = todayISO()
const shift = n => { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + n); return isoOf(d) }
const tomorrow = shift(1)
const yesterday = shift(-1)
const weekday = new Date(iso + 'T12:00:00').getDay()
const routine = { id: 'r1', name: '推胸', emoji: 'arm', ex: [{ id: BENCH, sets: 3, reps: 8, weight: 60 }] }
const logged = { id: 'w1', d: iso, routineIds: ['r1'], entries: [{ id: BENCH, sets: [{ w: 60, r: 8, done: true }] }] }
const state = over => ({ ...DEF, sound: false, routines: [routine], week: { [weekday]: ['r1'] }, dayPlan: {}, queue: null, rotation: null, workouts: [logged], active: null, gymMaps: {}, ...over })

beforeEach(() => {
  useUI.setState({ toast: vi.fn() })
  useStore.setState({ ready: true, S: state({}) })
})

it('给今天加一个动作：生成只属于今天的安排，原模板与历史记录都不变', () => {
  expect(addExerciseToDate(iso, ROW)).toBe(true)
  const S = useStore.getState().S
  const own = oneOffFor(S, iso)
  expect(own).toBeTruthy()
  expect(own.ex.map(e => e.id)).toEqual([BENCH, ROW])
  expect(S.dayPlan[iso]).toBe(own.id)
  expect(S.routines.find(r => r.id === 'r1').ex.map(e => e.id)).toEqual([BENCH])
  expect(S.workouts).toEqual([logged])
})

it('再给同一天加动作：追加到同一份里；已经有的不再加一遍', () => {
  addExerciseToDate(iso, ROW)
  expect(addExerciseToDate(iso, BENCH)).toBe(false)
  const S = useStore.getState().S
  expect(S.routines.filter(r => oneOffOf(r))).toHaveLength(1)
  expect(oneOffFor(S, iso).ex.map(e => e.id)).toEqual([BENCH, ROW])
})

it('过去的日子不能再改安排', () => {
  expect(addExerciseToDate(yesterday, ROW)).toBe(false)
  expect(useUI.getState().toast).toHaveBeenCalledWith('过去的日子不能再改安排')
  expect(useStore.getState().S.routines).toHaveLength(1)
})

it('只影响这一天：明天仍然按模板走', () => {
  addExerciseToDate(iso, ROW)
  const S = useStore.getState().S
  expect(dateExerciseIds(S, iso)).toEqual([BENCH, ROW])
  expect(dateExerciseIds(S, tomorrow)).toEqual([])
})

it('撤销：拿掉这一天的单独安排，回到原有安排', () => {
  addExerciseToDate(iso, ROW)
  expect(clearDatePlan(iso)).toBe(true)
  const S = useStore.getState().S
  expect(oneOffFor(S, iso)).toBeNull()
  expect(S.dayPlan[iso]).toBeUndefined()
  expect(plannedRoutines(S)).toEqual([routine])
  expect(dateExerciseIds(S, iso)).toEqual([BENCH])
  expect(S.workouts).toEqual([logged])
})

it('模板管理里不出现某一天的单独安排', () => {
  addExerciseToDate(iso, ROW)
  expect(plannedRoutines(useStore.getState().S).map(r => r.id)).toEqual(['r1'])
})

describe('dayArrangement — 「今日」与「周计划」共用的一份日期排程', () => {
  const r1 = { id: 'r1', name: '推胸', ex: [{ id: BENCH, sets: 3, reps: 8, weight: 60 }] }
  const r2 = { id: 'r2', name: '拉背', ex: [{ id: ROW, sets: 2, reps: 10, side: true }] }
  const S = over => ({ ...DEF, sound: false, routines: [r1, r2], week: { [weekday]: ['r1'] }, dayPlan: {}, weekApart: {}, queue: null, rotation: null, workouts: [], active: null, gymMaps: {}, ...over })

  it('日期覆盖优先于星期模板；今日页读的是同一份安排', () => {
    const s = S({ dayPlan: { [iso]: 'r2' } })
    expect(dayArrangement(s, iso)).toMatchObject({ source: 'override', ids: ['r2'], exercises: 1, workSets: 4, own: null })
    expect(todayView(s, iso).ids).toEqual(['r2'])
    expect(todayView(s, iso).title).toBe('拉背')
  })

  it('明确休息只影响选中日期；其它日子照旧按星期模板', () => {
    const s = S({ dayPlan: { [iso]: 'rest' } })
    expect(dayArrangement(s, iso)).toMatchObject({ source: 'rest', ids: [], routines: [], workSets: 0 })
    expect(dayArrangement(s, shift(7))).toMatchObject({ source: 'template', ids: ['r1'], workSets: 3 })
    const v = todayView(s, iso)
    expect(v.rows).toEqual([])
    expect(v.source).toBe('rest')
    expect(v.schedule.ids).toEqual([])
  })

  it('没有安排的一天是自由安排，不是休息日', () => {
    const s = S({ week: {} })
    expect(dayArrangement(s, iso)).toMatchObject({ source: 'free', ids: [], routines: [] })
    expect(todayView(s, iso).source).toBe('free')
  })

  it('引用失效：覆盖指向已经不存在的计划，如实说明，实际仍按星期模板', () => {
    const s = S({ dayPlan: { [iso]: 'gone' } })
    expect(dayArrangement(s, iso)).toMatchObject({ source: 'broken', broken: ['gone'], ids: ['r1'] })
  })

  it('引用失效：星期模板里的 id 已经不存在', () => {
    const s = S({ week: { [weekday]: ['gone'] } })
    expect(dayArrangement(s, iso)).toMatchObject({ source: 'broken', broken: ['gone'], ids: [], routines: [] })
  })

  it('只属于这一天的单独安排：own 指向它，模板列表里不出现', () => {
    useStore.setState({ ready: true, S: S({}) })
    addExerciseToDate(iso, ROW)
    const s = useStore.getState().S
    const d = dayArrangement(s, iso)
    expect(d.source).toBe('override')
    expect(d.own).toBeTruthy()
    expect(d.own.ex.map(e => e.id)).toEqual([BENCH, ROW])
    expect(plannedRoutines(s).map(r => r.id)).toEqual(['r1', 'r2'])
  })

  it('进行中的训练与当天排程分开记：排程变了，进行中的训练和已记的组不变', () => {
    const active = { id: 'a1', d: iso, start: 1, routineIds: ['r1'], name: '推胸', entries: [{ id: BENCH, target: { mode: 'reps' }, sets: [{ w: 60, r: 8, done: true }, { w: 60, r: 8, done: false }] }] }
    const s = S({ dayPlan: { [iso]: 'r2' }, active })
    expect(dayArrangement(s, iso)).toMatchObject({ source: 'override', ids: ['r2'], live: { name: '推胸', ids: ['r1'], done: 1 } })
    const v = todayView(s, iso)
    expect(v.live).toBe(true)
    expect(v.differs).toBe(true)
    expect(v.liveName).toBe('推胸')
    expect(v.rows[0]).toMatchObject({ id: BENCH, done: 1, total: 2 })
  })

  it('仅这一天休息 / 恢复原有安排：只写这一天的覆盖，模板与历史都不动', () => {
    useStore.setState({ ready: true, S: S({}) })
    expect(restDate(iso)).toBe(true)
    const rested = useStore.getState().S
    expect(rested.dayPlan[iso]).toBe('rest')
    expect(rested.week).toEqual({ [weekday]: ['r1'] })
    expect(dayArrangement(rested, shift(7)).source).toBe('template')
    expect(clearDateOverride(iso)).toBe(true)
    expect(useStore.getState().S.dayPlan[iso]).toBeUndefined()
    expect(clearDateOverride(iso)).toBe(false)
  })
})
