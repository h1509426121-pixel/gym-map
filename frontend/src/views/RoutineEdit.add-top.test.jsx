// @vitest-environment happy-dom
// v1.3.11: "Add exercise" heads the routine's exercise list. Under the last exercise it had to be
// scrolled to on every long routine before anything could be added. Adding now goes through the
// same picker as today's training and the weekly plan (components/EasyExercisePicker.jsx):
// picking an exercise adds it at the routine's defaults, and the map entry is the same one.
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../lib/api.js', () => ({ api: vi.fn(() => Promise.resolve({})) }))
vi.mock('../sheets.jsx', () => ({ exConfigSheet: vi.fn(), exercisePicker: vi.fn(), glyphPicker: vi.fn(), confirmSheet: vi.fn() }))
vi.mock('../components/Media.jsx', () => ({ Thumb: () => null }))
vi.mock('../components/BodyMap.jsx', () => ({ default: () => null }))
vi.mock('../components/EasyExercisePicker.jsx', () => ({ openEasyExercisePicker: vi.fn() }))

import RoutineEdit from './RoutineEdit.jsx'
import { DEF, useStore } from '../store/useStore.js'
import { openEasyExercisePicker } from '../components/EasyExercisePicker.jsx'
import { peekMapPick, takeMapPick } from '../lib/easy-map-pick.js'
import { EXIDX } from '../lib/exercises.js'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
let root, host

function mount(ex) {
  const S = JSON.parse(JSON.stringify(DEF))
  S.routines = [{ id: 'r1', name: 'Push day', emoji: 'dumbbell', ex }]
  useStore.setState({ S, user: null })
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  act(() => root.render(<MemoryRouter initialEntries={['/plan/r/r1']}><Routes><Route path="/plan/r/:id" element={<RoutineEdit />} /></Routes></MemoryRouter>))
}
const addButton = () => [...host.querySelectorAll('button')].find(b => b.textContent.trim() === 'Add exercise')
const stored = () => useStore.getState().S.routines[0].ex

beforeEach(() => { vi.clearAllMocks() })
afterEach(() => { act(() => root.unmount()); host.remove() })

describe('RoutineEdit — Add exercise at the top', () => {
  it('sits above the first exercise, with the list heading', () => {
    mount([{ id: '0025', sets: 3, mode: 'reps', reps: 5, weight: 80 }, { id: '0025', sets: 3, mode: 'reps', reps: 8, weight: 60 }])
    const add = addButton()
    const firstRow = host.querySelector('[data-routine-row]')
    expect(add.compareDocumentPosition(firstRow) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(add.closest('.routine-ex-h').querySelector('h4').textContent).toBe('Exercises')
    // and there is only the one
    expect([...host.querySelectorAll('button')].filter(b => b.textContent.trim() === 'Add exercise').length).toBe(1)
  })

  it('is there on an empty routine too', () => {
    mount([])
    expect(addButton()).toBeTruthy()
    expect(host.textContent).toContain('No exercises yet.')
  })

  it('adds at the defaults through the shared picker, and offers the map entry', () => {
    mount([])
    act(() => addButton().click())
    const opts = openEasyExercisePicker.mock.calls[0][0]
    const ex = EXIDX['0025']
    act(() => opts.onPick(ex))
    expect(stored().map(e => e.id)).toEqual(['0025'])
    // 器械地图是同一个入口：记下请求后去地图页，选完回到这个模板。
    act(() => opts.onMap())
    const req = peekMapPick()
    expect(req.backTo).toBe('/plan/r/r1')
    act(() => req.onPick('0025'))
    expect(stored()).toHaveLength(2)
    takeMapPick()
  })
})
