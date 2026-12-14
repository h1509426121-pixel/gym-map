// 添加动作弹窗与动作库共用的一套：搜索、筛选、排序、名称规范（产品指令 §8）。
//
// 两处不再各写各的：名称默认只显示中文（英文原名与别名在动作详情里），搜索同时认中文、英文与别名
// （lib/exercises.js 的语料），筛选合并成「部位 / 动作类型 / 器械」一组，没有搜索词时的顺序是确定的。

import { allExercises, searchExercises, everydayScore, byCategories, byEquipment } from './exercises.js'
import { searchWithBrands } from './brand-search.js'
import { activeProfile, exAvailable } from './equipment.js'
import { isFav } from './favourites.js'
import { mapsOf } from './easy-gymmap.js'
import { exerciseNamePlain, exerciseNameClass, t } from './i18n.js'
import { MUSCLE_NAME } from './muscles.js'

const list = v => (Array.isArray(v) ? v : [])
const RECENT_DAYS = 30
const RELEVANCE_HEAD = 10
// 名字按中文排序用的比较器：只建一次。localeCompare 每次调用都要重新解析区域，比这个慢得多。
const zhCollator = new Intl.Collator('zh-Hans-CN')
const nameOf = e => exerciseNamePlain(e) || e.n || e.id
// 排序用的名字：只在真的要比较名字时才现算（x.n 缓存）。
const nameKey = x => (x.n ??= nameOf(x.e))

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
 * 没有搜索词时的顺序：
 *   1 最近用过（30 天内）→ 2 经常练（≥2 次）→ 3 收藏或已在模板里 → 4 当前场馆有的器械 → 5 其它常规动作
 * 没有任何个人记录时按常用度（everydayScore）排、再按名称，顺序是确定的，不会随机推荐。
 */
