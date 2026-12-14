// @vitest-environment happy-dom
// Favourites (issue #6): the detail sheet's star writes S.favEx.
import React, { act } from 'react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createRoot } from 'react-dom/client'
import { EXDB } from './lib/exercises.js'
import { DEF, useStore } from './store/useStore.js'
import { useUI } from './store/useUI.js'
import { exerciseDetailSheet } from './sheets.jsx'

const mounted = []
const S = () => useStore.getState().S

// Renders whatever sheet is on top and returns its host element.
function renderTop() {
  const sheet = useUI.getState().sheets.at(-1)
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  mounted.push(root)
  act(() => root.render(sheet.render(() => useUI.getState().closeSheet(sheet.id))))
  return host
}

const starOf = host => host.querySelector('.fav-btn')

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  useUI.setState({ sheets: [], toastMsg: '' })
  useStore.setState({ S: structuredClone(DEF), user: null })
  document.body.innerHTML = ''
})

afterEach(() => {
  act(() => { mounted.splice(0).forEach(root => root.unmount()) })
})

describe('exercise detail star', () => {
  it('adds and removes the exercise from favourites with a toast', () => {
    const ex = EXDB[0]
    exerciseDetailSheet(ex)
    const host = renderTop()
    expect(starOf(host).getAttribute('aria-label')).toBe('Add to favourites')
    act(() => starOf(host).click())
    expect(S().favEx).toEqual([ex.id])
    expect(useUI.getState().toastMsg).toBe('Added to favourites')
    expect(starOf(host).getAttribute('aria-label')).toBe('Remove from favourites')
    expect(starOf(host).getAttribute('aria-pressed')).toBe('true')
    act(() => starOf(host).click())
    expect(S().favEx).toEqual([])
    expect(useUI.getState().toastMsg).toBe('Removed from favourites')
  })

  it('tolerates a profile written before the field existed', () => {
    useStore.setState(s => { const next = { ...s.S }; delete next.favEx; return { S: next } })
    exerciseDetailSheet(EXDB[0])
    const host = renderTop()
    act(() => starOf(host).click())
    expect(S().favEx).toEqual([EXDB[0].id])
  })
})
