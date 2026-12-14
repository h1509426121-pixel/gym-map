// 今日训练页的读法：今天练什么、练到哪了、还剩什么。
//
// 全部是纯函数：状态由调用方给、日期由调用方给，不写任何东西。
// 口径只有一套——进行中的会话（S.active）是唯一真相；没有会话时读今天计划排出来的行
// （buildCombinedEntries，和「开始」用的是同一套），所以页面上看到的数字就是开始后会拿到的数字。
// 没有记录就是没有：不补零、不放假数据。

import { exOr } from './exercises.js'
import { exerciseNamePlain, exerciseNameClass } from './i18n.js'
import { isWarmupRow } from './workout-model.js'
import { setUnits, doneUnits, setLabel, lastEntryFor } from './history.js'
import { musclesOf } from './muscles.js'
import { EASY_BY_ID, SLUG_TO_EASY } from './easy-muscles.js'
import { mapsOf } from './easy-gymmap.js'
import { buildCombinedEntries, deriveSessionName } from './session-merge.js'
import { daySessionsStatus, nextSessionIds } from './day-sessions.js'
import { speedUnitOf } from './speed.js'
import { exUnitOf, viewEntry } from './ex-unit.js'
import { todayISO } from './format.js'

const list = v => (Array.isArray(v) ? v : [])

/** 进行中的训练会话；编辑历史记录、补记过去的训练都不是「正在练」。 */
export const liveActive = S => (S?.active && !S.active.editingWorkoutId && !S.active.backfill ? S.active : null)

/** 今天这堂训练的名字；休息日或没有计划时是 null。 */
export function todayTitle(S, today = todayISO()) {
  const A = liveActive(S)
  if (A) return A.name || '自由训练'
  const sessions = daySessionsStatus(S, today)
  const first = sessions.find(x => !x.done) || sessions[0]
  return first ? deriveSessionName(first.routines.map(r => r.name)) || '训练' : null
}

/** 今天该练的那堂训练的计划 id；进行中时是它自己的。 */
export function todayIds(S, today = todayISO()) {
  const A = liveActive(S)
  if (A) return list(A.routineIds)
  return nextSessionIds(S, today)
}

/** 这堂训练主要练哪些肌群（Easy Pro 的 16 个肌群，按负荷从大到小）。 */
export function muscleNamesOf(entries, { limit = 3 } = {}) {
  const load = {}
  for (const e of list(entries)) {
    const ex = exOr(e?.id)
    if (!ex) continue
    for (const [slug, w] of Object.entries(musclesOf(ex) || {})) {
      const easy = SLUG_TO_EASY[slug]
      if (easy) load[easy] = (load[easy] || 0) + (Number(w) || 0)
    }
  }
  return Object.entries(load)
    .filter(([, v]) => v > 0)
    .sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0])))
    .slice(0, limit)
    .map(([id]) => EASY_BY_ID[id]?.name || id)
}

/** 一条动作的建议：几组、每组多少次（或多久）。读的是会话已经排好的行，和训练页同一套读法。 */
export function suggestLine(entry, { unit, speedUnit = null } = {}) {
  const work = list(entry?.sets).filter(s => !isWarmupRow(s))
  if (!work.length) return '开始后逐组记录'
  const labels = work.map(s => setLabel(entry.id, s, entry.target, speedUnit, unit))
  const same = labels.every(l => l === labels[0])
  return same ? `${work.length} 组 · ${labels[0]}` : `${work.length} 组 · ${labels.join('，')}`
}

/** 一条动作的完成情况：按「组」计，单侧动作两侧各算一组（和训练页的进度同一口径）。 */
export function entryProgress(entry) {
  const sets = list(entry?.sets)
  const total = sets.reduce((n, s) => n + setUnits(s), 0)
  const done = sets.reduce((n, s) => n + doneUnits(s), 0)
  return { done, total, complete: total > 0 && done >= total }
}

