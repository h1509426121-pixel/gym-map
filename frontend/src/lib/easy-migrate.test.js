import { describe, expect, it } from 'vitest'
import { EXIDX, isAssisted } from './exercises.js'
import { migrateProfile, convertSet, resolveExercise, checksum } from './easy-migrate.js'

// 旧版 schema 1 的备份形状（src/journal.js）：profiles / movements / sets / bodyStats / plans …
const ASSISTED = Object.keys(EXIDX).find(id => isAssisted(id))

const movement = (id, name, extra = {}) => ({ id, name, ...extra })
const set = (id, day, movementId, mode, weight, reps, extra = {}) => ({ id, profileId: 'p1', day, movementId, equipmentId: `venue:v1:${id}`, mode, weight, reps, setType: 'work', updatedAt: id, ...extra })

const backup = {
  _schemaVersion: 1,
  profiles: [{ id: 'p1', name: '我' }, { id: 'p2', name: '家人' }],
  movements: [
    movement('preset:barbell-bench-press', '平板杠铃卧推'),
    movement('preset:dumbbell-curl', '哑铃弯举'),
    movement('preset:pull-up', '引体向上'),
    movement('preset:smith-squat', '史密斯深蹲'),
    movement('preset:plank', '平板支撑', { mode: 'body', timed: true }),
    movement('preset:dumbbell-row', '单臂哑铃划船', { perSide: true }),
    movement('custom:1', '我自己建的动作'),
    movement('equipment:eq-12', '器械动作'),
  ],
  sets: [
    set('s1', '2026-12-01', 'preset:barbell-bench-press', 'total', 60, 8, { rir: 2, note: '稳' }),
    set('s2', '2026-12-01', 'preset:barbell-bench-press', 'total', 40, 10, { setType: 'warmup' }),
    set('s3', '2026-12-01', 'preset:dumbbell-curl', 'dumbbell', 12, 12),
    set('s4', '2026-12-02', 'preset:pull-up', 'body', null, 8),
    set('s5', '2026-12-02', 'preset:smith-squat', 'plates', 25, 5),
    set('s6', '2026-12-02', 'preset:plank', 'body', null, 60),
    set('s7', '2026-12-02', 'preset:dumbbell-row', 'dumbbell', 20, 10, { perSide: true }),
    set('s8', '2026-12-02', 'custom:1', 'total', 30, 10),
    set('s9', '2026-12-02', 'equipment:eq-12', 'total', 30, 10),
    set('s10', '2026-12-03', 'preset:barbell-bench-press', 'weird', 30, 10),
    { ...set('s11', '2026-12-03', 'preset:barbell-bench-press', 'total', 50, 5), profileId: 'p2' },
  ],
  bodyStats: [
    { id: 'body:p1:2026-12-01', profileId: 'p1', day: '2026-12-01', weight: 70.4, bodyFat: 18.2, chest: null, waist: 80, hips: null, skeletalMuscle: null },
    { id: 'body:p1:2026-12-02', profileId: 'p1', day: '2026-12-02', weight: null, bodyFat: 18.0, chest: null, waist: null, hips: null, skeletalMuscle: null },
    { id: 'body:p2:2026-12-01', profileId: 'p2', day: '2026-12-01', weight: 60, bodyFat: null, chest: null, waist: null, hips: null, skeletalMuscle: null },
  ],
  plans: [{ id: 'plan1' }], sports: [{ id: 'sp1' }], activities: [{ id: 'a1' }], correctionBackups: [{ id: 'cb1' }],
}

const base = { barWeights: { '*': 20 } }
const reasons = report => Object.fromEntries(report.pending.map(p => [p.id, p.reason]))

describe('resolveExercise', () => {
  it('maps by preset slug, then by name, and only to ids the catalogue really has', () => {
    const map = { 'barbell-bench-press': ['0025'], '平板杠铃卧推': ['0025'], 'ghost': ['nope'] }
    expect(resolveExercise(movement('preset:barbell-bench-press', 'x'), map)).toBe('0025')
    expect(resolveExercise(movement('custom:9', '平板杠铃卧推'), map)).toBe('0025')
    expect(resolveExercise(movement('custom:9', '别的'), map)).toBeNull()
    expect(resolveExercise(movement('preset:ghost', '幽灵'), map)).toBeNull()
    expect(resolveExercise(null, map)).toBeNull()
  })
})

