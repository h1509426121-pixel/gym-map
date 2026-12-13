// 器械 → 用户读得懂的信息：按肌群找器械、上次使用、不可用时的替代动作。
//
// 全部是纯函数，不改地图、不改状态；时间由调用方注入（today），测试直接喂状态。
// 口径与数据页一致：没有记录就是没有（读不到返回 null / 空数组），不编造重量与日期。

import { allExercises, exOr } from './exercises.js'
import { musclesOf } from './muscles.js'
import { EASY_BY_ID, SLUG_TO_EASY } from './easy-muscles.js'
import { e1rmSeries } from './onerm.js'
import { workoutDay } from './history.js'
import { todayISO } from './format.js'
import { suggestedSubstitutes, relatedSubstitutes } from './exercise-substitutes.js'

const list = v => (Array.isArray(v) ? v : [])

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
 * 这台器械不可用时的替代动作：先用同族动作，没有再用同类型同肌群的近似动作。
 * 已经在器械上的动作不再出现；可用的器械没有替代动作（空数组）。
 */
export function substitutesOfItem(S, item, { limit = 6 } = {}) {
  if (!item?.off) return []
  const all = allExercises(S)
  const seen = new Set(list(item.exIds))
  const out = []
  for (const id of list(item.exIds)) {
    const ex = exOr(id)
    if (!ex) continue
    for (const cand of [...suggestedSubstitutes(all, ex), ...relatedSubstitutes(all, ex)]) {
      if (!cand || seen.has(cand.id)) continue
      seen.add(cand.id)
      out.push({ forId: ex.id, ex: cand })
    }
  }
  return out.slice(0, limit)
}
