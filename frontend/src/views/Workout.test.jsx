import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { parseHTML } from 'linkedom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ActiveWorkout as Workout } from './Workout.jsx'
import { api, beacon } from '../lib/api.js'
import { nextPrescription } from '../lib/progression.js'
import { buildCombinedEntries } from '../lib/session-merge.js'
import { buildCompletedWorkout } from '../lib/finish-workout.js'
import { isWarmupRow } from '../lib/workout-model.js'
import { discardedFor } from '../lib/watch-sync.js'
import { finishWorkout, finishWorkoutSheet } from '../sheets.jsx'
import { menuItemsOf } from '../lib/menu-items.js'

// A menu's actions in order, whether it came as one list or in groups (menuSheet `sections`).

const mocks = vi.hoisted(() => {
  const state = {
    S: null,
    user: null,
    timer: null,
    work: null,
    startWork: vi.fn(),
    startRest: vi.fn(),
    startWork: vi.fn(),
    stopRest: null,
    stopWork: null,
    confirmSheet: vi.fn(),
    workoutCompleteSheet: vi.fn(),
    exercisePicker: vi.fn(),
    openEasyExercisePicker: vi.fn(),
    exConfigSheet: vi.fn(),
    toast: vi.fn(),
    scrollCalls: [],
    headerHeight: 0,
    swapActiveWorkoutExercise: vi.fn(),
    swapActiveWorkoutToBackup: vi.fn(),
    menuSheet: vi.fn(),
    effortPickerSheet: vi.fn(),
    exerciseHistorySheet: vi.fn(),
    renameWorkoutSheet: vi.fn(),
    durationSheet: vi.fn(),
    workoutSettingsSheet: vi.fn(),
    nav: vi.fn(),
    setNoteSheet: vi.fn(),
    addRest: vi.fn(),
    live: null,
  }
  state.stopRest = vi.fn(() => { state.timer = null })
  state.stopWork = vi.fn(() => { state.work = null })
  state.storeSnapshot = () => ({
    S: state.S,
    user: state.user,
    update: mut => {
      const next = structuredClone(state.S)
      mut(next)
      state.S = next
    },
  })
  state.uiSnapshot = () => ({
    timer: state.timer,
    work: state.work,
    startRest: state.startRest,
    stopRest: state.stopRest,
    stopWork: state.stopWork,
    shiftRestOwner: vi.fn(),
    addRest: state.addRest,
    startWork: state.startWork,
    toast: state.toast,
    sheets: [],
  })
  return state
})

vi.mock('../store/useStore.js', () => {
  const useStore = selector => selector(mocks.storeSnapshot())
  useStore.getState = mocks.storeSnapshot
  return { useStore }
})
vi.mock('../store/useUI.js', () => {
  const useUI = selector => selector ? selector(mocks.uiSnapshot()) : mocks.uiSnapshot()
  useUI.getState = mocks.uiSnapshot
  // A move hands the running rest to its exercise's new index (Workout.jsx moveUnitAt).
  useUI.setState = patch => {
    const next = typeof patch === 'function' ? patch(mocks.uiSnapshot()) : patch
    if ('timer' in next) mocks.timer = next.timer
    if ('work' in next) mocks.work = next.work
  }
  return { useUI }
})
vi.mock('react-router-dom', () => ({ useNavigate: () => mocks.nav }))
// The Live Activity's Done (lib/live-activity.js): the handler the workout screen binds.
vi.mock('../lib/live-activity.js', () => ({ bindLiveActions: h => { mocks.live = h; return () => { if (mocks.live === h) mocks.live = null } } }))
vi.mock('../sheets.jsx', () => ({
  startFlow: vi.fn(),
  exercisePicker: mocks.exercisePicker,
  exConfigSheet: mocks.exConfigSheet,
  exerciseDetailSheet: vi.fn(),
  finishWorkout: vi.fn(),
  finishWorkoutSheet: vi.fn(),
  exitWorkoutEdit: vi.fn(),
  workoutCompleteSheet: mocks.workoutCompleteSheet,
  confirmSheet: mocks.confirmSheet,
  swapActiveWorkoutExercise: mocks.swapActiveWorkoutExercise,
  swapActiveWorkoutToBackup: mocks.swapActiveWorkoutToBackup,
  menuSheet: mocks.menuSheet,
  barWeightSheet: vi.fn(),
  // Both note sheets belong here even though the tests never open one: Workout.jsx reads
  // sessionNoteSheet during render, so a missing export is a render crash, not a no-op.
  exerciseNoteSheet: vi.fn(),
  setNoteSheet: mocks.setNoteSheet,
  sessionNoteSheet: vi.fn(),
  renameWorkoutSheet: mocks.renameWorkoutSheet,
  effortPickerSheet: mocks.effortPickerSheet,
  exerciseHistorySheet: mocks.exerciseHistorySheet,
  addRoutineToSessionSheet: vi.fn(),
}))
vi.mock('../components/Media.jsx', () => ({ default: () => null }))
// The one exercise picker (components/EasyExercisePicker.jsx): a tap on an exercise adds it at once.
vi.mock('../components/EasyExercisePicker.jsx', () => ({ openEasyExercisePicker: mocks.openEasyExercisePicker }))
// A set's own form video: the sheet that films it is its own test's (components/SetVideo.test.jsx);
// here only what the workout screen does with it.
const filmMocks = vi.hoisted(() => ({ filmSetSheet: vi.fn() }))
vi.mock('../components/SetVideo.jsx', async () => {
  const React = await import('react')
  return {
    filmSetSheet: filmMocks.filmSetSheet,
    SetVideoBadge: ({ open, onToggle }) => React.createElement('button', { className: 'fv-badge', 'aria-expanded': open, onClick: onToggle }, 'Form video'),
    ActiveSetVideo: ({ m, at }) => React.createElement('div', { className: 'fv-inline', 'data-hash': m.hash, 'data-at': at.entry + ':' + at.set }),
  }
})
vi.mock('../components/WorkoutThumb.jsx', () => ({
  default: ({ onExpand }) => React.createElement('button', { className: 'wthumb', 'aria-label': 'Expand', onClick: onExpand }),
  hasWorkoutMedia: () => true,
}))
vi.mock('../components/DurationWheel.jsx', () => ({ durationSheet: mocks.durationSheet }))
vi.mock('../components/WorkoutSettingsSheet.jsx', () => ({ workoutSettingsSheet: mocks.workoutSettingsSheet }))
// api.js reads navigator.userAgent at module scope. This file installs its own DOM inside the
// tests rather than declaring a vitest environment, so it must not depend on an ambient one.
vi.mock('../lib/api.js', () => ({
  api: vi.fn(() => Promise.resolve({})),
  beacon: vi.fn(),
  IS_APPLE: false, IS_ANDROID: false, BIO: 'biometrics',
}))

let dom
let root
let container

function exercise(id, sets, extra = {}) {
  return {
    id,
    target: { mode: 'reps', reps: 5, weight: 60, bodyweight: false },
    sets: sets.map(done => ({ w: 60, r: 5, done })),
    ...extra,
  }
}

function workout(entries, cur = 0, overrides = {}) {
  const { active: activeOverrides = {}, ...stateOverrides } = overrides
  return {
    unit: 'kg', restSec: 90, sound: false, effort: 'none', gifSize: 'full',
    workouts: [], exWeights: {}, routines: [],
    // A session started before 3.16.31 can still be in another layout, and the shared behaviour
    // (completion, rest, naming) is exercised through cards, the strictest of them: one exercise
    // on screen. Tests that care about the layout pass their own; a session that carries none is
    // the list (the "workout layout" describe).
    active: { id: 'active', name: 'Test workout', start: Date.now(), cur, entries, workoutView: stateOverrides.workoutView || 'cards', ...activeOverrides },
    ...stateOverrides,
  }
}

const frames = []

function installDom() {
  const parsed = parseHTML('<!doctype html><html><body><div id="root"></div></body></html>')
  dom = parsed.window
  globalThis.window = dom
  globalThis.document = dom.document
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: dom.navigator })
  for (const key of ['HTMLElement', 'Node', 'Element', 'Event', 'Blob']) globalThis[key] = dom[key]
  delete dom.matchMedia   // linkedom's window is the shared global: one test's reduced motion would outlive it
  dom.Element.prototype.scrollIntoView = vi.fn(function (options) {
    mocks.scrollCalls.push({ node: this, options })
  })
  frames.length = 0
  dom.requestAnimationFrame = cb => frames.push(cb)
  dom.cancelAnimationFrame = id => { const i = frames.indexOf(id); if (i >= 0) frames.splice(i, 1) }
  // linkedom has no layout; the sticky workout header reports the height a test gives it.
  Object.defineProperty(dom.HTMLElement.prototype, 'offsetHeight', {
    configurable: true, get() { return this.classList.contains('whdr') ? mocks.headerHeight : 0 },
  })
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  container = document.getElementById('root')
  root = createRoot(container)
}

async function mount(entries, cur = 0, overrides = {}) {
  mocks.S = workout(entries, cur, overrides)
  installDom()
  await act(async () => { root.render(React.createElement(Workout)) })
}

async function unmount() {
  if (!root) return
  await act(async () => { root.unmount() })
  root = null
  container = null
  dom = null
}

async function toggleSet(index) {
  const checkbox = container.querySelectorAll('[role="checkbox"]')[index]
  expect(checkbox).toBeTruthy()
  await act(async () => { checkbox.dispatchEvent(new dom.Event('click', { bubbles: true })) })
}

async function pressNext() {
  const button = [...container.querySelectorAll('button')]
    .find(button => button.textContent.trim() === 'Next')
  expect(button).toBeTruthy()
  await act(async () => { button.dispatchEvent(new dom.Event('click', { bubbles: true })) })
}

const buttonNamed = name => container.querySelector(`button[aria-label="${name}"]`)
const click = async element => {
  expect(element).toBeTruthy()
  await act(async () => { element.dispatchEvent(new dom.Event('click', { bubbles: true })) })
}

// Discard lives in the Finish sheet only (#751); the header's ⌄ only leaves the screen.
async function requestDiscard() {
  const button = container.querySelector('.whdr-finish')
  expect(button).toBeTruthy()
  await act(async () => { button.dispatchEvent(new dom.Event('click', { bubbles: true })) })
  const { onDiscard } = finishWorkoutSheet.mock.calls.at(-1)[0]
  expect(onDiscard).toBeTypeOf('function')
  await act(async () => { onDiscard() })
}

async function rerender() {
  await act(async () => { root.render(React.createElement(Workout)) })
}

async function addExerciseThroughSheets(ex = { id: 'added-exercise' }) {
  const addButton = [...container.querySelectorAll('button')]
    .find(button => button.textContent.trim() === 'Add exercise')
  expect(addButton).toBeTruthy()
  await act(async () => { addButton.dispatchEvent(new dom.Event('click', { bubbles: true })) })

  // 同一个动作选择器：点一下动作就加进去，不先弹配置。
  const pickerCall = mocks.openEasyExercisePicker.mock.calls.at(-1)
  expect(pickerCall?.[0]?.onPick).toEqual(expect.any(Function))
  await act(async () => { pickerCall[0].onPick(ex, true) })
}

// The list's scroll-to-current waits for the next frame. linkedom has no requestAnimationFrame,
// and leaning on the component's 0 ms fallback made this race under a loaded full-suite run — so
// the DOM gets a frame queue the test drains itself, which is also the path a browser takes.
async function flushFrame() {
  const due = frames.splice(0)
  await act(async () => { due.forEach(cb => cb(0)) })
}

async function rerenderAt(cur) {
  mocks.S.active.cur = cur
  await act(async () => { root.render(React.createElement(Workout)) })
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.user = null
  mocks.timer = null
  mocks.work = null
  mocks.scrollCalls.length = 0
  mocks.headerHeight = 0
})

it('edits a saved set without running live completion, rest or success feedback', async () => {
  await mount([exercise('plain-bench', [false], {
    plan: { policy: 'linear', kind: 'first', why: ['Nothing logged yet, so this session sets the baseline.'] },
  })], 0, {
    active: { editingWorkoutId: 'saved' },
  })
  await toggleSet(0)
  expect(mocks.S.active.entries[0].sets[0].done).toBe(true)
  expect(mocks.startRest).not.toHaveBeenCalled()
  expect(mocks.workoutCompleteSheet).not.toHaveBeenCalled()
  expect(mocks.toast).not.toHaveBeenCalled()
  expect(container.textContent).toContain('Editing a saved workout')
  expect(container.querySelector('.progline')).toBeNull()
  const more = container.querySelector('.exhd button[title="More"]')
  await act(async () => { more.dispatchEvent(new dom.Event('click', { bubbles: true })) })
  expect(menuItemsOf(mocks.menuSheet.mock.calls.at(-1)[0]).map(item => item.label)).not.toContain('Progression settings')
})

afterEach(async () => {
  await unmount()
})

