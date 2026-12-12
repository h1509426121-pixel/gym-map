// 恢复体感反馈与校准 —— 「仍有明显酸痛」/「感觉已经恢复」怎样进入恢复估算。
//
// 反馈是**事件**，不是覆盖值：S.recoveryFeedback = { [肌群 id]: { log: [{ type: 'sore' | 'reset', at }], _ts } }，
// 每个肌群留最近几条（30 天内、最多 8 条），按肌群逐条盖章同步（lib/sync-merge.js STAMPED_MAPS）。
// 估算仍由 openGym 的疲劳模型给出（lib/recovery.js），反馈只在模型的**事件序列**上做两件事：
//   · sore  —— 那一刻给这个肌群加一次刺激（相当于 4 组正式组，一次完整训练约 8 组），之后按这个
//              肌群自己的半衰期衰减。模型说「状态平稳」而你确实还酸痛时，它会变成「恢复中」。
//   · reset —— 那之前的刺激全部作废（你说已经恢复了，模型就不该再拿更早的训练说事），之后的训练
//              照常累计。撤销（clearRecoveryFeedback）写一条带章的空记录，而不是删键。
// 反馈只影响恢复页的估算；训练量、力量趋势等统计不读它。恢复度仍然是估算，不是生理检测。

import { fatigueStimuli, fatigueValue, fatigueOf, FATIGUE_SCAN_MS } from './recovery.js'
import { EASY_BY_ID, SLUG_TO_EASY } from './easy-muscles.js'

export const FEEDBACK_TYPES = Object.freeze(['sore', 'reset'])
export const FEEDBACK_LABEL = Object.freeze({ sore: '仍有明显酸痛', reset: '感觉已经恢复' })
/** 「仍有明显酸痛」相当于多少刺激：4 组正式组（lib/recovery.js：约 8 组算一次完整训练）。 */
export const SORE_STIMULUS = 0.5
/** 每个肌群最多留几条反馈。 */
export const FEEDBACK_MAX = 8
/** 同一种反馈在这么短时间内重复点，只记一条 —— 那是同一次酸痛，不是两次。 */
export const FEEDBACK_REPEAT_MS = 3600000

const isMap = v => !!v && typeof v === 'object' && !Array.isArray(v)
const list = v => (Array.isArray(v) ? v : [])
const cleanEvent = e => (isMap(e) && FEEDBACK_TYPES.includes(e.type) && Number.isFinite(Number(e.at)) && Number(e.at) > 0
  ? { type: e.type, at: Number(e.at) }
  : null)

/** 一个肌群在窗口内、已经发生的反馈，按时间从早到晚；读不了的不算。 */
export function feedbackLogOf(S, muscleId, now = Date.now()) {
  const entry = isMap(S?.recoveryFeedback) ? S.recoveryFeedback[muscleId] : null
  const cutoff = now - FATIGUE_SCAN_MS
  return list(entry?.log).map(cleanEvent)
    .filter(e => e && e.at > cutoff && e.at <= now)
    .sort((a, b) => a.at - b.at)
}

/** 最近一次反馈（给界面显示）；没有就是 null。 */
export function lastFeedbackOf(S, muscleId, now = Date.now()) {
  const log = feedbackLogOf(S, muscleId, now)
  return log.length ? log[log.length - 1] : null
}

/** 这个肌群现在的反馈是否停在「仍有明显酸痛」上（后面又点了「已经恢复」就不是了）。 */
export function soreActiveOf(S, muscleId, now = Date.now()) {
  let on = false
  for (const f of feedbackLogOf(S, muscleId, now)) on = f.type === 'sore'
  return on
}

/**
 * 记一条反馈（必须在 store.update 里调用）。返回 { ok, reason }：不认识的肌群或类型是 `unknown`，
 * 一小时内重复点同一种是 `repeat`（什么都不写）。顺手清掉早已过期的其它肌群。
 */
export function setRecoveryFeedback(S, muscleId, type, { now = Date.now() } = {}) {
  if (!EASY_BY_ID[muscleId] || !FEEDBACK_TYPES.includes(type)) return { ok: false, reason: 'unknown' }
  const all = { ...(isMap(S.recoveryFeedback) ? S.recoveryFeedback : {}) }
  const cutoff = now - FATIGUE_SCAN_MS
  for (const [id, entry] of Object.entries(all)) {
    if (id === muscleId) continue
    if (list(entry?.log).map(cleanEvent).every(e => !e || e.at <= cutoff)) delete all[id]
  }
  const log = list(all[muscleId]?.log).map(cleanEvent).filter(Boolean)
  const last = log[log.length - 1]
  if (last && last.type === type && now - last.at < FEEDBACK_REPEAT_MS) return { ok: false, reason: 'repeat' }
  all[muscleId] = { log: [...log, { type, at: now }].slice(-FEEDBACK_MAX), _ts: now }
  S.recoveryFeedback = all
  return { ok: true }
}

/** 撤销一个肌群的全部反馈（带章的空记录；另一台设备上的那条不会把它带回来）。 */
export function clearRecoveryFeedback(S, muscleId, { now = Date.now() } = {}) {
  const all = { ...(isMap(S.recoveryFeedback) ? S.recoveryFeedback : {}) }
  if (!(muscleId in all)) return false
  all[muscleId] = { log: [], _ts: now }
  S.recoveryFeedback = all
  return true
}

/** 把一个肌群的反馈套到它的事件序列上：reset 清空那之前的，sore 加一次刺激。 */
function withFeedback(events, log) {
  if (!log.length) return events
  const all = [
    ...events.map(e => ({ at: e.timestamp, stimulus: e.stimulus, kind: 'stim' })),
    ...log.map(f => ({ at: f.at, stimulus: f.type === 'sore' ? SORE_STIMULUS : 0, kind: f.type })),
  ].sort((a, b) => a.at - b.at)
  const out = []
  for (const e of all) {
    if (e.kind === 'reset') out.length = 0
    else out.push({ timestamp: e.at, stimulus: e.stimulus })
  }
  return out
}

/**
 * 带反馈的疲劳值：与 fatigueOf 同一套模型、同一组参数，只是事件序列上套了 `S.recoveryFeedback`
 * （见文件头）。没有反馈时与 fatigueOf 的结果逐项相等。
 * @returns {Record<string, number>} 每个可绘制肌群 slug 的疲劳值。
 */
export function fatigueWithFeedback(workouts, now, opts = {}, S = null) {
  const current = Number(now)
  if (!Number.isFinite(current)) return fatigueOf(workouts, now, opts)
  const byMuscle = fatigueStimuli(workouts, current, opts)
  const out = {}
  for (const [slug, events] of Object.entries(byMuscle)) {
    const id = SLUG_TO_EASY[slug]
    out[slug] = fatigueValue(withFeedback(events, id ? feedbackLogOf(S, id, current) : []), current, slug)
  }
  return out
}
