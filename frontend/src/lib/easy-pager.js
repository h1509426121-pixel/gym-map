// The ribbon's own arithmetic — pure, so the gesture's decisions can be tested without a browser.
//
// Easy Pro's first level is one continuous ribbon of four stations:
//
//     恢复  →  今日训练  →  周计划  →  数据
//
// 今日训练 and 周计划 are the two halves of the 训练 entry, so a swipe never dead-ends: from
// 恢复 the next station is today's training, from today's training the next is the weekly plan,
// and from the weekly plan the next is 数据. The tab bar stays three entries; it highlights
// 训练 for both of its stations.

export const SLOP_PX = 10            // movement before the gesture decides sideways or not
export const COMMIT_FRACTION = 0.25  // of the width: past this the station changes on release
export const FLICK_PX_PER_MS = 0.45  // a flick this fast changes station from any distance past the slop
export const SETTLE_MS = 240

/**
 * Once the finger has moved past the slop: 'go' for a sideways drag, 'abort' for a scroll
 * (more vertical than sideways), null while it has not decided yet.
 */
export function lockOf(dx, dy, slop = SLOP_PX) {
  const ax = Math.abs(dx)
  const ay = Math.abs(dy)
  if (ax < slop && ay < slop) return null
  return ax > ay ? 'go' : 'abort'
}

/** On release: the station the ribbon lands on — the next one past the commit distance or with a flick, else the one it is on. */
export function targetOf({ index, dx, width, vx, count }) {
  if (!(width > 0) || !(count > 1) || !dx) return index
  const step = dx < 0 ? 1 : -1
  const far = Math.abs(dx) >= width * COMMIT_FRACTION
  const flick = Math.abs(vx) >= FLICK_PX_PER_MS && Math.abs(dx) > SLOP_PX
  if (!far && !flick) return index
  return Math.min(count - 1, Math.max(0, index + step))
}

/**
 * The strip's translate in px while the finger is down: its own movement, held back at the two
 * ends of the ribbon so the drag shows there is nothing further that way.
 */
export function offsetOf({ index, dx, width, count }) {
  const base = -index * width
  const edge = (index <= 0 && dx > 0) || (index >= count - 1 && dx < 0)
  return base + (edge ? dx * 0.3 : dx)
}

/** The station a path belongs to; an unknown one lands on today's training. `name` is what another
 *  page's back button calls it (lib/easy-nav.js). */
export const STATIONS = Object.freeze([
  Object.freeze({ key: 'recovery', path: '/recovery', name: '恢复' }),
  Object.freeze({ key: 'today', path: '/training', name: '训练' }),
  Object.freeze({ key: 'week', path: '/plan', name: '周计划' }),
  Object.freeze({ key: 'data', path: '/data', name: '数据' }),
])

export const stationOf = pathname => {
  const i = STATIONS.findIndex(s => s.path === String(pathname || ''))
  return i < 0 ? 1 : i
}