describe('Workout set completion flow', () => {
  it('rests the exercise\'s warm-up rest between ramp sets, and its working rest after the last ramp set', async () => {
    await mount([exercise('ramped-squat', [false, false, false, false], {
      target: { mode: 'reps', reps: 6, weight: 125, bodyweight: false, restSec: 150, warmupRestSec: 45 },
      sets: [
        { w: 60, r: 8, done: false, phase: 'warmup' },
        { w: 95, r: 5, done: false, phase: 'warmup' },
        { w: 125, r: 6, done: false, phase: 'work' },
        { w: 125, r: 6, done: false, phase: 'work' },
      ],
    })])
    await toggleSet(0)
    expect(mocks.startRest).toHaveBeenLastCalledWith(45, expect.any(Number), expect.objectContaining({ forSet: expect.any(Number), rest: 'warmup' }))
    await toggleSet(1)
    expect(mocks.startRest).toHaveBeenLastCalledWith(150, expect.any(Number), expect.objectContaining({ forSet: expect.any(Number), rest: 'warmup' }))
    await toggleSet(2)
    // #165: the rest between working sets is its own kind, for its own sound
    expect(mocks.startRest).toHaveBeenLastCalledWith(150, expect.any(Number), expect.objectContaining({ forSet: expect.any(Number), rest: 'work' }))
    expect(mocks.startRest).toHaveBeenCalledTimes(3)
  })

  // D#487: a rest of its own after an exercise's last set, into the next one.
  it('rests the transition rest after the last set when another exercise follows, the work rest between sets', async () => {
    await mount([
      exercise('bench', [false, false], { target: { mode: 'reps', reps: 5, weight: 60, bodyweight: false, restSec: 90 } }),
      exercise('row', [false], { target: { mode: 'reps', reps: 5, weight: 60, bodyweight: false, restSec: 90, nextRestOff: true } }),
      exercise('curl', [false]),
    ], 0, { nextRestSec: 180, active: { workoutView: 'list' } })
    await toggleSet(0)
    expect(mocks.startRest).toHaveBeenLastCalledWith(90, expect.any(Number), expect.objectContaining({ forSet: expect.any(Number) }))
    await toggleSet(1)
    expect(mocks.startRest).toHaveBeenLastCalledWith(180, expect.any(Number), expect.objectContaining({ forSet: expect.any(Number) }))
    // The row's own "No timer" into the next exercise beats the profile's.
    await toggleSet(2)
    expect(mocks.startRest).toHaveBeenLastCalledWith(0, expect.any(Number), expect.objectContaining({ forSet: expect.any(Number) }))
  })

  // Discord "set-specific rest timers": "no timer" between ramp sets, a break between sides.
  it('with "no timer" for warm-ups, a ramp set starts no rest; the last ramp set still rests the work rest', async () => {
    await mount([exercise('ramped-squat', [false, false, false], {
      target: { mode: 'reps', reps: 6, weight: 125, bodyweight: false, restSec: 150, warmupRestOff: true },
      sets: [{ w: 60, r: 8, done: false, phase: 'warmup' }, { w: 95, r: 5, done: false, phase: 'warmup' }, { w: 125, r: 6, done: false }, { w: 125, r: 6, done: false }],
    })])
    await toggleSet(0)
    expect(mocks.startRest).toHaveBeenLastCalledWith(0, expect.any(Number), expect.objectContaining({ forSet: expect.any(Number) }))
    await toggleSet(1)
    expect(mocks.startRest).toHaveBeenLastCalledWith(150, expect.any(Number), expect.objectContaining({ forSet: expect.any(Number) }))
  })

  it('a per-side set rests the exercise\'s break between sides; without one, nothing between them as before', async () => {
    const lunge = extra => exercise('split-squat', [false], {
      target: { mode: 'reps', reps: 10, weight: 20, side: true, ...extra },
      sets: [{ w: 20, r: 10, done: false, sides: { L: { w: 20, r: 5, done: false }, R: { w: 20, r: 5, done: false } } }, { w: 20, r: 10, done: false, sides: { L: { w: 20, r: 5, done: false }, R: { w: 20, r: 5, done: false } } }],
    })
    await mount([lunge({ sideRestSec: 20 })], 0)
    await click(container.querySelectorAll('.setrow.side [role="checkbox"]')[0])
    expect(mocks.startRest).toHaveBeenLastCalledWith(20, 0, { kind: 'switch', forSet: 0 })
    await unmount()
    mocks.startRest.mockClear()
    await mount([lunge({})], 0)
    await click(container.querySelectorAll('.setrow.side [role="checkbox"]')[0])
    expect(mocks.startRest).not.toHaveBeenCalled()
  })

  it('a per-side set with its own rest pauses that long between its sides (#853)', async () => {
    const half = (extra = {}) => ({ w: 20, r: 10, done: false, ...extra, sides: { L: { w: 20, r: 5, done: false }, R: { w: 20, r: 5, done: false } } })
    const lunge = row => exercise('split-squat', [false], {
      target: { mode: 'reps', reps: 10, weight: 20, side: true, sideRestSec: 20 },
      sets: [half({ phase: 'warmup', ...row }), half()],
    })
    await mount([lunge({ restSec: 45 })], 0)
    await click(container.querySelectorAll('.setrow.side [role="checkbox"]')[0])
    expect(mocks.startRest).toHaveBeenLastCalledWith(45, 0, { kind: 'switch', forSet: 0 })
    await unmount()
    mocks.startRest.mockClear()
    // "No timer" on the set: no pause between its sides either
    await mount([lunge({ restSec: 0 })], 0)
    await click(container.querySelectorAll('.setrow.side [role="checkbox"]')[0])
    expect(mocks.startRest).not.toHaveBeenCalled()
  })

  it('starts rest after a non-final ordinary set, but stops rest without restarting it on the final set', async () => {
    await mount([exercise('plain-bench', [false, false, false])])
    await toggleSet(0)

    expect(mocks.startRest).toHaveBeenCalledOnce()
    expect(mocks.startRest).toHaveBeenCalledWith(90, expect.any(Number), expect.objectContaining({ forSet: expect.any(Number) }))
    expect(mocks.stopRest).not.toHaveBeenCalled()

    await unmount()
    vi.clearAllMocks()
    await mount([exercise('plain-treadmill', [false], {
      target: { mode: 'cardio', min: 20, speed: 8 },
    })])
    await toggleSet(0)

    expect(mocks.stopRest).toHaveBeenCalledOnce()
    expect(mocks.startRest).not.toHaveBeenCalled()
  })

      it.each(['warmup', 'warm-up', 'warm_up'])(
    'rests after the last set even when the next ordinary exercise starts with a %s row (#853)',
    async phase => {
      await mount([
        exercise('current', [false], { asked: true }),
        exercise('next', [false, false], {
          asked: true,
          sets: [
            { w: 30, r: 5, done: false, phase },
            { w: 60, r: 5, done: false },
          ],
        }),
      ])

      await toggleSet(0)

      expect(mocks.S.active.cur).toBe(0)
      expect(mocks.startRest).toHaveBeenCalledTimes(1)
      expect(mocks.startRest).toHaveBeenCalledWith(expect.any(Number), 0, expect.objectContaining({ forSet: 0 }))
    },
  )

  it('rests after a completed superset round even when the next exercise starts with a warm-up (#853)', async () => {
    await mount([
      exercise('superset-a', [true], { sg: 'group', asked: true }),
      exercise('superset-b', [false], { sg: 'group', asked: true }),
      exercise('next', [false, false], {
        asked: true,
        sets: [
          { w: 30, r: 5, done: false, phase: 'warmup' },
          { w: 60, r: 5, done: false },
        ],
      }),
    ], 1)

    await toggleSet(1)

    expect(mocks.S.active.cur).toBe(1)
    expect(mocks.startRest).toHaveBeenCalledTimes(1)
    expect(mocks.startRest).toHaveBeenCalledWith(expect.any(Number), 1, expect.objectContaining({ forSet: 0 }))
  })

  it('leaves the completed ordinary exercise selected and still rests before the next exercise\'s warm-up (#853)', async () => {
    await mount([
      exercise('current-loaded', [false]),
      exercise('next', [false, false], {
        asked: true,
        sets: [
          { w: 30, r: 5, done: false, phase: 'warmup' },
          { w: 60, r: 5, done: false },
        ],
      }),
    ])

    await toggleSet(0)

    expect(mocks.S.active.cur).toBe(0)
    expect(mocks.startRest).toHaveBeenCalledTimes(1)
  })

  it('a re-check of the closing set before the next exercise\'s warm-up still owes its rest (#853)', async () => {
    await mount([
      exercise('current', [true], { asked: true }),
      exercise('next', [false, false], {
        asked: true,
        sets: [
          { w: 30, r: 5, done: false, phase: 'warmup' },
          { w: 60, r: 5, done: false },
        ],
      }),
    ])

    await toggleSet(0)
    await rerender()
    await toggleSet(0)

    expect(mocks.S.active.cur).toBe(0)
    expect(mocks.startRest).toHaveBeenCalledTimes(1)
  })

  // A rest that ran out stays on screen as Ready (#204) until it is dismissed. It is not a rest
  // counting down, so re-checking a finished set still owes the rest it always did (issue #3).
  it('starts the rest a re-check owes while the last one only shows Ready', async () => {
    await mount([exercise('current', [true, false, false])])
    mocks.timer = { left: 0, total: 90, endsAt: Date.now() - 1000, forIdx: 0, ready: true }

    await toggleSet(0)
    await rerender()
    await toggleSet(0)

    expect(mocks.startRest).toHaveBeenCalledWith(90, 0, expect.objectContaining({ forSet: expect.any(Number) }))
  })

  it('leaves a rest that is still counting down alone on a re-check', async () => {
    await mount([exercise('current', [true, false, false])])
    mocks.timer = { left: 40, total: 90, endsAt: Date.now() + 40000, forIdx: 0 }

    await toggleSet(0)
    await rerender()
    await toggleSet(0)

    expect(mocks.startRest).not.toHaveBeenCalled()
  })

  it('leaves a completed superset selected without opening a top-weight sheet', async () => {
    const group = 'superset-1'
    await mount([
      exercise('superset-a', [true, true, true], { sg: group, asked: true }),
      exercise('superset-b', [true, true, false], { sg: group }),
      exercise('next-exercise', [false, false, false]),
    ], 1)
    await toggleSet(5)

    expect(mocks.S.active.cur).toBe(1)
    expect(mocks.startRest).toHaveBeenCalledWith(90, expect.any(Number), expect.objectContaining({ forSet: expect.any(Number) }))
  })

  it('does not auto-select an unfinished superset after completing an ordinary exercise', async () => {
    await mount([
      exercise('current-hold', [false], { asked: true, target: { mode: 'time', sec: 30, weight: 0 } }),
      exercise('already-done', [true], { asked: true }),
      exercise('pending-a', [false], { sg: 'pending-group' }),
      exercise('pending-b', [false], { sg: 'pending-group' }),
    ])

    await toggleSet(0)

    expect(mocks.S.active.cur).toBe(0)
    expect(mocks.workoutCompleteSheet).not.toHaveBeenCalled()
    expect(mocks.toast).toHaveBeenCalledWith('Hold logged')
    expect(mocks.startRest).toHaveBeenCalledWith(90, expect.any(Number), expect.objectContaining({ forSet: expect.any(Number) }))
  })

  it('does not auto-select earlier unfinished work after completing an ordinary exercise', async () => {
    await mount([
      exercise('pending-earlier', [false], { asked: true }),
      exercise('current-hold', [false], { asked: true, target: { mode: 'time', sec: 30, weight: 0 } }),
    ], 1)

    await toggleSet(0)

    expect(mocks.S.active.cur).toBe(1)
    expect(mocks.workoutCompleteSheet).not.toHaveBeenCalled()
    expect(mocks.startRest).toHaveBeenCalledWith(90, expect.any(Number), expect.objectContaining({ forSet: expect.any(Number) }))
  })

  it('leaves a completed ordinary exercise selected without declaring completion while work remains', async () => {
    await mount([
      exercise('current-loaded', [false]),
      exercise('pending', [false], { asked: true }),
    ])

    await toggleSet(0)

    expect(mocks.workoutCompleteSheet).not.toHaveBeenCalled()
    expect(mocks.S.active.cur).toBe(0)
    expect(mocks.startRest).toHaveBeenCalledWith(90, expect.any(Number), expect.objectContaining({ forSet: expect.any(Number) }))
  })

  it('shows workout completion only when no unfinished unit remains', async () => {
    await mount([
      exercise('already-done', [true], { asked: true }),
      exercise('final-hold', [false], { asked: true, target: { mode: 'time', sec: 30, weight: 0 } }),
    ], 1)

    // 清单布局里两个动作都在页面上：勾的是第二个动作（第一个已经完成）。
    await toggleSet(1)

    expect(mocks.workoutCompleteSheet).toHaveBeenCalledOnce()
    expect(mocks.S.active.cur).toBe(1)
    expect(mocks.startRest).not.toHaveBeenCalled()
  })
})

describe('set ticks for screen readers', () => {
  it('names each tick by its set, not just "checkbox"', async () => {
    await mount([exercise('named-ticks', [false, false])])
    const labels = [...container.querySelectorAll('[role="checkbox"]')].map(c => c.getAttribute('aria-label'))
    // 清单布局里每个名字后面带着动作名（几个动作同时在页面上时不会撞名）。
    expect(labels[0]).toMatch(/^Set 1 done/)
    expect(labels[1]).toMatch(/^Set 2 done/)
  })
})

describe('Workout add exercise flow', () => {
  it.each([
    ['freestyle', {}],
    ['planned', {
      active: { routineId: 'routine-1' },
      routines: [{ id: 'routine-1', ex: [] }],
    }],
  ])('inserts after the current unit and leaves the inserted exercise selected after completion in a %s session', async (_label, overrides) => {
    await mount([
      exercise('current', [true], { asked: true }),
      exercise('pending', [false], { asked: true }),
    ], 0, overrides)

    await addExerciseThroughSheets({ id: 'inserted' })

    expect(mocks.S.active.entries.map(entry => entry.id)).toEqual(['current', 'inserted', 'pending'])
    expect(mocks.S.active.cur).toBe(1)

    await rerender()
    // 清单布局里所有动作都在页面上：勾的是新加的那个动作的第一组。
    const before = mocks.S.active.entries.slice(0, 1).reduce((n, e) => n + e.sets.length, 0)
    await toggleSet(before)

    expect(mocks.S.active.entries[1].sets[0].done).toBe(true)
    expect(mocks.S.active.cur).toBe(1)
    expect(mocks.workoutCompleteSheet).not.toHaveBeenCalled()
  })

  it('inserts after the complete current superset without splitting the group', async () => {
    await mount([
      exercise('current-a', [true], { sg: 'current-group', asked: true }),
      exercise('current-b', [true], { sg: 'current-group', asked: true }),
      exercise('pending', [false], { asked: true }),
    ])

    await addExerciseThroughSheets({ id: 'inserted' })

    expect(mocks.S.active.entries.map(entry => entry.id)).toEqual([
      'current-a', 'current-b', 'inserted', 'pending',
    ])
    expect(mocks.S.active.entries.slice(0, 2).map(entry => entry.sg)).toEqual([
      'current-group', 'current-group',
    ])
    expect(mocks.S.active.cur).toBe(2)
  })
})

// An exercise added to the block of a routine kept out of progression (a rehab or deload
// routine) belongs to that block: its routine's own numbers, and no count toward progression.
describe('adding an exercise to a block kept out of progression', () => {
  const BENCH = '0025'
  const history = [{
    d: '2026-08-27', routineIds: ['main'],
    entries: [{ id: BENCH, rid: 'main', target: { sets: 1, reps: 5, weight: 100 }, sets: [{ w: 100, r: 5, done: true }] }],
  }]
  const routines = [{ id: 'rehab', name: 'Rehab', excludeFromProgression: true, ex: [] }, { id: 'main', name: 'Main', ex: [] }]

  it('is kept out too, at the numbers it opens with', async () => {
    await mount([exercise('band-pull', [false], { rid: 'rehab', noProg: true })], 0, { routines, workouts: history })
    await addExerciseThroughSheets({ id: BENCH })
    const added = mocks.S.active.entries[1]
    expect(added).toMatchObject({ id: BENCH, rid: 'rehab', noProg: true })
    expect(added.plan.kind).toBe('off')
    expect(added.sets.map(s => [s.w, s.r])).toEqual([[100, 10], [100, 10], [100, 10]])
  })

  it('still progresses when the block is a regular routine\'s', async () => {
    await mount([exercise('row', [false], { rid: 'main' })], 0, { routines, workouts: history })
    await addExerciseThroughSheets({ id: BENCH })
    const added = mocks.S.active.entries[1]
    expect(added.noProg).toBeUndefined()
    expect(added.plan.kind).toBe('up')
    expect(added.sets.map(s => s.w)).toEqual([102.5, 102.5, 102.5])
  })

  // #284 review: an exercise added to a workout logged into the past is built from what came
  // before that day, like the rest of it, not from a session logged after it.
  it('builds an exercise added to a workout logged into the past from the history before its day', async () => {
    const later = [...history, {
      d: '2026-08-31', routineIds: ['main'],
      entries: [{ id: BENCH, rid: 'main', target: { sets: 1, reps: 5, weight: 102.5 }, sets: [{ w: 102.5, r: 5, done: true }] }],
    }]
    const past = { d: '2026-08-29', start: Date.parse('2026-08-29T18:00:00'), backfill: { durationMin: 60, replaceId: null } }
    await mount([exercise('row', [false], { rid: 'main' })], 0, { routines, workouts: later, active: past })
    await addExerciseThroughSheets({ id: BENCH })
    expect(mocks.S.active.entries[1].sets.map(s => s.w)).toEqual([102.5, 102.5, 102.5])
  })

  it('does not pass on an exercise kept out by hand for today (its ⋯ menu)', async () => {
    await mount([exercise('row', [false], { rid: 'main', noProg: true })], 0, { routines, workouts: history })
    await addExerciseThroughSheets({ id: BENCH })
    const added = mocks.S.active.entries[1]
    expect(added.noProg).toBeUndefined()
    expect(added.plan.kind).toBe('up')
    expect(added.sets.map(s => s.w)).toEqual([102.5, 102.5, 102.5])
  })
})

// What a stepper button does, without the set, the field and (with several exercises on screen)
// the exercise its name carries: "Set 1: Weight (kg): Increase, Bench" is an "Increase".
const stepName = b => (b.getAttribute('aria-label') || '').split(', ')[0].split(': ').pop()

describe('active workout weight controls', () => {
  const press = async (label, selector) => {
    const control = container.querySelector(selector)
    // A row's stepper buttons say their set and field ("Set 1: Weight (kg): Increase", P4).
    const button = control?.querySelector(`button[aria-label="${label}"]`) || [...(control?.querySelectorAll('button[aria-label]') || [])].find(b => stepName(b) === label)
    expect(button).toBeTruthy()
    await act(async () => { button.dispatchEvent(new dom.Event('click', { bubbles: true })) })
    await rerender()
  }

  it('uses the configured reps weight step for manual increases and decreases, with the default fallback', async () => {
    await mount([exercise('plain-bench', [false], {
      target: { mode: 'reps', reps: 5, weight: 60, bodyweight: false, inc: 1 },
    })])

    await press('Increase', '.setrow .stp.w')
    expect(mocks.S.active.entries[0].sets[0].w).toBe(61)
    await press('Decrease', '.setrow .stp.w')
    expect(mocks.S.active.entries[0].sets[0].w).toBe(60)

    await unmount()
    await mount([exercise('plain-bench', [false])])
    await press('Increase', '.setrow .stp.w')
    expect(mocks.S.active.entries[0].sets[0].w).toBe(62.5)
  })

  // "Your last session" carries only the warm-ups you set up (#525): stepping a ramp rung makes it
  // yours, the work set next to it and an untouched rung stay unmarked.
  it('marks a warm-up you changed as set by hand, and nothing else', async () => {
    await mount([exercise('plain-bench', [false, false], {
      target: { mode: 'reps', reps: 5, weight: 60 },
      sets: [{ w: 30, r: 5, done: false, phase: 'warmup', warmup: true }, { w: 60, r: 5, done: false }],
    })])
    expect(mocks.S.active.entries[0].sets[0].edited).toBeUndefined()
    await press('Increase', '.setrow .stp.r')
    const [warm, work] = mocks.S.active.entries[0].sets
    expect([warm.r, warm.edited]).toEqual([6, true])
    expect(work.edited).toBeUndefined()
  })

  it.each(['list', 'cards', 'compact'])('keeps added weight editable at zero in %s view', async workoutView => {
    await mount([exercise('bodyweight-pull-up', [false], {
      target: { mode: 'reps', reps: 8, weight: 0, bodyweight: true, inc: 1 },
      sets: [{ w: 0, r: 8, done: false }],
    })], 0, { workoutView })

    expect(container.querySelector('.sethead').textContent).toContain('Added (kg)')
    await press('Increase', '.setrow .stp.w')
    expect(mocks.S.active.entries[0].sets[0]).toMatchObject({ w: 1, r: 8 })
    await press('Decrease', '.setrow .stp.w')
    expect(mocks.S.active.entries[0].sets[0].w).toBe(0)
    expect(container.querySelector('.sethead').textContent).toContain('Added (kg)')
    await press('Increase', '.setrow .stp.w')
    expect(mocks.S.active.entries[0].sets[0]).toMatchObject({ w: 1, r: 8 })
  })

  it('matches automatic progression rounding for a fractional configured step', async () => {
    const target = { mode: 'reps', sets: 1, reps: 5, weight: 60, bodyweight: false, inc: 1.25 }
    const automatic = nextPrescription({
      unit: 'kg',
      workouts: [{ d: '2026-08-30', entries: [{ id: 'plain-bench', target, sets: [{ w: 60, r: 5, done: true }] }] }],
    }, { id: 'plain-bench', ...target })

    await mount([exercise('plain-bench', [false], { target, sets: [{ w: 60, r: 5, done: false }] })])
    await press('Increase', '.setrow .stp.w')

    expect(automatic.weight).toBe(61.25)   // the quarter kept, one place stored it as 61.3
    expect(mocks.S.active.entries[0].sets[0].w).toBe(automatic.weight)
  })

  it('uses the configured reps weight step for drop-set weight controls', async () => {
    await mount([exercise('plain-bench', [false], {
      target: { mode: 'reps', reps: 5, weight: 60, bodyweight: false, inc: 1 },
      sets: [{ w: 60, r: 5, done: false, type: 'dropset', drops: [{ w: 50, r: 5 }] }],
    })])

    await press('Increase', '.subrow .stp')

    expect(mocks.S.active.entries[0].sets[0].drops[0].w).toBe(51)
  })

  it('keeps timed seconds and optional timed weight on their existing steps', async () => {
    await mount([exercise('timed-plank', [false], {
      target: { mode: 'time', sec: 30, weight: 60, bodyweight: false, inc: 1 },
      sets: [{ sec: 30, w: 60, done: false }],
    })])

    await press('Increase', '.setrow .stp.w')
    expect(mocks.S.active.entries[0].sets[0].sec).toBe(35)
    await press('Increase', '.setrow .stp.r')
    expect(mocks.S.active.entries[0].sets[0].w).toBe(62.5)
  })
})

