// @vitest-environment happy-dom
import React, { act } from 'react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createRoot } from 'react-dom/client'
import { useStore } from './store/useStore.js'
import { useUI } from './store/useUI.js'
import { beginWorkout, logPastWorkoutSheet } from './sheets.jsx'
import { todayISO } from './lib/format.js'
import { pickDate } from './components/DateField.test-util.js'

// Every new session is the one layout (the whole session on one page). A session that was already
// running in another layout when this shipped keeps its own (views/Workout.jsx).

const mounted = []
function type(el, value) {
  Object.getOwnPropertyDescriptor(el.constructor.prototype, 'value').set.call(el, value)
  el.dispatchEvent(new Event('input', { bubbles: true }))
}
function mountTopSheet() {
  const sheet = useUI.getState().sheets.at(-1)
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  mounted.push(root)
  act(() => root.render(sheet.render(() => useUI.getState().closeSheet(sheet.id))))
  return host
}
const button = (host, text) => [...host.querySelectorAll('button')].find(b => b.textContent.trim() === text)

describe('every new session is the list', () => {
  beforeEach(() => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true
    useUI.setState({ sheets: [], toasts: [] })
    useStore.setState(s => ({ S: { ...s.S, active: null, routines: [], workouts: [], workoutView: 'cards' } }))
    document.body.innerHTML = ''
  })
  afterEach(() => { act(() => { mounted.splice(0).forEach(root => root.unmount()) }) })

  it('beginWorkout starts the list, whatever the profile still says', () => {
    useStore.setState(s => ({ S: { ...s.S, workoutView: 'focus' } }))
    act(() => beginWorkout(null, null))
    expect(useStore.getState().S.active.workoutView).toBe('list')
  })

  it('beginWorkout starts the list when the profile says nothing', () => {
    useStore.setState(s => { const S = { ...s.S }; delete S.workoutView; return { S } })
    act(() => beginWorkout(null, null))
    expect(useStore.getState().S.active.workoutView).toBe('list')
  })

  it('later changes to the profile leave the running session alone', () => {
    act(() => beginWorkout(null, null))
    expect(useStore.getState().S.active.workoutView).toBe('list')
    useStore.setState(s => ({ S: { ...s.S, workoutView: 'focus' } }))
    expect(useStore.getState().S.active.workoutView).toBe('list')
  })

  it('a backfilled session is the list too', () => {
    useStore.setState(s => ({ S: { ...s.S, workoutView: 'focus' } }))
    logPastWorkoutSheet()
    const host = mountTopSheet()
    pickDate(host.querySelector('[data-datefield]'), '2020-01-02')
    act(() => { button(host, 'Continue').click() })
    expect(useStore.getState().S.active.workoutView).toBe('list')
  })
})
