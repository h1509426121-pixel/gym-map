// 恢复估算的读法（数据首页的摘要与数据详情页共用）：和恢复页同一套模型与口径。
//
// 估算仍然是 openGym 的疲劳模型（lib/recovery.js），折到 Easy Pro 的 16 个肌群上
// （lib/easy-muscles.js），自己的酸痛反馈作为事件叠加（lib/easy-recovery-feedback.js）。
// 只读，不写任何状态；没有记录就是「暂无近期可识别刺激」，不补零。

import { strengthOf, STRENGTH_FLOOR, LB_TO_KG } from './recovery.js'
import { activityStimuli } from './activities.js'
import { EASY_MUSCLES, EASY_STATES, easyFatigue, hoursToReady } from './easy-muscles.js'
import { easyStimulusSources } from './easy-stimulus.js'
import { fatigueWithFeedback, soreActiveOf } from './easy-recovery-feedback.js'

const ORDER = { [EASY_STATES.REST]: 0, [EASY_STATES.RECOVERING]: 1, [EASY_STATES.READY]: 2, [EASY_STATES.UNKNOWN]: 3 }

// 自己最后一次登记的体重（kg）：体重动作的负重部分，和恢复页、统计页读的是同一份。
function profileBodyweightKg(S) {
  const entries = S.bodyweight || []
  if (!entries.length) return null
  const last = entries.slice().sort((a, b) => String(a.d).localeCompare(String(b.d))).at(-1)
  if (!last || !(last.w > 0)) return null
  return S.unit === 'lb' ? last.w * LB_TO_KG : last.w
}

/**
 * 全部肌群的恢复状态，按「需要休息 → 恢复中 → 已恢复 → 暂无记录」排。
 * `sources[id]` 是这个肌群近几天主要被什么练到的；`hoursOf(id)` 是预计还要多久恢复（估算）。
 */
export function recoveryRows(S, now = Date.now()) {
  const workouts = S.workouts || []
  const opts = { unit: S.unit, bodyweightKg: profileBodyweightKg(S), activities: activityStimuli(S, now) }
  // 自己报过「仍有明显酸痛」的肌群，即使没有可识别的训练可读，也不是「暂无记录」。
  const reported = new Set(EASY_MUSCLES.map(m => m.id).filter(id => soreActiveOf(S, id, now)))
  const states = easyFatigue(fatigueWithFeedback(workouts, now, opts, S), strengthOf(workouts, now, opts), STRENGTH_FLOOR, reported)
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
    hoursOf: id => hoursToReady(states[id] || states.chest),
  }
}
