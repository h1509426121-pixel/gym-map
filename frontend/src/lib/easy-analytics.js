// Easy Pro 训练统计页的分析层 —— 全部读真实训练记录，复用上游的纯函数，不另造一套算法：
//
//   · 力量趋势：每个动作的估算 1RM 曲线与变化（lib/onerm.js e1rmSeries）
//   · 个人最佳：每个动作的历史最佳估算 1RM 及其来源组（lib/onerm.js best1RM）
//   · 肌群训练量：按 Easy Pro 的 16 个肌群折叠的实际完成组数（lib/muscles.js loadOfWorkouts），
//     以及「上个周期练过、这个周期没练」的长期未训练肌群
//
// 没有记录就是没有：没有可比对象时 improved 为 null，不谎称进步；没练过的肌群是 0，不是缺省。
//
// 训练概览与近期进步只在数据首页（lib/easy-data-stats.js）；这里的三样只在训练统计页
// （views/EasyAnalysis.jsx）出现，底座详细统计（/stats）没有入口。

import { e1rmSeries, best1RM } from './onerm.js'
import { loadOfWorkouts } from './muscles.js'
import { EASY_MUSCLES, SLUG_TO_EASY } from './easy-muscles.js'
import { isoOf, todayISO } from './format.js'

const atNoon = iso => new Date(iso + 'T12:00:00')
const daysAgo = (today, n) => { const d = atNoon(today); d.setDate(d.getDate() - n); return isoOf(d) }
const round1 = v => Math.round(v * 10) / 10
const inRange = (d, from, to) => !!d && d >= from && d <= to

/**
 * 力量趋势：最近练得最多的几个动作，各自的估算 1RM 曲线与首尾变化。
 * 只有一次记录的动作没有可比对象，improved 为 null。
 */
export function strengthTrends(S, { limit = 3, days = 180, today = todayISO() } = {}) {
  const from = daysAgo(today, days)
  const counts = new Map()
  for (const w of S?.workouts || []) {
    if (!inRange(w?.d, from, today)) continue
    for (const e of w.entries || []) if (e?.id) counts.set(e.id, (counts.get(e.id) || 0) + 1)
  }
  const top = [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0])))
    .slice(0, limit)
  const out = []
  for (const [exId, sessions] of top) {
    const points = e1rmSeries(S, exId).filter(p => inRange(p.d, from, today)).sort((a, b) => (a.t || 0) - (b.t || 0))
    if (!points.length) continue
    const first = points[0], last = points[points.length - 1]
    const delta = points.length > 1 ? round1(last.y - first.y) : null
    out.push({
      exId, sessions, points, first, last, delta,
      improved: delta == null ? null : delta > 0 ? true : delta < 0 ? false : null,
    })
  }
  return out
}

/** 个人最佳：每个动作的历史最佳估算 1RM（连同来源组与日期），最强的在前；recent 表示近 30 天内创造。 */
export function personalBests(S, { limit = 5, today = todayISO() } = {}) {
  const ids = new Set()
  for (const w of S?.workouts || []) for (const e of w.entries || []) if (e?.id) ids.add(e.id)
  const recentFrom = daysAgo(today, 29)
  const out = []
  for (const exId of ids) {
    const best = best1RM(S, exId)
    if (!best) continue
    out.push({ exId, est: best.est, w: best.w, r: best.r, d: best.d, recent: inRange(best.d, recentFrom, today) })
  }
  return out.sort((a, b) => b.est - a.est || String(a.exId).localeCompare(String(b.exId))).slice(0, limit)
}

/**
 * 肌群训练量：最近 days 天里**已完成**的正式组，按 Easy Pro 的 16 个肌群折叠。
 * neglected：上一个同样长的周期练过、这个周期一组没练的肌群。
 */
export function muscleVolume(S, { days = 30, today = todayISO() } = {}) {
  const all = S?.workouts || []
  const from = daysAgo(today, days - 1)
  const prevFrom = daysAgo(today, days * 2 - 1)
  const done = s => s?.done === true
  const fold = load => {
    const out = {}
    for (const [slug, v] of Object.entries(load || {})) {
      const id = SLUG_TO_EASY[slug]
      if (id) out[id] = (out[id] || 0) + Number(v) || 0
    }
    return out
  }
  const cur = fold(loadOfWorkouts(all.filter(w => inRange(w?.d, from, today)), done))
  const prev = fold(loadOfWorkouts(all.filter(w => inRange(w?.d, prevFrom, daysAgo(today, days))), done))
  const total = Object.values(cur).reduce((n, v) => n + v, 0)
  const rows = EASY_MUSCLES.map(m => ({
    id: m.id, name: m.name,
    sets: round1(cur[m.id] || 0),
    prev: round1(prev[m.id] || 0),
  })).sort((a, b) => b.sets - a.sets || a.name.localeCompare(b.name, 'zh-Hans-CN'))
  return {
    days, total: round1(total), rows,
    neglected: rows.filter(r => r.sets === 0 && r.prev > 0).map(r => r.id),
  }
}
