import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { todayISO } from '../lib/format.js'
import { todayView } from '../lib/easy-today.js'
import { startToday, pickAndAddExercise, finishAndSave } from '../lib/easy-quick-record.js'
import EasySetPanel from '../components/EasySetPanel.jsx'
import { Button } from '../components/ui.jsx'
import Icon from '../components/Icon.jsx'

// 训练首页的正文（今日这一站）——页头、日期与今日/周计划切换在容器 views/EasyTrainingPage.jsx 里，
// 和周计划共用一套。
//
// 首页回答「今天该做什么」：今天练哪些肌群、今日完成组数与总组数（横向进度条）、一份平铺的动作清单
// （名称、建议重量与次数、右侧完成组数、绿色完成标记、器械定位图标）。重量、次数、加组、加热身组都在
// 点开动作后的记组面板里（components/EasySetPanel.jsx），首页不会变成长表单。
//
// 记组写的是底座唯一的那份进行中会话（S.active）：点开动作时如果今天这堂还没开始，就直接开始并留在
// 这一页（不跳进训练页，也不问体重）；「结束并保存」走训练页同一条保存路径，保存后留在这一页。这一页
// 不因为有没有没记完的训练而多出任何入口或提示：没记完的训练就是这份清单本身，回来接着记。
// 浏览不建立会话：打开动作选择器、搜索、看动作都不会开始训练，真正添加或记录时才建立。

export function TodayBody() {
  const nav = useNavigate()
  const S = useStore(s => s.S)
  const today = todayISO()
  const view = useMemo(() => todayView(S, today), [S, today])

  const doneToday = !view.live && !view.pending && view.sessions.length > 0
  const restLine = doneToday ? '今天的训练已完成' : '今日休息'

  // 还没有会话：点动作要记组时直接开始今天这堂，留在这一页。正在编辑历史记录 / 补记过去的训练时
  // startToday 会拒绝并说明原因。
  const ensure = () => view.live || startToday(view.ids)
  const openRow = row => {
    if (!ensure()) return
    useUI.getState().openSheet(close => <EasySetPanel exId={row.id} idx={row.idx} close={close} />)
  }
  // 打开动作选择器不建立会话：浏览、搜索、看动作都不算开始训练；真正选中一个动作时才建立（见
  // lib/easy-quick-record.js addToToday）。热身组在记组面板里每个动作自己的「加热身组」里。
  const addExercise = () => pickAndAddExercise()

  return (
    <>
      {view.rows.length > 0 && (
        <section className="ep-today-progress" aria-label="今日训练进度">
          <div className="ep-today-count">
            <strong>{view.progress.done}</strong>
            <span>/ {view.progress.total} 组</span>
            {view.muscles.length > 0 && <span className="ep-today-status">{view.muscles.join(' · ')}</span>}
          </div>
          <div
            className="ep-progress"
            role="progressbar"
            aria-label="今日训练完成进度"
            aria-valuemin={0}
            aria-valuemax={view.progress.total}
            aria-valuenow={view.progress.done}
          >
            <span className="ep-progress-fill" style={{ width: `${view.progress.pct}%` }} />
          </div>
        </section>
      )}

      {view.rows.length > 0 ? (
        <>
          <div className="sect-b ep-today-list" aria-label="今日训练动作">
            {view.rows.map(row => (
              <div className="lrow ep-today-row" key={row.key} data-key={row.key} data-complete={row.complete || undefined}>
                <button type="button" className="ep-today-main" onClick={() => openRow(row)}>
                  <span className={'ep-today-name ' + row.nameClass}>{row.name}</span>
                  <span className="ep-today-suggest">{row.suggest}</span>
                </button>
                <span className="ep-today-side">
                  {row.mapped && (
                    <button
                      type="button"
                      className="iconbtn ep-icon-btn"
                      aria-label={`在器械地图上定位${row.name}`}
                      onClick={() => nav('/gym-map?ex=' + encodeURIComponent(row.id))}
                    ><Icon name="mapPin" /></button>
                  )}
                  <span className="ep-today-sets" aria-label={`${row.name}已完成 ${row.done} 组，共 ${row.total} 组`}>{row.done}/{row.total}</span>
                  {row.complete && <span className="ep-today-done" aria-label={`${row.name}已完成`}><Icon name="checkCircle" /></span>}
                </span>
              </div>
            ))}
          </div>
          <div className="stack" style={{ margin: '12px 0' }}>
            {view.live && <Button variant="tinted" onClick={finishAndSave}>结束并保存</Button>}
            <Button variant="ghost" icon="plus" onClick={addExercise}>添加动作</Button>
          </div>
        </>
      ) : (
        <div className="ep-today-rest">
          <p className="sp-root-lead">{restLine}</p>
          <Button variant="ghost" icon="plus" onClick={addExercise}>添加动作</Button>
        </div>
      )}
    </>
  )
}
