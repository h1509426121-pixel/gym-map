// @vitest-environment happy-dom
// #473: a swap opens on what trains the same muscle. The one shared picker
// (components/EasyExercisePicker.jsx), told what it replaces, starts on the 同肌群 tab: the
// available exercises sharing the swapped one's target muscle, same equipment first, and 「可用动作」
// is one tap back to the whole available list. An add opens on 「可用动作」 with no 同肌群 tab; a swap
// with nothing else in the available list training that muscle opens on 「可用动作」, so it never
// starts on an empty list.
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEF, useStore } from './store/useStore.js'
import { useUI } from './store/useUI.js'
import { EXDB, allExercises } from './lib/exercises.js'
import { swapActiveWorkoutExercise } from './sheets.jsx'
import { openEasyExercisePicker } from './components/EasyExercisePicker.jsx'
import { bindUI } from './components/ui.jsx'
import { sameMuscleFirst } from './lib/similar-exercises.js'
import { rowSub } from './lib/easy-exercise-list.js'
import { availableExercises } from './lib/easy-available-exercises.js'

const mounted = []
function renderTop() {
  const sheet = useUI.getState().sheets.at(-1)
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  mounted.push(root)
  act(() => root.render(sheet.render(() => useUI.getState().closeSheet(sheet.id))))
  return host
}
const tabs = host => [...host.querySelectorAll('.chips[aria-label="查找动作的方式"] .chip')]
const tabByText = (host, text) => tabs(host).find(b => b.textContent.trim() === text)
const isOn = el => el.className.split(/\s+/).includes('on')
const rowEls = host => [...host.querySelectorAll('.ep-ex-row')]
const rowIds = host => rowEls(host).map(r => r.dataset.id)

// A cable triceps exercise: the catalogue has plenty of other triceps work, on cables and off.
const CABLE_TRI = EXDB.find(e => e.tg === 'triceps' && e.eq === 'cable')
const TRIS = EXDB.filter(e => e.tg === 'triceps')
const OTHER = EXDB.find(e => e.tg !== 'triceps')
// The current venue's enabled equipment links a handful of triceps exercises (cable and not) and
// one that trains something else: that is the available list the picker works from.
const LINKED = [...new Set([
  CABLE_TRI.id,
  ...TRIS.filter(e => e.eq === 'cable' && e.id !== CABLE_TRI.id).slice(0, 2).map(e => e.id),
  ...TRIS.filter(e => e.eq !== 'cable').slice(0, 3).map(e => e.id),
  OTHER.id,
])]
const withVenue = S => {
  S.gymMaps = { v1: { v: 1, name: '二楼', basemap: { kind: 'none', w: 1000, h: 1400 }, items: [{ id: 'eq-1', label: '绳索架', exIds: LINKED }] } }
  return S
}

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  bindUI(useUI)
  useUI.setState({ sheets: [], toastMsg: '' })
  useStore.setState({ S: withVenue(structuredClone(DEF)), user: null })
  document.body.innerHTML = ''
})
afterEach(() => {
  act(() => { mounted.splice(0).forEach(root => root.unmount()) })
})

describe('sameMuscleFirst', () => {
  it('keeps the same target muscle, drops the exercise itself, same equipment first, order kept otherwise', () => {
    const ex = { id: 'x', tg: 'triceps', eq: 'cable' }
    const list = [
      { id: 'a', tg: 'triceps', eq: 'dumbbell' },
      { id: 'x', tg: 'triceps', eq: 'cable' },
      { id: 'b', tg: 'biceps', eq: 'cable' },
      { id: 'c', tg: 'triceps', eq: 'cable' },
      { id: 'd', tg: 'triceps', eq: 'barbell' },
      { id: 'e', tg: 'triceps', eq: 'cable' }
    ]
    expect(sameMuscleFirst(list, ex).map(e => e.id)).toEqual(['c', 'e', 'a', 'd'])
    expect(sameMuscleFirst(list, { id: 'y' })).toEqual([])
  })
})

