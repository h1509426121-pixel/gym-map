import { useNavigate } from 'react-router-dom'
import Icon from './Icon.jsx'

// 设置入口 — 三个一级页（恢复 / 训练 / 数据）共用。
//
// 设置是独立全屏页，入口只在这里出现一次：上游把它放在自己的首页右上角，而那一页不是 Easy Pro 的
// 产品（它的品牌、每周次数目标、签到都在上面），已经不再可达。
export default function EasySettingsLink() {
  const nav = useNavigate()
  return (
    <button type="button" className="ep-gear" onClick={() => nav('/settings')} aria-label="设置">
      <Icon name="gear" />
    </button>
  )
}
