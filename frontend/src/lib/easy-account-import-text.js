// 读取账户历史的结果 → 给用户看的话。
//
// 入口页（登录之后）和账户页都要用，所以放在一起：同一份结果，两处说法一致。
// 只说读到的事实：读了多少、并进来多少、什么没迁、为什么没迁。

const REASON = {
  'no-profile': '这个账户里没有训练档案。',
  'ambiguous-profile': '这个账户里有多个训练档案，无法确定是哪一个，所以没有导入。',
  'import-failed': '读取账户历史失败。',
}
const PENDING_REASON = {
  'unmapped-movement': '动作没能对应到动作库',
  'timed-per-side': '既计时又单侧',
  'unknown-mode': '计重方式读不出来',
  'plates-no-bar': '挂片记录缺杠铃重量',
  'per-side-ambiguous': '单侧写法有歧义',
  'mode': '计重方式读不出来',
  'weight': '重量读不出来',
  'reps': '次数读不出来',
  'set-type': '组类型读不出来',
  'body-mismatch': '自重动作对不上',
  'assisted-mismatch': '助力动作对不上',
  'unmapped-move': '计划里的动作没能对应到动作库',
  'sets': '计划里的组数读不出来',
  'target': '计划里的目标读不出来',
  'timed-mismatch': '计时动作的目标单位对不上',
}

export function groupReasons(list) {
  const out = new Map()
  for (const p of list || []) {
    const key = PENDING_REASON[p?.reason] || p?.reason || '其它原因'
    out.set(key, (out.get(key) || 0) + 1)
  }
  return [...out.entries()].map(([k, n]) => `${k} ${n} 条`).join('、')
}

const pendingOf = r => [...(r?.report?.pending || []), ...(r?.report?.planPending || []), ...(r?.report?.metricPending || [])]

export function importText(r) {
  if (!r) return ''
  if (!r.ok) return (REASON[r.reason] || '没有导入。') + (r.error ? ` ${r.error}` : '')
  if (r.unchanged) return '云端没有新的记录，这台设备上的账户历史已经是最新。'
  const c = r.counts || {}
  const a = r.addedCounts || {
    workouts: r.added?.workoutIds?.length ?? 0, routines: r.added?.routineIds?.length ?? 0, bodyweight: r.added?.bodyweightDays?.length ?? 0,
    measurements: r.added?.measurementDays?.length ?? 0, healthDays: r.added?.healthDays?.length ?? 0,
  }
  const s = r.skipped || {}
  const lines = [
    `云端读到：训练记录 ${c.sets ?? 0} 组、体重 ${c.bodyStats ?? 0} 天、计划 ${c.plans ?? 0} 个、健康记录 ${c.manualHealth ?? 0} 条、已删除 ${c.tombstones ?? 0} 条。`,
    `已并入这台设备：训练 ${a.workouts ?? 0} 次、计划 ${a.routines ?? 0} 个、体重 ${a.bodyweight ?? 0} 天、身体指标 ${a.measurements ?? 0} 天、健康记录 ${a.healthDays ?? 0} 天。`,
  ]
  const skipped = (s.workouts ?? 0) + (s.routines ?? 0) + (s.bodyweight ?? 0) + (s.measurements ?? 0) + (s.healthDays ?? 0) + (s.planDays ?? 0)
  if (skipped) lines.push(`这台设备上已经有了、没有覆盖：${skipped} 项。`)
  const pending = pendingOf(r)
  if (pending.length) lines.push(`没有迁移 ${pending.length} 条，原记录仍在云端：${groupReasons(pending)}。`)
  lines.push('云端记录一条都没有改动。')
  return lines.join('\n')
}

/** 上一次读取账户历史的结果里，有没有「挂片记录缺杠铃重量」这一类没迁的记录。 */
export const needsBarWeight = r => !!r?.ok && (r.report?.pending || []).some(p => p?.reason === 'plates-no-bar')

/** 这次读取有没有把云端的训练记录迁进来（没有的话，界面必须如实说明，不能只显示「暂无记录」）。 */
export const importedAnything = r => {
  if (!r || !r.ok) return false
  if (r.unchanged) return true
  const a = r.addedCounts || {}
  return (a.workouts ?? 0) + (a.routines ?? 0) + (a.bodyweight ?? 0) + (a.measurements ?? 0) > 0
}

/** 云端明明有训练记录，这次却一条都没迁进来。 */
export const cloudHasSetsButNothingMoved = r => !!r?.ok && !r.unchanged && (r.counts?.sets ?? 0) > 0 && !importedAnything(r)
