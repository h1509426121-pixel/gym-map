import { describe, expect, it } from 'vitest'
import { recentSummary, progressHighlights, todayHealth, dataStatus, focusOf, recoveryBrief, weekPlan, activitySummary } from './easy-surface.js'

// 2026-12-12 是周六。
const TODAY = '2026-12-12'
const NOW = Date.parse('2026-12-12T12:00:00Z')
const BENCH = '0025'   // 杠铃卧推 → 胸
const SQUAT = '0770'   // 史密斯深蹲 → 股四头肌
const PULL = '0150'    // 绳索高位下拉 → 背阔肌

const entry = (id, sets) => ({ id, target: { mode: 'reps' }, sets })
const workout = (id, d, entries, start = 0) => ({ id, d, name: id, start, end: start + 3600000, entries })
const done = (w, r) => ({ w, r, done: true })

const S = {
  unit: 'kg',
  workouts: [
    workout('d1', '2026-12-08', [entry(BENCH, [done(50, 5)])]),
    workout('d2', '2026-12-09', [entry(SQUAT, [done(80, 5)])]),
    workout('d3', '2026-12-10', [entry(BENCH, [done(55, 5)]), entry(SQUAT, [done(85, 5)])]),
    workout('d4', '2026-12-11', [entry(BENCH, [done(60, 5)])]),
    workout('prev', '2026-11-01', [entry(PULL, [done(50, 10), done(50, 10)])]),   // 30 天窗口外
  ],
}

describe('recentSummary', () => {
  it('reads days, sessions, sets, exercises and the weekly average of the window', () => {
    const r = recentSummary(S, { days: 30, today: TODAY })
    expect(r).toMatchObject({ window: 30, from: '2026-11-13', to: TODAY, sessions: 4, days: 4, sets: 5, exercises: 2 })
    expect(r.perWeek).toBe(0.9)
    expect(r.volume).toBeGreaterThan(0)
  })

  it('names the newest session and what it trained', () => {
    const r = recentSummary(S, { days: 30, today: TODAY })
    expect(r.lastDate).toBe('2026-12-11')
    // 卧推也带三角肌前束，排序由动作库里的肌群权重决定，这里只要求胸在主要部位里。
    expect(r.lastFocus.map(f => f.id)).toContain('chest')
    expect(r.lastFocus.length).toBeLessThanOrEqual(2)
  })

  it('counts two sessions on one day as one training day', () => {
    const two = { unit: 'kg', workouts: [workout('a', '2026-12-10', [entry(BENCH, [done(50, 5)])]), workout('b', '2026-12-10', [entry(SQUAT, [done(80, 5)])])] }
    const r = recentSummary(two, { days: 30, today: TODAY })
    expect(r).toMatchObject({ sessions: 2, days: 1, sets: 2, exercises: 2 })
  })

  it('says nothing rather than zero-filling an empty log', () => {
    const r = recentSummary({ workouts: [] }, { days: 30, today: TODAY })
    expect(r).toMatchObject({ sessions: 0, days: 0, sets: 0, exercises: 0, perWeek: 0, lastDate: null, lastFocus: [] })
    expect(recentSummary(null, { today: TODAY }).sessions).toBe(0)
  })
})

describe('focusOf', () => {
  it('has no focus without a session', () => {
    expect(focusOf(null)).toEqual([])
  })
  it('reads the muscles actually loaded', () => {
    expect(focusOf(S.workouts[2]).map(f => f.id)).toContain('chest')
    expect(focusOf(S.workouts[2]).every(f => typeof f.name === 'string' && f.name)).toBe(true)
  })
})

describe('progressHighlights', () => {
  it('lists only real progress, biggest first', () => {
    const out = progressHighlights(S, { limit: 3, today: TODAY })
    expect(out.map(x => x.exId).sort()).toEqual([BENCH, SQUAT].sort())
    expect(out[0].delta).toBeGreaterThanOrEqual(out[1].delta)
    const bench = out.find(x => x.exId === BENCH)
    expect(bench.from).toMatchObject({ d: '2026-12-10', w: 55, r: 5 })
    expect(bench.to).toMatchObject({ d: '2026-12-11', w: 60, r: 5 })
    expect(bench.delta).toBeGreaterThan(0)
    expect(bench.pct).toBeGreaterThan(0)
  })

  it('leaves out a single record and a set-back', () => {
    const one = { unit: 'kg', workouts: [workout('x', '2026-12-10', [entry(BENCH, [done(60, 5)])])] }
    expect(progressHighlights(one, { today: TODAY })).toEqual([])
    const down = {
      unit: 'kg',
      workouts: [
        workout('a', '2026-12-09', [entry(BENCH, [done(60, 5)])]),
        workout('b', '2026-12-11', [entry(BENCH, [done(55, 5)])]),
      ],
    }
    expect(progressHighlights(down, { today: TODAY })).toEqual([])
  })

  it('ignores what falls outside the window', () => {
    // 只剩 12-11 一天：卧推在窗口里只有一次记录，没有可比对象。
    expect(progressHighlights(S, { limit: 5, days: 2, today: TODAY })).toEqual([])
  })

  it('honours the limit', () => {
    expect(progressHighlights(S, { limit: 1, today: TODAY })).toHaveLength(1)
  })
})

