import { describe, expect, it } from 'vitest'
import { mergeStates } from './sync-merge.js'
import { applyXiaomiPayload } from './easy-xiaomi.js'
import {
  HEALTH_FIELDS, HEALTH_GOALS, WATER_STEPS, readHealthInput, healthDayOf, healthDaysOf, setHealthValues,
  addWater, deleteHealthDay, healthGoalOf, setHealthGoal, healthLine, healthHistoryOf, migrateHealthExport, migrateManualHealth,
} from './easy-health.js'

const empty = () => ({ healthDays: {}, healthGoal: null })
const dayRow = (over = {}) => ({
  values: { energy: 2100, protein: 150, carb: 220, fat: 70, water: 1500, sleep: 7.5, steps: 8200, trainingMinutes: 60, vegetables: 300, fruit: 150, fiber: 25, ...over },
  target: { energy: 2000 }, meals: [{ id: 'm1', name: '鸡腿饭', meal: '午餐', unit: '100g', source: 'label', quantity: 300, base: { energy: 180, protein: 12, carb: 20, fat: 8 } }],
  nutritionRemainder: { energy: 100 }, nutritionOverride: {}, sleepDetails: { bed: '23:30', wake: '07:10', awake: 20 }, waterRevision: 3,
})

describe('readHealthInput', () => {
  it('reads a number, keeps one decimal, and tells empty from unreadable', () => {
    expect(readHealthInput('water', '1500')).toEqual({ ok: true, value: 1500 })
    expect(readHealthInput('sleep', 7.46)).toEqual({ ok: true, value: 7.5 })
    expect(readHealthInput('sleep', '')).toEqual({ ok: true, value: null })
    expect(readHealthInput('sleep', null)).toEqual({ ok: true, value: null })
    expect(readHealthInput('sleep', 'abc')).toEqual({ ok: false, value: null })
    expect(readHealthInput('sleep', -1)).toEqual({ ok: false, value: null })
    expect(readHealthInput('sleep', 25)).toEqual({ ok: false, value: null })
    expect(readHealthInput('nope', 1)).toEqual({ ok: false, value: null })
  })
})

describe('setHealthValues', () => {
  it('writes the given fields and stamps the day', () => {
    const S = empty()
    const entry = setHealthValues(S, '2026-12-10', { water: 1500, sleep: 7.5 }, { now: 5 })
    expect(entry).toEqual({ water: 1500, sleep: 7.5, _ts: 5 })
    expect(healthDayOf(S, '2026-12-10')).toEqual({ water: 1500, sleep: 7.5, _ts: 5 })
    setHealthValues(S, '2026-12-10', { water: 1750 }, { now: 6 })
    expect(healthDayOf(S, '2026-12-10')).toEqual({ water: 1750, sleep: 7.5, _ts: 6 })
  })

  it('clears a field with null, and writes a tombstone when nothing is left', () => {
    const S = empty()
    setHealthValues(S, '2026-12-10', { water: 250, sleep: 7 }, { now: 1 })
    setHealthValues(S, '2026-12-10', { water: null }, { now: 2 })
    expect(healthDayOf(S, '2026-12-10')).toEqual({ sleep: 7, _ts: 2 })
    setHealthValues(S, '2026-12-10', { sleep: null }, { now: 3 })
    expect(S.healthDays['2026-12-10']).toEqual({ gone: true, _ts: 3 })
    expect(healthDayOf(S, '2026-12-10')).toBeNull()
  })

  it('drops an unreadable value and a field it does not know, and refuses a date that is not one', () => {
    const S = empty()
    setHealthValues(S, '2026-12-10', { water: 'abc', sleep: 7, mood: 3 }, { now: 1 })
    expect(healthDayOf(S, '2026-12-10')).toEqual({ sleep: 7, _ts: 1 })
    expect(setHealthValues(S, '2026-13-01', { water: 100 })).toBeNull()
    expect(setHealthValues(S, 'yesterday', { water: 100 })).toBeNull()
    expect(Object.keys(S.healthDays)).toEqual(['2026-12-10'])
  })

  it('keeps what a migrated day carried, and brings a tombstoned day back', () => {
    const S = { healthDays: { '2026-12-10': { gone: true, _ts: 1 } }, healthGoal: null }
    setHealthValues(S, '2026-12-10', { steps: 8200 }, { now: 2 })
    expect(S.healthDays['2026-12-10']).toEqual({ steps: 8200, _ts: 2 })
    const T = { healthDays: { '2026-12-10': { water: 100, sleepDetails: { bed: '23:30' }, more: { fiber: 25 }, _ts: 1 } }, healthGoal: null }
    setHealthValues(T, '2026-12-10', { water: 300 }, { now: 2 })
    expect(healthDayOf(T, '2026-12-10')).toEqual({ water: 300, sleepDetails: { bed: '23:30' }, more: { fiber: 25 }, _ts: 2 })
  })
})

