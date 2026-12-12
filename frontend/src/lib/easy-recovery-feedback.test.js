import { describe, expect, it } from 'vitest'
import { mergeStates } from './sync-merge.js'
import { fatigueOf, STRENGTH_FLOOR } from './recovery.js'
import { MUSCLES } from './muscles.js'
import { easyFatigue, EASY_STATES } from './easy-muscles.js'
import {
  FEEDBACK_MAX, FEEDBACK_REPEAT_MS, SORE_STIMULUS, clearRecoveryFeedback, fatigueWithFeedback, feedbackLogOf,
  lastFeedbackOf, setRecoveryFeedback, soreActiveOf,
} from './easy-recovery-feedback.js'

const NOW = new Date('2026-12-12T12:00:00').getTime()
const DAY = 86400000
const daysAgo = n => NOW - n * DAY
const dayIso = n => new Date(daysAgo(n)).toISOString().slice(0, 10)
const workout = (n, entries) => ({ id: 'w' + n, d: dayIso(n), start: daysAgo(n), entries })
const set = (over = {}) => ({ w: 60, r: 8, done: true, ...over })
// 自定义动作带着自己的肌群快照（动作库里没有它），与 lib/easy-stimulus.test.js 相同。
const press = sets => ({ id: 'custom-press', n: '自定义卧推', tg: 'chest', sm: ['triceps'], sets })
const state = () => ({ recoveryFeedback: {} })
const strengthFloor = Object.fromEntries(MUSCLES.map(slug => [slug, STRENGTH_FLOOR]))
const history = [workout(1, [press([set(), set(), set(), set()])]), workout(3, [press([set(), set(), set(), set()])])]

describe('feedbackLogOf', () => {
  const S = {
    recoveryFeedback: {
      chest: { log: [{ type: 'sore', at: NOW - 1000 }, { type: 'nope', at: NOW }, { type: 'reset', at: 'x' }, { type: 'sore', at: NOW + 5000 }, { type: 'reset', at: NOW - 40 * DAY }] },
      abs: { log: [{ type: 'sore', at: NOW - 2000 }, { type: 'reset', at: NOW - 1000 }] },
    },
  }
  it('keeps what happened inside the window and can be read, oldest first', () => {
    expect(feedbackLogOf(S, 'chest', NOW)).toEqual([{ type: 'sore', at: NOW - 1000 }])
    expect(feedbackLogOf(S, 'abs', NOW)).toEqual([{ type: 'sore', at: NOW - 2000 }, { type: 'reset', at: NOW - 1000 }])
  })
  it('answers the last report, and whether the muscle is left on 仍有明显酸痛', () => {
    expect(lastFeedbackOf(S, 'chest', NOW)).toEqual({ type: 'sore', at: NOW - 1000 })
    expect(soreActiveOf(S, 'chest', NOW)).toBe(true)
    expect(soreActiveOf(S, 'abs', NOW)).toBe(false)
  })
  it('has nothing for a muscle nobody reported, or a state without the map', () => {
    expect(feedbackLogOf(S, 'biceps', NOW)).toEqual([])
    expect(lastFeedbackOf(S, 'biceps', NOW)).toBeNull()
    expect(feedbackLogOf({}, 'chest', NOW)).toEqual([])
    expect(feedbackLogOf(null, 'chest', NOW)).toEqual([])
  })
})

