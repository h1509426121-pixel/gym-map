// @vitest-environment happy-dom
import { beforeEach, expect, it, vi } from 'vitest'
import { DEF, useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { addExerciseToDate, clearDatePlan, dateExerciseIds, oneOffFor, oneOffOf, plannedRoutines } from './easy-plan-date.js'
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
