import { describe, expect, it } from 'vitest'
import { personalBests } from './easy-analytics.js'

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