// A rest that starts while a hold is running takes the hold down (useUI: the two must never run
// together), so the hold hands back what it held on the way out and its own row keeps it. It is
// explicitly not a finish: the row stays unticked and starts no rest of its own, because the rest
// that displaced it is the one counting down. And `sec` on a timed row is both the plan and the
// log, so a part-held set must not become the next hold's target.
describe('a hold a rest displaced', () => {
  const timed = (sec = 30) => exercise('timed-plank', [false, false], {
    target: { mode: 'time', sec, weight: 0, bodyweight: true },
    sets: [{ sec, w: 0, done: false }, { sec, w: 0, done: false }],
  })
  const pressStart = async (index = 0) => {
    const button = container.querySelectorAll('button.setgo')[index]
    expect(button).toBeTruthy()
    await act(async () => { button.dispatchEvent(new dom.Event('click', { bubbles: true })) })
    await rerender()
  }
  // What useUI.abandonWork hands the owner: the seconds held, and "this was not a finish".
  const handBack = async (elapsed, call = 0) => {
    await act(async () => { mocks.startWork.mock.calls[call][2](elapsed, { abandoned: true }) })
    await rerender()
  }

  it('keeps its seconds, stays unticked and starts no rest', async () => {
    await mount([timed()])
    await pressStart(0)
    mocks.startRest.mockClear()

    await handBack(18)

    expect(mocks.S.active.entries[0].sets[0]).toMatchObject({ sec: 18, done: false })
    expect(mocks.startRest).not.toHaveBeenCalled()
  })

  it('shows what it held without becoming the next hold\'s target', async () => {
    await mount([timed(30)])
    await pressStart(0)
    expect(mocks.startWork.mock.calls[0][0]).toBe(30)

    await handBack(3)
    expect(mocks.S.active.entries[0].sets[0]).toMatchObject({ sec: 3, planSec: 30, done: false })

    await pressStart(0)                                          // hold it again
    expect(mocks.startWork.mock.calls[1][0]).toBe(30)            // the plan, not the 3 s it managed
  })

  it('a plan you edited yourself survives the same way', async () => {
    await mount([timed(55)])
    await pressStart(0)
    expect(mocks.startWork.mock.calls[0][0]).toBe(55)
    await handBack(4)
    await pressStart(0)
    expect(mocks.startWork.mock.calls[1][0]).toBe(55)
  })

  it('and typing a duration is the new plan, so the plan it kept aside goes', async () => {
    await mount([timed(30)])
    await pressStart(0)
    await handBack(3)
    expect(mocks.S.active.entries[0].sets[0].planSec).toBe(30)

    // The seconds stepper on a timed row is the '.stp.w' one (the first column).
    const button = [...container.querySelectorAll('.setrow .stp.w button')].find(b => stepName(b) === 'Increase')
    expect(button).toBeTruthy()
    await act(async () => { button.dispatchEvent(new dom.Event('click', { bubbles: true })) })
    await rerender()

    expect(mocks.S.active.entries[0].sets[0].planSec).toBeUndefined()
    const typed = mocks.S.active.entries[0].sets[0].sec
    await pressStart(0)
    expect(mocks.startWork.mock.calls[1][0]).toBe(typed)         // what the field says, not the old plan
  })

  it('and once the row is ticked, the plan it kept aside goes', async () => {
    await mount([timed(30)])
    await pressStart(0)
    await handBack(3)
    expect(mocks.S.active.entries[0].sets[0].planSec).toBe(30)

    await toggleSet(0)                                           // ticked by hand
    expect(mocks.S.active.entries[0].sets[0].planSec).toBeUndefined()
    expect(mocks.S.active.entries[0].sets[0].done).toBe(true)
  })

  // Ticking the held row's own Check is the same mechanism from the other side: the tick starts
  // the rest, the rest displaces the hold, and the hand-back lands on the row the tick just
  // ticked. So the row logs what was actually held rather than its target, and keeps no plan.
  it('ticking the held row by hand logs what was held, not the target', async () => {
    await mount([timed(30)])
    await pressStart(0)
    mocks.work = { left: 12, total: 30, endsAt: Date.now() + 12_000, label: 'timed-plank' }
    await rerender()

    await toggleSet(0)
    await handBack(18)               // what useUI.abandonWork hands back under that tick

    expect(mocks.S.active.entries[0].sets[0]).toMatchObject({ sec: 18, done: true })
    expect(mocks.S.active.entries[0].sets[0].planSec).toBeUndefined()
  })

  it('a hold held to the end still logs and ticks, and keeps no plan behind', async () => {
    await mount([timed(30)])
    await pressStart(0)
    await act(async () => { mocks.startWork.mock.calls[0][2](30) })   // no abandoned flag: a finish
    await rerender()

    expect(mocks.S.active.entries[0].sets[0]).toMatchObject({ sec: 30, done: true })
    expect(mocks.S.active.entries[0].sets[0].planSec).toBeUndefined()
  })
})

describe('Workout discard timer lifecycle', () => {
  it('preserves active timers while discard is awaiting confirmation', async () => {
    const timer = { left: 30, total: 90, endsAt: Date.now() + 30_000 }
    const work = { left: 20, total: 45, endsAt: Date.now() + 20_000, label: 'Plank' }
    mocks.timer = timer
    mocks.work = work
    await mount([exercise('timed-plank', [false])])

    await requestDiscard()

    expect(mocks.confirmSheet).toHaveBeenCalledOnce()
    expect(mocks.timer).toBe(timer)
    expect(mocks.work).toBe(work)
    expect(mocks.stopRest).not.toHaveBeenCalled()
    expect(mocks.stopWork).not.toHaveBeenCalled()
    expect(mocks.S.active).not.toBeNull()
  })

  it('clears rest and work timers only after discard is confirmed', async () => {
    mocks.timer = { left: 30, total: 90, endsAt: Date.now() + 30_000 }
    mocks.work = { left: 20, total: 45, endsAt: Date.now() + 20_000, label: 'Plank' }
    await mount([exercise('timed-plank', [false])])
    await requestDiscard()

    await act(async () => { mocks.confirmSheet.mock.calls[0][0].onConfirm() })

    expect(mocks.S.active).toBeNull()
    expect(mocks.timer).toBeNull()
    expect(mocks.work).toBeNull()
    expect(mocks.stopRest).toHaveBeenCalledOnce()
    expect(mocks.stopWork).toHaveBeenCalledOnce()
  })

  // #776: gone from the watch's snapshot, a discarded workout looked finished and was saved to
  // Apple Health. Discard names it for the watch first.
  it('tells the watch the workout was discarded, not finished', async () => {
    const kept = new Map()
    vi.stubGlobal('localStorage', { getItem: k => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, String(v)), removeItem: k => kept.delete(k) })
    await mount([exercise('timed-plank', [false])])
    const wid = mocks.S.active.id
    expect(wid).toBeTruthy()
    await requestDiscard()
    expect(discardedFor()).not.toContain(wid)
    await act(async () => { mocks.confirmSheet.mock.calls[0][0].onConfirm() })
    expect(discardedFor()).toContain(wid)
    vi.unstubAllGlobals()
  })
})

// The live-presence "left" signal goes through lib/api.js beacon() (upstream's: the web app's
// own origin, nothing on a phone, where the api() call beside it reaches the server).
describe('Workout live-presence heartbeat', () => {
  it('leaving the screen signed in sends the "left" signal through beacon() and the API, as navigated', async () => {
    mocks.user = { id: 'u1', name: 'Boris' }
    await mount([exercise('plain-bench', [false])])
    expect(api).toHaveBeenCalledWith('/api/activity', expect.objectContaining({ method: 'POST' }))
    await unmount()
    expect(beacon).toHaveBeenCalledTimes(1)
    expect(beacon).toHaveBeenCalledWith('/api/activity', { active: false, reason: 'navigated' })
    expect(api).toHaveBeenLastCalledWith('/api/activity', { method: 'POST', body: JSON.stringify({ active: false, reason: 'navigated' }) })
  })

  it('a guest has no server session, so there is no heartbeat and no signal', async () => {
    await mount([exercise('plain-bench', [false])])
    await unmount()
    expect(beacon).not.toHaveBeenCalled()
    expect(api).not.toHaveBeenCalledWith('/api/activity', expect.anything())
  })
})

// A closed tab, or a home-screen app swiped away or killed by the phone, never unmounts the screen,
// so the "left" signal in the effect cleanup never went and "training now" kept the athlete until
// the server's presence expiry. The page going away sends it itself, with the reason the server
// goes by: `closed` drops the athlete at once, `hidden` gives a heartbeat 45 s to cancel it.
describe('Workout live-presence "left" signal when the page goes away', () => {
  let visibility
  const setVisibility = async state => {
    visibility = state
    await act(async () => { document.dispatchEvent(new dom.Event('visibilitychange')) })
  }
  const pagehide = async () => { await act(async () => { window.dispatchEvent(new dom.Event('pagehide')) }) }
  const pageshow = async persisted => {
    await act(async () => { window.dispatchEvent(Object.assign(new dom.Event('pageshow'), { persisted })) })
  }
  const heartbeats = () => vi.mocked(api).mock.calls.filter(([path, opts]) => path === '/api/activity' && JSON.parse(opts.body).active === true).length
  const reasons = () => vi.mocked(beacon).mock.calls.map(([, body]) => body.reason)
  const signedInMount = async () => {
    mocks.user = { id: 'u1', name: 'Boris' }
    await mount([exercise('plain-bench', [false])])
    visibility = 'visible'
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility })
  }
  afterEach(() => { vi.useRealTimers() })

  it('a closing tab (pagehide) sends it through beacon() as closed while the screen is still mounted', async () => {
    await signedInMount()
    await pagehide()
    expect(beacon).toHaveBeenCalledTimes(1)
    expect(beacon).toHaveBeenCalledWith('/api/activity', { active: false, reason: 'closed' })
  })

  it('an iOS home-screen app going hidden sends it as hidden, once, however many hidden events follow', async () => {
    await signedInMount()
    await setVisibility('hidden')
    await setVisibility('hidden')
    expect(beacon).toHaveBeenCalledTimes(1)
    expect(beacon).toHaveBeenCalledWith('/api/activity', { active: false, reason: 'hidden' })
  })

  it('a close whose pagehide follows the hidden visibilitychange still sends closed, once', async () => {
    await signedInMount()
    await setVisibility('hidden')
    await pagehide()
    await pagehide()
    expect(reasons()).toEqual(['hidden', 'closed'])
  })

  it('nothing follows closed: a visibilitychange to hidden after the pagehide sends nothing more', async () => {
    await signedInMount()
    await pagehide()
    await setVisibility('hidden')
    expect(reasons()).toEqual(['closed'])
  })

  it('shown again, the page heartbeats at once, and the next hide sends it again', async () => {
    await signedInMount()
    const before = heartbeats()
    await setVisibility('hidden')
    await setVisibility('visible')
    expect(heartbeats()).toBe(before + 1)
    await setVisibility('hidden')
    expect(reasons()).toEqual(['hidden', 'hidden'])
  })

  it('a page back from the back/forward cache heartbeats at once, and its next close sends closed again', async () => {
    await signedInMount()
    const before = heartbeats()
    await pagehide()
    await pageshow(false)
    expect(heartbeats()).toBe(before)
    await pageshow(true)
    expect(heartbeats()).toBe(before + 1)
    await pagehide()
    expect(reasons()).toEqual(['closed', 'closed'])
  })

  it('a hidden page that keeps heartbeating is re-armed, for hidden and for the close that follows', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
    await signedInMount()
    await setVisibility('hidden')
    expect(reasons()).toEqual(['hidden'])
    const before = heartbeats()
    await act(async () => { vi.advanceTimersByTime(20000) })
    expect(heartbeats()).toBe(before + 1)
    await setVisibility('hidden')
    expect(reasons()).toEqual(['hidden', 'hidden'])
    await pagehide()
    expect(reasons()).toEqual(['hidden', 'hidden', 'closed'])
  })

  it('a guest sends nothing, and an unmounted screen stops listening', async () => {
    await mount([exercise('plain-bench', [false])])
    await pagehide()
    expect(beacon).not.toHaveBeenCalled()
    await unmount()

    await signedInMount()
    const win = window
    const doc = document
    await unmount()
    expect(reasons()).toEqual(['navigated'])                 // the cleanup's own
    const after = heartbeats()
    win.dispatchEvent(new win.Event('pagehide'))
    visibility = 'hidden'
    doc.dispatchEvent(new win.Event('visibilitychange'))
    expect(beacon).toHaveBeenCalledTimes(1)
    expect(heartbeats()).toBe(after)
  })
})

describe('progression guidance', () => {
  it('labels the visible outcome with the policy that calculated it', async () => {
    await mount([exercise('plain-bench', [false, false, false], {
      plan: {
        policy: 'linear',
        kind: 'up',
        weight: 62.5,
        why: ['Every rep last time. {0} {1} more.', 2.5, 'kg'],
      },
    })])

    expect(container.querySelector('.progline')?.textContent)
      .toContain('Linear progression · Every rep last time. 2.5 kg more.')
  })

  // The line is what the plan says, shown as plain text: an exercise's sets, reps and progression
  // are edited in the plan editor, so nothing on the workout screen opens that sheet.
  it('is plain text, and nothing on it opens the exercise settings', async () => {
    const plan = {
      policy: 'linear', kind: 'up', weight: 62.5,
      why: ['Every rep last time. {0} {1} more.', 2.5, 'kg'],
    }
    const first = exercise('plain-bench', [false], { sg: 'group', plan })
    const second = exercise('plain-bench', [false], {
      sg: 'group', plan, target: { mode: 'reps', reps: 8, weight: 80, bodyweight: false },
    })
    await mount([first, second])
    const before = JSON.stringify(mocks.S.active.entries)

    const lines = [...container.querySelectorAll('.progline')]
    expect(lines).toHaveLength(2)
    expect(lines.every(line => line.tagName === 'DIV')).toBe(true)
    expect(lines[1].textContent).toContain('Linear progression · Every rep last time. 2.5 kg more.')
    await click(lines[1])

    expect(mocks.exConfigSheet).not.toHaveBeenCalled()
    expect(JSON.stringify(mocks.S.active.entries)).toBe(before)
  })
})

// Settings → Workout → Rate warm-ups too (#1374, thanks @lodepav for the idea in #1374).
describe('rate warm-ups too, switched off', () => {
  const ramped = () => exercise('plain-bench', [false, false], {
    sets: [{ w: 30, r: 5, done: false, phase: 'warmup', rir: 2 }, { w: 60, r: 5, done: false }],
  })
  const shownEffort = () => [...container.querySelectorAll('.setrow .effcell:not(.effgap), .setrow .effcell-stp')]

  it('rates warm-ups like any set by default', async () => {
    await mount([ramped()], 0, { effort: 'rir' })
    expect(shownEffort()).toHaveLength(2)
  })

  for (const view of ['cards', 'list', 'compact']) {
    it(`${view}: the warm-up keeps a hidden slot, the work set its cell, the logged rating its value`, async () => {
      await mount([ramped()], 0, { effort: 'rir', warmupEffort: false, active: { workoutView: view } })
      const rows = [...container.querySelectorAll('.setrow')]
      expect(rows[0].querySelector('.effgap[aria-hidden="true"]')).toBeTruthy()
      expect(rows[0].querySelector('.effcell:not(.effgap), .effcell-stp')).toBeNull()
      expect(rows[1].querySelector('.effcell')).toBeTruthy()
      expect(mocks.S.active.entries[0].sets[0].rir).toBe(2)
    })
  }

  it('Focus shows no effort button on the warm-up', async () => {
    await mount([ramped()], 0, { effort: 'rir', warmupEffort: false, active: { workoutView: 'focus' } })
    expect(container.querySelector('.focus-effort')).toBeNull()
  })
})

