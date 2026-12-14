// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { DEF } from '../store/useStore.js'
import { todayISO } from './format.js'
import { entryProgress, lastLine, liveActive, orderRows, planRowLabel, suggestLine, todayView } from './easy-today.js'
import { dayArrangement } from './easy-plan-date.js'

const iso = todayISO()
const weekday = new Date(iso + 'T12:00:00').getDay()
const BENCH = '0027' // 杠铃卧推

const state = (over = {}) => ({ ...DEF, routines: [], week: {}, dayPlan: {}, queue: null, workouts: [], active: null, gymMaps: {}, ...over })
const routine = { id: 'r1', name: '推胸', emoji: 'arm', ex: [{ id: BENCH, sets: 3, reps: 8, weight: 60 }] }
const liveSession = () => ({
  id: 'a1', d: iso, start: Date.now(), routineIds: ['r1'], name: '推胸', cur: 0,
  entries: [{
    id: BENCH,
    target: { id: BENCH, sets: 3, reps: 8, weight: 60 },
    sets: [{ w: 60, r: 8, done: true, at: 1 }, { w: 60, r: 8, done: false }, { w: 60, r: 8, done: false }],
  }],
})

describe('今日训练的读法', () => {
  it('一条动作的进度按组计，单侧动作两侧各算一组', () => {
    expect(entryProgress({ sets: [{ done: true }, { done: false }] })).toEqual({ done: 1, total: 2, complete: false })
    expect(entryProgress({ sets: [{ done: true }, { done: true }] })).toEqual({ done: 2, total: 2, complete: true })
    const side = { sides: { L: { w: 10, r: 8, done: true }, R: { w: 10, r: 8, done: false } }, w: 10, r: 16, done: false }
    expect(entryProgress({ sets: [side] })).toEqual({ done: 1, total: 2, complete: false })
    expect(entryProgress({ sets: [] })).toEqual({ done: 0, total: 0, complete: false })
  })

  it('未完成的在前、已完成的沉到底，各自保持原顺序', () => {
    const rows = [
      { key: 'a', complete: true }, { key: 'b', complete: false }, { key: 'c', complete: true }, { key: 'd', complete: false },
    ]
    expect(orderRows(rows).map(r => r.key)).toEqual(['b', 'd', 'a', 'c'])
  })

  it('建议次数读的是会话排好的行；没有行就说开始后逐组记录', () => {
    const entry = { id: BENCH, target: { id: BENCH, sets: 2, reps: 8, weight: 60 }, sets: [{ w: 60, r: 8 }, { w: 60, r: 8 }] }
    expect(suggestLine(entry, { unit: 'kg' })).toBe('2 组 · 60 kg × 8')
    expect(suggestLine({ id: BENCH, sets: [] }, { unit: 'kg' })).toBe('开始后逐组记录')
  })

  it('休息日：没有动作、没有标题，不编造训练', () => {
    const v = todayView(state(), iso)
    expect(v.rows).toEqual([])
    expect(v.title).toBeNull()
    expect(v.progress).toEqual({ done: 0, total: 0, pct: 0 })
    expect(v.live).toBe(false)
  })

  it('今天有计划：读的是「开始」会排出来的那套行', () => {
    const v = todayView(state({ routines: [routine], week: { [weekday]: ['r1'] } }), iso)
    expect(v.live).toBe(false)
    expect(v.title).toBe('推胸')
    expect(v.rows).toHaveLength(1)
    expect(v.rows[0].idx).toBe(-1)
    expect(v.rows[0].total).toBe(3)
    expect(v.rows[0].suggest).toMatch(/^3 组 · /)
    expect(v.muscles.length).toBeGreaterThan(0)
  })

  it('进行中的会话：进度、完成组数与肌群都来自 S.active', () => {
    const S = state({ routines: [routine], week: { [weekday]: ['r1'] }, active: liveSession() })
    expect(liveActive(S)).toBe(S.active)
    const v = todayView(S, iso)
    expect(v.live).toBe(true)
    expect(v.rows[0].idx).toBe(0)
    expect(v.rows[0].done).toBe(1)
    expect(v.rows[0].total).toBe(3)
    expect(v.progress).toEqual({ done: 1, total: 3, pct: 33 })
    expect(v.title).toBe('推胸')
  })

  it('编辑历史记录、补记过去的训练不算「正在练」', () => {
    expect(liveActive(state({ active: { ...liveSession(), editingWorkoutId: 'w1' } }))).toBeNull()
    expect(liveActive(state({ active: { ...liveSession(), backfill: { durationMin: 30 } } }))).toBeNull()
  })

  it('没有练过就没有「上次」，不写「上次 0」', () => {
    const entry = { id: BENCH, sets: [{ w: 60, r: 8 }] }
    expect(lastLine(state(), entry)).toBeNull()
    const S = state({ workouts: [{ id: 'w1', d: '2026-01-01', entries: [{ id: BENCH, sets: [{ w: 55, r: 10, done: true }] }] }] })
    expect(lastLine(S, entry)).toBe('上次 55 kg × 10 × 1 组')
  })

  it('场馆里有关联器械的动作带上定位标记', () => {
    const S = state({
      routines: [routine], week: { [weekday]: ['r1'] },
      gymMaps: { v: { v: 1, name: '场馆', basemap: { kind: 'none', w: 100, h: 100 }, items: [{ id: 'i1', label: '卧推架', kind: 'machine', x: 0, y: 0, w: 10, h: 10, exIds: [BENCH] }] } },
    })
    expect(todayView(S, iso).rows[0].mapped).toBe(true)
  })
})

