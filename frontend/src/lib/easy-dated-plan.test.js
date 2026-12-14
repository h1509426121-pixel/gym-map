// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { DEF } from '../store/useStore.js'
import { applyShownNames, datedPlanState, isDatedPlan, parseDatedPlan } from './easy-dated-plan.js'
import { applyMigratedState, previewMigratedImport, revertMigratedImport } from './easy-migrate-import.js'
import { dayArrangement } from './easy-plan-date.js'
import { todayView } from './easy-today.js'
import { blankPlannedWeights } from './easy-quick-record.js'

// 单周计划（只属于 2026-12-14 至 2026-12-20 的安排）：导入三次 —— 保留、仅替换 12/14、重复导入。

const TODAY = '2026-12-14'
const LOWER_A = 'easy-week-2026-12-14-lower-a'
const ex = (id, sets, repsMin, reps, point, shown) => ({ id, sets, mode: 'reps', repsMin, reps, ...(point ? { point } : {}), ...(shown ? { shown } : {}) })
const plan = {
  easy_pro_dated_plan: 1,
  name: '2026-12-14 至 2026-12-20 单周计划',
  unit: 'kg',
  routines: [
    { id: LOWER_A, name: '下肢 A', ex: [ex('8375', 4, 10, 12, '', '倒蹬'), ex('0599', 3, 10, 15, 'eq-15', '坐姿腿弯举'), ex('2146', 3, 10, 15, 'eq-16', '器械臀桥'), ex('0605', 4, 12, 15, 'eq-12', '提踵'), ex('0598', 1, 12, 15, 'eq-21', '坐姿器械髋内收')] },
    { id: 'easy-week-2026-12-14-upper-a', name: '上肢 A', ex: [ex('0025', 4, 8, 12, 'eq-29', '平板杠铃卧推'), ex('0150', 4, 10, 12, 'eq-03a-2', '高位下拉'), ex('6513', 4, 10, 12, 'eq-42', '胸托划船'), ex('0596', 3, 12, 15, 'eq-05', '器械夹胸')] },
    { id: 'easy-week-2026-12-14-lower-b', name: '下肢 B', ex: [ex('5516', 4, 8, 12, 'eq-37', '哈克深蹲'), ex('0599', 4, 10, 12, 'eq-15', '坐姿腿弯举'), ex('2146', 4, 10, 12, 'eq-16', '器械臀桥'), ex('0597', 3, 12, 15, 'eq-21', '坐姿髋外展')] },
    { id: 'easy-week-2026-12-14-upper-b', name: '上肢 B', ex: [ex('0025', 4, 8, 12, 'eq-29', '平板杠铃卧推'), ex('0861', 4, 10, 12, 'eq-03b', '坐姿绳索划船'), ex('0584', 3, 12, 15, 'eq-06', '器械侧平举'), ex('0602', 4, 12, 15, 'eq-05', '反向飞鸟')] },
  ],
  days: [
    { date: '2026-12-14', routines: [LOWER_A] },
    { date: '2026-12-15', routines: ['easy-week-2026-12-14-upper-a'] },
    { date: '2026-12-16', free: true },
    { date: '2026-12-17', routines: ['easy-week-2026-12-14-lower-b'] },
    { date: '2026-12-18', routines: ['easy-week-2026-12-14-upper-b'] },
    { date: '2026-12-19', free: true },
    { date: '2026-12-20', free: true },
  ],
}
// 现有的 Hotel room：6 个动作、18 组。
const hotel = {
  id: 'hotel', name: 'Hotel room', emoji: 'bed',
  ex: [
    { id: '0652', sets: 3, mode: 'reps', reps: 12, bodyweight: true }, { id: '3116', sets: 3, mode: 'reps', reps: 20, bodyweight: true },
    { id: '1764', sets: 3, mode: 'reps', reps: 10, bodyweight: true }, { id: '3470', sets: 3, mode: 'reps', reps: 10, bodyweight: true },
    { id: '2371', sets: 3, mode: 'reps', reps: 15, bodyweight: true }, { id: '0463', sets: 3, mode: 'time', sec: 45, bodyweight: true },
  ],
}
const logged = { id: 'w1', d: '2026-12-07', routineIds: ['hotel'], entries: [{ id: '0652', target: { mode: 'reps', bodyweight: true }, sets: [{ w: 0, r: 12, done: true }, { w: 0, r: 12, done: true }, { w: 0, r: 12, done: true }] }] }
const state = (over = {}) => ({ ...DEF, unit: 'kg', workouts: [logged], routines: [hotel], week: { 1: ['hotel'] }, dayPlan: {}, weekApart: {}, queue: null, rotation: null, active: null, gymMaps: {}, ...over })
const merge = (S, out) => ({ ...S, ...out.patch })
const file = parseDatedPlan(plan)
const migrated = datedPlanState(file)
const dates = (p) => p.dates.map(d => [d.iso, d.status])

