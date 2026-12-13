// 训练历史页的读法（产品指令 §11）：按日期分组、区分记录类型、不把空会话算成有效训练。
//
// 全部是纯函数，只读状态，不改任何历史数据：不重算、不因为重量为 0 就删记录。

import { setsDone, sessionVolume, workoutDuration } from './history.js'
import { recoverySessionsOf } from './recovery-sessions.js'
import { activitiesOf } from './activities.js'
import { dayNoteOf } from './day-notes.js'

const list = v => (Array.isArray(v) ? v : [])

/** 一条训练属于哪一类。 */
export const WORKOUT_KIND = {
  empty: '空会话',        // 没有任何组
  listed: '只记了动作',    // 有动作，一组都没完成
  sets: '正式组',         // 有完成的重量 × 次数
  timed: '计时训练',      // 只有完成的计时 / 有氧组，或循环训练
}

const doneOf = set => set?.done === true || (set?.sides && Object.values(set.sides).some(x => x?.done))

/** 一条训练的类型：空会话 / 只记动作 / 正式组记录 / 计时训练。 */
export function workoutKind(w) {
  const sets = list(w?.entries).flatMap(e => list(e?.sets))
  if (!sets.length && !list(w?.circuits).length) return 'empty'
  const done = sets.filter(doneOf)
  if (!done.length) return list(w?.circuits).length ? 'timed' : 'listed'
  const reps = done.some(s => s.r != null)
  const timed = done.some(s => s.sec != null || s.min != null)
  if (reps) return 'sets'
  return timed || list(w?.circuits).length ? 'timed' : 'sets'
}

/** 真正没有有效内容的空训练会话不算一次有效训练。 */
export const isValidWorkout = w => workoutKind(w) !== 'empty'

/** 有效训练次数（空会话不计入）。 */
export const validWorkoutCount = S => list(S?.workouts).filter(isValidWorkout).length

/** 一行训练的说明：只写有意义的数字，没有的不写（不摆「0 组」「0 kg」）。 */
export function workoutLine(S, w) {
  const parts = []
  const done = setsDone(w)
  if (done > 0) parts.push(`${done} 组`)
  const minutes = Math.round(workoutDuration(w) / 60000)
  if (minutes > 0) parts.push(`${minutes} 分钟`)
  const volume = Math.round(sessionVolume(w, S))
  if (volume > 0) parts.push(`${volume} ${S?.unit === 'lb' ? 'lb' : 'kg'}`)
  return parts.join(' · ')
}

/**
 * 按日期分组的历史：每天一个日期头，同一天的日期只出现一次。
 * 训练、休息日备注、恢复活动（桑拿、冰浴等）与其它运动都保留，只是新建入口不在这一页。
 */
export function historyDays(S) {
  const trained = new Set(list(S?.workouts).map(w => w?.d))
  const rows = [
    ...list(S?.workouts).map(w => ({ d: w.d, key: 'w:' + w.id, type: 'workout', w })),
    ...Object.keys(S?.dayNotes || {}).filter(d => !trained.has(d))
      .map(d => ({ d, key: 'n:' + d, type: 'note', note: dayNoteOf(S, d) })).filter(x => x.note),
    ...recoverySessionsOf(S).map(r => ({ d: r.d, key: 'r:' + r.id, type: 'recovery', r })),
    ...activitiesOf(S).map(a => ({ d: a.d, key: 'a:' + a.id, type: 'activity', a })),
  ].filter(x => x.d)
  rows.sort((a, b) => (a.d < b.d ? 1 : a.d > b.d ? -1 : 0))
  const days = []
  for (const row of rows) {
    const last = days[days.length - 1]
    if (last && last.d === row.d) last.rows.push(row)
    else days.push({ d: row.d, rows: [row] })
  }
  return days
}