describe('上次重量：同一个训练人、同一个动作、同一台器械、同一种计重方式', () => {
  const cfg = (over = {}) => ({ id: '0598', mode: 'reps', sets: 1, reps: 15, repsMin: 12, point: 'eq-21', ...over })
  const entry = (over = {}) => { const c = cfg(over); return { id: c.id, target: c, sets: [{ r: 15 }] } }
  const logged = (d, target, sets = [{ w: 30, r: 12, done: true }]) => ({ id: 'w-' + d, d, entries: [{ id: target.id ?? '0598', target, sets }] })
  const hist = (...ws) => state({ workouts: ws })

  it('同一台器械、同一种计重方式：给出上次的重量与次数', () => {
    expect(lastLine(hist(logged('2026-12-01', { mode: 'reps', point: 'eq-21' })), entry())).toBe('上次 30 kg × 12 × 1 组')
  })

  it('另一台器械（或一边没写器械）：只是历史，不做参考', () => {
    expect(lastLine(hist(logged('2026-12-01', { mode: 'reps', point: 'eq-99' })), entry())).toBeNull()
    expect(lastLine(hist(logged('2026-12-01', { mode: 'reps' })), entry())).toBeNull()
    expect(lastLine(hist(logged('2026-12-01', { mode: 'reps', point: 'eq-21' })), entry({ point: undefined }))).toBeNull()
    // 两边都没指定器械：同一件事。
    expect(lastLine(hist(logged('2026-12-01', { mode: 'reps' })), entry({ point: undefined }))).toBe('上次 30 kg × 12 × 1 组')
  })

  it('计重方式不同：自重、每只 / 合计、计时、单侧，各自不算', () => {
    const at = { point: 'eq-21' }
    expect(lastLine(hist(logged('2026-12-01', { ...at, mode: 'reps', bodyweight: true })), entry())).toBeNull()
    expect(lastLine(hist(logged('2026-12-01', { ...at, mode: 'reps', dbLoad: 'each' })), entry())).toBeNull()
    expect(lastLine(hist(logged('2026-12-01', { ...at, mode: 'reps', dbLoad: 'total' })), entry())).toBeNull()
    expect(lastLine(hist(logged('2026-12-01', { ...at, mode: 'time' }, [{ sec: 45, w: 0, done: true }])), entry())).toBeNull()
    expect(lastLine(hist(logged('2026-12-01', { ...at, mode: 'reps', side: true })), entry())).toBeNull()
    // 计划自己选了「每只」：只认同样按每只记的（标签里写明是每只）。
    expect(lastLine(hist(logged('2026-12-01', { ...at, mode: 'reps', dbLoad: 'each' })), entry({ dbLoad: 'each' }))).toMatch(/^上次 30 kg .*× 12 × 1 组$/)
  })

  it('最近的有效记录优先；更新的记录对不上时，往前找', () => {
    const older = logged('2026-12-01', { mode: 'reps', point: 'eq-21' }, [{ w: 30, r: 12, done: true }])
    const newer = logged('2026-12-08', { mode: 'reps', point: 'eq-21' }, [{ w: 35, r: 10, done: true }])
    expect(lastLine(hist(older, newer), entry())).toBe('上次 35 kg × 10 × 1 组')
    expect(lastLine(hist(older, logged('2026-12-08', { mode: 'reps', point: 'eq-99' })), entry())).toBe('上次 30 kg × 12 × 1 组')
  })

  it('热身组不算「上次」', () => {
    const w = logged('2026-12-01', { mode: 'reps', point: 'eq-21' }, [{ w: 20, r: 10, done: true, phase: 'warmup' }, { w: 30, r: 12, done: true }])
    expect(lastLine(hist(w), entry())).toBe('上次 30 kg × 12 × 1 组')
  })

  it('髋内收与髋外展、器械侧平举与绳索侧平举、杠铃卧推与器械推胸：各读各的', () => {
    const rec = (id, w) => ({ id: 'w-' + id, d: '2026-12-01', entries: [{ id, target: { mode: 'reps' }, sets: [{ w, r: 10, done: true }] }] })
    const S = hist(rec('0597', 40), rec('0178', 12), rec('10671', 50))
    const lineFor = id => lastLine(S, { id, target: { id, mode: 'reps' }, sets: [] })
    expect(lineFor('0598')).toBeNull()
    expect(lineFor('0597')).toBe('上次 40 kg × 10 × 1 组')
    expect(lineFor('0584')).toBeNull()
    expect(lineFor('0178')).toBe('上次 12 kg × 10 × 1 组')
    expect(lineFor('0025')).toBeNull()
    expect(lineFor('10671')).toBe('上次 50 kg × 10 × 1 组')
  })

  it('已核实的卧推 20 kg 含杆是旧记录：计划没写重量就留空，它只在历史参考里', () => {
    const old = { id: 'w0', d: '2026-11-20', entries: [{ id: '0025', target: { mode: 'reps' }, sets: [{ w: 20, r: 10, done: true }, { w: 20, r: 10, done: true }, { w: 20, r: 10, done: true }] }] }
    const planned = { id: '0025', target: { id: '0025', mode: 'reps', sets: 4, reps: 12, repsMin: 8, point: 'eq-29' }, sets: [{ w: 20, r: 12 }, { w: 20, r: 12 }, { w: 20, r: 12 }, { w: 20, r: 12 }] }
    // 计划指定了卧推架，旧记录没写是哪一台：不做参考。
    expect(lastLine(state({ workouts: [old] }), planned)).toBeNull()
    expect(suggestLine(planned, { unit: 'kg' })).toBe('4 组 · 8–12')
    expect(planRowLabel(planned, planned.sets[0], 0, { unit: 'kg' })).toBe('8–12')
    // 同一台器械上记的：才给参考，而且只是参考——建议里仍然只有计划自己的数字。
    const same = { ...old, entries: [{ ...old.entries[0], target: { mode: 'reps', point: 'eq-29' } }] }
    expect(lastLine(state({ workouts: [same] }), planned)).toBe('上次 20 kg × 10 × 3 组')
    expect(suggestLine(planned, { unit: 'kg' })).toBe('4 组 · 8–12')
  })
})

