// Easy Pro 场馆器械地图 —— 纯函数层（解析、校验、清洗、增删改、检索、导出）。
//
// 地图存在 S.gymMaps 里（{ [mapId]: { v, name, basemap, items, gymId?, _ts } }），按场馆整份参与同步
// （lib/sync-merge.js 的 STAMPED_MAPS：每个场馆一个条目，谁改得晚谁赢）。这里不碰 store、不碰
// DOM、不依赖语言包，测试直接喂数据。
//
// 三件必须守住的底线：
//   1. 器械 id 不可变：导入、编辑、导出都原样保留 id，不重新编号、不改写历史 id。
//   2. 底图必须清洗：SVG 去掉脚本、事件属性与外部引用后才允许进入状态与 DOM；图片只接受
//      data:image/* 的 base64。清洗失败就退化为「无底图」，绝不带着可疑内容渲染。
//   3. 与原生数据的关系只增不猜：`gymId` 是 openGym 场馆（设备档案）的 id，`items[].mk` 是 openGym
//      的器械类型 id，器械上的 `exIds` 是动作库里的动作 id。三者都是可选的：没有就照旧工作，
//      绝不凭名称猜一个 id 写进去（lib/easy-gymmap-surface.js 负责读它们与由动作推出器械类型）。

export const MAP_FORMAT = 'easy-pro-gym-map'
export const MAP_V = 1

export const ITEM_KINDS = ['machine', 'station', 'free', 'bench', 'storage', 'other']
export const KIND_LABEL = {
  machine: '固定器械',
  station: '综合训练器',
  free: '自由重量',
  bench: '训练凳与架',
  storage: '收纳',
  other: '其他',
}
// 旧版 Easy Pro 器械分类（equipment.json 的 category）到新分类的对应。
export const LEGACY_KIND = {
  machine: 'machine',
  station: 'station',
  free_weight_station: 'free',
  movable_bench: 'bench',
  storage: 'storage',
}

export const MAP_NAME_MAX = 40
export const ITEM_LABEL_MAX = 40
export const ITEM_CODE_MAX = 12
export const ITEM_ZONE_MAX = 8
export const ITEM_NOTE_MAX = 120
export const MAX_ITEMS = 400
export const MAX_EXIDS = 12
export const MAX_BASEMAP_CHARS = 600000
export const DEFAULT_SIZE = { w: 1000, h: 1400 }
// 最小热区（底图单位）：再小的器械也按这个尺寸绘制，保证手指点得到。
export const MIN_ITEM = 8

const isMap = v => !!v && typeof v === 'object' && !Array.isArray(v)
const list = v => (Array.isArray(v) ? v : [])

/** 去掉控制字符、合并空白、限长。空串返回 ''。 */
export function cleanText(v, max) {
  const s = String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim()
  return s.slice(0, max)
}
/** 器械 / 动作 / 场馆 id：只保留安全字符，绝不凭空生成。 */
export const cleanId = v => {
  const s = String(v ?? '').trim()
  return /^[A-Za-z0-9_.:-]{1,48}$/.test(s) ? s : null
}
const num = (v, min, max) => {
  const n = Number(v)
  return Number.isFinite(n) && n >= min && n <= max ? n : null
}

/**
 * 把一段 SVG 文本清洗成可以安全渲染的样子；不是 SVG、太大或清洗后不剩 <svg> 时返回 null。
 *
 * 去掉：XML 声明 / DOCTYPE / 注释；script、foreignObject、iframe、object、embed、audio、video、
 * link、meta、base 与 SMIL 动画（可改属性、可执行）；所有 on* 事件属性；指向外部或脚本的
 * href / xlink:href / src；含 url() / @import / expression() / javascript: 的 style。
 */
