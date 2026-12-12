import { describe, it, expect } from 'vitest'
import {
  sanitizeSvg, basemapHref, normalizeItem, normalizeMap, emptyMap, parseGymMap, fromLegacy, exportMap,
  searchItems, itemsForExercise, withItem, withoutItem, withItemPatch, linkExercise, unlinkExercise,
  mapSummary, mapsOf, mapById, newItemId, newMapId, MAP_FORMAT, MIN_ITEM, MAX_ITEMS,
} from './easy-gymmap.js'

const item = (over = {}) => ({ id: 'eq-01', label: '坐姿推胸机', x: 10, y: 20, w: 100, h: 80, exIds: ['10671'], ...over })

describe('sanitizeSvg', () => {
  it('keeps ordinary drawing and drops scripts, handlers and outside references', () => {
    const out = sanitizeSvg(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10" onload="steal()">
      <style>.a{fill:#123}</style>
      <rect class="a" width="10" height="10" onclick="x()" style="fill:#456"/>
      <a href="https://example.com"><text>hi</text></a>
      <image href="javascript:alert(1)"/>
      <script>alert(1)</script>
      <foreignObject><div/></foreignObject>
      <animate attributeName="href" to="javascript:alert(2)"/>
      <use href="#ok"/>
    </svg>`)
    expect(out).toContain('<rect')
    expect(out).toContain('.a{fill:#123}')
    expect(out).toContain('style="fill:#456"')
    expect(out).toContain('href="#ok"')
    expect(out).not.toMatch(/onload|onclick|<script|foreignObject|<animate|javascript:|example\.com/i)
  })

  it('drops a style block that reaches outside', () => {
    const out = sanitizeSvg('<svg><style>@import url(http://x/y.css);</style><rect/></svg>')
    expect(out).not.toContain('@import')
    expect(out).toContain('<rect/>')
  })

  it('refuses what is not an svg, and an oversized one', () => {
    expect(sanitizeSvg('<div>nope</div>')).toBeNull()
    expect(sanitizeSvg('')).toBeNull()
    expect(sanitizeSvg(null)).toBeNull()
    expect(sanitizeSvg('<svg>' + 'x'.repeat(700000) + '</svg>')).toBeNull()
  })

  it('accepts a prolog, a doctype and comments in front of the svg', () => {
    const out = sanitizeSvg('<?xml version="1.0"?><!DOCTYPE svg><!-- c --><svg viewBox="0 0 4 4"><rect/></svg>')
    expect(out.startsWith('<svg')).toBe(true)
    expect(out).toContain('<rect/>')
  })
})

describe('basemapHref', () => {
  it('encodes svg, passes an image through, and has nothing for none', () => {
    expect(basemapHref({ kind: 'svg', data: '<svg/>' })).toBe('data:image/svg+xml;charset=utf-8,' + encodeURIComponent('<svg/>'))
    expect(basemapHref({ kind: 'image', data: 'data:image/png;base64,AAA' })).toBe('data:image/png;base64,AAA')
    expect(basemapHref({ kind: 'none' })).toBeNull()
    expect(basemapHref(null)).toBeNull()
  })
})

describe('normalizeItem', () => {
  it('needs an id, a label and a position', () => {
    expect(normalizeItem({ label: 'x', x: 1, y: 1 })).toBeNull()
    expect(normalizeItem({ id: 'a', x: 1, y: 1 })).toBeNull()
    expect(normalizeItem({ id: 'a', label: 'x', y: 1 })).toBeNull()
    expect(normalizeItem({ id: 'bad id!', label: 'x', x: 1, y: 1 })).toBeNull()
    expect(normalizeItem(null)).toBeNull()
  })

  it('keeps the id, clamps the size, dedups exercises and defaults the kind', () => {
    const out = normalizeItem(item({ id: 'eq-09', kind: 'weird', w: 1, h: -5, exIds: ['1', '1', 'bad id', '2'], off: 'yes' }))
    expect(out.id).toBe('eq-09')
    expect(out.kind).toBe('other')
    expect(out.w).toBe(MIN_ITEM)
    expect(out.h).toBe(MIN_ITEM)
    expect(out.exIds).toEqual(['1', '2'])
    expect(out.off).toBe(false)
  })

  it('reads legacy bounds and display code', () => {
    const out = normalizeItem({ id: 'eq-1', name: '提踵机', displayCode: 'B01', bounds: { x: 5, y: 6, width: 40, height: 30 } })
    expect(out).toMatchObject({ id: 'eq-1', code: 'B01', label: '提踵机', x: 5, y: 6, w: 40, h: 30 })
  })
})

describe('normalizeMap', () => {
  it('keeps the first of two items with one id and caps the count', () => {
    const many = Array.from({ length: MAX_ITEMS + 5 }, (_, i) => item({ id: `eq-${i}`, label: `器械 ${i}` }))
    const out = normalizeMap({ name: '馆', items: [{ ...item({ id: 'dup' }), label: '先' }, { ...item({ id: 'dup' }), label: '后' }, ...many] })
    expect(out.items.filter(i => i.id === 'dup')).toHaveLength(1)
    expect(out.items.find(i => i.id === 'dup').label).toBe('先')
    expect(out.items.length).toBe(MAX_ITEMS)
  })

  it('sanitizes an svg basemap and refuses an image that is not a data url', () => {
    const ok = normalizeMap({ name: '馆', basemap: { kind: 'svg', data: '<svg onload="x()"><rect/></svg>', w: 100, h: 200 }, items: [] })
    expect(ok.basemap.kind).toBe('svg')
    expect(ok.basemap.data).not.toContain('onload')
    expect(ok.basemap.w).toBe(100)
    const bad = normalizeMap({ name: '馆', basemap: { kind: 'image', data: 'https://example.com/a.png', w: 10, h: 10 }, items: [] })
    expect(bad.basemap.kind).toBe('none')
    const img = normalizeMap({ name: '馆', basemap: { kind: 'image', data: 'data:image/png;base64,AAAA', w: 10, h: 10 }, items: [] })
    expect(img.basemap.kind).toBe('image')
  })
})

describe('parseGymMap', () => {
  it('reads the Easy Pro format, including a file that is only text', () => {
    const json = JSON.stringify({ format: MAP_FORMAT, v: 1, name: '二楼', basemap: { kind: 'none', w: 1920, h: 1145 }, items: [item()] })
    const r = parseGymMap(json)
    expect(r.ok).toBe(true)
    expect(r.report.source).toBe('easy')
    expect(r.map.items).toHaveLength(1)
    expect(r.map.basemap).toMatchObject({ kind: 'none', w: 1920, h: 1145 })
  })

  it('refuses what is not a map, and says why', () => {
    expect(parseGymMap('{oops')).toEqual({ ok: false, error: 'not-json' })
    expect(parseGymMap('[1,2]')).toEqual({ ok: false, error: 'not-object' })
    expect(parseGymMap({ format: 'something-else', items: [] })).toEqual({ ok: false, error: 'unknown-format' })
    expect(parseGymMap({ hello: 'world' })).toEqual({ ok: false, error: 'not-a-map' })
  })

  it('reports items it had to drop, and a rejected basemap', () => {
    const r = parseGymMap({ format: MAP_FORMAT, name: 'x', basemap: { kind: 'svg', data: '<div/>' }, items: [item(), { label: '无 id', x: 1, y: 1 }, { id: 'eq-2', label: '无坐标' }] })
    expect(r.ok).toBe(true)
    expect(r.map.items).toHaveLength(1)
    expect(r.report.dropped.map(d => d.why)).toEqual(['no-id', 'invalid'])
    expect(r.report.warnings).toContain('basemap-rejected')
  })

  it('converts the legacy equipment.json and never guesses an exercise link', () => {
    const legacy = {
      floor: 2, viewBox: [0, 0, 1920, 1145],
      equipment: [
        { id: 'eq-09', displayCode: 'A01', name: '腹部举腿机', actionName: '器械举腿', zone: 'A', category: 'machine', bounds: { x: 57.5, y: 155, width: 105, height: 110 } },
        { id: 'eq-31', displayCode: 'G02', name: '哑铃区', suggestedMoves: ['dumbbell-curl', 'unknown-move'], zone: 'G', category: 'free_weight_station', bounds: { x: 1038, y: 985, width: 371, height: 79 }, weightMode: 'dumbbell' },
        { id: 'eq-x', displayCode: 'Z01', name: '没有坐标' },
      ],
    }
    const r = parseGymMap(legacy, { moveExIds: { '器械举腿': ['5107'], 'dumbbell-curl': ['0294'] } })
    expect(r.ok).toBe(true)
    expect(r.report.source).toBe('legacy')
    expect(r.map.name).toBe('2 楼健身房')
    expect(r.map.basemap).toMatchObject({ kind: 'none', w: 1920, h: 1145 })
    expect(r.map.items.map(i => i.id)).toEqual(['eq-09', 'eq-31'])
    expect(r.map.items[0].exIds).toEqual(['5107'])
    expect(r.map.items[1].exIds).toEqual(['0294'])
    expect(r.map.items[1].kind).toBe('free')
    expect(r.map.items[1].load).toBe('dumbbell')
    expect(r.report.unmapped).toEqual(['unknown-move'])
    expect(r.report.dropped).toEqual([{ id: 'eq-x', label: '没有坐标', why: 'no-bounds' }])
  })
})

describe('search and association', () => {
  const map = normalizeMap({
    name: '馆',
    items: [
      item({ id: 'eq-1', label: '坐姿推胸机', code: 'A04', zone: 'A', kind: 'machine', exIds: ['10671'] }),
      item({ id: 'eq-2', label: '哑铃区', code: 'G02', zone: 'G', kind: 'free', exIds: ['0294', '0334'] }),
      item({ id: 'eq-3', label: '杠铃杆收纳架', code: 'F03', zone: 'F', kind: 'storage', exIds: [] }),
    ],
  })

  it('finds by name, code, zone and linked exercise name', () => {
    expect(searchItems(map, { q: '推胸' }).map(i => i.id)).toEqual(['eq-1'])
    expect(searchItems(map, { q: 'g02' }).map(i => i.id)).toEqual(['eq-2'])
    expect(searchItems(map, { q: 'F 区' }).map(i => i.id)).toEqual(['eq-3'])
    expect(searchItems(map, { q: '侧平举', nameOf: id => (id === '0334' ? '哑铃侧平举' : '推胸') }).map(i => i.id)).toEqual(['eq-2'])
    expect(searchItems(map, { q: '侧平举' })).toEqual([])
  })

  it('filters by kind and by exercise', () => {
    expect(searchItems(map, { kind: 'free' }).map(i => i.id)).toEqual(['eq-2'])
    expect(searchItems(map, { kind: 'all' })).toHaveLength(3)
    expect(searchItems(map, { exId: '0334' }).map(i => i.id)).toEqual(['eq-2'])
    expect(itemsForExercise(map, '10671').map(i => i.id)).toEqual(['eq-1'])
    expect(itemsForExercise(map, 'nope')).toEqual([])
  })
})

describe('editing keeps ids and never mutates the map', () => {
  const map = normalizeMap({ name: '馆', items: [item({ id: 'eq-1', kind: 'machine' })] })

  it('adds, patches, moves and removes', () => {
    const added = withItem(map, normalizeItem(item({ id: 'eq-2', label: '新器械' })))
    expect(map.items).toHaveLength(1)
    expect(added.items.map(i => i.id)).toEqual(['eq-1', 'eq-2'])
    const moved = withItemPatch(added, 'eq-1', { x: 300, y: 400, off: true })
    expect(moved.items.find(i => i.id === 'eq-1')).toMatchObject({ x: 300, y: 400, off: true, label: '坐姿推胸机' })
    expect(withItemPatch(added, 'missing', { x: 1 })).toBe(added)
    expect(withoutItem(added, 'eq-2').items.map(i => i.id)).toEqual(['eq-1'])
  })

  it('links and unlinks exercises without touching the original', () => {
    const linked = linkExercise(map, 'eq-1', '0025')
    expect(linked.items[0].exIds).toEqual(['10671', '0025'])
    expect(map.items[0].exIds).toEqual(['10671'])
    expect(linkExercise(linked, 'eq-1', '0025')).toBe(linked)
    expect(unlinkExercise(linked, 'eq-1', '10671').items[0].exIds).toEqual(['0025'])
    expect(linkExercise(map, 'eq-1', 'bad id')).toBe(map)
  })

  it('summarizes', () => {
    const m = withItemPatch(withItem(map, normalizeItem(item({ id: 'eq-2', kind: 'free', exIds: [] }))), 'eq-2', { off: true })
    expect(mapSummary(m)).toEqual({ total: 2, off: 1, linked: 1, kinds: { machine: 1, free: 1 } })
  })
})

describe('export and state reading', () => {
  it('round-trips through export and import without losing ids, positions or links', () => {
    const map = normalizeMap({
      name: '二楼健身房',
      basemap: { kind: 'svg', data: '<svg viewBox="0 0 1920 1145"><rect/></svg>', w: 1920, h: 1145 },
      items: [item({ id: 'eq-09', code: 'A01', exIds: ['5107'], off: true }), item({ id: 'eq-31', code: 'G02', x: 1038, y: 985, w: 371, h: 79 })],
    })
    const back = parseGymMap(exportMap(map))
    expect(back.ok).toBe(true)
    expect(back.map.name).toBe('二楼健身房')
    expect(back.map.basemap.kind).toBe('svg')
    expect(back.map.items).toEqual(map.items)
  })

  it('reads the maps of a state, and tolerates an old copy without them', () => {
    const S = { gymMaps: { 'map-a': { name: 'A', items: [] }, 'map-b': null } }
    expect(mapsOf(S).map(x => x.id)).toEqual(['map-a'])
    expect(mapById(S, 'map-a').name).toBe('A')
    expect(mapById(S, 'map-b')).toBeNull()
    expect(mapsOf({})).toEqual([])
    expect(mapsOf(null)).toEqual([])
  })

  it('makes ids that are safe to store', () => {
    expect(newItemId(1700000000000)).toMatch(/^eq-[a-z0-9]+$/)
    expect(newMapId(1700000000000)).toMatch(/^map-[a-z0-9]+$/)
    expect(newItemId()).not.toBe(newItemId())
  })

  it('starts an empty map at the default size', () => {
    const m = emptyMap('新馆')
    expect(m).toMatchObject({ v: 1, name: '新馆', items: [], basemap: { kind: 'none' } })
  })
})