describe('convertSet', () => {
  const m = id => movement(id, id)

  it('keeps a total weight as it is, with its effort and note', () => {
    const out = convertSet(set('x', '2026-12-01', 'a', 'total', 60, 8, { rir: 2, note: '稳' }), m('a'), '0025')
    expect(out.row).toMatchObject({ w: 60, r: 8, done: true, sid: 'x', rir: 2, note: '稳' })
    expect(out.target).toEqual({})
  })

  it('marks a warm-up row as a warm-up', () => {
    expect(convertSet(set('x', '2026-12-01', 'a', 'total', 40, 10, { setType: 'warmup' }), m('a'), '0025').row.phase).toBe('warmup')
  })

  it('converts a per-dumbbell weight into openGym’s "each"', () => {
    const out = convertSet(set('x', '2026-12-01', 'a', 'dumbbell', 12, 12), m('a'), '0294')
    expect(out.row.w).toBe(12)
    expect(out.target.dbLoad).toBe('each')
    expect(out.conversion.from).toBe('dumbbell')
  })

  it('converts a bodyweight set only on a bodyweight exercise', () => {
    expect(convertSet(set('x', '2026-12-01', 'a', 'body', null, 8), m('a'), '0652').target.bodyweight).toBe(true)
    expect(convertSet(set('x', '2026-12-01', 'a', 'body', null, 8), m('a'), '0025').pending).toBe('body-mismatch')
  })

  it('converts an assisted set only on an assisted exercise', () => {
    expect(convertSet(set('x', '2026-12-01', 'a', 'assisted', 20, 8), m('a'), ASSISTED).row.w).toBe(20)
    expect(convertSet(set('x', '2026-12-01', 'a', 'assisted', 20, 8), m('a'), '0025').pending).toBe('assisted-mismatch')
  })

  it('needs the bar weight to convert plates, and then says how', () => {
    expect(convertSet(set('x', '2026-12-01', 'a', 'plates', 25, 5), m('a'), '0770').pending).toBe('plates-no-bar')
    const out = convertSet(set('x', '2026-12-01', 'a', 'plates', 25, 5), m('a'), '0770', { '*': 20 })
    expect(out.row.w).toBe(70)
    expect(out.conversion.detail).toBe('20 + 2 × 25 = 70')
  })

  it('refuses what it cannot read, without guessing', () => {
    expect(convertSet(set('x', '2026-12-01', 'a', 'total', 60, null), m('a'), '0025').pending).toBe('reps')
    expect(convertSet(set('x', '2026-12-01', 'a', 'total', 60, 8, { setType: 'other' }), m('a'), '0025').pending).toBe('set-type')
    expect(convertSet(set('x', '2026-12-01', 'a', 'weird', 60, 8), m('a'), '0025').pending).toBe('mode')
    expect(convertSet(set('x', '2026-12-01', 'a', 'total', null, 8), m('a'), '0025').pending).toBe('weight')
    expect(convertSet(set('x', '2026-12-01', 'preset:plank', 'body', null, 60), movement('preset:plank', '平板支撑', { timed: true }), '0652').pending).toBe('timed')
    expect(convertSet(set('x', '2026-12-01', 'a', 'dumbbell', 20, 10, { perSide: true }), m('a'), '0294').pending).toBe('per-side')
  })
})

describe('migrateProfile', () => {
  const { state, report } = migrateProfile(backup, { profileId: 'p1', ...base, now: 1 })

  it('writes one workout per training day, entries in the order they were first done', () => {
    expect(state.workouts.map(w => w.d)).toEqual(['2026-12-01', '2026-12-02'])
    expect(state.workouts[0].entries.map(e => e.id)).toEqual(['0025', '0294'])
    expect(state.workouts[0].entries[0].sets.map(s => s.sid)).toEqual(['s1', 's2'])
    expect(state.workouts[1].entries.map(e => e.id)).toEqual(['0652', '0770'])
  })

  it('never writes another profile’s records', () => {
    expect(JSON.stringify(state)).not.toContain('s11')
    expect(report.source.sets).toBe(10)
  })

  it('keeps the id of every migrated set, and lists every record it did not write', () => {
    expect(report.migrated.sets).toBe(5)
    expect(report.checksums.setIds).toBe(checksum(['s1', 's2', 's3', 's4', 's5']))
    expect(reasons(report)).toEqual({
      s6: 'timed', s7: 'per-side', s8: 'unmapped-movement', s9: 'unmapped-movement', s10: 'mode',
    })
    expect(report.checksums.pendingSetIds).toBe(checksum(['s10', 's6', 's7', 's8', 's9']))
    expect(report.checksums.sumWR).toBe(60 * 8 + 40 * 10 + 12 * 12 + 0 * 8 + 70 * 5)
  })

  it('names the movements it could not map, with how many sets each holds', () => {
    expect(report.unmappedMovements).toEqual([
      { id: 'custom:1', name: '我自己建的动作', count: 1 },
      { id: 'equipment:eq-12', name: '器械动作', count: 1 },
    ])
  })

  it('records every conversion it made', () => {
    expect(report.conversions.map(c => c.id)).toEqual(['s3', 's5'])
  })

  it('takes body weight, and says what it left out', () => {
    expect(state.bodyweight).toEqual([{ d: '2026-12-01', w: 70.4, t: 0 }])
    expect(report.notMigrated).toEqual({ bodyMetrics: 2, plans: 1, sports: 1, activities: 1, correctionBackups: 1 })
    expect(report.complete).toBe(false)
  })

  it('is a pure read: the backup is untouched', () => {
    const before = JSON.stringify(backup)
    migrateProfile(backup, { profileId: 'p2', ...base })
    expect(JSON.stringify(backup)).toBe(before)
  })

  it('refuses what is not a schema-1 backup', () => {
    expect(() => migrateProfile(null)).toThrow('not-a-backup')
    expect(() => migrateProfile({ profiles: [] })).toThrow('not-a-backup')
    expect(() => migrateProfile({ _schemaVersion: 2, profiles: [], sets: [] })).toThrow('unsupported-schema')
    expect(() => migrateProfile({ profiles: [{ id: 'p1' }], sets: [] }, { profileId: 'zzz' })).not.toThrow()
  })
})
