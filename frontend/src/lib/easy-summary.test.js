import { describe, expect, it } from 'vitest'
import { recentLifts, recentTraining, recentWorkouts, trainingOverview, workoutsNewestFirst, weekStartISO } from './easy-summary.js'

// 2026-12-12 is a Saturday; with the default Monday start the week begins on 2026-12-07.
const TODAY = '2026-12-12'
const BENCH = '0025'
const SQUAT = '0662'

const entry = (id, sets) => ({ id, target: { mode: 'reps' }, sets })
const workout = (id, d, name, entries, start = 0) => ({ id, d, name, start, end: start + 3600000, entries })

const S = {
  unit: 'kg',
  weekStart: undefined,
  workouts: [
    workout('old', '2026-10-01', '十月训练', [entry(BENCH, [{ w: 50, r: 5, done: true }])]),
    workout('month', '2026-11-20', '十一月训练', [entry(SQUAT, [{ w: 80, r: 5, done: true }])]),
    workout('week', '2026-12-08', '本周训练', [entry(BENCH, [{ w: 60, r: 5, done: true }])]),
    workout('today', '2026-12-12', '今日训练', [
      entry(BENCH, [
        { w: 40, r: 10, done: true, phase: 'warmup' },
        { w: 60, r: 8, done: true },
        { w: 70, r: 8, done: false },
      ]),
      entry(SQUAT, [{ w: 90, r: 5, done: true }]),
    ], 1000),
    workout('today-early', '2026-12-12', '早上的训练', [entry(BENCH, [{ w: 55, r: 5, done: true }])], 100),
  ],
}

describe('workoutsNewestFirst', () => {
  it('sorts by day, then by start time inside a day', () => {
    expect(workoutsNewestFirst(S).map(w => w.id)).toEqual(['today', 'today-early', 'week', 'month', 'old'])
  })

  it('ignores records that are not workouts', () => {
    const broken = { workouts: [null, { id: 'x' }, { id: 'y', d: '2026-12-01' }, ...S.workouts] }
    expect(workoutsNewestFirst(broken).map(w => w.id)).not.toContain('x')
    expect(workoutsNewestFirst(broken).map(w => w.id)).not.toContain('y')
  })

  it('reads an empty or missing log as no workouts', () => {
    expect(workoutsNewestFirst({})).toEqual([])
    expect(workoutsNewestFirst(null)).toEqual([])
  })
})

describe('weekStartISO', () => {
  it('follows the profile week start', () => {
    expect(weekStartISO({ weekStart: undefined }, TODAY)).toBe('2026-12-07')
    expect(weekStartISO({ weekStart: 0 }, TODAY)).toBe('2026-12-06')
  })
})

describe('trainingOverview', () => {
  const o = trainingOverview(S, TODAY)

  it('counts the week, the last 30 days and everything', () => {
    expect(o.total).toBe(5)
    expect(o.weekSessions).toBe(3)
    expect(o.monthSessions).toBe(4)
  })

  it('sums the volume of completed work sets only', () => {
    // today 480 + 450, today-early 275, week 300, month 400; warm-ups and undone sets excluded.
    expect(o.monthVolume).toBe(1905)
  })

  it('names the newest workout', () => {
    expect(o.lastDate).toBe(TODAY)
    expect(o.lastName).toBe('今日训练')
  })

  it('is empty, not zero-filled with dates, for a profile without workouts', () => {
    expect(trainingOverview({ workouts: [] }, TODAY)).toEqual({
      total: 0, weekSessions: 0, monthSessions: 0, monthVolume: 0, lastDate: null, lastName: null,
    })
  })
})

describe('recentTraining', () => {
  it('keeps the full source records for repeat, newest first', () => {
    const rows = recentTraining(S, 2)
    expect(rows.map(w => w.id)).toEqual(['today', 'today-early'])
    expect(rows[0].entries).toBe(S.workouts.find(w => w.id === 'today').entries)
  })

  it('skips records without a completed set instead of offering an empty repeat', () => {
    const empty = workout('empty', '2026-12-13', '空记录', [entry(BENCH, [{ w: 60, r: 8, done: false }])])
    const warmupOnly = workout('warm', '2026-12-11', '只有热身', [entry(BENCH, [{ w: 20, r: 10, done: true, phase: 'warmup' }])])
    const rows = recentTraining({ workouts: [empty, ...S.workouts, warmupOnly] }, 8)
    // 热身也是真实完成的组，可以复制；完全未完成的空训练被排除。
    expect(rows[0].id).toBe('today')
    expect(rows.map(w => w.id)).toContain('warm')
    expect(rows.map(w => w.id)).not.toContain('empty')
  })

  it('honours zero and negative limits without mutating the log', () => {
    expect(recentTraining(S, 0)).toEqual([])
    expect(recentTraining(S, -1)).toEqual([])
    expect(S.workouts.map(w => w.id)).toEqual(['old', 'month', 'week', 'today', 'today-early'])
  })
})

describe('recentWorkouts', () => {
  it('maps the newest workouts to what a row shows', () => {
    expect(recentWorkouts(S, 2)).toEqual([
      { id: 'today', d: TODAY, name: '今日训练', volume: 930, sets: 3, units: 4, exercises: 2 },
      { id: 'today-early', d: TODAY, name: '早上的训练', volume: 275, sets: 1, units: 1, exercises: 1 },
    ])
  })

  it('never returns more rows than the log holds', () => {
    expect(recentWorkouts({ workouts: [] }, 8)).toEqual([])
  })
})

describe('recentLifts', () => {
  const lifts = recentLifts(S, 6)
  const bench = lifts.find(l => l.exId === BENCH)
  const squat = lifts.find(l => l.exId === SQUAT)

  it('reads the latest completed set, not a planned one', () => {
    // 70 × 8 was never done; the best completed set of today's bench is 60 × 8.
    expect(bench.best).toMatchObject({ w: 60, r: 8 })
    expect(bench.date).toBe(TODAY)
  })

  it('compares with the previous session of the same exercise', () => {
    expect(bench.prev).toMatchObject({ w: 55, r: 5 })
    expect(bench.improved).toBe(true)
    expect(squat.prev).toMatchObject({ w: 80, r: 5 })
    expect(squat.improved).toBe(true)
  })

  it('says nothing about progress when an exercise was only trained once', () => {
    const once = recentLifts({ workouts: [workout('a', TODAY, '一次', [entry(BENCH, [{ w: 60, r: 8, done: true }])])] }, 6)
    expect(once).toHaveLength(1)
    expect(once[0].prev).toBeNull()
    expect(once[0].improved).toBeNull()
  })

  it('keeps to the limit and leaves out entries without a completed set', () => {
    const many = { workouts: [1, 2, 3, 4, 5, 6, 7].map(n => workout('w' + n, '2026-12-0' + n, 'W' + n, [entry('ex' + n, [{ w: 10 + n, r: 5, done: true }])])) }
    expect(recentLifts(many, 3)).toHaveLength(3)
    const nothing = { workouts: [workout('a', TODAY, '空', [entry(BENCH, [{ w: 60, r: 8, done: false }])])] }
    expect(recentLifts(nothing, 6)).toEqual([])
  })
})
