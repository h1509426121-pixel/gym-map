import { useMemo } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { todayISO } from '../lib/format.js'
import { todayView, todayState, liveActive } from '../lib/easy-today.js'
import { startToday, pickAndAddExercise, addWarmup, finishAndSave } from '../lib/easy-quick-record.js'
import { exOr } from '../lib/exercises.js'
import { exerciseNamePlain, exerciseNameClass } from '../lib/i18n.js'
import { isWarmupRow } from '../lib/workout-model.js'
import EasyTrainingHead from '../components/EasyTrainingHead.jsx'
import EasyTrainingSwitch from '../components/EasyTrainingSwitch.jsx'
import EasyWeekPanel from '../components/EasyWeekPanel.jsx'
import EasySetPanel from '../components/EasySetPanel.jsx'
import Icon from '../components/Icon.jsx'

// 训练 — Easy Pro 三个一级入口之一，也是今日训练与周计划共同的页面。
//
// 一个页面、一套页头（日期、标题、器械地图、设置）与一条切换栏；切换栏只换下面的内容区域：
// 「今日」回答今天该做什么，「周计划」回答这一周每天练什么（components/EasyWeekPanel.jsx）。
// 两个网址（/training、/plan）渲染的是同一个组件，App.jsx 不在这两个网址之间重新挂载页面，
// 所以页头、切换栏与背景都不会闪一下或跳一下。
//
// 今日的内容：训练名、今日完成组数与总组数（横向进度条）、一份平铺的动作清单（名称、建议重量与次数、
// 这台器械在地图上的位置、右侧完成组数、绿色完成标记、器械定位图标）。重量、次数、加组、加热身组都在
// 点开动作后的记组面板里（components/EasySetPanel.jsx），首页不会变成长表单。
//
// 记组写的是底座唯一的那份进行中会话（S.active）：点开动作时如果今天这堂还没开始，就直接开始并留在
// 这一页（不跳进别的页面，也不问体重）；「结束并保存」走的是同一条保存路径。补记、修改与撤销在历史页。
// 「添加动作」只是打开选择器——选了动作才开今天这堂，没选就什么都不发生。

const list = v => (Array.isArray(v) ? v : [])

/** 热身建议：给今天这堂里的每个动作在正式组前加一组热身。 */
function WarmupSheet({ close }) {
  const S = useStore(s => s.S)
  const A = liveActive(S)
  const rows = list(A?.entries).map((e, idx) => ({
    idx, id: e.id, ex: exOr(e.id), warm: list(e.sets).filter(isWarmupRow).length,
  }))
  return <>
    <h3 className="ep-panel-title">热身建议</h3>
    <p className="ep-note" style={{ marginTop: 0 }}>在正式组前面加一组轻的，重量按这个动作的梯度往上搭；自己加的热身下次会带上。</p>
    {rows.length ? (
      <ul className="ep-list-reset">
        {rows.map(r => (
          <li key={r.idx}>
            <div className="ep-row ep-row-static">
              <span className="ep-row-label ep-stack">
                <span className={exerciseNameClass(r.ex)}>{r.ex ? exerciseNamePlain(r.ex) : r.id}</span>
                <span className="ep-row-sub">{r.warm ? `已有 ${r.warm} 组热身` : '还没有热身'}</span>
              </span>
              <button type="button" className="ep-link" onClick={() => addWarmup(r.idx)}>加一组</button>
            </div>
          </li>
        ))}
      </ul>
    ) : <p className="ep-note">这堂训练里还没有动作。先添加动作，再加热身。</p>}
    <div className="ep-actions" style={{ marginTop: 14 }}>
      <button type="button" className="ep-btn" onClick={close}>好了</button>
    </div>
  </>
}

export default function EasyTraining() {
  const loc = useLocation()
  const nav = useNavigate()
  const S = useStore(s => s.S)
  const today = todayISO()
  const tab = loc.pathname === '/plan' ? 'week' : 'today'
  const view = useMemo(() => todayView(S, today), [S, today])
  const state = todayState(S, today)

  // 还没有会话：直接开始今天这堂，留在这一页。正在编辑历史记录 / 补记过去的训练时 startToday 会拒绝并说明原因。
  const ensure = () => view.live || startToday(view.ids)
  const openRow = row => {
    if (!ensure()) return
    useUI.getState().openSheet(close => <EasySetPanel exId={row.id} idx={row.idx} close={close} />)
  }
  const openWarmups = () => {
    if (!ensure()) return
    useUI.getState().openSheet(close => <WarmupSheet close={close} />)
  }

  // 清单为空时的那一句话，按今天的真实情况说。
  const emptyLine = view.live ? '这堂训练里还没有动作'
    : state === 'done' ? '今天的训练完成啦'
      : state === 'rest' ? '今天好好休息'
        : state === 'noplan' ? '还没有排计划，想练就加一个动作'
          : '今天排了训练，但还没有动作'
  const showProgress = view.progress.total > 0

  return (
    <div className="ep-page ep-training">
      <EasyTrainingHead />
      <EasyTrainingSwitch active={tab} />

      {tab === 'week' ? <EasyWeekPanel /> : (
        <>
          {view.title && <p className="ep-today-title">{view.title}</p>}

          {showProgress && (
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
              <ul className="ep-list-reset ep-today-list" aria-label="今日训练动作">
                {view.rows.map(row => (
                  <li key={row.key} data-key={row.key} data-complete={row.complete || undefined}>
                    <div className="ep-row ep-row-static ep-today-row">
                      <button type="button" className="ep-today-main" onClick={() => openRow(row)}>
                        <span className={'ep-today-name ' + row.nameClass}>{row.name}</span>
                        <span className="ep-today-suggest">{[row.suggest, row.gear].filter(Boolean).join(' · ')}</span>
                      </button>
                      <span className="ep-today-side">
                        {row.mapped && (
                          <button
                            type="button"
                            className="ep-icon-btn"
                            aria-label={`在器械地图上定位${row.name}`}
                            onClick={() => nav('/gym-map?ex=' + encodeURIComponent(row.id))}
                          ><Icon name="mapPin" /></button>
                        )}
                        {row.total > 0 && <span className="ep-today-sets" aria-label={`${row.name}已完成 ${row.done} 组，共 ${row.total} 组`}>{row.done}/{row.total}</span>}
                        {row.complete && <span className="ep-today-done" aria-label={`${row.name}已完成`}><Icon name="checkCircle" /></span>}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
              <div className="ep-today-actions">
                {view.live && <button type="button" className="ep-btn ep-btn-primary" onClick={finishAndSave}>结束并保存</button>}
                <button type="button" className="ep-add-link" onClick={pickAndAddExercise}><Icon name="plus" />添加动作</button>
                <button type="button" className="ep-link" onClick={openWarmups}>热身建议</button>
              </div>
            </>
          ) : (
            <div className="ep-today-rest">
              <p className="ep-rest-line">{emptyLine}</p>
              <button type="button" className="ep-add-link" onClick={pickAndAddExercise}><Icon name="plus" />添加动作</button>
            </div>
          )}
        </>
      )}
    </div>
  )
}
