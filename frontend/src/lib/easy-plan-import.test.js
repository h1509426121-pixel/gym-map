import { describe, it, expect } from 'vitest'
import { parsePlan } from './plan-share.js'
import { prescription, planPreview, replacePlan, restorePlanBackup, planBackupsOf, PLAN_BACKUP_MAX } from './easy-plan-import.js'

// 计划导入的两种真实操作：新增（上游 mergePlan，不在本文件）与替换（replacePlan）。
// 替换必须可逆、不写训练记录、同名计划沿用原 id。

const ex = (over = {}) => ({ id: '0025', sets: 3, reps: 5, weight: 60, mode: 'reps', ...over })
const bundle = (over = {}) => ({
  name: '推拉腿', unit: 'kg',
  routines: [
    { id: 'r-push', name: '推', ex: [ex(), ex({ id: '0027', sets: 4, reps: 8, weight: 40 })] },
    { id: 'r-legs', name: '腿', ex: [ex({ id: '0770', sets: 5, reps: 5, weight: 80 })] },
  ],
  week: { 1: ['r-push'], 4: ['r-legs'] },
  customEx: [], dropped: 0, droppedList: [], programmes: [],
  ...over,
})

const state = (over = {}) => ({
  unit: 'kg',
  routines: [
    { id: 'old-push', name: '推', ex: [{ id: '0025', sets: 3, reps: 5, weight: 55 }] },
    { id: 'old-pull', name: '拉', ex: [{ id: '0150', sets: 3, reps: 10, weight: 50 }] },
  ],
  week: { 2: ['old-pull'] },
  dayPlan: { '2026-12-20': 'old-pull', '2026-12-21': 'rest' },
  rotation: { id: 'rot1', label: '推/拉', sequence: ['old-push', 'rest', 'old-pull'] },
  queue: { ids: ['old-pull'], since: 1700000000000, startsOn: '2026-12-01', label: 'W1' },
  programmes: { p1: { id: 'p1', name: '旧周期', days: { 1: ['old-pull'] } } },
  programme: { id: 'p1', startedOn: '2026-12-01', cycle: 1 },
  customEx: [],
  workouts: [{ id: 'w1', d: '2026-12-10', routineIds: ['old-pull'], entries: [] }],
  ...over,
})

describe('prescription', () => {
  it('reads reps, time, distance and cardio, with the rest', () => {
    expect(prescription({ sets: 3, reps: 5, weight: 60, mode: 'reps' })).toBe('3 组 × 5 次 · 60 kg')
    expect(prescription({ sets: 3, reps: 5, weight: 0, mode: 'reps', restSec: 90 })).toBe('3 组 × 5 次 · 休息 90 秒')
    expect(prescription({ sets: 2, sec: 45, mode: 'time' })).toBe('2 组 × 45 秒')
    expect(prescription({ sets: 1, m: 20, mode: 'distance' })).toBe('1 组 × 20 米')
    expect(prescription({ sets: 1, min: 20, mode: 'cardio' })).toBe('1 组 · 20 分钟')
    expect(prescription({ sets: 3, reps: 5, mode: 'reps', restOff: true })).toBe('3 组 × 5 次 · 不计时')
  })
})

describe('planPreview', () => {
  it('lists every routine with its days and every exercise with its prescription', () => {
    const p = planPreview(bundle(), { nameOf: id => `动作 ${id}` })
    expect(p.name).toBe('推拉腿')
    expect(p.routines).toHaveLength(2)
    expect(p.routines[0]).toMatchObject({ name: '推', days: [1] })
    expect(p.routines[0].exercises.map(e => e.name)).toEqual(['动作 0025', '动作 0027'])
    expect(p.routines[0].exercises[0].text).toBe('3 组 × 5 次 · 60 kg')
    expect(p.routines[1].days).toEqual([4])
    expect(p.exerciseCount).toBe(3)
    expect(p.scheduledDays).toBe(2)
  })

  it('names the exercises the file could not resolve, and the programmes', () => {
    const p = planPreview(bundle({ dropped: 1, droppedList: [{ id: 'zzz', name: ' mystery ', routine: '推' }], programmes: [{ name: '周期 A' }] }))
    expect(p.dropped).toEqual([{ id: 'zzz', name: ' mystery ', routine: '推' }])
    expect(p.programmes).toEqual(['周期 A'])
  })

  it('parsePlan hands the dropped exercises over, not just their number', () => {
    const file = { opengym_plan: 1, unit: 'kg', routines: [{ name: '推', ex: [{ id: '0025', sets: 3, reps: 5 }, { id: 'not-a-real-exercise', n: '神秘动作', sets: 3, reps: 5 }] }] }
    const parsed = parsePlan(JSON.stringify(file), 'kg')
    expect(parsed.dropped).toBe(1)
    expect(parsed.droppedList).toEqual([{ id: 'not-a-real-exercise', name: '神秘动作', routine: '推' }])
  })
})

