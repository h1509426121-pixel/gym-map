// Easy Pro's recovery muscles, expressed on openGym's drawable body slugs.
//
// The old Easy Pro engine (src/recovery-engine.js on the previous app) tracked 16 muscles with a
// per-muscle hour estimate. openGym's model splits the shoulder into three heads and the lats
// from the upper back, so two Easy Pro muscles are groups here; the other fourteen map 1:1.
// Every Easy Pro id is covered — nothing is dropped, and no state is invented for a muscle the
// old engine did not track (serratus, tibialis stay untracked and are drawn as plain anatomy).

import { fatigueStateOf, fatigueRecoveryMs } from './recovery-view.js'

/** @type {Array<{id: string, name: string, slugs: Record<string, number>}>} */
export const EASY_MUSCLES = Object.freeze([
  { id: 'chest', name: '胸大肌', slugs: { chest: 1 } },
  { id: 'upper-back', name: '背阔肌 / 上背部', slugs: { lats: 1, 'upper-back': 1 } },
  { id: 'lower-back', name: '下背部', slugs: { 'lower-back': 1 } },
  { id: 'quadriceps', name: '股四头肌', slugs: { quadriceps: 1 } },
  { id: 'hamstring', name: '腘绳肌', slugs: { hamstring: 1 } },
  { id: 'gluteal', name: '臀大肌', slugs: { gluteal: 1 } },
  // openGym credits a generic shoulder 1 / 0.6 / 0.4 (lib/muscles.js GENERIC); the group keeps
  // those shares for display, while the state below uses the most tired head.
  { id: 'deltoids', name: '三角肌', slugs: { 'front-delts': 1, 'side-delts': 0.6, 'rear-delts': 0.4 } },
  { id: 'biceps', name: '肱二头肌', slugs: { biceps: 1 } },
  { id: 'triceps', name: '肱三头肌', slugs: { triceps: 1 } },
  { id: 'trapezius', name: '斜方肌', slugs: { trapezius: 1 } },
  { id: 'calves', name: '小腿肌群', slugs: { calves: 1 } },
  { id: 'abs', name: '腹肌 / 核心', slugs: { abs: 1 } },
  { id: 'forearm', name: '前臂肌群', slugs: { forearm: 1 } },
  { id: 'adductors', name: '大腿内收肌', slugs: { adductors: 1 } },
  { id: 'hip-flexors', name: '髋屈肌', slugs: { 'hip-flexors': 1 } },
  { id: 'obliques', name: '腹斜肌', slugs: { obliques: 1 } },
])

/** openGym muscles Easy Pro never estimated: drawn, never given a state. */
export const UNTRACKED_SLUGS = Object.freeze(['serratus', 'tibialis'])

export const EASY_BY_ID = Object.freeze(Object.fromEntries(EASY_MUSCLES.map(m => [m.id, m])))

/** openGym drawable slug → Easy Pro muscle id (null when untracked). */
export const SLUG_TO_EASY = Object.freeze(Object.fromEntries(
  EASY_MUSCLES.flatMap(m => Object.keys(m.slugs).map(slug => [slug, m.id])),
))

/** Easy Pro's three states, plus `unknown` for "no recent training to read". */
export const EASY_STATES = Object.freeze({ REST: 'rest', RECOVERING: 'recovering', READY: 'ready', UNKNOWN: 'unknown' })

export const EASY_STATE_LABEL = Object.freeze({
  rest: '需要休息',
  recovering: '恢复中',
  ready: '状态平稳',
  unknown: '尚无法评估',
})

/** openGym's fatigued / recovering / ready → Easy Pro's 需要休息 / 恢复中 / 状态平稳. */
export function easyStateOf(value) {
  const s = fatigueStateOf(value)
  return s === 'fatigued' ? EASY_STATES.REST : s === 'recovering' ? EASY_STATES.RECOVERING : EASY_STATES.READY
}

/**
 * Fold openGym's per-slug fatigue and strength maps into Easy Pro's 16 muscles.
 *
 * A group is as tired as its most tired member, so a rear-delt-only session never reads as a
 * recovered shoulder. The slug that carries the maximum also owns the recovery estimate, because
 * the half-life is per slug (lib/recovery.js).
 *
 * A muscle reads 尚无法评估 when openGym has no retained strength for it (strengthOf's floor): that
 * is "no identifiable training to read", which is what the old engine showed as 暂无记录. A
 * muscle that was trained and has since recovered keeps its estimate and reads 状态平稳.
 * `alsoKnown` names muscles the person reported themselves (lib/easy-recovery-feedback.js: a
 * muscle with nothing to read but still sore is not 尚无法评估).
 *
 * @param {Record<string, number>} fatigue fatigueOf() output, keyed by drawable slug.
 * @param {Record<string, number>} strength strengthOf() output, keyed by drawable slug.
 * @param {number} floor strengthOf's untrained floor (STRENGTH_FLOOR).
 * @param {Set<string>|null} [alsoKnown] Easy Pro muscle ids to read as known whatever strength says.
 * @returns {Record<string, {value: number, slug: string|null, state: string, toReadyMs: number|null}>}
 */
export function easyFatigue(fatigue, strength, floor, alsoKnown = null) {
  const out = {}
  for (const muscle of EASY_MUSCLES) {
    let best = -1
    let slug = null
    let known = false
    for (const s of Object.keys(muscle.slugs)) {
      const v = Number(fatigue?.[s] ?? 0)
      if (Number.isFinite(v) && v > best) { best = v; slug = s }
      if (Number(strength?.[s] ?? floor) > floor) known = true
    }
    if (alsoKnown?.has(muscle.id)) known = true
    const value = best > 0 ? best : 0
    out[muscle.id] = {
      value,
      slug,
      state: known ? easyStateOf(value) : EASY_STATES.UNKNOWN,
      toReadyMs: known && slug ? fatigueRecoveryMs(value, slug).toReadyMs : null,
    }
  }
  return out
}

/** Hours until a muscle reads 状态平稳 again, or null when it already is (or is unknown). */
export function hoursToReady(entry) {
  const ms = entry?.toReadyMs
  return ms != null && ms > 0 ? Math.round(ms / 3600000) : null
}
