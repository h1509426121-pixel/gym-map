import { describe, it, expect } from 'vitest'
import { EXIDX } from './exercises.js'
import { legacyVenue, LEGACY_MOVE_EXIDS } from './easy-gymmap-venue.js'
import { parseGymMap, exportMap } from './easy-gymmap.js'

// 内置场馆（原有二楼健身房）必须真的能用：器械在、底图在、关联的动作在动作库里。

describe('内置场馆', () => {
  const { map, report } = legacyVenue()

  it('keeps every equipment of the old venue, with its own id and code', () => {
    expect(map.name).toBe('二楼健身房')
    expect(map.items.length).toBe(report.items)
    expect(map.items.length).toBeGreaterThanOrEqual(45)
    const ids = new Set(map.items.map(i => i.id))
    expect(ids.size).toBe(map.items.length)
    expect(map.items.every(i => i.id.startsWith('eq-'))).toBe(true)
    expect(map.items.filter(i => i.code).length).toBeGreaterThan(30)
  })

  it('has a sanitized svg basemap of the plan size', () => {
    expect(map.basemap.kind).toBe('svg')
    expect(map.basemap.w).toBe(1920)
    expect(map.basemap.h).toBe(1145)
    expect(map.basemap.data.startsWith('<svg')).toBe(true)
    expect(map.basemap.data).not.toMatch(/<script|onload=|onclick=|javascript:/i)
  })

  it('links exercises that exist in the catalogue, and says which ones it could not link', () => {
    const linked = map.items.filter(i => i.exIds.length)
    expect(linked.length).toBeGreaterThan(30)
    for (const item of map.items) for (const id of item.exIds) expect(EXIDX[id], `动作 ${id}（${item.label}）`).toBeTruthy()
    // 动作库里没有对应器械动作的，器械照样导入，只是没有关联。
    expect(report.unmapped).toContain('臀部深蹲')
    expect(map.items.find(i => i.label.includes('臀部深蹲')).exIds).toEqual([])
  })

  it('names no exercise id that is not in the catalogue', () => {
    for (const ids of Object.values(LEGACY_MOVE_EXIDS)) for (const id of ids) expect(EXIDX[id], id).toBeTruthy()
  })

  it('survives a round trip through export and import unchanged', () => {
    const back = parseGymMap(exportMap(map))
    expect(back.ok).toBe(true)
    expect(back.map.items).toEqual(map.items)
    expect(back.map.basemap.kind).toBe('svg')
  })
})
