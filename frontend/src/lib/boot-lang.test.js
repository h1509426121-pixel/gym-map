import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { describe, expect, it } from 'vitest'
import { RTL_LANGS } from './i18n-core.js'

const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8')
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1]

// `saved` is what localStorage holds under gym_state_v1: a copy as an object, the raw text of one
// that cannot be read, or null for a device that has nothing saved yet.
function firstPaint(saved, language, { dark = false } = {}) {
  const documentElement = { lang: 'en', dir: 'ltr', dataset: {} }
  const meta = { content: '#0c0e12' }
  runInNewContext(script, {
    localStorage: { getItem: () => (saved === null || typeof saved === 'string' ? saved : JSON.stringify(saved)) },
    navigator: { language },
    document: { documentElement, querySelector: () => meta },
    window: { addEventListener() {}, matchMedia: q => ({ matches: dark && /prefers-color-scheme: dark/.test(q) }) },
    setTimeout() {},
  })
  return { lang: documentElement.lang, dir: documentElement.dir, theme: documentElement.dataset.theme, themeColor: meta.content }
}

describe('direction before the app loads', () => {
  it.each([...RTL_LANGS])('%s is RTL for a saved profile and for a new browser', lang => {
    expect(firstPaint({ lang }, 'en-US')).toMatchObject({ lang, dir: 'rtl' })
    expect(firstPaint(null, `${lang}-IR`)).toMatchObject({ lang, dir: 'rtl' })
  })

  it('keeps an explicit English choice on a Persian browser', () => {
    expect(firstPaint({ lang: 'en' }, 'fa-IR')).toMatchObject({ lang: 'en', dir: 'ltr' })
  })

  it('uses LTR for other browsers', () => {
    expect(firstPaint(null, 'de-DE')).toMatchObject({ lang: 'en', dir: 'ltr' })
  })
})

describe('theme before the app loads', () => {
  it('puts a saved profile\'s own theme on the page, and the status bar with it', () => {
    expect(firstPaint({ theme: 'light' }, 'zh-CN')).toMatchObject({ theme: 'light', themeColor: '#f2f2f7' })
    expect(firstPaint({ theme: 'dark' }, 'zh-CN')).toMatchObject({ theme: 'dark', themeColor: '#000000' })
  })

  it('follows the device for a profile on "system"', () => {
    expect(firstPaint({ theme: 'system' }, 'zh-CN', { dark: true })).toMatchObject({ theme: 'dark' })
    expect(firstPaint({ theme: 'system' }, 'zh-CN')).toMatchObject({ theme: 'light' })
  })

  it('keeps the store\'s default for a saved copy that says nothing about its theme', () => {
    expect(firstPaint({}, 'zh-CN')).toMatchObject({ theme: 'dark' })
  })

  it('starts light on a device with nothing saved, and on one whose copy cannot be read', () => {
    expect(firstPaint(null, 'zh-CN')).toMatchObject({ theme: 'light' })
    expect(firstPaint('{not json', 'zh-CN')).toMatchObject({ theme: 'light' })
  })
})
