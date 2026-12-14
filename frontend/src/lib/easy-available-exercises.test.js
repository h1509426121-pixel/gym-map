import { beforeEach, describe, expect, it } from 'vitest'
import { availableExercises, availableIdsOf, isAvailable, isKept, keptIds, linkedIdsOf, setKept } from './easy-available-exercises.js'
import { ACTIVE_MAP_KEY, activeMapIdOf, readActiveMapId, writeActiveMapId } from './easy-venue-active.js'

// 可用动作清单：当前场馆已启用器材明确关联的动作 + 手动保留的动作，按动作 id 去重；
// 切换场馆或停用器材后重新计算。器材类型相同、练过一次、收藏过、放进过计划都不算。

const EX = [{ id: 'a', n: '卧推' }, { id: 'b', n: '深蹲' }, { id: 'c', n: '划船' }, { id: 'd', n: '卷腹' }, { id: 'e', n: '硬拉' }]
const map = (name, items) => ({ v: 1, name, basemap: { kind: 'none', w: 1000, h: 1400 }, items })
const S = over => ({ gymMaps: {}, workouts: [], routines: [], favEx: [], ...over })
const ids = st => availableExercises(st, { all: EX }).map(e => e.id)
const PRESS = { id: 'eq-1', label: '推胸机', exIds: ['a'] }

const store = new Map()
beforeEach(() => {
  store.clear()
  globalThis.localStorage = {
    getItem: k => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => { store.set(k, String(v)) },
    removeItem: k => { store.delete(k) },
  }
})

describe('当前场馆', () => {
  it('记着的场馆还在就用它，否则是第一个；一个都没有就是 null', () => {
    expect(activeMapIdOf(S({}))).toBe(null)
    const st = S({ gymMaps: { v1: map('二楼', []), v2: map('三楼', []) } })
    expect(activeMapIdOf(st)).toBe('v1')
    writeActiveMapId('v2')
    expect(readActiveMapId()).toBe('v2')
    expect(activeMapIdOf(st)).toBe('v2')
    writeActiveMapId('gone')
    expect(activeMapIdOf(st)).toBe('v1')
    writeActiveMapId(null)
    expect(store.has(ACTIVE_MAP_KEY)).toBe(false)
  })
})

describe('可用动作清单', () => {
  it('只列已启用器材明确关联的动作，按动作 id 去重', () => {
    const st = S({ gymMaps: { v1: map('二楼', [
      { id: 'eq-1', label: '推胸机', exIds: ['a', 'b'] },
      { id: 'eq-2', label: '高位下拉', exIds: ['a'] },
      { id: 'eq-3', label: '停用的', off: true, exIds: ['c'] },
    ]) } })
    expect(ids(st)).toEqual(['a', 'b'])
    expect([...linkedIdsOf(st)].sort()).toEqual(['a', 'b'])
    expect(isAvailable(st, 'c')).toBe(false)
  })

  it('手动保留的动作也在清单里', () => {
    const st = S({ gymMaps: { v1: map('二楼', [PRESS]) }, exKeep: { d: true } })
    expect(ids(st)).toEqual(['a', 'd'])
    expect(isKept(st, 'd')).toBe(true)
    expect(keptIds(st)).toEqual(['d'])
    expect([...availableIdsOf(st)].sort()).toEqual(['a', 'd'])
  })

  it('切换场馆后重新计算', () => {
    const st = S({ gymMaps: {
      v1: map('二楼', [PRESS]),
      v2: map('三楼', [{ id: 'eq-9', label: '划船机', exIds: ['c'] }]),
    } })
    expect(ids(st)).toEqual(['a'])
    writeActiveMapId('v2')
    expect(ids(st)).toEqual(['c'])
  })

  it('停用器材后重新计算：它的动作不再可用，手动保留的不受影响', () => {
    const on = S({ gymMaps: { v1: map('二楼', [PRESS]) }, exKeep: { d: true } })
    const off = S({ gymMaps: { v1: map('二楼', [{ ...PRESS, off: true }]) }, exKeep: { d: true } })
    expect(ids(on)).toEqual(['a', 'd'])
    expect(ids(off)).toEqual(['d'])
  })

  it('器材类型相同、练过一次、收藏过、放进过计划，都不会自动进清单', () => {
    const st = S({
      gymMaps: { v1: map('二楼', [PRESS]) },
      workouts: [{ id: 'w1', d: '2026-12-10', entries: [{ id: 'b', sets: [{ w: 60, r: 8, done: true }] }] }],
      favEx: ['c'],
      routines: [{ id: 'r1', name: '推', ex: [{ id: 'd' }] }],
      equipProfiles: [{ id: 'eq', name: '家', equipment: ['barbell', 'dumbbell'], accV: 3 }],
      activeEquipId: 'eq',
      equipFilterOn: true,
    })
    expect(ids(st)).toEqual(['a'])
  })

  it('没有场馆地图、也没有手动保留时是空清单，不拿全部动作冒充', () => {
    expect(ids(S({}))).toEqual([])
    expect(ids(S({ gymMaps: { v1: map('空场馆', []) } }))).toEqual([])
  })

  it('setKept 在状态草稿里标记与取消', () => {
    const st = S({})
    expect(setKept(st, 'e', true)).toBe(true)
    expect(st.exKeep).toEqual({ e: true })
    expect(setKept(st, 'e', false)).toBe(false)
    expect(st.exKeep).toEqual({})
  })
})
