// The live session's one set of operations (the openGym training engine).
//
// Everything that changes the workout in progress — ticking a set, typing a weight, adding or
// removing a set or an exercise, starting a hold, starting and finishing the session — lives
// here and nowhere else. The full workout page (views/Workout.jsx) and the training home
// (views/EasyTraining.jsx) both call these, so a set logged from either place is the same
// write, with the same rest, the same record, the same completion flow and the same save.
//
// Nothing here renders. State is read fresh from the stores on every call, so a sheet that
// outlived its rows, a page that was not mounted when the watch ticked, and a second tab all
// act on what the session holds now.

import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { useDuo } from '../store/useDuo.js'
import { beginWorkout, finishWorkoutNow, exercisePicker, startBuiltSession, workoutCompleteSheet, confirmSheet } from '../sheets.jsx'
import { addExerciseToSession } from '../components/Nfc.jsx'
import { nav } from './nav.js'
import { switchGym, gymsOf } from './gym-inventory.js'
import {
  isWarmupRow, isSideSet, toggleSide, makeSideSet, markWarmupEdited, WEIGHT_ORIGIN_MANUAL,
} from './workout-model.js'
import { inclineFrom, levelFrom } from './incline.js'
import {
  supersetUnits, unitOf, setSpanAt, removeRowAt, removeLastSet, insertRowAt, insertWarmupRow, barFloor,
  modeOf, isPerSide, bestWeightForEntry, cascadeWeight, liveReramp, copySpanAt, copyRowAt, cleanupSg,
  lastEntryFor, pickedExerciseConfig,
} from './history.js'
import { sessionHistory } from './backfill.js'
import {
  nextUnfinishedUnit, restSecFor, warmupRestSecFor, ownSetRest, sideRestFor, transitionRestFor, restKindAfter,
  setProgressHighWater, restAfterSet, restOnRecheck, supersetFlowStep,
} from './supersetFlow.js'
import { pyramidRestFor } from './pyramid.js'
import { defaultIncrement, exOr, isAssisted } from './exercises.js'
import { ownedWeightsFor, entryDbLoad } from './dumbbells.js'
import { exView, inEntryUnit } from './ex-unit.js'
import { dropGrid } from './plates.js'
import { settleSpeed } from './distance.js'
import { beep, vibrate, unlock } from './sound.js'
import { exerciseNameText, fmtNum } from './format.js'
import { t } from './i18n.js'
import { recordBaseline, entryRecords, liveRecordsOn, recordSoundOn } from './set-records.js'
import { formulaOf } from './onerm.js'
import { bestsFor, lastRowFor, oddValues } from './typo-check.js'
import { cues } from './spoken-cues.js'
import { autoHoldsFor, forecastHolds, nextAutoHold } from './auto-holds.js'
import { isPaused, resumeWorkout } from './workout-pause.js'

const store = () => useStore.getState()
const ui = () => useUI.getState()

// The pause between the left and the right side of one timed per-side set (owner's call): long
// enough to turn over, far shorter than the rest the set earns once both sides are held.
export const SWITCH_SIDES_SEC = 10

/** The session being worked right now; editing a saved workout or backfilling a past one is not. */
export const liveActive = S => (S?.active && !S.active.editingWorkoutId && !S.active.backfill ? S.active : null)

/* ---------- holds (timed sets) ---------- */
// The row a running hold will write to (startTimed). Rows have no id of their own, so whatever
// points at a row by its index has to move with it: the hold, and the rest a set started.
let holdAt = null    // { owner, idx, i }
let flashSeq = 0
// UI state written from here; a test that stubs the UI store without setState simply does not see it.
export const setUI = patch => useUI.setState?.(patch)
const shiftRowRefs = (idx, from, by) => {
  if (holdAt && holdAt.idx === idx && holdAt.i >= from) holdAt = { ...holdAt, i: holdAt.i + by }
  // The hold's saved owner (useUI.work.owner, what a reload brings it back to) moves with it.
  const wk = useUI.getState().work
  if (wk?.owner && wk.owner.idx === idx && wk.owner.i >= from) setUI({ work: { ...wk, owner: { ...wk.owner, i: wk.owner.i + by } } })
  const rest = useUI.getState().timer
  if (rest && rest.forIdx === idx && rest.forSet != null && rest.forSet >= from) setUI({ timer: { ...rest, forSet: rest.forSet + by } })
}

