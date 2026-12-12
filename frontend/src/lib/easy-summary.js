// Easy Pro 数据页的读取层：把 store 里的训练记录变成「概览 / 最近训练 / 近期进步」。
//
// 纯函数：不碰 DOM、不改状态、不依赖语言包，测试直接喂状态。动作名称由调用方按语言包解析
// （exerciseNameFor），这里只给出动作 id，保证同一份数据在任何语言下读法一致。
import { workoutVolume, setsDone, setUnitsTotal } from './history.js'
import { bestSetOf } from './onerm.js'
import { todayISO, isoOf, weekStartOf, weekDayOffset } from './format.js'

const atNoon = iso => new Date(iso + 'T12:00:00')

/** 训练记录按时间倒序：先按日期，同一天按开始时间。 */
export function workoutsNewestFirst(S) {
  return [...(S?.workouts || [])]
    .filter(w => w && typeof w.d === 'string' && Array.isArray(w.entries))
    .sort((a, b) => (a.d < b.d ? 1 : a.d > b.d ? -1 : (Number(b.start) || 0) - (Number(a.start) || 0)))
}

/** 本周第一天的日期（按 S.weekStart）。 */
export function weekStartISO(S, today = todayISO()) {
  const d = atNoon(today)
  d.setDate(d.getDate() - weekDayOffset(d.getDay(), weekStartOf(S)))
  return isoOf(d)
}

const daysAgo = (today, n) => {
  const d = atNoon(today)
  d.setDate(d.getDate() - n)
  return isoOf(d)
}

/**
 * 概览：累计次数、本周次数、近 30 天次数与训练容量、最近一次训练。
 * 容量只算完成的正式组（workoutVolume 自己排除热身与未完成的组）。
 */
export function trainingOverview(S, today = todayISO()) {
  const all = workoutsNewestFirst(S)
  const inRange = from => all.filter(w => w.d >= from && w.d <= today)
  const week = inRange(weekStartISO(S, today))
  const month = inRange(daysAgo(today, 29))
  const last = all[0] || null
  return {
    total: all.length,
    weekSessions: week.length,
    monthSessions: month.length,
    monthVolume: Math.round(month.reduce((n, w) => n + workoutVolume(w), 0)),
    lastDate: last?.d ?? null,
    lastName: last?.name ?? null,
  }
}

/**
 * 训练首页的「最近训练」：只取确实记下过完成组的记录，未开始的空训练不占用快速再练入口。
 * 返回原始记录，调用方可以直接把它交给 repeatWorkout；排序与历史页一致，且不改原数组。
 */
export function recentTraining(S, limit = 3) {
  return workoutsNewestFirst(S)
    .filter(w => Array.isArray(w.entries) && w.entries.some(e => Array.isArray(e?.sets) && e.sets.some(s => s?.done)))
    .slice(0, Math.max(0, limit))
}

/** 最近 n 次训练，供历史列表直接渲染。 */
export function recentWorkouts(S, limit = 8) {
  return workoutsNewestFirst(S).slice(0, limit).map(w => ({
    id: w.id,
    d: w.d,
    name: w.name || '',
    volume: Math.round(workoutVolume(w)),
    sets: setsDone(w),
    units: setUnitsTotal(w.entries),
    exercises: w.entries.length,
  }))
}

/**
 * 近期进步：最近练过的动作里，最新一次与上一次的最佳组（按估算 1RM）对比。
 * 只有一次记录的动作 improved 为 null——没有可比对象时不谎称进步。
 */
export function recentLifts(S, limit = 6) {
  const found = new Map()
  for (const w of workoutsNewestFirst(S)) {
    for (const e of w.entries) {
      const best = bestSetOf(e)
      if (!best) continue
      const cur = found.get(e.id)
      if (!cur) {
        if (found.size >= limit) continue
        found.set(e.id, { exId: e.id, date: w.d, best, prev: null })
      } else if (!cur.prev) {
        cur.prev = { ...best, date: w.d }
      }
    }
  }
  return [...found.values()].map(x => ({ ...x, improved: x.prev ? x.best.est > x.prev.est : null }))
}