export function rankExercises(S, items, { now = Date.now() } = {}) {
  const last = lastUsedOf(S)
  const count = useCountOf(S)
  const planned = plannedIdsOf(S)
  const profile = activeProfile(S)
  const recentFrom = now - RECENT_DAYS * 864e5
  const bucket = e => {
    const at = last.get(e.id)
    if (at && at >= recentFrom) return 0
    if ((count.get(e.id) || 0) >= 2) return 1
    if (isFav(S, e.id) || planned.has(e.id)) return 2
    if (!profile || exAvailable(S, e)) return 3
    return 4
  }
  // 名字与常用度每个动作只算一次：排序要比较几万次，每次现算一遍展示名（带英文括号的那条路径）
  // 正是打开「添加动作」卡住一秒多的原因（实测 4× CPU 降速 1530 ms）。顺序与原来完全一致。
  return items
    .map((e, i) => ({ e, i, b: bucket(e), s: everydayScore(e), n: nameOf(e) }))
    .sort((x, y) => (x.b - y.b)
      || (x.b === 0 ? ((last.get(y.e.id) || 0) - (last.get(x.e.id) || 0)) : x.b === 1 ? ((count.get(y.e.id) || 0) - (count.get(x.e.id) || 0)) : 0)
      || (y.s - x.s)
      || zhCollator.compare(x.n, y.n)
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

/**
 * 一份动作清单：`q` 搜索、`bp` 部位、`cats` 动作类型、`eqs` 器械，`onlyAvailable` 只留当前场馆有的器械。
 * 返回 `{ list, hidden, catOpts, eqOpts, catOn, eqOn }`：`hidden` 是搜索找到但场馆没有的数量。
 */
export function exerciseList(S, { q = '', bp = '', cats = [], eqs = [], onlyAvailable = true, all = null, now } = {}) {
  const base = all || allExercises(S)
  const scoped = bp ? base.filter(e => e.bp === bp) : base
  const searched = String(q || '').trim() ? searchOrder(S, scoped, q) : scoped
  const byCat = byCategories(searched, cats)
  const profile = onlyAvailable ? activeProfile(S) : null
  const inGym = profile ? byCat.list.filter(e => exAvailable(S, e)) : byCat.list
  const hidden = String(q || '').trim() ? byCat.list.length - inGym.length : 0
  const byEq = byEquipment(inGym, eqs)
  const ranked = String(q || '').trim() ? byEq.list : rankExercises(S, byEq.list, { now })
  return { list: ranked, hidden, catOpts: byCat.opts, catOn: byCat.on, eqOpts: byEq.opts, eqOn: byEq.on, profile }
}

/** 筛选面板的选项：按「如果选了这些」算一遍，所以面板里出现的每一项都有结果。 */
export function filterOptions(S, { q = '', bp = '', cats = [], eqs = [], onlyAvailable = true, all = null } = {}) {
  const base = all || allExercises(S)
  const scoped = bp ? base.filter(e => e.bp === bp) : base
  const searched = String(q || '').trim() ? searchOrder(S, scoped, q) : scoped
  const byCat = byCategories(searched, cats)
  const profile = onlyAvailable ? activeProfile(S) : null
  const inGym = profile ? byCat.list.filter(e => exAvailable(S, e)) : byCat.list
  const byEq = byEquipment(inGym, eqs)
  return { catOpts: byCat.opts, catOn: byCat.on, eqOpts: byEq.opts, eqOn: byEq.on }
}

/** 清单里显示的名称：默认只写中文，英文原名与别名留在动作详情。 */
export const rowName = e => exerciseNamePlain(e) || e?.n || e?.id || ''
export const rowNameClass = e => exerciseNameClass(e)
/** 第二行：主要肌群 · 器械。 */
export const rowSub = e => [t(MUSCLE_NAME[e?.tg] || e?.tg || e?.bp || ''), t(e?.eq || '')].filter(Boolean).join(' · ')

/**
 * 这个动作在器械地图上对应哪几台器械（按场馆与器械的原有顺序，不改地图）。
 * 选动作时用它告诉用户「这个动作在哪台器械上做」，也用来记住上一次用的是哪台。
 */
export function gearOf(S, exId) {
  const out = []
  for (const { id: mapId, map } of mapsOf(S)) {
    for (const it of list(map?.items)) {
      if (!list(it.exIds).includes(exId)) continue
      out.push({ mapId, mapName: map?.name || '', itemId: it.id, label: it.label || '', code: it.code || '', zone: it.zone || '', off: !!it.off })
    }
  }
  return out
}

/** 动作行里写的器械位置，例如「A3 坐姿推胸」；没有关联器械（或都不可用）就是空串。 */
export function gearLine(S, exId) {
  const gear = gearOf(S, exId).filter(g => !g.off)
  if (!gear.length) return ''
  const first = gear[0]
  const name = first.code ? `${first.code} ${first.label}` : first.label
  return gear.length > 1 ? `${name} 等 ${gear.length} 台` : name
}

/**
 * 选择器首屏：只给四小段，不把整个动作库铺开（产品指令 §2）。
 *   最近使用（30 天内练过）→ 常用动作（练过两次以上或收藏）→ 计划里的动作 → 少量推荐
 * 每段最多 `limit` 条，已经出现过的动作不会在后面重复；没有任何个人记录时只有「推荐」，
 * 推荐按常用度排、不随机。`planIds` 由调用方给（今天这堂或正在编辑的那一天）。
 */
export function homeSections(S, { planIds = null, now = Date.now(), limit = 5, all = null } = {}) {
  const base = all || allExercises(S)
  const byId = new Map(base.map(e => [e.id, e]))
  const last = lastUsedOf(S)
  const count = useCountOf(S)
  const planned = planIds ? new Set(planIds) : plannedIdsOf(S)
  const profile = activeProfile(S)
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
  // 推荐只要前 limit 条：整库排序要比较几万次名字，这里只维护前 limit 个位置——常用度不同就不比名字，
  // 名字只在真的打平时才现算。顺序与「整库排序后取前 limit」完全一致（常用度、名字、原顺序）。
  const order = (x, y) => (y.s - x.s) || zhCollator.compare(nameKey(x), nameKey(y)) || (x.i - y.i)
  const before = (x, y) => order(x, y) < 0
  const top = []
  if (limit > 0) base.forEach((e, i) => {
    if (seen.has(e.id) || (profile && !exAvailable(S, e))) return
    const x = { e, i, s: everydayScore(e), n: null }
    if (top.length === limit && !before(x, top[limit - 1])) return
    let at = top.length
    while (at > 0 && before(x, top[at - 1])) at--
    top.splice(at, 0, x)
    if (top.length > limit) top.pop()
  })
  const recommend = top.map(x => x.e)

  return [
    { key: 'recent', title: '最近使用', items: recent },
    { key: 'frequent', title: '常用动作', items: frequent },
    { key: 'plan', title: '计划里的动作', items: plan },
    { key: 'recommend', title: '推荐', items: recommend },
  ].filter(sec => sec.items.length > 0)
}

/** 「常用动作」入口的完整清单：练过、收藏或已经在模板里的动作，按个人使用顺序排。 */
export function frequentExercises(S, { all = null, now = Date.now() } = {}) {
  const base = all || allExercises(S)
  const last = lastUsedOf(S)
  const count = useCountOf(S)
  const planned = plannedIdsOf(S)
  const mine = base.filter(e => last.has(e.id) || (count.get(e.id) || 0) >= 1 || isFav(S, e.id) || planned.has(e.id))
  return rankExercises(S, mine, { now })
}

export { searchExercises }
