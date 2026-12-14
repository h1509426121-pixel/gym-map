// @vitest-environment happy-dom
// A tap on a page's own back button brings the page it goes to back where it was scrolled to, as
// the edge swipe back (which presses that same button) and the system back already did. Its push
// used to open the page at the top, so Stats scrolled down, then Structural balance and back,
// started over.
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App.jsx'
import { DEF, useStore } from './store/useStore.js'

vi.mock('./lib/sound.js', async importOriginal => ({ ...(await importOriginal()), setPlayOnSilent: vi.fn(), setVibrate: vi.fn(), setAlarmBuzzer: vi.fn(), setNativeBuzzer: vi.fn() }))
vi.mock('./lib/api.js', async importOriginal => {
  const actual = await importOriginal()
  return { ...actual, api: vi.fn(() => Promise.resolve({})), beacon: vi.fn() }
})

globalThis.IS_REACT_ACT_ENVIRONMENT = true

let host, root, originalS, scrolls
const go = async hash => { await act(async () => { window.location.hash = hash; window.dispatchEvent(new HashChangeEvent('hashchange')); window.dispatchEvent(new PopStateEvent('popstate')) }) }
const scrolledTo = async y => {
  Object.defineProperty(window, 'scrollY', { configurable: true, value: y })
  await act(async () => { window.dispatchEvent(new Event('scroll')) })
}
const frame = () => act(async () => { await new Promise(r => requestAnimationFrame(() => r())) })
const tap = async el => { await act(async () => { el.click() }); await frame() }
// A screen loaded on demand (App.jsx lazyView) renders a few turns after its route does.
const appear = async find => {
  const get = typeof find === 'string' ? () => document.querySelector(find) : find
  for (let i = 0; i < 500 && !get(); i++) await act(async () => { await new Promise(r => setTimeout(r, 10)) })
  return get()
}
const row = text => [...document.querySelectorAll('#app button, #app [role="button"]')].find(b => b.textContent.trim().startsWith(text))
// The page is drawn from a deferred copy of the route, so it is there a render after the address is.
const page = path => document.querySelector(`#app > .page[data-path="${path}"]`)
const settle = () => act(async () => { await new Promise(r => setTimeout(r, 40)) })

beforeEach(async () => {
  originalS = useStore.getState().S
  // 一条训练记录：数据首页有了记录才会显示「训练历史」这一行（没有记录时只留一个空状态）。
  useStore.setState({ S: { ...JSON.parse(JSON.stringify(DEF)), workouts: [{ id: 'w1', d: '2026-12-12', name: '推胸', start: 1, end: 2, entries: [{ id: '0027', sets: [{ w: 60, r: 8, done: true }] }] }] } })
  localStorage.setItem('gym_guest', '1')
  // A fresh first entry for the router (a raw hash change leaves its index unknown).
  history.replaceState(null, '', '#/data')
  host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host)
  scrolls = []
  window.scrollTo = vi.fn((x, y) => { scrolls.push([x, y]); Object.defineProperty(window, 'scrollY', { configurable: true, value: y }) })
  await act(async () => { root.render(<App />) })
  await appear(() => row('训练历史'))   // the data page, with the row that opens History
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
  useStore.setState({ S: originalS })
  localStorage.removeItem('gym_guest')
})

describe("a page's own back button", () => {
  it('brings the data page back where it was scrolled, not at the top', async () => {
    await scrolledTo(900)
    await tap(row('训练历史'))
    expect(window.location.hash).toBe('#/history')
    expect(scrolls.at(-1)).toEqual([0, 0])          // a page you open starts at the top
    await tap(await appear('#app [data-back]'))
    expect(window.location.hash).toBe('#/data')
    expect(scrolls.at(-1)).toEqual([0, 900])
  })

  it('takes Body measurements back to the data page, the screen it is opened from', async () => {
    await go('#/measurements')
    const back = await appear('#app [data-back]')
    expect(back.getAttribute('data-back')).toBe('/data')
    await tap(back)
    expect(window.location.hash).toBe('#/data')
  })

  it('a page opened at the top is remembered at the top, though no scroll event says so', async () => {
    await go('#/settings/workout')
    await scrolledTo(400)                                    // an earlier visit, left halfway down
    await go('#/settings')
    await tap(await appear(() => row('Workout')))            // opened again: at the top
    expect(window.location.hash).toBe('#/settings/workout')
    await tap(row('Fine-tuning'))
    await tap(document.querySelector('#app [data-back]'))    // back the way it came
    expect(window.location.hash).toBe('#/settings/workout')
    expect(scrolls.at(-1)).toEqual([0, 0])
  })

  // The feature pages used to fade in and out, and their back button went to a fixed parent.
  it('slides a feature page in from the right and back to the page it was opened from', async () => {
    await tap(document.querySelector('#app [aria-label="设置"]'))
    expect(window.location.hash).toBe('#/settings')
    expect((await appear(() => page('/settings'))).className).toBe('page vpush')
    await tap(await appear(() => row('回收站与冲突记录')))
    expect(window.location.hash).toBe('#/recover')
    expect((await appear(() => page('/recover'))).className).toBe('page vpush')
    await tap(await appear('#app [data-back]'))
    expect(window.location.hash).toBe('#/settings')
    expect((await appear(() => page('/settings'))).className).toBe('page vpop')
  })

  it('fades between two second-level pages, and back', async () => {
    await tap(row('身体数据'))
    await tap(await appear(() => row('查看近期设备记录')))
    expect(window.location.hash).toBe('#/xiaomi')
    expect((await appear(() => page('/xiaomi'))).className).toBe('page vfade')   // a sibling of 身体数据
    await tap(await appear(() => row('手动健康与营养记录')))
    expect(window.location.hash).toBe('#/health')
    expect((await appear(() => page('/health'))).className).toBe('page vfade')
    await tap(await appear('#app [data-back]'))
    expect(window.location.hash).toBe('#/xiaomi')
    expect((await appear(() => page('/xiaomi'))).className).toBe('page vfade')
  })

  it('takes a page back to whichever page opened it, not to a fixed parent', async () => {
    await tap(row('身体数据'))
    expect(window.location.hash).toBe('#/data/body')
    await tap(await appear(() => row('查看近期设备记录')))
    expect(window.location.hash).toBe('#/xiaomi')
    expect((await appear('#app [data-back]')).getAttribute('data-back')).toBe('/data/body')
    await tap(await appear('#app [data-back]'))
    expect(window.location.hash).toBe('#/data/body')
    await tap(await appear('#app [data-back]'))
    expect(window.location.hash).toBe('#/data')
  })

  it('a double tap on a row leaves one page to come back to', async () => {
    const el = row('训练历史')
    await act(async () => { el.click(); el.click() })
    await frame()
    expect(window.location.hash).toBe('#/history')
    await tap(await appear('#app [data-back]'))
    await settle()
    expect(window.location.hash).toBe('#/data')          // not the same page again
  })
})