/** 上次练这个动作练了什么，写成一行参考；没有练过就是 null（不写「上次 0」）。 */
export function lastLine(S, entry, { speedUnit = null } = {}) {
  const last = lastEntryFor(S, entry?.id, entry?.rid, entry)
  const sets = list(last?.sets)
  if (!sets.length) return null
  const unit = exUnitOf(S, entry.id)
  const labels = sets.map(s => setLabel(entry.id, s, last.target, speedUnit, unit))
  const same = labels.every(l => l === labels[0])
  return '上次 ' + (same ? `${labels[0]} × ${labels.length} 组` : labels.join('，'))
}

/** 未完成的在前、已完成的沉到底；两边各自保持计划顺序。 */
export function orderRows(rows) {
  return rows
    .map((row, i) => [row, i])
    .sort((a, b) => (Number(a[0].complete) - Number(b[0].complete)) || (a[1] - b[1]))
    .map(x => x[0])
}

/** 这份档案里有没有排过任何训练：某一天排了、轮换里有内容，或者有别人排的队列。 */
export function hasAnyPlan(S) {
  if (!list(S?.routines).length) return false
  const any = v => [].concat(v || []).length > 0
  if (Object.values(S?.week || {}).some(any)) return true
  if (Object.values(S?.dayPlan || {}).some(any)) return true
  if (list(S?.rotation?.sequence).length) return true
  return list(S?.queue?.ids).length > 0
}

/**
 * 今天这一页属于哪种状态，页面按它换文案与入口：
 *   live     正在练（进行中的会话）
 *   planned  今天排了训练，还没开始
 *   empty    今天排了训练，但那一堂里还没有动作
 *   done     今天排的训练已经完成
 *   rest     真正的休息日（这份档案排过训练，只是今天没有）
 *   noplan   还没有制定计划（不能显示成休息日）
 */
export function todayState(S, today = todayISO()) {
  if (liveActive(S)) return 'live'
  const sessions = daySessionsStatus(S, today)
  if (!sessions.length) return hasAnyPlan(S) ? 'rest' : 'noplan'
  if (sessions.every(s => s.done)) return 'done'
  return nextSessionIds(S, today) ? 'planned' : 'empty'
}

/** 今日训练页要用的全部数据。`rows[].idx` 是进行中会话里的下标（预览时为 -1，不能直接记组）。 */
export function todayView(S, today = todayISO()) {
  const A = liveActive(S)
  const ids = todayIds(S, today)
  const entries = list(A ? A.entries : (ids ? buildCombinedEntries(S, ids).entries : []))
  const speedUnit = speedUnitOf(S)
  const mapped = new Set(mapsOf(S).flatMap(v => list(v.map?.items).flatMap(i => list(i.exIds))))
  const rows = entries.map((entry, idx) => {
    const ex = exOr(entry.id)
    // 读的时候用动作自己的单位（和训练页一样），写的时候由 lib/easy-quick-record.js 换回去。
    const shown = viewEntry(S, entry)
    return {
      key: `${entry.id}:${idx}`,
      idx: A ? idx : -1,
      id: entry.id,
      // 清单里只写中文名；英文名留在动作详情里（lib/i18n.js exerciseNamePlain）。
      name: ex ? exerciseNamePlain(ex) : entry.id,
      nameClass: exerciseNameClass(ex),
      suggest: suggestLine(shown, { unit: exUnitOf(S, entry.id), speedUnit }),
      last: lastLine(S, entry, { speedUnit }),
      mapped: mapped.has(entry.id),
      entry: shown,
      ...entryProgress(shown),
    }
  })
  const done = rows.reduce((n, r) => n + r.done, 0)
  const total = rows.reduce((n, r) => n + r.total, 0)
  const sessions = daySessionsStatus(S, today)
  return {
    live: !!A,
    ids,
    title: todayTitle(S, today),
    muscles: muscleNamesOf(entries),
    rows: orderRows(rows),
    progress: { done, total, pct: total ? Math.round((done / total) * 100) : 0 },
    sessions,
    pending: sessions.filter(s => !s.done).length,
    hasRoutines: list(S?.routines).length > 0,
  }
}