describe('计划建议只读计划自己的数字', () => {
  it('计划没写重量就留空，次数仍显示目标；计划自己写了重量的照写', () => {
    const e = { id: '8375', target: { id: '8375', mode: 'reps', sets: 4, reps: 12, repsMin: 10 }, planned: { sets: 4, reps: 12, repsMin: 10 }, sets: [{ w: 0, r: 12 }, { w: 0, r: 12 }] }
    expect(suggestLine(e, { unit: 'kg' })).toBe('2 组 · 10–12')
    const timed = { id: '0463', target: { id: '0463', mode: 'time', sets: 1, sec: 45, bodyweight: true }, sets: [{ sec: 45, w: 0 }] }
    expect(suggestLine(timed, { unit: 'kg' })).toBe('1 组 · 0:45')
    const own = { id: '0025', target: { id: '0025', mode: 'reps', sets: 3, reps: 8, weight: 60 }, sets: [{ w: 60, r: 8 }] }
    expect(suggestLine(own, { unit: 'kg' })).toBe('1 组 · 60 kg × 8')
  })

  it('完成组数只从当天实际训练记录读取', () => {
    const r = { id: 'r1', name: '推胸', ex: [{ id: '0025', sets: 3, reps: 8, mode: 'reps' }] }
    const S = state({ routines: [r], week: { [weekday]: ['r1'] } })
    expect(todayView(S, iso).rows[0]).toMatchObject({ done: 0, total: 3, complete: false })
    const withLog = { ...S, workouts: [{ id: 'w', d: iso, routineIds: ['r1'], entries: [{ id: '0025', target: { mode: 'reps' }, sets: [{ w: 60, r: 8, done: true }, { w: 60, r: 8, done: true }, { w: 60, r: 8, done: false }] }] }] }
    const v = todayView(withLog, iso)
    expect(v.rows[0]).toMatchObject({ done: 2, total: 3, complete: false })
    expect(v.progress).toEqual({ done: 2, total: 3, pct: 67 })
  })

  it('进行中的训练和当天排程不是一回事时，页面要说清楚', () => {
    const r1 = { id: 'r1', name: '推胸', ex: [{ id: BENCH, sets: 3, reps: 8, weight: 60 }] }
    const r2 = { id: 'r2', name: '拉背', ex: [{ id: '0293', sets: 2, reps: 10 }] }
    const S = state({ routines: [r1, r2], week: { [weekday]: ['r2'] }, active: liveSession() })
    const v = todayView(S, iso)
    expect(v.live).toBe(true)
    expect(v.differs).toBe(true)
    expect(v.liveName).toBe('推胸')
    expect(v.schedule.names).toEqual(['拉背'])
    // 排程和进行中的训练一致时不多说。
    const same = state({ routines: [r1], week: { [weekday]: ['r1'] }, active: liveSession() })
    expect(todayView(same, iso).differs).toBe(false)
  })
})
