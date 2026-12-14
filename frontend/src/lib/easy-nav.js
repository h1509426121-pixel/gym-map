// The one navigation model: where every route sits.
//
//   level 0  the first-level pages (恢复 / 今日训练 / 周计划 / 数据): stations of one container
//   level 1  设置, a full-screen page above them
//   level 2  the second-level pages: a settings page, 小米健康, 数据与同步, 器械地图, 训练历史 …
//   level 3  a detail page under a second-level one (a muscle, a routine)
//
// What a path looks like says nothing about its level: 小米健康 is `/xiaomi`, not `/data/xiaomi`.
// So the level is declared here, once, and everything else asks this file:
//
//   lib/page-motion.js       level  → how a page arrives (slide in, slide back, fade)
//   components/SpNav.jsx     up, name → how it leaves when there is no history to go back to
//   App.back-button / tests  that every route in App.jsx is in this table
//
// `up` is the page a back button goes to when the app was opened straight onto this one (a link,
// a bookmark, a reload with nothing behind it). With history, back returns to the page this one
// was opened from instead (lib/nav.js), whatever that was. `name` is what a back button that
// returns here calls it.
import { STATIONS } from './easy-pager.js'

/** 是不是一级页面的路径（四个站点）。 */
export const isStationPath = p => STATIONS.some(s => s.path === String(p || ''))

/** Every page route of the app, with its place in the hierarchy (App.jsx serves exactly these). */
export const PAGE_ROUTES = [
  // 设置：独立全屏页。
  { path: '/settings', level: 1, up: '/recovery', name: '设置' },

  // 设置的二级页（外观、隐私与安全、关于、计时提醒……）。
  { path: '/settings/:page', level: 2, up: '/settings', name: '设置' },
  // Easy Pro 自己的二级页：路径是独立的，层级在这里说。
  { path: '/training-prefs', level: 2, up: '/settings', name: '训练偏好' },
  { path: '/sync', level: 2, up: '/settings', name: '数据与同步' },
  { path: '/backup', level: 2, up: '/sync', name: '备份与恢复' },
  { path: '/migrate', level: 2, up: '/data', name: '导入旧版数据' },
  { path: '/recover', level: 2, up: '/data', name: '回收站与冲突记录' },
  { path: '/xiaomi', level: 2, up: '/data', name: '小米健康' },
  { path: '/health', level: 2, up: '/data', name: '健康记录' },
  { path: '/account', level: 2, up: '/data', name: '账户' },
  { path: '/profiles', level: 2, up: '/training', name: '本机档案' },
  { path: '/gym-map', level: 2, up: '/training', name: '地图' },
  { path: '/history', level: 2, up: '/data', name: '训练历史' },
  { path: '/data/body', level: 2, up: '/data', name: '身体数据' },
  { path: '/data/analysis', level: 2, up: '/data', name: '训练分析' },
  { path: '/recovery/muscles', level: 2, up: '/recovery', name: '全部肌群' },
  { path: '/recovery/about', level: 2, up: '/recovery', name: '关于恢复估算' },
  // 上游页面在 Easy Pro 里同样是二级页（只有直链能到的也在表里，层级与返回才有统一答案）。
  { path: '/stats', level: 2, up: '/data', name: '统计' },
  { path: '/library', level: 2, up: '/training', name: '动作库' },
  { path: '/measurements', level: 2, up: '/data', name: '身体围度' },
  { path: '/plan/loop', level: 2, up: '/plan', name: '计划' },
  { path: '/plan/programmes', level: 2, up: '/plan', name: '训练周期' },
  { path: '/workout', level: 2, up: '/training', name: '训练' },
  { path: '/muscles', level: 2, up: '/library', name: '肌群' },
  { path: '/progress-photos', level: 2, up: '/stats', name: '进度照片' },

  // 三级页：二级页下面的详情。
  { path: '/recovery/muscle/:id', level: 3, up: '/recovery', name: '恢复' },
  { path: '/plan/r/:id', level: 3, up: '/plan', name: '周计划' },
  { path: '/plan/prog/:id', level: 3, up: '/plan/programmes', name: '训练周期' },
]

const sameShape = (pattern, path) => {
  const a = pattern.split('/'), b = path.split('/')
  return a.length === b.length && a.every((seg, i) => (seg[0] === ':' ? b[i] !== '' : seg === b[i]))
}

/** The route a path is: a station, a page of the table, or null (a redirect, an unknown path). */
export const routeOf = p => {
  const path = String(p || '')
  const station = STATIONS.find(s => s.path === path)
  if (station) return { path, level: 0, up: null, name: station.name }
  return PAGE_ROUTES.find(r => r.path === path) || PAGE_ROUTES.find(r => r.path.includes(':') && sameShape(r.path, path)) || null
}

/** How deep a page sits (0 = a first-level page); null for a path that is no page. */
export const levelOf = p => routeOf(p)?.level ?? null

/** Where a page's back goes when there is no history behind it. */
export const upOf = p => routeOf(p)?.up ?? null

/** What a back button that returns to this page calls it. */
export const nameOf = p => routeOf(p)?.name ?? null

// The paths App.jsx answers with a redirect instead of a page (its <Navigate> routes).
const REDIRECTS = { '/home': '/training', '/settings/account': '/account' }

/**
 * The page a path leads to when it is not a page itself: a stale link, an address that names
 * nothing, or one of the screens that only exists while its module is on. null for a real page.
 *
 * App.jsx renders the destination straight away and lets the address bar catch up behind it. The
 * router's own <Navigate> draws nothing while it works out where to go, so every such link — and
 * the entry screen at "/", the first time 本机模式 is chosen — used to commit a page with no
 * content in it for a few frames before the real one arrived.
 */
export const redirectOf = (p, { body = true } = {}) => {
  const path = String(p || '')
  if (REDIRECTS[path]) return REDIRECTS[path]
  if (!routeOf(path)) return '/recovery'
  if (!body && (path === '/progress-photos' || path === '/measurements')) return '/recovery'
  return null
}
