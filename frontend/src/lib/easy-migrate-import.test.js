// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest'
import {
  IMPORT_LOG_KEY, IMPORT_LOG_MAX, appendImportLog, applyMigratedState, readImportLog, removeImportLog, revertMigratedImport,
} from './easy-migrate-import.js'

// migrateProfile 的结果形状（lib/easy-migrate.js）：训练按天、动作条目带组行；身体指标已规范化。
const migrated = (over = {}) => ({
  unit: 'kg',
  workouts: [{
    id: 'mig-p1-2026-12-01', d: '2026-12-01', start: 1, end: 1, name: '', routineIds: [],
    entries: [
      { id: '0025', target: { mode: 'reps' }, sets: [{ w: 60, r: 8, done: true, sid: 's1' }] },
      { id: '0292', target: { mode: 'reps', side: true, dbLoad: 'each' }, sets: [{ sid: 's2', sides: { L: { w: 20, r: 10, done: true }, R: { w: 20, r: 10, done: true } } }] },
    ],
  }],
  bodyweight: [{ d: '2026-12-01', w: 70.4, t: 0 }],
  measurements: [{ d: '2026-12-01', bodyFat: 18.2, waist: 80, chest: null, hips: null, other: [{ id: 'xm-skeletal-muscle', name: '骨骼肌量', value: 31.2, unit: 'kg' }] }],
  customMeasurements: [{ id: 'xm-skeletal-muscle', name: '骨骼肌量', unit: 'kg', enabled: true }],
  routines: [{ id: 'mig-p1-plan-1', name: '上肢A', ex: [{ id: '0025', sets: 3, mode: 'reps', reps: 12 }] }],
  week: { 1: ['mig-p1-plan-1'] },
  healthDays: { '2026-12-01': { water: 1500, _ts: 5 } },
  healthGoal: { type: 'cut' },
  ...over,
})
const base = (over = {}) => ({
  unit: 'kg',
  workouts: [{ id: 'w1', d: '2026-11-30', entries: [] }],
  bodyweight: [{ d: '2026-11-30', w: 71, t: 9 }],
  measurements: [], customMeasurements: [],
  routines: [{ id: 'r1', name: '我的计划', ex: [] }],
  week: { 1: ['r1'] },
  healthDays: {}, healthGoal: null,
  ...over,
})

describe('applyMigratedState', () => {
  it('adds what is new, leaves what exists alone, and never changes the state it was given', () => {
    const S = base()
    const before = JSON.stringify(S)
    const { patch, added, skipped } = applyMigratedState(S, migrated(), { now: 7 })
    expect(JSON.stringify(S)).toBe(before)
    expect(patch.workouts.map(w => w.id)).toEqual(['w1', 'mig-p1-2026-12-01'])
    expect(patch.bodyweight.map(e => e.d)).toEqual(['2026-11-30', '2026-12-01'])
    expect(patch.measurements.map(e => e.d)).toEqual(['2026-12-01'])
    expect(patch.measurements[0].other[0]).toMatchObject({ id: 'xm-skeletal-muscle', value: 31.2 })
    expect(patch.customMeasurements.map(c => c.id)).toEqual(['xm-skeletal-muscle'])
    expect(patch.routines.map(r => r.id)).toEqual(['r1', 'mig-p1-plan-1'])
    // 周一已经排了计划：不动。
    expect(patch.week).toBeUndefined()
    expect(patch.healthDays['2026-12-01']).toEqual({ water: 1500, _ts: 5 })
    expect(patch.healthGoal).toEqual({ type: 'cut' })
    expect(added).toEqual({
      workoutIds: ['mig-p1-2026-12-01'], routineIds: ['mig-p1-plan-1'], bodyweightDays: ['2026-12-01'],
      measurementDays: ['2026-12-01'], healthDays: ['2026-12-01'], weekDays: [], customMeasurements: ['xm-skeletal-muscle'], healthGoal: true,
    })
    expect(skipped).toEqual({ workouts: 0, routines: 0, bodyweight: 0, measurements: 0, healthDays: 0, planDays: 1 })
  })

  it('adds nothing the second time the same file is imported', () => {
    const first = applyMigratedState(base(), migrated())
    const second = applyMigratedState({ ...base(), ...first.patch }, migrated())
    expect(second.patch).toEqual({})
    expect(second.added.workoutIds).toEqual([])
    expect(second.added.healthGoal).toBe(false)
    expect(second.skipped).toMatchObject({ workouts: 1, routines: 1, bodyweight: 1, measurements: 1, healthDays: 1 })
  })

  it('fills a day of the week that is empty', () => {
    const { patch, added, skipped } = applyMigratedState(base({ week: {} }), migrated())
    expect(patch.week).toEqual({ 1: ['mig-p1-plan-1'] })
    expect(added.weekDays).toEqual([{ day: '1', ids: ['mig-p1-plan-1'] }])
    expect(skipped.planDays).toBe(0)
  })

  it('never overwrites a day that already has a weigh-in, a check-in or a health record', () => {
    const S = base({
      bodyweight: [{ d: '2026-12-01', w: 72, t: 9 }],
      measurements: [{ d: '2026-12-01', t: 9, bodyFat: 20, waist: null, chest: null, hips: null, other: [] }],
      healthDays: { '2026-12-01': { water: 100, _ts: 1 } },
      healthGoal: { type: 'gain' },
    })
    const { patch, skipped } = applyMigratedState(S, migrated())
    expect(patch.bodyweight).toBeUndefined()
    expect(patch.measurements).toBeUndefined()
    expect(patch.healthDays).toBeUndefined()
    expect(patch.healthGoal).toBeUndefined()
    expect(skipped).toMatchObject({ bodyweight: 1, measurements: 1, healthDays: 1 })
  })

  it('converts the imported weights when the profile is in pounds', () => {
    const { patch } = applyMigratedState(base({ unit: 'lb' }), migrated())
    const [press, row] = patch.workouts[1].entries
    expect(press.sets[0].w).toBe(132.3)           // 60 kg
    expect(row.sets[0].sides.L.w).toBe(44.1)      // 20 kg，左右两侧各自换算
    expect(row.sets[0].r).toBe(20)
    expect(patch.bodyweight[1].w).toBe(155.2)      // 70.4 kg
  })

  it('counts the days with a record, not the deleted ones it kept deleted', () => {
    const { added, counts } = applyMigratedState(base(), migrated({ healthDays: { '2026-12-01': { water: 1500, _ts: 5 }, '2026-12-02': { gone: true, _ts: 5 } } }))
    expect(added.healthDays).toEqual(['2026-12-01', '2026-12-02'])
    expect(counts).toEqual({ workouts: 1, routines: 1, bodyweight: 1, measurements: 1, planDays: 0, healthDays: 1 })
  })

  it('reads a broken or empty migration result without throwing', () => {
    expect(applyMigratedState(base(), null).patch).toEqual({})
    expect(applyMigratedState(base(), { workouts: 'x', week: 3, healthDays: null }).patch).toEqual({})
    expect(applyMigratedState({}, migrated()).patch.workouts).toHaveLength(1)
  })
})

