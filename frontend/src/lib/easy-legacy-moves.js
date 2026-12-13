// 旧版 Easy Pro 应用**自带**的动作定义（预置动作 + 场馆器械动作）。
//
// 为什么需要它：账户表（easy_private.account_items）里只有**自定义**动作的 movement 行——预置动作和
// 器械动作是旧版应用内置的，不进账户表。于是从账户记录迁移时，训练组引用的 movementId 查不到 movement 行，
// 每一条训练记录都会落到「没能对应到动作库」（已实测：账户里全部 335 组训练记录都是这个结果）。
// 这里按旧版应用自己的内置定义还原（名称、计重方式、单侧、计时），不做任何猜测：
// 认不出来的 id 照旧进报告，原记录不丢。
//
// 来源：旧版 src/journal.js 的 presets 与 equipmentMovement()。器械动作按 equipment.json 的
// actionName / weightMode 还原（与旧版 equipmentMovement 同一个口径）。

import { LEGACY_EQUIPMENT } from './easy-gymmap-venue.js'

/** 旧版内置预置动作（与旧版 src/journal.js 的 presets 逐条一致）。 */
export const LEGACY_PRESET_MOVES = Object.freeze([
  { id: 'preset:bench-press', name: '平板杠铃卧推' },
  { id: 'preset:chest-supported-row', name: '胸托划船' },
  { id: 'preset:machine-chest-press', name: '坐姿器械推胸' },
  { id: 'preset:machine-curl', name: '器械弯举' },
  { id: 'preset:machine-lateral-raise', name: '器械侧平举' },
  { id: 'preset:leg-press', name: '倒蹬' },
  { id: 'preset:barbell-curl', name: '杠铃弯举' },
  { id: 'preset:hammer-curl', name: '哑铃锤式弯举', mode: 'dumbbell' },
  { id: 'preset:dumbbell-extension', name: '哑铃颈后臂屈伸', mode: 'dumbbell' },
  { id: 'preset:dumbbell-shoulder-press', name: '坐姿哑铃推肩', mode: 'dumbbell' },
  { id: 'preset:dumbbell-curl', name: '哑铃弯举', mode: 'dumbbell' },
  { id: 'preset:dumbbell-bench-press', name: '平板哑铃卧推', mode: 'dumbbell' },
  { id: 'preset:dumbbell-incline-press', name: '上斜哑铃卧推', mode: 'dumbbell' },
  { id: 'preset:dumbbell-row', name: '单臂哑铃划船', mode: 'dumbbell', perSide: true },
  { id: 'preset:dumbbell-lateral-raise', name: '哑铃侧平举', mode: 'dumbbell' },
  { id: 'preset:goblet-squat', name: '哑铃高脚杯深蹲', mode: 'dumbbell' },
  { id: 'preset:dumbbell-romanian-deadlift', name: '哑铃罗马尼亚硬拉', mode: 'dumbbell' },
  { id: 'preset:leg-extension', name: '坐姿腿屈伸', mode: 'total' },
  { id: 'preset:seated-leg-curl', name: '坐姿腿弯举', mode: 'total' },
  { id: 'preset:pec-deck-fly', name: '器械夹胸', mode: 'total' },
  { id: 'preset:machine-reverse-fly', name: '反向飞鸟', mode: 'total' },
  { id: 'preset:barbell-row', name: '杠铃俯身划船' },
  { id: 'preset:barbell-overhead-press', name: '杠铃推举' },
  { id: 'preset:cable-fly', name: '飞鸟夹胸' },
  { id: 'preset:lat-pulldown', name: '高位下拉' },
  { id: 'preset:seated-cable-row', name: '坐姿绳索划船' },
  { id: 'preset:cable-lateral-raise', name: '绳索侧平举' },
  { id: 'preset:triceps-pushdown', name: '绳索下压' },
  { id: 'preset:face-pull', name: '绳索面拉' },
  { id: 'preset:pull-up', name: '引体向上', mode: 'body' },
  { id: 'preset:assisted-pull-up', name: '辅助引体向上', mode: 'assisted' },
  { id: 'preset:assisted-dip', name: '辅助双杠臂屈伸', mode: 'assisted' },
  { id: 'preset:hip-adduction', name: '坐姿髋内收' },
  { id: 'preset:hip-abduction', name: '坐姿髋外展' },
  { id: 'preset:smith-squat', name: '史密斯深蹲', mode: 'plates' },
  { id: 'preset:smith-bench-press', name: '史密斯卧推', mode: 'plates' },
  { id: 'preset:smith-romanian-deadlift', name: '史密斯罗马尼亚硬拉', mode: 'plates' },
  { id: 'preset:dead-bug', name: '死虫式', mode: 'body', perSide: true },
  { id: 'preset:plank', name: '平板支撑', mode: 'body', timed: true },
  { id: 'preset:bird-dog', name: '鸟狗式', mode: 'body', perSide: true },
  { id: 'preset:core-training', name: '核心训练', mode: 'body' },
])

const PRESETS_BY_ID = new Map(LEGACY_PRESET_MOVES.map(move => [move.id, move]))
const EQUIPMENT_BY_ID = new Map((Array.isArray(LEGACY_EQUIPMENT?.equipment) ? LEGACY_EQUIPMENT.equipment : [])
  .filter(e => e && typeof e.id === 'string').map(e => [e.id, e]))

/**
 * 旧版内置的动作定义；不是旧版内置的（自定义动作、认不出的 id）返回 null。
 * 返回的是新对象，调用方可以放心改。
 */
export function legacyMovement(id) {
  if (typeof id !== 'string' || !id) return null
  const preset = PRESETS_BY_ID.get(id)
  if (preset) return { ...preset }
  if (!id.startsWith('equipment:')) return null
  const equipment = EQUIPMENT_BY_ID.get(id.slice('equipment:'.length))
  if (!equipment) return null
  return { id, name: equipment.actionName ?? equipment.name ?? '', mode: equipment.weightMode }
}