export function sanitizeSvg(src) {
  if (typeof src !== 'string' || !src.trim()) return null
  let s = src.replace(/^\uFEFF/, '').trim()
  s = s.replace(/<\?xml[\s\S]*?\?>/gi, '').replace(/<!DOCTYPE[\s\S]*?>/gi, '').replace(/<!--[\s\S]*?-->/g, '')
  const start = s.search(/<svg[\s>]/i)
  if (start < 0) return null
  s = s.slice(start)
  const BAD = 'script|foreignObject|iframe|object|embed|audio|video|link|meta|base|animate|animateTransform|animateMotion|set|handler|listener'
  s = s.replace(new RegExp(`<(${BAD})\\b[\\s\\S]*?<\\/\\1\\s*>`, 'gi'), '')
  s = s.replace(new RegExp(`<(${BAD})\\b[^>]*\\/?>`, 'gi'), '')
  s = s.replace(/<style\b([^>]*)>([\s\S]*?)<\/style\s*>/gi, (m, attrs, css) =>
    /url\(|@import|expression\(|javascript:/i.test(css) ? '' : `<style${attrs}>${css}</style>`)
  s = s.replace(/<[a-zA-Z][^>]*>/g, tag => tag.replace(
    /\s([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*("([^"]*)"|'([^']*)'|([^\s"'>]+))/g,
    (m, name, _raw, dq, sq, bare) => {
      const value = String(dq ?? sq ?? bare ?? '')
      const lower = name.toLowerCase()
      if (lower.startsWith('on')) return ' '
      if (['href', 'xlink:href', 'src', 'from', 'to', 'values'].includes(lower) && !/^(#|data:image\/)/i.test(value.trim())) return ' '
      if (/javascript:|vbscript:|data:text\/html/i.test(value)) return ' '
      if (lower === 'style' && /url\(|expression\(|javascript:|@import/i.test(value)) return ' '
      return m
    }))
  s = s.trim()
  if (!/^<svg[\s>]/i.test(s)) return null
  if (s.length > MAX_BASEMAP_CHARS) return null
  return s
}

/** 底图在 <image href> 里用的地址：SVG 走编码后的 data URL，图片原样返回。 */
export function basemapHref(basemap) {
  if (!basemap) return null
  if (basemap.kind === 'svg' && basemap.data) return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(basemap.data)}`
  if (basemap.kind === 'image' && basemap.data) return basemap.data
  return null
}

/** 一台器械的规范化结果；缺 id、名称或坐标时返回 null（调用方据此记为「丢弃」）。 */
export function normalizeItem(raw) {
  if (!isMap(raw)) return null
  const id = cleanId(raw.id)
  const label = cleanText(raw.label ?? raw.name, ITEM_LABEL_MAX)
  if (!id || !label) return null
  const b = isMap(raw.bounds) ? raw.bounds : raw
  const x = num(b.x, -1e6, 1e6), y = num(b.y, -1e6, 1e6)
  if (x == null || y == null) return null
  const w = num(b.w ?? b.width, MIN_ITEM, 1e6) ?? MIN_ITEM
  const h = num(b.h ?? b.height, MIN_ITEM, 1e6) ?? MIN_ITEM
  const exIds = [...new Set(list(raw.exIds).map(cleanId).filter(Boolean))].slice(0, MAX_EXIDS)
  const item = {
    id,
    code: cleanText(raw.code ?? raw.displayCode, ITEM_CODE_MAX),
    label,
    zone: cleanText(raw.zone, ITEM_ZONE_MAX),
    kind: ITEM_KINDS.includes(raw.kind) ? raw.kind : 'other',
    x, y, w, h,
    exIds,
    off: raw.off === true,
    note: cleanText(raw.note, ITEM_NOTE_MAX),
  }
  const load = cleanText(raw.load, 16)
  if (load) item.load = load
  // openGym 的器械类型 id（lib/machine-kinds.js）；是否真的存在由读它的那一层核对。
  const mk = cleanId(raw.mk)
  if (mk) item.mk = mk
  return item
}

/** 整份地图的规范化结果：字段收敛到已知集合，条目按 id 去重（先到先得），底图清洗。 */
export function normalizeMap(raw) {
  const src = isMap(raw) ? raw : {}
  const bm = isMap(src.basemap) ? src.basemap : null
  const w = num(bm?.w, 1, 1e6) ?? DEFAULT_SIZE.w
  const h = num(bm?.h, 1, 1e6) ?? DEFAULT_SIZE.h
  let basemap = { kind: 'none', w, h }
  if (bm?.kind === 'svg') {
    const svg = sanitizeSvg(bm.data)
    if (svg) basemap = { kind: 'svg', data: svg, w, h }
  } else if (bm?.kind === 'image' && typeof bm.data === 'string' &&
    /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(bm.data) && bm.data.length <= MAX_BASEMAP_CHARS) {
    basemap = { kind: 'image', data: bm.data, w, h }
  }
  const items = [], seen = new Set()
  for (const r of list(src.items)) {
    const it = normalizeItem(r)
    if (!it || seen.has(it.id)) continue
    seen.add(it.id)
    items.push(it)
    if (items.length >= MAX_ITEMS) break
  }
  const gymId = cleanId(src.gymId)
  return { v: MAP_V, name: cleanText(src.name, MAP_NAME_MAX) || '我的场馆', basemap, items, ...(gymId ? { gymId } : {}) }
}

/** 一张空地图（新场馆）。 */
export const emptyMap = (name = '我的场馆') => normalizeMap({ name, items: [] })

/**
 * 旧版 Easy Pro 的 equipment.json → 新地图。动作关联来自 `moveExIds`：
 * 既认旧版的动作 slug（suggestedMoves），也认动作中文名（actionName）。映射表里没有的
 * 一律记进 report.unmapped，**不猜**：器械照样导入，只是留待人工关联。
 */
export function fromLegacy(raw, { moveExIds = {} } = {}) {
  const vb = list(raw?.viewBox)
  const w = num(vb[2], 1, 1e6) ?? DEFAULT_SIZE.w
  const h = num(vb[3], 1, 1e6) ?? DEFAULT_SIZE.h
  const items = [], dropped = [], unmapped = new Set(), seen = new Set()
  for (const e of list(raw?.equipment)) {
    const item = normalizeItem({
      id: e?.id, code: e?.displayCode, label: e?.name, zone: e?.zone,
      kind: LEGACY_KIND[e?.category] || 'other', bounds: e?.bounds,
      note: e?.muscleNote || e?.locationStatus, load: e?.weightMode,
    })
    if (!item) { dropped.push({ id: e?.id ?? null, label: cleanText(e?.name, ITEM_LABEL_MAX), why: 'no-bounds' }); continue }
    if (seen.has(item.id)) { dropped.push({ id: item.id, label: item.label, why: 'duplicate' }); continue }
    const ids = new Set()
    for (const slug of list(e?.suggestedMoves)) {
      const hit = list(moveExIds[slug])
      if (hit.length) for (const id of hit) ids.add(id)
      else unmapped.add(slug)
    }
    if (e?.actionName) {
      const hit = list(moveExIds[e.actionName])
      if (hit.length) for (const id of hit) ids.add(id)
      else unmapped.add(e.actionName)
    }
    item.exIds = [...ids].map(cleanId).filter(Boolean).slice(0, MAX_EXIDS)
    seen.add(item.id)
    items.push(item)
    if (items.length >= MAX_ITEMS) break
  }
  const name = cleanText(raw?.name, MAP_NAME_MAX) || (raw?.floor ? `${cleanText(raw.floor, 4)} 楼健身房` : '我的场馆')
  const map = normalizeMap({ name, basemap: { kind: 'none', w, h }, items })
  return { ok: true, map, report: { source: 'legacy', items: map.items.length, dropped, unmapped: [...unmapped], warnings: [] } }
}

/**
 * 解析一份导入内容（JSON 文本或对象）。新格式（format/items）与旧版 equipment.json 都认。
 * 失败时给出人可读的 error 代码，绝不抛出。
 */
export function parseGymMap(input, opts = {}) {
  let raw = input
  if (typeof input === 'string') {
    try { raw = JSON.parse(input) } catch { return { ok: false, error: 'not-json' } }
  }
  if (!isMap(raw)) return { ok: false, error: 'not-object' }
  if (list(raw.equipment).length) return fromLegacy(raw, opts)
  if (raw.format && raw.format !== MAP_FORMAT) return { ok: false, error: 'unknown-format' }
  if (!Array.isArray(raw.items) && raw.format !== MAP_FORMAT) return { ok: false, error: 'not-a-map' }
  const map = normalizeMap(raw)
  const dropped = []
  const seen = new Set(map.items.map(i => i.id))
  for (const r of list(raw.items)) {
    const id = cleanId(r?.id)
    if (!id || !seen.has(id)) { dropped.push({ id: r?.id ?? null, label: cleanText(r?.label ?? r?.name, ITEM_LABEL_MAX), why: id ? 'invalid' : 'no-id' }); continue }
    seen.delete(id)
  }
  const warnings = []
  if (raw.basemap?.kind === 'svg' && map.basemap.kind !== 'svg') warnings.push('basemap-rejected')
  if (raw.basemap?.kind === 'image' && map.basemap.kind !== 'image') warnings.push('basemap-rejected')
  return { ok: true, map, report: { source: 'easy', items: map.items.length, dropped, unmapped: [], warnings } }
}

/** 导出成新格式的 JSON 文本（字段顺序稳定，便于 diff 与人工检查）。 */
export function exportMap(map) {
  const m = normalizeMap(map)
  return JSON.stringify({ format: MAP_FORMAT, v: MAP_V, name: m.name, ...(m.gymId ? { gymId: m.gymId } : {}), basemap: m.basemap, items: m.items }, null, 1)
}

/** 这座场馆对应 openGym 的哪座场馆（设备档案 id）；传 null 解除关联。 */
export function withGym(map, gymId) {
  const next = { ...map }
  const id = cleanId(gymId)
  if (id) next.gymId = id; else delete next.gymId
  return next
}

const fold = s => String(s ?? '').toLowerCase().replace(/\s+/g, '')
// 「F 区」「F区」都要能搜到区域 F：把结尾的「区」也当成一个可省的字。
const needlesOf = q => [...new Set([fold(q), fold(q).replace(/区$/, '')].filter(Boolean))]

/**
 * 检索：按名称 / 编号 / 区域，以及（传入 nameOf 时）关联动作的名称；可按分类与动作 id 过滤。
 * nameOf 由调用方给（动作名要过语言包），这一层不碰动作库。
 */
export function searchItems(map, { q = '', kind = 'all', exId = null, nameOf = null } = {}) {
  const needles = needlesOf(q)
  const hit = text => needles.some(n => fold(text).includes(n))
  return list(map?.items).filter(it => {
    if (kind && kind !== 'all' && it.kind !== kind) return false
    if (exId && !list(it.exIds).includes(exId)) return false
    if (!needles.length) return true
    if (hit(it.label) || hit(it.code) || hit(it.zone)) return true
    return !!nameOf && list(it.exIds).some(id => hit(nameOf(id)))
  })
}

/** 某个动作能用哪些器械（从训练计划定位器械）。 */
export const itemsForExercise = (map, exId) => list(map?.items).filter(it => list(it.exIds).includes(exId))

// ---- 增删改：全部返回新对象，不改传入的地图 ----
export function withItem(map, item) {
  const next = { ...map, items: [...list(map?.items)] }
  const i = next.items.findIndex(x => x.id === item.id)
  if (i >= 0) next.items[i] = item; else next.items.push(item)
  return next
}
export const withoutItem = (map, id) => ({ ...map, items: list(map?.items).filter(x => x.id !== id) })
/** 改一台器械的部分字段（位置、名称、可用状态……）；id 不存在时原样返回。 */
export function withItemPatch(map, id, patch) {
  const cur = list(map?.items).find(x => x.id === id)
  if (!cur) return map
  const next = normalizeItem({ ...cur, ...patch, id })
  return next ? withItem(map, next) : map
}
export function linkExercise(map, id, exId) {
  const cur = list(map?.items).find(x => x.id === id)
  const ex = cleanId(exId)
  if (!cur || !ex || list(cur.exIds).includes(ex) || list(cur.exIds).length >= MAX_EXIDS) return map
  return withItemPatch(map, id, { exIds: [...list(cur.exIds), ex] })
}
export function unlinkExercise(map, id, exId) {
  const cur = list(map?.items).find(x => x.id === id)
  if (!cur) return map
  return withItemPatch(map, id, { exIds: list(cur.exIds).filter(x => x !== exId) })
}

export function mapSummary(map) {
  const items = list(map?.items)
  const kinds = {}
  for (const it of items) kinds[it.kind] = (kinds[it.kind] || 0) + 1
  return {
    total: items.length,
    off: items.filter(i => i.off).length,
    linked: items.filter(i => list(i.exIds).length).length,
    kinds,
  }
}

let seq = 0
export const newItemId = (now = Date.now()) => `eq-${now.toString(36)}${(seq++).toString(36)}`
export const newMapId = (now = Date.now()) => `map-${now.toString(36)}${(seq++).toString(36)}`

// ---- store 读取（纯读，不改状态）----
export const mapsOf = S => Object.entries(isMap(S?.gymMaps) ? S.gymMaps : {})
  .filter(([, m]) => isMap(m))
  .map(([id, map]) => ({ id, map }))
export const mapById = (S, id) => (id && isMap(S?.gymMaps?.[id]) ? S.gymMaps[id] : null)
