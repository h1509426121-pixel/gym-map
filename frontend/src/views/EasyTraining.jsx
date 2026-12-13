import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { todayISO } from '../lib/format.js'
import { todayView, liveActive } from '../lib/easy-today.js'
import { startToday, pickAndAddExercise, addWarmup, finishAndSave } from '../lib/easy-quick-record.js'
import { exOr } from '../lib/exercises.js'
import { exerciseNamePlain, exerciseNameClass } from '../lib/i18n.js'
import { isWarmupRow } from '../lib/workout-model.js'
import EasySetPanel from '../components/EasySetPanel.jsx'
import { Button, Row, Section } from '../components/ui.jsx'
import Icon from '../components/Icon.jsx'

// 训练首页的正文（今日这一站）——页头、日期与今日/周计划切换在容器 views/EasyTrainingPage.jsx 里，
// 和周计划共用一套。
//
// 首页回答「今天该做什么」：今天练哪些肌群、今日完成组数与总组数（横向进度条）、一份平铺的动作清单
// （名称、建议重量与次数、右侧完成组数、绿色完成标记、器械定位图标）。重量、次数、加组、加热身组都在
// 点开动作后的记组面板里（components/EasySetPanel.jsx），首页不会变成长表单。
//
// 记组写的是底座唯一的那份进行中会话（S.active）：点开动作时如果今天这堂还没开始，就直接开始并留在
// 这一页（不跳进训练页，也不问体重）；「结束并保存」走训练页同一条保存路径；「继续训练」进去的是完整
// 训练页（超级组、递减组、组内备注都在那里）。补记、修改与撤销在历史页。

const list = v => (Array.isArray(v) ? v : [])

/** 热身建议：给今天这堂里的每个动作在正式组前加一组热身。 */
function WarmupSheet({ close }) {
  const S = useStore(s => s.S)
  const A = liveActive(S)
  const rows = list(A?.entries).map((e, idx) => ({
    idx, id: e.id, ex: exOr(e.id), warm: list(e.sets).filter(isWarmupRow).length,
  }))
  return <>
    <h3>热身建议</h3>
    <p className="small dim" style={{ marginTop: 0 }}>在正式组前面加一组轻的，重量按这个动作的梯度往上搭；自己加的热身下次会带上。</p>
    {rows.length ? (
      <Section>
        {rows.map(r => (
          <Row key={r.idx} title={<span className={exerciseNameClass(r.ex)}>{r.ex ? exerciseNamePlain(r.ex) : r.id}</span>}
            subtitle={r.warm ? `已有 ${r.warm} 组热身` : '还没有热身'}>
            <Button variant="ghost" size="sm" onClick={() => addWarmup(r.idx)}>加一组</Button>
          </Row>
        ))}
      </Section>
    ) : <p className="small dim">这堂训练里还没有动作。先添加动作，再加热身。</p>}
    <Button variant="tinted" onClick={close} style={{ marginTop: 14 }}>好了</Button>
  </>
}

export function TodayBody() {
  const nav = useNavigate()
  const S = useStore(s => s.S)
  const today = todayISO()
  const view = useMemo(() => todayView(S, today), [S, today])

  const doneToday = !view.live && !view.pending && view.sessions.length > 0
  const restLine = doneToday ? '今天的训练已完成' : '今日休息'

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
  const openWarmups = () => {
    if (!ensure()) return
    useUI.getState().openSheet(close => <WarmupSheet close={close} />)
  }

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
            {view.live && <Button variant="primary" onClick={() => nav('/workout')}>继续训练</Button>}
            {view.live && <Button variant="tinted" onClick={finishAndSave}>结束并保存</Button>}
            <Button variant="ghost" icon="plus" onClick={addExercise}>添加动作</Button>
            <Button variant="ghost" size="sm" onClick={openWarmups}>热身建议</Button>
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
