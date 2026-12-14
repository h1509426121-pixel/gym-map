// 从「添加动作」打开器械地图选动作：把这次请求放在内存里，页面切换不会丢。
//
// 请求只活在这次打开的页面里：刷新或重开 App 之后它就没了，地图退回普通地图（不会把动作
// 加到已经不存在的那堂训练里）。器械地图页用 peekMapPick() 读，用完（或离开页面）takeMapPick()。

let pending = null

/**
 * 记下一次「从地图选动作」的请求。返回键与「完成」回到发起它的那个页面（走历史，components/SpNav.jsx）。
 * @param {{title?: string, onPick: (exId: string) => boolean|void}} req
 */
export function requestMapPick(req) {
  pending = req && typeof req.onPick === 'function' ? { ...req, at: Date.now() } : null
  return pending
}

/** 当前的请求（没有就是 null）；不会清掉它。 */
export const peekMapPick = () => pending

/** 取走并清掉当前请求。 */
export function takeMapPick() {
  const p = pending
  pending = null
  return p
}

// 上一次用的是哪台器械：优先把它选中，少翻一次地图。
const LAST_KEY = 'easy-gym-map-last-item'
const SEP = '::'

export function readLastItem() {
  try {
    const v = localStorage.getItem(LAST_KEY)
    if (!v) return null
    const [mapId, itemId] = v.split(SEP)
    return mapId && itemId ? { mapId, itemId } : null
  } catch { return null }
}

export function writeLastItem(mapId, itemId) {
  try {
    if (mapId && itemId) localStorage.setItem(LAST_KEY, mapId + SEP + itemId)
    else localStorage.removeItem(LAST_KEY)
  } catch { /* 隐私模式：不记就是了 */ }
}