describe('addWater', () => {
  it('adds and subtracts, and clears the day when it reaches zero', () => {
    const S = empty()
    expect(addWater(S, '2026-12-10', WATER_STEPS[0], { now: 1 })).toBe(250)
    expect(addWater(S, '2026-12-10', WATER_STEPS[1], { now: 2 })).toBe(750)
    expect(addWater(S, '2026-12-10', -250, { now: 3 })).toBe(500)
    expect(addWater(S, '2026-12-10', -500, { now: 4 })).toBeNull()
    expect(S.healthDays['2026-12-10']).toEqual({ gone: true, _ts: 4 })
  })
  it('never goes past the field maximum, and ignores a step of zero or a date that is not one', () => {
    const S = empty()
    addWater(S, '2026-12-10', 99999, { now: 1 })
    expect(healthDayOf(S, '2026-12-10').water).toBe(HEALTH_FIELDS.find(f => f.id === 'water').max)
    const before = JSON.stringify(S)
    addWater(S, '2026-12-10', 0)
    addWater(S, '2026-12-11', NaN)
    addWater(S, 'nope', 250)
    expect(JSON.stringify(S)).toBe(before)
  })
})

describe('deleteHealthDay', () => {
  it('writes a tombstone for a day that exists, and leaves an unknown day alone', () => {
    const S = empty()
    setHealthValues(S, '2026-12-10', { water: 250 }, { now: 1 })
    expect(deleteHealthDay(S, '2026-12-10', { now: 2 })).toBe(true)
    expect(S.healthDays['2026-12-10']).toEqual({ gone: true, _ts: 2 })
    expect(deleteHealthDay(S, '2026-12-11', { now: 3 })).toBe(false)
    expect(Object.keys(S.healthDays)).toEqual(['2026-12-10'])
  })
})

describe('healthDaysOf', () => {
  it('lists the days that have a record, oldest first, without tombstones or bad dates', () => {
    const S = { healthDays: { '2026-12-12': { water: 1, _ts: 3 }, '2026-12-10': { water: 2, _ts: 1 }, '2026-12-11': { gone: true, _ts: 2 }, '2026-13-01': { water: 3, _ts: 4 } }, healthGoal: null }
    expect(healthDaysOf(S)).toEqual([{ d: '2026-12-10', water: 2, _ts: 1 }, { d: '2026-12-12', water: 1, _ts: 3 }])
    expect(healthDaysOf({})).toEqual([])
  })
})

describe('healthGoal', () => {
  it('stores one of the three goals and reads it back', () => {
    const S = empty()
    expect(healthGoalOf(S)).toBeNull()
    for (const g of HEALTH_GOALS) {
      expect(setHealthGoal(S, { type: g.id })).toEqual({ type: g.id })
      expect(healthGoalOf(S)).toEqual({ type: g.id })
    }
    expect(setHealthGoal(S, { type: 'bulk' })).toBeNull()
    expect(setHealthGoal(S, null)).toBeNull()
    expect(healthGoalOf(S)).toEqual({ type: 'gain' })
  })
  it('keeps the known fields it can read and leaves out the rest', () => {
    const S = empty()
    const goal = setHealthGoal(S, { type: 'cut', height: 178.44, sex: 'm', activity: 1.45, offset: -300, fatPercent: 'abc', adult: true, note: 'x' })
    expect(goal).toEqual({ type: 'cut', height: 178.4, sex: 'm', activity: 1.45, offset: -300, adult: true })
  })
})

