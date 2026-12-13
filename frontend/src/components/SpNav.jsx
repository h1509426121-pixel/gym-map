import { useNavigate } from 'react-router-dom'
import Icon from './Icon.jsx'

// 二级与三级页面的导航：左边是返回键（写它回到哪里），中间是标题，右边留给页面自己的操作。
//
// 设置的各二级页（外观、隐私与安全、计时提醒……）与 Easy Pro 自己的二级页共用这一份，
// 所以两边的导航是同一个东西，而不是两套长得像的样式。返回键带 data-back，左缘滑动返回
// （lib/edge-swipe-back.js）按的就是它，滑动与点按落在同一个地方；安卓返回键走历史，不受影响。
//
//   title      页面标题
//   backLabel  返回键上的字：它回到的那一页（「设置」「数据」「恢复」……）
//   backTo     返回键按下去要去的路由；同时是滑动返回时垫在下面的那一页
//   onBack     不给 backTo 时由页面自己决定怎么退（历史后退 / 上一层）
//   actions    页面级操作（第二套的按钮），没有就不占位
//   summary    标题下面的一句说明
export default function SpNav({ title, backLabel, backTo, onBack, actions = null, summary = null, tour }) {
  const nav = useNavigate()
  const go = () => { if (onBack) onBack(); else if (backTo) nav(backTo) }
  return (
    <>
      <div className="sp-nav">
        <button type="button" className="sp-back" data-tour={tour} data-back={backTo || undefined} onClick={go}>
          <Icon name="chevronLeft" /><span>{backLabel}</span>
        </button>
        <h1 className="sp-title">{title}</h1>
        <div className="sp-nav-actions">{actions}</div>
      </div>
      {summary && <p className="sp-summary">{summary}</p>}
    </>
  )
}
