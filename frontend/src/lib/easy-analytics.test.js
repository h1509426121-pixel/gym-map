import { describe, expect, it } from 'vitest'
import { yearActivity, strengthTrends, personalBests, muscleVolume, muscleBalance } from './easy-analytics.js'

// 2026-12-12 是周六。
const TODAY = '2026-12-12'
const BENCH = '0025'   // 杠铃卧推 → 胸
const SQUAT = '0770'   // 史密斯深蹲 → 股四头肌
const PULL = '0150'    // 绳索高位下拉 → 背阔肌

const entry = (id, sets) => ({ id, target: { mode: 'reps' }, sets })
const workout = (id, d, entries, start = 0) => ({ id, d, name: id, start, end: start + 3600000, entries })
const done = (w, r) => ({ w, r, done: true })

const S = {
  unit: 'kg',
  workouts: [
    workout('old', '2025-01-01', [entry(BENCH, [done(40, 5)])]),                      // 一年之外
    workout('d1', '2026-12-08', [entry(BENCH, [done(50, 5)])]),
    workout('d2', '2026-12-09', [entry(SQUAT, [done(80, 5)])]),
    workout('d3', '2026-12-10', [entry(BENCH, [done(55, 5)]), entry(SQUAT, [done(85, 5)])]),
    workout('d4', '2026-12-11', [entry(BENCH, [done(60, 5)])]),
    // 30 天窗口之外、60 天之内：只有拉类，练过但这个周期没练
    workout('prev', '2026-11-01', [entry(PULL, [done(50, 10), done(50, 10)])]),
  ],
}

describe('yearActivity', () => {
  it('counts only the last 365 days, with days, minutes and volume', () => {
    const a = yearActivity(S, TODAY)
    expect(a.sessions).toBe(5)
    expect(a.days).toBe(5)
    expect(a.from).toBe('2025-12-13')
    expect(a.to).toBe(TODAY)
    expect(a.minutes).toBe(300)
    expect(a.volume).toBeGreaterThan(0)
  })

  it('reads the longest run and the current one (today not trained yet is not a break)', () => {
    const a = yearActivity(S, TODAY)
    expect(a.longest).toBe(4)      // 12-08 → 12-11
    expect(a.current).toBe(4)
  })

  it('has nothing to say without a log', () => {
    const a = yearActivity({ workouts: [] }, TODAY)
    expect(a).toMatchObject({ sessions: 0, days: 0, longest: 0, current: 0, minutes: 0, volume: 0 })
    expect(yearActivity(null, TODAY).sessions).toBe(0)
  })
})

describe('strengthTrends', () => {
  it('ranks the most-trained exercises and reads the change over the window', () => {
    const t = strengthTrends(S, { limit: 2, days: 180, today: TODAY })
    expect(t.map(x => x.exId)).toEqual([BENCH, SQUAT])
    const bench = t[0]
    expect(bench.sessions).toBe(3)
    expect(bench.points.map(p => p.d)).toEqual(['2026-12-08', '2026-12-10', '2026-12-11'])
    expect(bench.delta).toBeGreaterThan(0)
    expect(bench.improved).toBe(true)
  })

  it('leaves a single record without a verdict', () => {
    const one = { unit: 'kg', workouts: [workout('x', '2026-12-10', [entry(BENCH, [done(60, 5)])])] }
    const [t] = strengthTrends(one, { today: TODAY })
    expect(t.delta).toBeNull()
    expect(t.improved).toBeNull()
  })

  it('ignores what falls outside the window', () => {
    const t = strengthTrends(S, { limit: 5, days: 3, today: TODAY })
    expect(t.flatMap(x => x.points.map(p => p.d))).not.toContain('2026-12-08')
  })
})

