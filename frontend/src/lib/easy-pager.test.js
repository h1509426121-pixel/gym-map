import { describe, expect, it } from 'vitest'
import { lockOf, targetOf, offsetOf, stationOf, STATIONS, SLOP_PX, COMMIT_FRACTION } from './easy-pager.js'

const WIDTH = 400

describe('lockOf', () => {
  it('waits until the finger has moved past the slop', () => {
    expect(lockOf(SLOP_PX - 1, SLOP_PX - 1)).toBeNull()
    expect(lockOf(0, 0)).toBeNull()
  })

  it('claims a sideways drag and gives a scroll back', () => {
    expect(lockOf(30, 4)).toBe('go')
    expect(lockOf(-30, -4)).toBe('go')
    expect(lockOf(4, 30)).toBe('abort')
    expect(lockOf(-12, 40)).toBe('abort')
  })
})

describe('targetOf', () => {
  it('stays where it is when the drag is short and slow', () => {
    expect(targetOf({ index: 1, dx: 40, width: WIDTH, vx: 0.1, count: 4 })).toBe(1)
  })

  it('moves one station when the drag passes the commit distance', () => {
    expect(targetOf({ index: 1, dx: -(WIDTH * COMMIT_FRACTION + 1), width: WIDTH, vx: 0, count: 4 })).toBe(2)
    expect(targetOf({ index: 1, dx: WIDTH * COMMIT_FRACTION + 1, width: WIDTH, vx: 0, count: 4 })).toBe(0)
  })

  it('moves on a flick that is short but fast', () => {
    expect(targetOf({ index: 1, dx: -30, width: WIDTH, vx: -0.8, count: 4 })).toBe(2)
  })

  it('never leaves the ribbon', () => {
    expect(targetOf({ index: 0, dx: WIDTH, width: WIDTH, vx: 1, count: 4 })).toBe(0)
    expect(targetOf({ index: 3, dx: -WIDTH, width: WIDTH, vx: -1, count: 4 })).toBe(3)
  })

  it('does nothing without a width or with a single station', () => {
    expect(targetOf({ index: 1, dx: -300, width: 0, vx: -2, count: 4 })).toBe(1)
    expect(targetOf({ index: 0, dx: -300, width: WIDTH, vx: -2, count: 1 })).toBe(0)
  })
})

describe('offsetOf', () => {
  it('follows the finger from the current station', () => {
    expect(offsetOf({ index: 1, dx: -50, width: WIDTH, count: 4 })).toBe(-WIDTH - 50)
    expect(offsetOf({ index: 2, dx: 30, width: WIDTH, count: 4 })).toBe(-2 * WIDTH + 30)
  })

  it('holds back at both ends of the ribbon', () => {
    expect(offsetOf({ index: 0, dx: 100, width: WIDTH, count: 4 })).toBe(30)
    expect(offsetOf({ index: 3, dx: -100, width: WIDTH, count: 4 })).toBe(-3 * WIDTH - 30)
  })
})

describe('the stations', () => {
  it('are the three entries with 训练 split into its two halves', () => {
    expect(STATIONS.map(s => s.path)).toEqual(['/recovery', '/training', '/plan', '/data'])
  })

  it('reads a path as its station, and an unknown one as today', () => {
    expect(stationOf('/recovery')).toBe(0)
    expect(stationOf('/training')).toBe(1)
    expect(stationOf('/plan')).toBe(2)
    expect(stationOf('/data')).toBe(3)
    expect(stationOf('/history')).toBe(1)
    expect(stationOf(undefined)).toBe(1)
  })
})
