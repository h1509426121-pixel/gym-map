// Easy Pro 数据页的分析层 —— 全部读真实训练记录，复用上游的纯函数，不另造一套算法：
//
//   · 年度活动：次数、训练日、最长连续、当前连续（lib/history.js 的容量与时长）
//   · 力量趋势：每个动作的估算 1RM 曲线与变化（lib/onerm.js e1rmSeries）
//   · 个人最佳：每个动作的历史最佳估算 1RM 及其来源组（lib/onerm.js best1RM）
//   · 肌群训练量：按 Easy Pro 的 16 个肌群折叠的实际完成组数（lib/muscles.js loadOfWorkouts），
//     以及「上个周期练过、这个周期没练」的长期未训练肌群
//
// 没有记录就是没有：没有可比对象时 improved 为 null，不谎称进步；没练过的肌群是 0，不是缺省。

import { sessionVolume, workoutDuration } from './history.js'
import { e1rmSeries, best1RM } from './onerm.js'
import { loadOfWorkouts } from './muscles.js'
import { EASY_MUSCLES, SLUG_TO_EASY } from './easy-muscles.js'
import { isoOf, todayISO } from './format.js'

const DAY = 86400000
const atNoon = iso => new Date(iso + 'T12:00:00')
const daysAgo = (today, n) => { const d = atNoon(today); d.setDate(d.getDate() - n); return isoOf(d) }
const gapDays = (a, b) => Math.round((atNoon(b) - atNoon(a)) / DAY)
const round1 = v => Math.round(v * 10) / 10
const inRange = (d, from, to) => !!d && d >= from && d <= to

/** 近一年的活动概览：次数、训练日、时长、容量、最长连续与当前连续天数。 */
export function yearActivity(S, today = todayISO()) {
  const from = daysAgo(today, 364)
  const byDay = new Map()
  let sessions = 0, minutes = 0, volume = 0
  for (const w of S?.workouts || []) {
    if (!inRange(w?.d, from, today)) continue
    const cur = byDay.get(w.d) || { n: 0, vol: 0, min: 0 }
    cur.n += 1
    cur.vol += sessionVolume(w, S)
    cur.min += Math.max(0, Math.round(workoutDuration(w) / 60000))
    byDay.set(w.d, cur)
    sessions += 1
  }
  for (const v of byDay.values()) { minutes += v.min; volume += v.vol }
  const days = [...byDay.keys()].sort()
  let longest = 0, run = 0, prev = null
  for (const d of days) {
    run = prev && gapDays(prev, d) === 1 ? run + 1 : 1
    if (run > longest) longest = run
    prev = d
  }
  // 当前连续：今天还没练不算断，从昨天往前数。
  let current = 0
  for (let i = 0; i < 366; i++) {
    const d = daysAgo(today, i)
    if (byDay.has(d)) { current += 1; continue }
    if (i === 0) continue
    break
  }
  return { from, to: today, sessions, days: days.length, minutes, volume: Math.round(volume), longest, current }
}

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
 * low / high：占总量不到 5% / 超过 35% 的肌群（只有总量足够时才有意义）。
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
    share: total ? (cur[m.id] || 0) / total : 0,
  })).sort((a, b) => b.sets - a.sets || a.name.localeCompare(b.name, 'zh-Hans-CN'))
  return {
    days, total: round1(total), rows,
    neglected: rows.filter(r => r.sets === 0 && r.prev > 0).map(r => r.id),
    low: total >= 10 ? rows.filter(r => r.sets > 0 && r.share < 0.05).map(r => r.id) : [],
    high: total >= 10 ? rows.filter(r => r.share > 0.35).map(r => r.id) : [],
  }
}

/**
 * 肌群平衡的结论：只说站得住的那一句。
 *   · uneven —— 有上个周期练过而这个周期没练的肌群，或占比超出 5%–35%；页面逐条说明；
 *   · thin   —— 折算量不足 10，占比没有参考意义，不做判断；
 *   · even   —— 练到的肌群占比都在 5%–35% 之间，且没有「上个周期练过、这个周期没练」的肌群。
 * trained 是这个周期练到的肌群个数；没练到的肌群不参与占比，也不算「偏科」。
 */
export function muscleBalance(mv) {
  const total = Number(mv?.total) || 0
  const trained = (mv?.rows || []).filter(r => r.sets > 0).length
  const flagged = (mv?.neglected?.length || 0) + (mv?.high?.length || 0) + (mv?.low?.length || 0) > 0
  if (flagged) return { kind: 'uneven', enough: total >= 10, trained }
  if (total < 10) return { kind: 'thin', enough: false, trained }
  return { kind: 'even', enough: true, trained }
}