describe('todayHealth', () => {
  const withDevice = () => ({
    unit: 'kg',
    workouts: S.workouts,
    bodyweight: [{ d: '2026-12-10', w: 70.4, src: 'xiaomi_scale' }],
    measurements: [{
      d: '2026-12-10', bodyFat: 18.2,
      other: [{ id: 'xm-sleep-min', value: 430 }, { id: 'xm-resting-hr', value: 54 }, { id: 'xm-sleep-score', value: 81 }],
    }],
    xiaomiReadings: { '2026-12-10': { source: 'xiaomi_scale', device: '米家八电极体脂秤 S800' } },
    xiaomiDaily: { '2026-12-10': { source: 'xiaomi_band', device: '小米手环 11' } },
  })

  it('uses a newer manual sleep entry but keeps same-day device priority', () => {
    const state = { ...withDevice(), healthDays: { [TODAY]: { sleep: 5 }, '2026-12-10': { sleep: 4 } } }
    expect(todayHealth(state, { today: TODAY, now: NOW }).sleep).toMatchObject({ minutes: 300, source: 'manual' })
    expect(todayHealth(state, { today: '2026-12-10', now: NOW }).sleep).toMatchObject({ minutes: 430, source: 'device' })
  })

  it('reads the device values with their day', () => {
    const h = todayHealth(withDevice(), { today: TODAY, now: NOW })
    expect(h.sleep).toMatchObject({ minutes: 430, d: '2026-12-10', source: 'device' })
    expect(h.restingHr).toMatchObject({ bpm: 54, d: '2026-12-10' })
    expect(h.sleepScore).toMatchObject({ v: 81, d: '2026-12-10' })
    expect(h.weight).toMatchObject({ w: 70.4, d: '2026-12-10' })
    expect(h.bodyFat).toMatchObject({ v: 18.2, d: '2026-12-10' })
  })

  it('falls back to what the person typed, and says so', () => {
    const manual = { unit: 'kg', workouts: [], healthDays: { [TODAY]: { sleep: 7.5, water: 500 } } }
    const h = todayHealth(manual, { today: TODAY, now: NOW })
    expect(h.sleep).toMatchObject({ minutes: 450, d: TODAY, source: 'manual' })
    expect(h.restingHr).toBeNull()
  })

  it('leaves everything null when nothing was ever recorded', () => {
    const h = todayHealth({ unit: 'kg', workouts: [] }, { today: TODAY, now: NOW })
    expect(h.sleep).toBeNull()
    expect(h.restingHr).toBeNull()
    expect(h.weight).toBeNull()
    expect(h.bodyFat).toBeNull()
    expect(h.load).toMatchObject({ sessions: 0, sets: 0, volume: 0, todaySessions: 0 })
  })

  it('reads the last seven days of training load', () => {
    const h = todayHealth(S, { today: TODAY, now: NOW })
    expect(h.load).toMatchObject({ from: '2026-12-06', to: TODAY, sessions: 4, sets: 5, todaySessions: 0 })
  })

  it('never shows a reading dated after today', () => {
    const future = {
      unit: 'kg',
      workouts: S.workouts,
      bodyweight: [{ d: '2026-12-10', w: 70.4 }, { d: '2026-12-13', w: 99 }],
      measurements: [
        { d: '2026-12-10', bodyFat: 18.2 },
        { d: '2026-12-13', bodyFat: 40, other: [{ id: 'xm-sleep-min', value: 600 }] },
      ],
      xiaomiReadings: { '2026-12-13': { source: 'xiaomi_scale' } },
    }
    const h = todayHealth(future, { today: TODAY, now: NOW })
    expect(h.weight).toMatchObject({ w: 70.4, d: '2026-12-10' })
    expect(h.bodyFat).toMatchObject({ v: 18.2, d: '2026-12-10' })
    expect(h.sleep).toBeNull()
    // 最近训练也只认今天之前的
    expect(dataStatus(future, { today: TODAY }).lastDate).toBe('2026-12-11')
  })
})

describe('recoveryBrief', () => {
  it('reads every muscle as unknown without a log', () => {
    const r = recoveryBrief({ unit: 'kg', workouts: [] }, NOW)
    expect(r.unknown).toBe(16)
    expect(r.known).toBe(0)
    expect(r.rest).toEqual([])
  })
  it('sees the recent sessions', () => {
    // 恢复模型按真实时间戳衰减，所以这里给一天前的训练。
    const yesterday = NOW - 86400000
    const recent = { unit: 'kg', workouts: [workout('r1', '2026-12-11', [entry(BENCH, [done(100, 5), done(100, 5), done(100, 5)])], yesterday)] }
    const r = recoveryBrief(recent, NOW)
    expect(r.known).toBeGreaterThan(0)
    expect(r.rest.length + r.recovering.length + r.ready).toBe(r.known)
    expect(r.known + r.unknown).toBe(16)
  })
})