describe('setRecoveryFeedback', () => {
  it('records a report once an hour per type, and never for something it does not know', () => {
    const S = state()
    expect(setRecoveryFeedback(S, 'chest', 'sore', { now: 1000 })).toEqual({ ok: true })
    expect(setRecoveryFeedback(S, 'chest', 'sore', { now: 1000 + FEEDBACK_REPEAT_MS - 1 })).toEqual({ ok: false, reason: 'repeat' })
    expect(S.recoveryFeedback.chest.log).toHaveLength(1)
    // 另一种反馈不受一小时的限制；一小时之后同一种可以再记一条。
    expect(setRecoveryFeedback(S, 'chest', 'reset', { now: 1001 })).toEqual({ ok: true })
    expect(setRecoveryFeedback(S, 'chest', 'sore', { now: 1000 + FEEDBACK_REPEAT_MS })).toEqual({ ok: true })
    expect(setRecoveryFeedback(S, 'chest', 'sore', { now: 1000 + FEEDBACK_REPEAT_MS + 1 })).toEqual({ ok: false, reason: 'repeat' })
    expect(S.recoveryFeedback.chest.log.map(e => e.type)).toEqual(['sore', 'reset', 'sore'])
    expect(setRecoveryFeedback(S, 'ghost', 'sore', { now: 1 })).toEqual({ ok: false, reason: 'unknown' })
    expect(setRecoveryFeedback(S, 'chest', 'happy', { now: 1 })).toEqual({ ok: false, reason: 'unknown' })
    expect(Object.keys(S.recoveryFeedback)).toEqual(['chest'])
  })

  it('keeps the last few reports of a muscle and drops other muscles that expired long ago', () => {
    const S = state()
    for (let i = 0; i < FEEDBACK_MAX + 3; i += 1) setRecoveryFeedback(S, 'chest', i % 2 ? 'sore' : 'reset', { now: i * (FEEDBACK_REPEAT_MS + 1) })
    expect(S.recoveryFeedback.chest.log).toHaveLength(FEEDBACK_MAX)
    const old = { recoveryFeedback: { abs: { log: [{ type: 'sore', at: NOW - 40 * DAY }], _ts: 1 }, biceps: { log: [{ type: 'sore', at: NOW - DAY }], _ts: 1 } } }
    setRecoveryFeedback(old, 'chest', 'sore', { now: NOW })
    expect(Object.keys(old.recoveryFeedback).sort()).toEqual(['biceps', 'chest'])
  })

  it('never changes what it was given', () => {
    const S = { recoveryFeedback: { chest: { log: [{ type: 'sore', at: 5 }], _ts: 5 } } }
    const before = JSON.stringify(S)
    setRecoveryFeedback(S, 'chest', 'sore', { now: 6 })
    setRecoveryFeedback(S, 'ghost', 'sore', { now: 6 })
    setRecoveryFeedback(S, 'chest', 'happy', { now: 6 })
    expect(JSON.stringify(S)).toBe(before)
  })
})

describe('clearRecoveryFeedback', () => {
  it('writes a stamped empty log, and leaves a muscle nobody reported alone', () => {
    const S = state()
    setRecoveryFeedback(S, 'chest', 'sore', { now: 5 })
    expect(clearRecoveryFeedback(S, 'chest', { now: 6 })).toBe(true)
    expect(S.recoveryFeedback.chest).toEqual({ log: [], _ts: 6 })
    expect(clearRecoveryFeedback(S, 'abs', { now: 7 })).toBe(false)
    expect(lastFeedbackOf(S, 'chest', 10)).toBeNull()
    expect(fatigueWithFeedback([], 10, {}, S).chest).toBe(0)
  })
})

