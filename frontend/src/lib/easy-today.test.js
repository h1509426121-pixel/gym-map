// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { DEF } from '../store/useStore.js'
import { todayISO } from './format.js'
import { entryProgress, lastLine, liveActive, orderRows, suggestLine, todayView } from './easy-today.js'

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
