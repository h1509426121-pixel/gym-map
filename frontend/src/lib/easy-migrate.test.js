import { describe, expect, it } from 'vitest'
import { EXIDX, isAssisted } from './exercises.js'
import { migrateProfile, convertSet, resolveExercise, customDaysOf, checksum, MIGRATION_VERSION } from './easy-migrate.js'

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
    { id: 'body:p1:2026-12-01', profileId: 'p1', day: '2026-12-01', weight: 70.4, bodyFat: 18.2, chest: null, waist: 80, hips: null, skeletalMuscle: 31.2 },
    { id: 'body:p1:2026-12-02', profileId: 'p1', day: '2026-12-02', weight: null, bodyFat: 18.0, chest: 100, waist: null, hips: 95, skeletalMuscle: null },
    { id: 'body:p1:2026-12-03', profileId: 'p1', day: '2026-12-03', weight: null, bodyFat: 180, chest: null, waist: null, hips: null, skeletalMuscle: 0 },
    { id: 'body:p2:2026-12-01', profileId: 'p2', day: '2026-12-01', weight: 60, bodyFat: null, chest: null, waist: null, hips: null, skeletalMuscle: null },
  ],
  plans: [
    {
      id: 'pd-1', profileId: 'p1', entryType: 'planDay', weekday: 1,
      dayPlan: {
        title: '上肢A：胸部＋背部', category: '胸', note: '', isFreeDay: false,
        moves: [
          { id: 'preset:barbell-bench-press', name: '平板杠铃卧推', target: '3 组 × 8–12 次（保留约 3 次余力）', targetSets: 3, group: 'shared', altId: 'preset:machine-chest-press', altName: '坐姿器械推胸' },
          { id: 'preset:plank', name: '平板支撑', target: '1 组 × 30–45 秒', targetSets: 1, group: 'solo' },
          { id: 'preset:bird-dog', name: '鸟狗式', target: '2 组 × 每侧 10 次', targetSets: 2, group: 'solo' },
          { id: 'custom:1', name: '我自己建的动作', target: '3 组 × 10 次', targetSets: 3 },
          { id: 'preset:dumbbell-curl', name: '哑铃弯举', target: '练到爽', targetSets: null },
        ],
      },
    },
    { id: 'pd-3', profileId: 'p1', entryType: 'planDay', weekday: 3, dayPlan: { title: '周三自由日', category: '休息', note: '', isFreeDay: true, moves: [] } },
    { id: 'pd-7', profileId: 'p1', entryType: 'planDay', weekday: 7, dayPlan: { title: '', category: '腿', note: '', isFreeDay: false, moves: [{ id: 'preset:leg-press', name: '倒蹬', target: '3 组 × 10–12 次' }] } },
    { id: 'pw-1', profileId: 'p1', days: { 2: { title: '整周旧项', category: '背', note: '', isFreeDay: false, moves: [{ id: 'preset:lat-pulldown', name: '高位下拉', target: '3 组 × 10–12 次', targetSets: 3 }] } } },
    { id: 'plan:p1:revision:2026-11-01', profileId: 'p1', entryType: 'planVersion', version: { from: '2026-11-01', days: {} } },
    { id: 'pd-p2', profileId: 'p2', entryType: 'planDay', weekday: 1, dayPlan: { title: '别人的计划', category: '腿', note: '', isFreeDay: false, moves: [{ id: 'preset:leg-press', name: '倒蹬', target: '3 组 × 10 次', targetSets: 3 }] } },
  ],
  sports: [{ id: 'sp1' }], activities: [{ id: 'a1' }], correctionBackups: [{ id: 'cb1' }],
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

describe('customDaysOf', () => {
  it('merges whole-week items first, lets a planDay win on the same weekday, and skips versions and other profiles', () => {
    const days = customDaysOf(backup.plans, 'p1')
    expect(Object.keys(days).sort()).toEqual(['1', '2', '3', '7'])
    expect(days['1'].title).toBe('上肢A：胸部＋背部')
    expect(days['2'].title).toBe('整周旧项')
    expect(customDaysOf([{ profileId: 'p1', entryType: 'planDay', weekday: 2, dayPlan: { title: '覆盖' } }, { profileId: 'p1', days: { 2: { title: '整周' } } }], 'p1')['2'].title).toBe('覆盖')
  })
})