describe('effort cell (colour-coded RIR/RPE quick picker)', () => {
  // A rep exercise whose sets can carry an effort rating. `rir` per set is optional — an
  // unrated set simply omits the key, which is what the empty cell has to represent.
  const effExercise = (rirs) => ({
    id: 'plain-bench',
    target: { mode: 'reps', reps: 5, weight: 60, bodyweight: false },
    sets: rirs.map(rir => ({ w: 60, r: 5, done: false, ...(rir == null ? {} : { rir }) })),
  })
  // A cell is one of two shapes: an empty `.effcell` button (label, opens picker) or, once a
  // rating is logged, a `.effcell-stp` −/value/+ group. `.effcell-list` returns the outer
  // element of each (carrying the colour on the logged one); `effCells` normalises them to the
  // value-bearing, picker-opening element so the existing assertions read the same either way:
  // for the empty button that is the button itself, for the stepper it is the `.val` button.
  const effCellList = () => [...container.querySelectorAll('.effcell,.effcell-stp')]
  const effCells = () => effCellList().map(el =>
    el.classList.contains('effcell-stp') ? el.querySelector('.val') : el)

  async function mountEffort(rirs, scale = 'rir') {
    mocks.S = workout([effExercise(rirs)])
    mocks.S.effort = scale
    installDom()
    await act(async () => { root.render(React.createElement(Workout)) })
  }

  it('shows the effort column only when the profile logs a scale', async () => {
    await mount([exercise('plain-bench', [false])])   // effort: 'none' from workout()
    expect(effCells()).toHaveLength(0)
    await unmount()
    await mountEffort([null])
    expect(effCells()).toHaveLength(1)
  })

  it('labels an unrated cell with the scale name, not a value or a colour', async () => {
    await mountEffort([null], 'rir')
    const cell = effCells()[0]
    expect(cell.textContent).toBe('RIR')
    expect(cell.className).toContain('is-empty')
    // no rating means no inline colour on the button
    expect(cell.getAttribute('style') || '').not.toMatch(/color/)
  })

  it('uses the profile scale for the empty label — RPE profile reads "RPE"', async () => {
    await mountEffort([null], 'rpe')
    expect(effCells()[0].textContent).toBe('RPE')
  })

  it('shows a logged rating as its number, tinted by the band it falls in', async () => {
    await mountEffort([0, 2, null])
    const cells = effCells()
    const outer = effCellList()
    expect(cells[0].textContent).toBe('0')
    expect(outer[0].className).toContain('effcell-stp')   // logged: the stepper, not the label
    // 0 RIR = to failure = purple; 2 RIR = yellow (the colours effortColor assigns) — the
    // colour rides the outer stepper (border + tinted background), not the inner value button
    expect(outer[0].getAttribute('style')).toContain('--purple')
    expect(cells[1].textContent).toBe('2')
    expect(outer[1].getAttribute('style')).toContain('--yellow')
    expect(cells[2].textContent).toBe('RIR')      // the unrated one stays a label
    expect(outer[2].className).toContain('is-empty')
  })

  it('displays a logged value on the profile scale — RIR 2 reads as RPE 8', async () => {
    // the set is stored on whatever scale the profile logs; an RPE profile stores s.rpe
    mocks.S = workout([{
      id: 'plain-bench',
      target: { mode: 'reps', reps: 5, weight: 60, bodyweight: false },
      sets: [{ w: 60, r: 5, done: false, rpe: 8 }],
    }])
    mocks.S.effort = 'rpe'
    installDom()
    await act(async () => { root.render(React.createElement(Workout)) })
    expect(effCells()[0].textContent).toBe('8')
    // RPE 8 == RIR 2 == yellow: the colour is the effort, independent of the scale shown
    expect(effCellList()[0].getAttribute('style')).toContain('--yellow')
  })

  it('opens the picker for the set on tap, passing scale, current value and a writer', async () => {
    await mountEffort([2])
    await act(async () => {
      effCells()[0].dispatchEvent(new dom.Event('click', { bubbles: true }))
    })
    expect(mocks.effortPickerSheet).toHaveBeenCalledOnce()
    const [scale, value, onPick] = mocks.effortPickerSheet.mock.calls[0]
    expect(scale).toBe('rir')
    expect(value).toBe(2)
    // the writer stores the chosen value back on the set, and null clears the key
    onPick(1)
    expect(mocks.S.active.entries[0].sets[0].rir).toBe(1)
    onPick(null)
    expect('rir' in mocks.S.active.entries[0].sets[0]).toBe(false)
  })

  // The mock store is a plain snapshot with no subscription, so a click updates mocks.S but
  // does not re-render on its own; each step is checked from its own mount rather than chained.
  const clickStep = async label => {
    await act(async () => {
      [...effCellList()[0].querySelectorAll('button[aria-label]')].find(b => stepName(b) === label)
        .dispatchEvent(new dom.Event('click', { bubbles: true }))
    })
  }

  it('steps a logged rating up 0.5 on the scale with the + button, not through the picker', async () => {
    await mountEffort([2])
    expect([...effCellList()[0].querySelectorAll('button[aria-label]')].map(stepName).filter(n => n === 'Increase' || n === 'Decrease')).toHaveLength(2)
    await clickStep('Increase')
    expect(mocks.S.active.entries[0].sets[0].rir).toBe(2.5)
    expect(mocks.effortPickerSheet).not.toHaveBeenCalled()
  })

  it('steps a logged rating down 0.5 with the − button', async () => {
    await mountEffort([2])
    await clickStep('Decrease')
    expect(mocks.S.active.entries[0].sets[0].rir).toBe(1.5)
  })

  it('clears the rating when stepped down off the floor', async () => {
    // RIR 0 is the bottom of the scale — one more − is a mistap-undo, dropping the key rather
    // than sticking at 0 (which reads as "went to failure")
    await mountEffort([0])
    await clickStep('Decrease')
    expect('rir' in mocks.S.active.entries[0].sets[0]).toBe(false)
  })
})

describe('superset flow survives an exercise being removed mid-session', () => {
  // removeActiveExercise splices A.entries, shifting every index above the removal down.
  // The high-water marks are index-keyed, so without re-baselining the shifted exercise
  // inherits its predecessor's mark and its next completed set reads as an uncheck/re-check
  // — no advance, and no rest at the end of the round.
  it('still advances and rests for sets completed after a removal', async () => {
    // warm(2 sets, both done) ahead of a bench/row superset with nothing done yet.
    await mount([
      exercise('warm', [true, true]),
      exercise('bench', [false, false], { sg: 'g1' }),
      exercise('row', [false, false], { sg: 'g1' }),
    ], 1)

    // Drop the first exercise: bench moves 1 -> 0, row moves 2 -> 1.
    // Stale marks would be [2, 0, 0] against entries that are now [bench, row].
    await act(async () => {
      mocks.S.active.entries.splice(0, 1)
      mocks.S.active.cur = 0
      root.render(React.createElement(Workout))
    })
    mocks.startRest.mockClear()

    // First member of the group: real progress, so the flow advances to the partner.
    await toggleSet(0)
    await act(async () => { root.render(React.createElement(Workout)) })
    expect(mocks.S.active.cur).toBe(1)

    // Partner closes the round (each still has a second set), which is what starts the rest.
    await toggleSet(2)
    expect(mocks.startRest).toHaveBeenCalledWith(90, expect.any(Number), expect.objectContaining({ forSet: expect.any(Number) }))
  })
})

describe('moving an exercise in the list by hold-and-drag (Discord 2026-11-21)', () => {
  const grips = () => [...container.querySelectorAll('.wl-unit [data-reorder-handle]')]
  const key = async (el, k) => {
    const e = new dom.Event('keydown', { bubbles: true })
    Object.defineProperty(e, 'key', { value: k })
    await act(async () => { el.dispatchEvent(e) })
  }
  it('every unit in the list is a reorder row with a grip named for it, and its arrow keys move it', async () => {
    await mount([exercise('first', [true]), exercise('second', [false]), exercise('third', [false])], 1, { active: { workoutView: 'list' } })
    const rows = [...container.querySelectorAll('.workout-list > [data-reorder-row]')]
    expect(rows.length).toBe(3)
    expect(grips().length).toBe(3)
    expect(grips()[0].getAttribute('aria-label')).toMatch(/^Move /)
    await key(grips()[0], 'ArrowDown')
    expect(mocks.S.active.entries.map(e => e.id)).toEqual(['second', 'first', 'third'])
    // the marker stays on the exercise it was on
    expect(mocks.S.active.entries[mocks.S.active.cur].id).toBe('second')
    expect(mocks.stopWork).toHaveBeenCalled()
  })
  it('no grip while a timed set runs, since it writes by index', async () => {
    mocks.work = { left: 5, total: 5, endsAt: Date.now() + 5000 }
    await mount([exercise('first', [false]), exercise('second', [false])], 0, { active: { workoutView: 'list' } })
    expect(grips()).toEqual([])
  })
})

describe('active exercise swap control', () => {
  it('opens the swap flow for the exercise whose ⋯ menu was used', async () => {
    await mount([exercise('bench', [false]), exercise('bench', [false]), exercise('row', [false])], 1)

    const more = [...container.querySelectorAll('.exhd button[title="More"]')][1]
    await click(more)
    const swap = menuItemsOf(mocks.menuSheet.mock.calls.at(-1)[0]).find(it => it.label === 'Swap exercise')
    expect(swap).toBeTruthy()
    await act(async () => { swap.onClick() })

    expect(mocks.swapActiveWorkoutExercise).toHaveBeenCalledOnce()
    expect(mocks.swapActiveWorkoutExercise).toHaveBeenCalledWith(1)
  })
})

describe('workout list view', () => {
  const units = () => [...container.querySelectorAll('.wl-unit')]
  const focusButton = unit => [...unit.querySelectorAll('button')].find(b => b.textContent.trim() === 'Set current')

  it('opens at the current exercise instead of the top of the session (#224)', async () => {
    await mount([exercise('plain-bench', [true]), exercise('plain-row', [true]), exercise('plain-curl', [false])], 2, { workoutView: 'list' })
    // Not in the mount's own effect pass: App restores the route's scroll position in a frame
    // of its own, so the list scrolls in the frame after it, or the restore would win.
    expect(mocks.scrollCalls.length).toBe(0)
    await flushFrame()
    expect(mocks.scrollCalls.length).toBe(1)
    expect(mocks.scrollCalls[0].node).toBe(units()[2])
    expect(mocks.scrollCalls[0].node.classList.contains('cur')).toBe(true)
  })

  it('clears the sticky header at its measured height, not a one-line guess (QA C27)', async () => {
    mocks.headerHeight = 143   // a routine name that wraps to three lines at 368 px
    await mount([exercise('plain-bench', [true]), exercise('plain-row', [true]), exercise('plain-curl', [false])], 2, { workoutView: 'list' })
    await flushFrame()
    expect(mocks.scrollCalls.length).toBe(1)
    expect(container.querySelector('.workout-list').style.getPropertyValue('--whdr-h')).toBe('143px')
  })

    it('stacks every exercise, labels each unit, and hides card navigation', async () => {
    await mount([exercise('plain-bench', [false, false]), exercise('plain-row', [false])], 0, { workoutView: 'list' })

    expect(container.querySelector('[data-testid="workout-list"]')).toBeTruthy()
    expect(container.querySelector('[data-testid="workout-swipe-surface"]')).toBeNull()
    expect(units().length).toBe(2)
    // Every set in the session is visible at once: 2 + 1 checkboxes, not just the current one.
    expect(container.querySelectorAll('[role="checkbox"]').length).toBe(3)
    expect(units().map(u => u.querySelector('.wl-hd .muted')?.textContent)).toEqual([
      'Exercise 1 / 2', 'Exercise 2 / 2',
    ])
    expect(units()[0].textContent).toContain('Current')
    expect(focusButton(units()[1])).toBeTruthy()
    const navButtons = [...container.querySelectorAll('button')]
      .filter(b => b.textContent.trim() === 'Prev' || b.textContent.trim() === 'Next')
    expect(navButtons.length).toBe(0)
  })

  it('marks the current unit and moves the mark with Set current', async () => {
    await mount([exercise('plain-bench', [false]), exercise('plain-row', [false])], 0, { workoutView: 'list' })

    await act(async () => { focusButton(units()[1]).dispatchEvent(new dom.Event('click', { bubbles: true })) })
    expect(mocks.S.active.cur).toBe(1)

    // The tap only moves the mark; the layout is not something a tap can change.
    await rerender()
    expect(mocks.S.active.workoutView).toBe('list')
    expect(units()[0].textContent).not.toContain('Current')
    expect(units()[1].textContent).toContain('Current')
    expect(focusButton(units()[0])).toBeTruthy()
  })

  it('stays in the list on Set current when the list was only opened for this session (#641)', async () => {
    await mount([exercise('plain-bench', [false]), exercise('plain-row', [false])], 0, {
      workoutView: 'cards', active: { workoutView: 'list' },
    })

    await act(async () => { focusButton(units()[1]).dispatchEvent(new dom.Event('click', { bubbles: true })) })
    // The list was picked from the ⋮ menu on purpose: the tap moves the mark and nothing else.
    expect(mocks.S.active.cur).toBe(1)
    expect(mocks.S.active.workoutView).toBe('list')
    await rerender()
    expect(units()[1].textContent).toContain('Current')
  })

  it('stays in the list on Set current when the exercise buttons act on the current exercise', async () => {
    await mount([exercise('plain-bench', [false]), exercise('plain-row', [false])], 0, {
      workoutView: 'cards', wc: { exerciseButtons: true }, active: { workoutView: 'list' },
    })

    await act(async () => { focusButton(units()[1]).dispatchEvent(new dom.Event('click', { bubbles: true })) })
    // Move/Swap/Remove below the list act on the exercise marked Current, so the tap picks their
    // target and jumping away to cards would take the buttons out from under the athlete.
    expect(mocks.S.active.cur).toBe(1)
    expect(mocks.S.active.workoutView).toBe('list')
  })

  // Since !92 finishing an exercise no longer moves the current marker on its own (cards use
  // Next, the list uses "Set current"); completion still starts the rest like cards do.
  it('completing a set in list mode starts the rest and leaves the current marker in place, like cards do', async () => {
    await mount([
      exercise('plain-bench', [false], { asked: true }),
      exercise('plain-row', [false], { asked: true }),
    ], 0, { workoutView: 'list' })

    await toggleSet(0)

    expect(mocks.S.active.entries[0].sets[0].done).toBe(true)
    expect(mocks.S.active.cur).toBe(0)
    expect(mocks.startRest).toHaveBeenCalledWith(90, expect.any(Number), expect.objectContaining({ forSet: expect.any(Number) }))
  })

  it('does not declare the workout complete after a set of a non-current exercise while sets remain', async () => {
    // The marker stays on the finished bench (!92); ticking the first of three row sets must
    // not open the completion sheet — the row's own unit still has two sets to go.
    await mount([
      exercise('plain-bench', [true], { asked: true }),
      exercise('plain-row', [false, false, false], { asked: true }),
    ], 0, { workoutView: 'list' })

    await toggleSet(1)

    expect(mocks.S.active.entries[1].sets[0].done).toBe(true)
    expect(mocks.workoutCompleteSheet).not.toHaveBeenCalled()
    expect(mocks.startRest).toHaveBeenCalledWith(90, expect.any(Number), expect.objectContaining({ forSet: expect.any(Number) }))
  })

  it('renders a superset as one grouped unit with its own unpair control', async () => {
    await mount([
      exercise('bench', [false], { sg: 'g1', asked: true }),
      exercise('row', [false], { sg: 'g1', asked: true }),
      exercise('squat', [false], { asked: true }),
    ], 0, { workoutView: 'list' })

    expect(units().length).toBe(2)
    expect(units()[0].querySelector('.ss-card')).toBeTruthy()
    expect(units()[1].querySelector('.ss-card')).toBeNull()
    expect(units().map(u => u.querySelector('.wl-hd .muted')?.textContent)).toEqual([
      'Superset 1 / 2', 'Exercise 2 / 2',
    ])
  })

    })

// The card slid in during a swipe is the card that lands (renderPreview). Rendered without the
// progression line, it grew by that line the moment it snapped into place.
// A swipe to the next card, held half way and then let go past the commit distance: the card it
// slid in, and the card that landed. Compared as markup, but for the ids React makes up per
// element (useId): the landed card is mounted anew, so each exercise's set-menu hint id is
// numbered afresh. Renumbered in order of first appearance, so which button points at which hint
// is still compared.
async function swipeToNext() {
  const surface = container.querySelector('[data-testid="workout-swipe-surface"]')
  const pointer = (type, x) => {
    const event = new dom.Event(type, { bubbles: true })
    Object.assign(event, { pointerId: 1, pointerType: 'touch', clientX: x, clientY: 20 })
    return act(async () => { surface.dispatchEvent(event) })
  }
  const markup = el => {
    const ids = new Map()
    return el.innerHTML.replace(/_r_[0-9a-z]+_/g, m => { if (!ids.has(m)) ids.set(m, 'id' + ids.size); return ids.get(m) })
  }
  await pointer('pointerdown', 250)
  await pointer('pointermove', 150)
  const preview = container.querySelector('.workout-swipe-preview')
  const slidIn = markup(preview)
  await pointer('pointerup', 150)
  await act(async () => { await new Promise(r => setTimeout(r, 260)) })   // SwipeCards' 200 ms slide
  await act(async () => { root.render(React.createElement(Workout)) })
  return { preview, slidIn, landed: markup(container.querySelector('.workout-swipe-card')) }
}

// The same for a superset: its card slid in without the header's Unpair button, and the header's
// words moved over as the card landed and the button appeared.
// And for a lone exercise with Settings' "Make superset" buttons on: it slid in without them, and
// they appeared, pushing the card down, as it landed.
describe('workout compact view', () => {
  const units = () => [...container.querySelectorAll('.wl-unit')]
  const withExtras = done => exercise('plain-bench', done, {
    plan: {
      policy: 'linear', kind: 'up', weight: 62.5,
      why: ['Every rep last time. {0} {1} more.', 2.5, 'kg'],
    },
  })

  it('stacks every exercise like list mode does', async () => {
    await mount([withExtras([false, false]), exercise('plain-row', [false])], 0, { workoutView: 'compact' })

    expect(container.querySelector('[data-testid="workout-list"]')).toBeTruthy()
    expect(container.querySelector('[data-testid="workout-swipe-surface"]')).toBeNull()
    expect(units().length).toBe(2)
    expect(container.querySelectorAll('[role="checkbox"]').length).toBe(3)
    // The unit header and its "Set current" chip are part of list mode, kept in compact.
    expect(units()[0].textContent).toContain('Current')
  })

    it('keeps those same elements in list mode (the strip is compact-only)', async () => {
    const state = {
      workoutView: 'list',
      exWeights: { 'plain-bench': { w: 80 } },
      workouts: [{ d: '2026-08-27', entries: [{ id: 'plain-bench', target: { reps: 5, weight: 60 }, sets: [{ w: 60, r: 5, done: true }] }] }],
    }
    await mount([withExtras([false])], 0, state)

    expect(container.querySelector('.progline')).toBeTruthy()
    expect(container.textContent).toContain('Best:')
    expect(container.textContent).toContain('Last time')
  })

  it('completing a set still starts the rest, like list and cards', async () => {
    await mount([
      exercise('plain-bench', [false], { asked: true }),
      exercise('plain-row', [false], { asked: true }),
    ], 0, { workoutView: 'compact' })

    await toggleSet(0)

    expect(mocks.S.active.entries[0].sets[0].done).toBe(true)
    expect(mocks.startRest).toHaveBeenCalledWith(90, expect.any(Number), expect.objectContaining({ forSet: expect.any(Number) }))
  })
})