describe('单周计划文件', () => {
  it('认得这种文件；读不了的不认', () => {
    expect(isDatedPlan(plan)).toBe(true)
    expect(isDatedPlan({ opengym_plan: 1, routines: [], days: [] })).toBe(false)
    expect(() => parseDatedPlan('{')).toThrow('这不是单周计划文件')
    expect(() => parseDatedPlan({ easy_pro_dated_plan: 1, routines: [], days: [] })).toThrow('这不是单周计划文件')
  })

  it('转成并入用的形状：模板带来源 ID，日期挂在 dayPlan 上，自由日写成 free', () => {
    expect(migrated.dayPlan).toEqual({
      '2026-12-14': [LOWER_A], '2026-12-15': ['easy-week-2026-12-14-upper-a'], '2026-12-16': 'free',
      '2026-12-17': ['easy-week-2026-12-14-lower-b'], '2026-12-18': ['easy-week-2026-12-14-upper-b'],
      '2026-12-19': 'free', '2026-12-20': 'free',
    })
    expect(migrated.routines[0].ex[0]).toEqual({ id: '8375', sets: 4, mode: 'reps', repsMin: 10, reps: 12 })
    expect(migrated.shown['0598']).toBe('坐姿器械髋内收')
  })

  it('动作库里没有的动作列出来、不写进计划；文件里多余的字段不往状态里写', () => {
    const out = parseDatedPlan({ ...plan, routines: [{ id: 'r', name: 'x', ex: [{ id: 'nope', shown: '幽灵' }, { id: '8375', sets: 2, reps: 10, hack: 1 }] }], days: [{ date: '2026-12-14', routines: ['r'] }] })
    expect(out.dropped).toEqual([{ id: 'nope', name: '幽灵', routine: 'x' }])
    expect(out.routines[0].ex[0]).toEqual({ id: '8375', sets: 2, reps: 10 })
  })

  it('按训练人自己的叫法显示动作；已经自己选过显示名的不动', () => {
    const s = { exAliases: { '0598': ['髋内收'] }, exShownName: { '8375': '腿举' } }
    expect(applyShownNames(s, migrated.shown)).toBe(true)
    expect(s.exShownName['0598']).toBe('坐姿器械髋内收')
    expect(s.exAliases['0598']).toEqual(['髋内收', '坐姿器械髋内收'])
    expect(s.exShownName['8375']).toBe('腿举')
    expect(applyShownNames(s, migrated.shown)).toBe(false)
  })
})