/* ---------- progress high-water marks ---------- */
// Only progress beyond an exercise's high-water mark may navigate or change rest: an
// uncheck/re-check of finished work must not replay the flow. The marks are keyed by session and
// exercise id (not by index, so a removed or moved exercise cannot inherit another's mark) and
// start from what was ticked when the exercise was first touched in this session. A set that was
// removed takes its tick with it: the mark comes down to what is ticked now, or ticking the next
// set would read as a re-check and start no rest. A set added or put back leaves it where it is.
let hwSession = null
const highWater = new Map()   // key → { mark, rows }
const doneCount = entry => entry?.sets?.reduce((n, s) => n + (s.done ? 1 : 0), 0) || 0
const hwKey = (active, entry) => `${active?.id}|${entry?.id}`
const hwPrev = (active, entry, before) => {
  if (hwSession !== active?.id) { highWater.clear(); hwSession = active?.id ?? null }
  const key = hwKey(active, entry)
  const stored = highWater.get(key)
  const rows = entry?.sets?.length || 0
  const prev = !stored ? before : rows < stored.rows ? Math.min(stored.mark, before) : stored.mark
  return { key, prev, rows }
}
/** Re-baselines every mark to what is ticked now (a whole session ticked in one go, and its undo). */
export function rebaseSessionMarks() {
  const A = store().S.active
  highWater.clear()
  hwSession = A?.id ?? null
  for (const e of A?.entries || []) highWater.set(hwKey(A, e), { mark: doneCount(e), rows: e.sets?.length || 0 })
}
/** Forgets the marks: the page that shows the session has just opened, so what is ticked now is
 *  the baseline (an uncheck/re-check of work finished before it must not replay the flow). */
export function resetSessionMarks() {
  highWater.clear()
  hwSession = store().S.active?.id ?? null
}

/* ---------- scroll reveal (the page that shows the session) ---------- */
// When a finished exercise folds away in the list, the page that shows the session is told to
// bring the new current one up. The full workout page registers it; the training home does not.
let revealCur = null
export function setSessionReveal(fn) {
  revealCur = fn
  return () => { if (revealCur === fn) revealCur = null }
}

/* ---------- entry edits ---------- */
// An exercise with a unit of its own (#657) is changed in that unit, as it is shown and typed:
// a weight from its row, a cascade, an added set or warm-up, the watch's numbers.
export function mutEntry(idx, fn) {
  store().update(s => { inEntryUnit(s, idx, fn) }, true)
}

// Clearing an optional field drops the key rather than storing null, so a set only carries
// what was actually logged — in the session, in history and in a backup.
export function setField(idx, i, field, v) {
  mutEntry(idx, e => {
    const prev = e.sets[i]?.w
    if (v == null) delete e.sets[i][field]; else e.sets[i][field] = v
    // Typing a duration IS the new plan, the same way ticking the row ends it: a plan a displaced
    // hold put aside must not outrank what you just typed, or the field would read 45 and the ▶
    // would still hold the 30 the row was asking for before.
    if (field === 'sec') delete e.sets[i].planSec
    // A cardio row with a distance (#887): its speed follows the distance and the minutes.
    if (field === 'km' || (field === 'min' && Number(e.sets[i].km) > 0)) settleSpeed(e.sets[i])
    // Changing a work set's weight cascades to the following inherited work sets, so a correction
    // carries through without retyping every row while explicit manual exceptions stay put. A
    // warm-up edit stays on its own row, and the later rungs keep their ramp loads.
    if (field === 'w') {
      e.sets[i].weightOrigin = WEIGHT_ORIGIN_MANUAL
      // Only the later sets that still held this set's old weight follow (#1166): a pyramid's
      // or last time's per-set loads stay their own.
      e.sets = cascadeWeight(e.sets, i, v, undefined, e.target?.backoffStep, { prev })
      rerampOpen(useStore.getState().S, e, i)
    }
    // A warm-up you changed is yours from now on ("Your last session" carries it, #525).
    e.sets[i] = markWarmupEdited(e.sets[i], field)
  })
}

// The open warm-ups follow the first work set when its weight changes mid-workout (#156,
// lib/history.js liveReramp): 100 → 110 and the rungs not done yet move with it, on this gym's
// plates. A rung you typed yourself or already did stays. `e` is the entry in its own unit.
export function rerampOpen(s, e, i) {
  if (!e?.sets || isWarmupRow(e.sets[i]) || e.sets.findIndex(x => !isWarmupRow(x)) !== i) return
  const cfg = { ...(e.target || {}), id: e.id }
  if (modeOf(cfg) !== 'reps') return
  const V = exView(s, e.id)
  e.sets = liveReramp(e.sets, dropGrid(V, cfg), barFloor(V, e.id), isAssisted(cfg))
}

export function addSet(idx) {
  mutEntry(idx, e => {
    const l = e.sets[e.sets.length - 1]
    const m = modeOf({ ...(e.target || {}), id: e.id })
    if (m === 'cardio') e.sets.push({ min: l ? l.min : (e.target.min || 20), speed: l ? l.speed : (e.target.speed || 8), ...(Number(l?.km) > 0 ? { km: l.km } : {}), ...inclineFrom(l || e.target), ...levelFrom(l || e.target), done: false })
    else if (m === 'time') {
      const sec = l ? l.sec : (e.target.sec || 45)
      const w = l ? (l.w || 0) : (e.target.weight || 0)
      // A timed per-side exercise is planned in pairs (buildWorkSets), so one more "set" is one
      // more hold on each side, not a lone row an L/R count would fall out of sync with.
      if (isPerSide({ ...(e.target || {}), id: e.id })) e.sets.push({ sec, w, done: false, side: 'L' }, { sec, w, done: false, side: 'R' })
      else e.sets.push({ sec, w, done: false })
    }
    else {
      // An extra set past a pyramid copies the last one's target, Max included.
      const row = { w: l ? l.w : 0, r: l ? l.r : e.target.reps, done: false, ...(l && l.max ? { max: true } : {}) }
      // A unilateral exercise keeps adding per-side rows (issue #60): seed each side from the
      // previous set's own side when it had one, else split the row's total evenly.
      e.sets.push(isPerSide({ ...(e.target || {}), id: e.id })
        ? (l && isSideSet(l)
          ? makeSideSet({ w: l.sides.L.w, r: (l.sides.L.r || 0) * 2 })
          : makeSideSet(row))
        : row)
    }
  })
}