// Issue #275: the card says what the routine planned, in every view, and when the rows opened
// somewhere else — progression moved them, or they carry last session's reps.
describe('the plan line', () => {
  const planned = (extra = {}) => exercise('plain-bench', [false, false], {
    planned: { sets: 2, reps: 10, weight: 60 },
    target: { mode: 'reps', sets: 2, reps: 10, weight: 62.5, bodyweight: false },
    ...extra,
  })
  const line = () => container.querySelector('.planline')?.textContent

  it('shows the plan quietly when the rows are the plan', async () => {
    await mount([planned()])
    expect(line()).toBe('Plan: 2 × 10')
  })

  it('leads the same row as the muscle and equipment pills', async () => {
    await mount([{ ...planned(), id: '0025' }])   // a real exercise, so it has muscle and equipment pills
    const row = container.querySelector('.planline').parentElement
    expect(row.firstElementChild).toBe(container.querySelector('.planline'))
    expect(row.querySelectorAll('.tag').length).toBeGreaterThan(0)
  })

  it('says when progression moved the sets or reps', async () => {
    await mount([planned({ target: { mode: 'reps', sets: 3, reps: 10, weight: 0, bodyweight: true } })])
    expect(line()).toBe('Plan: 2 × 10 · today 3 × 10')
  })

  it('says when the reps were carried over from the last session', async () => {
    await mount([planned({ carried: true, sets: [{ w: 62.5, r: 15, done: false }, { w: 62.5, r: 15, done: false }] })])
    expect(line()).toBe('Plan: 2 × 10 · reps from your last session')
  })

  it('reads a double-progression aim inside the range as the plan', async () => {
    await mount([planned({ planned: { sets: 3, reps: 12, repsMin: 8, weight: 40 }, target: { mode: 'reps', sets: 3, reps: 11, repsMin: 8, weight: 40 } })])
    expect(line()).toBe('Plan: 3 × 8–12')
  })

  it('stays in compact view, where the last-time recap and progression line go', async () => {
    await mount([planned()], 0, { workoutView: 'compact' })
    expect(line()).toBe('Plan: 2 × 10')
    expect(container.textContent).not.toContain('Last time')
  })

  it('sits next to a "Last time" that reads this routine\'s own last session (#216)', async () => {
    const session = (d, rid, w, r) => ({ d, routineIds: [rid], entries: [{ id: 'plain-bench', rid, target: { reps: r, weight: w }, sets: [{ w, r, done: true }] }] })
    await mount([planned({ rid: 'A' })], 0, { workouts: [session('2026-08-24', 'A', 60, 10), session('2026-08-26', 'B', 40, 15)] })
    expect(container.textContent).toContain('60×10')
    expect(container.textContent).not.toContain('40×15')
  })

  it('reads a pyramid as its targets, like the routine row (#367)', async () => {
    await mount([planned({ planned: { sets: 5, reps: 12 }, target: { mode: 'reps', sets: 5, reps: 12, pyramid: [12, 8, 6, 'max', 12] } })])
    expect(line()).toBe('Plan: 12 · 8 · 6 · Max · 12')
  })

  it('is not there for an entry with no plan (freestyle, or started before plans were kept)', async () => {
    await mount([exercise('plain-bench', [false])])
    expect(container.querySelector('.planline')).toBeNull()
  })
})

describe('workout view header menu', () => {
  const openMenu = async () => {
    const btn = container.querySelector('button[aria-label="Workout options"]')
    expect(btn).toBeTruthy()
    await act(async () => { btn.dispatchEvent(new dom.Event('click', { bubbles: true })) })
    return mocks.menuSheet.mock.calls.at(-1)[0]
  }
  const item = (menu, label) => menuItemsOf(menu).find(it => it.label === label)

  it('leads with Workout settings and the things done mid-session, folds the rest under More, no Discard (#751)', async () => {
    await mount([exercise('plain-bench', [false])], 0, { active: { workoutView: 'list', routineIds: [] } })

    const menu = await openMenu()
    // 三行常做的在明面上，偶尔用的收在一个「更多」里；没有布局切换（只有一种布局）。
    expect(menu.sections.map(g => g.more ? 'more' : g.items.filter(Boolean).map(it => it.label))).toEqual([
      ['Workout settings'], ['Pause workout', 'Add exercise', 'Add session note'], 'more',
    ])
    expect(menuItemsOf({ sections: menu.sections[2].more }).map(it => it.label)).toEqual(['Add routine', 'Rename workout', 'Don’t count for progression'])
    // No Discard here: it ended this menu as a red trash, right where the exercise ⋯ keeps
    // Remove exercise, and got hit by mistake (#751). The Finish sheet has it.
    expect(menuItemsOf(menu).map(it => it.label)).toEqual([
      'Workout settings', 'Pause workout', 'Add exercise', 'Add session note', 'Add routine', 'Rename workout', 'Don’t count for progression',
    ])
    expect(menuItemsOf(menu).some(it => it.danger)).toBe(false)
    expect(item(menu, 'Workout settings').sub).toBe('1:30 rest · Silent')
    expect(item(menu, 'Don’t count for progression')).toMatchObject({ sub: 'Every exercise in this workout', on: false })
    // One layout: nothing here switches it.
    expect(item(menu, 'Layout')).toBeUndefined()

    await act(async () => { item(menu, 'Rename workout').onClick() })
    expect(mocks.renameWorkoutSheet).toHaveBeenCalled()
  })

  it('folds finished exercises while the setting is on, and shows them again when it is off', async () => {
    await mount([exercise('bench', [true]), exercise('row', [false])], 1, { active: { workoutView: 'list' }, collapseCompleted: true })
    expect(container.querySelectorAll('.wl-summary').length).toBe(1)
    mocks.S.collapseCompleted = false
    await rerender()
    expect(container.querySelector('.wl-summary')).toBeNull()
    expect(container.querySelectorAll('[role="checkbox"]').length).toBe(2)
  })
})

describe('collapsing completed workout exercises', () => {
  const units = () => [...container.querySelectorAll('.wl-unit')]
  const setCurrent = async index => {
    const button = [...units()[index].querySelectorAll('button')].find(b => b.textContent.trim() === 'Set current')
    await act(async () => { button.dispatchEvent(new dom.Event('click', { bubbles: true })) })
    await rerender()
  }

  it.each(['list', 'compact'])('folds the current exercise in %s the moment its last set is ticked, and opens it again on a tap', async workoutView => {
    await mount([exercise('bench', [true, false]), exercise('row', [false])], 0,
      { workoutView, active: { workoutView, collapseCompleted: true } })
    const loggedBefore = structuredClone(mocks.S.active.entries[0].sets)
    await toggleSet(1)
    await rerender()
    // the marker moved on to what is left, so the finished one folded
    expect(mocks.S.active.cur).toBe(1)
    expect(units()[0].querySelector('.wl-summary')).toBeTruthy()
    expect(units()[0].querySelector('.setrow')).toBeNull()
    expect(units()[0].querySelector('.exmedia')).toBeNull()
    expect(units()[1].classList.contains('cur')).toBe(true)
    expect(units()[1].querySelector('.setrow')).toBeTruthy()
    expect(mocks.S.active.entries[0].sets).toEqual([...loggedBefore.slice(0, 1), { ...loggedBefore[1], done: true, at: expect.any(Number) }])
    // a tap on the line opens the sets again, without making it current
    const summary = units()[0].querySelector('button.wl-summary')
    expect(summary.getAttribute('aria-expanded')).toBe('false')
    await click(summary)
    expect(units()[0].querySelectorAll('.setrow').length).toBe(2)
    expect(mocks.S.active.cur).toBe(1)
    const fold = [...units()[0].querySelectorAll('button')].find(b => b.textContent.trim() === 'Fold away')
    expect(fold.getAttribute('aria-expanded')).toBe('true')
    await click(fold)
    expect(units()[0].querySelector('.wl-summary')).toBeTruthy()
    // Set current still brings it back as the one you are on
    await setCurrent(0)
    expect(units()[0].querySelectorAll('.setrow').length).toBe(2)
    // unticking and ticking again is not new progress: the marker stays
    await toggleSet(1)
    await toggleSet(1)
    await rerender()
    expect(mocks.S.active.cur).toBe(0)
  })

  it('keeps the marker where it is when collapsing is off', async () => {
    await mount([exercise('bench', [true, false]), exercise('row', [false])], 0, { active: { workoutView: 'list' } })
    await toggleSet(1)
    await rerender()
    expect(mocks.S.active.cur).toBe(0)
    expect(container.querySelector('.wl-summary')).toBeNull()
  })

  it('leaves the marker alone when the exercise finished last is not the current one', async () => {
    await mount([exercise('bench', [false]), exercise('row', [false]), exercise('squat', [false])], 2,
      { active: { workoutView: 'list', collapseCompleted: true } })
    await toggleSet(0)
    await rerender()
    expect(mocks.S.active.cur).toBe(2)
    expect(units()[0].querySelector('.wl-summary')).toBeTruthy()
  })

  it('stays on the last exercise when nothing is left, and offers the finish', async () => {
    await mount([exercise('bench', [true]), exercise('row', [false])], 1,
      { active: { workoutView: 'list', collapseCompleted: true } })
    await toggleSet(0)   // the bench is folded already, so the row's set is the only tick on screen
    await rerender()
    expect(mocks.S.active.cur).toBe(1)
    expect(mocks.workoutCompleteSheet).toHaveBeenCalledOnce()
    expect(units()[1].querySelector('.wl-summary')).toBeNull()
  })

  it('leaves completed exercises expanded unless the option is enabled', async () => {
    await mount([exercise('bench', [true]), exercise('row', [false])], 1, { workoutView: 'list' })
    expect(container.querySelector('.wl-summary')).toBeNull()
  })

  it('keeps an unfinished warm-up, one unfinished side and an empty exercise expanded', async () => {
    await mount([
      exercise('warmup', [false, true], { sets: [{ w: 20, r: 5, phase: 'warmup', done: false }, { w: 60, r: 5, done: true }] }),
      exercise('side', [false], { target: { mode: 'reps', side: true }, sets: [{ done: false, sides: { L: { done: true }, R: { done: false } } }] }),
      exercise('empty', []), exercise('current', [false]),
    ], 3, { active: { workoutView: 'list', collapseCompleted: true } })
    expect(container.querySelector('.wl-summary')).toBeNull()
  })

  it('collapses a superset only after all members are done and the group is no longer current', async () => {
    await mount([exercise('bench', [true], { sg: 'pair' }), exercise('row', [false], { sg: 'pair' }), exercise('squat', [false])], 2,
      { workoutView: 'list', active: { workoutView: 'list', collapseCompleted: true } })
    expect(units()[0].querySelector('.wl-summary')).toBeNull()
    await toggleSet(1)
    await rerender()
    expect(units()[0].querySelectorAll('.wl-summary .tag').length).toBe(2)
    await setCurrent(0)
    expect(units()[0].querySelectorAll('[role="checkbox"]').length).toBe(2)
  })

  it('treats duplicate exercise occurrences separately when restoring a running session', async () => {
    await mount([exercise('bench', [true]), exercise('bench', [false]), exercise('row', [false])], 2,
      { active: { workoutView: 'compact', collapseCompleted: true } })
    expect(units()[0].querySelector('.wl-summary')).toBeTruthy()
    expect(units()[1].querySelector('.wl-summary')).toBeNull()
  })
})

// Discord: "I use the list layout... I want to minimize/collapse completed exercises so I view
// only what I have yet to do. Not the same as hiding the exercise image."
describe('list layout: only what is left to do (Discord request, #241)', () => {
  const units = () => [...container.querySelectorAll('.wl-unit')]
  const ticks = () => [...container.querySelectorAll('[role="checkbox"]')]
  const session = () => [
    exercise('bench', [false, false]),
    exercise('fly', [false], { sg: 'pair' }), exercise('row', [false], { sg: 'pair' }),
    exercise('squat', [false]),
  ]
  // linkedom has no layout: the header ends at 120 px, the unit with `key` starts at `top`, and
  // every other unit sits above the screen.
  let realRect = null
  afterEach(() => {
    // linkedom's element classes are shared between windows: put the real one back
    if (realRect) parseHTML('<p></p>').window.Element.prototype.getBoundingClientRect = realRect
    realRect = null
  })
  const layout = (key, top) => {
    realRect ||= dom.Element.prototype.getBoundingClientRect
    dom.innerHeight = 800
    dom.scrollY = 0
    dom.scrollTo = vi.fn()
    dom.Element.prototype.getBoundingClientRect = function () {
      if (this.classList?.contains('whdr')) return { top: 0, bottom: 120 }
      if (this.classList?.contains('wl-unit') && this.dataset.unitKey === key) return { top, bottom: top + 400 }
      return { top: -400, bottom: -100 }
    }
  }

  it('folds every finished exercise to one line as the session goes, superset included, and keeps it after a reload', async () => {
    // switched on once in Settings: the session itself never chose
    await mount(session(), 0, { workoutView: 'list', collapseCompleted: true, active: { workoutView: 'list' } })
    expect(mocks.S.active.collapseCompleted).toBeUndefined()
    await toggleSet(0)
    await toggleSet(1)
    await rerender()
    expect(units()[0].querySelector('.wl-summary')).toBeTruthy()
    expect(units()[1].classList.contains('cur')).toBe(true)
    // the superset: its first member moves the marker to its partner, the second finishes the round
    await toggleSet(0)
    await rerender()
    expect(units()[1].querySelector('.wl-summary')).toBeNull()
    await toggleSet(1)
    await rerender()
    expect(units()[1].querySelectorAll('.wl-summary .tag').length).toBe(2)
    expect(units()[2].classList.contains('cur')).toBe(true)
    // what is left is all that is open
    expect(ticks()).toHaveLength(1)
    expect(container.querySelectorAll('.wl-summary').length).toBe(2)
    // a reload (or Resume) brings the same picture back from the saved session
    const saved = structuredClone(mocks.S)
    await unmount()
    mocks.S = saved
    installDom()
    await act(async () => { root.render(React.createElement(Workout)) })
    expect(container.querySelectorAll('.wl-summary').length).toBe(2)
    expect(ticks()).toHaveLength(1)
  })

  it('brings the next exercise up when it is left low on the screen, and leaves the page alone when it is in reach', async () => {
    await mount(session(), 0, { active: { workoutView: 'list', collapseCompleted: true } })
    await flushFrame()   // the list's own open-at-current scroll
    layout('1-2', 700)
    mocks.scrollCalls.length = 0
    await toggleSet(0)
    await toggleSet(1)
    await rerender()   // the mocked store does not render by itself
    expect(mocks.scrollCalls).toHaveLength(1)
    expect(mocks.scrollCalls[0].node.dataset.unitKey).toBe('1-2')
    expect(mocks.scrollCalls[0].options).toEqual({ block: 'start', behavior: 'smooth' })

    await unmount()
    await mount(session(), 0, { active: { workoutView: 'list', collapseCompleted: true } })
    await flushFrame()
    layout('1-2', 300)
    mocks.scrollCalls.length = 0
    await toggleSet(0)
    await toggleSet(1)
    await rerender()
    expect(mocks.S.active.cur).toBe(1)
    expect(mocks.scrollCalls).toEqual([])
  })

  it('is one switch in Settings for every session', async () => {
    await mount([exercise('bench', [true]), exercise('row', [false])], 1, { collapseCompleted: true, active: { workoutView: 'list' } })
    expect(container.querySelectorAll('.wl-summary').length).toBe(1)
    mocks.S.collapseCompleted = false
    await rerender()
    expect(container.querySelector('.wl-summary')).toBeNull()
  })

  it('opens a folded exercise when its chip at the top is tapped, and scrolls to it', async () => {
    await mount([exercise('bench', [true]), exercise('row', [false])], 1, { active: { workoutView: 'list', collapseCompleted: true } })
    await flushFrame()
    mocks.scrollCalls.length = 0
    await click(container.querySelectorAll('.wchip')[0])
    expect(units()[0].querySelector('.wl-summary')).toBeNull()
    await flushFrame()
    expect(mocks.scrollCalls.at(-1).node.dataset.unitKey).toBe('0')
    expect(mocks.S.active.cur).toBe(1)
  })
})

describe('exercise chips at the top of the workout (#323)', () => {
  const chips = () => [...container.querySelectorAll('.wchip')]
  const chip = n => chips()[n - 1]
  const session = () => [exercise('bench', [true, true]), exercise('fly', [true, false], { sg: 'pair' }), exercise('row', [false], { sg: 'pair' }), exercise('squat', [false])]

  it('shows one chip per unit with its state, a superset as one', async () => {
    await mount(session(), 3)
    expect(chips().map(c => c.className)).toEqual(['wchip done', 'wchip partial', 'wchip todo cur'])
    expect(chip(3).getAttribute('aria-current')).toBe('step')
    expect(chip(1).getAttribute('aria-current')).toBeNull()
    // test ids are not in the catalogue, so each name reads as the unknown-exercise fallback
    expect(chip(1).getAttribute('aria-label')).toMatch(/^Exercise 1: .+ \(Finished\)$/)
    expect(chip(2).getAttribute('aria-label')).toMatch(/^Superset 2: .+ \+ .+ \(Started\)$/)
    expect(chip(3).getAttribute('aria-label')).toMatch(/^Exercise 3: .+ \(Not started yet\)$/)
    expect(chip(2).querySelector('[data-icon="link"]')).toBeTruthy()
    expect(container.querySelector('nav.wchips').getAttribute('aria-label')).toBe('Exercises in this workout')
  })

  it('follows the ticks: waiting, then started, then finished', async () => {
    await mount([exercise('bench', [false, false]), exercise('row', [false])], 0)
    expect(chip(1).className).toBe('wchip todo cur')
    await toggleSet(0)
    await rerender()
    expect(chip(1).className).toBe('wchip partial cur')
    await toggleSet(1)
    await rerender()
    expect(chip(1).className).toBe('wchip done cur')
    // ticking never moved the marker, so the chip did not either
    expect(mocks.S.active.cur).toBe(0)
  })

    it.each(['list', 'compact'])('rides in the pinned header in %s and scrolls to the unit without moving Current', async workoutView => {
    await mount(session(), 0, { active: { workoutView } })
    expect(container.querySelector('.whdr .wchips')).toBeTruthy()
    await flushFrame()   // the list's own open-at-current scroll
    mocks.scrollCalls.length = 0
    mocks.headerHeight = 150
    await click(chip(3))
    expect(mocks.scrollCalls).toEqual([])   // waits for the frame, like opening the list
    await flushFrame()
    expect(mocks.scrollCalls).toHaveLength(1)
    expect(mocks.scrollCalls[0].node.dataset.unitKey).toBe('3')
    expect(mocks.scrollCalls[0].options).toEqual({ block: 'start', behavior: 'smooth' })
    expect(container.querySelector('.workout-list').style.getPropertyValue('--whdr-h')).toBe('150px')
    expect(mocks.S.active.cur).toBe(0)
  })

  it('jumps without the glide when the system asks for less motion', async () => {
    await mount(session(), 0, { active: { workoutView: 'list' } })
    dom.matchMedia = q => ({ matches: q.includes('reduce') })
    await flushFrame()
    mocks.scrollCalls.length = 0
    await click(chip(2))
    await flushFrame()
    expect(mocks.scrollCalls[0].options).toEqual({ block: 'start' })
  })

  it('goes away with its switch, and the old line comes back', async () => {
    await mount(session(), 3, { wc: { exerciseChips: false } })
    expect(container.querySelector('.wchips')).toBeNull()
    expect(container.textContent).toContain('Exercise 3 / 3')
    await unmount()
    await mount(session(), 0, { wc: { exerciseChips: false }, active: { workoutView: 'list' } })
    expect(container.querySelector('.wchips')).toBeNull()
  })

  it('has nothing to show in an empty freestyle session', async () => {
    await mount([], 0)
    expect(container.querySelector('.wchips')).toBeNull()
  })
})

