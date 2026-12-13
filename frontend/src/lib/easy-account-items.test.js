import { describe, it, expect } from 'vitest'
import { pullAllItems, buildLegacyBackup, migrateAccountRows, validRow } from './easy-account-items.js'

const row = (kind, item_id, payload, seq, deleted = false) => ({ kind, item_id, payload: deleted ? {} : payload, deleted, seq })

describe('读取账户里的全部记录', () => {
  it('分页读完，每页最多 100 条，序号必须递增', async () => {
    const pages = [
      { owner_id: 'u1', server_seq: 2, has_more: true, items: [row('set', 's1', { id: 's1', profileId: 'p1' }, 1), row('set', 's2', { id: 's2', profileId: 'p1' }, 2)] },
      { owner_id: 'u1', server_seq: 3, has_more: false, items: [row('profile', 'p1', { id: 'p1' }, 3)] },
    ]
    const seen = []
    const rpc = async (name, params) => { seen.push([name, params]); return pages.shift() }
    const out = await pullAllItems(rpc, 'u1')
    expect(out.rows.map(r => r.item_id)).toEqual(['s1', 's2', 'p1'])
    expect(out.serverSeq).toBe(3)
    expect(seen).toEqual([['easy_v2_pull', { p_since: 0, p_limit: 100 }], ['easy_v2_pull', { p_since: 2, p_limit: 100 }]])
  })

  it('归属不是自己的账户、形状不对、序号不递增都拒绝', async () => {
    await expect(pullAllItems(async () => ({ owner_id: 'other', server_seq: 0, has_more: false, items: [] }), 'u1')).rejects.toThrow('云端返回的数据格式有误。')
    await expect(pullAllItems(async () => ({ owner_id: 'u1', server_seq: 1, has_more: false, items: [row('set', 's1', { id: 's1' }, 1), row('set', 's2', { id: 's2' }, 1)] }), 'u1')).rejects.toThrow('云端返回的数据格式有误。')
    await expect(pullAllItems(async () => ({ owner_id: 'u1', server_seq: 1, has_more: false, items: [{ kind: 'unknown', item_id: 'x', payload: {}, deleted: false, seq: 1 }] }), 'u1')).rejects.toThrow('云端返回的数据格式有误。')
    expect(validRow({ kind: 'set', item_id: 's', payload: { id: 's' }, deleted: false, seq: 1 })).toBe(true)
    expect(validRow({ kind: 'set', item_id: 's', payload: null, deleted: false, seq: 1 })).toBe(false)
  })

  it('墓碑原样带回来（只记删除，不带内容）', async () => {
    const out = await pullAllItems(async () => ({ owner_id: 'u1', server_seq: 1, has_more: false, items: [{ kind: 'set', item_id: 's1', payload: { id: 's1' }, deleted: true, seq: 1 }] }), 'u1')
    expect(out.rows[0]).toEqual({ kind: 'set', item_id: 's1', payload: {}, deleted: true, seq: 1 })
  })
})

describe('账户记录 → 旧版备份的形状', () => {
  const rows = [
    row('profile', 'p1', { id: 'p1', name: '何' }, 1),
    row('movement', 'm1', { id: 'm1', name: '杠铃卧推' }, 2),
    row('set', 's1', { id: 's1', profileId: 'p1', day: '2026-12-01', movementId: 'm1', mode: 'total', weight: 60, reps: 8 }, 3),
    row('activity', 'body:p1:2026-12-01', { profileId: 'p1', day: '2026-12-01', weight: 70, entryType: 'body' }, 4),
    row('activity', 'plan:p1', { id: 'plan-1', profileId: 'p1', entryType: 'plan' }, 5),
    row('activity', 'sport:sp1', { id: 'sp1', profileId: 'p1', entryType: 'sport' }, 6),
    row('activity', 'act-1', { id: 'act-1', profileId: 'p1' }, 7),
    row('health', 'manual:day:p1:2026-12-01', { part: 'day', day: '2026-12-01', value: { water: 500 } }, 8),
    row('measurement', 'me1', { profileId: 'p1' }, 9),
    row('backup', 'bk1', { profileId: 'p1' }, 10),
    row('set', 's2', { id: 's2' }, 11, true),
  ]
  const { backup, counts } = buildLegacyBackup(rows)

  it('每一类都落到旧版备份对应的位置', () => {
    expect(backup.profiles.map(p => p.id)).toEqual(['p1'])
    expect(backup.movements.map(m => m.id)).toEqual(['m1'])
    expect(backup.sets.map(s => s.id)).toEqual(['s1'])
    expect(backup.bodyStats).toHaveLength(1)
    expect(backup.plans).toHaveLength(1)
    expect(backup.sports).toHaveLength(1)
    expect(backup.activities).toHaveLength(1)
    expect(Object.keys(backup._manualHealth)).toEqual(['manual:day:p1:2026-12-01'])
  })
  it('条数如实数出来，墓碑单独计', () => {
    expect(counts).toMatchObject({ profiles: 1, movements: 1, sets: 1, bodyStats: 1, plans: 1, sports: 1, activities: 1, manualHealth: 1, measurements: 1, backups: 1, tombstones: 1 })
  })
})

