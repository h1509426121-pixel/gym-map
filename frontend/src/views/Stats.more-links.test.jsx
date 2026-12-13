// @vitest-environment happy-dom
// Stats → Body → More: the pages behind Stats as one list of rows, without the two that were
// removed (the fitness calculators, the structural balance score). And the top-set chart counts a
// workout saved without a start time.
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import Stats from './Stats.jsx'

const mocks = vi.hoisted(() => ({ S: null, charts: [] }))
vi.mock('../store/useStore.js', () => ({ useStore: selector => selector({ S: mocks.S }) }))
vi.mock('react-router-dom', () => ({ useNavigate: () => () => {} }))
vi.mock('../sheets.jsx', () => ({
  bwSheet: () => {}, goalSheet: () => {}, calendarSheet: () => {}, workoutDetailSheet: () => {}, exerciseHistorySheet: () => {},
  WorkoutRow: () => null, bwDeltaColor: () => 'inherit',
}))
vi.mock('../components/LineChart.jsx', () => ({ default: props => { mocks.charts.push(props); return null } }))
vi.mock('../components/Heatmap.jsx', () => ({ default: () => null }))
vi.mock('../components/BodyMap.jsx', () => ({ default: () => null, BodyMapLegend: () => null }))

globalThis.IS_REACT_ACT_ENVIRONMENT = true
const start = Date.now() - 2 * 86400000
const workout = { id: 'w1', d: new Date(start).toISOString().slice(0, 10), start, end: start + 3600000,
  entries: [{ id: '0025', sets: [{ w: 60, r: 5, done: true }] }] }
// An old record with only its day, as some imports and early versions saved them.
const old = { id: 'w0', d: '2025-06-01', entries: [{ id: '0025', sets: [{ w: 50, r: 5, done: true }] }] }
let root, host
afterEach(() => { act(() => root.unmount()); host.remove() })
function mount(extra = {}) {
  mocks.charts = []
  mocks.S = { body: 'male', effort: 'none', unit: 'kg', targetW: null, bodyweight: [], routines: [], exWeights: {}, workouts: [old, workout], ...extra }
  host = document.createElement('div'); document.body.appendChild(host)
  root = createRoot(host)
  act(() => root.render(<Stats />))
}
const links = () => [...host.querySelectorAll('[data-stats-links] .lrow-t')].map(x => x.textContent)

describe('Stats More list', () => {
  it('lists the pages behind Stats, and none of the removed ones', () => {
    mount()
    expect(links()).toContain('Body measurements')
    expect(links()).toContain('Progress photos')
    expect(links()).toContain('Journal')
    expect(links()).not.toContain('Tools')
    expect(links()).not.toContain('Structural balance')
  })
  it('moves to the end of Lifts with the Body module off', () => {
    mount({ modules: { body: false } })
    expect(host.querySelector('#stats-body')).toBeFalsy()
    expect(host.querySelector('#stats-lifts [data-stats-links]')).toBeTruthy()
    expect(links()).not.toContain('Body measurements')
  })
  it('the top-set chart keeps a workout that has a day but no start time', () => {
    mount()
    const top = mocks.charts.find(c => c.ariaLabel === 'Top set')
    expect(top.points.map(p => p.y)).toEqual([50, 60])
  })
})