describe('workout controls: the more menu and the set menu', () => {
  const lastMenu = () => mocks.menuSheet.mock.calls.at(-1)[0]
  const item = label => menuItemsOf(lastMenu()).find(it => it.label === label)

  // 清单布局里每个动作的 ⋯ 按钮在动作标题那一行（标题里的按钮都带 title="More"）。
  const moreButtons = () => [...container.querySelectorAll('.exhd button[title="More"]')]
  const openMoreOf = async k => { await act(async () => { moreButtons()[k].dispatchEvent(new dom.Event('click', { bubbles: true })) }) }
  const setButtons = () => [...container.querySelectorAll('.setrow .n')]

  it('shows one More button per exercise and no legacy button rows by default', async () => {
    await mount([exercise('plain-bench', [false]), exercise('plain-row', [false])])
    expect(moreButtons()).toHaveLength(2)
    for (const label of ['Move up', 'Swap exercise']) expect(container.querySelector(`button[aria-label="${label}"]`)).toBeNull()
    expect([...container.querySelectorAll('button')].some(b => b.textContent.trim() === 'Remove exercise')).toBe(false)
    expect([...container.querySelectorAll('button')].some(b => b.textContent.trim() === '+ Drop')).toBe(false)
    expect([...container.querySelectorAll('button')].some(b => b.textContent.trim() === 'Add set')).toBe(true)
  })

  it('routes swap, remove, warm-up and details through the More menu of that exercise', async () => {
    await mount([exercise('plain-bench', [false]), exercise('plain-row', [false])], 0)
    await openMoreOf(0)
    expect(mocks.menuSheet).toHaveBeenCalledOnce()
    expect(menuItemsOf(lastMenu()).map(it => it.label)).toEqual(expect.arrayContaining([
      'Add note', 'How to do it', 'Add warm-up set', 'Make superset with next', 'Swap exercise', 'Remove exercise',
    ]))
    // 调换顺序只在清单里拖动，菜单里没有上下移动。
    expect(item('Move up')).toBeUndefined()
    expect(item('Move down')).toBeUndefined()
    expect(item('Remove exercise').danger).toBe(true)

    item('Swap exercise').onClick()
    expect(mocks.swapActiveWorkoutExercise).toHaveBeenCalledWith(0)

    await act(async () => { item('Add warm-up set').onClick() })
    expect(mocks.S.active.entries[0].sets.some(s => s.phase === 'warmup' || s.warmup)).toBe(true)

    await act(async () => { item('Remove exercise').onClick() })
    expect(mocks.confirmSheet).toHaveBeenCalled()
  })

  it('adds an in-session warm-up at the bar, never under it', async () => {
    const bench = exercise('0025', [false], { target: { mode: 'reps', reps: 10, weight: 55 }, sets: [{ w: 55, r: 10, done: false }] })
    await mount([bench], 0, { unit: 'lb' })
    await openMoreOf(0)
    await act(async () => { item('Add warm-up set').onClick() })
    expect(mocks.S.active.entries[0].sets.map(s => s.w)).toEqual([45, 55])
    // added by hand, so it is part of your setup (#525)
    expect(mocks.S.active.entries[0].sets.map(s => s.edited)).toEqual([true, undefined])
  })

  it('opens the exercise history sheet from the More menu, for the tapped exercise', async () => {
    await mount([exercise('plain-bench', [false]), exercise('plain-row', [false])], 1)
    await openMoreOf(1)
    const history = item('History')
    expect(history.icon).toBe('history')
    history.onClick()
    expect(mocks.exerciseHistorySheet).toHaveBeenCalledWith('plain-row')
  })

  it('opens a per-set menu from the set number: failure and copy on show, drop, note and phase under More', async () => {
    await mount([exercise('plain-bench', [false, false])])
    await act(async () => { setButtons()[1].dispatchEvent(new dom.Event('click', { bubbles: true })) })
    expect(menuItemsOf(lastMenu()).map(it => it.label)).toEqual(['Taken to failure', 'Copy this set', 'Drop set', 'Note', 'Make it a warm-up set', 'Remove this set'])
    expect(item('Make it a warm-up set').icon).toBe('sunrise')
    // 没有每组自己的休息、节奏、颜色标签、录制视频和休息暂停组入口。
    for (const gone of ['Rest after this set', 'Tempo', 'Colour tag', 'Film this set', 'Rest-pause burst']) expect(item(gone)).toBeUndefined()

    await act(async () => { item('Drop set').onClick() })
    expect(mocks.S.active.entries[0].sets[1].drops?.length).toBe(1)

    await act(async () => { setButtons()[1].dispatchEvent(new dom.Event('click', { bubbles: true })) })
    await act(async () => { item('Remove this set').onClick() })
    expect(mocks.S.active.entries[0].sets.length).toBe(1)
  })

  // Cardio effort (Discord thehypetrainhobo): the third column stays the incline, so the rating
  // sits in the set menu, RPE only, and lands on the row as `rpe` for the fatigue model.
  it('rates a cardio row in RPE from its set menu, whatever the profile logs', async () => {
    await mount([exercise('plain-treadmill', [false], {
      target: { mode: 'cardio', min: 30, speed: 5 },
      sets: [{ min: 30, speed: 5, done: true }],
    })], 0, { effort: 'rir' })
    const openSet = async () => { await act(async () => { setButtons()[0].dispatchEvent(new dom.Event('click', { bubbles: true })) }) }
    await openSet()
    expect(item('Taken to failure')).toBeUndefined()
    expect(item('How hard it felt').sub).toBe('Not rated yet')
    mocks.effortPickerSheet.mockClear()
    await act(async () => { item('How hard it felt').onClick() })
    const [scale, value, onPick, opts] = mocks.effortPickerSheet.mock.calls.at(-1)
    expect([scale, value, opts]).toEqual(['rpe', null, { cardio: true }])
    await act(async () => { onPick(6) })
    expect(mocks.S.active.entries[0].sets[0]).toMatchObject({ rpe: 6, done: true })
    expect('rir' in mocks.S.active.entries[0].sets[0]).toBe(false)
    await rerender()
    await openSet()
    expect(item('How hard it felt').sub).toBe('RPE 6')
    // Cleared, the key goes again.
    await act(async () => { item('How hard it felt').onClick() })
    await act(async () => { mocks.effortPickerSheet.mock.calls.at(-1)[2](null) })
    expect('rpe' in mocks.S.active.entries[0].sets[0]).toBe(false)
  })

  // Q5: the same rating as a chip on the row, so nobody has to know about the set menu.
  it('shows a cardio row\'s effort as a chip: "Rate it", then "RPE 6" in its colour, off with the Effort module', async () => {
    const tread = () => [exercise('plain-treadmill', [false], { target: { mode: 'cardio', min: 30, speed: 5 }, sets: [{ min: 30, speed: 5, done: false }] })]
    await mount(tread(), 0)
    const chip = () => container.querySelector('.cardio-eff')
    expect(chip().textContent).toBe('Rate it')
    expect(chip().getAttribute('aria-label')).toBe('Rate how hard it felt')
    mocks.effortPickerSheet.mockClear()
    await act(async () => { chip().dispatchEvent(new dom.Event('click', { bubbles: true })) })
    const [scale, value, onPick, opts] = mocks.effortPickerSheet.mock.calls.at(-1)
    expect([scale, value, opts]).toEqual(['rpe', null, { cardio: true }])
    await act(async () => { onPick(6) })
    await rerender()
    expect(mocks.S.active.entries[0].sets[0].rpe).toBe(6)
    expect(chip().textContent).toBe('RPE 6')
    expect(chip().classList.contains('on')).toBe(true)
    expect(chip().style.getPropertyValue('--eff')).not.toBe('')
    await unmount()
    await mount(tread(), 0, { modules: { effort: false } })
    expect(chip()).toBeNull()
  })

  it('puts no effort chip on a lift or a cardio warm-up', async () => {
    await mount([exercise('plain-bench', [false])])
    expect(container.querySelector('.cardio-eff')).toBeNull()
  })

    it('offers no effort row on a lift, where the column already does it', async () => {
    await mount([exercise('plain-bench', [false])])
    await act(async () => { setButtons()[0].dispatchEvent(new dom.Event('click', { bubbles: true })) })
    expect(item('How hard it felt')).toBeUndefined()
  })

  // A set no longer gets a rest of its own from its menu; one that already carries one (an older
  // workout, a plan's intensifier) still rests what it says, and the menu does not offer to change it.
  it('rests what a set already carries, and the exercise rest for one that carries none', async () => {
    await mount([exercise('ramped-squat', [false, false, false, false], {
      target: { mode: 'reps', reps: 6, weight: 125, bodyweight: false, restSec: 150 },
      sets: [{ w: 125, r: 6, done: false, restSec: 0 }, { w: 125, r: 6, done: false, restSec: 240 }, { w: 125, r: 6, done: false }, { w: 125, r: 6, done: false }],
    })])
    await toggleSet(0)
    expect(mocks.startRest).toHaveBeenLastCalledWith(0, 0, expect.objectContaining({ forSet: 0 }))
    await toggleSet(1)
    expect(mocks.startRest).toHaveBeenLastCalledWith(240, 0, expect.objectContaining({ forSet: 1 }))
    await toggleSet(2)
    expect(mocks.startRest).toHaveBeenLastCalledWith(150, 0, expect.objectContaining({ forSet: 2 }))

    await act(async () => { setButtons()[1].dispatchEvent(new dom.Event('click', { bubbles: true })) })
    expect(item('Rest after this set')).toBeUndefined()
  })

  it('marks a set as taken to failure from its menu, with an F on its number, and back', async () => {
    await mount([exercise('plain-bench', [false, false])])
    const openSet = async k => { await act(async () => { setButtons()[k].dispatchEvent(new dom.Event('click', { bubbles: true })) }) }
    await openSet(1)
    expect(item('Taken to failure').on).toBe(false)
    await act(async () => { item('Taken to failure').onClick() })
    expect(mocks.S.active.entries[0].sets[1].failure).toBe(true)
    expect(mocks.S.active.entries[0].sets[0].failure).toBeUndefined()
    await rerender()
    const n = setButtons()[1]
    expect(n.getAttribute('aria-label')).toMatch(/^Set 2, Taken to failure/)
    expect(n.querySelector('.failmark').textContent).toBe('F')
    await openSet(1)
    expect(item('Taken to failure').on).toBe(true)
    await act(async () => { item('Taken to failure').onClick() })
    expect('failure' in mocks.S.active.entries[0].sets[1]).toBe(false)
  })

  it('makes a work set a warm-up and back, and keeps one work set', async () => {
    await mount([exercise('plain-bench', [true, false])])
    // a warm-up's number button is "Set 1" too, so rows are picked by position
    const openSet = async k => { await act(async () => { container.querySelectorAll('button.n')[k].dispatchEvent(new dom.Event('click', { bubbles: true })) }) }
    await openSet(1)
    await act(async () => { item('Make it a warm-up set').onClick() })
    const sets = () => mocks.S.active.entries[0].sets
    // moved in front of the work sets, in the shape Add warm-up set gives one
    expect(sets()[0]).toEqual({ w: 60, r: 5, done: false, phase: 'warmup', warmup: true, edited: true })
    expect(isWarmupRow(sets()[1])).toBe(false)
    // the last work set cannot become one too
    await rerender()
    await openSet(1)
    expect(item('Make it a warm-up set')).toBeUndefined()
    // and a warm-up counts as a working set again
    await openSet(0)
    expect(lastMenu().title).toBe('Warm-up')
    await act(async () => { item('Count it as a working set').onClick() })
    expect(sets().every(x => !isWarmupRow(x))).toBe(true)
    expect(sets()[0]).toEqual({ w: 60, r: 5, done: false })
  })

  // #575: a per-side exercise's set menu had no "Make it a warm-up set".
  it('makes a per-side set a warm-up and back, both sides kept', async () => {
    const side = (l, r) => ({ w: 20, r: l + r, done: false, sides: { L: { w: 20, r: l, done: false }, R: { w: 20, r: r, done: false } } })
    await mount([{ id: 'plain-lunge', target: { mode: 'reps', reps: 10, weight: 20, side: true }, sets: [side(5, 5), side(4, 6)] }])
    const openSet = async k => { await act(async () => { container.querySelectorAll('button.n')[k].dispatchEvent(new dom.Event('click', { bubbles: true })) }) }
    await openSet(1)
    await act(async () => { item('Make it a warm-up set').onClick() })
    const sets = () => mocks.S.active.entries[0].sets
    expect(isWarmupRow(sets()[0])).toBe(true)
    expect(sets()[0].sides).toEqual({ L: { w: 20, r: 4, done: false }, R: { w: 20, r: 6, done: false } })
    await rerender()
    await openSet(0)
    await act(async () => { item('Count it as a working set').onClick() })
    expect(sets().every(x => !isWarmupRow(x))).toBe(true)
    expect(sets()[0].sides).toEqual({ L: { w: 20, r: 4, done: false }, R: { w: 20, r: 6, done: false } })
  })

    it('drops the +/- buttons when steppers are off and keeps the number field', async () => {
    await mount([exercise('plain-bench', [false])], 0, { wc: { steppers: false } })
    expect([...container.querySelectorAll('.setrow .stp button')].filter(b => /Increase|Decrease/.test(b.getAttribute('aria-label') || ''))).toHaveLength(0)
    expect(container.querySelector('.setrow .stp.plain .num')).toBeTruthy()
  })
})

// Rating a set's effort concludes it (issue #64): picking an RIR/RPE value ticks the set and
// starts the rest timer, so you don't confirm a finished set twice.
describe('effort rating auto-ends the set', () => {
  // Open the effort picker for set `index` and return the onPick callback the cell handed it.
  async function openEffortPicker(index = 0) {
    const cell = container.querySelectorAll('.setrow .effcell.is-empty, .setrow .effcell-stp .val')[index]
    expect(cell).toBeTruthy()
    await act(async () => { cell.dispatchEvent(new dom.Event('click', { bubbles: true })) })
    const call = mocks.effortPickerSheet.mock.calls.at(-1)
    expect(call?.[2]).toEqual(expect.any(Function))
    return call[2]
  }

  it('ticks the set and starts the rest timer when a rating is picked', async () => {
    await mount([exercise('plain-bench', [false, false])], 0, { effort: 'rir' })
    const onPick = await openEffortPicker(0)

    await act(async () => { onPick(2) })

    expect(mocks.S.active.entries[0].sets[0].rir).toBe(2)
    expect(mocks.S.active.entries[0].sets[0].done).toBe(true)
    expect(mocks.startRest).toHaveBeenCalledWith(90, expect.any(Number), expect.objectContaining({ forSet: expect.any(Number) }))
  })

  it('does not re-toggle a set that is already done — a rating change leaves it done', async () => {
    await mount([exercise('plain-bench', [true, false])], 0, { effort: 'rir' })
    const onPick = await openEffortPicker(0)

    await act(async () => { onPick(1) })

    expect(mocks.S.active.entries[0].sets[0].rir).toBe(1)
    expect(mocks.S.active.entries[0].sets[0].done).toBe(true)   // stays done, not toggled off
    // No rest timer for a re-rate of already-finished work (would have been the "recheck" path).
    expect(mocks.startRest).not.toHaveBeenCalled()
  })

  it('clearing a rating never un-ticks the set — ending a set stays a manual undo', async () => {
    await mount([exercise('plain-bench', [false]), exercise('next', [false])], 0, { effort: 'rir' })
    const onPick = await openEffortPicker(0)

    await act(async () => { onPick(3) })          // rate → done
    expect(mocks.S.active.entries[0].sets[0].done).toBe(true)

    await act(async () => { onPick(null) })        // clear the number
    expect(mocks.S.active.entries[0].sets[0].rir).toBeUndefined()
    expect(mocks.S.active.entries[0].sets[0].done).toBe(true)   // still done
  })
})

