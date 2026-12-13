import { describe, it, expect } from 'vitest'
import { listLegacyTraining, readLegacyHealth, listLegacyHealth, LEGACY_TRAINING_KEY, LEGACY_SCOPE_PREFIX, LEGACY_HEALTH_KEY } from './easy-legacy-device.js'

const memoryStorage = values => {
  const map = new Map(Object.entries(values))
  return {
    get length() { return map.size },
    key: i => [...map.keys()][i] ?? null,
    getItem: k => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)) },
    removeItem: k => { map.delete(k) },
    _map: map,
  }
}

const training = (over = {}) => JSON.stringify({
  profiles: [{ id: 'p1', name: '何' }],
  movements: [{ id: 'preset:bench-press', name: '平板杠铃卧推' }],
  sets: [{ id: 's1', profileId: 'p1', day: '2026-12-01', movementId: 'preset:bench-press' }],
  bodyStats: [{ id: 'b1', profileId: 'p1', day: '2026-12-01', weight: 70 }],
  plans: [{ id: 'plan:p1', profileId: 'p1', days: {} }],
  ...over,
})

describe('这台设备上的旧版训练数据', () => {
  it('本机一份、每个账户各一份，都原样读出来', () => {
    const storage = memoryStorage({
      [LEGACY_TRAINING_KEY]: training(),
      [LEGACY_SCOPE_PREFIX + 'owner-1:' + LEGACY_TRAINING_KEY]: training({ sets: [{ id: 's2', profileId: 'p1', day: '2026-12-02', movementId: 'preset:plank' }] }),
      'easy_account_state_v1:owner-1': '{"workouts":[]}',
      'gym-map-training-v2': '{"profiles":[]}',
    })
    const out = listLegacyTraining(storage)
    expect(out.map(s => s.owner)).toEqual([null, 'owner-1'])
    expect(out[0].counts).toMatchObject({ profiles: 1, movements: 1, sets: 1, bodyStats: 1, plans: 1 })
    expect(out[0].profiles).toEqual([{ id: 'p1', name: '何' }])
    expect(out[1].counts.sets).toBe(1)
    expect(out[1].data.sets[0].movementId).toBe('preset:plank')
  })

  it('不是旧版训练状态的键不当成数据源', () => {
    expect(listLegacyTraining(memoryStorage({ [LEGACY_TRAINING_KEY]: '{"profiles":{}}' }))).toEqual([])
    expect(listLegacyTraining(memoryStorage({}))).toEqual([])
  })
})

describe('这台设备上的旧版健康记录', () => {
  const storage = memoryStorage({
    [LEGACY_HEALTH_KEY]: JSON.stringify({ p1: { profile: { kcal: 2000 }, records: { '2026-12-01': { water: 500 } } } }),
    [LEGACY_HEALTH_KEY + ':day:p1:2026-12-02']: JSON.stringify({ water: 800 }),
    [LEGACY_HEALTH_KEY + ':day:p1:2026-12-01']: 'null',
    [LEGACY_HEALTH_KEY + ':profile:' + encodeURIComponent('p1')]: JSON.stringify({ kcal: 2200 }),
    [LEGACY_HEALTH_KEY + ':day:p2:2026-12-03']: JSON.stringify({ water: 300 }),
  })

  it('整份与逐条的键合并，逐条覆盖整份；删掉的那天不出现', () => {
    const out = readLegacyHealth(storage, { profileId: 'p1' })
    expect(out.version).toBe(3)
    expect(out.profileId).toBe('p1')
    expect(out.records).toEqual({ '2026-12-02': { water: 800 } })
    expect(out.profile).toEqual({ kcal: 2200 })
  })

  it('别的训练人读不到；清单按训练人列出', () => {
    expect(readLegacyHealth(storage, { profileId: 'p9' })).toBe(null)
    expect(listLegacyHealth(storage)).toEqual([
      { baseKey: LEGACY_HEALTH_KEY, profileId: 'p1', days: 1, hasGoal: true },
      { baseKey: LEGACY_HEALTH_KEY, profileId: 'p2', days: 1, hasGoal: false },
    ])
  })

  it('没有旧版健康记录时返回空清单', () => {
    expect(listLegacyHealth(memoryStorage({}))).toEqual([])
    expect(readLegacyHealth(memoryStorage({}), { profileId: 'p1' })).toBe(null)
  })
})