export function removeSet(idx) {
  mutEntry(idx, e => { e.sets = removeLastSet(e.sets) })
}

export function addWarmup(idx) {
  mutEntry(idx, e => {
    const m = modeOf({ ...(e.target || {}), id: e.id })
    const V = exView(store().S, e.id)
    // A warm-up of a dumbbell lift lands on a bell you own when the profile lists them (#376).
    const ramp = (m === 'reps' && ownedWeightsFor(V, { ...(e.target || {}), id: e.id })) || defaultIncrement(e.id, V.unit)
    const at = e.sets.findIndex(x => !isWarmupRow(x))
    e.sets = insertWarmupRow(e.sets, m, { ...(e.target || {}), id: e.id }, ramp, barFloor(V, e.id))
    // A warm-up added by hand is part of your setup, so the block keeps its length next time.
    const added = at === -1 ? e.sets.length - 1 : at
    e.sets[added] = markWarmupEdited(e.sets[added])
  })
}

/* ---------- swipe on sets: delete, undo, copy (v1.3.11) ---------- */
// The swipe, the set-number menu and the Undo on the toast all come through here, so a set is
// removed, put back and copied the same way whichever you used, and always through the store's
// normal update: the sync sees an ordinary edit (with its _rev/baseRev), never an old snapshot
// written back over newer state.
//
// Rows have no id of their own, so whatever points at a row by its index has to move with it:
// the running hold (its callback writes the seconds to a row) and the rest a set started
// (timer.forSet). Removing the set either one belongs to stops it first; Undo does not start it
// again. Rows above or below just shift.

/** The number a set row shows: counted per phase (warm-ups and work sets each from 1), and a
 *  timed per-side L/R pair as one set. */
export function setNumberAt(sets, i) {
  const s = sets[i]
  const warm = isWarmupRow(s)
  const phaseNum = sets.slice(0, i + 1).filter(x => isWarmupRow(x) === warm).length
  return s?.side ? Math.ceil(phaseNum / 2) : phaseNum
}

/** Removes set `i` of active entry `idx`, with an Undo on the toast. In a live session one set
 *  always stays (removeRowAt); the editor of a saved workout may take them all. */
export function deleteActiveSet(idx, i, { editing = false } = {}) {
  const A = useStore.getState().S.active
  const e = A?.entries?.[idx]
  const row = e?.sets?.[i]
  if (!row) return false
  const u = useUI.getState()
  // A timed per-side hold is an L row and an R row that read as one set: both go, and both come back.
  const [start, count] = setSpanAt(e.sets, i)
  if (!editing && e.sets.length <= count) { u.toast(t('Keep at least one set, champ')); return false }
  const inSpan = j => j != null && j >= start && j < start + count
  let stopped = false
  const holdHere = u.work && ((holdAt && holdAt.idx === idx && inSpan(holdAt.i)) || (u.work.owner && u.work.owner.idx === idx && inSpan(u.work.owner.i)))
  if (holdHere) { holdAt = null; u.stopWork(); stopped = true }
  const rest = u.timer
  if (rest && rest.forIdx === idx && inSpan(rest.forSet)) { u.stopRest(); stopped = !rest.ready || stopped }
  shiftRowRefs(idx, start + count, -count)
  const n = setNumberAt(e.sets, i)
  const warm = isWarmupRow(row)
  const token = { activeId: A.id, idx, entryId: e.id, i: start, rows: structuredClone(e.sets.slice(start, start + count)) }
  useStore.getState().update(s => {
    const en = s.active?.entries?.[idx]
    if (!en) return
    if (editing) en.sets.splice(start, count)
    else en.sets = removeRowAt(en.sets, i)
  }, true)
  const msg = warm ? t('Warm-up gone.') : stopped ? t('Set {0} gone. Its timer stopped too.', n) : t('Set {0} gone.', n)
  u.toast(msg, { action: t('Undo'), onAction: () => undoDeleteSet(token) })
  return true
}

/** Puts a removed set back exactly as it was, at its old place in the same exercise. If the
 *  exercise moved, it is found by its id; if it is gone, or the workout is, there is nothing to
 *  put it back into. */
