import { expect, it } from 'vitest'
import { readRecovery } from './easy-recovery-read.js'

it('uses recent legacy groups with unknown loads to color the recovery map without importing workouts', () => {
  const now = new Date(2026, 11, 13, 12).getTime()
  const legacy = Array.from({ length: 6 }, (_, id) => ({
    id: String(id), day: '2026-12-13', movementId: 'preset:lat-pulldown', reps: 8, mode: 'plates',
  }))
  const state = { workouts: [] }
  expect(readRecovery(state, now).known).toBe(0)
  expect(readRecovery(state, now, legacy).states['upper-back']).toMatchObject({ state: 'rest', legacy: true })
  expect(readRecovery(state, now, legacy.map(row => ({ ...row, day: '2026-12-14' }))).known).toBe(0)
  expect(state.workouts).toEqual([])
})
