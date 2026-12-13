// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DEF, useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { todayISO } from './format.js'
import { addRow, addWarmup, finishAndSave, openMapPickForToday, pickAndAddExercise, recordFromMap, removeRow, setRowField, startToday, toggleRow } from './easy-quick-record.js'
import { peekMapPick } from './easy-map-pick.js'

const iso = todayISO()
const weekday = new Date(iso + 'T12:00:00').getDay()
const BENCH = '0027' // 杠铃卧推
const routine = { id: 'r1', name: '推胸', emoji: 'arm', ex: [{ id: BENCH, sets: 3, reps: 8, weight: 60 }] }
const base = over => ({
  ...DEF, sound: false, routines: [routine], week: { [weekday]: ['r1'] }, dayPlan: {}, queue: null,
  workouts: [], active: null, gymMaps: {}, ...over,
})

let startRest
const active = () => useStore.getState().S.active

beforeEach(() => {
  startRest = vi.fn()
  useUI.setState({ startRest })
  useStore.setState({ S: base() })
})

describe('训练首页上的直接记组', () => {
  it('开始今天这堂训练：留在本页，写的是底座唯一的那份进行中会话', () => {
    expect(startToday(['r1'])).toBe(true)
    expect(active().routineIds).toEqual(['r1'])
    expect(active().entries).toHaveLength(1)
    expect(active().entries[0].sets.length).toBeGreaterThan(0)
    // 已经在练了：不再开第二堂。
    expect(startToday(['r1'])).toBe(false)
  })

  it('正在编辑历史记录时拒绝开始，绝不覆盖那一份', () => {
    useStore.setState({ S: base({ active: { id: 'edit', d: iso, start: Date.now(), entries: [], editingWorkoutId: 'w1' } }) })
    expect(startToday(['r1'])).toBe(false)
    expect(active().id).toBe('edit')
    expect(active().editingWorkoutId).toBe('w1')
  })

  it('勾一组：记下完成与时间，并按设置开始休息计时', () => {
    startToday(['r1'])
    const before = active().entries[0].sets[0]
    expect(before.done).toBe(false)
    expect(toggleRow(0, 0)).toBe(true)
    const row = active().entries[0].sets[0]
    expect(row.done).toBe(true)
    expect(Number.isFinite(row.at)).toBe(true)
    expect(startRest).toHaveBeenCalledTimes(1)
    expect(startRest.mock.calls[0][0]).toBe(DEF.restSec)
  })

  it('取消勾选：不再计时，也不会改动别的组', () => {
    startToday(['r1'])
    toggleRow(0, 0)
    startRest.mockClear()
    expect(toggleRow(0, 0)).toBe(false)
    expect(active().entries[0].sets[0].done).toBe(false)
    expect(startRest).not.toHaveBeenCalled()
  })

  it('改重量与次数：只改这一组，手填的重量不被后面的联动覆盖', () => {
    startToday(['r1'])
    expect(setRowField(0, 0, 'w', 62.5)).toBe(true)
    expect(setRowField(0, 0, 'r', 6)).toBe(true)
    const row = active().entries[0].sets[0]
    expect(row.w).toBe(62.5)
    expect(row.r).toBe(6)
    expect(row.weightOrigin).toBe('manual')
    // 负数与空值不写进去。
    expect(setRowField(0, 0, 'w', -1)).toBe(false)
    expect(active().entries[0].sets[0].w).toBe(62.5)
  })

  it('加一组照着上一组来，删一组不把动作删空', () => {
    startToday(['r1'])
    const n = active().entries[0].sets.length
    addRow(0)
    expect(active().entries[0].sets).toHaveLength(n + 1)
    const last = active().entries[0].sets[n]
    const prev = active().entries[0].sets[n - 1]
    expect(last.done).toBe(false)
    expect(last.w).toBe(prev.w)
    removeRow(0, n)
    expect(active().entries[0].sets).toHaveLength(n)
    for (let i = 0; i < n + 2; i++) removeRow(0, 0)
    expect(active().entries[0].sets.length).toBeGreaterThan(0)
  })

  it('加热身组：排在正式组前面，并且标记为自己加的', () => {
    startToday(['r1'])
    const n = active().entries[0].sets.length
    addWarmup(0)
    const sets = active().entries[0].sets
    expect(sets.length).toBe(n + 1)
    expect(sets[0].warmup === true || sets[0].phase === 'warmup').toBe(true)
    expect(sets[0].edited).toBe(true)
  })

  it('结束并保存：走训练页同一条保存路径，历史里多一条记录、会话清空', () => {
    startToday(['r1'])
    toggleRow(0, 0)
    expect(useStore.getState().S.workouts).toHaveLength(0)
    expect(finishAndSave()).toBe(true)
    const S = useStore.getState().S
    expect(S.active).toBeNull()
    expect(S.workouts).toHaveLength(1)
    expect(S.workouts[0].entries[0].id).toBe(BENCH)
    expect(S.workouts[0].entries[0].sets.some(s => s.done)).toBe(true)
    // 没有会话时没有可保存的东西。
    expect(finishAndSave()).toBe(false)
  })

  it('从器械地图记录训练：没有在练就按今天开一堂，动作与日期都对得上', () => {
    expect(recordFromMap([BENCH], '卧推架')).toEqual({ into: 'new', added: 1 })
    expect(active().d).toBe(iso)
    expect(active().entries.map(e => e.id)).toEqual([BENCH])
  })

  it('从器械地图记录训练：已经在练就加进那一堂，已经在里面的动作不重复加', () => {
    startToday(['r1'])
    const before = active().entries.length
    expect(active().entries.some(e => e.id === BENCH)).toBe(true)
    expect(recordFromMap([BENCH], '卧推架')).toEqual({ into: 'active', added: 0 })
    expect(active().entries).toHaveLength(before)
  })
})