export function undoDeleteSet(token) {
  const A = useStore.getState().S.active
  const u = useUI.getState()
  const at = !A || A.id !== token.activeId ? -1
    : A.entries[token.idx]?.id === token.entryId ? token.idx
      : A.entries.findIndex(en => en.id === token.entryId)
  if (at < 0) { u.toast(t('Too late, that one’s gone')); return false }
  const rows = token.rows || [token.row]
  const i = Math.min(token.i, A.entries[at].sets.length)
  shiftRowRefs(at, i, rows.length)
  useStore.getState().update(s => {
    const en = s.active.entries[at]
    en.sets = rows.reduce((acc, r, k) => insertRowAt(acc, i + k, r), en.sets)
  }, true)
  setUI({ setFlash: { idx: at, i, id: ++flashSeq } })
  return true
}

/** "One more like this one": a copy of set `i` right below it (lib/history.js copyRowAt). */
export function copyActiveSet(idx, i) {
  const e = useStore.getState().S.active?.entries?.[idx]
  if (!e?.sets?.[i]) return false
  const { start, end } = copySpanAt(e.sets, i)
  shiftRowRefs(idx, end + 1, end - start + 1)
  useStore.getState().update(s => {
    const en = s.active?.entries?.[idx]
    if (en) en.sets = copyRowAt(en.sets, i)
  }, true)
  setUI({ setFlash: { idx, i: end + 1, id: ++flashSeq } })
  useUI.getState().toast(t('Copied. One more like that one.'))
  return true
}

/** Removes a whole exercise from the live session. */
export function removeActiveExercise(idx) {
  // Clear the work callback before indexes can shift. This also protects a confirmation sheet
  // that was opened first and confirmed after a timed hold started.
  useUI.getState().stopWork()
  // A rest countdown belongs to the exercise whose set started it (timer.forIdx). Removing that
  // exercise ends the rest — there is nothing left to rest for. Removing any other exercise
  // keeps the countdown and only re-points it, so a pause you are in the middle of survives
  // tidying up the list.
  const rest = useUI.getState().timer
  if (rest && rest.forIdx === idx) useUI.getState().stopRest()
  else useUI.getState().shiftRestOwner(idx + 1, -1)
  const gone = useStore.getState().S.active?.entries?.[idx]
  if (gone && hwSession === useStore.getState().S.active?.id) highWater.delete(hwKey(useStore.getState().S.active, gone))
  useStore.getState().update(s => {
    if (!s.active || !Array.isArray(s.active.entries)) return
    if (idx < 0 || idx >= s.active.entries.length) return
    s.active.entries.splice(idx, 1)
    cleanupSg(s.active.entries)
    if (idx < s.active.cur) s.active.cur--
    if (s.active.cur >= s.active.entries.length) s.active.cur = Math.max(0, s.active.entries.length - 1)
  }, true)
}

/* ---------- ticking a set ---------- */
// A set that just set a record (lib/set-records.js) gets its own buzz and, with sounds on, two
// bright notes after the tick's beep: the trophy on the row says which record it was.
function cheerRecord(idx, i) {
  const st = useStore.getState().S
  const e = st.active?.entries?.[idx]
  if (!e || !liveRecordsOn(st) || modeOf({ ...(e.target || {}), id: e.id }) !== 'reps') return
  const formula = formulaOf(st)
  const kinds = entryRecords(e, recordBaseline(sessionHistory(st), e.id, { as: entryDbLoad(e), formula }), formula)[i] || []
  if (!kinds.length) return
  vibrate([40, 60, 40, 60, 120])
  if (recordSoundOn(st)) { beep(st.sound, 1320, 0.1, 0.14); beep(st.sound, 1760, 0.22, 0.26) }
  // Spoken cues (Settings → Timer alerts → Voice): the style's line for a record, or a clip.
  cues.record()
}

/**
 * Ticks or unticks set `i` of entry `idx` (one side of it with `side`), then everything the tick
 * earns: the rest, the record, the end-of-workout sheet, the move to the next exercise.
 * Returns whether the set (or that side) is done afterwards.
 */