describe('导入三次：保留 → 仅替换 12/14 → 重复导入', () => {
  for (const from of ['星期模板', '日期覆盖']) {
    it(`12/14 的 Hotel room 来自${from}`, () => {
      const S0 = from === '星期模板' ? state() : state({ week: {}, dayPlan: { '2026-12-14': 'hotel' } })
      const before = JSON.stringify(S0)

      // 第一次：12/14 保留现有安排，其余三天写入。
      const p1 = previewMigratedImport(S0, migrated, { today: TODAY })
      expect(p1.routines.map(r => r.status)).toEqual(['new', 'new', 'new', 'new'])
      expect(dates(p1)).toEqual([
        ['2026-12-14', 'conflict'], ['2026-12-15', 'fill'], ['2026-12-16', 'same'],
        ['2026-12-17', 'fill'], ['2026-12-18', 'fill'], ['2026-12-19', 'same'], ['2026-12-20', 'same'],
      ])
      const d14 = p1.dates[0]
      expect(d14).toMatchObject({ source: from === '星期模板' ? 'template' : 'override', currentNames: ['Hotel room'], decision: 'keep' })
      const a1 = applyMigratedState(S0, migrated, { today: TODAY, decisions: { '2026-12-14': 'keep' } })
      const S1 = merge(S0, a1)
      expect(a1.counts).toMatchObject({ routines: 4, dates: 3 })
      expect(S1.dayPlan['2026-12-14']).toBe(from === '星期模板' ? undefined : 'hotel')
      expect(dayArrangement(S1, '2026-12-14', TODAY).routines.map(r => r.name)).toEqual(['Hotel room'])
      expect(dayArrangement(S1, '2026-12-15', TODAY).routines.map(r => r.name)).toEqual(['上肢 A'])

      // 第二次：同意仅替换 12/14 —— 模板复用，不重复新建。
      const p2 = previewMigratedImport(S1, migrated, { today: TODAY })
      expect(p2.routines.map(r => r.status)).toEqual(['reuse', 'reuse', 'reuse', 'reuse'])
      expect(dates(p2)).toEqual([
        ['2026-12-14', 'conflict'], ['2026-12-15', 'same'], ['2026-12-16', 'same'],
        ['2026-12-17', 'same'], ['2026-12-18', 'same'], ['2026-12-19', 'same'], ['2026-12-20', 'same'],
      ])
      const a2 = applyMigratedState(S1, migrated, { today: TODAY, decisions: { '2026-12-14': 'replace' } })
      const S2 = merge(S1, a2)
      expect(a2.counts).toMatchObject({ routines: 0, dates: 1 })
      expect(S2.routines.filter(r => r.name === '下肢 A')).toHaveLength(1)
      expect(S2.dayPlan['2026-12-14']).toBe(LOWER_A)
      const day = dayArrangement(S2, '2026-12-14', TODAY)
      expect(day).toMatchObject({ source: 'override', exercises: 5, workSets: 15 })
      expect(day.routines.map(r => r.name)).toEqual(['下肢 A'])
      // Hotel room 模板与训练历史都还在；星期模板没有被改。
      expect(S2.routines.find(r => r.id === 'hotel')).toEqual(hotel)
      expect(S2.workouts).toEqual([logged])
      if (from === '星期模板') expect(S2.week[1]).toEqual(['hotel'])

      // 第三次：重复导入相同内容 —— 0 个模板、0 条排程。
      const a3 = applyMigratedState(S2, migrated, { today: TODAY })
      expect(a3.patch).toEqual({})
      expect(a3.counts).toMatchObject({ routines: 0, dates: 0 })
      expect(S2.routines.filter(r => r.name === '下肢 A')).toHaveLength(1)
      expect(S2.dayPlan).toEqual({
        '2026-12-14': LOWER_A, '2026-12-15': 'easy-week-2026-12-14-upper-a',
        '2026-12-17': 'easy-week-2026-12-14-lower-b', '2026-12-18': 'easy-week-2026-12-14-upper-b',
      })
      // 导入是纯读：原档案一个字节都没动。
      expect(JSON.stringify(S0)).toBe(before)
    })
  }

  it('12/14 的 Hotel room 是只属于这一天的单独安排：替换后它仍然留在档案里', () => {
    const own = { ...hotel, id: 'day-2026-12-14', oneOff: '2026-12-14' }
    const S0 = state({ week: {}, routines: [own], dayPlan: { '2026-12-14': own.id } })
    const out = applyMigratedState(S0, migrated, { today: TODAY, decisions: { '2026-12-14': 'replace' } })
    const S1 = merge(S0, out)
    expect(S1.dayPlan['2026-12-14']).toBe(LOWER_A)
    expect(S1.routines.find(r => r.id === own.id)).toEqual(own)
    expect(S1.workouts).toEqual([logged])
  })

  it('没有确认的冲突不写：目标日期原样不动', () => {
    const S0 = state()
    const out = applyMigratedState(S0, migrated, { today: TODAY })
    expect(out.counts).toMatchObject({ routines: 4, dates: 3 })
    expect(out.dates[0]).toMatchObject({ iso: '2026-12-14', status: 'conflict', decision: 'keep' })
    expect(merge(S0, out).dayPlan['2026-12-14']).toBeUndefined()
  })

  it('目标日期明确休息：逐日确认；替换只写这一天的覆盖', () => {
    const S0 = state({ week: {}, dayPlan: { '2026-12-17': 'rest' } })
    const p = previewMigratedImport(S0, migrated, { today: TODAY })
    expect(p.dates.find(d => d.iso === '2026-12-17')).toMatchObject({ status: 'conflict', source: 'rest' })
    const kept = merge(S0, applyMigratedState(S0, migrated, { today: TODAY, decisions: { '2026-12-17': 'keep' } }))
    expect(kept.dayPlan['2026-12-17']).toBe('rest')
    const replaced = merge(S0, applyMigratedState(S0, migrated, { today: TODAY, decisions: { '2026-12-17': 'replace' } }))
    expect(replaced.dayPlan['2026-12-17']).toBe('easy-week-2026-12-14-lower-b')
    expect(dayArrangement(replaced, '2026-12-16', TODAY).source).toBe('free')
  })

  it('自由日碰上星期模板有训练：确认替换后这一天明确休息；模板不动', () => {
    const S0 = state({ week: { 1: ['hotel'], 3: ['hotel'] } })
    const p = previewMigratedImport(S0, migrated, { today: TODAY })
    expect(p.dates.find(d => d.iso === '2026-12-16')).toMatchObject({ status: 'conflict', source: 'template' })
    const S1 = merge(S0, applyMigratedState(S0, migrated, { today: TODAY, decisions: { '2026-12-16': 'replace' } }))
    expect(S1.dayPlan['2026-12-16']).toBe('rest')
    expect(S1.week[3]).toEqual(['hotel'])
    expect(dayArrangement(S1, '2026-12-23', TODAY).source).toBe('template')
  })

  it('你改过的同源模板：保留现有内容，预览给出差异，排程指向它', () => {
    const mine = { id: LOWER_A, name: '下肢 A（我改过）', ex: [{ id: '8375', sets: 5, mode: 'reps', reps: 10 }, { id: '0598', sets: 1, mode: 'reps', repsMin: 12, reps: 15, point: 'eq-21' }] }
    const S0 = state({ week: {}, routines: [hotel, mine] })
    const p = previewMigratedImport(S0, migrated, { today: TODAY })
    expect(p.routines[0]).toMatchObject({ status: 'modified', name: '下肢 A（我改过）' })
    expect(p.routines[0].diff).toEqual([
      { field: 'name', from: '下肢 A（我改过）', to: '下肢 A' },
      { field: 'prescription', id: '8375', from: '5 组 × 10 次', to: '4 组 × 10–12 次' },
      { field: 'exercise', id: '0599', to: '3 组 × 10–15 次' },
      { field: 'exercise', id: '2146', to: '3 组 × 10–15 次' },
      { field: 'exercise', id: '0605', to: '4 组 × 12–15 次' },
    ])
    const S1 = merge(S0, applyMigratedState(S0, migrated, { today: TODAY }))
    expect(S1.routines.find(r => r.id === LOWER_A)).toEqual(mine)
    expect(S1.dayPlan['2026-12-14']).toBe(LOWER_A)
  })

  it('预览之后档案或排程变了：不按旧预览保存，重新核对', () => {
    const S0 = state()
    const p = previewMigratedImport(S0, migrated, { today: TODAY })
    const moved = state({ week: { 1: ['hotel'], 4: ['hotel'] } })
    const out = applyMigratedState(moved, migrated, { today: TODAY, lease: p.stamp })
    expect(out.stale).toBe(true)
    expect(out.patch).toEqual({})
    expect(out.added.routineIds).toEqual([])
  })

  it('撤销：只拿掉这次导入写下的日期覆盖，放回导入前的值', () => {
    const S0 = state({ week: {}, dayPlan: { '2026-12-14': 'hotel' } })
    const a1 = applyMigratedState(S0, migrated, { today: TODAY, decisions: { '2026-12-14': 'keep' } })
    const S1 = merge(S0, a1)
    const a2 = applyMigratedState(S1, migrated, { today: TODAY, decisions: { '2026-12-14': 'replace' } })
    const S2 = merge(S1, a2)
    expect(S2.dayPlan['2026-12-14']).toBe(LOWER_A)
    const back = revertMigratedImport(S2, a2.added)
    expect(back.removed.dates).toBe(1)
    expect({ ...S2, ...back.patch }.dayPlan['2026-12-14']).toBe('hotel')
    const back1 = revertMigratedImport(S1, a1.added)
    expect({ ...S1, ...back1.patch }).toEqual(S0)
  })
})