describe('dataStatus', () => {
  it('counts the record, the days and what is waiting', () => {
    const st = dataStatus({
      ...S,
      bodyweight: [{ d: '2026-12-10', w: 70.4 }],
      healthDays: { '2026-12-11': { water: 500 }, '2026-12-10': { gone: true, _ts: 1 } },
      trash: { t1: { record: { id: 'x' }, _ts: 2 } },
      conflicts: { c1: { record: { id: 'y' }, _ts: 3 }, c2: { record: null, _ts: 4 } },
    })
    expect(st).toMatchObject({ sessions: 5, sets: 7, exercises: 3, lastDate: '2026-12-11', weightDays: 1, healthDays: 1, trash: 1, conflicts: 1 })
  })

  it('is empty, not zero-filled with fake data, for a fresh copy', () => {
    expect(dataStatus({ workouts: [] })).toMatchObject({ sessions: 0, sets: 0, exercises: 0, lastDate: null, devices: 0, trash: 0, conflicts: 0 })
  })
})

describe('weekPlan', () => {
  const routines = [{ id: 'r1', name: '推' }, { id: 'r2', name: '拉' }]

  it('says there is no plan instead of showing 0 / 0', () => {
    expect(weekPlan({ workouts: [], routines: [], week: {} }, { today: TODAY })).toEqual({ planned: 0, done: 0, hasPlan: false, left: 0 })
    expect(weekPlan({}, { today: TODAY })).toEqual({ planned: 0, done: 0, hasPlan: false, left: 0 })
  })

  it('counts planned weekdays and this week\'s finished workouts', () => {
    // 2026-12-12 是周六，本周（周一起）是 12-07 … 12-13；周二排了「推」，周四排了「拉」。
    const S2 = {
      ...S,
      routines,
      week: { 2: ['r1'], 4: ['r2'] },
      workouts: [workout('a', '2026-12-08', [entry(BENCH, [done(50, 5)])])],
    }
    expect(weekPlan(S2, { today: TODAY })).toEqual({ planned: 2, done: 1, hasPlan: true, left: 1 })
  })

  it('a weekday pointing at a routine that no longer exists is not a planned day', () => {
    const S2 = { ...S, routines, week: { 2: ['gone'], 4: ['r2'] }, workouts: [] }
    expect(weekPlan(S2, { today: TODAY })).toEqual({ planned: 1, done: 0, hasPlan: true, left: 1 })
  })

  it('never reports a negative remainder when more was trained than planned', () => {
    const S2 = {
      ...S,
      routines,
      week: { 2: ['r1'] },
      workouts: [
        workout('a', '2026-12-08', [entry(BENCH, [done(50, 5)])]),
        workout('b', '2026-12-09', [entry(SQUAT, [done(80, 5)])]),
      ],
    }
    expect(weekPlan(S2, { today: TODAY })).toEqual({ planned: 1, done: 2, hasPlan: true, left: 0 })
  })
})

describe('activitySummary', () => {
  const act = (d, sport, min, km) => ({ d, sport, min, src: 'manual', ...(km ? { km } : {}) })

  it('is empty, not zero-filled, without activities', () => {
    expect(activitySummary({ workouts: [] }, { today: TODAY }))
      .toMatchObject({ sessions: 0, days: 0, minutes: 0, km: 0, rows: [], lastDate: null, lastSport: null })
  })

  it('counts sessions, days, minutes, distance and the per-sport split', () => {
    const S2 = {
      ...S,
      activities: {
        a1: act('2026-12-11', 'run', 30, 5.25),
        a2: act('2026-12-11', 'run', 20, 3),
        a3: act('2026-12-09', 'yoga', 45),
      },
    }
    const r = activitySummary(S2, { today: TODAY })
    expect(r).toMatchObject({ sessions: 3, days: 2, minutes: 95, km: 8.25, lastDate: '2026-12-11', lastSport: 'Run' })
    expect(r.rows.map(x => [x.sport, x.sessions, x.minutes])).toEqual([['run', 2, 50], ['yoga', 1, 45]])
  })

  it('leaves out days outside the window, future days and broken entries', () => {
    const S2 = {
      ...S,
      activities: {
        old: act('2026-10-01', 'run', 60),
        future: act('2026-12-20', 'run', 60),
        broken: { d: '2026-12-10', sport: 'run', min: 0 },
        good: act('2026-12-10', 'ride', 40),
      },
    }
    expect(activitySummary(S2, { today: TODAY })).toMatchObject({ sessions: 1, days: 1, minutes: 40, lastDate: '2026-12-10' })
  })
})
