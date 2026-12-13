// @vitest-environment happy-dom
// Replace exercise in the routine editor (#110): the exercise's settings sheet offers Replace,
// the shared picker (components/EasyExercisePicker.jsx) chooses the new exercise, and the slot
// keeps its place and its numbers. One pick replaces at once — no settings sheet for the new
// exercise first.
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const sheets = vi.hoisted(() => ({
  exConfigSheet: vi.fn(), glyphPicker: vi.fn(), confirmSheet: vi.fn(),
}))
vi.mock('../lib/api.js', () => ({ api: vi.fn(() => Promise.resolve({})) }))
vi.mock('../sheets.jsx', () => sheets)
vi.mock('../components/Media.jsx', () => ({ Thumb: () => null }))
vi.mock('../components/BodyMap.jsx', () => ({ default: () => null }))
vi.mock('../components/EasyExercisePicker.jsx', () => ({ openEasyExercisePicker: vi.fn() }))

import RoutineEdit from './RoutineEdit.jsx'
import { DEF, useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { openEasyExercisePicker } from '../components/EasyExercisePicker.jsx'
import { EXIDX } from '../lib/exercises.js'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
const clone = value => JSON.parse(JSON.stringify(value))
const BENCH = '0025', DB_BENCH = '0289', ROW = '0027'
const benchSlot = { id: BENCH, sg: 'g1', sets: 4, mode: 'reps', reps: 6, weight: 80, prog: 'double', repsMin: 4, note: 'touch and go', restSec: 180 }
const rowSlot = { id: ROW, sg: 'g1', sets: 3, mode: 'reps', reps: 10, weight: 50 }
let root, host, picker

function mount(workouts = [], routines = []) {
  const S = clone(DEF)
  S.routines = [{ id: 'r1', name: 'Push', emoji: 'dumbbell', ex: [clone(benchSlot), clone(rowSlot)] }, ...routines]
  S.workouts = workouts
  useStore.setState({ S, user: null })
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  act(() => root.render(<MemoryRouter initialEntries={['/plan/r/r1']}><Routes><Route path="/plan/r/:id" element={<RoutineEdit />} /></Routes></MemoryRouter>))
}
const slots = () => useStore.getState().S.routines[0].ex
// Tap the first row, then Replace on its settings sheet: the picker it opens is returned.
function openReplace() {
  act(() => host.querySelector('[data-routine-row] .item .tap-main').click())
  const onReplace = sheets.exConfigSheet.mock.calls[0][6]
  expect(onReplace).toBeTypeOf('function')
  act(() => onReplace())
  expect(openEasyExercisePicker).toHaveBeenCalledOnce()
  const opts = openEasyExercisePicker.mock.calls[0][0]
  // The picker is told what it replaces, so it opens on the same muscle.
  expect(opts.title).toBe('Replace exercise')
  expect(opts.like).toBe(BENCH)
  return opts
}

beforeEach(() => {
  localStorage.clear()
  Object.values(sheets).forEach(mock => mock.mockReset())
  openEasyExercisePicker.mockReset()
  picker = { close: vi.fn() }
  openEasyExercisePicker.mockImplementation(() => picker)
  useUI.setState({ toastMsg: '' })
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

describe('RoutineEdit — Replace exercise', () => {
  it('a pick swaps the exercise in place and keeps the slot\'s numbers', () => {
    mount()
    const opts = openReplace()
    act(() => opts.onPick(EXIDX[DB_BENCH], true))
    expect(slots()).toEqual([{ ...benchSlot, id: DB_BENCH }, rowSlot])
    expect(picker.close).toHaveBeenCalledOnce()
    expect(useUI.getState().toastMsg).toBe('Replaced with “Dumbbell Bench Press”')
    // No settings sheet for the new exercise: the only one opened was the slot's own.
    expect(sheets.exConfigSheet).toHaveBeenCalledOnce()
  })

  it('tapping the row picks it too, with no settings sheet in between', () => {
    mount()
    const opts = openReplace()
    act(() => opts.onOpen(EXIDX[DB_BENCH]))
    expect(slots()).toEqual([{ ...benchSlot, id: DB_BENCH }, rowSlot])
    expect(picker.close).toHaveBeenCalledOnce()
    expect(sheets.exConfigSheet).toHaveBeenCalledOnce()
  })

  it('the exercise already in the slot changes nothing and says nothing', () => {
    mount()
    const opts = openReplace()
    act(() => opts.onPick(EXIDX[BENCH], true))
    expect(slots()).toEqual([benchSlot, rowSlot])
    expect(picker.close).toHaveBeenCalledOnce()
    expect(useUI.getState().toastMsg).toBe('')
  })

  it('gives a replacement trained in another routine its own weight, not the old exercise\'s', () => {
    // The dumbbells were planned at 30 in the upper-body routine: the bench's 80 is not theirs.
    const upper = { id: 'r2', name: 'Upper', emoji: 'dumbbell', ex: [{ id: DB_BENCH, sets: 3, mode: 'reps', reps: 10, weight: 30 }] }
    const planned = { sets: 3, reps: 10, weight: 30 }
    const workout = {
      id: 'w1', d: '2026-09-01', start: 1, end: 2, name: 'Upper', routineIds: ['r2'],
      entries: [{ id: DB_BENCH, rid: 'r2', target: { sets: 3, mode: 'reps', reps: 10 }, planned, sets: [1, 2, 3].map(() => ({ w: 30, r: 10, done: true })) }],
    }
    mount([workout], [upper])
    const opts = openReplace()
    act(() => opts.onPick(EXIDX[DB_BENCH], true))
    expect(slots()[0]).toEqual({ ...benchSlot, id: DB_BENCH, weight: 30 })
  })

  it('leaves a slot alone that changed under the picker', () => {
    mount()
    const opts = openReplace()
    // Another device's routine arrives while the picker is open: the rows moved.
    act(() => useStore.getState().update(s => { s.routines[0].ex.reverse() }))
    act(() => opts.onPick(EXIDX[DB_BENCH], true))
    expect(slots().map(e => e.id)).toEqual([ROW, BENCH])
    expect(useUI.getState().toastMsg).toBe('')
  })
})