describe('convertSet', () => {
  const m = id => movement(id, id)

  it('keeps a total weight as it is, with its effort and note', () => {
    const out = convertSet(set('x', '2026-12-01', 'a', 'total', 60, 8, { rir: 2, note: '稳' }), m('a'), '0025')
    expect(out.row).toMatchObject({ w: 60, r: 8, done: true, sid: 'x', rir: 2, note: '稳' })
    expect(out.target).toEqual({})
    expect(out.mode).toBe('reps')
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

  it('reads a timed movement’s reps as seconds', () => {
    const out = convertSet(set('x', '2026-12-01', 'preset:plank', 'body', null, 60), movement('preset:plank', '平板支撑', { timed: true }), '0463')
    expect(out.mode).toBe('time')
    expect(out.row).toMatchObject({ sec: 60, w: 0, done: true, sid: 'x' })
    expect(out.row.r).toBeUndefined()
    expect(out.target).toEqual({ bodyweight: true })
  })

  it('reads a per-side set as one row with both sides, and totals its reps', () => {
    const out = convertSet(set('x', '2026-12-01', 'a', 'dumbbell', 20, 10, { perSide: true, rir: 2 }), m('a'), '0292')
    expect(out.target).toEqual({ side: true, dbLoad: 'each' })
    expect(out.row.sides.L).toEqual({ w: 20, r: 10, done: true, rir: 2 })
    expect(out.row.sides.R).toEqual({ w: 20, r: 10, done: true, rir: 2 })
    expect(out.row).toMatchObject({ r: 20, w: 20, done: true, sid: 'x', rir: 2 })
  })

  it('refuses what it cannot read, without guessing', () => {
    expect(convertSet(set('x', '2026-12-01', 'a', 'total', 60, null), m('a'), '0025').pending).toBe('reps')
    expect(convertSet(set('x', '2026-12-01', 'a', 'total', 60, 8, { setType: 'other' }), m('a'), '0025').pending).toBe('set-type')
    expect(convertSet(set('x', '2026-12-01', 'a', 'weird', 60, 8), m('a'), '0025').pending).toBe('mode')
    expect(convertSet(set('x', '2026-12-01', 'a', 'total', null, 8), m('a'), '0025').pending).toBe('weight')
    expect(convertSet(set('x', '2026-12-01', 'a', 'total', 60, 1000), m('a'), '0025').pending).toBe('reps')
    expect(convertSet(set('x', '2026-12-01', 'a', 'body', null, 60), movement('a', 'a', { timed: true, perSide: true }), '0463').pending).toBe('timed-per-side')
  })
})

describe('migrateProfile', () => {
  const { state, report } = migrateProfile(backup, { profileId: 'p1', ...base, now: 1 })

  it('writes one workout per training day, entries in the order they were first done', () => {
    expect(state.workouts.map(w => w.d)).toEqual(['2026-12-01', '2026-12-02'])
    expect(state.workouts[0].entries.map(e => e.id)).toEqual(['0025', '0294'])
    expect(state.workouts[0].entries[0].sets.map(s => s.sid)).toEqual(['s1', 's2'])
    expect(state.workouts[1].entries.map(e => e.id)).toEqual(['0652', '0770', '0463', '0292'])
    expect(state.workouts[1].entries[2]).toMatchObject({ target: { mode: 'time', bodyweight: true } })
    expect(state.workouts[1].entries[2].sets[0]).toMatchObject({ sec: 60, w: 0, sid: 's6' })
    expect(state.workouts[1].entries[3]).toMatchObject({ target: { mode: 'reps', side: true, dbLoad: 'each' } })
    expect(state.workouts[1].entries[3].sets[0].sides.L).toMatchObject({ w: 20, r: 10 })
  })

  it('never writes another profile’s records', () => {
    expect(JSON.stringify(state)).not.toContain('s11')
    expect(JSON.stringify(state)).not.toContain('别人的计划')
    expect(report.source.sets).toBe(10)
  })

  it('keeps the id of every migrated set, and lists every record it did not write', () => {
    expect(report.migrated.sets).toBe(7)
    expect(report.checksums.setIds).toBe(checksum(['s1', 's2', 's3', 's4', 's5', 's6', 's7']))
    expect(reasons(report)).toEqual({ s8: 'unmapped-movement', s9: 'unmapped-movement', s10: 'mode' })
    expect(report.checksums.pendingSetIds).toBe(checksum(['s10', 's8', 's9']))
    // 计时行按 0 计；单侧行按两侧合计（20 次 × 20 kg）。
    expect(report.checksums.sumWR).toBe(60 * 8 + 40 * 10 + 12 * 12 + 0 * 8 + 70 * 5 + 20 * 20)
  })

  it('names the movements it could not map, with how many sets each holds', () => {
    expect(report.unmappedMovements).toEqual([
      { id: 'custom:1', name: '我自己建的动作', count: 1 },
      { id: 'equipment:eq-12', name: '器械动作', count: 1 },
    ])
  })

  it('records every conversion it made', () => {
    expect(report.conversions.map(c => c.id)).toEqual(['s3', 's5', 's7'])
  })

  it('takes body weight and body metrics, and says what it could not read', () => {
    expect(state.bodyweight).toEqual([{ d: '2026-12-01', w: 70.4, t: 0 }])
    expect(state.measurements.map(e => e.d)).toEqual(['2026-12-01', '2026-12-02'])
    expect(state.measurements[0]).toMatchObject({ bodyFat: 18.2, waist: 80, chest: null, hips: null })
    expect(state.measurements[0].other).toEqual([{ id: 'xm-skeletal-muscle', name: '骨骼肌量', value: 31.2, unit: 'kg' }])
    expect(state.measurements[1]).toMatchObject({ bodyFat: 18, chest: 100, hips: 95 })
    expect(state.customMeasurements).toEqual([{ id: 'xm-skeletal-muscle', name: '骨骼肌量', unit: 'kg', enabled: true }])
    expect(report.migrated).toMatchObject({ weighIns: 1, measurements: 2, metricValues: 6 })
    expect(report.metricPending).toEqual([{ id: 'body:p1:2026-12-03', day: '2026-12-03', fields: ['bodyFat', 'skeletalMuscle'] }])
  })

  it('turns custom plan days into routines and a week, and lists what it left out', () => {
    expect(state.routines.map(r => r.id)).toEqual(['mig-p1-plan-1', 'mig-p1-plan-2', 'mig-p1-plan-7'])
    expect(state.routines[0].name).toBe('上肢A：胸部＋背部')
    expect(state.routines[0].ex).toEqual([
      { id: '0025', sets: 3, mode: 'reps', reps: 12, repsMin: 8, subs: ['10671'] },
      { id: '0463', sets: 1, mode: 'time', sec: 45, bodyweight: true },
      // 备份里没有鸟狗式的 movement 行：按旧版内置定义（自重、单侧）还原，所以带 bodyweight。
      { id: '1241', sets: 2, mode: 'reps', reps: 20, side: true, bodyweight: true },
    ])
    expect(state.routines[2]).toEqual({ id: 'mig-p1-plan-7', name: '周日', ex: [{ id: '8375', sets: 3, mode: 'reps', reps: 12, repsMin: 10 }] })
    // 周一=1 … 周六=6、周日=0
    expect(state.week).toEqual({ 1: ['mig-p1-plan-1'], 0: ['mig-p1-plan-7'], 2: ['mig-p1-plan-2'] })
    expect(report.migrated.plan).toEqual({ days: 4, freeDays: 1, routines: 3, moves: 5 })
    expect(report.planPending).toEqual([
      { weekday: 1, id: 'custom:1', name: '我自己建的动作', reason: 'unmapped-move' },
      { weekday: 1, id: 'preset:dumbbell-curl', name: '哑铃弯举', reason: 'sets' },
    ])
    expect(report.planDroppedAlts).toEqual([])
  })

  it('says what it did not migrate, and never claims to be complete', () => {
    expect(report.notMigrated).toEqual({ bodyMetricRows: 1, planMoves: 2, planVersions: 1, sports: 1, activities: 1, correctionBackups: 1 })
    expect(report.version).toBe(MIGRATION_VERSION)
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

describe('migrateProfile — 健康记录', () => {
  const row = (over = {}) => ({
    values: { water: 1500, sleep: 7.5, energy: 2100, protein: 150, carb: 220, fat: 70, steps: 8200, ...over },
    meals: [{ id: 'm1' }], target: { energy: 2000 }, sleepDetails: { bed: '23:30', wake: '07:10', awake: 20 },
  })
  const withHealth = {
    ...backup,
    _manualHealth: {
      'manual:day:p1:2026-12-01': { seq: 1, payload: { profileId: 'p1', part: 'day', day: '2026-12-01', value: row() } },
      'manual:day:p1:2026-12-02': { seq: 1, payload: { profileId: 'p1', part: 'day', day: '2026-12-02', value: null } },
      'manual:profile:p1': { seq: 2, payload: { profileId: 'p1', part: 'profile', value: { goal: 'cut', height: 178, adult: true } } },
      'manual:library:p1': { seq: 1, payload: { profileId: 'p1', part: 'library', value: [{ name: '牛奶' }] } },
      'manual:day:p2:2026-12-01': { seq: 1, payload: { profileId: 'p2', part: 'day', day: '2026-12-01', value: row({ water: 9999 }) } },
    },
  }
  const healthExport = { version: 3, profileId: 'p1', profileName: '我', profile: { goal: 'maintain', height: 180 }, records: { '2026-12-01': row({ water: 111 }), '2026-12-03': row({ water: 500 }) }, library: [] }

  it('takes the account records of this profile and leaves the other profile alone', () => {
    const { state, report } = migrateProfile(withHealth, { profileId: 'p1', ...base, now: 1 })
    expect(Object.keys(state.healthDays).sort()).toEqual(['2026-12-01', '2026-12-02'])
    expect(state.healthDays['2026-12-01']).toMatchObject({ water: 1500, sleep: 7.5, sleepDetails: { bed: '23:30' }, _ts: 1 })
    expect(state.healthDays['2026-12-02']).toEqual({ gone: true, _ts: 1 })
    expect(state.healthGoal).toEqual({ type: 'cut', height: 178, adult: true })
    expect(report.source.manualHealth).toBe(5)
    expect(report.health).toEqual({ sources: ['manual'], days: 1, tombstones: 1, goal: true, pending: [], notMigrated: { mealDays: 1, mealItems: 1, auxFields: 1, library: 1, otherProfiles: 1 } })
  })

  it('lets the account records win and fills the rest from a local export', () => {
    const { state, report } = migrateProfile(withHealth, { profileId: 'p1', ...base, now: 1, healthExport })
    expect(Object.keys(state.healthDays).sort()).toEqual(['2026-12-01', '2026-12-02', '2026-12-03'])
    expect(state.healthDays['2026-12-01'].water).toBe(1500)
    expect(state.healthDays['2026-12-03'].water).toBe(500)
    expect(state.healthGoal).toEqual({ type: 'cut', height: 178, adult: true })
    expect(report.health.sources).toEqual(['manual', 'export'])
    expect(report.health.days).toBe(2)
    expect(report.health.tombstones).toBe(1)
  })

  it('writes no health fields at all when there is nothing to migrate', () => {
    const { state, report } = migrateProfile(backup, { profileId: 'p1', ...base, now: 1 })
    expect('healthDays' in state).toBe(false)
    expect('healthGoal' in state).toBe(false)
    expect(report.health).toBeNull()
    expect(report.source.manualHealth).toBe(0)
  })

  it('refuses a health export that belongs to another profile', () => {
    expect(() => migrateProfile(backup, { profileId: 'p1', ...base, healthExport: { ...healthExport, profileId: 'p2' } })).toThrow('profile-mismatch')
  })
})

describe('migrateProfile — 旧模板还原', () => {
  const at = Date.parse('2026-12-14T12:00:00')
  const only = (over = {}) => ({ _schemaVersion: 1, profiles: [{ id: 'p1', name: '何', planTemplate: 'he' }], movements: [], sets: [], ...over })

  it('只有旧模板、没有显式计划项的备份：按旧版规则还原周一、二、四、五的训练，周三与周末自由', () => {
    const { state, report } = migrateProfile(only(), { profileId: 'p1', now: at })
    expect(state.routines.map(r => r.name)).toEqual(['下肢A：臀腿＋核心', '上肢A：胸背', '下肢B：臀腿', '上肢B：胸背肩'])
    expect(state.week).toEqual({ 1: ['mig-p1-plan-1'], 2: ['mig-p1-plan-2'], 4: ['mig-p1-plan-4'], 5: ['mig-p1-plan-5'] })
    expect(report.planTemplate).toEqual({ key: 'he', source: 'planTemplate', confirmed: true, days: 7, freeDays: 3 })
    expect(report.planTemplatePending).toEqual([])
    expect(report.migrated.plan).toEqual({ days: 7, freeDays: 3, routines: 4, moves: 17 })
    // 周一：模板自己的下肢 A —— 常规动作 3 组，平板支撑 1 组计时。
    expect(state.routines[0].ex).toEqual([
      { id: '8375', sets: 3, mode: 'reps', reps: 12, repsMin: 10 },
      { id: '0599', sets: 3, mode: 'reps', reps: 15, repsMin: 10 },
      { id: '2146', sets: 3, mode: 'reps', reps: 15, repsMin: 10, point: 'eq-16' },
      { id: '0605', sets: 3, mode: 'reps', reps: 15, repsMin: 12, point: 'eq-12' },
      { id: '0463', sets: 1, mode: 'time', sec: 45, bodyweight: true },
    ])
    // 周二：合练周 —— 带器械点位与替代动作。
    expect(state.routines[1].ex[0]).toEqual({ id: '0025', sets: 4, mode: 'reps', reps: 12, repsMin: 8, point: 'eq-29', subs: ['10671'] })
    expect(state.routines[2].ex.map(e => [e.id, e.sets, e.point])).toEqual([['5516', 4, 'eq-37'], ['0599', 4, 'eq-15'], ['2146', 4, 'eq-16'], ['0597', 3, 'eq-21']])
    expect(state.routines[3].ex.map(e => [e.id, e.sets, e.point])).toEqual([['0025', 4, 'eq-29'], ['0861', 4, 'eq-03b'], ['0584', 3, 'eq-06'], ['0602', 3, 'eq-05']])
    expect(report.planPending).toEqual([])
  })

  it('明确设置过的覆盖与休息日照旧：周三明确休息，周六改成训练', () => {
    const plans = [
      { id: 'pd-3', profileId: 'p1', entryType: 'planDay', weekday: 3, dayPlan: { title: '周三自由日', category: '休息', isFreeDay: true, moves: [] } },
      { id: 'pd-6', profileId: 'p1', entryType: 'planDay', weekday: 6, dayPlan: { title: '周六加练', category: '腿', isFreeDay: false, moves: [{ id: 'preset:leg-press', name: '倒蹬', target: '3 组 × 10–12 次' }] } },
    ]
    const { state, report } = migrateProfile(only({ plans }), { profileId: 'p1', now: at })
    expect(Object.keys(state.week).sort()).toEqual(['1', '2', '4', '5', '6'])
    expect(state.week[6]).toEqual(['mig-p1-plan-6'])
    expect(state.routines.find(r => r.id === 'mig-p1-plan-6').name).toBe('周六加练')
    // 周三（明确休息）与周日仍是自由日。
    expect(report.migrated.plan.freeDays).toBe(2)
  })

  it('模板认不出来：只迁显式保存过的计划日，预览里标待确认，不替训练人补模板', () => {
    const { state, report } = migrateProfile(only({ profiles: [{ id: 'p1', name: '我' }] }), { profileId: 'p1', now: at })
    expect(state.routines).toEqual([])
    expect(state.week).toEqual({})
    expect(report.planTemplate).toEqual({ key: null, source: null, confirmed: false, days: 0, freeDays: 0 })
    expect(report.planTemplatePending).toEqual([{ profileId: 'p1', name: '我', reason: 'template-unconfirmed' }])
  })

  it('训练记录带上是在哪台器械上做的（「上次重量」只认同一台器械）', () => {
    const sets = [set('t1', '2026-12-01', 'preset:seated-leg-curl', 'total', 40, 12, { equipmentId: 'eq-15' })]
    const { state } = migrateProfile(only({ sets }), { profileId: 'p1', now: at })
    expect(state.workouts[0].entries[0]).toMatchObject({ id: '0599', target: { mode: 'reps', point: 'eq-15' } })
  })
})