describe('healthLine', () => {
  it('is one line of what the day holds, and empty for a day without a record', () => {
    const S = empty()
    setHealthValues(S, '2026-12-10', { water: 1500, sleep: 7.5, steps: 8200 }, { now: 1 })
    expect(healthLine(S, '2026-12-10')).toBe('饮水 1500 ml · 睡眠 7.5 小时 · 步数 8200 步')
    expect(healthLine(S, '2026-12-11')).toBe('')
  })
})

describe('healthHistoryOf', () => {
  const body = { measured_at: '2026-12-12T07:30:00+08:00', source: 'mi_fitness_cloud', source_record_id: 'rec-1', device: '米家八电极体脂秤 S800', device_id: 'dev-1', time_precision: 'minute', updated_at: '2026-12-12T07:31:00Z', weight_kg: 70.4, body_fat_pct: 18.2 }
  const daily = { summary_date: '2026-12-12', source: 'mi_fitness_cloud', device: '小米手环 11', device_id: 'dev-2', updated_at: '2026-12-12T08:00:00Z', sleep_minutes: 430, resting_hr_bpm: 54, steps: 8200 }
  const state = () => ({ unit: 'kg', healthDays: {}, healthGoal: null, bodyweight: [], measurements: [], customMeasurements: [] })

  it('puts the manual numbers and the body data of a day on one row, each with its source, newest first', () => {
    const S = state()
    setHealthValues(S, '2026-12-10', { water: 1500, protein: 50 }, { now: 1 })
    S.bodyweight = [{ d: '2026-12-10', w: 69.9, t: 1 }]
    S.measurements = [{ d: '2026-12-10', bodyFat: 20, other: [] }]
    applyXiaomiPayload(S, { body: [body], daily: [daily], last_sync_at: '2026-12-12T08:05:00Z' }, { now: 2 })
    const rows = healthHistoryOf(S)
    expect(rows.map(r => r.d)).toEqual(['2026-12-12', '2026-12-10'])
    expect(rows[0].manual).toBeNull()
    expect(rows[0].typed).toBeNull()
    expect(rows[0].device).toMatchObject({ weight: 70.4, bodyFat: 18.2, sleep: 430, steps: 8200, restingHr: 54, source: 'mi_fitness_cloud', device: '米家八电极体脂秤 S800' })
    expect(rows[1].manual).toMatchObject({ water: 1500, protein: 50 })
    expect(rows[1].typed).toEqual({ weight: 69.9, bodyFat: 20 })
    expect(rows[1].device).toBeNull()
  })

  it('keeps nothing for a cleared day, a day without numbers, or a day that only has circumferences', () => {
    const S = state()
    S.healthDays = { '2026-12-11': { gone: true, _ts: 1 }, '2026-12-10': { sleepDetails: { bed: '23:30' }, _ts: 1 } }
    S.measurements = [{ d: '2026-12-09', waist: 80, other: [] }]
    expect(healthHistoryOf(S)).toEqual([])
    expect(healthHistoryOf({})).toEqual([])
  })
})

