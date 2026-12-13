// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import EasyHealth from './EasyHealth.jsx'
import { todayISO } from '../lib/format.js'
import { useStore } from '../store/useStore.js'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
let root
const container = document.createElement('div')
afterEach(() => { act(() => root.unmount()) })

it('keeps newer numbers during a nutrition edit and surfaces concurrent edits to the same field', () => {
  const today = todayISO()
  const renderDay = day => act(() => useStore.setState({ S: { healthDays: { [today]: day } } }))
  renderDay({ sleep: 7, protein: 40 })
  const save = vi.fn(fn => fn(useStore.getState().S))
  useStore.setState({ update: save })
  root = createRoot(container)
  act(() => root.render(<MemoryRouter><EasyHealth /></MemoryRouter>))
  const protein = container.querySelectorAll('input')[2]
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(protein, '50')
    protein.dispatchEvent(new Event('input', { bubbles: true }))
  })
  renderDay({ sleep: 8, protein: 60 })
  expect(container.querySelector('input').value).toBe('8')
  expect(protein.value).toBe('50')
  expect(container.querySelector('[type=submit]').disabled).toBe(true)
  act(() => Array.from(container.querySelectorAll('button')).find(el => el.textContent === '保留我的输入').click())
  act(() => { container.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true })) })
  expect(save).toHaveBeenCalledOnce()
  expect(useStore.getState().S.healthDays[today]).toMatchObject({ sleep: 8, protein: 50 })
})