describe('添加动作', () => {
  const ROW = '0293'

  it('只是打开选择器：没有选动作就不开练、不开始计时', () => {
    const openSheet = vi.fn()
    useUI.setState({ openSheet })
    pickAndAddExercise()
    expect(openSheet).toHaveBeenCalledTimes(1)
    expect(active()).toBeNull()
  })

  it('选了动作才开今天这堂，并把动作加进去', () => {
    const openSheet = vi.fn()
    useUI.setState({ openSheet })
    pickAndAddExercise()
    const onPick = openSheet.mock.calls[0][0](vi.fn()).props.onPick
    expect(active()).toBeNull()
    expect(onPick({ id: ROW, n: 'dumbbell bent over row' })).toBe(true)
    expect(active().d).toBe(iso)
    expect(active().entries.map(e => e.id)).toEqual([BENCH, ROW])
    // 已经在里面的动作不再加一遍。
    expect(onPick({ id: BENCH, n: 'barbell bent over row' })).toBe(false)
  })

  it('选的就是今天计划里的动作：开今天这堂，不加第二遍', () => {
    const openSheet = vi.fn()
    useUI.setState({ openSheet })
    pickAndAddExercise()
    const onPick = openSheet.mock.calls[0][0](vi.fn()).props.onPick
    expect(onPick({ id: BENCH, n: 'barbell bent over row' })).toBe(true)
    expect(active().entries.map(e => e.id)).toEqual([BENCH])
  })

  it('从器械地图选也一样：点开地图不开练，选了动作才开', () => {
    openMapPickForToday()
    expect(active()).toBeNull()
    expect(peekMapPick().onPick(ROW)).toBe(true)
    expect(active().entries.map(e => e.id)).toEqual([BENCH, ROW])
  })

  it('正在编辑历史记录时拒绝：绝不覆盖那一份', () => {
    useStore.setState({ S: base({ active: { id: 'edit', d: iso, start: Date.now(), entries: [], editingWorkoutId: 'w1' } }) })
    const openSheet = vi.fn()
    useUI.setState({ openSheet })
    pickAndAddExercise()
    const onPick = openSheet.mock.calls[0][0](vi.fn()).props.onPick
    expect(onPick({ id: ROW, n: 'dumbbell bent over row' })).toBe(false)
    expect(active().id).toBe('edit')
    expect(active().entries).toEqual([])
  })
})
