// @vitest-environment happy-dom
// The shared second-level nav: back returns to the page this one was opened from, and says so.
import React, { act, useLayoutEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter, useLocation, useNavigate } from 'react-router-dom'
import { afterEach, beforeEach, expect, it } from 'vitest'
import SpNav from './SpNav.jsx'
import { notePath } from '../lib/nav.js'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

// What App.jsx does for every page it draws.
function Noter() {
  const loc = useLocation()
  useLayoutEffect(() => { notePath(loc.pathname, loc.key, loc.search) }, [loc])
  return null
}
function Nav() { nav = useNavigate(); return null }

let host, root, nav
const render = (props = {}) => act(() => root.render(<HashRouter><Noter /><Nav /><SpNav title="页面" {...props} /></HashRouter>))
const frame = () => act(async () => { await new Promise(r => requestAnimationFrame(() => r())) })
const open = async to => { await act(async () => { nav(to) }); await frame() }
const back = () => host.querySelector('.sp-back')
const tap = async () => { await act(async () => { back().click() }); await frame() }

beforeEach(() => {
  history.replaceState(null, '', '#/data')
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})
afterEach(() => { act(() => root.unmount()); host.remove() })

it('opened straight onto, back goes up in the navigation model and takes this entry', async () => {
  history.replaceState(null, '', '#/sync')
  render()
  expect(back().getAttribute('data-back')).toBe('/settings')
  expect(back().textContent).toBe('设置')
  const entries = history.length
  await tap()
  expect(location.hash).toBe('#/settings')
  expect(history.length).toBe(entries)
})

it('back returns to the page it was opened from', async () => {
  render()
  await open('/xiaomi')
  expect(back().getAttribute('data-back')).toBe('/data')
  expect(back().textContent).toBe('数据')
  await tap()
  expect(location.hash).toBe('#/data')
})

it('the same page from another entry returns there, not to a fixed parent', async () => {
  history.replaceState(null, '', '#/data/body')
  render()
  await open('/xiaomi')
  expect(back().getAttribute('data-back')).toBe('/data/body')
  expect(back().textContent).toBe('身体数据')
  await tap()
  expect(location.hash).toBe('#/data/body')
})

it('a page with an up of its own (a settings page under another one) goes there', async () => {
  history.replaceState(null, '', '#/settings/advanced')
  render({ up: '/settings/workout', backLabel: 'Workout' })
  expect(back().getAttribute('data-back')).toBe('/settings/workout')
  expect(back().textContent).toBe('Workout')
  await tap()
  expect(location.hash).toBe('#/settings/workout')
})

it('backLabel says what the page wants instead of the name of the page it returns to', async () => {
  render({ backLabel: '返回' })
  await open('/gym-map?pick=1')
  expect(back().getAttribute('data-back')).toBe('/data')
  expect(back().textContent).toBe('返回')
})
