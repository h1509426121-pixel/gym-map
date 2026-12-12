import { describe, expect, it, beforeEach } from 'vitest'
import { CORRECTION_LOG_KEY, MAX_PER_WORKOUT, readCorrections, correctionsOf, appendCorrection, clearCorrections, summaryOf } from './easy-corrections.js'

// 这台设备上的更正记录：测试里给一个内存版的 localStorage（Node 自带的那一个不可用）。
const mem = new Map()
const stub = {
  getItem: k => (mem.has(k) ? mem.get(k) : null),
  setItem: (k, v) => { mem.set(k, String(v)) },
  removeItem: k => { mem.delete(k) },
  clear: () => mem.clear(),
}
Object.defineProperty(globalThis, 'localStorage', { value: stub, configurable: true, writable: true })

const record = (w, sets = 1) => ({
  id: 'w1', d: '2026-09-01', start: 1, end: 2, vol: w * 5 * sets,
  entries: [{ id: '0025', sets: Array.from({ length: sets }, () => ({ w, r: 5, done: true })) }],
})

describe('easy-corrections', () => {
  beforeEach(() => mem.clear())

  it('is empty before anything was corrected', () => {
    expect(readCorrections()).toEqual({})
    expect(correctionsOf('w1')).toEqual([])
  })

  it('keeps the version before the correction without its media, and says what came after', () => {
    const before = { ...record(40), media: [{ id: 'p1' }] }
    const list = appendCorrection('w1', before, record(80, 2), 1000)
    expect(list).toHaveLength(1)
    expect(list[0].before).toEqual(record(40))
    expect(list[0].before).not.toHaveProperty('media')
    expect(list[0].summary).toEqual({ exercises: 1, sets: 2, volume: 800 })
    expect(correctionsOf('w1')).toHaveLength(1)
    // 留下的那份是拷贝：之后改动原记录不会改到它。
    before.entries[0].sets[0].w = 999
    expect(correctionsOf('w1')[0].before.entries[0].sets[0].w).toBe(40)
  })

  it('is newest first and keeps only the last few per workout', () => {
    for (let i = 0; i < MAX_PER_WORKOUT + 2; i++) appendCorrection('w1', record(40 + i), record(50 + i), 1000 + i)
    const list = correctionsOf('w1')
    expect(list).toHaveLength(MAX_PER_WORKOUT)
    expect(list[0].at).toBe(1000 + MAX_PER_WORKOUT + 1)
    expect(list.at(-1).at).toBe(1000 + 2)
  })

  it('a broken or missing entry is not a version', () => {
    mem.set(CORRECTION_LOG_KEY, JSON.stringify({ w1: [null, { id: 'x' }, { id: 'y', before: { id: 'w1' } }] }))
    expect(correctionsOf('w1')).toEqual([{ id: 'y', before: { id: 'w1' } }])
    expect(correctionsOf('nope')).toEqual([])
  })

  it('clearing one workout leaves the others alone', () => {
    appendCorrection('w1', record(40), record(80))
    appendCorrection('w2', record(40), record(80))
    expect(clearCorrections('w1')).toEqual([])
    expect(correctionsOf('w1')).toEqual([])
    expect(correctionsOf('w2')).toHaveLength(1)
  })

  it('still answers when storage is missing or unreadable', () => {
    const real = globalThis.localStorage
    Object.defineProperty(globalThis, 'localStorage', { value: undefined, configurable: true, writable: true })
    expect(readCorrections()).toEqual({})
    expect(appendCorrection('w1', record(40), record(80))).toHaveLength(1)
    mem.set(CORRECTION_LOG_KEY, 'not json')
    expect(readCorrections()).toEqual({})
    Object.defineProperty(globalThis, 'localStorage', { value: real, configurable: true, writable: true })
  })

  it('summarises a record by its exercises, done sets and volume', () => {
    expect(summaryOf(record(40, 3))).toEqual({ exercises: 1, sets: 3, volume: 600 })
    expect(summaryOf(null)).toEqual({ exercises: 0, sets: 0, volume: 0 })
  })
})
