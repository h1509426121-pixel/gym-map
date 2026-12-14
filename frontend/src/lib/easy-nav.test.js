import { expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { isStationPath, levelOf, nameOf, routeOf, upOf, PAGE_ROUTES } from './easy-nav.js'
import { STATIONS } from './easy-pager.js'

it('the first-level pages are the four stations, and nothing else is one', () => {
  expect(STATIONS.map(s => s.path).filter(isStationPath)).toEqual(['/recovery', '/training', '/plan', '/data'])
  for (const p of ['/settings', '/history', '/data/body', '/plan/loop', '/gym-map']) expect(isStationPath(p), p).toBe(false)
  expect(levelOf('/data')).toBe(0)
})

it('a path says nothing about its level: the feature pages are second-level pages', () => {
  for (const p of ['/xiaomi', '/training-prefs', '/sync', '/backup', '/recover', '/migrate', '/account', '/profiles', '/gym-map', '/history', '/health',
    '/data/body', '/data/analysis', '/recovery/about', '/settings/about', '/settings/privacy', '/settings/account', '/stats', '/workout']) {
    expect(levelOf(p), p).toBe(2)
  }
  expect(levelOf('/settings')).toBe(1)
  expect(levelOf('/recovery/muscle/chest')).toBe(3)
  expect(levelOf('/xiaomi/device/dev-1')).toBe(3)
  expect(levelOf('/plan/r/abc')).toBe(3)
  expect(levelOf('/plan/prog/abc')).toBe(3)
  // Not a page: a redirect, an unknown path.
  expect(levelOf('/settingsx')).toBeNull()
  expect(levelOf('/')).toBeNull()
  expect(levelOf('/recovery/muscle')).toBeNull()
  expect(levelOf('')).toBeNull()
})

// A route added to App.jsx without a place in the model would fade in from everywhere and have
// nowhere to go back to, so the table is checked against the routes themselves. And the other way
// round: a page that is no longer served leaves the table with it.
it('the model is exactly the pages App.jsx serves', () => {
  const src = readFileSync(fileURLToPath(new URL('../App.jsx', import.meta.url)), 'utf8')
  const routes = [...src.matchAll(/<Route path="([^"]+)"/g)].map(m => m[1])
  const pages = routes.filter(p => p !== '*' && !src.includes(`<Route path="${p}" element={<Navigate`))
  expect(pages.length).toBeGreaterThan(25)
  for (const p of pages) expect(routeOf(p.replace(/:[^/]+/g, 'x')), p).not.toBeNull()
  for (const r of PAGE_ROUTES) expect(pages, r.path).toContain(r.path)
})

it('up is another page of the model, never one below the page itself', () => {
  for (const p of ['/settings', '/xiaomi', '/sync', '/backup', '/recover', '/account', '/profiles', '/gym-map', '/history', '/health', '/migrate', '/training-prefs',
    '/data/body', '/data/analysis', '/recovery/about', '/settings/look', '/recovery/muscle/chest', '/xiaomi/device/dev-1', '/plan/r/1', '/plan/prog/1']) {
    const up = upOf(p)
    expect(routeOf(up), `${p} → ${up}`).not.toBeNull()
    expect(up, p).not.toBe(p)
    expect(levelOf(up), `${p} → ${up}`).toBeLessThanOrEqual(levelOf(p))
  }
  expect(upOf('/data')).toBeNull()
})

it('names a page what a back button that returns to it shows', () => {
  expect(['/recovery', '/training', '/plan', '/data'].map(nameOf)).toEqual(['恢复', '训练', '周计划', '数据'])
  expect(nameOf('/settings')).toBe('设置')
  expect(nameOf('/data/body')).toBe('身体数据')
  expect(nameOf('/sync')).toBe('数据与同步')
  expect(nameOf('/account')).toBe('账户')
  expect(nameOf('/gym-map')).toBe('地图')
  expect(nameOf('/nowhere')).toBeNull()
})