describe('保存之后', () => {
  const S0 = state()
  const S = merge(merge(S0, applyMigratedState(S0, migrated, { today: TODAY, decisions: { '2026-12-14': 'replace' } })), {})
  const week = ['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20'].map(d => dayArrangement(S, d, TODAY))

  it('周计划：周一、二、四、五各 15 个工作组，合计 60 组；周三、周六、周日自由安排', () => {
    expect(week.map(d => [d.iso, d.source, d.workSets])).toEqual([
      ['2026-12-14', 'override', 15], ['2026-12-15', 'override', 15], ['2026-12-16', 'free', 0],
      ['2026-12-17', 'override', 15], ['2026-12-18', 'override', 15], ['2026-12-19', 'free', 0], ['2026-12-20', 'free', 0],
    ])
    expect(week.reduce((n, d) => n + d.workSets, 0)).toBe(60)
    expect(week.filter(d => d.source === 'free').every(d => d.routines.length === 0)).toBe(true)
  })

  it('今日（12/14，没有进行中的训练）：下肢 A、5 个动作、15 组，最后一个是髋内收 1 × 12–15，完成组数为 0', () => {
    const v = todayView(S, TODAY)
    expect(v.live).toBe(false)
    expect(v.title).toBe('下肢 A')
    expect(v.ids).toEqual([LOWER_A])
    expect(v.rows.map(r => r.id)).toEqual(['8375', '0599', '2146', '0605', '0598'])
    expect(v.progress).toEqual({ done: 0, total: 15, pct: 0 })
    expect(v.rows.map(r => r.suggest)).toEqual(['4 组 · 10–12', '3 组 · 10–15', '3 组 · 10–15', '4 组 · 12–15', '1 组 · 12–15'])
    expect(v.rows.at(-1)).toMatchObject({ id: '0598', done: 0, total: 1 })
    // 计划没写重量：建议里没有重量，上次也没有记录（只有 Hotel room 的自重动作）。
    expect(v.rows.every(r => !/\d+ kg/.test(r.suggest))).toBe(true)
    expect(v.rows.every(r => r.last === null)).toBe(true)
  })

  it('下一周（12/21 起）照旧：这一周的安排没有进每周循环模板', () => {
    expect(dayArrangement(S, '2026-12-21', TODAY)).toMatchObject({ source: 'template', workSets: 18 })
    expect(dayArrangement(S, '2026-12-21', TODAY).routines.map(r => r.name)).toEqual(['Hotel room'])
    expect(dayArrangement(S, '2026-12-22', TODAY).source).toBe('free')
    expect(S.week).toEqual({ 1: ['hotel'] })
  })

  it('另一个训练人的档案不受影响', () => {
    const other = state({ routines: [{ id: 'r1', name: '别人的计划', ex: [{ id: '0025', sets: 3, mode: 'reps', reps: 10 }] }], week: { 1: ['r1'] }, workouts: [] })
    const before = JSON.stringify(other)
    applyMigratedState(S0, migrated, { today: TODAY, decisions: { '2026-12-14': 'replace' } })
    expect(JSON.stringify(other)).toBe(before)
  })

  it('开始记录时：计划没写重量的组留空，不把历史里的重量替你写进记录', () => {
    const entries = [
      { id: '8375', planned: { sets: 4, reps: 12, repsMin: 10 }, target: { sets: 4, reps: 12, repsMin: 10, weight: 60 }, sets: [{ w: 60, r: 12, done: false }, { w: 60, r: 12, done: true }] },
      { id: '0025', planned: { sets: 4, reps: 12, repsMin: 8, weight: 40 }, target: { sets: 4, reps: 12, repsMin: 8, weight: 40 }, sets: [{ w: 40, r: 12, done: false }] },
      { id: '0599', target: { sets: 3, reps: 15 }, sets: [{ w: 35, r: 15, done: false }] },
    ]
    blankPlannedWeights(entries)
    expect(entries[0].sets.map(s => s.w)).toEqual([null, 60])      // 已记的组不动
    expect(entries[1].sets[0].w).toBe(40)                          // 计划自己写了重量：照计划
    expect(entries[2].sets[0].w).toBe(35)                          // 临时加进来的动作：沿用底座的做法
  })
})