describe('migrateHealthExport', () => {
  const file = (over = {}) => ({ version: 3, profileId: 'p1', profileName: '旧档案', profile: { height: 178, birthYear: 1990, sex: 'm', weight: 72, weightMode: 'auto', activity: 1.45, goal: 'cut', stepsGoal: 8000, offset: -300, fatPercent: 30, extraWater: 500, adult: true }, records: { '2026-12-10': dayRow() }, library: [{ name: '牛奶' }, { name: '鸡蛋' }], ...over })

  it('turns a legacy export into healthDays and a goal, without touching the file', () => {
    const json = file()
    const before = JSON.stringify(json)
    const { healthDays, healthGoal, report } = migrateHealthExport(json, { profileId: 'p1', now: 9 })
    expect(healthDays['2026-12-10']).toEqual({
      water: 1500, sleep: 7.5, energy: 2100, protein: 150, carb: 220, fat: 70, steps: 8200,
      more: { trainingMinutes: 60, vegetables: 300, fruit: 150, fiber: 25 },
      sleepDetails: { bed: '23:30', wake: '07:10', awake: 20 }, _ts: 9,
    })
    expect(healthGoal).toEqual({ type: 'cut', height: 178, birthYear: 1990, sex: 'm', weight: 72, weightMode: 'auto', activity: 1.45, stepsGoal: 8000, offset: -300, fatPercent: 30, extraWater: 500, adult: true })
    expect(report).toMatchObject({ source: 'export', profileId: 'p1', days: 1, tombstones: 0, goal: true, pending: [], notMigrated: { mealDays: 1, mealItems: 1, auxFields: 3, library: 2, otherProfiles: 0 } })
    expect(JSON.stringify(json)).toBe(before)
  })

  it('reports what it cannot read instead of writing it', () => {
    const { healthDays, healthGoal, report } = migrateHealthExport(file({
      records: {
        '2026-12-10': dayRow({ water: 'abc', sleep: 30, trainingMinutes: -5 }),
        '2026-12-11': { meals: [{ id: 'm' }] },
        '2026-12-12': 'oops',
        '2026-13-01': dayRow(),
        '2026-12-13': null,
      },
      profile: { goal: 'cut', height: 500, sex: 'x', adult: false },
    }), { profileId: 'p1', now: 9 })
    expect(healthDays['2026-12-10']).toMatchObject({ energy: 2100 })
    expect('sleep' in healthDays['2026-12-10']).toBe(false)
    expect('water' in healthDays['2026-12-10']).toBe(false)
    expect(healthDays['2026-12-10'].more).toEqual({ vegetables: 300, fruit: 150, fiber: 25 })
    expect(Object.keys(healthDays)).toEqual(['2026-12-10', '2026-12-13'])
    expect(healthDays['2026-12-13']).toEqual({ gone: true, _ts: 9 })
    expect(healthGoal).toEqual({ type: 'cut' })
    expect(report.pending).toEqual([
      { day: '2026-12-10', field: 'water', value: 'abc', reason: 'unreadable-value' },
      { day: '2026-12-10', field: 'sleep', value: 30, reason: 'unreadable-value' },
      { day: '2026-12-10', field: 'trainingMinutes', value: -5, reason: 'unreadable-value' },
      { day: '2026-12-11', field: 'values', reason: 'unreadable-row' },
      { day: '2026-12-12', field: null, reason: 'unreadable-row' },
      { day: '2026-13-01', field: null, reason: 'bad-date' },
      { field: 'height', value: 500, reason: 'unreadable-goal-field' },
      { field: 'sex', value: 'x', reason: 'unreadable-goal-field' },
      { field: 'adult', value: false, reason: 'unreadable-goal-field' },
    ])
    expect(report.notMigrated.mealDays).toBe(2)
    expect(report.tombstones).toBe(1)
  })

  it('refuses a file that is not a legacy health export, or one that belongs to another profile', () => {
    expect(() => migrateHealthExport(null)).toThrow('not-a-health-export')
    expect(() => migrateHealthExport({ version: 2, records: {} })).toThrow('not-a-health-export')
    expect(() => migrateHealthExport(file(), { profileId: 'p2' })).toThrow('profile-mismatch')
    expect(() => migrateHealthExport(file({ profileId: undefined }), { profileId: 'p2' })).not.toThrow()
  })
})

