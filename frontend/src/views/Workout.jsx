import { Fragment, useEffect, useRef, useState } from 'react'
import { groupRoutines, folderOpen, setFolderOpen } from '../lib/routine-folders.js'
import SwipeCards from '../components/SwipeCards.jsx'
import { useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { askLayout, shouldAskLayout } from '../components/LayoutPick.jsx'
import { workoutControls } from '../lib/workout-controls.js'
import { useUI } from '../store/useUI.js'
import { exOr } from '../lib/exercises.js'
import { effectiveRoutines, effectiveRoutineIds, freestyleConfig, pickedExerciseConfig, setsDoneActive, setUnitsTotal, supersetUnits, unitOf, modeOf, isBw, EFFORT, effortOf, barFloor, pairAdjacent, unpairSuperset, sessionVolume } from '../lib/history.js'
import { fmtVol, exerciseNameText, fmtDate, todayISO, exCount, DAYN } from '../lib/format.js'
import { prepareAudio } from '../lib/sound.js'
import { pinState } from '../lib/queue.js'
import { t, exerciseNameFor, exerciseNameClass } from '../lib/i18n.js'
import { nameIn, said } from '../lib/a11y-name.js'
import { api, beacon } from '../lib/api.js'
import { insertionIndexAfterCurrentUnit, nextUnfinishedUnit, ownExerciseRest, stepUnitIndex, advanceAfterTimedRest } from '../lib/supersetFlow.js'
import WorkoutScrollAnchor from '../components/WorkoutScrollAnchor.jsx'
import WorkoutChips from '../components/WorkoutChips.jsx'
import { supersetMeta } from '../lib/superset-meta.js'
import { circuitOf } from '../lib/circuit.js'
import { circuitLine } from '../lib/circuit-copy.js'
import CircuitCard from '../components/CircuitCard.jsx'
import { useCircuit } from '../store/useCircuit.js'
import { workoutSettingsSheet } from '../components/WorkoutSettingsSheet.jsx'
import { SessionMapButton } from '../components/SessionMuscles.jsx'
import { durationSheet } from '../components/DurationWheel.jsx'
import { REST_MAX, fmtRest, restWheelValue } from '../lib/duration.js'
import { startFlow, exercisePicker, exConfigSheet, finishWorkout, exitWorkoutEdit, workoutCompleteSheet, confirmSheet, sessionNoteSheet, renameWorkoutSheet, swapActiveWorkoutExercise, menuSheet, addRoutineToSessionSheet, finishWorkoutSheet, finishWorkoutNow, swapActiveWorkoutToBackup } from '../sheets.jsx'
import { afterScrollRestore, scrollRestorePending } from '../components/Modals.jsx'
import Elapsed from '../components/Elapsed.jsx'
import LiveHeartRate from '../components/LiveHeartRate.jsx'
import LinkSign, { showLinkSign } from '../components/LinkSign.jsx'
import LiveCard from '../components/LiveCard.jsx'
import Icon from '../components/Icon.jsx'
import { Button } from '../components/ui.jsx'
import { buildPlannedEntry, buildSessionEntry, plannedConfigOf, builtOutOfProgression } from '../lib/session-start.js'
import { routineChangesFromEntry, updateRoutineFromEntry, routineSlotIndex, ownWarmupsChange, keepOwnWarmups } from '../lib/routines.js'
import { ownRowsLine } from '../lib/warmup-ramp.js'
import { useCoachGate } from '../lib/use-coach-gate.js'
// Opened in the same tick as the menu closes, like every other sheet from that menu: a sheet that
// opened a moment later (after a dynamic import) took the menu's history entry with it on close.
import { workoutCoachSheet } from '../components/WorkoutCoachSheet.jsx'
import { hasConsent } from '../lib/coach.js'
import { sessionNoProg, setSessionNoProg, setEntryNoProg, joinSessionNoProg } from '../lib/session-noprog.js'
import { glyphOf } from '../lib/glyphs.js'
import { markAllSetsDone, sessionHistory } from '../lib/backfill.js'
import { bindWatchActions, markDiscarded, watchTickRest, applyRestStep, restAtFor, setStamp } from '../lib/watch-sync.js'
import { bindLiveActions } from '../lib/live-activity.js'
import { bindWidgetActions } from '../lib/widget-logger.js'
import { isWarmupRow, isSideSet, setSideField } from '../lib/workout-model.js'
import { canMoveActiveWorkoutUnit, moveActiveWorkoutUnit, canMoveActiveWorkoutEntry, moveActiveWorkoutEntry, moveActiveWorkoutUnitTo } from '../lib/active-workout-order.js'
import { useListReorder } from '../lib/use-list-reorder.js'
import { nextOpenSet, workoutKeyAction } from '../lib/workout-keys.js'
import FocusView from './FocusView.jsx'
import { startOrPreview } from '../components/StartSheets.jsx'
import { isPaused, canPause, pauseWorkout, resumeWorkout } from '../lib/workout-pause.js'
import { SeasonDeco } from '../components/Seasonal.jsx'
import { sessionGymView, gymsOf, activeGym, gymLabel, switchGym, reRoundOpenSets } from '../lib/gym-inventory.js'
import { gymNoteFor } from '../lib/journal.js'
import { shownWeight } from '../lib/ex-unit.js'
import ExerciseBlock from '../components/ExerciseBlock.jsx'
import {
  mutEntry as sessionMutEntry, setField as sessionSetField, addSet as sessionAddSet, removeSet as sessionRemoveSet,
  addWarmup as sessionAddWarmup, toggle as sessionToggle, checkedToggle as sessionCheckedToggle,
  startTimed as sessionStartTimed, bindSessionHolds, setSessionReveal, rebaseSessionMarks, resetSessionMarks,
  deleteActiveSet, copyActiveSet, removeActiveExercise, setNumberAt, setUI, rerampOpen,
} from '../lib/active-session.js'
import { isOn } from '../lib/modules.js'

// How long after a key starts a hold the same key is not yet its "Done" (#133). A USB button
// that bounces, or a double press, sends two presses a moment apart: the first starts the hold,
// and the second logged it at one second.
const HOLD_KEY_GRACE_MS = 1500

/* ---------- start chooser (no active workout) ---------- */
// The routines not on today, under their folders the way Plan shows them (#1347): two "Leg Day"s
// in different blocks are told apart, and a folder folds away here as it does on Plan (the same
// remembered state, lib/routine-folders.js, so the Archive starts folded on both).
function OtherRoutines({ routines }) {
  const [openFolders, setOpenFolders] = useState({})
  const toggle = (f, open) => { setFolderOpen(f, open); setOpenFolders(o => ({ ...o, [f.toLowerCase()]: open })) }
  const rows = list => <div className="list">{list.map(r => <div key={r.id} className="item" onClick={() => startOrPreview([r.id])}>
    <span className="lrow-i"><Icon name={glyphOf(r.emoji)} /></span>
    <div className="grow"><div className="tt">{r.name}</div><div className="ss">{exCount(r.ex.length)}</div></div>
    <span className="tag acc">{t('Start')}</span></div>)}</div>
  return <><h4 className="sec">{t('Other routines')}</h4>
    {groupRoutines(routines).map(g => {
      if (!g.routines.length) return null
      if (!g.folder) return <Fragment key="loose">{rows(g.routines)}</Fragment>
      const open = openFolders[g.folder.toLowerCase()] ?? folderOpen(g.folder)
      return <div key={'f' + g.folder} className="plan-folder-sect" data-folder={g.folder}>
        <button type="button" className="plan-folder" aria-expanded={open} onClick={() => toggle(g.folder, !open)}>
          <Icon name="folder" /><span className="grow">{g.folder}</span><span className="n">{g.routines.length}</span>
          <Icon name="chevronRight" className="chev" />
        </button>
        {open && rows(g.routines)}
      </div>
    })}</>
}

function StartChooser() {
  const nav = useNavigate()
  const S = useStore(s => s.S)
  const todayIds = effectiveRoutineIds(S, todayISO())
  const todayRoutines = effectiveRoutines(S, todayISO())
  const todayName = todayRoutines.map(r => r.name).join(' + ')
  const todayOvr = S.dayPlan[todayISO()] !== undefined && pinState(S, S.dayPlan[todayISO()], todayISO(), todayISO()) !== 'done' // a fulfilled pin is no override
  const idSet = new Set(todayIds)
  const others = S.routines.filter(r => !idSet.has(r.id))
  return <div className="narrow">
    <div className="hdr"><div><h1>{t('Start workout')}</h1><div className="sub">{t(DAYN[new Date().getDay()])} · {todayRoutines.length ? t('today is {0}', todayName) : t('rest day, but no one’s stopping you')}</div></div></div>
    {todayRoutines.length > 0 && <div className="card" style={{ borderColor: 'var(--acc)' }}>
      <h2 className="accent">{t("Today's plan")}{todayOvr ? ' · ' + t('rescheduled') : ''}</h2>
      <div className="row between" style={{ marginBottom: 12 }}>
        <div><div className="big">{todayName}</div><div className="muted small">{exCount(todayRoutines.reduce((n, r) => n + r.ex.length, 0))}</div></div>
        <span className="lrow-i" style={{ width: 38, height: 38, borderRadius: 9, fontSize: 'var(--fs-title2)' }}><Icon name={glyphOf(todayRoutines[0].emoji)} /></span>
      </div>
      <Button variant="primary" icon="play" onClick={() => startOrPreview(todayIds)}>{t('Start {0}', todayName)}</Button>
    </div>}
    {others.length > 0 && <OtherRoutines routines={others} />}
    <div style={{ height: 14 }} />
    <Button icon="shuffle" onClick={() => startFlow([])}>{t('Freestyle workout (pick as you go)')}</Button>
    {!S.routines.length && <><div style={{ height: 10 }} /><Button variant="primary" onClick={() => nav('/plan')}>{t('Build a plan first')}</Button></>}
  </div>
}





// Whether a set row sits wholly between the fixed bars at the top and at the bottom: the status bar
// and the connection bar above, the tab bar and the rest or hold bar below. The Cards header
// scrolls with the page, so it takes nothing off the top, and a row is short enough to be all in
// or all out.
const rowOnScreen = el => {
  if (typeof window === 'undefined' || typeof el.getBoundingClientRect !== 'function') return false
  const r = el.getBoundingClientRect()
  let bottom = window.innerHeight
  for (const id of ['timer', 'tabbar']) {
    const bar = document.getElementById(id)
    const top = bar && typeof bar.getBoundingClientRect === 'function' ? bar.getBoundingClientRect().top : null
    if (top != null && top < bottom) bottom = top
  }
  return r.bottom <= bottom && r.top >= coveredTop()
}
// How much of the top of the screen the fixed bars cover. The installed app draws the page under
// the translucent status bar (viewport-fit=cover), and the connection bar (SyncBanner) sits below
// it while there is no server to reach. index.css keeps the two as --sat and --conn, but --sat is
// a max() of env() and --native-sat, and a custom property's computed value is the expression as
// text ("max(0px,47px)"), not a length. So it is measured off an element that is that tall.
const coveredTop = () => {
  const probe = document.createElement('div')
  probe.style.cssText = 'position:fixed;top:0;left:0;width:0;height:calc(var(--sat) + var(--conn));visibility:hidden;pointer-events:none'
  document.body.appendChild(probe)
  const inset = probe.offsetHeight || 0
  probe.remove()
  return inset
}

function ActiveWorkout() {
  const nav = useNavigate()
  const S = useStore(s => s.S)
  const tourSandbox = useStore(s => s.tourSandbox)
  const update = useStore(s => s.update)
  // Whether "Ask the Coach" is on the exercise menu (lib/use-coach-gate.js).
  const coachGate = useCoachGate()
  // Only what this screen shows of the two timers: the whole UI store here re-rendered every card
  // of the workout once a second while a rest or a hold counted down (`left` changes each tick).
  const stopRest = useUI(s => s.stopRest)
  const stopWork = useUI(s => s.stopWork)
  const working = useUI(s => !!s.work)
  const workKey = useUI(s => s.work?.endsAt)
  const timerKey = useUI(s => s.timer && `${s.timer.endsAt}:${s.timer.forIdx ?? ''}`)
  const readyRestEnds = useUI(s => (s.timer?.ready ? s.timer.endsAt : undefined))
  const A = S.active
  const editing = !!A.editingWorkoutId
  const paused = isPaused(A)
  // Paused here, by a reload of a paused workout or on another device (#976): the timers hold too.
  useEffect(() => { if (paused) useUI.getState().pauseAuto() }, [paused])
  const units = supersetUnits(A.entries)
  // A key per unit that survives a move (the list's reorder measures rows by it): its exercises'
  // ids, and a count when the same ones come twice.
  const unitKeys = (() => {
    const seen = new Map()
    return units.map(u => {
      const k = u.map(i => A.entries[i].occurrenceId || A.entries[i].id).join('+')
      const n = (seen.get(k) || 0) + 1
      seen.set(k, n)
      return n > 1 ? k + '#' + n : k
    })
  })()
  const cur = Number.isInteger(A.cur)
    ? Math.min(Math.max(A.cur, 0), Math.max(0, A.entries.length - 1))
    : 0
  const unit = A.entries.length ? unitOf(units, cur) : []
  const unitIdx = units.findIndex(u => u === unit)
  const isSuperset = unit.length > 1
  // Cards show one unit at a time with Prev/Next + swipe; list and compact stack every unit so
  // the whole session is visible and scrollable (Settings → During a workout → Workout view,
  // seeded onto s.active and overridable for this session from the header ⋮). compact is list
  // with the per-exercise media, tag chips, note lines, "last time" and progression line
  // stripped — just names, the one-line plan and set rows. Every set handler below is already entry-index
  // parameterised, so these only change what is rendered — completion, rest, top-weight and
  // auto-advance share one path. Unknown/absent values read as cards, keeping every
  // pre-existing profile (and a session started before this field) as it was.
  const requestedView = A.workoutView || S.workoutView
  const workoutView = ['list', 'compact', 'focus'].includes(requestedView) ? requestedView : 'cards'
  const listMode = workoutView === 'list' || workoutView === 'compact'
  const focusMode = workoutView === 'focus'
  const dense = workoutView === 'compact'
  // A superset's heading: its own name and rest between rounds when it has them (#292).
  const ssTitle = u => {
    const m = supersetMeta(A.entries, u, { onTarget: true })
    // A circuit says what it is: "Finisher · AMRAP · 12:00 on the clock" (lib/circuit.js).
    const circ = circuitOf(A.entries, u, { onTarget: true })
    if (circ) return m.name ? `${m.name} · ${circuitLine(circ)}` : circuitLine(circ)
    if (m.rest > 0) return t('{0} · back-to-back, {1} rest after each round', m.name || t('Superset'), fmtRest(m.rest))
    return m.name ? t('{0} · do these back-to-back, rest when done', m.name) : t('Superset · do these back-to-back, rest when done')
  }
  // Collapse finished exercises in the list (#241). The current unit stays open, superset
  // members included, until you move on (ticking its last set does that, see toggle); an empty
  // exercise or a half-done warm-up or side stays open too.
  // The session's own choice (the Layout menu) wins over the saved one (Settings → Workout), the
  // way the layout itself does, so someone who always wants it switches it on once.
  const collapseOn = listMode && !!(A.collapseCompleted ?? S.collapseCompleted)
  // Cards and Focus: Prev, Next and the swipe jump over finished exercises (#523).
  const skipDone = !listMode && S.skipCompleted === true
  // A routine that is one circuit and nothing else (Plan → routine → Routine type) opens on its
  // player, ready to start: that is the whole point of it. Once per workout, and only before any set.
  useEffect(() => {
    const live = useStore.getState().S.active
    if (!live || live.editingWorkoutId || live.backfill || circuitAutoOpened.has(live.id)) return
    const us = supersetUnits(live.entries || [])
    if (us.length !== 1 || !circuitOf(live.entries, us[0], { onTarget: true })) return
    if (live.entries.some(e => e.sets?.some(x => x.done))) return
    circuitAutoOpened.add(live.id)
    if (!useCircuit.getState().run) useCircuit.getState().openAt(us[0][0])
  }, [A.id])
  // Cards and Focus: when the rest after a timed exercise's last set runs out, the next exercise
  // comes up on its own (#532, lib/supersetFlow.js advanceAfterTimedRest), and after any exercise
  // unless Settings → Workout → "Next exercise when the rest ends" is off (#1017, on by default #1149). Once per rest.
  useEffect(() => {
    const readyRest = useUI.getState().timer
    if (readyRestEnds === undefined || !readyRest?.ready || listMode || editing) return
    const live = useStore.getState().S.active
    if (!live) return
    // #1017: with "Next exercise when the rest ends" on (the default since #1149), weighted work moves on too.
    const every = useStore.getState().S.autoNextExercise !== false
    const timed = idx => every || modeOf({ ...(live.entries[idx]?.target || {}), id: live.entries[idx]?.id }) === 'time'
    const to = advanceAfterTimedRest(live.entries, supersetUnits(live.entries), readyRest.forIdx, live.cur, timed)
    if (to != null) update(s => { if (s.active && s.active.cur === live.cur) s.active.cur = to })
  }, [readyRestEnds])
  // A finished unit you tapped open again to look at or fix (Discord: "minimize completed exercises
  // so I view only what I have yet to do"). This screen's own memory: a reload folds it back.
  // Keyed by index like the units, so a different number of exercises starts over.
  const [openedState, setOpenedState] = useState(() => ({ len: A.entries.length, keys: new Set() }))
  const opened = openedState.len === A.entries.length ? openedState.keys : new Set()
  const finished = u => u.every(idx => A.entries[idx].sets.length > 0 && A.entries[idx].sets.every(s => s.done))
  // A unit you opened stays open when it moves (hold-to-move): remembered by its exercises, not
  // its place, so the open state does not jump to whatever lands where it was (owner 2026-11-24).
  const keyOfUnit = new Map(units.map((u, k) => [u.join('-'), unitKeys[k]]))
  const openedHas = key => opened.has(keyOfUnit.get(key) ?? key)
  const collapsed = new Set(collapseOn ? units.filter(u =>
    !u.includes(cur) && !openedHas(u.join('-')) && finished(u),
  ).map(u => u.join('-')) : [])
  const setUnitOpen = (key, open) => setOpenedState(prev => {
    const keys = new Set(prev.len === A.entries.length ? prev.keys : [])
    const k = keyOfUnit.get(key) ?? key
    if (open) keys.add(k); else keys.delete(k)
    return { len: A.entries.length, keys }
  })
  const wc = workoutControls(S)
  // Superset flow: center the actionable row when completing a set moves to the partner or
  // back to the first exercise of the next round. Entry-bound maps keep repeated exercise IDs
  // distinct, while each rendered set index identifies the existing row within that entry.
  const exRefs = useRef(new Map())
  const setRefs = useRef(new Map())
  const focusPointerEpoch = useRef(0)
  const bindExRef = (entry, el) => {
    if (el) exRefs.current.set(entry, el)
    else {
      exRefs.current.delete(entry)
      setRefs.current.delete(entry)
    }
  }
  const bindSetRef = (entry, setIdx, el) => {
    let refs = setRefs.current.get(entry)
    if (el) {
      if (!refs) { refs = new Map(); setRefs.current.set(entry, refs) }
      refs.set(setIdx, el)
    } else if (refs) {
      refs.delete(setIdx)
      if (!refs.size) setRefs.current.delete(entry)
    }
  }
  // The one-time swipe hint (v1.3.11): the first time the screen shows an unticked set with swiping
  // on, that row nudges toward delete and toward copy, with a chip under it saying so. Seen once
  // per person (S.hints, synced), not per device. In Cards only the exercise on screen qualifies.
  // It waits for a quiet moment: the nudge moves the row, and a tick tapped while it moves lands
  // where the circle was a moment ago, so the tap is lost (iOS UI test, CI 10-13: the first set
  // ticked a second after the workout opened never ticked). HINT_QUIET_MS without a touch first.
  const hintSeen = !!(S.hints && S.hints.swipeSets)
  const hintTm = useRef(null)
  useEffect(() => {
    if (!wc.swipeSets || hintSeen || !A.entries.length) return
    const startedAt = Date.now()
    let tm = null
    const quietIn = () => Math.max(HINT_DELAY_MS - (Date.now() - startedAt), lastTouchAt + HINT_QUIET_MS - Date.now())
    const later = () => {
      const wait = quietIn()
      if (wait > 0) { tm = setTimeout(later, wait); return }
      show()
    }
    const show = () => {
      const A2 = useStore.getState().S.active
      if (!A2 || useStore.getState().S.hints?.swipeSets) return
      const c = Math.min(Math.max(A2.cur || 0, 0), A2.entries.length - 1)
      const shownUnit = unitOf(supersetUnits(A2.entries), c)
      const order = listMode ? [c, ...A2.entries.keys()] : shownUnit
      let at = null
      for (const k of order) {
        const j = A2.entries[k]?.sets.findIndex(x => !x.done) ?? -1
        if (j >= 0) { at = { idx: k, i: j }; break }
      }
      if (!at) return
      update(s => { s.hints = { ...(s.hints || {}), swipeSets: true } })
      const id = Date.now()
      setUI({ swipeHint: { ...at, id } })
      clearTimeout(hintTm.current)
      hintTm.current = setTimeout(() => { if (useUI.getState().swipeHint?.id === id) setUI({ swipeHint: null }) }, 6000)
    }
    later()
    return () => clearTimeout(tm)
  }, [wc.swipeSets, hintSeen, A.entries.length, cur, listMode])
  useEffect(() => () => { clearTimeout(hintTm.current); setUI({ swipeHint: null, setFlash: null }) }, [])
  useEffect(() => {
    const liveEntries = new Set(A.entries)
    for (const entry of exRefs.current.keys()) {
      if (!liveEntries.has(entry)) exRefs.current.delete(entry)
    }
    for (const entry of setRefs.current.keys()) {
      if (!liveEntries.has(entry)) setRefs.current.delete(entry)
    }
  })
  // What this render shows, for a scroll that may run after it (below): the store clones the
  // whole state on every write and the ref maps above are keyed by entry object, so an entry
  // kept from an earlier render can be a key nothing is under any more.
  const shown = useRef(null)
  shown.current = { entries: A.entries, cur }
  // The marker's index when the effect below last ran. The effect also runs on mount, when two
  // exercises are paired, on List → Cards and when a unit is moved up or down. Each of those used
  // to ask for the same scroll, and a sheet closing in the same tap (the weigh-in sheet a session
  // starts through, the exercise ⋯ menu, the Layout menu) undid it on the spot. Once the scroll
  // waits for that restore they would land, and a session started through the weigh-in sheet
  // would open with its header off screen. So a run the marker did not cause scrolls only a row
  // that is off screen, and never while a sheet is still putting the page back. Coming back to
  // the session with the row below the fold still brings it back, as it always did.
  const lastCur = useRef(null)
  useEffect(() => {
    // Judged by index alone. A unit moved up or down carries the marker's index with it, and
    // moveUnitAt records the new index here itself before this runs, so that reads as no move;
    // a superset of two rows of the same exercise still reads the tick from one to the other as
    // a move.
    const was = lastCur.current
    lastCur.current = cur
    const moved = was != null && was !== cur
    if (!isSuperset) return
    // A superset is one card in every layout, so moving the marker from one member to the next
    // does not change which `.wl-unit` is current: the list's own scroll (to `.wl-unit.cur`)
    // stands still, and the partner's row stays below the fold. The member rows carry their refs
    // in the list too, so the next member's row is brought into view here the same way the cards
    // view does it — but only when the marker moved WITHIN this superset (member → member). A
    // move that leaves the unit (the next unit after a round, revealCur) is the list's own job,
    // and mount/pairing/layout switches are not moves at all, where the list leaves "current" put.
    if (listMode && (!moved || !unit.includes(was))) return
    // A run the marker did not cause, with a sheet closing in the same tap, never scrolled: the
    // restore undid it. Keep that by not asking at all. Asking after the restore and then judging
    // the row would centre a first row that a tall first block (a note, "Last time", the
    // progression line) pushes partly under the tab bar, and scroll the header away.
    if (!moved && scrollRestorePending()) return
    // Rating the set (RIR or RPE, one picker) closes the sheet and ticks the set in one tap, and
    // the sheet's un-pin puts the page back where it stood, now and once more a frame later
    // (components/Modals.jsx). A scroll asked for in this same commit was undone a few ms later,
    // every time, and the partner's row stayed below the fold. With no sheet closing in the last
    // third of a second, afterScrollRestore runs this at once, as the tick always did.
    return afterScrollRestore(() => {
      const { entries, cur: at } = shown.current
      const entry = entries[at]
      // Cards centres the actionable set row so a tall first block does not push it off; the list
      // has the whole session stacked under a pinned header, so it brings the next member's
      // exercise block (its name first) up under the header, not the set field — you want to see
      // which exercise you are on, then the row. Fall back to the row/block the other way round.
      const firstIncomplete = entry?.sets.findIndex(s => !s.done) ?? -1
      const setIdx = firstIncomplete >= 0 ? firstIncomplete : (entry?.sets.length ?? 0) - 1
      const row = setIdx >= 0 && setRefs.current.get(entry)?.get(setIdx)
      const block = exRefs.current.get(entry)
      const el = listMode ? (block || row) : (row || block)
      if (!el || typeof el.scrollIntoView !== 'function') return
      if (!moved && rowOnScreen(el)) return
      // In the list the header is pinned over the page: land the block below it (block:'start',
      // fed the header's current height like scrollToUnit) rather than behind it. Cards has no
      // pinned header, so the actionable row is centred as it was.
      if (listMode) {
        const hdrH = hdrRef.current?.offsetHeight
        if (hdrH) listRef.current?.style.setProperty('--whdr-h', hdrH + 'px')
        const still = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
        el.scrollIntoView(still ? { block: 'start' } : { block: 'start', behavior: 'smooth' })
      } else {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' })
      }
    })
  }, [cur, isSuperset, listMode, A.entries.length])
  // The list opens at the exercise you are on, not at the top of the session (issue #224): you
  // switch to it mid-workout to look at what comes before and after. Only on the way in — once
  // the list is open, "current" moves because you tick rows in it, and a list that scrolls
  // itself under your thumb is worse than one that stays put. List ↔ Compact counts as a way
  // in: the rows change height, so the same scroll offset lands somewhere else.
  //
  // The scroll waits for the next frame rather than running in the effect itself. App.jsx
  // restores the route's remembered position in a frame it asked for during the same commit
  // (a back navigation), and a sheet closing (⋯ → Layout → List) puts the page back
  // where it was before the sheet opened, in an effect cleanup that runs before this one —
  // both would win over a scroll made right here. A frame asked for now runs after theirs.
  const listRef = useRef(null)
  const hdrRef = useRef(null)
  const [visibleExercise, setVisibleExercise] = useState(cur)
  useEffect(() => { setVisibleExercise(cur) }, [cur, listMode, A.id])
  useEffect(() => {
    if (!listMode) return
    let frame
    const measure = () => {
      frame = undefined
      const line = (hdrRef.current?.getBoundingClientRect().bottom || 0) + 24
      const rows = [...(listRef.current?.querySelectorAll('.wl-unit') || [])]
        .map(el => ({ index: Number(el.dataset.exidx), rect: el.getBoundingClientRect() }))
        .filter(({ rect }) => rect.height > 0 && rect.bottom > line && rect.top < window.innerHeight)
      if (rows.length) setVisibleExercise(rows[0].index)
    }
    const onScroll = event => {
      // Revealing a chip scrolls the header horizontally, not the exercise list.
      if (event.target instanceof Node && hdrRef.current?.contains(event.target)) return
      if (frame === undefined) frame = window.requestAnimationFrame(measure)
    }
    window.addEventListener('scroll', onScroll, { passive: true, capture: true })
    window.addEventListener('resize', onScroll)
    return () => {
      window.removeEventListener('scroll', onScroll, true)
      window.removeEventListener('resize', onScroll)
      if (frame !== undefined) window.cancelAnimationFrame(frame)
    }
  }, [listMode, A.id])

  useEffect(() => {
    if (!listMode) return
    const schedule = callback => window.requestAnimationFrame
      ? window.requestAnimationFrame(callback)
      : window.setTimeout(callback, 0)
    const cancel = frame => window.cancelAnimationFrame
      ? window.cancelAnimationFrame(frame)
      : window.clearTimeout(frame)
    // scrollToUnit (below) clears the sticky header at whatever height it has right now.
    const frame = schedule(() => scrollToUnit(listRef.current?.querySelector('.wl-unit.cur')))
    return () => cancel(frame)
  }, [workoutView])

  const total = setUnitsTotal(A.entries)
  const done = setsDoneActive(A)
  // The volume so far (#774), in the header every layout shares. It shows from the first second
  // whenever the session holds something to weigh, so nothing moves when the first set is
  // ticked; runs, holds and bodyweight work alone have no tonnage to show.
  const vol = sessionVolume(A, S)
  const weighable = vol > 0 || A.entries.some(e => { const c = { ...(e.target || {}), id: e.id }; return modeOf(c) === 'reps' && !isBw(c) })

  // Every change to the session goes through lib/active-session.js — the same operations the
  // training home uses, so a set logged in either place is the same write.
  const mutEntry = sessionMutEntry
  const setField = sessionSetField
  const addSet = sessionAddSet
  const removeSet = sessionRemoveSet
  const addWarmup = sessionAddWarmup
  const toggle = sessionToggle
  const checkedToggle = sessionCheckedToggle
  const startTimed = sessionStartTimed
  const modeAt = idx => modeOf({ ...(A.entries[idx].target || {}), id: A.entries[idx].id })
  // The set-number menu's Remove and the swipe both go through deleteActiveSet, Undo and all.
  const removeSetAt = (idx, i) => deleteActiveSet(idx, i, { editing })
  const pairAt = (first, second) => update(s => {
    if (focusMode) focusPointerEpoch.current++
    s.active.entries = pairAdjacent(s.active.entries, first, second)
  })
  const unpairAt = idx => update(s => {
    if (focusMode) focusPointerEpoch.current++
    s.active.entries = unpairSuperset(s.active.entries, idx)
  })
  const onPairPrev = !isSuperset && cur > 0 ? () => pairAt(cur - 1, cur) : null
  const onPairNext = !isSuperset && cur < A.entries.length - 1 ? () => pairAt(cur, cur + 1) : null
  // `member`: the exercise ⋯ menu's move, which reorders a superset member inside its superset
  // (lib/active-workout-order.js moveActiveWorkoutEntry). The buttons below the exercise move the
  // whole unit. Both return the same index permutation, so everything below remaps the same way.
  const moveUnitAt = (at, direction, member = false) => {
    const ui = useUI.getState()
    const active = useStore.getState().S.active
    const canMove = member ? canMoveActiveWorkoutEntry : canMoveActiveWorkoutUnit
    if (ui.work || !canMove(active, at, direction)) return
    // Invalidate an old timed callback before indexes shift. A running rest is not cancelled:
    // it belongs to an exercise (timer.forIdx), and that exercise only changes position.
    ui.stopWork()
    focusPointerEpoch.current++
    update(s => { remapMoved(s, (member ? moveActiveWorkoutEntry : moveActiveWorkoutUnit)(s.active, at, direction)) }, true)
  }
  // What every move does after the entries changed places: per-index state follows its entry.
  const remapMoved = (s, moved) => {
    if (!moved) return
    // The marker follows its unit: the superset card's scroll must not read that as a move.
    lastCur.current = s.active.cur
    const rest = useUI.getState().timer
    if (rest && rest.forIdx != null) {
      const forIdx = moved.indices.indexOf(rest.forIdx)
      if (forIdx >= 0) useUI.setState({ timer: { ...rest, forIdx } })
    }
  }
  // The list layout's hold-to-move (lib/use-list-reorder.js, the same gesture as Plan, the
  // rotation and Customize): hold an exercise's header line, or press its grip, and drag the
  // whole exercise or superset to its new place (Discord 2026-11-21). `to` is the unit's index
  // after the move. Not while a timed set runs: it writes by index.
  const moveUnitTo = (fromUnit, toUnit) => {
    const ui = useUI.getState()
    const at = units[fromUnit]?.[0]
    if (ui.work || at == null) return
    ui.stopWork()
    focusPointerEpoch.current++
    update(s => { remapMoved(s, moveActiveWorkoutUnitTo(s.active, at, toUnit)) }, true)
  }
  const unitReorder = useListReorder(units.length, moveUnitTo)

  const moveCurrentUnit = direction => moveUnitAt(cur, direction)

  // "Don't count for progression" from an exercise's ⋯ menu (Discord, asierlama: an injury day).
  // It stamps the entry's `noProg`, the flag a deload routine freezes onto its entries: the saved
  // workout keeps it (finish-workout.js), and the next prescription and "last time" read past
  // this entry (history.js entryExcluded). This exercise, this session; the routine is untouched.
  // Unlike a deload's, its rows keep the prescription through any rebuild (builtOutOfProgression),
  // so switching it off again leaves the numbers this session should count at. Counting one
  // exercise again also ends "the whole workout" from the header ⋮ (lib/session-noprog.js).
  const setNoProg = (idx, on) => update(s => setEntryNoProg(s.active, idx, on))
  // A deload or rehab routine keeps its own exercises out (RoutineEdit). That is the routine's
  // setting, so its entries get the marker but no switch.
  const routineKeepsOut = e => !!e?.rid && S.routines.some(r => r.id === e.rid && r.excludeFromProgression === true)
  // The same for the whole session from the header ⋮ (Discord, asierlama: "exclude the current
  // workout" on an injury day): every exercise gets the marker, and one added later joins them.
  // Absent when a deload or rehab routine already keeps every exercise out, since nothing is left
  // for the switch to change. Off counts them all again, apart from those.
  const noProgSwitchable = !A.entries.length || A.entries.some(e => !routineKeepsOut(e))
  const toggleSessionNoProg = () => update(s => setSessionNoProg(s.active, !sessionNoProg(s.active), routineKeepsOut))
  // Warm-ups added in the session, and the rest or note edited on the exercise's settings sheet
  // from inside it, belong to this session only: the routine is the plan, and finishing never
  // edits it (lib/session-routines.js). This is the explicit way to keep them — an item in the
  // exercise's ⋯ menu, there only while the routine's slot says something else than the session
  // did. Sets, reps and weight are not part of it (routineChangesFromEntry).
  const restWord = v => (Number(v) > 0 ? fmtRest(v) : Number(v) < 0 ? t('No timer') : t('Default ({0})', fmtRest(S.restSec)))
  const routineUpdateFor = idx => {
    const entry = A.entries[idx]
    const routine = !editing && entry?.rid ? S.routines.find(r => r.id === entry.rid) : null
    const found = routine ? routineChangesFromEntry(routine, A.entries, idx, barFloor(S, entry.id)) : null
    if (!found) return null
    const activeId = A.id
    const entryId = entry.id
    return {
      // A rest reads as the wheel shows it: "3:00", and 0 (no rest of its own) as the default.
      sub: found.changes.map(c => c.key === 'note' ? t('Note')
        : c.key === 'warmupRows' ? t('Warm-ups') + ' → ' + ownRowsLine(c.to, t('Bar'))
        : c.key === 'warmupSets' ? t('Warm-up sets') + ' ' + c.from + ' → ' + c.to
        : t('Rest') + ' ' + restWord(c.from) + ' → ' + restWord(c.to)).join(' · '),
      run: () => confirmSheet({
        title: t('Update “{0}”?', routine.name),
        message: t('Copy this exercise’s warm-up sets, and the rest and note from its Exercise settings, into the routine. A note added for today stays with this workout. Your workout history is kept.'),
        confirmText: t('Update routine'),
        onConfirm: () => {
          let applied = null
          update(s => {
            // The sheet can outlive the workout, or the exercise at this index: fail closed.
            const target = s.routines.find(r => r.id === routine.id)
            if (!target || s.active?.id !== activeId || s.active.entries?.[idx]?.id !== entryId) return
            applied = updateRoutineFromEntry(target, s.active.entries, idx, barFloor(s, entryId))
          })
          if (applied) useUI.getState().toast(t('Routine updated'))
        },
      }),
    }
  }

  // "Keep these warm-ups" (#525): the rows on screen become the routine slot's own block, as a
  // share of today's first work weight. Only on a planned exercise with warm-ups to keep.
  const keepWarmupsFor = idx => {
    const entry = A.entries[idx]
    const routine = !editing && entry?.rid ? S.routines.find(r => r.id === entry.rid) : null
    if (!routine || !(entry.sets || []).some(isWarmupRow)) return null
    const at = routineSlotIndex(routine, A.entries, idx)
    if (at < 0) return null
    const rows = ownWarmupsChange(routine.ex[at], entry, barFloor(S, entry.id), { force: true })
    if (!rows) return null
    const activeId = A.id, entryId = entry.id
    return () => {
      let kept = false
      update(s => {
        const target = s.routines.find(r => r.id === routine.id)
        if (!target || s.active?.id !== activeId || s.active.entries?.[idx]?.id !== entryId) return
        const slot = target.ex[routineSlotIndex(target, s.active.entries, idx)]
        if (!slot) return
        keepOwnWarmups(slot, rows)
        kept = true
      })
      if (kept) useUI.getState().toast(t('Kept. Same warm-ups next time, scaled to your work weight.'))
    }
  }

  // One prop object per entry so the card and list layouts share the exact same wiring. The
  // exercise-level actions (swap, move, remove) address the entry itself, so the "more" menu of
  // a superset member acts on that member, not on whatever the marker happens to point at.
  const swapExercise = idx => {
    if (focusMode) focusPointerEpoch.current++
    // The Coach, for a machine that's taken (#1003): the same door as the ⋯ menu's Ask the Coach.
    const coachOk = coachGate.ok && hasConsent(S) && !editing && (A.entries[idx]?.sets || []).some(x => !isWarmupRow(x) && !x.done)
    if (coachOk) swapActiveWorkoutExercise(idx, { askCoach: () => workoutCoachSheet(idx, 'busy') })
    else swapActiveWorkoutExercise(idx)
  }
  const blockProps = idx => ({
    editing,
    onSwap: () => swapExercise(idx),
    onSwapBackup: id => {
      if (focusMode) focusPointerEpoch.current++
      swapActiveWorkoutToBackup(idx, id)
    },
    onMoveUp: () => moveUnitAt(idx, -1, true),
    onMoveDown: () => moveUnitAt(idx, 1, true),
    canMoveUp: canMoveActiveWorkoutEntry(A, idx, -1),
    canMoveDown: canMoveActiveWorkoutEntry(A, idx, 1),
    onRemoveExercise: () => confirmRemoveExercise(idx),
    busy: working,
    onToggle: (i, onFocusProgress) => checkedToggle(idx, i, undefined, { onFocusProgress }),
    onToggleSide: (i, side, onFocusProgress) => checkedToggle(idx, i, side, { onFocusProgress }),
    onField: (i, f, v) => setField(idx, i, f, v),
    onMutateSet: (i, fn) => mutEntry(idx, entry => { entry.sets[i] = fn(entry.sets[i]) }),
    onAddSet: () => addSet(idx),
    onRemoveSet: () => removeSet(idx),
    onAddWarmup: () => addWarmup(idx),
    onKeepWarmups: keepWarmupsFor(idx),
    // Only with the Coach set up and agreed to, live (not a past workout), and something left to do.
    onAskCoach: coachGate.ok && hasConsent(S) && !editing && (A.entries[idx]?.sets || []).some(x => !isWarmupRow(x) && !x.done)
      ? () => workoutCoachSheet(idx) : null,
    onRemoveSetAt: i => removeSetAt(idx, i),
    onCopySetAt: i => copyActiveSet(idx, i),
    onStartTimed: (i, onFocusProgress) => startTimed(idx, i, onFocusProgress),
    onProgressionSettings: editing ? null : () => openProgressionSettings(idx),
    onRest: editing ? null : () => openExerciseRest(idx),
    onNoProg: routineKeepsOut(A.entries[idx]) ? null : on => setNoProg(idx, on),
    routineUpdate: routineUpdateFor(idx),
  })
  const selectFocusEntry = idx => update(s => { if (s.active) s.active.cur = idx })
  const advanceFocusUnit = () => update(s => {
    if (!s.active) return
    const next = nextUnfinishedUnit(s.active.entries, supersetUnits(s.active.entries), s.active.cur)
    if (next) s.active.cur = next[0]
  })
  const navigateUnit = direction => {
    const targetFor = active => {
      if (!active || !Array.isArray(active.entries) || !Number.isInteger(active.cur)) return null
      if (active.cur < 0 || active.cur >= active.entries.length) return null
      const freshUnits = supersetUnits(active.entries)
      const freshUnitIdx = freshUnits.findIndex(candidate => candidate.includes(active.cur))
      // Cards and Focus may jump over finished exercises (Settings, "Skip completed exercises").
      return freshUnitIdx < 0 ? null : freshUnits[stepUnitIndex(active.entries, freshUnits, freshUnitIdx, direction, skipDone)]?.[0] ?? null
    }
    if (targetFor(useStore.getState().S.active) == null) return
    update(s => {
      const target = targetFor(s.active)
      if (target != null) s.active.cur = target
    })
  }
  // List mode shows every unit at once, so the "current" exercise is chosen by tapping
  // "Set current" on its header instead of Prev/Next. The bottom Move/Swap/Remove actions
  // keep operating on it, and completing sets still advances it on its own.
  // The tap only moves the mark: the layout stays the one you picked (#641). It used to go back
  // to cards when the list was picked for this session only (#260), and people who chose the list
  // from the ⋮ menu read that as the app throwing their choice away. Cards are one tap away in
  // that same menu.
  const focusUnit = firstIdx => update(s => {
    if (!s.active) return
    s.active.cur = firstIdx
  })
  // The header ⋮ re-lays-out the running session without touching the saved default
  // (Settings → During a workout → Workout view). It writes s.active.workoutView, which the
  // render above prefers over S.workoutView.
  const setWorkoutView = v => update(s => { if (s.active) s.active.workoutView = v })
  const LAYOUT_LABEL = {
    cards: t('Cards'),
    list: t('List'),
    compact: t('Compact'),
    focus: t('Focus'),
  }
  const openLayoutMenu = () => menuSheet({
    title: t('Layout'),
    items: [
      { icon: 'layout', label: t('Cards'), on: workoutView === 'cards', onClick: () => setWorkoutView('cards') },
      { icon: 'list', label: t('List'), on: workoutView === 'list', onClick: () => setWorkoutView('list') },
      { icon: 'compact', label: t('Compact'), on: workoutView === 'compact', onClick: () => setWorkoutView('compact') },
      { icon: 'target', label: t('Focus'), on: workoutView === 'focus', onClick: () => setWorkoutView('focus') },
      listMode && { icon: 'minimize', label: t('Collapse completed exercises'),
        sub: t('Keep the current exercise open'), on: collapseOn,
        onClick: () => update(s => { if (s.active) s.active.collapseCompleted = !collapseOn }) },
    ],
  })
  // Logging a past workout (#284): the sets were done days ago, so one tap ticks them all and
  // offers the finish, the same sheet the last set of a live session opens. What went
  // differently is still edited on the rows before finishing.
  const markAllDone = () => {
    update(s => { if (s.active) s.active.entries = markAllSetsDone(s.active.entries) }, true)
    rebaseSessionMarks()
    workoutCompleteSheet()
  }
  // The same tick in a live session, for whoever logs after training (Discord "Tick a whole
  // day's training in one go"). It asks first, since one stray tap would otherwise tick a whole
  // workout, and the toast can put the sets back the way they were. No rest timer starts: the
  // sets are ticked in the state, not one by one through the row's tick.
  const setsLeft = A.entries.reduce((n, e) => n + (e.sets || []).filter(s => !s.done).length, 0)
  const askMarkAllDone = () => confirmSheet({
    title: t('Tick every set?'),
    message: t('The {0} sets still open get ticked as planned. No rest timers start.', setsLeft),
    confirmText: t('Tick them all'),
    onConfirm: () => {
      const before = useStore.getState().S.active
      const id = before?.id
      const entries = before?.entries
      markAllDone()
      useUI.getState().toast(t('Every set ticked'), { action: t('Undo'), onAction: () => {
        update(s => { if (s.active && s.active.id === id) s.active.entries = entries })
        rebaseSessionMarks()
      } })
    },
  })
  // Adds an exercise after the current unit: the button under the session and the ⋯ menu's Add.
  const addExercise = () => exercisePicker((ex, quick) => {
    // A freehand add inherits the current unit's routine (its `rid`) so it lands in that
    // routine's block in a combined session and gets a real prescription; a routine-less
    // freestyle session has no `rid` to inherit. It inherits the block's `noProg` too: an
    // exercise added to a rehab or deload routine's block is kept out of progression like the
    // rest of it, the way a swap or an edit there is — it takes the routine's own numbers and
    // never becomes the baseline the regular sessions progress from. An exercise kept out by
    // hand (its ⋯ menu) is that exercise's own choice for today and is not passed on; a session
    // kept out as a whole (the header ⋮) takes the new one with it (joinSessionNoProg).
    const curEntry = A.entries[A.cur]
    const curRid = curEntry?.rid
    const routine = curRid ? S.routines.find(r => r.id === curRid) : null
    const freestyle = !routine
    const noProg = !freestyle && builtOutOfProgression(curEntry, routine)
    // Freestyle has no routine prescription to apply: show the last target in the config
    // sheet and carry its completed rows forward. A planned session uses its configured
    // target when progression is off, while progression-enabled sessions keep their path.
    const seed = freestyle ? freestyleConfig(sessionHistory(S), { id: ex.id, ...pickedExerciseConfig(ex.id, undefined, S) }) : null
    const commit = cfg => {
      if (focusMode) focusPointerEpoch.current++
      update(s => {
        // A planned session builds the exercise the way its routine would (prescription, reps
        // source, target); freestyle reproduces what you did last time (buildSessionEntry).
        const built = buildSessionEntry(s, ex.id, cfg, routine, curEntry)
        const insertAt = insertionIndexAfterCurrentUnit(supersetUnits(s.active.entries), s.active.cur, s.active.entries.length)
        // `addedInSession`: the finish summary offers to keep it in the routine (#592).
        s.active.entries.splice(insertAt, 0, joinSessionNoProg(s.active, { id: ex.id, ...built, ...(curRid ? { rid: curRid, addedInSession: true } : {}), ...(noProg ? { noProg: true } : {}) }))
        s.active.cur = insertAt
        useUI.getState().shiftRestOwner(insertAt, 1)
      })
    }
    // The "+" on a picker row reads as "add this now" — routed through the same detail
    // sheet before, so it added nothing until you'd scrolled past it and found the real
    // button. Quick-add commits with the same default (or, freestyle, last-session) config
    // the sheet would have opened with; tapping the row still opens that sheet for anyone
    // who wants to set sets/reps first.
    if (quick) { commit(seed || pickedExerciseConfig(ex.id, undefined, S)); useUI.getState().toast(t('“{0}” added to {1}', exerciseNameText(ex), routine ? routine.name : t('Freestyle'))) }
    // The confirm names what it changes: this workout, never the routine behind it.
    else exConfigSheet(ex, null, commit, null, routine, seed, null, t('Add to this workout'), { freestyle: freestyle ? 'add' : false })
  })
  // Ending the session without saving it, from the Finish sheet only. It used to end the header ⋯
  // as a red trash too, right where the exercise ⋯ keeps Remove exercise, and after a hard session
  // the two got mixed up (#751).
  // Named for the watch first: gone from its snapshot it would look finished, and be saved to Apple Health (#776).
  // The watch's own Discard (confirmed there) runs this too.
  const discardNow = () => { markDiscarded(useStore.getState().S.active?.id); update(s => { s.active = null }); stopRest(); stopWork(); nav('/training') }
  const discardWorkout = () => confirmSheet({
    title: t('Discard workout?'), message: t('The sets you logged in this session will be lost.'), confirmText: t('Discard'), danger: true,
    onConfirm: discardNow,
  })
  // Which gym this session is at (#808): small in the header, one tap to switch, only with two gyms
  // or more. A saved workout being edited shows where it was done and does not switch. Switching
  // mid-session asks first, then moves the sets not done yet onto that gym's plates and dumbbells.
  const gyms = gymsOf(S)
  const gymNow = activeGym(S)
  const gymSwitchable = !editing && !A.backfill && gyms.length > 1
  const sessionPin = gymNoteFor(sessionGymView(S))
  const gymShown = editing ? (A.gym?.name || null) : gymSwitchable && gymNow ? gymLabel(gymNow) : null
  const askSwitchGym = g => {
    if (!g || g.id === gymNow?.id) return
    confirmSheet({
      title: t('Switch to {0}?', gymLabel(g)),
      message: t('Sets you haven’t done yet move onto the plates, dumbbells and stacks there.'),
      confirmText: t('Switch'),
      onConfirm: () => {
        update(s => { if (switchGym(s, g.id)) reRoundOpenSets(s) })
        useUI.getState().toast(t('Using {0} equipment', gymLabel(g)))
      },
    })
  }
  const openGymMenu = () => menuSheet({
    title: t('Gym'),
    items: gyms.map(g => ({ icon: 'house', label: gymLabel(g), on: g.id === gymNow?.id, onClick: () => askSwitchGym(g) })),
  })
  // The header ⋯, in groups: the settings you change at the gym first (their own sheet, the same
  // values as Settings), then what you do to this workout most: add an exercise, write the
  // session note, switch the layout. Adding a whole routine, renaming and keeping the session out
  // of progression are once-in-a-while and fold under More (v1.4.4). Nothing in it throws the
  // session away: that is the Finish sheet's (#751).
  // Layout here stays this session's own (s.active.workoutView); the settings sheet's Layout is
  // the saved one.
  // Pause (#976, lib/workout-pause.js): the workout clock stops, and so do the rest, a hold and its
  // count-in with their alerts. Resume picks them all up where they stood.
  const togglePause = () => {
    const ui = useUI.getState()
    if (isPaused(useStore.getState().S.active)) {
      update(s => { if (s.active) resumeWorkout(s.active) })
      ui.resumeAuto()
    } else {
      update(s => { if (s.active) pauseWorkout(s.active) })
      ui.pauseAuto()
    }
  }
  const openViewMenu = () => menuSheet({
    sections: [
      { items: [
        { icon: 'gear', accent: true, chevron: true, label: t('Workout settings'),
          sub: [S.restSec > 0 ? t('{0} rest', fmtRest(S.restSec)) : t('No rest timer'), S.sound ? t('Sound') : t('Silent')].join(' · '),
          onClick: workoutSettingsSheet },
      ] },
      { items: [
        canPause(A) && { icon: paused ? 'play' : 'pause', label: paused ? t('Resume workout') : t('Pause workout'),
          sub: paused ? undefined : t('The clock and the rest wait for you'), onClick: togglePause },
        A.backfill && A.entries.length > 0 && { icon: 'checkCircle', label: t('Mark all sets done'), onClick: markAllDone },
        { icon: 'plusCircle', label: t('Add exercise'), onClick: addExercise },
        { icon: 'note', label: A.note ? t('Edit session note') : t('Add session note'), onClick: sessionNoteSheet },
        { icon: 'layout', label: t('Layout'), sub: LAYOUT_LABEL[workoutView] || LAYOUT_LABEL.cards, onClick: openLayoutMenu },
      ] },
      { more: [{ items: [
        !editing && { icon: 'clipboard', label: t('Add routine'), sub: t('Bring another routine into this session'), onClick: addRoutineToSessionSheet },
        { icon: 'pencil', label: t('Rename workout'), onClick: renameWorkoutSheet },
        !A.backfill && !editing && setsLeft > 0 && { icon: 'checkCircle', label: t('Mark all sets done'), sub: t('Logging after training? Ticks the rest in one go'), onClick: askMarkAllDone },
        gymSwitchable && { icon: 'house', label: t('Gym'), sub: gymNow ? gymLabel(gymNow) : t('Pick a gym'), onClick: openGymMenu },
        noProgSwitchable && { icon: 'chartLineSlash', label: t('Don’t count for progression'), sub: t('Every exercise in this workout'), on: sessionNoProg(A), onClick: toggleSessionNoProg },
      ] }] },
    ],
  })
  // An exercise's own rest, from its ⋯ menu: the default, no timer, or a time of its own, as on
  // its settings sheet. Like everything edited on the exercise from inside the session it is this
  // session's; the menu's Update routine offers to keep it.
  const openExerciseRest = idx => {
    const state = useStore.getState().S
    const entry = state.active?.entries?.[idx]
    if (!entry) return
    const activeId = state.active.id
    const entryId = entry.id
    const own = ownExerciseRest(entry.target)
    const setRest = sec => update(s => {
      const e = s.active?.id === activeId ? s.active.entries?.[idx] : null
      if (!e || e.id !== entryId) return
      const { restSec: _sec, restOff: _off, ...target } = e.target || {}
      e.target = sec == null ? target : sec > 0 ? { ...target, restSec: sec } : { ...target, restOff: true }
    })
    menuSheet({
      title: t('Rest for this exercise'),
      items: [
        { icon: 'timer', label: t('Default ({0})', fmtRest(state.restSec)), on: own == null, onClick: () => setRest(null) },
        { icon: 'pause', label: t('No timer'), on: own === 0, onClick: () => setRest(0) },
        // The wheel opens on the rest that applies now (#735), 0:00 on it is no timer.
        { icon: 'clock', label: t('Pick a time'), on: own > 0, onClick: () => durationSheet({
          title: t('Rest for this exercise'), value: restWheelValue(own, state.restSec), max: REST_MAX, off: t('No timer'),
          onDone: v => setRest(v > 0 ? v : 0),
        }) },
      ],
    })
  }
  const openProgressionSettings = idx => {
    const state = useStore.getState().S
    const entry = state.active?.entries?.[idx]
    if (!entry) return
    const activeId = state.active.id
    const entryId = entry.id
    const entryCount = state.active.entries.length
    // A combined session's entries each carry a `rid`; progression settings read from that
    // entry's own routine, not a session-wide one.
    const routine = state.routines.find(r => r.id === entry.rid)
    // The sheet opens at the plan's sets and reps rather than today's prescription (see
    // plannedConfigOf), so saving it unchanged rebuilds the rows the entry already has.
    const opened = plannedConfigOf(entry)
    exConfigSheet(exOr(entryId), opened, cfg => {
      // Store updates clone the state tree. If this exact object is no longer at the captured
      // index, the list changed while the sheet was open; an id check alone cannot distinguish
      // duplicate occurrences of the same exercise, so fail closed before cloning again.
      // Every store write clones the tree (the bar-weight stepper inside this very sheet does
      // one), so object identity is useless here. Same workout, same list length and the same
      // exercise at the captured index is what "nothing shifted" means.
      const current = useStore.getState().S
      if (current.active?.id !== activeId || current.active.entries?.length !== entryCount || current.active.entries?.[idx]?.id !== entryId) return
      update(s => {
        const activeEntry = s.active?.id === activeId ? s.active.entries?.[idx] : null
        // The sheet may outlive its workout or entry. Never apply its result to whatever later
        // happens to occupy the same index.
        if (!activeEntry || activeEntry.id !== entryId) return
        const full = { ...cfg, id: activeEntry.id }
        // The weight the sheet showed is today's. Left as it was, it is not an edit of the plan's:
        // stamped as the plan, a later edit of the reps would restart from today's load as though
        // it had been typed in (nextPrescription), so the plan keeps its own.
        if ((cfg.weight || 0) === (opened.weight || 0) && activeEntry.planned?.weight != null) full.weight = activeEntry.planned.weight
        const activeRoutine = s.routines.find(r => r.id === activeEntry.rid)
        // A config without a set count keeps the rows the session already has.
        if (!(full.sets > 0)) full.sets = activeEntry.sets.filter(x => !isWarmupRow(x)).length || 1
        // The sheet edits sets, reps, weight and warm-ups as well as the rule — so the rows are
        // rebuilt from the new config exactly the way the session start builds them (same reps
        // source, same prescription, same stamped target, and in a workout logged into the past the
        // same history from before its day), and only what you already logged is
        // kept in place (done warm-ups first, then done work sets, then the fresh remainder).
        // Without a prescription only in a routine kept out of progression: an exercise kept out
        // by hand keeps its prescription, so its Undo leaves the numbers it should count at.
        // A freestyle exercise (no routine) follows only a rule picked on it: without one it is
        // rebuilt at the numbers the sheet was saved with, never at a linear step nobody picked (#910).
        const built = buildPlannedEntry(sessionHistory(s), full, activeRoutine, { noProg: (!activeRoutine && !full.prog) || builtOutOfProgression(activeEntry, activeRoutine) })
        const fresh = built.sets
        // A per-side set with one side ticked is logged work too, not a row to rebuild.
        const logged = x => x.done || x.sides?.L?.done || x.sides?.R?.done
        const doneWarm = activeEntry.sets.filter(x => logged(x) && isWarmupRow(x))
        const doneWork = activeEntry.sets.filter(x => logged(x) && !isWarmupRow(x))
        const freshWarm = fresh.filter(isWarmupRow)
        const freshWork = fresh.filter(x => !isWarmupRow(x))
        activeEntry.target = built.target
        activeEntry.plan = built.plan
        activeEntry.planned = built.planned
        if (built.carried) activeEntry.carried = true
        else delete activeEntry.carried
        activeEntry.sets = [...doneWarm, ...freshWarm.slice(doneWarm.length), ...doneWork, ...freshWork.slice(doneWork.length)]
      })
    }, null, routine, null, null, undefined, { freestyle: routine ? false : 'edit', keepOnClose: true })
  }

  // Remove a whole exercise from the session. The confirmation always asks first; in a
  // superset it asks WHICH exercise of the group to remove.
  const removeExercise = idx => { focusPointerEpoch.current++; removeActiveExercise(idx) }
  const confirmRemoveExercise = idx => {
    const e = A.entries[idx]
    if (!e) return
    const hasDone = (e.sets || []).some(s => s.done)
    confirmSheet({
      title: t('Remove {0}?', exerciseNameText(exOr(e.id))),
      message: hasDone
        ? t('The sets you logged for this exercise in this session will be lost.')
        : t('This removes the exercise from your current session.'),
      confirmText: t('Remove'), danger: true, onConfirm: () => removeExercise(idx)
    })
  }
  const removeExerciseSheet = () => {
    if (unit.length > 1) {
      useUI.getState().openSheet(close => (
        <div>
          <h3>{t('Remove exercise')}</h3>
          <div className="muted small" style={{ marginBottom: 12 }}>{t('Which exercise in this superset do you want to remove?')}</div>
          <div className="list">
            {unit.map(idx => <div key={idx} className="item" onClick={() => { close(); confirmRemoveExercise(idx) }}>
              <div className="grow"><div className={`tt ${exerciseNameClass(exOr(A.entries[idx]?.id))}`}>{exerciseNameFor(exOr(A.entries[idx]?.id))}</div></div>
              <Icon name="chevronRight" />
            </div>)}
          </div>
        </div>
      ))
    } else confirmRemoveExercise(cur)
  }

  // Timed sets, the chain of holds that run themselves and a hold restored after a reload all
  // belong to the session (lib/active-session.js), wherever the hold was started.
  useEffect(() => bindSessionHolds(), [])

  // The Apple Watch ticks sets through this same toggle (lib/watch-sync.js): the weight and reps it
  // logged go into the row first, then the tick runs as if tapped here (rest, high-water mark, the
  // end-of-workout sheet). A row already ticked only takes the numbers.
  const toggleRef = useRef(toggle)
  toggleRef.current = toggle
  // The time is the watch's: the phone may hear of the set much later (lib/finish-workout.js
  // sessionEnd reads the sets' times). The watch's Finish runs the phone's Finish and save.
  useEffect(() => bindWatchActions({
    setDone: (idx, i, { w, r, sec, side, at, hr, rpe, rir, restEnd }) => {
      if (useStore.getState().S.active?.editingWorkoutId) return   // a saved workout being edited is not the session
      const now = useStore.getState().S.active?.entries?.[idx]?.sets?.[i]
      // One side of a per-side set (a unilateral exercise): that side's numbers and its own tick.
      const oneSide = side && isSideSet(now) ? side : null
      const wasDone = oneSide ? now.sides[oneSide].done : now?.done
      // The same set ticked here after the watch did: the later tick wins, the heart rate still lands.
      // The effort the watch logged (lib/watch-sync.js effortFrom): RPE or RIR, never both.
      const eff = rpe != null ? ['rpe', rpe] : rir != null ? ['rir', rir] : null
      // The rest is decided on its own, by its stamp, whoever's numbers win the set: the rest the
      // watch started for this tick (restEnd) is the phone's too unless the rest changed here
      // since (lib/watch-sync.js watchTickRest). A watch that does not say: the lag rule, and only
      // for a rest this tick started here.
      const wid = useStore.getState().S.active?.id
      const restFor = (before, timer) => applyRestStep(useUI, watchTickRest({ before, timer, at, restEnd, restAt: restAtFor(wid) }), { wid, at: at || Date.now() })
      const watchRest = () => { if (restEnd !== undefined) { const tm = useUI.getState().timer; restFor(tm, tm) } }
      if (wasDone && at && setStamp(now) > at) {
        if (hr) mutEntry(idx, en => { if (en.sets[i]) en.sets[i].hr = hr })
        // the phone's rating wins, the watch's only fills a set that has none
        if (eff && !oneSide && now.rpe == null && now.rir == null) mutEntry(idx, en => { if (en.sets[i]) en.sets[i][eff[0]] = eff[1] })
        watchRest()
        return
      }
      mutEntry(idx, en => {
        const set = en.sets[i]
        if (!set) return
        if (oneSide) {
          if (w != null) en.sets[i] = setSideField(en.sets[i], oneSide, 'w', w)
          if (r != null) en.sets[i] = setSideField(en.sets[i], oneSide, 'r', r)
          if (eff) en.sets[i] = setSideField(en.sets[i], oneSide, eff[0], eff[1])
          return
        }
        if (w != null) set.w = w
        if (r != null) set.r = r
        if (sec != null) set.sec = sec   // a hold: the seconds it lasted on the watch
        if (eff) { delete set.rpe; delete set.rir; set[eff[0]] = eff[1] }
      })
      if (!wasDone) {
        const before = useUI.getState().timer
        toggleRef.current(idx, i, oneSide || undefined)
        // The rest is the watch's: it ends when the one the watch started for this set ends (or
        // there is none when the watch started none), counted from the tick at the wrist for a
        // watch that does not say (restLagSec), so a set done long ago starts no rest here now.
        // A rest changed here after that tick stands. Over already: stopped, not skipped (a skip
        // would count a hold in that nobody is about to do).
        restFor(before, useUI.getState().timer)
      } else watchRest()
      if (at || hr) mutEntry(idx, en => { const set = en.sets[i]; if (!(oneSide ? set?.sides?.[oneSide]?.done : set?.done)) return; if (at) set.at = at; if (hr) set.hr = hr })
    },
    finish: opts => { if (!useStore.getState().S.active?.editingWorkoutId) finishWorkoutNow(opts) },
    discard: () => { if (!useStore.getState().S.active?.editingWorkoutId) discardNow() },
    // The watch ended the workout as forgotten while it was being logged here (#904): kept running.
    idleKept: () => useUI.getState().toast(t('Your watch thought this workout was forgotten. It keeps going here.')),
  }), [])

  // The Lock Screen's Done (lib/live-activity.js) ticks its set through this same toggle, as if
  // tapped here (rest timer, high-water mark, the end-of-workout sheet). The time is the tap's: the
  // page may hear of it much later (lib/finish-workout.js sessionEnd reads the sets' times), and so
  // is the rest's start.
  const liveToggleRef = useRef(toggle)
  liveToggleRef.current = toggle
  // Log set from the notification, the Lock Screen or the Home Screen widget names a row, not a
  // side. On a per-side row that tick has to be its open sides' own ticks: a bare toggle marked the
  // row done with R still open, so the screen showed R unticked while the notification moved on
  // to the next set (QA66).
  const tickRowRef = useRef(null)
  tickRowRef.current = (idx, i, opts) => {
    const row = useStore.getState().S.active?.entries?.[idx]?.sets?.[i]
    const open = row && isSideSet(row) ? ['L', 'R'].filter(k => !row.sides?.[k]?.done) : []
    if (open.length) open.forEach(k => liveToggleRef.current(idx, i, k, opts))
    else liveToggleRef.current(idx, i, null, opts)
  }
  // − and + from a live widget on a plain set: this screen's own setter (cascade, warm-up ramp),
  // in the exercise's unit; a per-side set is left to lib/live-activity.js applyAdjust.
  const liveMoreRef = useRef(null)
  liveMoreRef.current = {
    addSet,
    togglePause,
    finish: () => { if (!useStore.getState().S.active?.editingWorkoutId) finishWorkoutSheet({ onDiscard: discardWorkout }) },
    adjust: (idx, i, field, v) => {
      const st = useStore.getState().S
      const e = st.active?.entries?.[idx]
      const row = e?.sets?.[i]
      if (!row || row.done || row.sides) return false
      if (field === 'w') setField(idx, i, 'w', shownWeight(st, e.id, v))
      else if (field === 'r') setField(idx, i, 'r', Math.max(0, Math.round(v)))
      else if (field === 'e') {
        const sc = EFFORT[effortOf(st)]
        if (!sc) return false
        mutEntry(idx, en => { const x = en.sets[i]; if (!x) return; delete x.rir; delete x.rpe; if (v >= 0) x[sc.f] = v })
      } else return false
      return true
    },
  }
  // Log set on the Home Screen widget: the same tick, once the widget's numbers are in the row
  // (lib/widget-logger.js puts them there first).
  useEffect(() => bindWidgetActions({
    setDone: (idx, i, { at }) => {
      const A = useStore.getState().S.active
      if (!A || A.editingWorkoutId || A.entries?.[idx]?.sets?.[i]?.done) return
      tickRowRef.current(idx, i, { quiet: true })
      if (at) mutEntry(idx, en => { const set = en.sets[i]; if (set?.done) set.at = at })
    },
  }), [])
  useEffect(() => bindLiveActions({
    setDone: (idx, i, { at }) => {
      const A = useStore.getState().S.active
      if (!A || A.editingWorkoutId || A.entries?.[idx]?.sets?.[i]?.done) return
      const restBefore = useUI.getState().timer
      // Log set on a hold that is running: the hold ends there, with what was held up to the tap.
      const wk = useUI.getState().work
      if (wk?.owner && wk.owner.idx === idx && wk.owner.i === i && useUI.getState().finishWorkEarly) { useUI.getState().finishWorkEarly(at || Date.now()); return }
      tickRowRef.current(idx, i)
      if (!at) return
      mutEntry(idx, en => { const set = en.sets[i]; if (set?.done) set.at = at })
      // The rest this tick started began at the tap, which the Lock Screen has been counting
      // down since: heard of late, it is shortened by that much, or over already.
      const rest = useUI.getState().timer
      const late = Math.floor((Date.now() - at) / 1000)
      if (late > 1 && rest && rest !== restBefore && !rest.ready && !rest.paused) useUI.getState().addRest(-late)
    },
    // Next exercise and Skip rest: what this screen's own Next and the rest bar's Skip do.
    next: idx => update(s => { if (s.active && !s.active.editingWorkoutId && s.active.entries?.[idx]) s.active.cur = idx }),
    restSkip: () => (useUI.getState().skipRest || useUI.getState().stopRest)(),
    // Stop auto on the Lock Screen: the chain ends, as with the bar's own button.
    autoStop: () => useUI.getState().stopAuto?.(),
    timer: () => useUI.getState().timer,
    // The live widget's other buttons (Settings > Workout > Live widget), each what its twin here does.
    restAdd: sec => useUI.getState().addRest(sec),
    addSet: idx => liveMoreRef.current.addSet(idx),
    pause: on => { if (on !== isPaused(useStore.getState().S.active)) liveMoreRef.current.togglePause() },
    finish: () => liveMoreRef.current.finish(),
    adjust: (idx, i, field, v) => liveMoreRef.current.adjust(idx, i, field, v),
  }), [])

  // After the finished exercise folded away (toggle, above): the new current one is the next thing
  // to do, so if it now sits under the header or low on the screen with little more than its title
  // showing, it glides up under the header. Where it is already in reach the page stays put. Run
  // after a closing sheet has put the page back (the effort picker ticks the set as it closes).
  const revealCur = useRef(false)
  // The session tells the page that a finished exercise folded away (lib/active-session.js), and
  // what is ticked when this page opens is the baseline for progress.
  useEffect(() => { resetSessionMarks(); return setSessionReveal(() => { revealCur.current = true }) }, [])
  useEffect(() => {
    if (!revealCur.current) return
    revealCur.current = false
    if (!listMode) return
    return afterScrollRestore(() => {
      const el = listRef.current?.querySelector('.wl-unit.cur')
      if (!el || typeof el.getBoundingClientRect !== 'function') return
      const top = el.getBoundingClientRect().top
      const under = hdrRef.current?.getBoundingClientRect?.().bottom || 0
      const screen = window.innerHeight || 0
      if (!screen || (top >= under && top <= screen * 0.55)) return
      scrollToUnit(el, true)
    })
  }, [cur])
  // Brings a list unit to the top of the screen, under the pinned header. The header grows when
  // the name wraps and by the chip row, so the unit's scroll margin (index.css) is fed its height
  // as it is right now. A jump the eye should follow glides, unless the system asks for less motion.
  const scrollToUnit = (el, glide) => {
    if (!el || typeof el.scrollIntoView !== 'function') return
    const hdrH = hdrRef.current?.offsetHeight
    if (hdrH) listRef.current?.style.setProperty('--whdr-h', hdrH + 'px')
    const still = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    el.scrollIntoView(glide && !still ? { block: 'start', behavior: 'smooth' } : { block: 'start' })
  }
  // A tap on a chip at the top (#323). Cards and Focus show one unit, so the chip makes it the one
  // on screen: the marker moves because you asked it to, never on its own. The list already shows
  // every unit, so there the chip scrolls to it and lights up, and "Current" stays where it was,
  // the same as scrolling there by hand; the frame wait is the one opening the list uses (above).
  const pickChip = chip => {
    if (listMode) {
      setVisibleExercise(chip.unit[0])
      // A folded unit opens as you jump to it: you tapped it to see it.
      if (collapsed.has(chip.key)) setUnitOpen(chip.key, true)
      const go = () => scrollToUnit(listRef.current?.querySelector(`.wl-unit[data-unit-key="${chip.key}"]`), true)
      if (window.requestAnimationFrame) window.requestAnimationFrame(go)
      else window.setTimeout(go, 0)
      return
    }
    if (chip.unit.includes(cur)) return
    update(s => { if (s.active) s.active.cur = chip.unit[0] })
  }
  // What the session hits so far (#670). It rides at the end of the chip row, which is taller
  // than it and scrolls sideways anyway, so it costs no height; the header bar has no width to
  // spare on a phone (a second line under the name). With the chips off it sits in the header.
  const sessionMap = wc.muscleMap ? <SessionMapButton entries={A.entries} body={S.body} /> : null
  const chipRow = wc.exerciseChips && A.entries.length > 0
    ? <div className="wchips-row"><WorkoutChips entries={A.entries} cur={listMode ? visibleExercise : cur} onPick={pickChip} />{sessionMap}</div>
    : null

  // Hardware keys (issue #133, lib/workout-keys.js): Space or Enter ticks the next set, ← and →
  // switch exercise. The listener is added once and calls the handler of the latest render, so
  // toggle() and navigateUnit() always see the session as it is now.
  const tabbed = useRef(false)
  const onKey = useRef(null)
  // In the list the "current" exercise can be off screen. A key that moves it brings it into
  // view the way opening the list does; ticking and tapping never scroll it (see above).
  const showCurrent = () => {
    if (!listMode) return
    const scroll = () => scrollToUnit(listRef.current?.querySelector('.wl-unit.cur'))
    // After the render that moves the marker, as the effect above waits for its frame.
    if (window.requestAnimationFrame) window.requestAnimationFrame(scroll)
    else window.setTimeout(scroll, 0)
  }
  const tickNext = () => {
    // A hold being timed: the key is its "Done", which logs what was actually held, once the
    // hold has run past its first moments (HOLD_KEY_GRACE_MS).
    const work = useUI.getState().work
    if (work) {
      if (Date.now() - (work.endsAt - work.total * 1000) >= HOLD_KEY_GRACE_MS) useUI.getState().finishWorkEarly()
      return true
    }
    const fresh = useStore.getState().S.active
    const next = nextOpenSet(fresh?.entries, fresh?.cur)
    if (!next) return true
    // The exercise on screen is finished: this press brings up the next one, and the one after
    // ticks its set. A key never logs a set for an exercise that was not in front of you.
    if (!next.current) { focusUnit(next.idx); showCurrent(); return true }
    // A timed set is started rather than ticked, as its play button does; the timer ticks it.
    if (!next.side && modeAt(next.idx) === 'time') startTimed(next.idx, next.i)
    else checkedToggle(next.idx, next.i, next.side)
    return true
  }
  onKey.current = event => {
    // A sheet on top owns the keyboard (Escape closes it, Enter confirms in it).
    if (useUI.getState().sheets.length) return false
    const action = workoutKeyAction(event, { tabbed: tabbed.current, rtl: document.documentElement.dir === 'rtl' })
    if (!action) return false
    event.preventDefault()
    if (action !== 'tick') { navigateUnit(action === 'next' ? 1 : -1); showCurrent(); return true }
    return tickNext()
  }
  useEffect(() => {
    // A Space that ticked must not also press the button a click left focus on. Preventing the
    // keydown is enough for Chrome; Firefox presses a button on the keyup, so that goes too.
    let spaceTaken = false
    const down = event => {
      if (event.key === 'Tab') { tabbed.current = true; return }
      const taken = onKey.current?.(event) === true
      if (event.key === ' ') spaceTaken = taken
    }
    const up = event => { if (event.key === ' ' && spaceTaken) { spaceTaken = false; event.preventDefault() } }
    const pointer = () => { tabbed.current = false }
    document.addEventListener('keydown', down)
    document.addEventListener('keyup', up)
    document.addEventListener('pointerdown', pointer, true)
    return () => {
      document.removeEventListener('keydown', down)
      document.removeEventListener('keyup', up)
      document.removeEventListener('pointerdown', pointer, true)
    }
  }, [])

  // A new profile's first workout asks once: one exercise per page, or the whole list.
  useEffect(() => {
    const st = useStore.getState()
    if (shouldAskLayout(st.S, { sandbox: !!st.tourSandbox, editing: !!editing })) askLayout()
  }, [])

  // Live-presence heartbeat so the admin dashboard can show who's training now. Signed-in only —
  // guests have no server session. Reads fresh state each tick so progress stays current.
  useEffect(() => {
    // The tour's practice workout is nobody's training: the dashboard never hears of it.
    if (!useStore.getState().user || editing || useStore.getState().tourSandbox) return
    let stopped = false
    const ping = active => {
      const A2 = useStore.getState().S.active
      if (!A2) return
      const u = supersetUnits(A2.entries)
      const c = Math.min(A2.cur, Math.max(0, A2.entries.length - 1))
      const ui = u.findIndex(x => x.includes(c))
      const tot = setUnitsTotal(A2.entries)
      api('/api/activity', { method: 'POST', body: JSON.stringify({
        active, name: A2.name, exIdx: ui + 1, exTotal: u.length,
        setsDone: setsDoneActive(A2), setsTotal: tot, startedAt: A2.start
      }) }).catch(() => {})
    }
    // The cleanup below runs on in-app navigation only. A closed tab, or a home-screen app swiped
    // away or killed by the phone, unmounts nothing, so "training now" kept the athlete until the
    // server's presence expiry, 70 s after they had gone. So the page going away sends the "left"
    // signal itself, and says why: `closed` on pagehide, which the server acts on at once, and
    // `hidden` on visibilitychange, because iOS kills a hidden home-screen app without a pagehide.
    // The server keeps a `hidden` athlete listed for 45 s and a heartbeat cancels it, so a hidden
    // page that keeps running (a phone locked between sets) goes on heartbeating and never blinks
    // off the list; an iOS app swiped away sends nothing after `hidden` and is gone in 45 s. Each
    // is sent once per hide, re-armed by a heartbeat; the pagehide of a close that went hidden
    // first still sends `closed`, and nothing follows `closed`. A page shown again heartbeats at once.
    let sent = null
    const live = () => { sent = null; ping(true) }
    const leave = reason => {
      if (sent === 'closed' || sent === reason) return
      sent = reason; beacon('/api/activity', { active: false, reason })
    }
    const onVisibility = () => { if (document.visibilityState === 'hidden') leave('hidden'); else if (sent && !stopped) live() }
    const onHide = () => leave('closed')
    const onShow = e => { if (e.persisted && sent && !stopped) live() }
    live()
    const iv = setInterval(() => { if (!stopped) live() }, 20000)
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('pagehide', onHide)
    window.addEventListener('pageshow', onShow)
    return () => {
      stopped = true; clearInterval(iv)
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('pagehide', onHide)
      window.removeEventListener('pageshow', onShow)
      // best-effort "left" signal: the beacon survives a tab close, fetch covers in-app nav
      beacon('/api/activity', { active: false, reason: 'navigated' })
      api('/api/activity', { method: 'POST', body: JSON.stringify({ active: false, reason: 'navigated' }) }).catch(() => {})
    }
  }, [])

  return <WorkoutScrollAnchor enabled={collapseOn} collapsed={[...collapsed].join(',')}>
    {/* In list mode the whole session scrolls under the header, so the header (name, clock,
        set counter, discard/finish, progress) stays pinned — the one thing you want in view
        while you are somewhere in the middle of a long stack. Cards mode never scrolls far. */}
    <div className={'whdr' + (listMode ? ' stick' : '')} ref={hdrRef}>
    {/* In season, a corner web under the header's own buttons (components/Seasonal.jsx). */}
    <SeasonDeco spot="workout-hdr" workout />
    {/* ⌄ leaves the screen and keeps the session running (the tab bar's Resume brings it back);
        in the editor of a saved workout it is the ✕ that closes the editor. Finish is a labelled pill
        rather than a check that looked like a set tick: it opens the Finish sheet (Finish and save,
        Discard, the only way to discard, #751), the editor's Save saves at once. */}
    <div className="hdr whdr-bar">
      {editing
        ? <button className="iconbtn" aria-label={t('Close editor')} title={t('Close editor')} onClick={() => exitWorkoutEdit()}><Icon name="xmark" /></button>
        : <button className="iconbtn" aria-label={t('Minimize')} title={t('Minimize')} onClick={() => nav('/training')}><Icon name="chevronDown" /></button>}
      <div className="whdr-mid"><div className="whdr-name"><span className="whdr-title">{A.name}</span></div><div className="sub">{(A.backfill || editing) ? fmtDate(A.d, true) : <>{paused && <span className="whdr-paused">{t('Paused')} </span>}<Elapsed start={A.start} pausedAt={A.pausedAt} /></>} · {t('{0} sets', done + '/' + total)}{!(A.backfill || editing) && isOn(S, 'health') && <LiveHeartRate />}</div>{gymShown && (gymSwitchable
        ? <button type="button" className="whdr-gym" onClick={openGymMenu} aria-label={t('Gym: {0}', gymShown)}><Icon name="house" />{gymShown}</button>
        : <span className="whdr-gym"><Icon name="house" />{gymShown}</span>)}</div>
      {!chipRow && sessionMap}
      {showLinkSign(A, editing, tourSandbox) && <LinkSign />}
      <button className="iconbtn" data-tour="workout-more" aria-label={t('Workout options')} title={t('Workout options')} onClick={openViewMenu}><Icon name="more" /></button>
      <button className="btn primary pill whdr-finish" data-tour="finish" aria-label={editing ? t('Save changes') : undefined}
        onClick={() => (editing ? finishWorkout() : finishWorkoutSheet({ onDiscard: discardWorkout }))}>{editing ? t('Save') : t('Finish')}</button>
    </div>
    {/* The volume so far rides at the end of the progress bar (#774): one line that never wraps,
        so a growing number cannot reflow the header the way a third item in the line above did
        on a 320 px phone. */}
    {weighable
      ? <div className="wprog-row"><div className="wprog"><i style={{ width: (total ? done / total * 100 : 0) + '%' }} /></div>
        <span className="wvol" data-session-volume>{fmtVol(vol, S.unit)}</span></div>
      : <div className="wprog"><i style={{ width: (total ? done / total * 100 : 0) + '%' }} /></div>}
    {/* In the list the chips ride in the pinned header, so any exercise is one tap away from
        anywhere in a long stack. */}
    {listMode && chipRow}
    </div>
    {/* Paused (#976): said plainly, with the one thing to do about it. Set a set done and it resumes too. */}
    {paused && <div className="wpause" role="status">
      <span className="wpause-i" aria-hidden="true"><Icon name="pause" /></span>
      <div className="wpause-m"><div className="wpause-t">{t('Workout paused')}</div>
        <div className="small muted">{t('The clock and the rest wait for you.')}</div></div>
      <Button variant="primary" size="sm" icon="play" onClick={togglePause} style={{ width: 'auto', flex: 'none' }}>{t('Resume')}</Button>
    </div>}
    {/* The live widget's card, as Settings > Workout > Live widget has it for "In the app". */}
    <LiveCard />
    {editing && <p className="muted small">{t('Editing a saved workout. Date and duration stay unchanged.')}</p>}
    {A.backfill && <div className="muted small" style={{ marginBottom: 8 }}>{t('Logging a past workout, so no rest timers.')}</div>}
    {/* A note pinned at this gym for every workout here (journal → Pin at a gym): the locker code, "squat rack 3 wobbles". */}
    {sessionPin && <div className="exnote gym-pin wk-gym-pin" role="note"><Icon name="mapPin" style={{ fontSize: 'var(--fs-footnote)', marginInlineEnd: 5, verticalAlign: '-2px' }} />
      <b>{sessionPin.gym.name || t('My gym')}:</b> {sessionPin.text}</div>}

    {A.entries.length ? (listMode ? (
      <div className="workout-list" data-testid="workout-list" ref={el => { listRef.current = el; unitReorder.listRef.current = el }}>
        {units.map((u, ui) => {
          const multi = u.length > 1
          const unitName = u.map(idx => exerciseNameText(exOr(A.entries[idx].id))).join(' + ')
          const isCur = u.includes(cur)
          const isCollapsed = collapsed.has(u.join('-'))
          // Finished and tapped open again: it says it can fold back, and does on a tap.
          const reopened = collapseOn && !isCur && !isCollapsed && openedHas(u.join('-')) && finished(u)
          return <section key={unitKeys[ui]} className={'wl-unit' + (isCur ? ' cur' : '')} data-exidx={u[0]} data-unit-key={u.join('-')}
            data-reorder-row data-reorder-key={unitKeys[ui]} style={unitReorder.rowStyle(ui)}>
            <div className="wl-hd" {...(working ? {} : unitReorder.press(ui))}>
              <span className="row" style={{ gap: 4 }}>
                {units.length > 1 && !working && <button type="button" className="reorder-grip" aria-label={t('Move {0}', unitName)} title={t('Drag to reorder')} {...unitReorder.handle(ui)}>
                  <Icon name="grip" />
                </button>}
                <span className="muted small">{multi ? t('Superset {0} / {1}', ui + 1, units.length) : t('Exercise {0} / {1}', ui + 1, units.length)}</span>
              </span>
              <span className="row" style={{ gap: 6 }}>
                {/* One of each per exercise down the list, so each says which (P4): "Exercise 2 / 5: Set current". */}
                {reopened && <button className="chip" aria-expanded="true" aria-controls={'workout-unit-' + u.join('-')}
                  aria-label={nameIn(multi ? t('Superset {0} / {1}', ui + 1, units.length) : t('Exercise {0} / {1}', ui + 1, units.length), t('Fold away'))}
                  onClick={() => setUnitOpen(u.join('-'), false)}>{t('Fold away')}</button>}
                {isCur
                  ? <span className="tag acc">{t('Current')}</span>
                  : <button className="chip" aria-label={nameIn(multi ? t('Superset {0} / {1}', ui + 1, units.length) : t('Exercise {0} / {1}', ui + 1, units.length), t('Set current'))}
                    onClick={() => focusUnit(u[0])}>{t('Set current')}</button>}
              </span>
            </div>
            <div id={'workout-unit-' + u.join('-')}>
            {!isCollapsed && <CircuitCard unit={u} />}
            {/* One line per exercise, and the line is the way back in: a tap opens the sets again
                to fix a number, without making it the current exercise. */}
            {isCollapsed ? <button type="button" className="wl-summary" aria-expanded="false" title={t('Show the sets')}
              onClick={() => setUnitOpen(u.join('-'), true)}>
              {u.map(idx => <span key={idx} className="row between" style={{ gap: 8 }}>
                <span className={exerciseNameClass(exOr(A.entries[idx].id))} style={{ fontWeight: 600 }}>{exerciseNameFor(exOr(A.entries[idx].id))}</span>
                <span className="tag acc nocap"><Icon name="check" />{t('{0} sets', A.entries[idx].sets.length)}</span>
              </span>)}
            </button> : multi ? (
              <div className="ss-card">
                <div className="ss-hd" style={{ justifyContent: 'space-between' }}>
                  <span className="row" style={{ gap: 5 }}><Icon name="link" />{ssTitle(u)}</span>
                  <Button size="xs" variant="ghost" icon="link" title={t('Unpair')} aria-label={nameIn(t('Superset {0} / {1}', ui + 1, units.length), t('Unpair'))} onClick={() => unpairAt(u[0])}>{t('Unpair')}</Button>
                </div>
                {u.map((idx, k) => {
                  const entry = A.entries[idx]
                  return <div key={idx} ref={el => bindExRef(entry, el)} className="ss-ex" data-exidx={idx}>
                    {k > 0 && <div className="ss-amp">+</div>}
                    <ExerciseBlock entryIdx={idx} compact dense={dense} onSetRowRef={(setIdx, el) => bindSetRef(entry, setIdx, el)}
                      {...blockProps(idx)} />
                  </div>
                })}
              </div>
            ) : (
              <ExerciseBlock entryIdx={u[0]} dense={dense} listed
                onPairPrev={u[0] > 0 ? () => pairAt(u[0] - 1, u[0]) : null}
                onPairNext={u[0] < A.entries.length - 1 ? () => pairAt(u[0], u[0] + 1) : null}
                {...blockProps(u[0])} />
            )}
            </div>
          </section>
        })}
      </div>
    ) : <>
      {/* The chips stand in for "Exercise 2 / 5": the number is on the current chip, and the
          others say what is done and what is waiting (#323). */}
      {chipRow || <div className="muted small" style={{ marginBottom: 6 }}>{isSuperset ? t('Superset {0} / {1}', unitIdx + 1, units.length) : t('Exercise {0} / {1}', unitIdx + 1, units.length)}</div>}
      {/* A circuit's clock: one tap opens the full-screen player (components/CircuitPlayer.jsx). */}
      <CircuitCard unit={unit} />
      <SwipeCards index={unitIdx} count={units.length} revision={A}
        timerKey={timerKey} workKey={workKey}
        onNavigate={navigateUnit} renderPreview={direction => {
          // The card slid in shows what the card itself will: in the editor, no hold to start
          // and no plates to load; in a session, the progression line, or the card grows by it
          // the moment it lands. It gets the card's own wiring for that — the preview is inert,
          // so none of it can be pressed. That includes a superset's header with its Unpair, and a
          // lone exercise's "Make superset" buttons when Settings shows them: without them the
          // header's words moved over, or the card grew by a row, as it landed.
          const adjacent = units[stepUnitIndex(A.entries, units, unitIdx, direction, skipDone)] || []
          if (!adjacent.length) return null
          return adjacent.length > 1 ? (
            <div className="ss-card">
              <div className="ss-hd" style={{ justifyContent: 'space-between' }}>
                <span className="row" style={{ gap: 5 }}><Icon name="link" />{ssTitle(adjacent)}</span>
                <Button size="xs" variant="ghost" icon="link" title={t('Unpair')} onClick={() => unpairAt(adjacent[0])}>{t('Unpair')}</Button>
              </div>
              {adjacent.map((idx, k) => <div key={idx} className="ss-ex" data-exidx={idx}>
                {k > 0 && <div className="ss-amp">+</div>}
                <ExerciseBlock entryIdx={idx} compact {...blockProps(idx)} />
              </div>)}
            </div>
          ) : <ExerciseBlock entryIdx={adjacent[0]}
            onPairPrev={adjacent[0] > 0 ? () => pairAt(adjacent[0] - 1, adjacent[0]) : null}
            onPairNext={adjacent[0] < A.entries.length - 1 ? () => pairAt(adjacent[0], adjacent[0] + 1) : null}
            {...blockProps(adjacent[0])} />
        }}>
      {focusMode ? (
        <FocusView entryIdx={cur} unit={unit}
          onSelectEntry={selectFocusEntry} onAdvanceUnit={advanceFocusUnit} pointerEpoch={focusPointerEpoch.current}
          onPairPrev={onPairPrev} onPairNext={onPairNext} onUnpair={() => unpairAt(cur)}
          {...blockProps(cur)} />
      ) : isSuperset ? (
        <div className="ss-card">
          <div className="ss-hd" style={{ justifyContent: 'space-between' }}>
            <span className="row" style={{ gap: 5 }}><Icon name="link" />{ssTitle(unit)}</span>
            <Button size="xs" variant="ghost" icon="link" title={t('Unpair')} onClick={() => unpairAt(cur)}>{t('Unpair')}</Button>
          </div>
          {unit.map((idx, k) => {
            const entry = A.entries[idx]
            return <div key={idx} ref={el => bindExRef(entry, el)} className="ss-ex" data-exidx={idx}>
              {k > 0 && <div className="ss-amp">+</div>}
              <ExerciseBlock entryIdx={idx} compact onSetRowRef={(setIdx, el) => bindSetRef(entry, setIdx, el)}
                {...blockProps(idx)} />
            </div>
          })}
        </div>
      ) : (
        <ExerciseBlock entryIdx={cur} onPairPrev={onPairPrev} onPairNext={onPairNext} {...blockProps(cur)} />
      )}
      </SwipeCards>
    </>) : <div className="empty"><div className="ico"><Icon name="shuffle" /></div>{t('Freestyle workout. Add your first exercise and off you go.')}</div>}

    <div style={{ height: 12 }} />
    {!listMode && <div className="row">
      <Button icon="chevronLeft" disabled={unitIdx <= 0} onClick={() => navigateUnit(-1)}>{t('Prev')}</Button>
      <Button trailingIcon="chevronRight" disabled={unitIdx < 0 || unitIdx >= units.length - 1} onClick={() => navigateUnit(1)}>{t('Next')}</Button>
    </div>}
    {!listMode && <div style={{ height: 10 }} />}
    {wc.exerciseButtons && listMode && A.entries.length > 0 && <div className="muted small" style={{ marginBottom: 6 }}>{t('Move, swap and remove below act on the exercise marked {0}.', t('Current'))}</div>}
    {/* The end of the workout (redesign 1.4.5, P3): adding an exercise and the session's note are
        one inset list of two rows, not two centred text buttons 40px apart, so the finish button
        under them is the one thing that stands out. Wrapping up is when you know how the session
        went, so the note sits here with the finish rather than in the header. */}
    <div className="sect-b wk-end">
      <button type="button" className="lrow tap wk-end-row acc" onClick={addExercise}>
        <Icon name="plusCircle" className="wk-end-i" />
        <span className="lrow-m"><span className="lrow-t">{t('Add exercise')}</span></span>
      </button>
      <button type="button" className={'lrow tap wk-end-row' + (A.note ? ' has-note' : '')} onClick={sessionNoteSheet}>
        <Icon name="note" className="wk-end-i" />
        <span className="lrow-m">
          <span className="lrow-t">{A.note ? t('Edit session note') : t('Add session note')}</span>
          {A.note && <span className="lrow-s wk-end-note">{A.note}</span>}
        </span>
        <Icon name="chevronRight" className="lrow-c" />
      </button>
    </div>
    {wc.exerciseButtons && A.entries.length > 0 && <>
      <div style={{ height: 6 }} />
      <div className="row">
        <Button size="sm" icon="chevronUp" aria-label={t('Move up')}
          disabled={working || !canMoveActiveWorkoutUnit(A, cur, -1)} onClick={() => moveCurrentUnit(-1)}>{t('Move up')}</Button>
        <Button size="sm" trailingIcon="chevronDown" aria-label={t('Move down')}
          disabled={working || !canMoveActiveWorkoutUnit(A, cur, 1)} onClick={() => moveCurrentUnit(1)}>{t('Move down')}</Button>
      </div>
      <div style={{ height: 6 }} />
      <div style={{ display: 'flex', justifyContent: 'center' }}>
        <Button size="sm" icon="swap" aria-label={t('Swap exercise')} disabled={working}
          onClick={() => swapExercise(cur)}>{t('Swap exercise')}</Button>
      </div>
      <div style={{ height: 6 }} />
      <div style={{ display: 'flex', justifyContent: 'center' }}>
        <Button size="sm" icon="minus" style={{ color: 'var(--red)' }} disabled={working} onClick={removeExerciseSheet}>{t('Remove exercise')}</Button>
      </div>
    </>}
    <div style={{ height: 16 }} />
    {/* Finish is a full-width primary button once every set is done; before that it is the quiet
        "Finish workout early" line, since the header's Finish already covers the early way out. */}
    {(() => {
      const exDone = A.entries.filter(e => e.sets.length && e.sets.every(s => s.done)).length
      const allDone = A.entries.length > 0 && exDone === A.entries.length
      return <button className={allDone ? 'btn primary' : 'btn ghost dim'} onClick={finishWorkout}>
        {editing ? t('Save changes') : allDone ? t('Finish workout') : t('Finish workout early · {0} exercises', exDone + '/' + A.entries.length)}
      </button>
    })()}
    <div className="workout-end-spacer" />
  </WorkoutScrollAnchor>
}

// Workouts whose circuit player already opened by itself (ActiveWorkout), so closing it sticks.
const circuitAutoOpened = new Set()

// The swipe hint's quiet moment (see the hint in the screen below): the last touch anywhere.
export const HINT_DELAY_MS = 600
export const HINT_QUIET_MS = 2500
let lastTouchAt = 0
if (typeof document !== 'undefined') document.addEventListener('pointerdown', () => { lastTouchAt = Date.now() }, true)
// Test seam: a fresh launch, nobody has touched anything yet.
export function _resetHintQuiet() { lastTouchAt = 0 }

export default function Workout() {
  const active = useStore(s => s.S.active)
  const sounds = useStore(s => !!s.S.sound)
  // The audio context is made while the phone is idle, not inside the first set's tap.
  useEffect(() => { if (active) prepareAudio(sounds) }, [!!active, sounds]) // eslint-disable-line react-hooks/exhaustive-deps
  return active ? <ActiveWorkout /> : <StartChooser />
}
