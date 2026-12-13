// Android back after a sheet that closes and moves on (#/workout ⋯ > Workout settings > All
// settings, Finish > Nice!, Start > a routine): the sheet's history entry, or the chooser's
// #/workout, stayed under the new page, so one back press landed on the same screen and seemed
// to do nothing.
// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { closeThenNav, nav, navToWorkout, sessionPath, setNav } from './nav.js'
import { useStore } from '../store/useStore.js'

let calls
beforeEach(() => {
  calls = []
  setNav((...args) => { calls.push(args) })
  history.replaceState(null, '', '#/home')
  useStore.setState({ S: { active: null } })
})

describe('nav', () => {
  it('passes the router its options', () => {
    nav('/plan', { replace: true })
    nav('/stats')
    expect(calls).toEqual([['/plan', { replace: true }], ['/stats']])
  })

  it('a closing sheet hands its history entry to the next page', () => {
    history.pushState({ openGymSheet: true }, '')
    const close = vi.fn()
    closeThenNav(close, '/settings/workout')
    expect(close).toHaveBeenCalledOnce()
    expect(calls).toEqual([['/settings/workout', { replace: true }]])
  })

  it('pushes when the entry is not a sheet\'s (it was spent already)', () => {
    closeThenNav(() => {}, '/home')
    expect(calls).toEqual([['/home']])
  })
})

describe('navToWorkout', () => {
  it('a running session is recorded on the training home; nothing to edit goes there too', () => {
    expect(sessionPath()).toBe('/training')
    useStore.setState({ S: { active: { id: 'a', start: 1, entries: [] } } })
    expect(sessionPath()).toBe('/training')
    navToWorkout()
    expect(calls).toEqual([['/training']])
  })

  it('editing a saved workout or logging a past one opens the full editor', () => {
    useStore.setState({ S: { active: { id: 'a', start: 1, entries: [], editingWorkoutId: 'w1' } } })
    expect(sessionPath()).toBe('/workout')
    useStore.setState({ S: { active: { id: 'a', start: 1, entries: [], backfill: { durationMin: 30 } } } })
    navToWorkout()
    expect(calls).toEqual([['/workout']])
  })

  it('starting through a sheet replaces the sheet\'s entry', () => {
    history.pushState({ openGymSheet: true }, '')
    navToWorkout()
    expect(calls).toEqual([['/training', { replace: true }]])
  })

  it('already on the session\'s screen replaces that entry', () => {
    history.replaceState(null, '', '#/training')
    navToWorkout()
    expect(calls).toEqual([['/training', { replace: true }]])
  })
})
