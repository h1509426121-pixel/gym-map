// @vitest-environment happy-dom
// 一级页面左右滑动的接线（lib/easy-swipe-stations.js）：判断本身在 easy-pager.test.js 里，
// 这里守住「哪些手势不抢」——纵向滚动、屏幕边缘、标签条、自己的横向行、非站点页面。
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { installStationSwipe } from './easy-swipe-stations.js'

let host, nav, stop
const fire = (type, x, y, id = 1) => {
  const e = new Event(type, { bubbles: true })
  e.touches = type === 'touchend' ? [] : [{ identifier: id, clientX: x, clientY: y }]
  host.dispatchEvent(e)
}
const drag = (from, to, steps = 6) => {
  fire('touchstart', from[0], from[1])
  for (let i = 1; i <= steps; i++) fire('touchmove', from[0] + ((to[0] - from[0]) * i) / steps, from[1] + ((to[1] - from[1]) * i) / steps)
  fire('touchend', to[0], to[1])
}

beforeEach(() => {
  host = document.createElement('div')
  host.style.width = '390px'
  document.body.appendChild(host)
  Object.defineProperty(host, 'clientWidth', { value: 390, configurable: true })
  nav = vi.fn()
})
afterEach(() => { stop?.(); stop = null; host.remove() })

const mount = (path, inner = '<div id="pad">page</div>') => {
  stop?.()   // 同一个容器上只留一套监听（真实应用里也只有一套）
  host.innerHTML = inner
  stop = installStationSwipe({ el: host, getPath: () => path, navigate: nav, now: () => 1000 })
}

describe('一级页面的左右滑动', () => {
  it('横向拖过提交距离：换到下一个站点', () => {
    mount('/recovery')
    drag([320, 420], [70, 420])
    expect(nav).toHaveBeenCalledWith('/training')
  })

  it('往回拖：换到上一个站点；到头就不再动', () => {
    mount('/training')
    drag([70, 420], [320, 420])
    expect(nav).toHaveBeenCalledWith('/recovery')
    nav.mockClear()
    mount('/recovery')
    drag([70, 420], [320, 420])
    expect(nav).not.toHaveBeenCalled()
  })

  it('纵向为主的拖动是滚动页面，不换站点', () => {
    mount('/data')
    drag([200, 300], [210, 120])
    expect(nav).not.toHaveBeenCalled()
  })

  it('从屏幕边缘开始的手势不抢（那是边缘返回的地盘）', () => {
    mount('/recovery')
    drag([8, 420], [300, 420])
    drag([384, 420], [90, 420])
    expect(nav).not.toHaveBeenCalled()
  })

  it('起点在标签条里：不抢', () => {
    mount('/plan', '<div class="chips"><button class="chip">背部</button></div>')
    const chip = host.querySelector('.chip')
    const e1 = new Event('touchstart', { bubbles: true })
    e1.touches = [{ identifier: 1, clientX: 320, clientY: 420 }]
    chip.dispatchEvent(e1)
    const e2 = new Event('touchmove', { bubbles: true })
    e2.touches = [{ identifier: 1, clientX: 200, clientY: 420 }]
    chip.dispatchEvent(e2)
    const e3 = new Event('touchend', { bubbles: true })
    e3.touches = []
    chip.dispatchEvent(e3)
    expect(nav).not.toHaveBeenCalled()
  })

  it('起点在带自己横向手势的行里（.swrow）：不抢', () => {
    mount('/plan', '<div class="swrow">训练计划</div>')
    const row = host.querySelector('.swrow')
    for (const [type, x] of [['touchstart', 320], ['touchmove', 200], ['touchend', 70]]) {
      const e = new Event(type, { bubbles: true })
      e.touches = type === 'touchend' ? [] : [{ identifier: 1, clientX: x, clientY: 420 }]
      row.dispatchEvent(e)
    }
    expect(nav).not.toHaveBeenCalled()
  })

  it('不是站点页面（训练中、历史、设置…）：不接', () => {
    mount('/workout')
    drag([320, 420], [70, 420])
    mount('/settings')
    drag([320, 420], [70, 420])
    expect(nav).not.toHaveBeenCalled()
  })
})
