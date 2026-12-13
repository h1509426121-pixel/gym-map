import { beforeAll, describe, expect, it } from 'vitest'
import { exerciseList, frequentExercises, homeSections, rowName, rowSub } from './easy-exercise-list.js'
import { _setLangState } from './i18n-core.js'
import zh from '../locales/zh.js'

// 选择器的分段与清单：只列用得上的动作（地图关联、练过、计划里、自己建的），
// 按用途分段，不铺开整个动作库；动作对应的器械来自器械地图本身（不改地图、不猜）。

const EX = [
  { id: 'a', n: '卧推', bp: 'chest', tg: 'chest', eq: 'barbell', cat: 'strength' },
  { id: 'b', n: '深蹲', bp: 'upper legs', tg: 'quadriceps', eq: 'barbell', cat: 'strength' },
  { id: 'c', n: '划船', bp: 'back', tg: 'lats', eq: 'cable', cat: 'strength' },
  { id: 'd', n: '卷腹', bp: 'waist', tg: 'abs', eq: 'body weight', cat: 'strength' },
  { id: 'e', n: '硬拉', bp: 'back', tg: 'lower-back', eq: 'barbell', cat: 'strength' },
  { id: 'f', n: '推举', bp: 'shoulders', tg: 'deltoids', eq: 'dumbbell', cat: 'strength' },
  { id: 'g', n: '飞鸟', bp: 'chest', tg: 'chest', eq: 'dumbbell', cat: 'strength' },
]
const now = Date.parse('2026-12-14T12:00:00')
const daysAgo = n => new Date(now - n * 864e5).toISOString().slice(0, 10)
const S = over => ({ workouts: [], routines: [], favEx: [], customEx: [], gymMaps: {}, active: null, ...over })
const workout = (d, ids) => ({ id: 'w' + d + ids.join(''), d, entries: ids.map(id => ({ id, sets: [{ w: 1, r: 1, done: true }] })) })

describe('选择器的分段', () => {
  it('没有任何记录时是空的：不拿推荐冒充，也不铺开整个动作库', () => {
    expect(homeSections(S({}), { all: EX, now })).toEqual([])
    expect(exerciseList(S({}), { all: EX, now })).toEqual([])
  })

  it('最近使用、常用动作、计划里的动作各自成段，同一个动作不会重复出现', () => {
    const st = S({
      workouts: [workout(daysAgo(2), ['a']), workout(daysAgo(40), ['b']), workout(daysAgo(41), ['b'])],
      routines: [{ id: 'r1', name: '推', ex: [{ id: 'c' }] }],
    })
    const secs = homeSections(st, { all: EX, now, planIds: ['c'] })
    expect(secs.map(s => s.key)).toEqual(['recent', 'frequent', 'plan'])
    expect(secs[0].items.map(e => e.id)).toEqual(['a'])
    expect(secs[1].items.map(e => e.id)).toEqual(['b'])
    expect(secs[2].items.map(e => e.id)).toEqual(['c'])
    const ids = secs.flatMap(s => s.items.map(e => e.id))
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('前三段每段最多 limit 条', () => {
    const st = S({ workouts: ['a', 'b', 'c', 'd', 'e'].map((id, i) => workout(daysAgo(i + 1), [id])) })
    for (const sec of homeSections(st, { all: EX, now, limit: 2 })) expect(sec.items.length).toBeLessThanOrEqual(2)
  })

  it('计划那一段用调用方给的那一天的动作（没有给才退回全部模板）', () => {
    const st = S({ routines: [{ id: 'r1', name: '推', ex: [{ id: 'a' }, { id: 'b' }] }] })
    expect(homeSections(st, { all: EX, now, planIds: ['b'] }).find(s => s.key === 'plan').items.map(e => e.id)).toEqual(['b'])
    expect(homeSections(st, { all: EX, now }).find(s => s.key === 'plan').items.map(e => e.id).sort()).toEqual(['a', 'b'])
  })

  it('器械地图上的动作按器械分段：上面已经出现过的动作不再重复，不可用或没有动作的器械不摆空标题', () => {
    const st = S({
      workouts: [workout(daysAgo(1), ['a'])],
      gymMaps: {
        venue: {
          name: '二楼',
          items: [
            { id: 'eq-1', code: 'A3', label: '坐姿推胸机', exIds: ['a', 'g'] },
            { id: 'eq-2', code: 'B1', label: '高位下拉', exIds: ['a'] },
            { id: 'eq-3', code: 'C2', label: '坏掉的', off: true, exIds: ['c'] },
            { id: 'eq-4', code: 'D1', label: '空的', exIds: [] },
          ],
        },
      },
    })
    const secs = homeSections(st, { all: EX, now })
    expect(secs.map(s => s.key)).toEqual(['recent', 'map:venue:eq-1'])
    expect(secs[1].title).toBe('A3 坐姿推胸机')
    expect(secs[1].items.map(e => e.id)).toEqual(['g'])
  })

  it('自己建的动作单独成段', () => {
    const own = { id: 'own-1', n: '我的动作', custom: true, bp: 'chest', eq: 'dumbbell' }
    const secs = homeSections(S({ customEx: [own] }), { all: [own, ...EX], now })
    expect(secs.map(s => s.key)).toEqual(['custom'])
    expect(secs[0].items).toEqual([own])
  })
})

describe('清单', () => {
  it('没有搜索词时：最近练过的在最前，其余顺序确定', () => {
    const st = S({ workouts: [workout(daysAgo(1), ['c'])], routines: [{ id: 'r1', name: '推', ex: [{ id: 'a' }] }] })
    const first = exerciseList(st, { all: EX, now })
    expect(first.map(e => e.id)).toEqual(['c', 'a'])
    expect(exerciseList(st, { all: EX, now }).map(e => e.id)).toEqual(first.map(e => e.id))
  })

  it('搜索只在这份清单里搜', () => {
    const st = S({ workouts: [workout(daysAgo(1), ['a']), workout(daysAgo(2), ['c'])] })
    expect(exerciseList(st, { all: EX, q: '划船', now }).map(e => e.id)).toEqual(['c'])
    expect(exerciseList(st, { all: EX, q: '深蹲', now })).toEqual([])
  })

  it('常用动作：练过、收藏或已经在模板里的', () => {
    const st = S({ workouts: [workout(daysAgo(3), ['a'])], favEx: ['d'], routines: [{ id: 'r1', name: '推', ex: [{ id: 'c' }] }] })
    expect(frequentExercises(st, { all: EX, now }).map(e => e.id).sort()).toEqual(['a', 'c', 'd'])
    expect(frequentExercises(S({}), { all: EX, now })).toEqual([])
  })
})

describe('动作行', () => {
  beforeAll(() => { _setLangState('zh', zh, null, null) })

  it('名称用清单里的中文名；第二行是主要肌群 · 器械', () => {
    expect(rowName(EX[0])).toBe('卧推')
    expect(rowSub(EX[0])).toBe('胸大肌 · 杠铃')
  })
})
