// Easy Pro 训练统计页的分析层 —— 全部读真实训练记录，复用上游的纯函数，不另造一套算法：
//
//   · 个人最佳：每个动作的历史最佳估算 1RM 及其来源组（lib/onerm.js best1RM）
//
// 没有记录就是没有：没练过的动作不在列表里。
//
// 训练概览与近期进步只在数据首页（lib/easy-data-stats.js），单动作重量趋势与每周肌群训练量在
// 详细统计（views/Stats.jsx）；这里不再各放一份。

import { best1RM } from './onerm.js'
import { isoOf, todayISO } from './format.js'

const atNoon = iso => new Date(iso + 'T12:00:00')
const daysAgo = (today, n) => { const d = atNoon(today); d.setDate(d.getDate() - n); return isoOf(d) }
const inRange = (d, from, to) => !!d && d >= from && d <= to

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
