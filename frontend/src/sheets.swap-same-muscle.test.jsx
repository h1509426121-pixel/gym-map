// @vitest-environment happy-dom
// #473: a swap opens on what trains the same muscle. The one shared picker
// (components/EasyExercisePicker.jsx), told what it replaces, starts on the 同肌群 tab: the
// exercises sharing the swapped one's target muscle, same equipment first, and 「全部」 is one tap
// back to the whole list. An add opens on 常用 with no 同肌群 tab; a swap with nothing else
// training that muscle opens on 「全部」, so it never starts on an empty list.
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

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  bindUI(useUI)
  useUI.setState({ sheets: [], toastMsg: '' })
  useStore.setState({ S: structuredClone(DEF), user: null })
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
  it('mid-workout: Swap exercise starts on the target muscle, same equipment first, 全部 goes back', () => {
    expect(CABLE_TRI).toBeTruthy()
    const S = structuredClone(DEF)
    S.active = {
      id: 'w', d: '2026-10-08', start: Date.now(), routineId: null, name: 'Push', bw: null, cur: 0,
      entries: [{ id: CABLE_TRI.id, target: { mode: 'reps', sets: 3, reps: 10, weight: 20 }, sets: [{ w: 20, r: 10, done: false }] }]
    }
    useStore.setState({ S, user: null })
    swapActiveWorkoutExercise(0)
    const host = renderTop()

    expect(isOn(tabByText(host, '同肌群'))).toBe(true)
    expect(isOn(tabByText(host, '全部'))).toBe(false)

    const expected = sameMuscleFirst(allExercises(S), CABLE_TRI)
    expect(expected.length).toBeGreaterThan(1)
    const listed = rowIds(host)
    expect(listed.length).toBeGreaterThan(1)
    // The first page, in that order: cable work first, then the rest.
    expect(listed).toEqual(expected.slice(0, listed.length).map(e => e.id))
    for (const row of rowEls(host)) {
      const ex = EXDB.find(e => e.id === row.dataset.id)
      expect(row.querySelector('.ep-ex-sub').textContent).toBe(rowSub(ex))
      expect(ex.tg).toBe('triceps')
    }
    // The exercise being swapped away is not offered as its own replacement.
    expect(listed).not.toContain(CABLE_TRI.id)

    act(() => tabByText(host, '全部').click())
    expect(isOn(tabByText(host, '全部'))).toBe(true)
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
    const expected = sameMuscleFirst(allExercises(useStore.getState().S), CABLE_TRI)
    expect(rowIds(host).length).toBeGreaterThan(0)
    expect(rowIds(host).every(id => expected.some(e => e.id === id))).toBe(true)
  })

  it('an add opens on 常用, with no same-muscle tab', () => {
    openEasyExercisePicker({ onPick: vi.fn() })
    const host = renderTop()
    expect(tabByText(host, '同肌群')).toBeUndefined()
    expect(isOn(tabByText(host, '常用'))).toBe(true)
  })

  it('opens on 全部 when nothing else trains that muscle, so a swap never starts on an empty list', () => {
    const S = structuredClone(DEF)
    // Every catalogue muscle has body-weight work, which no equipment profile hides, so the empty
    // case is one of your own exercises on a muscle nothing else names.
    S.customEx = [{ id: 'cOnly', n: 'My odd lift', bp: 'neck', tg: 'nothing-else', eq: 'body weight', custom: true }]
    useStore.setState({ S, user: null })
    openEasyExercisePicker({ like: 'cOnly', onPick: vi.fn() })
    const host = renderTop()
    expect(isOn(tabByText(host, '全部'))).toBe(true)
    expect(tabByText(host, '同肌群')).toBeUndefined()
    expect(rowIds(host).length).toBeGreaterThan(0)
  })
})
