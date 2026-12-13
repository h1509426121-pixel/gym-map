import { describe, expect, it } from 'vitest'
import { weeklyReport } from './easy-weekly-report.js'

function workout(d, minutes, done = true) {
  const start = Date.parse(d + 'T10:00:00')
  return { d, start, end: minutes ? start + minutes * 60000 : undefined,
    entries: [{ id: '0025', target: { mode: 'reps' }, sets: [{ done, w: 50, r: 5 }] }] }
}

describe('weeklyReport', () => {
  it('groups sessions by day without inventing durations and excludes uncompleted sets', () => {
    const S = { workouts: [workout('2026-12-06', 10), workout('2026-12-06'), workout('2026-12-05', 5, false),
      workout('2026-12-07', 10), workout('2026-11-29', 20)] }
    const { period, previous } = weeklyReport(S, '2026-12-12')
    expect(period).toEqual({ from: '2026-11-30', to: '2026-12-06', days: 1, sessions: 2, sets: 2, volume: 500, timed: 1, duration: 600000 })
    expect(previous.sessions).toBe(1)
  })

  it('compares the same weekdays across years and ignores future workouts', () => {
    const S = { weekStart: 0, workouts: [workout('2027-01-02', 15), workout('2026-12-26', 20)] }
    const { period, previous } = weeklyReport(S, '2027-01-01', true)
    expect(period).toMatchObject({ from: '2026-12-27', to: '2027-01-01', sessions: 0 })
    expect(previous).toMatchObject({ from: '2026-12-20', to: '2026-12-25', sessions: 0 })
  })
})