describe('fatigueWithFeedback', () => {
  it('is fatigueOf itself when nobody reported anything', () => {
    expect(fatigueWithFeedback(history, NOW, {}, state())).toEqual(fatigueOf(history, NOW, {}))
    expect(fatigueWithFeedback(history, NOW, {}, null)).toEqual(fatigueOf(history, NOW, {}))
    expect(fatigueWithFeedback(history, 'nope', {}, state())).toEqual(fatigueOf(history, 'nope', {}))
  })

  it('turns 仍有明显酸痛 on a muscle with nothing to read into 恢复中 with a countdown', () => {
    const S = state()
    setRecoveryFeedback(S, 'chest', 'sore', { now: NOW })
    const f = fatigueWithFeedback([], NOW, {}, S)
    expect(f.chest).toBeCloseTo(1 - Math.exp(-SORE_STIMULUS), 5)
    expect(f.triceps).toBe(0)
    const out = easyFatigue(f, strengthFloor, STRENGTH_FLOOR, new Set(['chest']))
    expect(out.chest.state).toBe(EASY_STATES.RECOVERING)
    expect(out.chest.toReadyMs).toBeGreaterThan(0)
    // 不告诉它「这个人自己报过」，它仍然是 暂无记录（没有可识别的训练可读）。
    expect(easyFatigue(f, strengthFloor, STRENGTH_FLOOR).chest.state).toBe(EASY_STATES.UNKNOWN)
  })

  it('lets the report fade with the muscle’s own half-life', () => {
    const fresh = state()
    setRecoveryFeedback(fresh, 'chest', 'sore', { now: NOW })
    const old = state()
    setRecoveryFeedback(old, 'chest', 'sore', { now: daysAgo(2) })
    const a = fatigueWithFeedback([], NOW, {}, fresh).chest
    const b = fatigueWithFeedback([], NOW, {}, old).chest
    expect(b).toBeGreaterThan(0)
    expect(b).toBeLessThan(a)
  })

  it('drops what came before 感觉已经恢复, keeps what came after, and leaves other muscles alone', () => {
    const base = fatigueOf(history, NOW, {})
    const S = state()
    setRecoveryFeedback(S, 'chest', 'reset', { now: daysAgo(2) })
    const after = fatigueWithFeedback(history, NOW, {}, S)
    expect(after.chest).toBeGreaterThan(0)
    expect(after.chest).toBeLessThan(base.chest)
    expect(after.triceps).toBeCloseTo(base.triceps, 10)
    const now = state()
    setRecoveryFeedback(now, 'chest', 'reset', { now: NOW })
    const zero = fatigueWithFeedback(history, NOW, {}, now)
    expect(zero.chest).toBe(0)
    expect(zero.triceps).toBeGreaterThan(0)
  })

  it('plays the reports in order: a later reset forgets an earlier sore, a later sore counts again', () => {
    const resetOnly = state()
    setRecoveryFeedback(resetOnly, 'chest', 'reset', { now: daysAgo(2) })
    const both = state()
    setRecoveryFeedback(both, 'chest', 'reset', { now: daysAgo(2) })
    setRecoveryFeedback(both, 'chest', 'sore', { now: NOW })
    expect(fatigueWithFeedback(history, NOW, {}, both).chest).toBeGreaterThan(fatigueWithFeedback(history, NOW, {}, resetOnly).chest)
    const forgotten = state()
    setRecoveryFeedback(forgotten, 'chest', 'sore', { now: daysAgo(3) })
    setRecoveryFeedback(forgotten, 'chest', 'reset', { now: daysAgo(1) })
    const fresh = state()
    setRecoveryFeedback(fresh, 'chest', 'reset', { now: daysAgo(1) })
    expect(fatigueWithFeedback(history, NOW, {}, forgotten)).toEqual(fatigueWithFeedback(history, NOW, {}, fresh))
  })
})

describe('两台设备的合并', () => {
  const copy = (over) => ({ unit: 'kg', _ts: 1, workouts: [], routines: [], customEx: [], equipProfiles: [], gymCards: [], bodyweight: [], measurements: [], favEx: [], exWeights: {}, recoveryFeedback: {}, ...over })
  it('keeps both devices’ reports and takes the later edit of one muscle', () => {
    const a = copy({ _ts: 2, recoveryFeedback: { chest: { log: [{ type: 'sore', at: 1 }], _ts: 2 }, abs: { log: [{ type: 'reset', at: 1 }], _ts: 1 } } })
    const b = copy({ _ts: 3, recoveryFeedback: { chest: { log: [], _ts: 3 } } })
    const m = mergeStates(a, b)
    expect(m.recoveryFeedback.chest).toEqual({ log: [], _ts: 3 })
    expect(m.recoveryFeedback.abs).toEqual({ log: [{ type: 'reset', at: 1 }], _ts: 1 })
  })
})
