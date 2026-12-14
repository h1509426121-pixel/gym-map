// @vitest-environment happy-dom
// Settings → Modules on Stats: Body takes its part (and its place in the index) with it when off,
// and brings it back when on. Effort has no part of its own any more; its module still decides
// whether the day rows under the exercise chart carry an effort tag.
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { presetModules } from '../lib/modules.js'
import Stats from './Stats.jsx'

const mocks = vi.hoisted(() => ({ S: null }))
vi.mock('../store/useStore.js', () => ({ useStore: selector => selector({ S: mocks.S }) }))
vi.mock('react-router-dom', () => ({ useNavigate: () => () => {} }))
vi.mock('../sheets.jsx', () => ({
  bwSheet: () => {}, goalSheet: () => {}, calendarSheet: () => {}, workoutDetailSheet: () => {}, exerciseHistorySheet: () => {},
  WorkoutRow: () => null, bwDeltaColor: () => 'inherit', weighInsSheet: () => {},
}))
vi.mock('../components/LineChart.jsx', () => ({ default: () => null }))
vi.mock('../components/Heatmap.jsx', () => ({ default: () => null }))
vi.mock('../components/BodyMap.jsx', () => ({ default: () => null, BodyMapLegend: () => null }))

globalThis.IS_REACT_ACT_ENVIRONMENT = true
const day = n => { const t = Date.now() - n * 86400000; return { t, d: new Date(t).toISOString().slice(0, 10) } }
const workout = (n, rir) => { const { t, d } = day(n); return { id: 'w' + n, d, start: t, end: t + 3600000, name: 'Push',
  entries: [{ id: '0025', target: { id: '0025', sets: 1, reps: 5 }, sets: [{ w: 60 + n, r: 5, rir, done: true }] }] } }
let root, host
afterEach(() => { act(() => root.unmount()); host.remove(); window.history.replaceState(null, '', '#/') })
function mount(modules) {
  mocks.S = { body: 'male', effort: 'rir', unit: 'kg', targetW: null, bodyweight: [{ d: day(1).d, w: 80, t: day(1).t }], routines: [], exWeights: {},
    workouts: [workout(9, 2), workout(6, 1), workout(3, 2), workout(1, 1)], modules }
  host = document.createElement('div'); document.body.appendChild(host)
  root = createRoot(host)
  act(() => root.render(<Stats />))
}
const parts = () => [...host.querySelectorAll('.stats-index .seg button')].map(b => b.textContent)
const links = () => [...host.querySelectorAll('[data-stats-links] .lrow-t')].map(e => e.textContent)

describe('Stats follows the modules', () => {
  it('Everything: Body in the index, the links under Body, no totals and no Effort part', () => {
    mount(undefined)
    expect(parts()).toEqual(['Overview', 'Body', 'Lifts'])
    expect(host.querySelector('#stats-body [data-stats-links]')).toBeTruthy()
    expect(links()).toContain('Body measurements')
    expect(host.querySelector('.kpis')).toBeNull()
    expect(host.querySelector('#stats-effort')).toBeNull()
  })

  it('Just training: no Body, no streak; the links move to the end of Lifts', () => {
    mount(presetModules('training'))
    expect(parts()).toEqual(['Overview', 'Lifts'])
    expect(host.querySelector('#stats-body')).toBeFalsy()
    expect(host.querySelector('[data-streak-card]')).toBeNull()
    expect(host.querySelector('#stats-lifts [data-stats-links]')).toBeTruthy()
    expect(links()).not.toContain('Body measurements')
  })

  it('Effort never has a part of its own; off, the day rows carry no effort tag', () => {
    mount({ effort: false })
    expect(parts()).not.toContain('Effort')
    expect(host.querySelector('#stats-effort')).toBeFalsy()
    expect(host.querySelectorAll('.ex-eff')).toHaveLength(0)
    mount({ effort: true })
    expect(parts()).not.toContain('Effort')
    expect(host.querySelectorAll('.ex-eff').length).toBeGreaterThan(0)
  })
})
