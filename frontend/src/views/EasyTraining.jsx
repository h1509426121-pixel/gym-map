import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { todayISO } from '../lib/format.js'
import { todayView } from '../lib/easy-today.js'
import { pickAndAddExercise, finishAndSave, moveTodayEntry } from '../lib/easy-quick-record.js'
import { useListReorder } from '../lib/use-list-reorder.js'
import EasySetPanel from '../components/EasySetPanel.jsx'
import { Button } from '../components/ui.jsx'
import Icon from '../components/Icon.jsx'

// 训练首页的正文（今日这一站）——页头、日期与今日/周计划切换在容器 views/EasyTrainingPage.jsx 里，
// 和周计划共用一套。
//
// 首页回答「今天该做什么」：今天练哪些肌群、今日完成组数与总组数（横向进度条）、一份平铺的动作清单
// （名称、建议重量与次数、右侧完成组数、绿色完成标记、器械定位图标）。重量、次数、加组、加热身组都在
// 点开动作后的单动作记录弹层里（components/EasySetPanel.jsx），首页不会变成长表单。
//
// 打开首页、点开动作、打开动作选择器都不建立训练会话；真正记录（勾一组、改数字、加动作）时才建立。
// 「结束并保存」是唯一的出口，保存后留在这一页。没有「开始训练」「继续训练」「完整训练页」这些入口。

export function TodayBody() {
  const nav = useNavigate()
  const S = useStore(s => s.S)
  const today = todayISO()
  const view = useMemo(() => todayView(S, today), [S, today])

  const doneToday = !view.live && !view.pending && view.sessions.length > 0
  // 没有训练的一天写清楚是哪一种：明确休息（只这一天）、自由安排 / 未安排，还是引用失效。
  const restLine = doneToday ? '今天的训练已完成'
    : view.source === 'rest' ? '今日休息'
      : view.source === 'broken' ? '引用失效：这一天的安排指向了已经不存在的计划'
        : '自由安排，无固定训练'

  const openRow = row => {
    useUI.getState().openSheet(close => <EasySetPanel exId={row.id} idx={row.idx} close={close} />)
  }

  // 拖动排序只在正在练的时候有：调换的是这一堂里动作的顺序（未完成的动作之间）。
  const open = view.rows.filter(r => !r.complete)
  const openAt = new Map(open.map((r, i) => [r.key, i]))
  const reorder = useListReorder(view.live ? open.length : 0, (from, to) => {
    if (open[from] && open[to]) moveTodayEntry(open[from].idx, open[to].idx)
  })

  return (
    <>
      {view.differs && (
        <p className="small dim" role="status" data-live-differs style={{ margin: '0 4px 10px' }}>
          正在进行：{view.liveName}（已记 {view.liveDone} 组）。当天排程是「{view.schedule.names.join(' + ') || '自由安排'}」——进行中的训练和已记的组不会因为改排程而改变。
        </p>
      )}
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
          <div className="sect-b ep-today-list" aria-label="今日训练动作" ref={reorder.listRef}>
            {view.rows.map(row => {
              const k = view.live && !row.complete ? openAt.get(row.key) : -1
              const drag = k >= 0 && open.length > 1
              return (
                <div className="lrow ep-today-row" key={row.key} data-key={row.key} data-complete={row.complete || undefined}
                  {...(drag ? { 'data-reorder-row': '', 'data-reorder-key': row.key, style: reorder.rowStyle(k), ...reorder.press(k) } : {})}>
                  {drag && (
                    <button type="button" className="reorder-grip" aria-label={`拖动排序：${row.name}`} title="拖动排序" {...reorder.handle(k)}>
                      <Icon name="grip" />
                    </button>
                  )}
                  <button type="button" className="ep-today-main" data-row-open onClick={() => openRow(row)}>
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
              )
            })}
          </div>
          <div className="stack" style={{ margin: '12px 0' }}>
            {view.live && <Button variant="primary" onClick={finishAndSave}>结束并保存</Button>}
            <Button variant="ghost" icon="plus" onClick={pickAndAddExercise}>添加动作</Button>
          </div>
        </>
      ) : (
        <div className="ep-today-rest">
          <p className="sp-root-lead">{restLine}</p>
          <Button variant="ghost" icon="plus" onClick={pickAndAddExercise}>添加动作</Button>
        </div>
      )}
    </>
  )
}
