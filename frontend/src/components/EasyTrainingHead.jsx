import { useNavigate } from 'react-router-dom'
import { todayISO } from '../lib/format.js'
import { cnDateWeek } from '../lib/easy-date.js'
import EasySettingsLink from './EasySettingsLink.jsx'
import Icon from './Icon.jsx'

// 训练入口两个站点（今日 / 周计划）共用的头部：日期、标题、器械地图、设置，位置完全一致。
//
// 两个页面只换下面的切换栏与正文，头部只有这一份实现，所以不会出现「周计划多一个标题、
// 多一个返回按钮」这种层级重复。

export default function EasyTrainingHead() {
  const nav = useNavigate()
  return (
    <header className="ep-page-head ep-page-head-row">
      <div>
        <p className="ep-page-date">{cnDateWeek(todayISO())}</p>
        <h1 className="ep-page-title">训练</h1>
      </div>
      <div className="ep-head-actions">
        <button type="button" className="ep-map-btn" onClick={() => nav('/gym-map')} aria-label="器械地图">
          <Icon name="map" />
          <span>地图</span>
        </button>
        <EasySettingsLink />
      </div>
    </header>
  )
}