describe('per-side effort completion', () => {
  it.each(['rir', 'rpe'])('completes only the rated side for %s and keeps undo explicit', async scale => {
    const side = () => ({ w: 20, r: 8, done: false })
    await mount([exercise('plain-bench', [false], {
      target: { mode: 'reps', side: true, reps: 16, weight: 20, bodyweight: false },
      sets: [
        { w: 20, r: 16, done: false, sides: { L: side(), R: side() } },
        { w: 20, r: 16, done: false, sides: { L: side(), R: side() } },
      ],
    })], 0, { effort: scale })
    const cells = container.querySelectorAll('.side-rows .effcell.is-empty')
    await act(async () => { cells[0].dispatchEvent(new dom.Event('click', { bubbles: true })) })
    const leftPick = mocks.effortPickerSheet.mock.calls.at(-1)[2]
    await act(async () => { leftPick(scale === 'rir' ? 2 : 8) })
    let set = mocks.S.active.entries[0].sets[0]
    expect(set.sides.L.done).toBe(true)
    expect(set.sides.R.done).toBe(false)
    expect(set.done).toBe(false)
    expect(mocks.startRest).not.toHaveBeenCalled()
    await act(async () => { leftPick(3); leftPick(null) })
    expect(mocks.S.active.entries[0].sets[0].sides.L.done).toBe(true)
    expect(mocks.S.active.entries[0].sets[0].sides.L[scale]).toBeUndefined()
    await act(async () => { cells[1].dispatchEvent(new dom.Event('click', { bubbles: true })) })
    const rightPick = mocks.effortPickerSheet.mock.calls.at(-1)[2]
    await act(async () => { rightPick(scale === 'rir' ? 0 : 10) })
    set = mocks.S.active.entries[0].sets[0]
    expect(set.done).toBe(true)
    expect(mocks.startRest).toHaveBeenCalledWith(90, expect.any(Number), expect.objectContaining({ forSet: expect.any(Number) }))
    const calls = mocks.startRest.mock.calls.length
    await act(async () => { rightPick(1) })
    expect(set.sides.R.done).toBe(true)
    expect(mocks.startRest).toHaveBeenCalledTimes(calls)
  })
})

// QA C9: custom exercises store their target as a muscle-map id ("gluteal"); the tag under the
// exercise name has to show the same label the detail sheet does (Glutes), not the raw id.
describe('Workout exercise tags', () => {
  it('names a custom exercise\'s target muscle by its display name', async () => {
    const { registerCustom } = await import('../lib/exercises.js')
    registerCustom([{ id: 'cqa1', n: 'QA Custom Thrust', bp: 'upper legs', eq: 'barbell', custom: true, tg: 'gluteal', sm: [], primaries: ['gluteal'], secondaries: [], muscleGroups: ['gluteal'] }])
    try {
      await mount([exercise('cqa1', [false])])
      const tags = [...container.querySelectorAll('.tag')].map(tag => tag.textContent.trim())
      expect(tags).toContain('Glutes')
      expect(tags).not.toContain('gluteal')
    } finally { registerCustom([]) }
  })

  // The cardio target "cardiovascular system" is a translated key of its own; mapping it through
  // MUSCLE_NAME must not turn "Herz-Kreislauf" back into English for every built-in cardio exercise.
  it('keeps the cardio target translated (burpee, de)', async () => {
    const { _setLangState } = await import('../lib/i18n-core.js')
    const { default: de } = await import('../locales/de.js')
    _setLangState('de', de, null, null)
    try {
      await mount([exercise('1160', [false])])
      const tags = [...container.querySelectorAll('.tag')].map(tag => tag.textContent.trim())
      expect(tags).toContain('Herz-Kreislauf')
      expect(tags).not.toContain('Cardiovascular system')
    } finally { _setLangState('en', null, null, null) }
  })
})

describe('set-row column header', () => {
  // A screen reader lands on the number fields and the +/- buttons without seeing the column
  // header above them: each field carries the header's name, and its stepper is a named group.
  it('names every weight and reps field after its column', async () => {
    await mount([exercise('plain-bench', [false, false])])
    const row = container.querySelector('.setrow')
    const fields = [...row.querySelectorAll('input.num')]
    expect(fields.length).toBe(2)
    // With the set in front, since every row has the same two fields (P4).
    expect(fields[0].getAttribute('aria-label')).toMatch(/^Set 1: Weight/)
    expect(fields[1].getAttribute('aria-label')).toMatch(/^Set 1: Reps/)
    for (const f of fields) {
      const group = f.closest('.stp')
      expect(group.getAttribute('role')).toBe('group')
      expect(group.getAttribute('aria-label')).toBe(f.getAttribute('aria-label'))
    }
  })
  // P4 (1.4.5): a row's steppers, fields, effort cell and tick all repeat down the sets, so each
  // says its set, and a warm-up says "Warm-up 1" instead of sharing "Set 1" with the first work set.
  const namesIn = root => [...root.querySelectorAll('button, input, [role="checkbox"]')]
    .filter(el => !el.closest('[inert], [aria-hidden="true"]'))
    .map(el => `${el.getAttribute('role') || el.tagName.toLowerCase()}|${el.getAttribute('aria-label') || el.textContent.trim()}`)
  const repeated = names => [...new Set(names.filter((n, i) => names.indexOf(n) !== i))]
  it('gives every control of every set row a name of its own', async () => {
    await mount([exercise('plain-bench', [false, false, false], {
      sets: [{ w: 30, r: 5, done: false, warmup: true }, { w: 60, r: 5, done: false, rir: 2 }, { w: 60, r: 5, done: false }, { w: 60, r: 5, done: false }],
    })], 0, { effort: 'rir' })
    const card = container.querySelector('.setrow').closest('.card')
    // 清单布局里每个名字后面带着动作名（几个动作同时在页面上时不会撞名）：比对时把这一段去掉。
    const suffix = container.querySelector('.exhd button[title="More"]').getAttribute('aria-label').replace(/^More/, '')
    const names = namesIn(card).map(n => (suffix && n.endsWith(suffix) ? n.slice(0, -suffix.length) : n))
    expect(repeated(names)).toEqual([])
    expect(names).toEqual(expect.arrayContaining([
      'button|Warm-up 1', 'input|Warm-up 1: Reps', 'checkbox|Warm-up 1: Done',
      'button|Set 1', 'button|Set 1: Reps: Decrease', 'input|Set 1: Reps', 'button|Set 1: Reps: Increase', 'checkbox|Set 1 done',
      'button|Set 2: RIR', 'button|Set 3: RIR', 'checkbox|Set 3 done',
    ]))
    expect(names.some(n => /^button\|Set 1: Weight \(kg\): Increase$/.test(n))).toBe(true)
    // What is on screen did not change: the empty effort cell still reads "RIR".
    expect([...card.querySelectorAll('.effcell.is-empty')].map(b => b.textContent)).toEqual(['RIR', 'RIR', 'RIR'])
  })
  it('names the swipe actions after their set, and drops and bursts after theirs', async () => {
    await mount([exercise('plain-bench', [false, false], {
      sets: [{ w: 60, r: 5, done: false, type: 'dropset', drops: [{ w: 50, r: 5 }, { w: 40, r: 5 }] }, { w: 60, r: 5, done: false, type: 'restpause', clusters: [{ r: 2, restSec: 15 }] }],
    })])
    const suffix = container.querySelector('.exhd button[title="More"]').getAttribute('aria-label').replace(/^More/, '')
    const strip = n => (suffix && n && n.endsWith(suffix) ? n.slice(0, -suffix.length) : n)
    const panes = [...container.querySelectorAll('.swpane button')].map(b => [strip(b.getAttribute('aria-label')), b.textContent.trim()])
    expect(panes).toEqual([['Set 1: Copy set', 'Copy set'], ['Set 1: Delete', 'Delete'], ['Set 2: Copy set', 'Copy set'], ['Set 2: Delete', 'Delete']])
    const subs = [...container.querySelectorAll('.subrow button, .subrow input')].map(el => strip(el.getAttribute('aria-label')))
    expect(repeated(subs)).toEqual([])
    expect(subs).toEqual(expect.arrayContaining(['Set 1: Drop 1: Reps', 'Set 1: Drop 2: Reps: Increase', 'Set 1: Drop 2: Remove', 'Set 2: Burst 1: Remove']))
  })
  it('adds the exercise when several are on screen, so two exercises never share a "Set 1"', async () => {
    await mount([exercise('0025', [false, false]), exercise('0027', [false, false])], 0, { active: { workoutView: 'list' } })
    const names = namesIn(container).filter(n => /Set \d|More|Add set/.test(n))
    expect(repeated(names)).toEqual([])
    const more = [...container.querySelectorAll('.exhd button.iconbtn')].map(b => b.getAttribute('aria-label'))
    expect(more).toHaveLength(2)
    expect(more.every(n => /^More, \S/.test(n))).toBe(true)
    expect(names.filter(n => /^input\|Set 1: Reps, /.test(n))).toEqual(['input|Set 1: Reps, Barbell Bench Press', 'input|Set 1: Reps, Barbell Bent Over Row'])
  })
  it('tells the same exercise twice in one session apart by its place', async () => {
    await mount([exercise('0025', [false, false]), exercise('0027', [false]), exercise('0025', [false, false])], 0, { active: { workoutView: 'list' } })
    const names = namesIn(container).filter(n => /Set \d|More|Add set|Minimize|Expand/.test(n))
    expect(repeated(names)).toEqual([])
    expect(names).toEqual(expect.arrayContaining(['input|Set 1: Reps, 1. Barbell Bench Press', 'input|Set 1: Reps, 3. Barbell Bench Press', 'input|Set 1: Reps, Barbell Bent Over Row']))
  })
  it('keeps the exercise last in a drop’s stepper names, like the rows above it', async () => {
    await mount([exercise('0025', [false], { sets: [{ w: 60, r: 5, done: false, type: 'dropset', drops: [{ w: 50, r: 5 }] }] }), exercise('0027', [false])], 0, { active: { workoutView: 'list' } })
    const subs = [...container.querySelectorAll('.subrow button, .subrow input')].map(el => el.getAttribute('aria-label'))
    expect(subs).toEqual(expect.arrayContaining([
      'Set 1: Drop 1: Reps: Decrease, Barbell Bench Press', 'Set 1: Drop 1: Reps, Barbell Bench Press', 'Set 1: Drop 1: Reps: Increase, Barbell Bench Press', 'Set 1: Drop 1: Remove, Barbell Bench Press',
    ]))
    expect(subs.filter(n => /Press: (In|De)crease$/.test(n))).toEqual([])
  })
  it('names each superset’s Unpair in the list view', async () => {
    await mount([exercise('0025', [false], { sg: 'a' }), exercise('0027', [false], { sg: 'a' }), exercise('0031', [false], { sg: 'b' }), exercise('0032', [false], { sg: 'b' })], 0, { active: { workoutView: 'list' } })
    const unpair = [...container.querySelectorAll('.ss-hd button')].map(b => [b.getAttribute('aria-label'), b.textContent.trim()])
    expect(unpair).toEqual([['Superset 1 / 2: Unpair', 'Unpair'], ['Superset 2 / 2: Unpair', 'Unpair']])
  })
  // The L/R rows carry a badge in front of the weight cell that a straight row does not have, so
  // the shared header needs to know it is sitting over per-side rows to offset its columns (QA C5).
  it('marks the header of a per-side exercise so the CSS can offset it by the L/R badge', async () => {
    const side = () => ({ w: 20, r: 8, done: false })
    await mount([
      exercise('plain-bench', [false]),
      exercise('side-curl', [false], {
        target: { mode: 'reps', side: true, reps: 16, weight: 20, bodyweight: false },
        sets: [{ w: 20, r: 16, done: false, sides: { L: side(), R: side() } }],
      }),
    ], 0, { active: { workoutView: 'list' } })
    const heads = container.querySelectorAll('.sethead')
    expect(heads.length).toBe(2)
    expect(heads[0].classList.contains('per-side')).toBe(false)
    expect(heads[1].classList.contains('per-side')).toBe(true)
    expect(container.querySelector('.setrow-side .sidetag')).toBeTruthy()
  })

  // A unilateral warm-up is a side set too (issue #60), so it renders as the L/R stack like the
  // work set below it — not the old single scalar row where 12 reps meant 6 per side on one line
  // with one shared RIR. The render guard dropped its `!warm` exclusion for exactly this.
  it('renders a per-side warm-up as its own L/R stack, not a single scalar row', async () => {
    const side = (r) => ({ w: 20, r, done: false })
    await mount([
      exercise('side-curl', [], {
        target: { mode: 'reps', side: true, reps: 16, weight: 20, bodyweight: false },
        sets: [
          // a per-side warm-up (half the reps on each side) ...
          { w: 10, r: 16, phase: 'warmup', warmup: true, done: false, sides: { L: side(8), R: side(8) } },
          // ... and a per-side work set
          { w: 20, r: 16, done: false, sides: { L: side(8), R: side(8) } },
        ],
      }),
    ])
    // both the warm-up and the work set render as L/R stacks: two side rows, four L/R badges
    expect(container.querySelectorAll('.setrow-side').length).toBe(2)
    expect(container.querySelectorAll('.setrow-side .sidetag').length).toBe(4)
    // the warm-up phase label is present, and no warm-up fell through to a scalar .setrow
    expect(container.querySelector('.setph')).toBeTruthy()
  })

  // A weighted hold's row has the play button in front of the tick, so its cells get less room than
  // a straight row's and the CSS sizes them (and the header over them) by the `timed` marker.
  it('marks a timed hold\'s rows and header, and neither on a rep set', async () => {
    await mount([
      exercise('timed-plank', [false], {
        target: { mode: 'time', sec: 30, weight: 60, bodyweight: false },
        sets: [{ sec: 30, w: 60, done: false }],
      }),
      exercise('plain-bench', [false]),
    ], 0, { active: { workoutView: 'list' } })
    const heads = container.querySelectorAll('.sethead')
    expect(heads[0].classList.contains('timed')).toBe(true)
    expect(container.querySelector('.setrow.timed .setgo')).toBeTruthy()
    expect(heads[1].classList.contains('timed')).toBe(false)
    expect(container.querySelectorAll('.setrow.timed').length).toBe(1)
  })

  // With the +/- buttons switched off the cells' floors are the bare numbers; the header must
  // freeze its columns the same way or the labels drift, so it carries the cells' `plain`.
  it('carries `plain` on the header when the steppers are off', async () => {
    await mount([exercise('plain-bench', [false])], 0, { wc: { steppers: false } })
    expect(container.querySelector('.sethead').classList.contains('plain')).toBe(true)
    expect(container.querySelector('.setrow .stp.w').classList.contains('plain')).toBe(true)
  })
})

// #173: the line under an exercise holds the rows against the last time in this routine, or
// against the best set of the exercise; tapping the line switches, for every exercise.
describe('the reference line: last time or best set', () => {
  const session = (d, rid, w, r) => ({ d, start: Date.parse(d + 'T18:00:00'), routineIds: [rid], entries: [{ id: 'plain-bench', rid, target: { reps: r, weight: w }, sets: [{ w, r, done: true }] }] })
  const history = [session('2026-08-10', 'B', 80, 5), session('2026-08-24', 'A', 60, 10), session('2026-08-26', 'A', 55, 8)]
  const line = () => container.querySelector('.refline')

  it('reads last time in this routine by default, and the best set once switched', async () => {
    await mount([exercise('plain-bench', [false], { rid: 'A' })], 0, { workouts: history })
    expect(line().textContent).toMatch(/^Last time \(.+\): 55×8$/)
    await act(async () => { line().dispatchEvent(new dom.Event('click', { bubbles: true })) })
    expect(mocks.S.logRef).toBe('best')
    await rerender()
    // the heaviest set of the exercise from any routine, not just this one
    expect(line().textContent).toMatch(/^Best set \(.+\): 80×5$/)
    await act(async () => { line().dispatchEvent(new dom.Event('click', { bubbles: true })) })
    expect(mocks.S.logRef).toBe('last')
  })

  // #363: how long ago, counted from the session's own day; the date stays in the title and name.
  it('says how long ago, counted from the day the session is logged on', async () => {
    await mount([exercise('plain-bench', [false], { rid: 'A' })], 0, { workouts: history, active: { d: '2026-08-29' } })
    expect(line().textContent).toBe('Last time (3 days ago): 55×8')
    const time = line().querySelector('time')
    expect(time.outerHTML).toMatch(/datetime="2026-08-26"/i)
    expect(time.getAttribute('title')).toMatch(/2026/)
    expect(line().getAttribute('aria-label')).toMatch(/^Last time \(3 days ago, .+2026\): 55×8\. Show your best set instead$/)
    await unmount()
    // back-filled into the past: last time is counted from that day, not from today
    await mount([exercise('plain-bench', [false], { rid: 'A' })], 0, { workouts: history.slice(0, 2), active: { d: '2026-08-25' } })
    expect(line().textContent).toBe('Last time (yesterday): 60×10')
  })

  it('is not there before the exercise was ever logged', async () => {
    await mount([exercise('plain-bench', [false])], 0, { logRef: 'best' })
    expect(line()).toBeNull()
  })

  // Logged before only as a hold, today as reps: there is a last time but no best set in this
  // mode. The line used to vanish, and the switch back to "Last time" with it.
  it('stays on the card when there is no best set in this mode yet, and still switches back', async () => {
    const hold = { d: '2026-08-26', start: Date.parse('2026-08-26T18:00:00'), routineIds: ['A'],
      entries: [{ id: 'plain-bench', rid: 'A', target: { mode: 'time', sec: 30 }, sets: [{ sec: 30, w: 0, done: true }] }] }
    await mount([exercise('plain-bench', [false], { rid: 'A' })], 0, { workouts: [hold], logRef: 'best' })
    expect(line().textContent).toBe('Best set: nothing logged this way yet')
    await act(async () => { line().dispatchEvent(new dom.Event('click', { bubbles: true })) })
    expect(mocks.S.logRef).toBe('last')
    await rerender()
    expect(line().textContent).toMatch(/^Last time \(.+\): 0:30$/)
  })

  // #284 review: a workout logged into the past is held against what came before its day, the
  // history its rows were built from, not against a session logged after it.
  it('reads the history before the day of a workout logged into the past', async () => {
    const later = [...history, session('2026-08-28', 'A', 90, 3)]
    const past = { d: '2026-08-25', start: Date.parse('2026-08-25T18:00:00'), backfill: { durationMin: 60, replaceId: null } }
    await mount([exercise('plain-bench', [false], { rid: 'A' })], 0, { workouts: later, active: past })
    expect(line().textContent).toMatch(/^Last time \(.+\): 60×10$/)
    await act(async () => { line().dispatchEvent(new dom.Event('click', { bubbles: true })) })
    await rerender()
    expect(line().textContent).toMatch(/^Best set \(.+\): 80×5$/)
    expect(container.textContent).toContain('Best: 80 kg')
  })

  // Arabic: a set right after the label took the label's direction and read 8×60, while the
  // sets after a Latin "RIR" read 60×8. Each set is its own left-to-right island.
  it('isolates every set from the text around it', async () => {
    const two = [{ d: '2026-08-26', start: Date.parse('2026-08-26T18:00:00'), routineIds: ['A'],
      entries: [{ id: 'plain-bench', rid: 'A', target: { reps: 8, weight: 60 }, sets: [{ w: 60, r: 8, rir: 3, done: true }, { w: 60, r: 8, rir: 2, done: true }] }] }]
    await mount([exercise('plain-bench', [false], { rid: 'A' })], 0, { workouts: two })
    const sets = [...line().querySelectorAll('bdi')]
    expect(sets.map(b => [b.getAttribute('dir'), b.textContent])).toEqual([['ltr', '60×8 (RIR 3)'], ['ltr', '60×8 (RIR 2)']])
    expect(line().textContent).toMatch(/^Last time \(.+\): 60×8 \(RIR 3\), 60×8 \(RIR 2\)$/)
  })

  // A per-side set in Arabic carries its side words ("يسار 15×8 · يمين 15×7"). Forced left to
  // right, each word stood on the wrong side of its numbers and the numbers after it turned
  // round; isolated in its own direction it reads as before, next to sets that are forced.
  it('leaves a set with right-to-left words in its own direction', async () => {
    const { _setLangState } = await import('../lib/i18n-core.js')
    const { default: ar } = await import('../locales/ar.js')
    const side = r => ({ w: 15, r, done: true })
    const sided = [{ d: '2026-08-26', start: Date.parse('2026-08-26T18:00:00'), routineIds: ['A'],
      entries: [{ id: 'plain-bench', rid: 'A', target: { mode: 'reps', side: true, reps: 16, weight: 15, bodyweight: false },
        sets: [{ w: 15, r: 15, done: true, sides: { L: side(8), R: side(7) } }] }] }]
    _setLangState('ar', ar, null, null)
    try {
      await mount([exercise('plain-bench', [false], { rid: 'A' })], 0, { workouts: sided })
      const sets = [...line().querySelectorAll('bdi')]
      // the label carries its own isolates now (lib/bidi.js): first-strong around it, each
      // weight×reps a left-to-right run inside it
      expect(sets.map(b => [b.getAttribute('dir'), b.textContent])).toEqual([['auto', `\u2068${ar.L} \u206615×8\u2069 · ${ar.R} \u206615×7\u2069\u2069`]])
    } finally { _setLangState('en', null, null, null) }
    await mount([exercise('plain-bench', [false], { rid: 'A' })], 0, { workouts: sided })
    expect([...line().querySelectorAll('bdi')].map(b => [b.getAttribute('dir'), b.textContent])).toEqual([['ltr', 'L 15×8 · R 15×7']])
  })

  // The text is the reference; the name also says what a tap does, after the text it shows.
  it('names the switch a tap makes', async () => {
    await mount([exercise('plain-bench', [false], { rid: 'A' })], 0, { workouts: history })
    expect(line().getAttribute('aria-label')).toMatch(/^Last time \(.+\): 55×8\. Show your best set instead$/)
    await act(async () => { line().dispatchEvent(new dom.Event('click', { bubbles: true })) })
    await rerender()
    expect(line().getAttribute('aria-label')).toMatch(/^Best set \(.+\): 80×5\. Show last time instead$/)
  })
})

