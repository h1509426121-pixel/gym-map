import { describe, expect, it } from 'vitest'
import { musclesOfItem, itemsForMuscle, musclesOfMap, lastUseOfItem, planUseOfItem } from './easy-gymmap-surface.js'

// 2026-12-14 是周一。
const TODAY = '2026-12-14'
const BENCH = '0025'   // 杠铃卧推 → 胸
const PULL = '0150'    // 绳索高位下拉 → 背

const entry = (id, sets, target = { mode: 'reps' }) => ({ id, target, sets })
const workout = (id, d, entries, start = 0) => ({ id, d, name: id, start, end: start + 3600000, entries })
const done = (w, r) => ({ w, r, done: true })

const rower = { id: 'eq-1', label: '胸托划船机', kind: 'machine', exIds: [PULL] }
const rack = { id: 'eq-2', label: '卧推架', kind: 'machine', exIds: [BENCH] }
const shelf = { id: 'eq-3', label: '储物架', kind: 'storage', exIds: [] }
const map = { id: 'm1', name: '二楼', items: [rower, rack, shelf] }

const S = {
  unit: 'kg',
  workouts: [
    workout('d1', '2026-12-08', [entry(PULL, [done(40, 10)])], Date.parse('2026-12-08T10:00:00Z')),
    workout('d2', '2026-12-11', [entry(PULL, [done(45, 10)])], Date.parse('2026-12-11T10:00:00Z')),
    workout('d3', '2026-12-12', [entry(BENCH, [done(60, 5)])], Date.parse('2026-12-12T10:00:00Z')),
  ],
}

describe('musclesOfItem', () => {
  it('reads what the linked exercises train, heaviest first', () => {
    const m = musclesOfItem(rack)
    expect(m[0].id).toBe('chest')
    expect(m.every(x => typeof x.name === 'string' && x.name && x.load > 0)).toBe(true)
  })
  it('has nothing to say for an item without exercises', () => {
    expect(musclesOfItem(shelf)).toEqual([])
    expect(musclesOfItem(null)).toEqual([])
  })
  it('honours the limit', () => {
    expect(musclesOfItem(rack, { limit: 1 })).toHaveLength(1)
  })
})

describe('itemsForMuscle', () => {
  it('finds the machines that train a muscle', () => {
    expect(itemsForMuscle(map, 'chest').map(i => i.id)).toEqual(['eq-2'])
    expect(itemsForMuscle(map, 'upper-back').map(i => i.id)).toEqual(['eq-1'])
  })
  it('returns everything without a muscle, nothing for one nobody trains', () => {
    expect(itemsForMuscle(map, null)).toHaveLength(3)
    expect(itemsForMuscle(map, 'calves')).toEqual([])
  })
})

describe('musclesOfMap', () => {
  it('lists the muscles this venue can train, with machine counts', () => {
    const rows = musclesOfMap(map)
    const ids = rows.map(r => r.id)
    expect(ids).toContain('chest')
    expect(ids).toContain('upper-back')
    expect(rows.every(r => r.items >= 1 && r.name)).toBe(true)
    expect(musclesOfMap(map, { limit: 1 })).toHaveLength(1)
  })
})

describe('lastUseOfItem', () => {
  it('reads the last session on it, with the set it came from', () => {
    const u = lastUseOfItem(S, rower, { today: TODAY })
    expect(u).toMatchObject({ exId: PULL, d: '2026-12-11', w: 45, r: 10 })
    expect(u.est).toBeGreaterThan(0)
  })

  it('is null when it was never used, and for an item without exercises', () => {
    expect(lastUseOfItem({ workouts: [] }, rower, { today: TODAY })).toBeNull()
    expect(lastUseOfItem(S, shelf, { today: TODAY })).toBeNull()
  })

  it('ignores a session dated after today', () => {
    const future = { unit: 'kg', workouts: [...S.workouts, workout('f', '2026-12-20', [entry(PULL, [done(80, 10)])], Date.parse('2026-12-20T10:00:00Z'))] }
    expect(lastUseOfItem(future, rower, { today: TODAY }).d).toBe('2026-12-11')
  })

  it('falls back to the date when the set has no weight to read', () => {
    const timed = { unit: 'kg', workouts: [workout('t', '2026-12-10', [entry(PULL, [{ w: 0, r: 10, done: true }])], Date.parse('2026-12-10T10:00:00Z'))] }
    const u = lastUseOfItem(timed, rower, { today: TODAY })
    expect(u).toMatchObject({ d: '2026-12-10', w: null, r: null })
  })
})

describe('planUseOfItem', () => {
  const planner = {
    unit: 'kg',
    workouts: [],
    routines: [{ id: 'r1', name: '推', ex: [{ id: BENCH, sets: 3 }] }],
    week: { 1: ['r1'] },     // 周一
    dayPlan: {},
    queue: { ids: [] },
  }

  it('says which of the coming days use it', () => {
    const p = planUseOfItem(planner, rack, { today: TODAY })
    expect(p).toMatchObject({ known: true, used: true, today: true })
    expect(p.days).toEqual(['2026-12-14'])
  })

  it('says no when nothing planned uses it', () => {
    expect(planUseOfItem(planner, rower, { today: TODAY })).toMatchObject({ known: true, used: false, days: [] })
  })

  it('says it does not know when there is no planner in the state', () => {
    expect(planUseOfItem({ workouts: [] }, rack, { today: TODAY })).toMatchObject({ known: false, used: false })
    expect(planUseOfItem(planner, shelf, { today: TODAY })).toMatchObject({ known: false, used: false })
  })

  it('reads the week when there is no floating queue at all', () => {
    const noQueue = { ...planner, queue: null }
    expect(planUseOfItem(noQueue, rack, { today: TODAY })).toMatchObject({ known: true, used: true, today: true })
  })
})
