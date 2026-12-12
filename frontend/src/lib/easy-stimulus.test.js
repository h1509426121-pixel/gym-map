import { describe, expect, it } from 'vitest'
import { easyStimulusSources, STIMULUS_WINDOW_DAYS } from './easy-stimulus.js'

const NOW = new Date('2026-12-12T12:00:00').getTime()
const daysAgo = n => NOW - n * 86400000
const dayIso = n => new Date(daysAgo(n)).toISOString().slice(0, 10)
const workout = (n, entries) => ({ id: 'w' + n, d: dayIso(n), start: daysAgo(n), entries })
const set = (over = {}) => ({ w: 60, r: 8, done: true, ...over })

// A custom exercise carries its own snapshot on the history entry (EXIDX has no row for it).
const press = sets => ({ id: 'custom-press', n: '自定义卧推', tg: 'chest', sm: ['triceps'], sets })
const row = sets => ({ id: 'custom-row', n: '自定义划船', tg: 'lats', sets })

describe('easyStimulusSources', () => {
  it('names the exercises that loaded a muscle, newest first', () => {
    const out = easyStimulusSources([
      workout(6, [press([set(), set()])]),
      workout(2, [row([set()]), press([set(), set(), set()])]),
    ], NOW)
    expect(out.chest.map(s => s.id)).toEqual(['custom-press'])
    expect(out.chest[0]).toMatchObject({ name: '自定义卧推', sets: 5, sessions: 2 })
    expect(out.chest[0].at).toBe(daysAgo(2))
    // A grouped muscle lists an exercise that credits any of its slugs.
    expect(out['upper-back'].map(s => s.id)).toEqual(['custom-row'])
    expect(out.triceps.map(s => s.id)).toEqual(['custom-press'])
  })

  it('counts completed work sets only', () => {
    const out = easyStimulusSources([
      workout(1, [press([set(), set({ warmup: true }), set({ phase: 'warmup' }), set({ done: false })])]),
    ], NOW)
    expect(out.chest[0].sets).toBe(1)
  })

  it('leaves out what is older than the window, and what has not happened yet', () => {
    const out = easyStimulusSources([
      workout(STIMULUS_WINDOW_DAYS + 1, [press([set()])]),
      workout(-1, [press([set()])]),
    ], NOW)
    expect(out.chest).toEqual([])
  })

  it('gives a muscle nothing loaded an empty list, never a guess', () => {
    const out = easyStimulusSources([workout(1, [press([set()])])], NOW)
    expect(out.quadriceps).toEqual([])
    expect(out.calves).toEqual([])
  })

  it('reads an empty or broken history without throwing', () => {
    expect(easyStimulusSources([], NOW).chest).toEqual([])
    expect(easyStimulusSources(undefined, NOW).chest).toEqual([])
    expect(easyStimulusSources([{ id: 'x' }, { id: 'y', d: '2026-12-11', entries: [{ id: 'z' }] }], NOW).chest).toEqual([])
  })
})