describe('账户记录 → Easy Pro 状态', () => {
  const rows = [
    row('profile', 'p1', { id: 'p1', name: '何' }, 1),
    row('movement', 'm-unknown', { id: 'm-unknown', name: '这台器械只有我知道' }, 2),
    row('set', 's1', { id: 's1', profileId: 'p1', day: '2026-12-01', movementId: 'm-unknown', mode: 'total', weight: 60, reps: 8 }, 3),
  ]

  it('一个账户一个档案：用账户自己的档案 id 迁移', () => {
    const out = migrateAccountRows(rows, { profileId: 'p1', now: 1 })
    expect(out.profileId).toBe('p1')
    expect(out.state).toBeTruthy()
    expect(out.counts.sets).toBe(1)
    expect(out.report.complete).toBe(false)
    // 没能对应到动作库的记录进报告，不写进状态、也不丢。
    expect(out.report.pending.some(p => p.id === 's1' && p.reason === 'unmapped-movement')).toBe(true)
  })

  it('没有档案、或者有多个档案又认不出是哪个：都不猜', () => {
    expect(migrateAccountRows([], {}).report.reason).toBe('no-profile')
    const two = [...rows, row('profile', 'p2', { id: 'p2', name: '玉' }, 4)]
    const out = migrateAccountRows(two, { profileId: 'p3' })
    expect(out.state).toBe(null)
    expect(out.report.reason).toBe('ambiguous-profile')
  })

  it('账户没有 legacy_profile_id 且恰好一个档案时，用那一个', () => {
    const out = migrateAccountRows(rows, { profileId: null })
    expect(out.profileId).toBe('p1')
    expect(out.state).toBeTruthy()
  })

  // 真实账户里只有自定义动作的 movement 行：预置动作与器械动作是旧版应用内置的，不进账户表。
  // 没有这一条，账户里全部训练记录都会落到「没能对应到动作库」，登录后训练历史是空的。
  it('账户表没有 movement 行时，预置动作与器械动作按旧版内置定义迁移', () => {
    const real = [
      row('profile', 'p1', { id: 'p1', name: '何' }, 1),
      row('set', 's1', { id: 's1', profileId: 'p1', day: '2026-12-01', movementId: 'preset:bench-press', mode: 'total', weight: 60, reps: 8, setType: 'work' }, 2),
      row('set', 's2', { id: 's2', profileId: 'p1', day: '2026-12-01', movementId: 'preset:plank', mode: 'body', weight: null, reps: 60, setType: 'work' }, 3),
      row('set', 's3', { id: 's3', profileId: 'p1', day: '2026-12-02', movementId: 'preset:dumbbell-row', mode: 'dumbbell', weight: 12, reps: 10, setType: 'work' }, 4),
    ]
    const out = migrateAccountRows(real, { profileId: 'p1', now: 1 })
    expect(out.report.pending).toEqual([])
    expect(out.report.migrated.sets).toBe(3)
    expect(out.state.workouts).toHaveLength(2)
    expect(out.state.workouts[0].entries[0].sets[0]).toMatchObject({ w: 60, r: 8, sid: 's1' })
    // 计时动作：旧版 reps 是秒数。
    expect(out.state.workouts[0].entries[1].sets[0]).toMatchObject({ sec: 60, sid: 's2' })
    // 单侧动作：旧版 reps 是每侧次数，写成两侧各一条。
    expect(out.state.workouts[1].entries[0].sets[0].sides.L).toMatchObject({ w: 12, r: 10 })
  })

  it('换算不了的不猜：每侧挂片没有杠铃重量、认不出的自定义动作照旧进报告', () => {
    const real = [
      row('profile', 'p1', { id: 'p1', name: '何' }, 1),
      row('set', 's1', { id: 's1', profileId: 'p1', day: '2026-12-01', movementId: 'preset:smith-squat', mode: 'plates', weight: 20, reps: 8, setType: 'work' }, 2),
      row('set', 's2', { id: 's2', profileId: 'p1', day: '2026-12-01', movementId: 'custom-1', mode: 'total', weight: 40, reps: 10, setType: 'work' }, 3),
    ]
    const out = migrateAccountRows(real, { profileId: 'p1', now: 1 })
    expect(out.report.pending.map(p => p.reason)).toEqual(['plates-no-bar', 'unmapped-movement'])
    expect(out.state.workouts).toEqual([])
    // 给了杠铃重量就能换算。
    const withBar = migrateAccountRows(real, { profileId: 'p1', barWeights: { '*': 20 }, now: 1 })
    expect(withBar.report.pending.map(p => p.reason)).toEqual(['unmapped-movement'])
    expect(withBar.state.workouts[0].entries[0].sets[0]).toMatchObject({ w: 60, r: 8 })
  })
})
