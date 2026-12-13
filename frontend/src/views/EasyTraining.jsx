import { useEffect, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { todayISO } from '../lib/format.js'
import { cnDateWeek } from '../lib/easy-date.js'
import { todayView } from '../lib/easy-today.js'
import { exOr } from '../lib/exercises.js'
import { exerciseNameFor } from '../lib/i18n.js'
import { isWarmupRow } from '../lib/workout-model.js'
import {
  startSessionToday, addExerciseToLiveSession, finishSessionNow, liveActive, checkedToggle, setField, addSet, removeSet,
  addWarmup, deleteActiveSet, copyActiveSet, removeActiveExercise, startTimed, bindSessionHolds, resetSessionMarks,
} from '../lib/active-session.js'
import { confirmSheet } from '../sheets.jsx'
import ExerciseBlock from '../components/ExerciseBlock.jsx'
import EmptyState from '../components/EmptyState.jsx'
import { Button, Row, Section, Segmented } from '../components/ui.jsx'
import Icon from '../components/Icon.jsx'

// 训练 — Easy Pro 三个一级入口之一。
//
// 首页回答「今天该做什么」：日期与训练标题、今日完成组数与总组数、一份动作清单（名称、建议重量与次数、
// 完成组数、完成标记、器械定位）。清单本身不铺输入框：点一个动作，打开的就是底座唯一的那份训练组
// 组件（components/ExerciseBlock.jsx），写的是底座唯一的那份进行中会话（S.active），走的是
// lib/active-session.js 里的同一套操作——和完整训练页记一组是同一次写入、同一套休息、同一套保存。
// 超级组、递减组、组内备注、动作替换与计划设置都在那个组件的 ⋯ 菜单里；补记、修改与撤销在历史页。

const list = v => (Array.isArray(v) ? v : [])

/** 训练入口的两个站点：今日 ↔ 周计划（左右滑动由 lib/easy-swipe-stations.js 负责，同一组路径）。 */
const VIEWS = [{ value: 'today', label: '今日' }, { value: 'week', label: '周计划' }]

/** 一个动作的记组面板：底座的训练组组件，原样放在底部操作面板里。 */
function SetSheet({ exId, idx = -1, close }) {
  const S = useStore(s => s.S)
  const entries = list(S?.active?.entries)
  // 预览时没有下标（idx < 0）：按动作 id 找进行中会话里的那一条。
  const at = idx >= 0 && entries[idx]?.id === exId ? idx : entries.findIndex(e => e?.id === exId)
  // 打开面板时以「现在已勾的」为进度基线；计时组与自动计时链也由会话在这里接手。
  useEffect(() => { resetSessionMarks(); return bindSessionHolds() }, [])

  const entry = at >= 0 ? entries[at] : null
  const ex = entry ? exOr(entry.id) : null
  const name = ex ? exerciseNameFor(ex) : exId
  if (!entry) {
    return <>
      <h3>{name}</h3>
      <p className="muted">这个动作已经不在当前训练里。</p>
      <Button variant="primary" onClick={close}>完成</Button>
    </>
  }
  const logged = list(entry.sets).some(s => s.done)
  return <>
    <ExerciseBlock
      entryIdx={at}
      compact
      dense
      onToggle={(i, onFocusProgress) => checkedToggle(at, i, undefined, { onFocusProgress })}
      onToggleSide={(i, side, onFocusProgress) => checkedToggle(at, i, side, { onFocusProgress })}
      onField={(i, f, v) => setField(at, i, f, v)}
      onAddSet={() => addSet(at)}
      onRemoveSet={() => removeSet(at)}
      onAddWarmup={() => addWarmup(at)}
      onRemoveSetAt={i => deleteActiveSet(at, i)}
      onCopySetAt={i => copyActiveSet(at, i)}
      onStartTimed={(i, onFocusProgress) => startTimed(at, i, onFocusProgress)}
      onRemoveExercise={() => confirmSheet({
        title: `移除「${name}」？`,
        message: logged ? '这一堂里已经记下的组会一起删掉。' : '把这个动作从当前训练里移除。',
        confirmText: '移除',
        danger: true,
        onConfirm: () => { removeActiveExercise(at); close() },
      })}
    />
    <div style={{ height: 8 }} />
    <Button variant="primary" onClick={close}>完成</Button>
  </>
}

/** 热身建议：给今天这堂里的每个动作在正式组前加一组热身（走会话自己的 addWarmup）。 */
function WarmupSheet({ close }) {
  const S = useStore(s => s.S)
  const rows = list(liveActive(S)?.entries).map((e, idx) => ({
    idx, id: e.id, ex: exOr(e.id), warm: list(e.sets).filter(isWarmupRow).length,
  }))
  return <>
    <h3>热身建议</h3>
    <p className="muted small">在正式组前面加一组轻的，重量按这个动作的梯度往上搭；自己加的热身下次会带上。</p>
    {rows.length ? (
      <Section>
        {rows.map(r => (
          <Row key={r.idx} title={r.ex ? exerciseNameFor(r.ex) : r.id} subtitle={r.warm ? `已有 ${r.warm} 组热身` : '还没有热身'}>
            <Button size="sm" variant="tinted" onClick={() => addWarmup(r.idx)}>加一组</Button>
          </Row>
        ))}
      </Section>
    ) : <p className="muted">这堂训练里还没有动作。先添加动作，再加热身。</p>}
    <div style={{ height: 14 }} />
    <Button variant="primary" onClick={close}>好了</Button>
  </>
}

export default function EasyTraining() {
  const nav = useNavigate()
  const S = useStore(s => s.S)
  const today = todayISO()
  const view = useMemo(() => todayView(S, today), [S, today])

  const doneToday = !view.live && !view.pending && view.sessions.length > 0
  const restLine = doneToday ? '今天的训练已完成' : '今日休息'

  // 还没有会话：直接开始今天这堂，留在这一页。正在编辑历史记录 / 补记过去的训练时 startSessionToday 会拒绝并说明原因。
  const ensure = () => view.live || startSessionToday(view.ids)
  const openRow = row => {
    if (!ensure()) return
    useUI.getState().openSheet(close => <SetSheet exId={row.id} idx={row.idx} close={close} />)
  }
  const addExercise = () => {
    if (!ensure()) return
    addExerciseToLiveSession()
  }
  const openWarmups = () => {
    if (!ensure()) return
    useUI.getState().openSheet(close => <WarmupSheet close={close} />)
  }

  return (
    <div className="narrow">
      <div className="hdr">
        <div>
          <h1>训练</h1>
          <div className="sub">{cnDateWeek(today)}{view.title ? ' · ' + view.title : ''}</div>
        </div>
        <div className="hdr-actions">
          <button type="button" className="iconbtn" aria-label="器械地图" title="器械地图" onClick={() => nav('/gym-map')}><Icon name="map" /></button>
          <button type="button" className="iconbtn" aria-label="设置" title="设置" onClick={() => nav('/settings')}><Icon name="gear" /></button>
        </div>
      </div>

      <Segmented value="today" options={VIEWS} onChange={v => nav(v === 'week' ? '/plan' : '/training')} />

      {view.rows.length > 0 ? (
        <>
          <div className="ep-today-progress">
            <div className="ep-today-count">
              <strong>{view.progress.done}</strong>
              <span className="muted"> / {view.progress.total} 组</span>
              {view.muscles.length > 0 && <span className="muted small"> · {view.muscles.join(' · ')}</span>}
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
          </div>
          <Section title="今日训练">
            {view.rows.map(row => (
              <div className="lrow" key={row.key} data-key={row.key} data-complete={row.complete || undefined}>
                <button type="button" className="lrow-m ep-row-main" onClick={() => openRow(row)}>
                  <span className="lrow-t">{row.name}</span>
                  <span className="lrow-s">{row.suggest}</span>
                </button>
                {row.mapped && (
                  <button
                    type="button"
                    className="iconbtn"
                    aria-label={`在器械地图上定位${row.name}`}
                    title="在器械地图上定位"
                    onClick={() => nav('/gym-map?ex=' + encodeURIComponent(row.id))}
                  ><Icon name="mapPin" /></button>
                )}
                <span className="lrow-v" aria-label={`${row.name}已完成 ${row.done} 组，共 ${row.total} 组`}>{row.done}/{row.total}</span>
                {row.complete && <Icon name="check" className="lrow-k" />}
              </div>
            ))}
          </Section>
          <div className="row" style={{ flexWrap: 'wrap', marginTop: 12 }}>
            {view.live && <Button variant="primary" icon="play" onClick={() => nav('/workout')}>继续训练</Button>}
            {view.live && <Button onClick={finishSessionNow}>结束并保存</Button>}
            <Button size="sm" icon="plus" onClick={addExercise}>添加动作</Button>
            <Button size="sm" variant="ghost" icon="sunrise" onClick={openWarmups}>热身建议</Button>
          </div>
        </>
      ) : (
        <EmptyState icon="dumbbell" title={restLine} text="想练就加一个动作，直接开始记。">
          <Button icon="plus" onClick={addExercise}>添加动作</Button>
        </EmptyState>
      )}
    </div>
  )
}
