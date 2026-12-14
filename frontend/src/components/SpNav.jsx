import { useNavigate } from 'react-router-dom'
import Icon from './Icon.jsx'
import { backSteps, beginBack, pathBefore, pathNow, settling } from '../lib/nav.js'
import { nameOf, upOf } from '../lib/easy-nav.js'

/**
 * How a page leaves. Back goes to the entry it was opened from whenever history has one, so the
 * same page returns to wherever it was opened from rather than to a fixed parent; opened straight
 * onto (a link, a reload with nothing behind it) it goes up to its place in the navigation model
 * (lib/easy-nav.js) instead. `up` is that place when a page has one of its own (a settings page
 * under another settings page).
 *
 * `to` is where it lands: the page the edge swipe back shows underneath while the finger moves
 * (lib/edge-swipe-back.js), and the page the label is taken from.
 */
export function useBack(up) {
  const nav = useNavigate()
  const fallback = up === undefined ? upOf(pathNow()) : up
  const to = pathBefore() || fallback
  const go = e => {
    const steps = backSteps()
    if (steps > 0) {
      // A tap while the page is still arriving goes nowhere, as on the iPhone: two quick taps on
      // the same spot would otherwise press the back button of the page that has just come in and
      // leave two levels at once. The edge swipe's own click is not a tap and always goes.
      if (e?.isTrusted && settling()) return
      if (beginBack()) nav(-steps)
    } else if (fallback) nav(fallback, { replace: true })
  }
  return { to, label: nameOf(to) || '返回', go }
}

// 二级与三级页面的导航：左边是返回键（它回到来时的那一页），中间是标题，右边留给页面自己的操作。
//
// 设置的各二级页（外观、隐私与安全、计时提醒……）与 Easy Pro 自己的二级页共用这一份，
// 所以两边的导航是同一个东西，而不是两套长得像的样式。返回键带 data-back，左缘滑动返回
// （lib/edge-swipe-back.js）按的就是它，滑动与点按落在同一个地方；安卓返回键走历史，不受影响。
//
//   title      页面标题
//   backLabel  返回键上的字；不写就是它回到的那一页的名字（「设置」「数据」「恢复」……）
//   up         没有历史可退时回到哪里；不写就是导航模型里这一页的上一级
//   actions    页面级操作（第二套的按钮），没有就不占位
//   summary    标题下面的一句说明
export default function SpNav({ title, backLabel, up, actions = null, summary = null, tour }) {
  const back = useBack(up)
  return (
    <>
      <div className="sp-nav">
        <button type="button" className="sp-back" data-tour={tour} data-back={back.to || undefined} onClick={back.go}>
          <Icon name="chevronLeft" /><span>{backLabel || back.label}</span>
        </button>
        <h1 className="sp-title">{title}</h1>
        <div className="sp-nav-actions">{actions}</div>
      </div>
      {summary && <p className="sp-summary">{summary}</p>}
    </>
  )
}
