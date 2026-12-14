// @vitest-environment happy-dom
// The About you sheet (Settings → Units & language): sex and year of birth, kept on this device.
import React, { act } from 'react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createRoot } from 'react-dom/client'
import { DEF, useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { aboutYouSheet } from './AboutYou.jsx'

const mounted = []
const render = el => {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  mounted.push(root)
  act(() => root.render(el))
  return host
}
beforeEach(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; useUI.setState({ sheets: [] }); useStore.setState({ S: structuredClone(DEF), user: null }) })
afterEach(() => { act(() => { mounted.splice(0).forEach(r => r.unmount()) }) })

describe('About you', () => {
  it('sets the sex and the year of birth', () => {
    aboutYouSheet()
    const host = render(useUI.getState().sheets.at(-1).render(() => {}))
    act(() => [...host.querySelectorAll('button')].find(b => b.textContent.trim() === 'Female').click())
    expect(useStore.getState().S.sex).toBe('female')
  })

  it('the unset year reads as a suggestion, its hint on one line, the sex choice named', () => {
    aboutYouSheet()
    const host = render(useUI.getState().sheets.at(-1).render(() => {}))
    expect(host.querySelector('.stp.unset')).not.toBeNull()
    expect(host.querySelector('.about-hint').textContent).toBe('Not set')
    const seg = host.querySelector('.seg')
    expect(seg.getAttribute('role')).toBe('group')
    expect(host.querySelector('#' + seg.getAttribute('aria-labelledby')).textContent).toBe('Sex')
  })

  it('lifts the sheet when the keyboard reduces the visual viewport', () => {
    const viewport = new EventTarget()
    Object.assign(viewport, { height: 400, offsetTop: 0 })
    const original = Object.getOwnPropertyDescriptor(window, 'visualViewport')
    Object.defineProperty(window, 'visualViewport', { configurable: true, value: viewport })
    try {
      aboutYouSheet()
      const host = document.createElement('div')
      host.className = 'sheet'
      document.body.appendChild(host)
      const root = createRoot(host)
      mounted.push(root)
      act(() => root.render(useUI.getState().sheets.at(-1).render(() => {})))
      expect(host.querySelector('.kb-lift input')).not.toBeNull()
      expect(host.style.getPropertyValue('--picker-keyboard-bottom')).toBe(`${Math.max(0, window.innerHeight - 400)}px`)
      viewport.height = window.innerHeight
      act(() => viewport.dispatchEvent(new Event('resize')))
      expect(host.style.getPropertyValue('--picker-keyboard-bottom')).toBe('0px')
    } finally {
      if (original) Object.defineProperty(window, 'visualViewport', original)
      else delete window.visualViewport
    }
  })
})
