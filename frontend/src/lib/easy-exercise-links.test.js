import { describe, expect, it } from 'vitest'
import { EXDB } from './exercises.js'
import {
  exercisesOfItem, exercisesOfMuscle, gearLine, gearOf, groupByMuscle, muscleNamesOfEntries, musclesOfExercise, relevantExercises, relevantIds,
} from './easy-exercise-links.js'

// 动作 ↔ 肌群 ↔ 器械地图共用的一套关联，以及 Easy Pro 的动作清单口径。

const ROW = '0027'      // 杠铃俯身划船
const DB_ROW = '0293'   // 哑铃俯身划船
const BAND = '1010'     // 弹力带直腿硬拉
const ex = id => EXDB.find(e => e.id === id)
const S = over => ({ workouts: [], routines: [], favEx: [], customEx: [], gymMaps: {}, active: null, ...over })
const workout = ids => ({ id: 'w1', d: '2026-12-10', entries: ids.map(id => ({ id, sets: [] })) })
const own = { id: 'own-1', n: '我的动作', custom: true, bp: 'chest', eq: 'dumbbell' }
const map = {
  v: 1, name: '二楼', basemap: { kind: 'none', w: 100, h: 100 },
  items: [
    { id: 'eq-1', code: 'A3', label: '坐姿划船', exIds: [ROW] },
    { id: 'eq-2', code: 'B1', label: '高位下拉', exIds: [ROW] },
    { id: 'eq-3', code: 'C2', label: '坏掉的', off: true, exIds: [DB_ROW] },
  ],
}

describe('动作清单的口径', () => {
  it('没有地图、历史、计划与自建动作时是空的：底座那五千多个动作不出现', () => {
    expect(relevantExercises(S({}))).toEqual([])
    expect(relevantExercises(S({})).length).toBe(0)
    expect(EXDB.length).toBeGreaterThan(5000)
  })

  it('器械地图关联、历史训练、计划、进行中的训练、收藏与自己建的动作都算', () => {
    const st = S({
      gymMaps: { venue: map },
      workouts: [workout([BAND])],
      routines: [{ id: 'r1', name: '推', ex: [{ id: '0025' }] }],
      active: { id: 'a1', entries: [{ id: '0047' }] },
      favEx: ['0314'],
      customEx: [own],
    })
    const ids = relevantExercises(st).map(e => e.id)
    expect(ids).toContain(ROW)       // 地图
    expect(ids).toContain(DB_ROW)    // 地图（不可用的器械也算关联）
    expect(ids).toContain(BAND)      // 历史
    expect(ids).toContain('0025')    // 模板
    expect(ids).toContain('0047')    // 进行中
    expect(ids).toContain('0314')    // 收藏
    expect(ids).toContain('own-1')   // 自建
    expect(ids).toHaveLength(7)
    expect(relevantIds(st).has('nope')).toBe(false)
  })

  it('某一天的单独安排也是计划', () => {
    const st = S({ routines: [{ id: 'day-2026-12-20', name: '当天', oneOff: '2026-12-20', ex: [{ id: BAND }] }], dayPlan: { '2026-12-20': 'day-2026-12-20' } })
    expect(relevantExercises(st).map(e => e.id)).toEqual([BAND])
  })
})

describe('动作与肌群', () => {
  it('动作练到哪些 Easy Pro 肌群，按负荷从大到小', () => {
    const m = musclesOfExercise(ex(ROW))
    expect(m[0]).toMatchObject({ id: 'upper-back', name: '背阔肌 / 上背部' })
    expect(m.map(x => x.id)).toEqual(expect.arrayContaining(['biceps', 'forearm']))
    expect(musclesOfExercise(ex(ROW), { limit: 1 })).toHaveLength(1)
    expect(musclesOfExercise({ id: 'x', missing: true })).toEqual([])
  })

  it('一组动作一共练到哪些肌群', () => {
    expect(muscleNamesOfEntries([{ id: ROW }, { id: DB_ROW }], { limit: 1 })).toEqual(['背阔肌 / 上背部'])
    expect(muscleNamesOfEntries([{ id: BAND }])).toEqual(expect.arrayContaining(['腘绳肌', '臀大肌']))
  })

  it('肌群 → 动作：只列练到它的', () => {
    const list = [ex(ROW), ex(DB_ROW), ex(BAND)]
    expect(exercisesOfMuscle(list, 'hamstring').map(e => e.id)).toEqual([BAND])
    expect(exercisesOfMuscle(list, 'upper-back').map(e => e.id)).toEqual([ROW, DB_ROW])
    expect(exercisesOfMuscle(list, '')).toHaveLength(3)
  })

  it('按主要肌群分组，读不到肌群的动作归在「其它」', () => {
    const groups = groupByMuscle([ex(ROW), ex(DB_ROW), ex(BAND), { id: 'z', n: '没有肌群', eq: '' }])
    expect(groups.map(g => g.name)).toEqual(['背阔肌 / 上背部', '腘绳肌', '其它'])
    expect(groups[0].items.map(e => e.id)).toEqual([ROW, DB_ROW])
  })
})

describe('动作与器械地图', () => {
  const st = S({ gymMaps: { venue: map } })

  it('列出动作对应的器械，顺序与地图一致', () => {
    expect(gearOf(st, ROW).map(g => g.itemId)).toEqual(['eq-1', 'eq-2'])
    expect(gearOf(st, BAND)).toEqual([])
  })

  it('动作行第二行写器械位置：多台写「等 N 台」，不可用的不算', () => {
    expect(gearLine(st, ROW)).toBe('A3 坐姿划船 等 2 台')
    expect(gearLine(st, DB_ROW)).toBe('')
    expect(gearLine(st, BAND)).toBe('')
  })

  it('一台器械关联的动作：认不出的 id 不进清单', () => {
    expect(exercisesOfItem({ exIds: [ROW, 'nope'] }).map(e => e.id)).toEqual([ROW])
    expect(exercisesOfItem({})).toEqual([])
  })
})