describe('replacePlan', () => {
  it('replaces the plan and keeps the id of a routine you already had by that name', () => {
    const s = state()
    const out = replacePlan(s, bundle(), { now: 1000 })
    expect(s.routines.map(r => r.name)).toEqual(['推', '腿'])
    expect(s.routines[0].id).toBe('old-push')          // 同名沿用原 id：进阶历史不断
    expect(out.kept).toEqual(['old-push'])
    expect(out.removed).toEqual(['old-pull'])
    expect(s.routines[0].ex[0]).toMatchObject({ id: '0025', weight: 60 })
    expect(s.routines[1].id).not.toBe('old-push')
  })

  it('takes the week from the file, drops overrides and pointers to routines that are gone', () => {
    const s = state()
    replacePlan(s, bundle(), { now: 1000 })
    expect(s.week).toEqual({ 1: [s.routines[0].id], 4: [s.routines[1].id] })
    expect(s.dayPlan).toEqual({ '2026-12-21': 'rest' })   // 指向已删除计划的临时指定清掉，休息日保留
    expect(s.rotation.sequence).toEqual(['old-push', 'rest'])  // 轮换按名字接上还在的，接不上的去掉
    expect(s.queue).toBeNull()                            // 浮动周不再成立
    expect(s.programmes).toEqual({})                      // 旧周期排的计划都没了
    expect(s.programme).toBeNull()
  })

  it('never touches the training history', () => {
    const s = state()
    const before = JSON.stringify(s.workouts)
    replacePlan(s, bundle(), { now: 1000 })
    expect(JSON.stringify(s.workouts)).toBe(before)
    restorePlanBackup(s, 'x')
    expect(JSON.stringify(s.workouts)).toBe(before)
  })

  it('can be undone whole', () => {
    const s = state()
    const before = JSON.stringify({ routines: s.routines, week: s.week, dayPlan: s.dayPlan, rotation: s.rotation, queue: s.queue, programmes: s.programmes, programme: s.programme })
    const out = replacePlan(s, bundle(), { now: 1000 })
    expect(JSON.stringify({ routines: s.routines, week: s.week, dayPlan: s.dayPlan, rotation: s.rotation, queue: s.queue, programmes: s.programmes, programme: s.programme })).not.toBe(before)
    expect(restorePlanBackup(s, out.backupId)).toBe(true)
    expect(JSON.stringify({ routines: s.routines, week: s.week, dayPlan: s.dayPlan, rotation: s.rotation, queue: s.queue, programmes: s.programmes, programme: s.programme })).toBe(before)
    expect(restorePlanBackup(s, out.backupId)).toBe(false)
  })

  it('keeps a custom exercise you already have, and adds one you do not', () => {
    const s = state({ customEx: [{ id: 'c1', n: '我的动作', bp: 'chest' }] })
    const b = bundle({ customEx: [{ id: 'x1', n: '我的动作', bp: 'chest' }, { id: 'x2', n: '新动作', bp: 'back' }], routines: [{ id: 'r1', name: '推', ex: [{ id: 'x1', sets: 3, reps: 5 }, { id: 'x2', sets: 3, reps: 5 }] }] })
    replacePlan(s, b, { now: 1000 })
    expect(s.customEx.map(c => c.n)).toEqual(['我的动作', '新动作'])
    expect(s.routines[0].ex.map(e => e.id)).toEqual(['c1', s.customEx[1].id])
  })

  it('keeps only the newest backups', () => {
    const s = state()
    for (let i = 0; i < PLAN_BACKUP_MAX + 3; i++) replacePlan(s, bundle(), { now: 1000 + i })
    const list = planBackupsOf(s)
    expect(list).toHaveLength(PLAN_BACKUP_MAX)
    expect(list[0].at).toBe(1000 + PLAN_BACKUP_MAX + 2)
  })

  it('reads no backups from a state that never had any', () => {
    expect(planBackupsOf({})).toEqual([])
    expect(planBackupsOf(null)).toEqual([])
  })
})
