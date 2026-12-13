import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { todayISO } from '../lib/format.js'
import { cnDateWeek } from '../lib/easy-date.js'
import { todayView } from '../lib/easy-today.js'
import { startToday, pickAndAddExercise } from '../lib/easy-quick-record.js'
import EasySettingsLink from '../components/EasySettingsLink.jsx'
import EasyTrainingSwitch from '../components/EasyTrainingSwitch.jsx'
import EasySetPanel from '../components/EasySetPanel.jsx'
import Icon from '../components/Icon.jsx'

// 训练 — Easy Pro 三个一级入口之一。
//
// 首页只回答「今天该做什么」：没有训练时是「今日休息」加一个「添加动作」；有训练时是一份动作清单，
// 每个动作只写名称、建议重量与次数、完成组数和完成状态。重量、次数、加组、加热身组都在点开动作后的
// 记组面板里（components/EasySetPanel.jsx），首页不会变成长表单。
//
// 记组写的是底座唯一的那份进行中会话（S.active）：点开动作时如果今天这堂还没开始，就直接开始并留在
// 这一页（不跳进训练页，也不问体重）；「继续训练」只在确实有进行中的训练时出现，进去的是完整训练页
// （超级组、递减组、组内备注、结束并保存都在那里）。补记、修改与撤销在历史页。

export default function EasyTraining() {
  const nav = useNavigate()
  const S = useStore(s => s.S)
  const today = todayISO()
  const view = useMemo(() => todayView(S, today), [S, today])

  const doneToday = !view.live && !view.pending && view.sessions.length > 0
  const restLine = doneToday ? '今天的训练已经完成，辛苦了。' : '今天好好恢复，明天继续。'

  // 还没有会话：直接开始今天这堂，留在这一页。正在编辑历史记录 / 补记过去的训练时 startToday 会拒绝并说明原因。
  const ensure = () => view.live || startToday(view.ids)
  const openRow = row => {
    if (!ensure()) return
    useUI.getState().openSheet(close => <EasySetPanel exId={row.id} idx={row.idx} close={close} />)
  }
  const addExercise = () => {
    if (!ensure()) return
    pickAndAddExercise()
  }

  return (
    <div className="ep-page ep-training">
      <header className="ep-page-head ep-page-head-row">
        <div>
          <p className="ep-page-date">{cnDateWeek(today)}</p>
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

      <EasyTrainingSwitch active="today" />

      {view.rows.length > 0 ? (
        <>
          <ul className="ep-list-reset ep-today-list" aria-label="今日训练动作">
            {view.rows.map(row => (
              <li key={row.key} data-key={row.key} data-complete={row.complete || undefined}>
                <button type="button" className="ep-row ep-today-row" onClick={() => openRow(row)}>
                  <span className="ep-today-main">
                    <span className={'ep-today-name ' + row.nameClass}>{row.name}</span>
                    <span className="ep-today-suggest">{row.suggest}</span>
                  </span>
                  <span className="ep-today-side">
                    <span className="ep-today-sets" aria-label={`${row.name}已完成 ${row.done} 组，共 ${row.total} 组`}>{row.done}/{row.total}</span>
                    {row.complete && <span className="ep-today-done" aria-label={`${row.name}已完成`}><Icon name="checkCircle" /></span>}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <div className="ep-today-actions">
            {view.live && <button type="button" className="ep-btn ep-btn-primary" onClick={() => nav('/workout')}>继续训练</button>}
            <button type="button" className="ep-add-link" onClick={addExercise}><Icon name="plus" />添加动作</button>
          </div>
        </>
      ) : (
        <div className="ep-today-rest">
          <p className="ep-rest-line">{restLine}</p>
          <button type="button" className="ep-add-link" onClick={addExercise}><Icon name="plus" />添加动作</button>
        </div>
      )}

      {/* 简单营养记录：和训练同一天的事，入口留在这里，明细在健康记录页。 */}
      <ul className="ep-list-reset ep-entries">
        <li>
          <button type="button" className="ep-row" onClick={() => nav('/health', { state: { from: '/training' } })}>
            <span className="ep-row-label">营养与健康记录</span>
            <span className="ep-row-value">饮水 · 睡眠 · 营养</span>
            <span className="ep-chevron" aria-hidden="true"><Icon name="chevronRight" /></span>
          </button>
        </li>
      </ul>
    </div>
  )
}