describe('两台设备的合并', () => {
  const copy = (over) => ({ unit: 'kg', _ts: 1, workouts: [], routines: [], customEx: [], equipProfiles: [], gymCards: [], bodyweight: [], measurements: [], favEx: [], exWeights: {}, healthDays: {}, healthGoal: null, ...over })
  it('keeps both devices’ days, lets the later edit of a day win, and never brings a cleared day back', () => {
    const a = copy({ _ts: 2, healthDays: { '2026-12-10': { water: 1500, _ts: 1 }, '2026-12-11': { gone: true, _ts: 2 } }, healthGoal: { type: 'cut' }, edited: { healthGoal: 2 } })
    const b = copy({ _ts: 3, healthDays: { '2026-12-10': { water: 1200, _ts: 0 }, '2026-12-11': { water: 500, _ts: 1 }, '2026-12-12': { sleep: 7, _ts: 3 } } })
    const m = mergeStates(a, b)
    expect(m.healthDays['2026-12-10']).toEqual({ water: 1500, _ts: 1 })
    expect(m.healthDays['2026-12-11']).toEqual({ gone: true, _ts: 2 })
    expect(m.healthDays['2026-12-12']).toEqual({ sleep: 7, _ts: 3 })
    expect(m.healthGoal).toEqual({ type: 'cut' })
  })
})

describe('migrateManualHealth', () => {
  const item = (payload, seq = 1) => ({ seq, payload })
  const records = {
    'manual:day:p1:2026-12-10': item({ profileId: 'p1', part: 'day', day: '2026-12-10', value: dayRow() }),
    'manual:day:p1:2026-12-11': item({ profileId: 'p1', part: 'day', day: '2026-12-11', value: null }),
    'manual:profile:p1': item({ profileId: 'p1', part: 'profile', value: { goal: 'gain', height: 180, adult: true } }, 4),
    'manual:library:p1': item({ profileId: 'p1', part: 'library', value: [{ name: '牛奶' }] }),
    'manual:day:p2:2026-12-10': item({ profileId: 'p2', part: 'day', day: '2026-12-10', value: dayRow({ water: 9999 }) }),
    'manual:day:p1:2026-13-01': item({ profileId: 'p1', part: 'day', day: '2026-13-01', value: dayRow() }),
    'manual:day:p1:2026-12-12': item({ profileId: 'p1', part: 'day', day: '2026-12-12' }),
    'manual:weird:p1': item({ profileId: 'p1', part: 'weird' }),
    'manual:day:p1:2026-12-13': { seq: 1 },
  }

  it('takes this profile only, keeps a deleted day deleted, and reports the rest', () => {
    const { healthDays, healthGoal, report } = migrateManualHealth(records, { profileId: 'p1', now: 7 })
    expect(Object.keys(healthDays).sort()).toEqual(['2026-12-10', '2026-12-11'])
    expect(healthDays['2026-12-10']).toMatchObject({ water: 1500, sleep: 7.5, _ts: 7 })
    expect(healthDays['2026-12-11']).toEqual({ gone: true, _ts: 7 })
    expect(healthGoal).toEqual({ type: 'gain', height: 180, adult: true })
    expect(report).toMatchObject({ source: 'manual', profileId: 'p1', days: 1, tombstones: 1, goal: true, notMigrated: { mealDays: 1, mealItems: 1, auxFields: 3, library: 1, otherProfiles: 1 } })
    expect(report.pending).toEqual([
      { id: 'manual:day:p1:2026-13-01', field: null, reason: 'bad-date' },
      { id: 'manual:day:p1:2026-12-12', field: null, reason: 'unreadable-item' },
      { id: 'manual:weird:p1', field: null, reason: 'unknown-part' },
      { id: 'manual:day:p1:2026-12-13', field: null, reason: 'unreadable-item' },
    ])
  })

  it('keeps the newer of two profile items', () => {
    const { healthGoal } = migrateManualHealth({
      'manual:profile:p1': item({ profileId: 'p1', part: 'profile', value: { goal: 'cut' } }, 2),
      'manual:profile:p1:again': item({ profileId: 'p1', part: 'profile', value: { goal: 'maintain' } }, 5),
    }, { profileId: 'p1', now: 1 })
    expect(healthGoal).toEqual({ type: 'maintain' })
  })

  it('needs to know whose records these are', () => {
    expect(() => migrateManualHealth(records)).toThrow('profile-required')
    expect(() => migrateManualHealth(null, { profileId: 'p1' })).toThrow('not-manual-health')
    expect(migrateManualHealth({}, { profileId: 'p1' })).toMatchObject({ healthGoal: null, healthDays: {}, report: { days: 0, pending: [] } })
  })
})
