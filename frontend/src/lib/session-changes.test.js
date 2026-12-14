// Changes computed for the session in progress, applied to S.active (lib/session-changes.js):
// open work sets lighter or fewer, never a logged set, never the routine behind the session.
import { describe, it, expect } from 'vitest'
import { applySessionChanges } from './session-changes.js'
import { isWarmupRow } from './workout-model.js'

const BENCH = '0025', CURL = '0294', SQUAT = '0043'
const row = (w, r, done = false, extra = {}) => ({ w, r, done, ...extra })
const warm = (w, r, done = false) => ({ w, r, done, phase: 'warmup', warmup: true })
const session = () => ({
  unit: 'kg', exWeights: {}, workouts: [], week: {}, dayPlan: {},
  routines: [{ id: 'push', name: 'Push', ex: [{ id: BENCH, sets: 3, reps: 5, weight: 80 }, { id: CURL, sets: 3, reps: 10, weight: 14 }, { id: SQUAT, sets: 3, reps: 5, weight: 100 }] }],
  active: {
    id: 'act-1', d: '2026-10-29', cur: 0, entries: [
      { id: BENCH, rid: 'push', target: { sets: 3, reps: 5, weight: 80 }, sets: [warm(40, 5, true), row(80, 5, true), row(80, 5), row(80, 5)] },
      { id: CURL, rid: 'push', target: { sets: 3, reps: 10, weight: 14 }, sets: [row(14, 10), row(14, 10), row(14, 10)] },
      { id: SQUAT, rid: 'push', target: { sets: 3, reps: 5, weight: 100 }, sets: [row(100, 5), row(100, 5), row(100, 5)] },
    ],
  },
})
const changes = list => ({ changes: list.map((c, i) => ({ id: 'a' + i, ...c })) })
const ids = p => p.changes.map(c => c.id)

describe('applying changes to the workout in progress', () => {
  it('belongs to the session it was computed for, and only that one', () => {
    const S = session()
    const p = { ...changes([{ type: 'sets', entry: 1, exId: CURL, sets: 2 }]), activeId: 'act-1' }
    expect(applySessionChanges(S, p, ids(p)).applied).toEqual(['a0'])
    expect(applySessionChanges({ ...S, active: { ...S.active, id: 'other' } }, p, ids(p)).applied).toEqual([])
    expect(applySessionChanges({ ...S, active: null }, p, ids(p)).applied).toEqual([])
    // The editor of a saved workout is not the session in progress.
    expect(applySessionChanges({ ...S, active: { ...S.active, editingWorkoutId: 'w1' } }, p, ids(p)).applied).toEqual([])
  })

  it('a weight cut lands on the open sets only, rounded down to the step, warm-ups re-aimed', () => {
    const S = session()
    S.active.entries[0].sets.splice(1, 0, warm(60, 3))   // an open warm-up after a logged one
    const p = changes([{ type: 'weight', entry: 0, exId: BENCH, pct: -20 }])
    expect(applySessionChanges(S, p, ids(p)).applied).toEqual(['a0'])
    const sets = S.active.entries[0].sets
    expect(sets.filter(r => !isWarmupRow(r)).map(r => r.w)).toEqual([80, 62.5, 62.5])   // 64 → 62.5; the logged 80 stays
    expect(sets[0].w).toBe(40)
    expect(sets[1].w).toBeLessThan(62.5)
  })

  it('sets: fewer drops the trailing open sets, more copies the last one fresh', () => {
    const S = session()
    const p = changes([{ type: 'sets', entry: 0, exId: BENCH, sets: 1 }, { type: 'sets', entry: 1, exId: CURL, sets: 4 }])
    applySessionChanges(S, p, ids(p))
    expect(S.active.entries[0].sets.filter(r => !isWarmupRow(r)).map(r => r.done)).toEqual([true, false])
    expect(S.active.entries[1].sets).toHaveLength(4)
    expect(S.active.entries[1].sets[3]).toEqual({ w: 14, r: 10, done: false })
  })

  it('the routine keeps its own numbers', () => {
    const S = session()
    const p = changes([{ type: 'sets', entry: 1, exId: CURL, sets: 1 }, { type: 'weight', entry: 2, exId: SQUAT, pct: -10 }])
    applySessionChanges(S, p, ids(p))
    expect(S.routines[0].ex.map(e => [e.sets, e.reps, e.weight])).toEqual([[3, 5, 80], [3, 10, 14], [3, 5, 100]])
  })

  it('is left out instead of landing on the wrong exercise when the session moved on', () => {
    const S = session()
    const p = changes([{ type: 'sets', entry: 1, exId: CURL, sets: 1 }, { type: 'weight', entry: 2, exId: SQUAT, pct: -10 }])
    S.active.entries.splice(0, 1)                                    // bench removed on the watch
    S.active.entries[1].sets.forEach(r => { r.done = true })          // squats finished meanwhile
    expect(applySessionChanges(S, p, ids(p)).applied).toEqual(['a0'])  // curl found again by id, squat left alone
    expect(S.active.entries[1].sets.every(r => r.done && r.w === 100)).toBe(true)
  })

  it('a change with an index but no id to check it by is never applied', () => {
    const S = session()
    const p = changes([{ type: 'sets', entry: 2, sets: 1 }])
    expect(applySessionChanges(S, p, ids(p)).applied).toEqual([])
    expect(S.active.entries[2].sets).toHaveLength(3)
  })

  it('a type it does not know does nothing, and only what was accepted is applied', () => {
    const S = session()
    const p = changes([{ type: 'sets', entry: 1, exId: CURL, sets: 1 }, { type: 'reps', entry: 2, exId: SQUAT, reps: 6 }])
    expect(applySessionChanges(S, p, ['a1']).applied).toEqual([])
    expect(applySessionChanges(S, p, ['a0', 'a1']).applied).toEqual(['a0'])
    expect(S.active.entries[1].sets).toHaveLength(1)
    expect(S.active.entries[2].sets.map(r => r.r)).toEqual([5, 5, 5])
  })

  it('the exercise you were on stays the one you are on', () => {
    const S = session()
    S.active.cur = 1
    const p = changes([{ type: 'sets', entry: 0, exId: BENCH, sets: 1 }])
    applySessionChanges(S, p, ids(p))
    expect(S.active.cur).toBe(1)
  })
})
