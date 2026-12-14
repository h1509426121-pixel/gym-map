// @vitest-environment happy-dom
// The routine's automatic progression is a low-frequency professional setting: it sits behind
// 「高级配置」, out of the way until asked for. Marking a routine as a deload routine is no longer
// offered; one that already is keeps saying what that means for its progression.
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import RoutineEdit from './RoutineEdit.jsx'
import { DEF, useStore } from '../store/useStore.js'
import { POLICY_DESC } from '../lib/progression.js'

vi.mock('../lib/api.js', () => ({ api: vi.fn(() => Promise.resolve({})) }))
vi.mock('../sheets.jsx', () => ({ glyphPicker: vi.fn(), exConfigSheet: vi.fn(), confirmSheet: vi.fn() }))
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
const note = () => container.querySelector('.sect + .small.dim')?.textContent ?? null
const openAdvanced = () => act(() => rowTitled('高级配置').click())

beforeEach(() => { localStorage.clear() })
afterEach(() => {
  if (root) act(() => root.unmount())
  if (container) container.remove()
  root = null
  container = null
})

describe('routine progression behind 高级配置', () => {
  it('is out of the way until asked for', () => {
    renderRoutine({})
    expect(rowTitled('Progression')).toBeUndefined()
    // 文件夹与计划类型（AMRAP / EMOM 等）也不再有入口：已有的照旧运行，只是不能新建。
    expect(rowTitled('Folder')).toBeUndefined()
    expect(rowTitled('Routine type')).toBeUndefined()
    expect(note()).toBeNull()
    const row = rowTitled('高级配置')
    expect(row).toBeTruthy()
    expect(row.getAttribute('aria-expanded')).toBe('false')
    openAdvanced()
    expect(rowTitled('高级配置').getAttribute('aria-expanded')).toBe('true')
    expect(rowTitled('Progression')).toBeTruthy()
  })

  it('says under it what the chosen progression does, "no automatic progression" included', () => {
    renderRoutine({ prog: 'off' })
    openAdvanced()
    expect(note()).toBe(POLICY_DESC.off + ' Applies to every exercise in this routine that does not set its own rule.')
    act(() => root.unmount())
    container.remove()
    renderRoutine({})
    openAdvanced()
    expect(note().startsWith(POLICY_DESC.linear)).toBe(true)
  })

  it('a routine that already is a deload says so, and keeps its flag', () => {
    renderRoutine({ excludeFromProgression: true })
    openAdvanced()
    expect(note()).toBe('A deload routine opens at the numbers set here, so the progression above does not apply to it. The next regular target continues from the last included workout.')
  })

  it('has no switch that marks a routine as a deload routine', () => {
    renderRoutine({})
    openAdvanced()
    expect(rowTitled('Deload routine')).toBeUndefined()
    expect(rowTitled('Exclude from automatic progression')).toBeUndefined()
    expect(container.querySelector('[role="switch"]')).toBeNull()
    expect(useStore.getState().S.routines[0].excludeFromProgression).toBeUndefined()
  })
})
