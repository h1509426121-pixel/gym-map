import { describe, expect, it } from 'vitest'
import { MUSCLES } from './muscles.js'
import { STRENGTH_FLOOR } from './recovery.js'
import { EASY_MUSCLES, UNTRACKED_SLUGS, SLUG_TO_EASY, EASY_STATES, easyFatigue, easyStateOf, hoursToReady } from './easy-muscles.js'

const strengthAll = value => Object.fromEntries(MUSCLES.map(slug => [slug, value]))

describe('Easy Pro muscle mapping', () => {
  it('covers the 16 muscles the old engine estimated', () => {
    expect(EASY_MUSCLES.map(m => m.id).sort()).toEqual([
      'abs', 'adductors', 'biceps', 'calves', 'chest', 'deltoids', 'forearm', 'gluteal',
      'hamstring', 'hip-flexors', 'lower-back', 'obliques', 'quadriceps', 'trapezius', 'triceps', 'upper-back',
    ])
  })

  it('maps every drawable slug to an Easy Pro muscle or to the untracked list', () => {
    for (const slug of MUSCLES) {
      const id = SLUG_TO_EASY[slug]
      expect(id || UNTRACKED_SLUGS.includes(slug), slug).toBeTruthy()
    }
  })

  it('never gives a state to a muscle Easy Pro does not track', () => {
    for (const slug of UNTRACKED_SLUGS) expect(SLUG_TO_EASY[slug]).toBeUndefined()
  })

  it('splits the two grouped muscles the way openGym draws them', () => {
    expect(Object.keys(EASY_MUSCLES.find(m => m.id === 'upper-back').slugs).sort()).toEqual(['lats', 'upper-back'])
    expect(Object.keys(EASY_MUSCLES.find(m => m.id === 'deltoids').slugs).sort()).toEqual(['front-delts', 'rear-delts', 'side-delts'])
  })
})

describe('easyStateOf', () => {
  it('maps openGym bands onto Easy Pro states at the boundaries', () => {
    expect(easyStateOf(0.2499)).toBe(EASY_STATES.READY)
    expect(easyStateOf(0.25)).toBe(EASY_STATES.RECOVERING)
    expect(easyStateOf(0.5)).toBe(EASY_STATES.RECOVERING)
    expect(easyStateOf(0.5001)).toBe(EASY_STATES.REST)
  })
})

describe('easyFatigue', () => {
  it('reads a muscle with no retained strength as 暂无记录 instead of 状态平稳', () => {
    const out = easyFatigue(strengthAll(0), strengthAll(STRENGTH_FLOOR), STRENGTH_FLOOR)
    for (const muscle of EASY_MUSCLES) {
      expect(out[muscle.id].state, muscle.id).toBe(EASY_STATES.UNKNOWN)
      expect(out[muscle.id].toReadyMs).toBeNull()
    }
  })

  it('takes the most tired member of a group and keeps its slug for the estimate', () => {
    const fatigue = { ...strengthAll(0), 'rear-delts': 0.7, 'front-delts': 0.1, 'side-delts': 0.2 }
    const out = easyFatigue(fatigue, strengthAll(1), STRENGTH_FLOOR)
    expect(out.deltoids.slug).toBe('rear-delts')
    expect(out.deltoids.value).toBeCloseTo(0.7)
    expect(out.deltoids.state).toBe(EASY_STATES.REST)
  })

  it('keeps a recovered but trained muscle at 状态平稳 with no countdown', () => {
    const out = easyFatigue({ ...strengthAll(0), chest: 0.05 }, strengthAll(1), STRENGTH_FLOOR)
    expect(out.chest.state).toBe(EASY_STATES.READY)
    expect(hoursToReady(out.chest)).toBeNull()
  })

  it('gives a recovering muscle an estimate in whole hours', () => {
    const out = easyFatigue({ ...strengthAll(0), chest: 0.4 }, strengthAll(1), STRENGTH_FLOOR)
    expect(out.chest.state).toBe(EASY_STATES.RECOVERING)
    expect(hoursToReady(out.chest)).toBeGreaterThan(0)
  })
})