export function toggle(idx, i, side, { quiet = false, onFocusProgress } = {}) {
  // Ticking a set ends the typing in that row: drop the keyboard before the rest timer, the
  // effort sheet or the next exercise moves in. WebKit keeps the input focused across the
  // button tap, and a focused input with its keyboard gone is what leaves the tab bar
  // mid-screen on iOS (lib/viewport-guard.js).
  if (typeof document !== 'undefined') { const a = document.activeElement; if (a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA')) a.blur?.() }
  const before = store().S.active
  if (!before?.entries?.[idx]?.sets?.[i]) return false
  const editing = !!before.editingWorkoutId
  const m = modeOf({ ...(before.entries[idx].target || {}), id: before.entries[idx].id })
  const cardioEntry = m === 'cardio'
  const prevDone = doneCount(before.entries[idx])
  let exJustDone = false, workoutDone = false, checked = false
  store().update(s => {
    const e = s.active.entries[idx]
    // A per-side tick flips just that side; the row's own `done` (both sides) is then
    // recomputed by toggleSide, so every completion check below still reads a single boolean.
    if (side) e.sets[i] = toggleSide(e.sets[i], side)
    else e.sets[i].done = !e.sets[i].done
    checked = e.sets[i].done
    // When the work happened, for the session's end (lib/finish-workout.js sessionEnd).
    if (!editing && (side ? e.sets[i].sides[side].done : checked)) e.sets[i].at = Date.now()
    // A finished row has no use for a plan set aside by a hold that did not finish.
    if (checked && e.sets[i].planSec != null) delete e.sets[i].planSec
    if (e.sets[i].done && !editing) {
      // A set logged while paused (#976): you are back, and so is the clock.
      if (isPaused(s.active)) resumeWorkout(s.active)
      if (!quiet) { beep(s.sound, 1040, 0.12); vibrate(30) }
      // The unit that owns the ticked set — not the marked one. Since !92 the marker no longer
      // follows a finished exercise, and in list mode any exercise can be worked on, so judging
      // the marker's unit here declared the workout complete after one set elsewhere.
      const ownUnit = unitOf(supersetUnits(s.active.entries), idx)
      const unitDone = ownUnit.every(u => (u === idx ? e : s.active.entries[u]).sets.every(x => x.done))
      if (unitDone) workoutDone = !nextUnfinishedUnit(s.active.entries, supersetUnits(s.active.entries), idx)
      if (e.sets.every(x => x.done)) {
        exJustDone = true
        // topW is captured now; exWeights only at the finish (doFinishWorkout), so a typo you
        // correct before finishing, or a discarded workout, never becomes the remembered best.
        e.topW = bestWeightForEntry(e) || null
      }
    }
  }, true)
  if (editing) return checked
  if (checked && !quiet) cheerRecord(idx, i)
  if (workoutDone) workoutCompleteSheet()
  else if (exJustDone && cardioEntry) ui().toast(t('Cardio logged'))
  else if (exJustDone && m === 'time') ui().toast(t('Hold logged'))

  // A past workout has no rest to time — the sets were done days ago.
  const now = store().S
  const live = now.active
  const startRest = (live?.backfill || editing) ? () => {} : ui().startRest
  const stopRest = ui().stopRest

  // One side of a per-side reps set ticked, the other still to go: the set's own rest when it
  // has one ("Rest after this set", #853), else the exercise's break between sides
  // (sideRestFor); none otherwise, as before.
  if (side && !checked) {
    const sets = live?.entries[idx]?.sets
    const row = sets?.[i]
    const other = side === 'L' ? 'R' : 'L'
    if (row?.sides?.[side]?.done && !row.sides[other]?.done) {
      const ownSec = ownSetRest(sets[setSpanAt(sets, i)[0]])
      const pause = sideRestFor(live.entries[idx].target, { timed: false, ownSec })
      if (pause > 0) startRest(pause, idx, { kind: 'switch', forSet: i })
    }
  }
  // Only progress beyond this exercise's high-water mark may navigate or change rest. This
  // prevents an uncheck/re-check of finished work from replaying the flow side effects. The mark
  // is kept on every touch, unticking included: an untick is the first thing a re-check has to
  // be measured against.
  const fresh = store().S.active
  const marked = fresh?.entries?.[idx] ? (() => {
    const { key, prev, rows } = hwPrev(fresh, fresh.entries[idx], prevDone)
    const progress = setProgressHighWater(fresh.entries[idx], prev)
    highWater.set(key, { mark: progress.highWater, rows })
    return progress
  })() : null
  if (fresh && checked && marked) {
    const S = store().S
    const progress = marked
    const freshUnits = supersetUnits(fresh.entries)
    const freshUnit = freshUnits.find(u => u.includes(idx))
    const freshUnitDone = freshUnit?.every(u => fresh.entries[u].sets.every(x => x.done))
    const nextUnit = freshUnitDone ? nextUnfinishedUnit(fresh.entries, freshUnits, idx) : null
    const freshWorkoutDone = freshUnitDone && !nextUnit
    // The rest this set has earned: the exercise's own restSec when it set one, the global
    // timer when it did not, and the longest of the group's across a superset (issue #10).
    // Resolved once here so every branch below times the same break.
    // A pyramid set may carry its own rest, standing in for the exercise's (pyramidRestFor).
    const setRest = { idx, sec: pyramidRestFor(fresh.entries[idx].target, fresh.entries[idx].sets, i) }
    const restSec = restSecFor(fresh.entries, freshUnit || [idx], S.restSec, setRest)
    // A warm-up ramp set may rest shorter than a work set (the exercise's warmupRestSec, else the
    // profile's); the last ramp set, into the first work set, still gets the working rest.
    // A set given its own rest in its menu (#609) keeps it, whatever the exercise would rest.
    const ownRest = ownSetRest(fresh.entries[idx].sets[setSpanAt(fresh.entries[idx].sets, i)[0]])
    let restAfter = ownRest ?? warmupRestSecFor(fresh.entries[idx], i, restSec, S.warmupRestSec)
    // The exercise is done and another follows: the rest into it may be a transition of its
    // own (D#487), the exercise's or the profile's. A set given its own rest still keeps that.
    if (ownRest == null && freshUnitDone && nextUnit) {
      const into = transitionRestFor(fresh.entries, freshUnit || [idx], S.nextRestSec)
      if (into !== null) restAfter = into
    }

    // A re-check of finished work must not navigate or reopen a sheet, but it may still owe
    // you a rest — see restOnRecheck, and the other half of issue #3. A rest that already ran
    // out and only shows Ready is not running: it has nothing left to time. A paused one is
    // still the rest you are in, held on purpose, and a re-check leaves it as it is.
    if (!progress.isNew) {
      const rest = useUI.getState().timer
      if (restOnRecheck({ timerRunning: !!(rest && !rest.ready), unitDone: freshUnitDone, lastUnit: freshWorkoutDone })) startRest(restAfter, idx, { forSet: i, rest: restKindAfter({ row: fresh.entries[idx].sets[i], unitDone: freshUnitDone, superset: (freshUnit?.length || 0) > 1 }) })
      return checked
    }

    if (fresh.entries[idx]?.sets?.[i]?.done) useDuo.getState().noteMySet({ exId: fresh.entries[idx].id, restSec: restAfter ?? 0 })

    // With finished exercises folding away in the list, the one you just finished does too: the
    // marker moves on to what is left, so the open unit is the next thing to do (Discord: "view
    // only what I have yet to do"). The scroll anchor holds what is on screen while it folds,
    // and the page is told to bring the next exercise up if it was left low on the screen. Only
    // on new progress, never on a re-tick, and never in the other layouts, where the marker stays put.
    const view = fresh.workoutView || S.workoutView
    const collapseOn = (view === 'list' || view === 'compact') && !!(fresh.collapseCompleted ?? S.collapseCompleted)
    if (collapseOn && freshUnitDone && nextUnit && freshUnit?.includes(fresh.cur)) {
      revealCur?.()
      store().update(s => { if (s.active) s.active.cur = nextUnit[0] })
    }

    // Between the two sides of one timed per-side set (a side plank's left, then its right):
    // a short "Switch sides" pause instead of the set's whole rest, which comes once both
    // sides are held (owner's call). A rest switched Off stays off.
    const rows = fresh.entries[idx].sets
    const sideOf = r => r && !isWarmupRow(r) ? r.side : null
    const partner = sideOf(rows[i]) === 'L' && sideOf(rows[i + 1]) === 'R' ? rows[i + 1]
      : sideOf(rows[i]) === 'R' && sideOf(rows[i - 1]) === 'L' ? rows[i - 1] : null
    if (m === 'time' && partner && !partner.done) {
      const pause = sideRestFor(fresh.entries[idx].target, { timed: true, restAfter, switchSec: SWITCH_SIDES_SEC })
      if (pause > 0) { startRest(pause, idx, { kind: 'switch', forSet: i }); return checked }
      // "No timer" between sides: straight on to the other side, the set's rest still to come.
      if (fresh.entries[idx].target?.sideRestOff === true) { stopRest(); return checked }
    }

    // Singleton units are ordinary exercises: they rest between sets and after the closing
    // one (also when the next exercise starts with warm-ups, #853), and never enter superset
    // navigation.
    // stopRest() first so a rest that belongs after this set replaces the one that was running.
    if (freshUnitDone) stopRest()
    if (!freshUnit || freshUnit.length <= 1) {
      if (restAfterSet({ unitDone: freshUnitDone, lastUnit: freshWorkoutDone })) startRest(restAfter, idx, { forSet: i, rest: restKindAfter({ row: fresh.entries[idx].sets[i], unitDone: freshUnitDone }) })
      onFocusProgress?.({ unitDone: freshUnitDone })
      return checked
    }

    const step = supersetFlowStep(fresh.entries, freshUnit, idx)
    if (!step) { onFocusProgress?.({ unitDone: freshUnitDone }); return checked }
    if (step.unitDone) {
      if (nextUnit?.length) startRest(restAfter, idx, { forSet: i, rest: 'exercise' })
    } else {
      if (step.nextIdx != null) store().update(s => { if (s.active) s.active.cur = step.nextIdx })
      // A round's rest announces what comes after it; between members there is no rest, so
      // the member that is next gets said here instead, or a circuit says only its first
      // exercise (#1210).
      if (step.roundDone) startRest(restAfter, idx, { forSet: i, rest: 'superset' })
      else if (step.nextIdx != null) cues.movedOn(idx)
    }
    onFocusProgress?.({ unitDone: freshUnitDone })
  }
  return checked
}

// A tap that ticks a set whose weight or reps look mistyped (300 for 30, 8 for 80; see
// lib/typo-check.js) asks first: what you tick becomes last time, the next target and maybe a
// PR. Fix it leaves the set unticked to correct; Log as typed ticks it. Only a tick by hand in
// a live session: never an untick, a hold's timer, the watch, or a saved workout being edited.
export function checkedToggle(idx, i, side, opts) {
  // Held against the exercise's own numbers, in its own unit (#657).
  const live = store().S
  const st = exView(live, live.active?.entries?.[idx]?.id)
  const e = st.active?.entries?.[idx]
  const row = side ? e?.sets?.[i]?.sides?.[side] : e?.sets?.[i]
  if (live.active?.editingWorkoutId || !row || row.done || modeOf({ ...(e.target || {}), id: e.id }) !== 'reps') return toggle(idx, i, side, opts)
  const last = lastEntryFor(st, e.id, e.rid)
  const odd = oddValues(row, bestsFor(st.workouts, e.id), {
    unit: st.unit, assisted: isAssisted(e.id), last: lastRowFor(last?.sets, e.sets, i, side),
  })
  if (!odd.length) return toggle(idx, i, side, opts)
  const kg = v => fmtNum(v) + ' ' + st.unit
  const say = ({ f, typed, ref, low }) => f === 'w'
    ? (low ? t('Weight: {0} is under a third of last time’s {1}.', kg(typed), kg(ref)) : t('Weight: {0} is more than twice your heaviest, {1}.', kg(typed), kg(ref)))
    : (low ? t('Reps: {0} is under a third of last time’s {1}.', typed, ref) : t('Reps: {0} is more than twice your most, {1}.', typed, ref))
  confirmSheet({
    title: t('Is that right?'),
    message: odd.map(say).join(' '),
    confirmText: t('Fix it'),
    cancelText: t('Log as typed'),
    onCancel: () => toggle(idx, i, side, opts),
  })
  return false
}

/* ---------- holds: a timed set is started, not typed ---------- */
export function startTimed(idx, i, onFocusProgress, { startedAt = null } = {}) {
  const S = store().S
  const A = S.active
  if (!A || A.editingWorkoutId) return
  const e = A.entries[idx]
  if (!e?.sets?.[i]) return
  // This tap may be the only one before the hold's countdown beeps (a timed first exercise):
  // get the audio context running while it still counts as a gesture (iOS, #152).
  unlock(S.sound)
  // How long to hold: the row's own seconds, unless it is carrying a plan from a hold that was
  // displaced before it finished. `sec` on a timed row is both the plan and the log, so writing
  // what a part-held set managed would otherwise become the next hold's target — 3 seconds of a
  // 30 second plank, and every hold after it is 3 seconds. planSec keeps the plan aside until
  // the row is held to the end, ticked, or given a duration you typed yourself, and it never
  // reaches S.workouts (lib/finish-workout.js).
  const plan = (!e.sets[i].done && e.sets[i].planSec) || e.sets[i].sec || 45
  const owner = { idx, i }
  // A hold of an exercise whose holds run themselves gets the chain's controls on its bar, also
  // when it was started by hand: after it the chain carries on by itself.
  const auto = autoHoldsFor(S, e.target)
  useUI.getState().startWork(plan, exerciseNameText(exOr(e.id)), holdDone(owner, plan, onFocusProgress), { idx, i, id: e.id }, { startedAt, auto })
  // After startWork: a hold it displaced has already written its seconds to its own row.
  holdAt = { owner, idx, i }
}

// What a hold hands back to its row: on its end, its Done, or a rest displacing it. Also bound
// again to a hold restored after a reload (useUI.bindWork, bindSessionHolds below).
function holdDone(owner, plan, onFocusProgress) {
  return (elapsed, { abandoned = false, chimed = false, endedAt = null } = {}) => {
    const { idx } = owner
    // The row may have moved while the hold ran (a set copied or removed above it): write to
    // where it is now. holdAt is that place (deleteActiveSet, copyActiveSet).
    const mine = holdAt?.owner === owner
    const i = mine ? holdAt.i : owner.i
    if (mine) holdAt = null
    // A hold a rest displaced (useUI.abandonWork: a set ticked on another row, or another
    // exercise) keeps its seconds and nothing else. It is not a finish: the row stays unticked
    // and starts no rest, because the rest that displaced the hold is already counting down —
    // and the plan it was held against is put aside so the row still knows what it is asking for.
    if (abandoned) {
      // A row ticked by hand while its hold ran comes through here too — toggle starts the rest
      // that displaces the hold, so the hand-back lands on a row that is already ticked. It
      // still wants the seconds (that is what was held, not the target), but a finished row has
      // no use for a plan set aside.
      mutEntry(idx, en => { if (en.sets[i].planSec == null && !en.sets[i].done) en.sets[i].planSec = plan; en.sets[i].sec = elapsed })
      return
    }
    mutEntry(idx, en => { en.sets[i].sec = elapsed; delete en.sets[i].planSec })
    const restBefore = useUI.getState().timer
    if (!useStore.getState().S.active.entries[idx].sets[i].done) toggle(idx, i, undefined, { quiet: chimed, onFocusProgress })
    // Holds that run themselves (lib/auto-holds.js). A hold that ran out while the phone was locked
    // is heard of late: its set is logged at the time it ended and its rest started then, so the
    // rest is as far along as it would have been. With no rest after it, the next hold counts in.
    const late = endedAt && Date.now() - endedAt > 1000 ? endedAt : null
    if (late) mutEntry(idx, en => { if (en.sets[i]?.done) en.sets[i].at = late })
    const rest = useUI.getState().timer
    if (rest && rest !== restBefore && !rest.ready && !rest.paused) { if (late) useUI.getState().backdateRest?.(late); return }
    useUI.getState().autoAfterHold?.(late || Date.now())
  }
}

// What the chain needs from the session (store/useUI.js bindAuto): the next hold that starts by
// itself, the move to its exercise, its start, and the holds after it for the locked phone.
// The page that shows the session binds this once; the holds themselves work wherever they
// were started.
export function bindSessionHolds() {
  const u = ui()
  const timedAt = idx => {
    const live = useStore.getState().S.active
    const en = live?.entries?.[idx]
    return !!en && modeOf({ ...(en.target || {}), id: en.id }) === 'time'
  }
  const unbindAuto = u.bindAuto?.({
    peek: () => {
      const live = useStore.getState().S
      const next = nextAutoHold(live, timedAt)
      return next && { ...next, label: exerciseNameText(exOr(next.id)) }
    },
    focus: owner => { if (!owner.current) store().update(s => { if (s.active && s.active.entries?.[owner.idx]?.id === owner.id) s.active.cur = owner.idx }) },
    startHold: (owner, startedAt) => {
      const live = useStore.getState().S.active
      const en = live?.entries?.[owner.idx]
      // Only the set it counted in for, while it is still that one and still open.
      if (!en || en.id !== owner.id || !en.sets?.[owner.i] || en.sets[owner.i].done || useUI.getState().work) return
      startTimed(owner.idx, owner.i, undefined, { startedAt })
    },
    forecast: owner => forecastHolds(useStore.getState().S, owner, { isTimed: timedAt, switchSec: SWITCH_SIDES_SEC }),
    stop: () => store().update(s => { if (s.active) s.active.autoHoldsOff = true }),
  })
  // A hold that came back from a reload has no handler yet: the session gives it its own.
  const unbindWork = u.bindWork?.(wk => {
    // From here on it is tracked like a hold started by hand (holdAt), so a set copied or
    // removed above it moves it along.
    const owner = { idx: wk.owner.idx, i: wk.owner.i }
    holdAt = { owner, idx: owner.idx, i: owner.i }
    return (...a) => holdDone(owner, wk.total)(...a)
  })
  return () => { unbindAuto?.(); unbindWork?.() }
}

/* ---------- the ways into a session ---------- */
/**
 * Starts today's session and stays where the caller is: no jump into the full workout page and
 * no bodyweight question (logging speed first). Refuses while any session exists — including one
 * editing a saved workout or backfilling a past one, which it never overwrites.
 */
export function startSessionToday(ids) {
  const S = store().S
  if (S.active) {
    if (!liveActive(S)) ui().toast('先保存或放弃正在编辑的这条训练记录')
    return false
  }
  beginWorkout([].concat(ids || []), null, { stay: true })
  return true
}

/** Adds an exercise picked by hand to the live session (planned or not, it is logged in this one). */
export function addExerciseToLiveSession() {
  exercisePicker(ex => {
    const at = addExerciseToSession(ex.id)
    if (at >= 0) ui().toast(`已添加「${exerciseNameText(ex)}」`)
  }, { title: '添加动作' })
}

/** Finish and save: the full workout page's own save path (history, records, summary). */
export function finishSessionNow() {
  if (!liveActive(store().S)) return false
  finishWorkoutNow()
  return true
}

/**
 * Records from the equipment map. What it joins is the current trainee + today's date + these
 * exercises: a session in progress takes them (an exercise already in it is not added twice),
 * and without one today's session is started for them, without a bodyweight question. Recording
 * itself then happens on the training home, in the same set editor as everywhere else. `gymId` is
 * the venue's openGym gym (equipment profile): a session started here is that gym's.
 */
export function recordFromMap(ids, name, close, { gymId = null } = {}) {
  let S = store().S
  const wanted = [].concat(ids || []).filter(Boolean)
  if (!wanted.length) return { into: 'none', added: 0 }
  const A = liveActive(S)
  if (A) {
    const have = new Set((A.entries || []).map(e => e?.id))
    let added = 0
    for (const id of wanted) {
      if (have.has(id)) continue
      if (addExerciseToSession(id) >= 0) { added++; have.add(id) }
    }
    ui().toast(added ? `已加入当前训练（${added} 个动作）` : '这些动作已经在当前训练里')
    if (close) close()
    nav('/training')
    return { into: 'active', added }
  }
  // 没有在练：先切到这座场馆关联的 openGym 场馆（设备档案），器械清单、哑铃与片重都按它来。
  if (gymId && S.activeEquipId !== gymId && gymsOf(S).some(g => g.id === gymId)) {
    store().update(s => { switchGym(s, gymId) })
    S = store().S
  }
  const cfgs = wanted.map(id => ({ id, ...pickedExerciseConfig(id, undefined, S) })).filter(c => c.id)
  if (!cfgs.length) return { into: 'none', added: 0 }
  startBuiltSession(cfgs, name, close, { ask: false, to: '/training' })
  return { into: 'new', added: cfgs.length }
}
