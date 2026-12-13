import { describe, expect, it } from 'vitest'
import { frequentExercises, recentExercises, gearLine, gearOf } from './easy-exercise-list.js'

// 动作选择器几个页签的读法：常用（练过、收藏或已在模板里）、最近练过（30 天内）；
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

describe('「常用」页签', () => {
  it('只列练过、收藏过或已经在模板里的动作，最近练的在前', () => {
    const st = S({
      workouts: [workout(daysAgo(3), ['a']), workout(daysAgo(40), ['b']), workout(daysAgo(41), ['b'])],
      favEx: ['d'],
      routines: [{ id: 'r1', name: '推', ex: [{ id: 'c' }] }],
    })
    const got = frequentExercises(st, { all: EX, now }).map(e => e.id)
    expect(got.slice(0, 2)).toEqual(['a', 'b'])
    expect(got.slice(2).sort()).toEqual(['c', 'd'])
  })

  it('没有任何记录时是空的，不拿推荐冒充常用', () => {
    expect(frequentExercises(S({}), { all: EX, now })).toEqual([])
  })
})

describe('「最近练过」页签', () => {
  it('只列 30 天内练过的动作，最近练的在前', () => {
    const st = S({ workouts: [workout(daysAgo(2), ['a']), workout(daysAgo(9), ['b']), workout(daysAgo(40), ['c'])] })
    expect(recentExercises(st, { all: EX, now }).map(e => e.id)).toEqual(['a', 'b'])
  })

  it('最近 30 天没练过就是空的', () => {
    expect(recentExercises(S({ workouts: [workout(daysAgo(40), ['a'])] }), { all: EX, now })).toEqual([])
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
