import { describe, expect, it } from 'vitest'
import {
  PORTRAIT_FLOOR, PORTRAIT_STATIONS, PORTRAIT_STAIRS, portraitBounds, stationLines, presentationType,
  stationVisible, symbolPath, nameTypography, hasPortraitLayout, hitStation,
} from './easy-gymmap-portrait.js'

const inFloor = b => b.x >= 0 && b.y >= 0 && b.x + b.width <= PORTRAIT_FLOOR.width && b.y + b.height <= PORTRAIT_FLOOR.height

describe('竖版示意图的几何', () => {
  it('内置场馆的每台器械都有竖版位置，且都在场地里', () => {
    const ids = Object.keys(PORTRAIT_STATIONS)
    expect(ids).toHaveLength(49)
    for (const id of ids) {
      const b = portraitBounds(id)
      expect(b, id).toBeTruthy()
      expect(inFloor(b), id).toBe(true)
      expect(stationLines(id).length, id).toBeGreaterThan(0)
    }
  })

  it('楼梯口在左下角', () => {
    expect(PORTRAIT_STAIRS).toHaveLength(2)
    for (const b of PORTRAIT_STAIRS) expect(inFloor(b)).toBe(true)
  })

  it('画法：普通器械写名字，训练凳按需出现，三种杠铃器械画符号', () => {
    expect(presentationType('eq-09')).toBe('label')
    expect(presentationType('eq-33a')).toBe('on-demand')
    expect(presentationType('eq-30a')).toBe('smith')
    expect(presentationType('eq-r01')).toBe('bar-rack')
    expect(presentationType('eq-32')).toBe('fixed-bar')
    expect(stationVisible('eq-33a')).toBe(false)
    expect(stationVisible('eq-33a', true)).toBe(true)
    expect(stationVisible('eq-09')).toBe(true)
    expect(symbolPath('label', portraitBounds('eq-09'))).toBeNull()
  })

  it('符号路径落在各自的卡片里', () => {
    for (const [id, type] of [['eq-30a', 'smith'], ['eq-r01', 'bar-rack'], ['eq-32', 'fixed-bar']]) {
      const b = portraitBounds(id)
      const d = symbolPath(type, b)
      expect(d, id).toBeTruthy()
      // 只看绝对坐标（M x y）；v8 之类的相对位移不参与判断。
      const points = [...d.matchAll(/M(-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?)/g)].map(m => [Number(m[1]), Number(m[2])])
      expect(points.length, id).toBeGreaterThan(0)
      for (const [x, y] of points) {
        expect(x >= b.x - 0.01 && x <= b.x + b.width + 0.01, `${id} x ${x}`).toBe(true)
        expect(y >= b.y - 0.01 && y <= b.y + b.height + 0.01, `${id} y ${y}`).toBe(true)
      }
    }
  })
})

describe('名字的字号', () => {
  it('按最宽的一行和行数收紧，不超过上限', () => {
    // 28 宽、74 高、两行各两个字：宽度决定字号。
    expect(nameTypography(28, 74, [2, 2], 14)).toBeCloseTo(12, 5)
    // 名字太长时按宽度缩小。
    expect(nameTypography(28, 74, [6], 14)).toBeLessThan(5)
    // 行数多时按高度收紧。
    expect(nameTypography(28, 30, [2, 2, 2], 14)).toBeLessThan(8)
    expect(nameTypography(28, 74, [2, 2], 8)).toBe(8)
  })
})

describe('能不能画成竖版示意图', () => {
  it('内置场馆可以，其它地图不行', () => {
    const legacy = Object.keys(PORTRAIT_STATIONS).map(id => ({ id }))
    expect(hasPortraitLayout(legacy)).toBe(true)
    expect(hasPortraitLayout(legacy.slice(0, 5))).toBe(false)
    expect(hasPortraitLayout([{ id: 'a' }, { id: 'b' }])).toBe(false)
    expect(hasPortraitLayout(null)).toBe(false)
    // 混入几台不认识的器械仍然可以（它们在平面图上才看得到）。
    expect(hasPortraitLayout([...legacy, { id: 'new-1' }, { id: 'new-2' }])).toBe(true)
  })
})

describe('点中哪一台', () => {
  const stations = [
    { item: { id: 'eq-09' }, bounds: portraitBounds('eq-09') },
    { item: { id: 'eq-08' }, bounds: portraitBounds('eq-08') },
  ]

  it('点在卡片里就是那一台', () => {
    const b = portraitBounds('eq-09')
    expect(hitStation(stations, { x: b.x + 5, y: b.y + 5 }, 1)?.item.id).toBe('eq-09')
  })

  it('点在卡片外一点（手指不准）也算最近的那一台', () => {
    const b = portraitBounds('eq-09')
    expect(hitStation(stations, { x: b.x - 4, y: b.y + 10 }, 1)?.item.id).toBe('eq-09')
    expect(hitStation(stations, { x: b.x - 40, y: b.y + 10 }, 1)).toBeNull()
  })

  it('两台一样近时不猜', () => {
    const a = portraitBounds('eq-09'), b = portraitBounds('eq-08')
    const gap = (a.x + a.width + b.x) / 2
    expect(hitStation(stations, { x: gap, y: a.y + 10 }, 1)).toBeNull()
  })
})
