// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ update: vi.fn(), toast: vi.fn(), S: null }))
vi.mock('../store/useStore.js', () => ({
  useStore: selector => selector({ S: mocks.S, update: mocks.update }),
}))
vi.mock('../store/useUI.js', () => ({ useUI: selector => selector({ toast: mocks.toast }) }))
vi.mock('../sheets.jsx', () => ({ confirmSheet: vi.fn() }))

import EasyRecover from './EasyRecover.jsx'
import { trashEntry } from '../lib/easy-recover.js'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
let host, root

beforeEach(() => {
  const record = { d: '2026-09-01', w: 80, t: 100 }
  mocks.S = {
    bodyweight: [{ d: '2026-09-01', w: 79, t: 200 }],
    workouts: [], routines: [], customEx: [], measurements: [], gymCards: [], equipProfiles: [],
    trash: { 'bodyweight:2026-09-01': trashEntry('bodyweight', record, 1000) },
    conflicts: {}, deleted: {},
  }
  mocks.update.mockReset(); mocks.toast.mockReset()
  host = document.createElement('div'); document.body.appendChild(host)
  root = createRoot(host)
})
afterEach(() => { act(() => root.unmount()); host.remove() })

describe('EasyRecover in-place restore', () => {
  it('does not overwrite a same-day record and leaves the trash item untouched', async () => {
    await act(async () => { root.render(<HashRouter><EasyRecover /></HashRouter>) })
    const row = [...host.querySelectorAll('li')].find(li => li.textContent.includes('体重记录'))
    expect(row.textContent).toContain('80 kg')
    const restore = [...row.querySelectorAll('button')].find(b => b.textContent === '恢复')
    await act(async () => { restore.click() })
    expect(mocks.update).not.toHaveBeenCalled()
    expect(mocks.toast).toHaveBeenCalledWith(expect.stringContaining('这一天已有记录'))
    expect(mocks.S.trash['bodyweight:2026-09-01'].record).not.toBeNull()
  })
})
