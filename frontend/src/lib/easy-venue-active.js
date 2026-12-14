// 当前场馆 —— 地图页与动作选择器共用的一份答案。
//
// 地图页把「现在看的是哪个场馆」记在这台设备的 localStorage 里（不上传：换设备时各自从第一个
// 场馆开始）。可用动作清单按当前场馆计算，所以选择器必须和地图页读到同一个场馆，不能各记各的。
import { mapsOf } from './easy-gymmap.js'

export const ACTIVE_MAP_KEY = 'easy-gym-map-id'

/** 这台设备上记着的场馆 id；没有或读不到就是 null。 */
export const readActiveMapId = () => {
  try { return globalThis.localStorage?.getItem(ACTIVE_MAP_KEY) || null } catch { return null }
}

/** 记住场馆 id；传 null 忘掉它（回到第一个场馆）。 */
export const writeActiveMapId = id => {
  try {
    if (id) globalThis.localStorage?.setItem(ACTIVE_MAP_KEY, id)
    else globalThis.localStorage?.removeItem(ACTIVE_MAP_KEY)
  } catch { /* 隐私模式：这次不记，下次仍从第一个场馆开始 */ }
}

/** 当前场馆的 id：记着的那个还在就用它，否则是第一个场馆；一个场馆都没有就是 null。 */
export const activeMapIdOf = S => {
  const venues = mapsOf(S)
  const wanted = readActiveMapId()
  return venues.some(v => v.id === wanted) ? wanted : venues[0]?.id || null
}
