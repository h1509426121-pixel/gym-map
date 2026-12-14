// Browser-only shell of the i18n module. The runtime-agnostic state and readers live
// in i18n-core.js (plain Node-loadable); this file adds the two pieces that genuinely need
// the browser: `setLang` (which lazy-loads locale packs via import.meta.glob) and the React
// subscription hook `useLang`.

import { useSyncExternalStore } from 'react'
import {
  LANGS, INSTR_LANGS, EXERCISE_NAME_LANGS, DATE_LOCALES, DERIVED_LOCALES, RTL_LANGS,
  getLang, dateLocale, t, tn, instrFor, exerciseNameFor, exerciseNamePlain, exerciseNameSearchText, getVersion,
  baseLang, derivePack, _setLangState, exerciseNameClass, exerciseOwnName, exerciseOwnNameClass, exerciseAsTypedClass, descFor, instrTranslated,
  _setInstrLoader, _setDescLoader, _setEnInstr, _setDescs, _instrFailed, _descFailed, _setInstr, _setInstrPending
} from './i18n-core.js'

export {
  LANGS, INSTR_LANGS, EXERCISE_NAME_LANGS, DATE_LOCALES, DERIVED_LOCALES, RTL_LANGS,
  getLang, dateLocale, t, tn, instrFor, instrTranslated, descFor, exerciseNameFor, exerciseNamePlain, exerciseNameSearchText, exerciseNameClass, exerciseOwnName, exerciseOwnNameClass, exerciseAsTypedClass, baseLang
}

// Vite code-splits locale, instruction and exercise-name packs via import.meta.glob. They are
// lazy, so the production bundle ships English only until another language is selected.
const localePacks = import.meta.glob('../locales/*.js')
const instrPacks = import.meta.glob('../instr/*.js')
const exerciseNamePacks = import.meta.glob('../exercise-names/*.js')
const descPacks = import.meta.glob('../exercise-desc/*.js')

// The English steps (1.7 MB): fetched the first time an exercise the language's own pack has no
// steps for is shown (i18n-core askInstr). Every language falls back to them, so they are loaded
// once and stay.
async function loadEnInstr() {
  let pack = null
  try { pack = (await instrPacks['../instr/en.js']()).default } catch (e) { pack = null }
  // A pack that did not come (offline, before the worker had it) stays missing: core asks again.
  if (!pack) _instrFailed()
  _setEnInstr(pack)
  notify()
}
// English descriptions, plus the language's own where it has some: fetched the first time any
// screen asks for an exercise's details (i18n-core askDesc), and again whenever the language
// changes after that.
let descLoaded = false
async function loadDescs() {
  const l = getLang()
  const base = baseLang(l)
  const load = async (packs, key) => { try { return packs[key] ? (await packs[key]()).default : null } catch (e) { return null } }
  const [enDesc, desc] = await Promise.all([
    load(descPacks, '../exercise-desc/en.js'),
    base === 'en' ? null : load(descPacks, '../exercise-desc/' + base + '.js'),
  ])
  // The English pack missing is a failed load (it always exists): core asks again later.
  if (enDesc) descLoaded = true
  // The language changed while this loaded (setLang only reloads once a load has finished): the
  // descriptions are the old language's, so the new one's are loaded instead.
  const current = _setDescs(enDesc, derivePack(l, desc), l)
  if (!enDesc) _descFailed()
  notify()
  if (!current) return loadDescs()
}
_setInstrLoader(loadEnInstr)
_setDescLoader(loadDescs)

// React subscription bookkeeping — kept here, not in core, so core has zero React coupling.
const subs = new Set()
const notify = () => { subs.forEach(f => f()) }
let lastShowEn = undefined
let lastEnOnly = undefined

// Just after the browser has painted the next frame. A page that never paints (a background tab)
// gets the timer instead.
const afterFirstPaint = fn => {
  let ran = false
  const run = () => { if (!ran) { ran = true; fn() } }
  if (typeof requestAnimationFrame !== 'function') { setTimeout(run, 0); return }
  requestAnimationFrame(() => setTimeout(run, 0))
  setTimeout(run, 1500)
}

/**
 * `deferInstr`: do not wait for the language's exercise steps. They are the biggest pack by far
 * (zh: 1.4 MB, a third of what a start parses) and nothing on the first screen reads them, so a
 * start asks for them behind the first paint. Until they land instrFor waits for them instead of
 * showing the English ones (i18n-core instrPending).
 */
export async function setLang(l, showEn, enOnly, { deferInstr = false } = {}) {
  if (!LANGS[l]) l = 'en'
  const show = showEn !== false
  const only = enOnly === true
  // Both display switches participate in the early-exit, so toggling the parens or the
  // English-only switch re-applies state even when l did not change.
  if (l === getLang() && getVersion() > 0 && show === lastShowEn && only === lastEnOnly) return
  // A derived locale (de-CH) ships no packs of its own: it loads its base language's and
  // transforms the strings on the way through. `l` stays the selected language throughout, so
  // dateLocale() still reports de-CH and formats numbers Swiss-style.
  lastShowEn = show
  lastEnOnly = only
  const base = baseLang(l)
  // The three packs are fetched side by side: one after the other, a start in any language but
  // English waited three round trips before Home could draw.
  const pack = async (packs, key, fallback) => { try { return (await packs[key]()).default } catch (e) { return fallback } }
  const loadInstr = () => (base === 'en' || !INSTR_LANGS.includes(base) ? null : pack(instrPacks, '../instr/' + base + '.js', null))
  const words = () => Promise.all([
    base === 'en' ? {} : pack(localePacks, '../locales/' + base + '.js', {}),
    base === 'en' || !EXERCISE_NAME_LANGS.includes(base) ? null : pack(exerciseNamePacks, '../exercise-names/' + base + '.js', null),
  ])
  if (deferInstr && base !== 'en' && INSTR_LANGS.includes(base)) {
    const [dict, exerciseNames] = await words()
    _setLangState(l, derivePack(l, dict), null, derivePack(l, exerciseNames), show, only)
    _setInstrPending(true)
    afterFirstPaint(() => { loadInstr().then(p => { if (_setInstr(derivePack(l, p), l)) notify() }) })
  } else {
    const [[dict, exerciseNames], instr] = await Promise.all([words(), loadInstr()])
    _setLangState(l, derivePack(l, dict), derivePack(l, instr), derivePack(l, exerciseNames), show, only)
  }
  if (descLoaded) loadDescs()
  document.documentElement.lang = l
  document.documentElement.dir = RTL_LANGS.has(l) ? 'rtl' : 'ltr'
  notify()
}

/** Called after every language change (the Apple Watch link sends the watch its new words). */
export function onLangChange(fn) { subs.add(fn); return () => subs.delete(fn) }

// Re-renders the subscribing component (and its children) whenever the language changes.
export function useLang() {
  return useSyncExternalStore(fn => { subs.add(fn); return () => subs.delete(fn) }, getVersion)
}
