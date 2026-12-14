import { describe, expect, it } from 'vitest'
import { frequentExercises, gearLine, gearOf, homeSections } from './easy-exercise-list.js'
import { allExercises, everydayScore } from './exercises.js'
import { exerciseNamePlain } from './i18n.js'

// 选择器首屏与「常用动作」入口的读法：只给几小段、不铺开整个动作库；
// 动作对应的器械来自器械地图本身（不改地图、不猜）。

const EX = [
  { id: 'a', n: '卧推', bp: 'chest', tg: 'chest', eq: 'barbell', cat: 'strength' },
  { id: 'b', n: '深蹲', bp: 'legs', tg: 'quadriceps', eq: 'barbell', cat: 'strength' },
  { id: 'c', n: '划船', bp: 'back', tg: 'lats', eq: 'cable', cat: 'strength' },
  { id: 'd', n: '卷腹', bp: 'core', tg: 'abs', eq: 'body weight', cat: 'strength' },
  { id: 'e', n: '硬拉', bp: 'back', tg: 'lower-back', eq: 'barbell', cat: 'strength' },
  { id: 'f', n: '推举', bp: 'shoulders', tg: 'deltoids', eq: 'dumbbell', cat: 'strength' },
]
const now = Date.parse('2026-12-14T12:00:00')
const daysAgo = n => new Date(now - n * 864e5).toISOString().slice(0, 10)
const S = over => ({ workouts: [], routines: [], favEx: [], gymMaps: {}, ...over })
const workout = (d, ids) => ({ id: 'w' + d + ids.join(''), d, entries: ids.map(id => ({ id, sets: [{ w: 1, r: 1, done: true }] })) })

describe('选择器首屏', () => {
  it('没有任何记录时只有「推荐」，不铺开整个动作库', () => {
    const secs = homeSections(S({}), { all: EX, now })
    expect(secs.map(s => s.key)).toEqual(['recommend'])
    expect(secs[0].items.length).toBeLessThanOrEqual(5)
  })

  it('最近使用、常用动作、计划里的动作各自成段，同一个动作不会重复出现', () => {
    const st = S({
      workouts: [workout(daysAgo(2), ['a']), workout(daysAgo(40), ['b']), workout(daysAgo(41), ['b'])],
      routines: [{ id: 'r1', name: '推', ex: [{ id: 'c' }] }],
    })
    const secs = homeSections(st, { all: EX, now, planIds: ['c'] })
    expect(secs.map(s => s.key)).toEqual(['recent', 'frequent', 'plan', 'recommend'])
    expect(secs[0].items.map(e => e.id)).toEqual(['a'])
    expect(secs[1].items.map(e => e.id)).toEqual(['b'])
    expect(secs[2].items.map(e => e.id)).toEqual(['c'])
    const ids = secs.flatMap(s => s.items.map(e => e.id))
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('每一段最多 limit 条', () => {
    const st = S({ workouts: ['a', 'b', 'c', 'd', 'e'].map((id, i) => workout(daysAgo(i + 1), [id])) })
    for (const sec of homeSections(st, { all: EX, now, limit: 2 })) expect(sec.items.length).toBeLessThanOrEqual(2)
  })

  it('计划那一段用调用方给的那一天的动作（没有给才退回全部模板）', () => {
    const st = S({ routines: [{ id: 'r1', name: '推', ex: [{ id: 'a' }, { id: 'b' }] }] })
    expect(homeSections(st, { all: EX, now, planIds: ['b'] }).find(s => s.key === 'plan').items.map(e => e.id)).toEqual(['b'])
    expect(homeSections(st, { all: EX, now }).find(s => s.key === 'plan').items.map(e => e.id).sort()).toEqual(['a', 'b'])
  })

  // 推荐段为了不在打开弹窗时排一遍整库，只维护前 limit 个位置；这里对着「整库排序后取前 limit」
  // 逐项核对：常用度打平、名字也打平（300 个动作只有四个名字）时，顺序必须完全一致。
  it('推荐段的顺序与「整库排序后取前 limit」逐项一致（常用度与名字都打平）', () => {
    const names = ['卧推', '深蹲', '划船', '硬拉']
    const many = Array.from({ length: 300 }, (_, i) => ({ id: 'x' + i, n: names[i % 4], bp: 'chest', tg: 'chest', eq: 'barbell', cat: 'strength' }))
    const nameOf = e => exerciseNamePlain(e) || e.n || e.id
    const expected = [...many]
      .sort((a, b) => (everydayScore(b) - everydayScore(a)) || nameOf(a).localeCompare(nameOf(b), 'zh-Hans-CN'))
      .slice(0, 5)
    const secs = homeSections(S({}), { all: many, now, limit: 5 })
    expect(secs.map(s => s.key)).toEqual(['recommend'])
    expect(secs[0].items.map(e => e.id)).toEqual(expected.map(e => e.id))
  })

  it('真实动作库上，推荐段的顺序同样与整库排序一致', () => {
    const all = allExercises({})
    const nameOf = e => exerciseNamePlain(e) || e.n || e.id
    const expected = [...all]
      .sort((a, b) => (everydayScore(b) - everydayScore(a)) || nameOf(a).localeCompare(nameOf(b), 'zh-Hans-CN'))
      .slice(0, 5)
    const secs = homeSections(S({}), { all, now, limit: 5 })
    expect(secs.map(s => s.key)).toEqual(['recommend'])
    expect(secs[0].items.map(e => e.id)).toEqual(expected.map(e => e.id))
  })
})

describe('「常用动作」入口', () => {
  it('只列练过、收藏过或已经在模板里的动作', () => {
    const st = S({
      workouts: [workout(daysAgo(3), ['a'])],
      favEx: ['d'],
      routines: [{ id: 'r1', name: '推', ex: [{ id: 'c' }] }],
    })
    expect(frequentExercises(st, { all: EX, now }).map(e => e.id).sort()).toEqual(['a', 'c', 'd'])
  })

  it('没有任何记录时是空的，不拿推荐冒充常用', () => {
    expect(frequentExercises(S({}), { all: EX, now })).toEqual([])
  })
})

describe('动作对应的器械', () => {
  const st = S({
    gymMaps: {
      venue: {
        name: '二楼',
        items: [
          { id: 'eq-1', code: 'A3', label: '坐姿推胸机', exIds: ['a', 'b'] },
          { id: 'eq-2', code: 'B1', label: '高位下拉', exIds: ['a'] },
          { id: 'eq-3', code: 'C2', label: '坏掉的', off: true, exIds: ['c'] },
        ],
      },
    },
  })

  it('列出动作对应的器械，顺序与地图一致', () => {
    expect(gearOf(st, 'a').map(g => g.itemId)).toEqual(['eq-1', 'eq-2'])
    expect(gearOf(st, 'f')).toEqual([])
  })

  it('动作行第二行写器械位置：多台写「等 N 台」，不可用的不算', () => {
    expect(gearLine(st, 'a')).toBe('A3 坐姿推胸机 等 2 台')
    expect(gearLine(st, 'b')).toBe('A3 坐姿推胸机')
    expect(gearLine(st, 'c')).toBe('')
    expect(gearLine(st, 'f')).toBe('')
  })
})
