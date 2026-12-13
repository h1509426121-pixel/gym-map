// 这台设备上的旧版数据：只读地找出来、认得出是训练记录、交给迁移用；从不写、不删旧键。
import { describe, expect, it } from 'vitest'
import { findLegacyTraining, isLegacyTraining, legacyBackup, legacyCounts, legacyHasRecords } from './easy-legacy-device.js'

const memoryStorage = entries => {
  const map = new Map(Object.entries(entries))
  return {
    get length() { return map.size },
    key: i => [...map.keys()][i] ?? null,
    getItem: k => (map.has(k) ? map.get(k) : null),
    setItem: () => { throw new Error('只读：测试里不允许写旧键') },
    removeItem: () => { throw new Error('只读：测试里不允许删旧键') },
  }
}

const legacy = {
  _schemaVersion: 1,
  profiles: [{ id: 'p1', name: '我' }],
  movements: [{ id: 'preset:barbell-bench-press', name: '平板杠铃卧推' }],
  sets: [
    { id: 's1', profileId: 'p1', day: '2026-12-10', movementId: 'preset:barbell-bench-press', mode: 'total', weight: 60, reps: 8, setType: 'work' },
    { id: 's2', profileId: 'p1', day: '2026-12-10', movementId: 'preset:barbell-bench-press', mode: 'total', weight: 60, reps: 8, setType: 'work' },
  ],
  activities: [], sports: [], bodyStats: [{ id: 'body:p1:2026-12-10', profileId: 'p1', day: '2026-12-10', weight: 70.4 }], plans: [], correctionBackups: [],
}

describe('旧版本机数据', () => {
  it('认得出训练记录，并数清有什么', () => {
    expect(isLegacyTraining(legacy)).toBe(true)
    expect(legacyCounts(legacy)).toMatchObject({ profiles: 1, sets: 2, bodyStats: 1 })
    expect(legacyHasRecords(legacy)).toBe(true)
  })

  it('空壳与读不懂的东西都不算', () => {
    expect(isLegacyTraining({ profiles: [], movements: [], sets: [] })).toBe(true)
    expect(legacyHasRecords({ profiles: [], movements: [], sets: [], activities: [], sports: [], bodyStats: [], plans: [] })).toBe(false)
    expect(isLegacyTraining({ profiles: 'x' })).toBe(false)
    expect(isLegacyTraining(null)).toBe(false)
    expect(isLegacyTraining({ ...legacy, _schemaVersion: 2 })).toBe(false)
  })

  it('只找当前本机或本人档案的缓存，等待确认时不读', () => {
    const storage = memoryStorage({
      'gym-map-training-v1': JSON.stringify(legacy),
      'easy-pro-account-scope:u1:gym-map-training-v1': JSON.stringify(legacy),
      'gym-map-health-local-v1': '{"version":3}',
      'gym_state_v1': '{"workouts":[]}',
    })
    const found = findLegacyTraining(storage)
    expect(found.map(f => f.key)).toEqual(['gym-map-training-v1'])
    expect(found[0].scoped).toBe(false)
    expect(findLegacyTraining(storage, { owner: 'u1', profileId: 'p1' }).map(f => f.key)).toEqual(['easy-pro-account-scope:u1:gym-map-training-v1'])
    expect(findLegacyTraining(storage, { owner: 'u2', profileId: 'p1' })).toEqual([])
    expect(findLegacyTraining(storage, { owner: 'u1', profileId: 'p2' })).toEqual([])
    expect(findLegacyTraining(storage, { pending: true })).toEqual([])
  })

  it('坏掉的 JSON 不报错，只是不算', () => {
    expect(findLegacyTraining(memoryStorage({ 'gym-map-training-v1': '{oops' }))).toEqual([])
  })

  it('交给迁移的备份形状与旧版导出文件一致，缺省补齐但不改动记录', () => {
    const backup = legacyBackup(legacy)
    expect(backup._schemaVersion).toBe(1)
    expect(backup.sets).toBe(legacy.sets)
    expect(backup.bodyStats).toBe(legacy.bodyStats)
    expect(backup.correctionBackups).toEqual([])
    expect(legacyBackup({ profiles: [] })).toBe(null)
  })
})
