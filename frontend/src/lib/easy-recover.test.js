import { describe, expect, it } from 'vitest'
import {
  TRASH_MAX, addConflict, conflictEntry, discardEntry, recoverableOf, restoreEntry, restoreEntryExists, stampTrash, trashEntry,
} from './easy-recover.js'

const workout = (id, over = {}) => ({ id, d: '2026-09-01', start: 1, entries: [{ id: 'sq', sets: [{ w: 80, r: 5 }] }], ...over })
const routine = (id, over = {}) => ({ id, name: 'Push', ex: [{ id: 'sq', sets: 3 }], ...over })

describe('stampTrash', () => {
  it('keeps what a change took out of the workouts and the plan', () => {
    const w = workout('w1'), r = routine('r1')
    const prev = { workouts: [w, workout('w2')], routines: [r] }
    const next = { workouts: [workout('w2')], routines: [] }
    stampTrash(prev, next, 1000)
    expect(Object.keys(next.trash).sort()).toEqual(['routines:r1', 'workouts:w1'])
    expect(next.trash['workouts:w1']).toMatchObject({ of: 'workouts', key: 'w1', at: 1000, _ts: 1000 })
    expect(next.trash['workouts:w1'].record).toEqual(w)
    // The entry holds a copy: the list it came from can change afterwards.
    w.entries[0].sets[0].w = 999
    expect(next.trash['workouts:w1'].record.entries[0].sets[0].w).toBe(80)
  })

  it('leaves a change that took nothing alone, and keeps one entry per record', () => {
    const same = { workouts: [workout('w1')], routines: [] }
    stampTrash(same, { ...same }, 1000)
    expect(same.trash).toBeUndefined()
    const next = { workouts: [], routines: [], trash: { 'workouts:w1': trashEntry('workouts', workout('w1'), 500) } }
    stampTrash({ workouts: [workout('w1')], routines: [] }, next, 1000)
    expect(Object.keys(next.trash)).toEqual(['workouts:w1'])
    expect(next.trash['workouts:w1']._ts).toBe(1000)
  })

  it('captures custom exercises, body data and equipment without changing their ids', () => {
    const records = {
      customEx: { id: 'cfn', n: 'My press' },
      bodyweight: { d: '2026-09-01', w: 80, t: 100 },
      measurements: { d: '2026-09-01', waist: 80, t: 100 },
      gymCards: { id: 'card1', name: 'AirPass' },
      equipProfiles: { id: 'gym1', name: 'Home' },
    }
    const prev = Object.fromEntries(Object.entries(records).map(([f, r]) => [f, [r]]))
    const next = Object.fromEntries(Object.keys(records).map(f => [f, []]))
    stampTrash(prev, next, 1000)
    for (const [f, record] of Object.entries(records)) {
      const key = record.id || record.d
      expect(next.trash[`${f}:${key}`]).toMatchObject({ of: f, key: String(key), record })
    }
  })

  it('keeps a workout without an id under its day and start', () => {
    const legacy = { d: '2026-09-01', start: 5, entries: [] }
    const next = { workouts: [], routines: [] }
    stampTrash({ workouts: [legacy], routines: [] }, next, 1000)
    expect(next.trash['workouts:2026-09-01|5'].record).toEqual(legacy)
  })

  it('keeps every unhandled entry, and drops handled shells once they are old', () => {
    const prev = { workouts: Array.from({ length: TRASH_MAX + 3 }, (_, i) => workout(`w${i}`)), routines: [] }
    const next = { workouts: [], routines: [] }
    stampTrash(prev, next, 1000)
    expect(Object.keys(next.trash)).toHaveLength(TRASH_MAX + 3)
    expect(next.trash['workouts:w0']).toBeDefined()
    expect(next.trash[`workouts:w${TRASH_MAX + 2}`]).toBeDefined()
    const old = { workouts: [], routines: [], trash: { 'workouts:x': { id: 'workouts:x', of: 'workouts', key: 'x', record: null, cleared: true, _ts: 1 } } }
    stampTrash({ workouts: [], routines: [] }, old, 200 * 86400000)
    expect(old.trash).toEqual({})
  })
})

