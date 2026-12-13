import { useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { todayISO } from '../lib/format.js'
import { cnDateWeek } from '../lib/easy-date.js'
import { todayTitle } from '../lib/easy-today.js'
import EasySettingsLink from '../components/EasySettingsLink.jsx'
import EasyTrainingSwitch from '../components/EasyTrainingSwitch.jsx'
import { Button } from '../components/ui.jsx'
import { TodayBody } from './EasyTraining.jsx'
import { WeekBody } from './EasyPlan.jsx'

// 训练页容器：今日与周计划是同一个页面的两个站点（/training 与 /plan），共用页头（日期、标题、
// 入口）、切换栏、状态与布局规则。
//
// 两个站点第一次打开才挂载，之后一直留着，只是显示与隐藏：来回切换不再卸载重挂，点开一半的
// 动作、正在输入的组、滚动位置都还在。站点自己各自的滚动位置由 App.jsx 按路径记着并恢复。
export default function EasyTrainingPage({ station = 'today' }) {
  const nav = useNavigate()
  const today = todayISO()
  // 训练标题（有今天这堂的名字就写名字）：只订阅这一个字符串，状态里别的东西变了不重绘页头。
  const title = useStore(s => (station === 'today' ? todayTitle(s.S, today) : null))
  // 渲染时记下「见过」：同一帧里就把这一站挂上，不留一帧空白。
  const seen = useRef({ today: station === 'today', week: station === 'week' }).current
  seen[station] = true
  const isWeek = station === 'week'
  return (
    <div className="narrow" data-station={station}>
      <header className="sp-root-head">
        <div>
          <p className="sp-root-kicker">{cnDateWeek(today)}</p>
          <h1 className="sp-root-title">{isWeek ? '周计划' : '训练'}</h1>
          {/* 没有计划时这里不写，状态在下面的休息行里。 */}
          {title && <p className="small dim" style={{ marginTop: 2 }}>{title}</p>}
        </div>
        <div className="row" style={{ gap: 4 }}>
          {!isWeek && (
            <Button variant="ghost" size="sm" icon="map" onClick={() => nav('/gym-map')} aria-label="器械地图">地图</Button>
          )}
          <EasySettingsLink />
        </div>
      </header>

      <EasyTrainingSwitch active={station} />

      {seen.today && (
        <div className="ep-station" data-station="today" hidden={isWeek || undefined} aria-hidden={isWeek || undefined} inert={isWeek || undefined}>
          <TodayBody />
        </div>
      )}
      {seen.week && (
        <div className="ep-station" data-station="week" hidden={!isWeek || undefined} aria-hidden={!isWeek || undefined} inert={!isWeek || undefined}>
          <WeekBody />
        </div>
      )}
    </div>
  )
}
