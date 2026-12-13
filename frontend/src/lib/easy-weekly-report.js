import { isoOf, todayISO } from './format.js'
import { setsDone, workoutDay, workoutDuration, workoutVolume } from './history.js'
import { weekStartISO } from './easy-summary.js'

function shift(iso, days) {
  const d = new Date(iso + 'T12:00:00')
  d.setDate(d.getDate() + days)
  return isoOf(d)
}

// 默认总结完整的上一周。本周只和上周相同的星期范围比较，避免把半周当成整周。
export function weeklyReport(S, today = todayISO(), current = false) {
  const start = weekStartISO(S, today)
  const from = current ? start : shift(start, -7)
  const to = current ? today : shift(start, -1)
  function summarize(first, last) {
    const dates = new Set()
    let sets = 0, sessions = 0, timed = 0, duration = 0, volume = 0
    for (const w of S?.workouts || []) {
      if (!Array.isArray(w?.entries)) continue
      const d = workoutDay(w)
      if (!d || d < first || d > last) continue
      const completed = setsDone(w)
      if (!completed) continue
      dates.add(d)
      sessions++
      sets += completed
      volume += workoutVolume(w)
      const ms = workoutDuration(w)
      if (ms > 0) {
        timed++
        duration += ms
      }
    }
    return { from: first, to: last, days: dates.size, sessions, sets, timed, duration, volume: Math.round(volume) }
  }
  return { period: summarize(from, to), previous: summarize(shift(from, -7), shift(to, -7)) }
}