describe('restoreEntry / discardEntry', () => {
  const state = () => ({
    workouts: [workout('w2')], routines: [],
    trash: { 'workouts:w1': trashEntry('workouts', workout('w1', { _ts: 900, _f: { entries: 900 } }), 1000) },
    conflicts: { 'workouts:w1:900:abc': conflictEntry('workouts', 'w1', workout('w1', { _ts: 900, note: 'other device' })) },
    deleted: { workouts: { w1: 1000 } },
  })

  it('restores as a record of its own, with a new id, and marks the entry handled', () => {
    const S = state()
    const rec = restoreEntry(S, 'trash', 'workouts:w1', 2000)
    expect(rec.id).toBe(`w1~r${(2000).toString(36)}`)
    expect(rec._ts).toBeUndefined()
    expect(rec._f).toBeUndefined()
    expect(S.workouts.map(w => w.id).sort()).toEqual(['w1~r' + (2000).toString(36), 'w2'].sort())
    expect(S.trash['workouts:w1']).toMatchObject({ record: null, cleared: true, _ts: 2000 })
    expect(S.deleted.workouts.w1).toBe(1000)       // the old id stays deleted: the copy is a new record
    expect(recoverableOf(S).trash).toEqual([])
    expect(restoreEntry(S, 'trash', 'workouts:w1', 3000)).toBeNull()
    expect(S.workouts).toHaveLength(2)
  })

  it('restores a conflict version the same way, and a plan into the plan list', () => {
    const S = state()
    const [id] = Object.keys(S.conflicts)
    const rec = restoreEntry(S, 'conflicts', id, 2000)
    expect(rec.note).toBe('other device')
    expect(S.workouts).toHaveLength(2)
    expect(recoverableOf(S).conflicts).toEqual([])
    const P = { workouts: [], routines: [routine('r1')], trash: { 'routines:r1': trashEntry('routines', routine('r1', { name: 'Push heavy' }), 1000) } }
    const back = restoreEntry(P, 'trash', 'routines:r1', 2000)
    expect(back.id).toBe(`r1~r${(2000).toString(36)}`)
    expect(P.routines.map(r => r.name)).toEqual(['Push', 'Push heavy'])
  })

  it('restores references and day-keyed records in place, with a later add-back stamp', () => {
    const cases = [
      ['customEx', { id: 'cfn', n: 'My press', _ts: 100 }, '_ts'],
      ['gymCards', { id: 'card1', name: 'AirPass', _ts: 100 }, '_ts'],
      ['equipProfiles', { id: 'gym1', name: 'Home', _ts: 100 }, '_ts'],
      ['bodyweight', { d: '2026-09-01', w: 80, t: 100 }, 't'],
      ['measurements', { d: '2026-09-01', waist: 80, t: 100 }, 't'],
    ]
    for (const [of, record, timeField] of cases) {
      const key = record.id || record.d
      const id = `${of}:${key}`
      const S = {
        [of]: [],
        trash: { [id]: trashEntry(of, record, 1000) },
        deleted: { [of]: { [key]: 1000 } },
      }
      const back = restoreEntry(S, 'trash', id, 500) // clock behind the deletion
      const { [timeField]: _oldTime, ...original } = record
      expect(back).toMatchObject(original)
      expect(back[timeField]).toBe(1001)
      expect(S[of]).toHaveLength(1)
      expect(S.deleted[of][key]).toBe(-1001)
      expect(S.trash[id].record).toBeNull()
    }
  })

  it('never overwrites an existing same-id or same-day record', () => {
    const record = { d: '2026-09-01', w: 80, t: 100 }
    const id = 'bodyweight:2026-09-01'
    const S = {
      bodyweight: [{ d: '2026-09-01', w: 79, t: 200 }],
      trash: { [id]: trashEntry('bodyweight', record, 1000) },
      deleted: { bodyweight: { '2026-09-01': 1000 } },
    }
    expect(restoreEntryExists(S, 'trash', id)).toBe(true)
    expect(restoreEntry(S, 'trash', id, 2000)).toBeNull()
    expect(S.bodyweight[0].w).toBe(79)
    expect(S.trash[id].record).not.toBeNull()
    expect(S.deleted.bodyweight['2026-09-01']).toBe(1000)
  })

  it('discards by leaving a stamped shell, and refuses what is not there', () => {
    const S = state()
    expect(discardEntry(S, 'trash', 'workouts:w1', 2000)).toBe(true)
    expect(S.trash['workouts:w1'].record).toBeNull()
    expect(discardEntry(S, 'trash', 'workouts:w1', 3000)).toBe(false)
    expect(discardEntry(S, 'trash', 'nope', 3000)).toBe(false)
    expect(restoreEntry(S, 'trash', 'nope', 3000)).toBeNull()
    expect(restoreEntry(S, 'trash', 'workouts:w1', 3000)).toBeNull()
  })

  it('lists what is still to handle, newest first', () => {
    const S = state()
    S.trash['workouts:w3'] = trashEntry('workouts', workout('w3'), 5000)
    expect(recoverableOf(S).trash.map(e => e.key)).toEqual(['w3', 'w1'])
    expect(recoverableOf(S).conflicts.map(e => e.key)).toEqual(['w1'])
    expect(recoverableOf({})).toEqual({ trash: [], conflicts: [] })
  })
})

describe('conflictEntry / addConflict', () => {
  it('names a version by itself, so the same version is the same entry everywhere', () => {
    const v = workout('w1', { _ts: 900, note: 'a' })
    expect(conflictEntry('workouts', 'w1', v).id).toBe(conflictEntry('workouts', 'w1', structuredClone(v)).id)
    expect(conflictEntry('workouts', 'w1', v).id).not.toBe(conflictEntry('workouts', 'w1', { ...v, note: 'b' }).id)
    expect(conflictEntry('workouts', 'w1', v)).toMatchObject({ of: 'workouts', key: 'w1', at: 900, _ts: 900 })
    expect(conflictEntry('workouts', 'w1', v).record).not.toBe(v)
  })

  it('does not overwrite an entry that is already there, or one that was handled', () => {
    const entry = conflictEntry('workouts', 'w1', workout('w1', { _ts: 900 }))
    const map = addConflict({}, entry)
    expect(addConflict(map, entry)).toBe(map)
    const handled = { [entry.id]: { ...entry, record: null, cleared: true, _ts: 5000 } }
    expect(addConflict(handled, entry)[entry.id].record).toBeNull()
    const newer = conflictEntry('workouts', 'w1', workout('w1', { _ts: 950 }))
    expect(addConflict(handled, newer)[newer.id]).toBe(newer)
  })
})
