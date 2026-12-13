// 一级页面之间的左右滑动（恢复 → 今日训练 → 周计划 → 数据）。
//
// 判断全部复用 lib/easy-pager.js 的纯函数（slop、提交距离、甩动、站点表），这里只负责把触摸事件
// 接上去，并把不该抢的手势让出去：
//   · 屏幕两侧 20px：上游的边缘返回手势（lib/edge-swipe-back.js）住在那儿；
//   · 横向能滚的条（标签条、地图等）：手指在滚条，不是在翻页；
//   · 自己带横向手势的行（.swrow / SwipeCards）与滑块、输入框；
//   · 纵向为主的拖动：那是滚动页面。
// 监听器全部是 passive 的，从不 preventDefault，所以页面的滚动和点击都不受影响；
// 只有在松手时手势已经被判成横向，才会换一个站点。
import { STATIONS, stationOf, lockOf, targetOf } from './easy-pager.js'

export const EDGE_PX = 20   // 同 lib/edge-swipe-back.js 的 EDGE_PX
const IGNORED = 'textarea,select,input[type="range"],[role="slider"],[contenteditable="true"],video[controls],audio,.chips,[data-swipe-ignore],.swrow,.workout-swipe-surface'

const scrollsSideways = el => {
  for (let n = el; n && n !== document.body; n = n.parentElement) {
    if (n.scrollWidth > n.clientWidth + 1 && getComputedStyle(n).overflowX !== 'visible') return true
  }
  return false
}

/**
 * @param {object} o
 * @param {HTMLElement} o.el       手势所在的容器（#app）
 * @param {() => string} o.getPath  当前路径
 * @param {(path: string) => void} o.navigate 换一个站点
 * @returns {() => void} 卸载
 */
export function installStationSwipe({ el, getPath, navigate, now = () => Date.now() }) {
  let g = null
  const width = () => el.clientWidth || window.innerWidth || 1
  const onStart = e => {
    g = null
    const t = e.touches?.[0]
    if (!t) return
    const path = getPath()
    if (!STATIONS.some(s => s.path === path)) return
    if (t.clientX <= EDGE_PX || t.clientX >= width() - EDGE_PX) return
    const target = e.target
    if (target?.closest?.(IGNORED)) return
    if (scrollsSideways(target)) return
    g = { id: t.identifier, x: t.clientX, y: t.clientY, t: now(), index: stationOf(path), lock: null, dx: 0 }
  }
  const onMove = e => {
    if (!g) return
    const t = [...(e.touches || [])].find(x => x.identifier === g.id)
    if (!t) return
    g.dx = t.clientX - g.x
    if (!g.lock) g.lock = lockOf(g.dx, t.clientY - g.y)
  }
  const onEnd = () => {
    const cur = g
    g = null
    if (!cur || cur.lock !== 'go') return
    const vx = cur.dx / Math.max(1, now() - cur.t)
    const to = targetOf({ index: cur.index, dx: cur.dx, width: width(), vx, count: STATIONS.length })
    if (to !== cur.index) navigate(STATIONS[to].path)
  }
  const onCancel = () => { g = null }
  el.addEventListener('touchstart', onStart, { passive: true })
  el.addEventListener('touchmove', onMove, { passive: true })
  el.addEventListener('touchend', onEnd, { passive: true })
  el.addEventListener('touchcancel', onCancel, { passive: true })
  return () => {
    el.removeEventListener('touchstart', onStart)
    el.removeEventListener('touchmove', onMove)
    el.removeEventListener('touchend', onEnd)
    el.removeEventListener('touchcancel', onCancel)
  }
}