describe('personalBests', () => {
  it('gives the best estimate with the set and day it came from, strongest first', () => {
    const list = personalBests(S, { limit: 5, today: TODAY })
    expect(list.map(x => x.exId)).toEqual([SQUAT, BENCH, PULL])
    const bench = list.find(x => x.exId === BENCH)
    expect(bench).toMatchObject({ w: 60, r: 5, d: '2026-12-11', recent: true })
    expect(list[0].est).toBeGreaterThan(bench.est)
  })

  it('marks an old best as not recent', () => {
    const old = { unit: 'kg', workouts: [workout('x', '2026-01-05', [entry(BENCH, [done(100, 3)])])] }
    expect(personalBests(old, { today: TODAY })[0].recent).toBe(false)
  })

  it('is empty without a log', () => {
    expect(personalBests({ workouts: [] }, { today: TODAY })).toEqual([])
  })
})

describe('muscleVolume', () => {
  const mv = muscleVolume(S, { days: 30, today: TODAY })

  it('counts completed work sets only, folded onto the Easy Pro muscles', () => {
    const two = { unit: 'kg', workouts: [workout('x', '2026-12-10', [entry(BENCH, [done(60, 5), done(60, 5)])])] }
    const mixed = { unit: 'kg', workouts: [workout('x', '2026-12-10', [entry(BENCH, [done(60, 5), { w: 70, r: 5, done: false }])])] }
    const both = muscleVolume(two, { days: 30, today: TODAY }).rows.find(r => r.id === 'chest').sets
    const one = muscleVolume(mixed, { days: 30, today: TODAY }).rows.find(r => r.id === 'chest').sets
    expect(both).toBeGreaterThan(0)
    expect(one).toBe(both / 2)
    expect(mv.rows.find(r => r.id === 'chest').sets).toBeGreaterThan(0)
    expect(mv.rows.find(r => r.id === 'quadriceps').sets).toBeGreaterThan(0)
  })

  it('names the muscles trained last period and not this one', () => {
    expect(mv.neglected).toContain('upper-back')
    expect(mv.neglected).not.toContain('chest')
  })

  it('never invents volume for a muscle that was not trained', () => {
    const none = muscleVolume({ workouts: [] }, { days: 30, today: TODAY })
    expect(none.total).toBe(0)
    expect(none.rows.every(r => r.sets === 0)).toBe(true)
    expect(none.low).toEqual([])
    expect(none.high).toEqual([])
  })
})

describe('muscleBalance', () => {
  const sets = n => Array.from({ length: n }, () => done(60, 5))
  const ex = weights => ({ muscleWeights: weights })
  const one = (id, weights, n, d = '2026-12-10') => workout(id, d, [{ id, exercise: ex(weights), sets: sets(n) }])
  const spread = {
    unit: 'kg',
    workouts: [
      workout('b', '2026-12-10', [
        { id: 'x1', exercise: ex({ chest: 1 }), sets: sets(4) },
        { id: 'x2', exercise: ex({ lats: 1 }), sets: sets(4) },
        { id: 'x3', exercise: ex({ quadriceps: 1 }), sets: sets(4) },
        { id: 'x4', exercise: ex({ biceps: 1 }), sets: sets(4) },
      ]),
    ],
  }

  it('says so when the muscles trained sit inside the 5%–35% band', () => {
    const mv = muscleVolume(spread, { days: 30, today: TODAY })
    expect(mv.total).toBe(16)
    expect(muscleBalance(mv)).toEqual({ kind: 'even', enough: true, trained: 4 })
  })

  it('does not call one muscle alone balanced', () => {
    const only = { unit: 'kg', workouts: [one('x1', { chest: 1 }, 12)] }
    const mv = muscleVolume(only, { days: 30, today: TODAY })
    expect(mv.high).toContain('chest')
    expect(muscleBalance(mv).kind).toBe('uneven')
  })

  it('leaves a muscle trained last period and skipped this one as uneven', () => {
    expect(muscleBalance(muscleVolume(S, { days: 30, today: TODAY })).kind).toBe('uneven')
  })

  it('makes no judgement while there is too little to share out', () => {
    const few = { unit: 'kg', workouts: [one('x1', { chest: 1 }, 3)] }
    const mv = muscleVolume(few, { days: 30, today: TODAY })
    expect(mv.total).toBeLessThan(10)
    expect(muscleBalance(mv)).toEqual({ kind: 'thin', enough: false, trained: 1 })
    expect(muscleBalance(null)).toEqual({ kind: 'thin', enough: false, trained: 0 })
  })
})
