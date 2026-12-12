// 刺激来源 — which exercises loaded an Easy Pro muscle, and when.
//
// The recovery page's estimate (lib/recovery.js, folded by lib/easy-muscles.js) says how tired a
// muscle is; a person reading it also wants to know what made it tired. This reads the same
// history and answers that, without touching the model: an exercise counts as a source for a
// muscle when openGym credits that muscle's slugs to it (lib/muscles.js), and only completed
// work sets count (warm-ups do not).

import { EXIDX } from './exercises.js'
import { musclesOf } from './muscles.js'
import { isWarmupRow } from './workout-model.js'
import { workoutAt } from './history.js'
import { exerciseNameFor } from './i18n-core.js'
import { EASY_MUSCLES } from './easy-muscles.js'

export const STIMULUS_WINDOW_DAYS = 14
const MAX_SOURCES = 3

/**
 * @param {Array<object>} workouts Workout history, as `S.workouts`.
 * @param {number} now Current time in ms; injected to keep this deterministic.
 * @param {{days?: number}} [opts] How far back to look.
 * @returns {Record<string, Array<{id: string, name: string, sets: number, sessions: number, at: number}>>}
 *   The most recent sources per Easy Pro muscle id (at most three, newest first).
 */
export function easyStimulusSources(workouts, now = Date.now(), { days = STIMULUS_WINDOW_DAYS } = {}) {
  const cutoff = now - days * 86400000
  const byMuscle = Object.fromEntries(EASY_MUSCLES.map(m => [m.id, new Map()]))
  for (const workout of workouts || []) {
    const at = workoutAt(workout)
    if (!Number.isFinite(at) || at < cutoff || at > now) continue
    for (const entry of workout.entries || []) {
      const done = (entry.sets || []).filter(s => s?.done === true && !isWarmupRow(s)).length
      if (!done) continue
      // A history entry can carry its own snapshot of the exercise (a custom one, an import);
      // the catalogue's row wins when there is one, as everywhere else (lib/recovery.js).
      const ex = EXIDX[entry.id] || entry
      const weights = musclesOf(ex)
      for (const muscle of EASY_MUSCLES) {
        if (!Object.keys(muscle.slugs).some(slug => (weights[slug] || 0) > 0)) continue
        const sources = byMuscle[muscle.id]
        const source = sources.get(entry.id) || { id: entry.id, name: exerciseNameFor(ex), sets: 0, sessions: 0, at: 0 }
        source.sets += done
        source.sessions += 1
        source.at = Math.max(source.at, at)
        sources.set(entry.id, source)
      }
    }
  }
  const out = {}
  for (const muscle of EASY_MUSCLES) {
    out[muscle.id] = [...byMuscle[muscle.id].values()].sort((a, b) => b.at - a.at || b.sets - a.sets).slice(0, MAX_SOURCES)
  }
  return out
}
