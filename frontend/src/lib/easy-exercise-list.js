// 添加动作弹窗与动作库共用的一套：清单、搜索、排序、名称规范。
//
// 清单的来源只有一处（lib/easy-exercise-links.js 的 relevantExercises）：器械地图关联的动作、
// 历史训练里的动作、计划里的动作、自己建的动作。底座那五千多个用不上的动作不再出现在任何清单里。
// 名称默认只显示中文（英文原名与别名在动作详情里），搜索同时认中文、英文与别名。

import { searchWithBrands } from './brand-search.js'
import { isFav } from './favourites.js'
import { isCustomEx } from './exercises.js'
import { mapsOf } from './easy-gymmap.js'
import { relevantExercises, muscleNamesOfExercise } from './easy-exercise-links.js'
import { exerciseNamePlain, exerciseNameClass, t } from './i18n.js'

const list = v => (Array.isArray(v) ? v : [])
const RECENT_DAYS = 30
const RELEVANCE_HEAD = 10

/** 每个动作最近一次训练的时间（毫秒）；没练过的不在里面。 */
export function lastUsedOf(S) {
  const out = new Map()
  for (const w of list(S?.workouts)) {
    const at = Date.parse(String(w?.d || '') + 'T12:00:00')
    if (!Number.isFinite(at)) continue
    for (const e of list(w?.entries)) {
      if (!e?.id) continue
      if ((out.get(e.id) || 0) < at) out.set(e.id, at)
    }
  }
  return out
}

/** 每个动作练过多少次。 */
export function useCountOf(S) {
  const out = new Map()
  for (const w of list(S?.workouts)) for (const e of list(w?.entries)) {
    if (!e?.id) continue
    out.set(e.id, (out.get(e.id) || 0) + 1)
  }
  return out
}

/** 已经在某个模板里的动作。 */
export function plannedIdsOf(S) {
  const out = new Set()
  for (const r of list(S?.routines)) for (const e of list(r?.ex)) if (e?.id) out.add(e.id)
  return out
}

/**
 * 没有搜索词时的顺序：最近用过（30 天内）→ 经常练（≥2 次）→ 收藏或已在模板里 → 其余按名称。
 * 顺序是确定的，不会随机推荐。
 */
export function rankExercises(S, items, { now = Date.now() } = {}) {
  const last = lastUsedOf(S)
  const count = useCountOf(S)
  const planned = plannedIdsOf(S)
  const recentFrom = now - RECENT_DAYS * 864e5
  const bucket = e => {
    const at = last.get(e.id)
    if (at && at >= recentFrom) return 0
    if ((count.get(e.id) || 0) >= 2) return 1
    if (isFav(S, e.id) || planned.has(e.id)) return 2
    return 3
  }
  const name = e => exerciseNamePlain(e) || e.n || e.id
  return items
    .map((e, i) => ({ e, i, b: bucket(e) }))
    .sort((x, y) => (x.b - y.b)
      || (x.b === 0 ? ((last.get(y.e.id) || 0) - (last.get(x.e.id) || 0)) : x.b === 1 ? ((count.get(y.e.id) || 0) - (count.get(x.e.id) || 0)) : 0)
      || name(x.e).localeCompare(name(y.e), 'zh-Hans-CN')
      || (x.i - y.i))
    .map(x => x.e)
}

/** 搜索：相关性优先；前几条保持相关顺序，其后把练过或计划过的提前。 */
export function searchOrder(S, items, q) {
  const found = searchWithBrands(items, S, q)
  if (!String(q || '').trim()) return found
  const head = found.slice(0, RELEVANCE_HEAD)
  const last = lastUsedOf(S)
  const planned = plannedIdsOf(S)
  const mine = e => (last.has(e.id) || planned.has(e.id) ? 0 : 1)
  const tail = found.slice(RELEVANCE_HEAD).map((e, i) => ({ e, i }))
    .sort((a, b) => (mine(a.e) - mine(b.e)) || (a.i - b.i)).map(x => x.e)
  return [...head, ...tail]
}

