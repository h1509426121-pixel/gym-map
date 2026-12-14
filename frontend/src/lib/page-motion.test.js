import { expect, it } from 'vitest'
import { pageMotion } from './page-motion.js'

it('slides a settings page in from the right and its parent back in from the left', () => {
  expect(pageMotion('/settings', '/settings/workout', 'PUSH')).toBe('push')
  expect(pageMotion('/settings/workout', '/settings', 'POP')).toBe('pop')
})

it('keeps the fade for tabs, fresh loads, siblings and back into a deeper page', () => {
  expect(pageMotion(null, '/settings', 'POP')).toBe('fade')
  expect(pageMotion('/', '/settings', 'PUSH')).toBe('fade')
  expect(pageMotion('/settings/workout', '/settings/data', 'PUSH')).toBe('fade')
  expect(pageMotion('/settings', '/settings/workout', 'POP')).toBe('fade')
  expect(pageMotion('/settings/account', '/settings', 'PUSH')).toBe('fade')
  expect(pageMotion('/settingsx', '/settings', 'POP')).toBe('fade')
})

// Easy Pro's own pages are second-level pages whatever their path looks like (lib/easy-nav.js).
// They used to fade in and out, because a URL prefix could not say where they sit.
it('slides a feature page in from the right, from wherever it is opened', () => {
  for (const [from, to] of [
    ['/settings', '/training-prefs'], ['/settings', '/sync'], ['/settings', '/xiaomi'], ['/settings', '/account'], ['/settings', '/gym-map'],
    ['/data', '/history'], ['/data', '/data/body'], ['/data', '/data/analysis'], ['/data', '/health'], ['/data', '/account'], ['/data', '/recover'], ['/data', '/migrate'],
    ['/training', '/gym-map'], ['/training', '/profiles'], ['/plan', '/plan/loop'], ['/plan', '/library'],
    ['/recovery', '/recovery/muscles'], ['/recovery', '/recovery/about'], ['/recovery', '/recovery/muscle/chest'],
    ['/recovery/muscles', '/recovery/muscle/chest'], ['/plan', '/plan/r/1'],
    ['/recovery', '/settings'], ['/training', '/settings'], ['/data', '/settings'],
  ]) expect(pageMotion(from, to, 'PUSH'), `${from} → ${to}`).toBe('push')
})

// Back pops only when the page it returns to sits higher: a second-level page opened from another
// second-level page is a sibling of it, and siblings fade, as they do in Settings.
it('slides back to the page it returns to when that page sits higher', () => {
  for (const [from, to] of [
    ['/training-prefs', '/settings'], ['/sync', '/settings'], ['/xiaomi', '/settings'], ['/account', '/settings'], ['/gym-map', '/settings'],
    ['/settings/about', '/settings'], ['/settings/privacy', '/settings'],
    ['/recovery/muscle/chest', '/recovery/muscles'],
  ]) expect(pageMotion(from, to, 'POP'), `${from} → ${to}`).toBe('pop')
})

it('never animates a first-level page in: it is shown in place', () => {
  for (const to of ['/recovery', '/training', '/plan', '/data']) {
    expect(pageMotion('/settings', to, 'POP'), to).toBe('none')
    expect(pageMotion('/history', to, 'POP'), to).toBe('none')
    expect(pageMotion('/gym-map', to, 'POP'), to).toBe('none')
    expect(pageMotion('/data', '/recovery', 'REPLACE'), to).toBe('none')
  }
})

it('keeps the fade between pages on one level, and for a forward move to a shallower page', () => {
  for (const [from, to, type] of [
    ['/sync', '/backup', 'PUSH'], ['/sync', '/recover', 'PUSH'], ['/account', '/sync', 'PUSH'], ['/account', '/xiaomi', 'PUSH'], ['/data/body', '/xiaomi', 'PUSH'],
    ['/data/body', '/health', 'PUSH'], ['/xiaomi', '/health', 'PUSH'], ['/settings/workout', '/settings/data', 'PUSH'], ['/settings/look', '/settings/privacy', 'PUSH'],
    ['/recovery/muscles', '/recovery/about', 'PUSH'], ['/plan/r/1', '/plan/r/2', 'PUSH'],
    ['/sync', '/backup', 'POP'], ['/account', '/sync', 'POP'], ['/data/body', '/xiaomi', 'POP'], ['/settings/workout', '/settings/data', 'POP'],
    ['/xiaomi', '/settings/privacy', 'POP'], ['/gym-map', '/plan/r/1', 'POP'], ['/sync', '/account', 'POP'], ['/sync', '/history', 'POP'],
    ['/recover', '/sync', 'POP'], ['/migrate', '/sync', 'POP'], ['/xiaomi', '/data/body', 'POP'], ['/xiaomi', '/account', 'POP'], ['/health', '/xiaomi', 'POP'],
    ['/health', '/data/body', 'POP'], ['/account', '/profiles', 'POP'], ['/profiles', '/account', 'POP'],
    ['/settings', '/sync', 'POP'], ['/data', '/history', 'POP'], ['/plan', '/plan/r/1', 'POP'], ['/training', '/gym-map', 'POP'],
    ['/settings/account', '/settings', 'PUSH'], ['/settings/advanced', '/settings/workout', 'POP'], ['/plan/r/1', '/gym-map', 'PUSH'],
  ]) expect(pageMotion(from, to, type), `${from} → ${to} (${type})`).toBe('fade')
})

// Settings → Reminders on Android in the light theme (Discord, 1.4.3): the page that slid in kept
// its slide's background and edge shadow for as long as it stayed open, a shadowed box inset by
// #app's padding and only as tall as its rows. The page itself keeps its class (`vpush`) after
// the slide, so whatever only belongs to the slide lives in the keyframes, which end with it.
it('a page that slid in keeps no background or shadow once the slide is over', async () => {
  const { readFileSync } = await import('node:fs')
  const { resolve } = await import('node:path')
  const css = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
  const rules = [...css.matchAll(/([^{}]*\.page\.v(?:push|pop)[^{}]*)\{([^{}]*)\}/g)]
  expect(rules.length).toBeGreaterThan(0)
  for (const [, selector, body] of rules) {
    expect(body, selector.trim()).not.toMatch(/(^|;)\s*(background|box-shadow)/)
  }
  // Not even while it slides (TestFlight 1.4.4 build 45): the page sits inside #app's side padding,
  // so a background or shadow on it showed as an inset box for the length of the slide.
  for (const name of ['viewpush', 'viewpush-rtl']) {
    const frames = css.match(new RegExp('@keyframes ' + name + '\\{(.*?\\})\\}'))?.[1] || ''
    expect(frames, name).toMatch(/transform/)
    expect(frames, name).not.toMatch(/box-shadow|background/)
  }
})

// 屏幕闪烁的回归闸门（2026-12-14）：页面到达不能从透明开始。上一页在同一帧卸载，新页面若从
// opacity 0 淡入，整屏会先变成背景色再淡入——实测每次打开二级页 2 帧整屏空白 + 约 10 帧半透明。
it('a page that arrives is never see-through', async () => {
  const { readFileSync } = await import('node:fs')
  const { resolve } = await import('node:path')
  const css = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
  for (const name of ['viewfade', 'viewpush', 'viewpop', 'viewpush-rtl', 'viewpop-rtl']) {
    const frames = css.match(new RegExp('@keyframes ' + name + '\\{(.*?\\})\\}'))?.[1] || ''
    expect(frames, name).toMatch(/transform/)
    expect(frames, name).not.toMatch(/opacity/)
  }
})
