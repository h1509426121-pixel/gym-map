// @vitest-environment happy-dom
// The plan editor's main surface is the name and the exercises. The progression rule sits behind
// one collapsed "Advanced" row, and the folder, the routine type (AMRAP / EMOM / …) and the
// deload switch have no entry at all — a routine that already carries any of them still says so.
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import RoutineEdit from './RoutineEdit.jsx'
import { DEF, useStore } from '../store/useStore.js'
import { POLICY_DESC } from '../lib/progression.js'

vi.mock('../lib/api.js', () => ({ api: vi.fn(() => Promise.resolve({})) }))
vi.mock('../sheets.jsx', () => ({ glyphPicker: vi.fn(), exercisePicker: vi.fn(), exConfigSheet: vi.fn(), confirmSheet: vi.fn() }))
vi.mock('../components/Media.jsx', () => ({ Thumb: () => null }))

globalThis.IS_REACT_ACT_ENVIRONMENT = true
const clone = value => JSON.parse(JSON.stringify(value))

let root
let container

function renderRoutine(routine) {
  const S = clone(DEF)
  S.routines = [{ id: 'r1', name: 'Push', emoji: 'dumbbell', ex: [], ...routine }]
  useStore.setState({ S, user: null })
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  act(() => root.render(
    <MemoryRouter initialEntries={['/routine/r1']}>
      <Routes><Route path="/routine/:id" element={<RoutineEdit />} /></Routes>
    </MemoryRouter>
  ))
}

const rowTitled = title => [...container.querySelectorAll('.lrow')].find(r => r.querySelector('.lrow-t')?.textContent === title)
const note = () => container.querySelector('.sect-b + .small.dim')?.textContent
const openAdvanced = () => act(() => rowTitled('Advanced').click())

beforeEach(() => { localStorage.clear() })
afterEach(() => {
  if (root) act(() => root.unmount())
  if (container) container.remove()
  root = null
  container = null
})

describe('the plan editor keeps the advanced progression out of the way', () => {
  it('shows one collapsed Advanced row, and no progression, folder, routine type or deload row', () => {
    renderRoutine({})
    expect(rowTitled('Advanced')).toBeTruthy()
    expect(rowTitled('Advanced').getAttribute('aria-expanded')).toBe('false')
    expect(rowTitled('Progression')).toBeUndefined()
    expect(rowTitled('Folder')).toBeUndefined()
    expect(rowTitled('Routine type')).toBeUndefined()
    expect(rowTitled('Deload routine')).toBeUndefined()
    expect(note()).toBeUndefined()
  })

  it('opens the progression choice from Advanced, and says what the chosen progression does', () => {
    renderRoutine({ prog: 'off' })
    openAdvanced()
    expect(rowTitled('Advanced').getAttribute('aria-expanded')).toBe('true')
    expect(rowTitled('Progression')).toBeTruthy()
    expect(note()).toBe(POLICY_DESC.off + ' Applies to every exercise in this routine that does not set its own rule.')
  })

  it('a routine that already is a deload says so, and keeps its flag', () => {
    renderRoutine({ excludeFromProgression: true })
    expect(rowTitled('Deload routine')).toBeUndefined()
    expect(note()).toBe('A deload routine opens at the numbers set here, so the progression above does not apply to it. The next regular target continues from the last included workout.')
    expect(useStore.getState().S.routines[0].excludeFromProgression).toBe(true)
  })
})