/** 一份动作清单：有搜索词就按相关性搜，没有就按个人使用顺序排。`all` 只给测试与特殊调用方用。 */
export function exerciseList(S, { q = '', all = null, now } = {}) {
  const base = relevantExercises(S, { all })
  return String(q || '').trim() ? searchOrder(S, base, q) : rankExercises(S, base, { now })
}

/** 清单里显示的名称：中文名，不带英文括号、版本号与视角词（lib/exercise-name-clean.js）。 */
export const rowName = e => exerciseNamePlain(e) || e?.n || e?.id || ''
export const rowNameClass = e => exerciseNameClass(e)
/** 第二行：主要肌群 · 器械。 */
export const rowSub = e => [...muscleNamesOfExercise(e, { limit: 2 }), e?.eq ? t(e.eq) : ''].filter(Boolean).join(' · ')

/**
 * 选择器首屏的几小段，不把清单铺开：
 *   最近使用（30 天内练过）→ 常用动作（练过两次以上或收藏）→ 计划里的动作
 *   → 器械地图上的动作（按器械分组，一台器械一段）→ 自己建的动作
 * 前三段每段最多 `limit` 条，已经出现过的动作不会在后面重复；地图与自建动作不设上限，
 * 因为它们一共就那么多，而且「这个动作在哪台器械上做」正是要找的。
 * `planIds` 由调用方给（今天这堂或正在编辑的那一天）。
 */
export function homeSections(S, { planIds = null, now = Date.now(), limit = 5, all = null } = {}) {
  const base = relevantExercises(S, { all })
  const byId = new Map(base.map(e => [e.id, e]))
  const last = lastUsedOf(S)
  const count = useCountOf(S)
  const planned = planIds ? new Set(planIds) : plannedIdsOf(S)
  const recentFrom = now - RECENT_DAYS * 864e5
  const seen = new Set()
  const take = ids => {
    const out = []
    for (const id of ids) {
      if (out.length >= limit) break
      if (seen.has(id)) continue
      const e = byId.get(id)
      if (!e) continue
      seen.add(id)
      out.push(e)
    }
    return out
  }

  const recent = take([...last.entries()].filter(([, at]) => at >= recentFrom).sort((a, b) => b[1] - a[1]).map(([id]) => id))
  const frequent = take([
    ...base.filter(e => isFav(S, e.id)).map(e => e.id),
    ...[...count.entries()].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]).map(([id]) => id),
  ])
  const plan = take([...planned])

  // 器械地图：一台器械一段，只列还没在上面出现过的动作；一台都不剩的器械不摆空标题。
  const machines = new Map()
  for (const { id: mapId, map } of mapsOf(S)) {
    for (const it of list(map?.items)) {
      if (it?.off) continue
      const items = list(it?.exIds).filter(id => !seen.has(id)).map(id => byId.get(id)).filter(Boolean)
      if (!items.length) continue
      for (const e of items) seen.add(e.id)
      machines.set(mapId + '::' + it.id, { key: 'map:' + mapId + ':' + it.id, title: it.code ? `${it.code} ${it.label}` : it.label, items })
    }
  }
  const own = base.filter(e => isCustomEx(e) && !seen.has(e.id))
  for (const e of own) seen.add(e.id)

  return [
    { key: 'recent', title: '最近使用', items: recent },
    { key: 'frequent', title: '常用动作', items: frequent },
    { key: 'plan', title: '计划里的动作', items: plan },
    ...machines.values(),
    { key: 'custom', title: '自己建的动作', items: own },
  ].filter(sec => sec.items.length > 0)
}

/** 练过、收藏或已经在模板里的动作，按个人使用顺序排。 */
export function frequentExercises(S, { all = null, now = Date.now() } = {}) {
  const base = relevantExercises(S, { all })
  const last = lastUsedOf(S)
  const count = useCountOf(S)
  const planned = plannedIdsOf(S)
  const mine = base.filter(e => last.has(e.id) || (count.get(e.id) || 0) >= 1 || isFav(S, e.id) || planned.has(e.id))
  return rankExercises(S, mine, { now })
}