describe('swap picker opens on the same muscle', () => {
  it('mid-workout: Swap exercise starts on the target muscle, same equipment first, 可用动作 goes back', () => {
    expect(CABLE_TRI).toBeTruthy()
    const S = withVenue(structuredClone(DEF))
    S.active = {
      id: 'w', d: '2026-10-08', start: Date.now(), routineId: null, name: 'Push', bw: null, cur: 0,
      entries: [{ id: CABLE_TRI.id, target: { mode: 'reps', sets: 3, reps: 10, weight: 20 }, sets: [{ w: 20, r: 10, done: false }] }]
    }
    useStore.setState({ S, user: null })
    swapActiveWorkoutExercise(0)
    const host = renderTop()

    expect(isOn(tabByText(host, '同肌群'))).toBe(true)
    expect(isOn(tabByText(host, '可用动作'))).toBe(false)

    const expected = sameMuscleFirst(availableExercises(S), CABLE_TRI)
    expect(expected.length).toBeGreaterThan(1)
    const listed = rowIds(host)
    // All of them, in that order: cable work first, then the rest.
    expect(listed).toEqual(expected.map(e => e.id))
    for (const row of rowEls(host)) {
      const ex = EXDB.find(e => e.id === row.dataset.id)
      expect(row.querySelector('.ep-ex-sub').textContent).toBe(rowSub(ex))
      expect(ex.tg).toBe('triceps')
    }
    // The exercise being swapped away is not offered as its own replacement.
    expect(listed).not.toContain(CABLE_TRI.id)

    act(() => tabByText(host, '可用动作').click())
    expect(isOn(tabByText(host, '可用动作'))).toBe(true)
    expect(rowIds(host).some(id => !expected.some(e => e.id === id))).toBe(true)
    // …and back again.
    act(() => tabByText(host, '同肌群').click())
    expect(rowIds(host).every(id => expected.some(e => e.id === id))).toBe(true)
  })

  // The routine editor hands its slot's exercise in (views/RoutineEdit.replace.test.jsx).
  it('a picker told what it replaces opens on that muscle', () => {
    openEasyExercisePicker({ title: 'Replace exercise', like: CABLE_TRI.id, onPick: vi.fn() })
    const host = renderTop()
    expect(isOn(tabByText(host, '同肌群'))).toBe(true)
    const expected = sameMuscleFirst(availableExercises(useStore.getState().S), CABLE_TRI)
    expect(rowIds(host).length).toBeGreaterThan(0)
    expect(rowIds(host).every(id => expected.some(e => e.id === id))).toBe(true)
  })

  it('an add opens on 可用动作, with no same-muscle tab', () => {
    openEasyExercisePicker({ onPick: vi.fn() })
    const host = renderTop()
    expect(tabByText(host, '同肌群')).toBeUndefined()
    expect(isOn(tabByText(host, '可用动作'))).toBe(true)
    expect(tabs(host).map(b => b.textContent.trim())).not.toContain('常用')
  })

  it('opens on 可用动作 when nothing else in the available list trains that muscle, so a swap never starts on an empty list', () => {
    const S = withVenue(structuredClone(DEF))
    // The replaced exercise trains a muscle nothing in the available list names.
    S.customEx = [{ id: 'cOnly', n: 'My odd lift', bp: 'neck', tg: 'nothing-else', eq: 'body weight', custom: true }]
    useStore.setState({ S, user: null })
    openEasyExercisePicker({ like: 'cOnly', onPick: vi.fn() })
    const host = renderTop()
    expect(isOn(tabByText(host, '可用动作'))).toBe(true)
    expect(tabByText(host, '同肌群')).toBeUndefined()
    expect(rowIds(host).length).toBeGreaterThan(0)
  })

  it('leaves out what the venue does not link, even when it trains the same muscle', () => {
    const S = withVenue(structuredClone(DEF))
    useStore.setState({ S, user: null })
    openEasyExercisePicker({ like: CABLE_TRI.id, onPick: vi.fn() })
    const host = renderTop()
    const unlinked = TRIS.find(e => !LINKED.includes(e.id))
    expect(rowIds(host)).not.toContain(unlinked.id)
  })
})
