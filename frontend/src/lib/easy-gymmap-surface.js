// 器械 → 用户读得懂的信息：主要训练部位、上次使用、当前计划是否在用、按肌群找器械。
//
// 全部是纯函数，不改地图、不改状态；时间由调用方注入（today），测试直接喂状态。
// 口径与数据页一致：没有记录就是没有（读不到返回 null / 空数组），不编造重量与日期。

import { exOr } from './exercises.js'
import { musclesOf } from './muscles.js'
import { EASY_BY_ID, SLUG_TO_EASY } from './easy-muscles.js'
import { e1rmSeries } from './onerm.js'
import { effectiveRoutineIds, workoutDay } from './history.js'
import { isoOf, todayISO } from './format.js'
import { machineKindOf, KIND_BY_ID, NO_MACHINE } from './machine-kinds.js'
import { gymsOf } from './gym-inventory.js'

const list = v => (Array.isArray(v) ? v : [])
const isMap = v => !!v && typeof v === 'object' && !Array.isArray(v)
const round1 = v => Math.round(v * 10) / 10

/** 这台器械关联的动作一共练哪些 Easy Pro 肌群（未跟踪的 slug 不进）。 */
function foldMuscles(item) {
  const out = {}
  for (const id of list(item?.exIds)) {
    const ex = exOr(id)
    if (!ex) continue
    for (const [slug, w] of Object.entries(musclesOf(ex) || {})) {
      const easy = SLUG_TO_EASY[slug]
      if (easy) out[easy] = (out[easy] || 0) + Number(w) || 0
    }
  }
  return out
}

/** 器械的主要训练部位，按负荷从大到小；没有关联动作就是空数组。 */
export function musclesOfItem(item, { limit = 3 } = {}) {
  return Object.entries(foldMuscles(item))
    .filter(([, v]) => v > 0)
    .sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0])))
    .slice(0, limit)
    .map(([id, v]) => ({ id, name: EASY_BY_ID[id]?.name || id, load: round1(v) }))
}

/**
 * 这台器械是 openGym 里的哪种器械（lib/machine-kinds.js 的 kind id）。
 * 显式记下的 `mk` 优先；否则由它关联的动作推出来：关联的动作全都需要同一种机器时就是那一种，
 * 需要的不止一种（或都不是机器）就是 null——不猜。
 */
export function machineKindOfItem(item) {
  if (item?.mk && KIND_BY_ID[item.mk]) return item.mk
  const kinds = new Set()
  for (const id of list(item?.exIds)) {
    const k = machineKindOf(exOr(id))
    if (k && k !== NO_MACHINE) kinds.add(k)
  }
  return kinds.size === 1 ? [...kinds][0] : null
}

/** 器械类型的显示名（走 openGym 的语言包）；不是已知类型时返回 null。 */
export const machineKindLabel = id => (KIND_BY_ID[id] ? KIND_BY_ID[id].label() : null)

/** 这张地图关联的 openGym 场馆（设备档案）：没有关联或档案已删时是 null。 */
export function gymOfMap(S, map) {
  const id = map?.gymId
  return id ? gymsOf(S).find(g => g.id === id) || null : null
}

/** 这张地图上能练到某个肌群的器械（按器械列表原顺序）。 */
export function itemsForMuscle(map, muscleId) {
  if (!muscleId) return list(map?.items)
  return list(map?.items).filter(it => (foldMuscles(it)[muscleId] || 0) > 0)
}

/** 这张地图实际覆盖到的肌群（给筛选按钮用），按器械数量从多到少。 */
export function musclesOfMap(map, { limit = 16 } = {}) {
  const count = {}
  for (const it of list(map?.items)) {
    for (const id of Object.keys(foldMuscles(it))) count[id] = (count[id] || 0) + 1
  }
  return Object.entries(count)
    .sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0])))
    .slice(0, limit)
    .map(([id, n]) => ({ id, name: EASY_BY_ID[id]?.name || id, items: n }))
}

/**
 * 上次使用这台器械：最近一次练它的记录。
 * 能给出重量 × 次数时给最佳组（估算 1RM 的来源组）；计时 / 自重 / 助力类给不出重量时，只给日期。
 * 没有练过就是 null。
 */
export function lastUseOfItem(S, item, { today = todayISO() } = {}) {
  const exIds = list(item?.exIds)
  if (!exIds.length) return null
  let best = null
  for (const exId of exIds) {
    const pts = e1rmSeries(S, exId).filter(p => !p?.d || p.d <= today)
    if (!pts.length) continue
    const last = [...pts].sort((a, b) => (a.t || 0) - (b.t || 0)).at(-1)
    if (!last) continue
    if (!best || String(last.d) > String(best.d)) best = { exId, d: last.d, w: last.w, r: last.r, est: last.y }
  }
  if (best) return best
  let fallback = null
  for (const w of list(S?.workouts)) {
    const d = workoutDay(w)
    if (!d || d > today) continue
    for (const e of list(w.entries)) {
      if (!exIds.includes(e?.id)) continue
      if (!(e.sets || []).some(s => s?.done === true)) continue
      if (!fallback || d > fallback.d) fallback = { exId: e.id, d, w: null, r: null, est: null }
    }
  }
  return fallback
}

/**
 * 未来几天（默认 7 天，含今天）的计划里有没有这台器械上的动作。
 * 状态里没有计划数据时如实返回 `known: false`，页面不显示这一行。
 */
export function planUseOfItem(S, item, { today = todayISO(), days = 7 } = {}) {
  const exIds = new Set(list(item?.exIds))
  // 没有浮动周队列（queue 为 null）是常态，不影响按星期读计划；缺计划本身才算不知道。
  const planner = Array.isArray(S?.routines) && isMap(S?.dayPlan) && isMap(S?.week)
  if (!planner || !exIds.size) return { known: false, used: false, days: [], today: false }
  const hits = []
  for (let i = 0; i < days; i++) {
    const d = new Date(today + 'T12:00:00')
    d.setDate(d.getDate() + i)
    const iso = isoOf(d)
    const used = effectiveRoutineIds(S, iso, today)
      .map(id => S.routines.find(r => r.id === id))
      .filter(Boolean)
      .some(r => list(r.ex).some(c => exIds.has(c?.id)))
    if (used) hits.push(iso)
  }
  return { known: true, used: hits.length > 0, days: hits, today: hits.includes(today) }
}
