// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ detail: vi.fn(), repeat: vi.fn(), settings: vi.fn() }))
vi.mock('../sheets.jsx', () => ({
  startFlow: vi.fn(),
  starterPlanSheet: vi.fn(),
  workoutDetailSheet: mocks.detail,
  repeatWorkout: mocks.repeat,
}))
vi.mock('../components/StartSheets.jsx', () => ({ startOrPreview: vi.fn(), startPickerSheet: vi.fn() }))
vi.mock('../components/EasySettingsLink.jsx', () => ({ default: () => <button type="button" aria-label="设置" /> }))
vi.mock('../components/MiniBodyMap.jsx', () => ({ default: () => null }))
vi.mock('../store/useStore.js', () => ({ useStore: selector => selector({ S: mocks.S }) }))

import EasyTraining from './EasyTraining.jsx'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const doneSet = { w: 60, r: 8, done: true }
const workout = (id, d, name, sets = [doneSet]) => ({
  id, d, start: 1, name, entries: [{ id: '0025', target: { mode: 'reps' }, sets }],
})

beforeEach(() => {
  mocks.S = {
    unit: 'kg', workouts: [workout('w1', '2026-12-11', 'Leg Day')], routines: [], week: {}, dayPlan: {},
    gymMaps: {}, body: 'male', active: null,
  }
  mocks.detail.mockReset(); mocks.repeat.mockReset()
  mocks.settings.mockReset()
})
afterEach(() => { act(() => root.unmount()); host.remove() })

let host, root
beforeEach(() => {
  host = document.createElement('div'); document.body.appendChild(host)
  root = createRoot(host)
})

const render = async () => { await act(async () => { root.render(<HashRouter><EasyTraining /></HashRouter>) }) }
const button = text => [...host.querySelectorAll('button')].find(b => b.textContent.includes(text))

describe('EasyTraining recent workouts', () => {
  it('opens the original saved workout from 详情 and passes the same record to 再练一次', async () => {
    await render()
    const region = host.querySelector('[aria-label="最近训练"]')
    expect(region.textContent).toContain('Leg Day')
    expect(region.textContent).toContain('1 个动作 · 1 组')

    await act(async () => { button('详情').click() })
    expect(mocks.detail).toHaveBeenCalledWith(mocks.S.workouts[0])

    await act(async () => { button('再练一次').click() })
    expect(mocks.repeat).toHaveBeenCalledWith(mocks.S.workouts[0])
  })

  it('does not offer an empty or unfinished workout as a repeat template', async () => {
    mocks.S.workouts = [workout('empty', '2026-12-12', 'Empty', [{ w: 60, r: 8, done: false }])]
    await render()
    expect(host.querySelector('[aria-label="最近训练"]')).toBeNull()
  })

  it('hides repeat shortcuts while a live workout is running', async () => {
    mocks.S.active = { id: 'draft', entries: [] }
    await render()
    expect(host.querySelector('[aria-label="最近训练"]')).toBeNull()
    expect(host.querySelector('[aria-label="进行中的训练"]')).not.toBeNull()
  })
})
