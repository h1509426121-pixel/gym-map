// @vitest-environment happy-dom
/* The exercise steps are the biggest language pack by far (zh: 1.4 MB, a third of what a start
   parses) and nothing on the first screen reads them, so a start loads them behind the first
   paint (main.jsx). Until they land the detail sheet waits for them rather than showing the
   English steps, which would flip to Chinese a moment later. */
import { describe, expect, it, vi } from 'vitest'

const log = vi.hoisted(() => [])
vi.mock('../locales/zh.js', () => { log.push('words'); return { default: { Plan: '计划' } } })
vi.mock('../exercise-names/zh.js', () => { log.push('names'); return { default: { '0027': '卧推' } } })
vi.mock('../instr/zh.js', () => { log.push('steps'); return { default: { '0027': ['躺下。', '推起。'] } } })
vi.mock('../instr/en.js', () => { log.push('english steps'); return { default: { '9999': ['English only.'] } } })
vi.mock('../exercise-desc/en.js', () => ({ default: {} }))

import { setLang, t, instrFor, instrTranslated, exerciseNameFor, onLangChange } from './i18n.js'
import * as core from './i18n-core.js'

const ex = { id: '0027', n: 'bench press', st: [] }
const until = async what => { for (let i = 0; i < 100 && !what(); i++) await new Promise(r => setTimeout(r, 10)) }

describe('setLang with deferInstr', () => {
  it('has the words and the names at once, and the steps behind the first paint', async () => {
    let notified = 0
    onLangChange(() => { notified++ })
    await setLang('zh', false, false, { deferInstr: true })
    expect(t('Plan')).toBe('计划')
    expect(exerciseNameFor(ex)).toBe('卧推')
    expect(log).not.toContain('steps')            // not asked for before the first frame
    // Until they land the sheet shows no steps, and does not go and fetch the English ones.
    expect(instrFor(ex)).toEqual([])
    const before = notified
    await until(() => log.includes('steps'))
    expect(instrFor(ex)).toEqual(['躺下。', '推起。'])
    expect(instrTranslated(ex)).toBe(true)
    expect(notified).toBeGreaterThan(before)      // whoever shows them re-renders when they land
    expect(log).not.toContain('english steps')
  })

  it('goes for the English steps only for an exercise the language\'s pack has none for', async () => {
    const other = { id: '9999', n: 'dip', st: [] }
    expect(instrFor(other)).toEqual([])          // asks; they are on their way
    await until(() => log.includes('english steps'))
    expect(instrFor(other)).toEqual(['English only.'])
    expect(instrTranslated(other)).toBe(false)
  })

  it('does not put steps that land after the language moved on under the new language', () => {
    core._setLangState('zh', {}, null, null, false, false)
    core._setInstrPending(true)
    expect(core.instrFor(ex)).toEqual([])
    core._setLangState('en', {}, null, null)
    expect(core._setInstr({ '0027': ['躺下。'] }, 'zh')).toBe(false)
    expect(core.instrTranslated(ex)).toBe(false)
  })
})