describe('revertMigratedImport', () => {
  it('puts the state back exactly as it was', () => {
    const S = base()
    const first = applyMigratedState(S, migrated())
    const merged = { ...S, ...first.patch }
    const { patch, removed } = revertMigratedImport(merged, first.added)
    expect({ ...merged, ...patch }).toEqual(S)
    expect(removed).toEqual({ workouts: 1, routines: 1, bodyweight: 1, measurements: 1, healthDays: 1, planDays: 0 })
  })

  it('takes only the imported plan out of a day that has another one since', () => {
    const S = base({ week: {} })
    const first = applyMigratedState(S, migrated())
    const merged = { ...S, ...first.patch, week: { 1: ['mig-p1-plan-1', 'r2'] } }
    const { patch, removed } = revertMigratedImport(merged, first.added)
    expect(patch.week).toEqual({ 1: ['r2'] })
    expect(removed.planDays).toBe(1)
  })

  it('keeps a custom measurement field another record still uses', () => {
    const S = base()
    const first = applyMigratedState(S, migrated())
    const mine = { d: '2026-11-20', t: 1, bodyFat: null, waist: null, chest: null, hips: null, other: [{ id: 'xm-skeletal-muscle', name: '骨骼肌量', value: 30, unit: 'kg' }] }
    const merged = { ...S, ...first.patch, measurements: [mine, ...first.patch.measurements] }
    const { patch } = revertMigratedImport(merged, first.added)
    expect(patch.measurements).toEqual([mine])
    expect(patch.customMeasurements).toBeUndefined()
  })

  it('does nothing for a record it cannot read', () => {
    expect(revertMigratedImport(base(), null)).toEqual({ patch: {}, removed: { workouts: 0, routines: 0, bodyweight: 0, measurements: 0, healthDays: 0, planDays: 0 } })
    expect(revertMigratedImport(base(), { workoutIds: 'x' }).patch).toEqual({})
  })
})

describe('导入记录', () => {
  beforeEach(() => localStorage.clear())
  it('keeps the newest few imports on this device', () => {
    expect(readImportLog()).toEqual([])
    for (let i = 0; i < IMPORT_LOG_MAX + 2; i += 1) appendImportLog({ id: 'i' + i, at: i })
    const log = readImportLog()
    expect(log).toHaveLength(IMPORT_LOG_MAX)
    expect(log[0].id).toBe('i' + (IMPORT_LOG_MAX + 1))
    expect(removeImportLog(log[1].id).map(e => e.id)).not.toContain(log[1].id)
    localStorage.setItem(IMPORT_LOG_KEY, '{"nope"')
    expect(readImportLog()).toEqual([])
  })
})
