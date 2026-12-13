// 恢复页的读法：每个肌群现在是什么状态、哪些需要关注、这份估算从哪里来。
//
// 全部是纯函数：状态由调用方给、时刻由调用方给，不写任何东西。
// 估算与数据页的恢复摘要（lib/easy-surface.js recoveryBrief）是同一套模型：
// openGym 的疲劳模型（lib/recovery.js）折到 Easy Pro 的 16 个肌群（lib/easy-muscles.js），
// 再加上本人报的酸痛反馈（lib/easy-recovery-feedback.js）。它是估算，不是检测。
//
// 没有记录就是没有：读不到训练与反馈的肌群是「暂无记录」，不补零、不给百分比。

import { strengthOf, STRENGTH_FLOOR, LB_TO_KG } from './recovery.js'
import { activityStimuli, activitiesOf, SPORT_LOAD, SPORT_LABEL } from './activities.js'
import { EASY_MUSCLES, EASY_STATES, SLUG_TO_EASY, easyFatigue } from './easy-muscles.js'
import { easyStimulusSources } from './easy-stimulus.js'
import { fatigueWithFeedback, feedbackLogOf, soreActiveOf } from './easy-recovery-feedback.js'
import { calculateRecovery, equipmentMuscleMap } from './easy-legacy-recovery.js'
import { LEGACY_EQUIPMENT } from './easy-gymmap-venue.js'

const ORDER = { [EASY_STATES.REST]: 0, [EASY_STATES.RECOVERING]: 1, [EASY_STATES.READY]: 2, [EASY_STATES.UNKNOWN]: 3 }
const list = v => (Array.isArray(v) ? v : [])
const isoOf = ms => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }

/** 最近一次登记的体重（kg）：自重动作的负荷，和数据页同一口径。 */
export function profileBodyweightKg(S) {
  const entries = list(S?.bodyweight)
  if (!entries.length) return null
  const last = entries.slice().sort((a, b) => String(a.d).localeCompare(String(b.d))).at(-1)
  if (!last || !(last.w > 0)) return null
  return S?.unit === 'lb' ? last.w * LB_TO_KG : last.w
}

/**
 * 恢复首页与肌群详情共用的读法。
 * @returns {{states: object, rows: Array, rest: number, recovering: number, known: number, sources: object}}
 *   rows 按「需要休息 → 恢复中 → 状态平稳 → 暂无记录」排好；sources 是每个肌群最近的训练来源。
 */
export function readRecovery(S, now = Date.now(), legacySets = []) {
  const workouts = list(S?.workouts)
  const opts = { unit: S?.unit, bodyweightKg: profileBodyweightKg(S), activities: activityStimuli(S, now) }
  // 自己报过「仍有明显酸痛」的肌群，即使没有可识别的训练可读，也不是「暂无记录」。
  const reported = new Set(EASY_MUSCLES.map(m => m.id).filter(id => soreActiveOf(S, id, now)))
  const states = easyFatigue(fatigueWithFeedback(workouts, now, opts, S), strengthOf(workouts, now, opts), STRENGTH_FLOOR, reported)
  if (legacySets.length) {
    const feedback = EASY_MUSCLES.flatMap(m => feedbackLogOf(S, m.id, now)
      .map(event => ({ muscleId: m.id, type: event.type, timestamp: event.at })))
    const old = calculateRecovery(legacySets.map(set => ({ ...set, movementName: set.name })), feedback, now, equipmentMuscleMap(LEGACY_EQUIPMENT.equipment))
    for (const [id, entry] of Object.entries(old.muscles)) {
      if (!states[id] || entry.status === EASY_STATES.UNKNOWN) continue
      // Imported legacy sets can also appear in workouts. Compare results without adding them twice.
      if (ORDER[entry.status] < ORDER[states[id].state]) {
        states[id] = { state: entry.status, toReadyMs: entry.hoursTo85 * 3600000, legacy: true, lastWorkout: entry.lastWorkout }
      }
    }
  }
  const rows = EASY_MUSCLES
    .map(m => ({ id: m.id, name: m.name, ...states[m.id] }))
    .sort((a, b) => ORDER[a.state] - ORDER[b.state] || a.name.localeCompare(b.name, 'zh-Hans-CN'))
  return {
    states,
    rows,
    rest: rows.filter(r => r.state === EASY_STATES.REST).length,
    recovering: rows.filter(r => r.state === EASY_STATES.RECOVERING).length,
    known: rows.filter(r => r.state !== EASY_STATES.UNKNOWN).length,
    sources: easyStimulusSources(workouts, now),
  }
}

/** 首页那句状态：只说需要知道的事，不解释算法；写成完整、自然的一句话，不写「1个恢复中」这种半截话。 */
export function recoveryStatusLine({ rest, recovering, known }) {
  const parts = [rest ? `有 ${rest} 个肌群需要休息` : '', recovering ? `${recovering} 个肌群还在恢复` : ''].filter(Boolean)
  if (parts.length) return parts.join('，')
  return known ? '今天状态不错' : '暂时没有足够记录'
}

/** 首页人体图下面那几行：最需要关注的少量肌群（需要休息在前，其次恢复中）。 */
export function attentionRows(rows, limit = 3) {
  return rows.filter(r => r.state === EASY_STATES.REST || r.state === EASY_STATES.RECOVERING).slice(0, limit)
}

/**
 * 最近 `days` 天里练到某个肌群的其它运动（跑步、骑行、球类等）。
 * 只读登记过的运动；没有登记就是空数组。`label` 是 i18n 键，页面用 t() 翻译。
 */
export function activitySourcesOf(S, muscleId, now = Date.now(), days = 30) {
  const slugs = new Set(EASY_MUSCLES.find(m => m.id === muscleId)?.slugs ? Object.keys(EASY_MUSCLES.find(m => m.id === muscleId).slugs) : [])
  if (!slugs.size) return []
  const from = isoOf(now - days * 86400000)
  const today = isoOf(now)
  return activitiesOf(S)
    .filter(a => a.d >= from && a.d <= today)
    .filter(a => Object.keys((SPORT_LOAD[a.sport] || SPORT_LOAD.other).muscles).some(slug => slugs.has(slug) && SLUG_TO_EASY[slug] === muscleId))
    .map(a => ({ d: a.d, min: a.min, label: SPORT_LABEL[a.sport] || SPORT_LABEL.other }))
}
