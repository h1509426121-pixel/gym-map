import { useNavigate } from 'react-router-dom'

// Easy Pro 二级页面的统一头部：左边返回、中间 17px 标题、右边可选操作。
//
// 一级页面的大标题（30–32px）只属于 恢复 / 训练 / 数据；二级页面一律用这一行导航标题，
// 同级页面不再各写各的标题大小。返回键带 data-back，边缘滑动返回（lib/edge-swipe-back.js）
// 按的就是它，所以滑动和点按落在同一个地方。

export default function EasySubHead({ title, backLabel, backTo, onBack, actions = null, summary = null }) {
  const nav = useNavigate()
  const go = () => { if (onBack) onBack(); else if (backTo) nav(backTo) }
  return (
    <header className="ep-subhead">
      <button type="button" className="ep-back" data-back={backTo || undefined} onClick={go}>‹ {backLabel}</button>
      <h1 className="ep-subhead-title">{title}</h1>
      <div className="ep-subhead-actions">{actions}</div>
      {summary && <p className="ep-subhead-summary">{summary}</p>}
    </header>
  )
}
