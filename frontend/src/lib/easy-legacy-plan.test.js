import { describe, expect, it } from 'vitest'
import { legacyTemplateKey, legacyWeekPlan } from './easy-legacy-plan.js'

// 旧版 src/plans.js 的 getWeekPlan：按训练人的模板现算一周，个人覆盖最后盖上去。

const names = days => Object.entries(days).filter(([, d]) => !d.isFreeDay).map(([w]) => Number(w)).sort()
const moveIds = (days, w) => days[w].moves.map(m => m.id)

describe('legacyTemplateKey', () => {
  it('确认训练人自己选的模板；否则只认旧版按名字认的两位；其他一律待确认', () => {
    expect(legacyTemplateKey({ planTemplate: 'he' })).toEqual({ key: 'he', source: 'planTemplate' })
    expect(legacyTemplateKey({ planTemplate: 'balanced' })).toEqual({ key: 'balanced', source: 'planTemplate' })
    expect(legacyTemplateKey({ planTemplate: 'blank' })).toEqual({ key: 'blank', source: 'planTemplate' })
    expect(legacyTemplateKey({ name: '小玉' })).toEqual({ key: 'yu', source: 'name' })
    expect(legacyTemplateKey({ name: '何' })).toEqual({ key: 'he', source: 'name' })
    // 旧版对别的名字会落到 balanced，那是默认值不是选择：不猜。
    expect(legacyTemplateKey({ name: '我' })).toBeNull()
    expect(legacyTemplateKey({})).toBeNull()
    expect(legacyTemplateKey({ planTemplate: 'nope', name: '我' })).toBeNull()
  })
})

describe('legacyWeekPlan', () => {
  it('模板认不出来时不补任何一天', () => {
    const out = legacyWeekPlan({ name: '我' }, {}, { date: '2026-12-14' })
    expect(out).toEqual({ key: null, source: null, confirmed: false, days: {} })
  })

  it('搭子（he）：周一、二、四、五训练，周三与周末自由；常规动作 3 组，特殊动作保留原目标', () => {
    const { days, confirmed } = legacyWeekPlan({ planTemplate: 'he' }, {}, { date: '2026-12-01' })
    expect(confirmed).toBe(true)
    expect(names(days)).toEqual([1, 2, 4, 5])
    expect(days[3].isFreeDay).toBe(true)
    expect(days[6].isFreeDay).toBe(true)
    expect(days[7].isFreeDay).toBe(true)
    expect(days[1].moves.map(m => [m.name, m.targetSets])).toEqual([
      ['倒蹬', 3], ['坐姿腿弯举', 3], ['器械臀桥', 3], ['提踵', 3], ['平板支撑', 1],
    ])
    expect(days[1].moves[0].target).toBe('3 组 × 10–12 次')
    expect(days[1].moves[4].target).toBe('1 组 × 30–45 秒')
    // 搭子的卧推带一个替代动作（旧版 altId）。
    expect(days[2].moves[0]).toMatchObject({ id: 'preset:bench-press', altId: 'preset:machine-chest-press' })
    expect(days[5].moves.map(m => m.id)).toContain('preset:hammer-curl')
  })

  it('搭子（yu）：周四的提踵换成坐姿髋外展', () => {
    const { days } = legacyWeekPlan({ name: '玉' }, {}, { date: '2026-12-01' })
    expect(moveIds(days, 4)).toEqual(['preset:leg-press', 'preset:seated-leg-curl', 'equipment:eq-16', 'preset:hip-abduction', 'preset:bird-dog'])
    expect(days[4].note).toBe('将提踵换为坐姿髋外展')
  })

  it('2026-12-08 起搭子的周二、四、五换成确认过的合练周（带器械点位）', () => {
    const before = legacyWeekPlan({ planTemplate: 'he' }, {}, { date: '2026-12-07' })
    const after = legacyWeekPlan({ planTemplate: 'he' }, {}, { date: '2026-12-14' })
    expect(before.days[2].title).toBe('上肢A：胸部＋背部')
    expect(after.days[2].title).toBe('上肢A：胸背')
    expect(after.days[2].moves.map(m => [m.id, m.pointId, m.targetSets])).toEqual([
      ['preset:bench-press', 'eq-29', 4], ['preset:lat-pulldown', 'eq-03a-2', 4],
      ['preset:chest-supported-row', 'eq-42', 3], ['preset:pec-deck-fly', 'eq-05', 3],
    ])
    expect(after.days[4].moves.map(m => [m.id, m.pointId, m.targetSets])).toEqual([
      ['equipment:eq-37', 'eq-37', 4], ['preset:seated-leg-curl', 'eq-15', 4],
      ['equipment:eq-16', 'eq-16', 4], ['preset:hip-abduction', 'eq-21', 3],
    ])
    expect(after.days[5].moves.map(m => [m.id, m.pointId, m.targetSets])).toEqual([
      ['preset:bench-press', 'eq-29', 4], ['preset:seated-cable-row', 'eq-03b', 4],
      ['preset:machine-lateral-raise', 'eq-06', 3], ['preset:machine-reverse-fly', 'eq-05', 3],
    ])
    // 周一不在合练周里，仍是模板自己的下肢 A。
    expect(after.days[1].title).toBe('下肢A：臀腿＋核心')
    // 均衡模板不是搭子：不合练。
    expect(legacyWeekPlan({ planTemplate: 'balanced' }, {}, { date: '2026-12-14' }).days[2].title).toBe('上肢A：胸部＋背部')
  })

  it('已保存的个人覆盖盖在对应星期上：明确休息保持休息，自由日可以改成训练', () => {
    const custom = {
      3: { title: '周三自由日', category: '休息', isFreeDay: true, moves: [] },
      6: { title: '周六加练', category: '腿', isFreeDay: false, moves: [{ id: 'preset:leg-press', name: '倒蹬', target: '3 组 × 10–12 次' }] },
      1: { title: '周一我自己排的', category: '腿', isFreeDay: false, moves: [{ id: 'preset:leg-press', name: '倒蹬', target: '5 组 × 5 次' }] },
    }
    const { days } = legacyWeekPlan({ planTemplate: 'he' }, custom, { date: '2026-12-14' })
    expect(names(days)).toEqual([1, 2, 4, 5, 6])
    expect(days[3].isFreeDay).toBe(true)
    expect(days[6].title).toBe('周六加练')
    expect(days[1].title).toBe('周一我自己排的')
    expect(days[1].moves[0].targetSets).toBe(5)
    // 没被覆盖的日子不受影响。
    expect(days[4].title).toBe('下肢B：臀腿')
  })

  it('旧版对已有覆盖的两处升级：俯卧腿弯举改成坐姿腿弯举，组数写进 targetSets', () => {
    const custom = { 4: { title: '周四', category: '腿', isFreeDay: false, moves: [{ id: 'equipment:eq-41', name: '俯卧腿弯举机', target: '3 组 × 10–15 次' }] } }
    const { days } = legacyWeekPlan({ planTemplate: 'he' }, custom, { date: '2026-12-01' })
    expect(days[4].moves[0]).toMatchObject({ id: 'preset:seated-leg-curl', name: '坐姿腿弯举', targetSets: 3 })
  })

  it('blank 模板整周自由安排', () => {
    const { days } = legacyWeekPlan({ planTemplate: 'blank' }, {}, { date: '2026-12-14' })
    expect(names(days)).toEqual([])
  })
})
