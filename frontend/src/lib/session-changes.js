// Applying a few computed changes to the session running on this device (`S.active`), in one store
// update, the way the manual controls change a session. Today the daily check-in's "go lighter"
// is what uses it (lib/daily-form.js): open work sets a little lighter, or one open work set fewer.
// One handler per change type and no default case: a type this file does not know does nothing.
//
// Two rules hold for every handler:
//   - A logged set is never touched. Only rows with `done` false change.
//   - The routine behind the session does not change. These are today's numbers.
//
// A change names its exercise by the index it had when it was computed, plus its id. By the time
// it is applied the session may have moved on (a set ticked, an exercise added on the watch), so
// each change finds its exercise again first and is left out when it cannot: never applied to
// whatever now sits at that index.
import { isWarmupRow, isSideSet, syncSideAggregate, hasCompletedWork } from './workout-model.js'
import { modeOf, barFloor, liveReramp } from './history.js'
import { dropGrid } from './plates.js'
import { snapDown } from './warmup-snap.js'
import { exView, inEntryUnit } from './ex-unit.js'
import { isAssisted } from './exercises.js'

export const CHANGE_TYPES = ['weight', 'sets']

const openWorkIdx = entry => (entry?.sets || []).map((s, i) => (!isWarmupRow(s) && !hasCompletedWork(s) ? i : -1)).filter(i => i >= 0)
const strip = row => {
  const { done, rir, rpe, effort, at, drops, clusters, video, weightOrigin, ...rest } = row || {}
  return { ...rest, done: false }
}

/**
 * The entry a change is about, now: the one at its index when that is still the same exercise,
 * else the only one of that exercise in the session. -1 when neither holds.
 */
function resolveEntry(active, c) {
  const list = active?.entries || []
  if (!Number.isInteger(c?.entry) || !c.exId) return -1
  if (list[c.entry]?.id === c.exId) return c.entry
  const same = list.map((e, i) => (e?.id === c.exId ? i : -1)).filter(i => i >= 0)
  return same.length === 1 ? same[0] : -1
}

const HANDLERS = {
  sets(s, entry, c) {
    const open = openWorkIdx(entry)
    const want = Math.max(0, Math.min(10, c.sets | 0))
    if (want < open.length) {
      const drop = new Set(open.slice(want))
      entry.sets = entry.sets.filter((_, i) => !drop.has(i))
      return
    }
    const work = entry.sets.filter(r => !isWarmupRow(r))
    const last = work[work.length - 1]
    if (!last) return
    for (let n = open.length; n < want; n++) entry.sets.push(isSideSet(last) ? syncSideAggregate({ ...strip(last), sides: { L: strip(last.sides.L), R: strip(last.sides.R) } }) : strip(last))
  },
  weight(s, entry, c) {
    const idx = s.active.entries.indexOf(entry)
    const factor = 1 + c.pct / 100
    // In the exercise's own unit (lib/ex-unit.js), so the rounding lands on its plates.
    inEntryUnit(s, idx, e => {
      const cfg = { ...(e.target || {}), id: e.id }
      const V = exView(s, e.id)
      const grid = dropGrid(V, cfg)
      const floor = barFloor(V, e.id)
      const move = w => (w > 0 ? Math.max(floor, snapDown(w * factor, grid)) : w)
      for (const i of openWorkIdx(e)) {
        const row = e.sets[i]
        e.sets[i] = isSideSet(row)
          ? syncSideAggregate({ ...row, sides: { L: { ...row.sides.L, w: move(row.sides.L.w) }, R: { ...row.sides.R, w: move(row.sides.R.w) } } })
          : { ...row, w: move(row.w) }
      }
      // The open warm-ups follow the new work weight.
      if (modeOf(cfg) === 'reps') e.sets = liveReramp(e.sets, grid, floor, isAssisted(cfg))
    })
  },
}

/**
 * Apply the accepted changes of `p` to the running session in the store draft `s`. Returns the ids
 * applied; a change that can no longer be applied to the session as it is (its exercise cannot be
 * found again, or nothing is left to change) is skipped. All the entries are found before any is
 * changed. The marker (`s.active.cur`) stays on the exercise you were on.
 */
export function applySessionChanges(s, p, acceptedIds) {
  if (!s?.active || s.active.editingWorkoutId) return { applied: [] }
  if (p?.activeId && p.activeId !== s.active.id) return { applied: [] }
  const accepted = new Set(acceptedIds || [])
  const jobs = (p?.changes || []).filter(c => accepted.has(c.id) && CHANGE_TYPES.includes(c.type))
    .map(c => {
      const at = resolveEntry(s.active, c)
      const entry = at >= 0 ? s.active.entries[at] : null
      return { c, entry: entry && openWorkIdx(entry).length ? entry : null }
    })
  const wasIdx = Number.isInteger(s.active.cur) ? s.active.cur : 0
  const was = s.active.entries[wasIdx] || null
  const applied = []
  for (const { c, entry } of jobs) {
    if (!entry) continue
    HANDLERS[c.type](s, entry, c)
    applied.push(c.id)
  }
  // The exercise you were on stays the one you are on.
  const at = was ? s.active.entries.indexOf(was) : -1
  s.active.cur = at >= 0 ? at : Math.max(0, Math.min(wasIdx, s.active.entries.length - 1))
  return { applied }
}
