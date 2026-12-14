import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { describe, expect, it } from 'vitest'
import { RTL_LANGS } from './i18n-core.js'

const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8')
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1]

// The script as the browser runs it, with just enough of a page around it. `saved`: null is a
// device that has never opened the app (store freshState), a string is its saved copy.
function firstPaint(state, language, { saved = JSON.stringify(state), dark = false } = {}) {
  const attrs = {}
  const documentElement = { lang: 'en', dir: 'ltr', setAttribute: (k, v) => { attrs[k] = v } }
  const meta = { content: '' }
  runInNewContext(script, {
    localStorage: { getItem: () => saved },
    navigator: { language },
    document: { documentElement, querySelector: () => meta },
    window: { addEventListener() {}, matchMedia: q => ({ matches: dark && /dark/.test(q) }) },
    setTimeout() {},
  })
  return { lang: documentElement.lang, dir: documentElement.dir, theme: attrs['data-theme'] ?? null, meta: meta.content }
}

describe('direction before the app loads', () => {
  it.each([...RTL_LANGS])('%s is RTL for a saved profile and for a new browser', lang => {
    expect(firstPaint({ lang }, 'en-US')).toMatchObject({ lang, dir: 'rtl' })
    expect(firstPaint({}, `${lang}-IR`)).toMatchObject({ lang, dir: 'rtl' })
  })

  it('keeps an explicit English choice on a Persian browser', () => {
    expect(firstPaint({ lang: 'en' }, 'fa-IR')).toMatchObject({ lang: 'en', dir: 'ltr' })
  })

  it('uses LTR for other browsers', () => {
    expect(firstPaint({}, 'de-DE')).toMatchObject({ lang: 'en', dir: 'ltr' })
  })
})

// The saved theme has to be on the page before its first paint (App.jsx applyPrefs only runs once
// the app has mounted): a light profile used to start on the dark default for a dozen frames.
describe('theme before the app loads', () => {
  it('takes a saved light or dark choice as it is', () => {
    expect(firstPaint({ theme: 'light' }, 'en-US')).toMatchObject({ theme: 'light', meta: '#f2f2f7' })
    expect(firstPaint({ theme: 'dark' }, 'en-US', { dark: true })).toMatchObject({ theme: 'dark', meta: '#000000' })
  })

  it('follows the system for a profile that does', () => {
    expect(firstPaint({ theme: 'system' }, 'en-US', { dark: true })).toMatchObject({ theme: 'dark' })
    expect(firstPaint({ theme: 'system' }, 'en-US', { dark: false })).toMatchObject({ theme: 'light' })
  })

  it('starts a device that has never opened the app light, as the store does', () => {
    expect(firstPaint({}, 'en-US', { saved: null })).toMatchObject({ theme: 'light' })
  })

  it('takes a copy saved before themes existed as dark, as the store does', () => {
    expect(firstPaint({ unit: 'kg' }, 'en-US')).toMatchObject({ theme: 'dark' })
    expect(firstPaint({ unit: 'kg' }, 'en-US', { dark: false })).toMatchObject({ theme: 'dark' })
  })

  it('says nothing when the saved copy cannot be read', () => {
    expect(firstPaint({}, 'en-US', { saved: 'not json' })).toMatchObject({ lang: 'en', dir: 'ltr', theme: 'light' })
  })
})