// #284: logging a past workout that went as planned takes one tap, not one per set.
describe('mark all sets done while logging a past workout', () => {
  const openMenu = async () => {
    const btn = container.querySelector('button[aria-label="Workout options"]')
    await act(async () => { btn.dispatchEvent(new dom.Event('click', { bubbles: true })) })
    return mocks.menuSheet.mock.calls.at(-1)[0]
  }
  const labels = menu => menuItemsOf(menu).map(it => it.label)

  it('ticks every set, stamps the top weight and offers the finish', async () => {
    await mount([
      exercise('plain-bench', [false, true]),
      exercise('plain-row', [false], { sets: [{ w: 40, r: 8, done: false, phase: 'warmup' }, { w: 70, r: 8, done: false }] }),
    ], 0, { active: { backfill: { durationMin: 60, replaceId: null }, routineIds: [] } })
    const menu = await openMenu()
    // The one thing to do in a past workout leads the rows on show, ahead of Add exercise.
    expect(menu.sections[1].items.filter(Boolean)[0].label).toBe('Mark all sets done')
    await act(async () => { menu.sections[1].items.filter(Boolean)[0].onClick() })
    expect(mocks.S.active.entries.every(e => e.sets.every(s => s.done))).toBe(true)
    expect(mocks.S.active.entries.map(e => e.topW)).toEqual([60, 70])
    expect(mocks.workoutCompleteSheet).toHaveBeenCalledTimes(1)
  })

  it('is not offered in a live workout, where a stray tap would tick a whole session', async () => {
    await mount([exercise('plain-bench', [false, true]), exercise('plain-row', [false])], 0, { active: { routineIds: [] } })
    const menu = await openMenu()
    expect(menuItemsOf(menu).map(it => it.label)).not.toContain('Mark all sets done')
  })

  it('is not offered once every set is ticked', async () => {
    await mount([exercise('plain-bench', [true])], 0, { active: { routineIds: [] } })
    expect(labels(await openMenu())).not.toContain('Mark all sets done')
  })
})

describe('the workout screen chrome (v1.3.11)', () => {
  const lastMenu = () => mocks.menuSheet.mock.calls.at(-1)[0]
  const item = label => menuItemsOf(lastMenu()).find(it => it.label === label)
  const click = async el => { await act(async () => { el.dispatchEvent(new dom.Event('click', { bubbles: true })) }) }
  const openMore = () => click(container.querySelector('.exhd button[title="More"]'))

  it('has a labelled Finish pill and a ⌄ that leaves the screen with the session still running', async () => {
    await mount([exercise('plain-bench', [false])])
    const pill = container.querySelector('.whdr-finish')
    expect(pill.textContent).toBe('Finish')
    expect(container.querySelector('button[aria-label="Discard"]')).toBeNull()
    // the pill opens the Finish sheet, whose Discard is the screen's own (with its confirm)
    finishWorkoutSheet.mockClear()
    await click(pill)
    expect(finishWorkoutSheet).toHaveBeenCalledOnce()
    finishWorkoutSheet.mock.calls[0][0].onDiscard()
    expect(mocks.confirmSheet.mock.calls.at(-1)[0].title).toBe('Discard workout?')
    await click(container.querySelector('button[aria-label="Minimize"]'))
    expect(mocks.nav).toHaveBeenCalledWith('/training')
    expect(mocks.S.active).not.toBeNull()
  })

  it('says Save in the editor of a saved workout, and keeps its close button', async () => {
    await mount([exercise('plain-bench', [true])], 0, { active: { editingWorkoutId: 'saved' } })
    const pill = container.querySelector('.whdr-finish')
    expect(pill.textContent).toBe('Save')
    expect(pill.getAttribute('aria-label')).toBe('Save changes')
    finishWorkoutSheet.mockClear(); finishWorkout.mockClear()
    await click(pill)
    expect(finishWorkout).toHaveBeenCalledOnce()           // the editor saves at once
    expect(finishWorkoutSheet).not.toHaveBeenCalled()
    expect(container.querySelector('button[aria-label="Close editor"]')).toBeTruthy()
    expect(container.querySelector('button[aria-label="Minimize"]')).toBeNull()
  })

  it('leads the workout menu with Workout settings, which opens its sheet', async () => {
    await mount([exercise('plain-bench', [false])], 0, { restSec: 0, sound: true })
    await click(container.querySelector('button[aria-label="Workout options"]'))
    const ws = menuItemsOf(lastMenu())[0]
    expect(ws).toMatchObject({ label: 'Workout settings', sub: 'No rest timer · Sound', accent: true })
    ws.onClick()
    expect(mocks.workoutSettingsSheet).toHaveBeenCalledOnce()
  })

  it('adds an exercise from the workout menu the same way as the button under the session', async () => {
    await mount([exercise('plain-bench', [false])])
    await click(container.querySelector('button[aria-label="Workout options"]'))
    item('Add exercise').onClick()
    expect(mocks.openEasyExercisePicker).toHaveBeenCalledOnce()
  })

  // 健身时最常点的几项在明面上，其余收在一个「更多」里按组排好，移除单独放在最后。
  it('groups the exercise menu: the gym handful on show, the rest under More, and Remove on its own', async () => {
    await mount([exercise('plain-bench', [false]), exercise('plain-row', [false])])
    await openMore()
    const groupsOf = sections => sections.map(g => g.more ? ['More', groupsOf(g.more)] : [g.title, g.items.filter(Boolean).map(it => it.label)])
    expect(groupsOf(lastMenu().sections)).toEqual([
      [undefined, ['Add note', 'Swap exercise', 'Add warm-up set', 'Rest timer', 'History']],
      ['More', [
        ['Exercise', ['How to do it']],
        [undefined, ['Make superset with next']],
        ['This session', ['Don’t count for progression']],
      ]],
      [undefined, ['Remove exercise']],
    ])
  })

  it('offers each planned backup of the slot in one tap, and only the ones that exist (#649)', async () => {
    const { EXIDX } = await import('../lib/exercises.js')
    const { exerciseNameText } = await import('../lib/format.js')
    await mount([exercise('0025', [false], { target: { mode: 'reps', sets: 3, reps: 5, weight: 60, subs: ['0047', 'gone', '0025'] } })])
    await openMore()
    const today = lastMenu().sections[0].items.filter(Boolean)
    const name = exerciseNameText(EXIDX['0047'])
    expect(today.map(it => it.label)).toEqual(['Add note', 'Swap exercise', 'Swap to ' + name, 'Add warm-up set', 'Rest timer', 'History'])
    expect(item('Swap to ' + name).sub).toBe('Planned backup, same sets and reps')
    item('Swap to ' + name).onClick()
    expect(mocks.swapActiveWorkoutToBackup).toHaveBeenCalledWith(0, '0047')
  })

  it('sets an exercise’s own rest: the default, no timer, or a time on a wheel that opens on the rest that applies (#735)', async () => {
    await mount([exercise('plain-bench', [false])])
    await openMore()
    expect(item('Rest timer').sub).toBe('Default (1:30)')
    item('Rest timer').onClick()
    const restItems = () => menuItemsOf(lastMenu())
    expect(restItems().map(it => [it.label, !!it.on])).toEqual([['Default (1:30)', true], ['No timer', false], ['Pick a time', false]])
    restItems()[2].onClick()
    const opts = mocks.durationSheet.mock.calls.at(-1)[0]
    // Not 0:00: the dials sit on the 1:30 that applies, and 0:00 on them is no timer.
    expect(opts).toMatchObject({ title: 'Rest for this exercise', value: 90, max: 900, off: 'No timer' })
    await act(async () => { opts.onDone(135) })
    expect(mocks.S.active.entries[0].target.restSec).toBe(135)
    await rerender()
    await openMore()
    expect(item('Rest timer').sub).toBe('2:15')
    item('Rest timer').onClick()
    restItems()[2].onClick()
    expect(mocks.durationSheet.mock.calls.at(-1)[0].value).toBe(135)
    // 0:00 on the wheel is "No timer" now, stored as restOff, never as a 0 that reads as the default.
    await act(async () => { mocks.durationSheet.mock.calls.at(-1)[0].onDone(0) })
    expect(mocks.S.active.entries[0].target).toMatchObject({ restOff: true })
    expect('restSec' in mocks.S.active.entries[0].target).toBe(false)
    await rerender()
    await openMore()
    expect(item('Rest timer').sub).toBe('No timer')
    item('Rest timer').onClick()
    await act(async () => { restItems()[0].onClick() })
    expect('restOff' in mocks.S.active.entries[0].target || 'restSec' in mocks.S.active.entries[0].target).toBe(false)
  })

  it('has no rest item in the editor of a saved workout', async () => {
    await mount([exercise('plain-bench', [true])], 0, { active: { editingWorkoutId: 'saved' } })
    await openMore()
    expect(item('Rest timer')).toBeUndefined()
  })

  it('groups the set menu: effort and a copy first, drop, note and phase under More, Remove on its own', async () => {
    await mount([exercise('plain-bench', [false, false])])
    await click(container.querySelector('.setrow .n'))
    expect(lastMenu().sections.map(g => g.more ? ['More', menuItemsOf({ sections: g.more }).map(it => it.label)] : g.items.filter(Boolean).map(it => it.label))).toEqual([
      ['Taken to failure', 'Copy this set'],
      ['More', ['Drop set', 'Note', 'Make it a warm-up set']],
      ['Remove this set'],
    ])
  })

    it('has no thumbnail with full animations', async () => {
    await mount([exercise('plain-bench', [false])], 0, { gifSize: 'full' })
    expect(container.querySelector('.wthumb')).toBeNull()
  })

  // Discord 11-02: the compact layout showed no picture at all. Now a small still, unless off.
  })

describe('the Lock Screen\'s Done (Live Activity)', () => {
  it('ticks the set through the same toggle, with the tap\'s time, and the rest counts from the tap', async () => {
    mocks.startRest.mockImplementation(sec => { mocks.timer = { left: sec, total: sec, endsAt: Date.now() + sec * 1000 } })
    await mount([exercise('live-bench', [false, false])])
    expect(mocks.live).toBeTruthy()
    const at = Date.now() - 30000
    await act(async () => { mocks.live.setDone(0, 0, { at }) })
    const set = mocks.S.active.entries[0].sets[0]
    expect(set.done).toBe(true)
    expect(set.at).toBe(at)
    expect(mocks.startRest).toHaveBeenCalledTimes(1)
    // 30 s of it already went by on the Lock Screen
    expect(mocks.addRest).toHaveBeenCalledTimes(1)
    expect(mocks.addRest.mock.calls[0][0]).toBeLessThanOrEqual(-29)
    mocks.startRest.mockReset()
  })

  it('Log set on a per-side row ticks its open sides, so the row and the notification agree (QA66)', async () => {
    const half = l => ({ w: 20, r: 8, done: false, sides: { L: { w: 20, r: 4, done: l }, R: { w: 20, r: 4, done: false } } })
    await mount([exercise('split-squat', [false], { target: { mode: 'reps', reps: 8, weight: 20, side: true }, sets: [half(true), half(false)] })])
    await act(async () => { mocks.live.setDone(0, 0, { at: Date.now() }) })
    let sets = mocks.S.active.entries[0].sets
    expect(sets[0].sides.R.done).toBe(true)
    expect(sets[0].done).toBe(true)
    await act(async () => { mocks.live.setDone(0, 1, { at: Date.now() }) })
    sets = mocks.S.active.entries[0].sets
    expect([sets[1].sides.L.done, sets[1].sides.R.done, sets[1].done]).toEqual([true, true, true])
  })

  it('leaves a set already ticked alone, and a saved workout being edited', async () => {
    await mount([exercise('live-bench', [true, false])])
    await act(async () => { mocks.live.setDone(0, 0, { at: Date.now() }) })
    expect(mocks.S.active.entries[0].sets[0].done).toBe(true)
    expect(mocks.startRest).not.toHaveBeenCalled()
    await unmount()
    await mount([exercise('live-bench', [false])], 0, { active: { editingWorkoutId: 'w1' } })
    await act(async () => { mocks.live.setDone(0, 0, { at: Date.now() }) })
    expect(mocks.S.active.entries[0].sets[0].done).toBe(false)
  })

  it('Next exercise moves the current exercise without ticking, Skip rest stops the rest', async () => {
    await mount([exercise('live-bench', [false, false]), exercise('live-row', [false])])
    await act(async () => { mocks.live.next(1) })
    expect(mocks.S.active.cur).toBe(1)
    expect(mocks.S.active.entries.flatMap(e => e.sets).some(s => s.done)).toBe(false)
    mocks.timer = { left: 60, total: 90, endsAt: Date.now() + 60000 }
    expect(mocks.live.timer()).toBe(mocks.timer)
    const before = mocks.stopRest.mock.calls.length
    await act(async () => { mocks.live.restSkip() })
    expect(mocks.stopRest.mock.calls.length).toBe(before + 1)
    expect(mocks.timer).toBeNull()
  })
})

describe('a set\'s own form video (v1.4.4)', () => {
  const lastMenuOf = () => mocks.menuSheet.mock.calls.at(-1)[0]
  const label = (txt) => menuItemsOf(lastMenuOf()).find(it => it.label === txt)
  const HASH = 'ab'.repeat(32)
  const ref = { kind: 'video', hash: HASH, mime: 'video/mp4', size: 3000000, width: 720, height: 1280, dur: 7.2, at: 1 }
  afterEach(() => { filmMocks.filmSetSheet.mockClear() })

  it('nothing in the workout offers to film a set', async () => {
    await mount([exercise('plain-bench', [true, false])])
    await click(container.querySelectorAll('.setrow .n')[1])
    expect(label('Film this set')).toBeUndefined()
    await click(container.querySelector('.exhd button[title="More"]'))
    expect(label('Film a set')).toBeUndefined()
    expect(filmMocks.filmSetSheet).not.toHaveBeenCalled()
  })

  it('a filmed set wears a badge that opens its player right there, and its menu plays it', async () => {
    const bench = exercise('plain-bench', [true, false])
    bench.sets[0].media = [ref]
    await mount([bench])
    const badges = container.querySelectorAll('.fv-badge')
    expect(badges).toHaveLength(1)
    expect(container.querySelector('.fv-inline')).toBeNull()
    await click(badges[0])
    expect(container.querySelector('.fv-inline').getAttribute('data-at')).toBe('0:0')
    await click(container.querySelector('.fv-badge'))
    expect(container.querySelector('.fv-inline')).toBeNull()
    await click(container.querySelector('.setrow .n'))
    expect(label('Film this set')).toBeUndefined()
    const watch = label('Watch your video')
    expect(watch.sub).toBe('0:07')
    await act(async () => { watch.onClick() })
    expect(container.querySelector('.fv-inline').getAttribute('data-hash')).toBe(HASH)
  })
})


// #1347: the Start screen's other routines sit under their folders, as on Plan.
