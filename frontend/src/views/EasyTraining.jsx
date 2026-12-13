import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { exOr } from '../lib/exercises.js'
import { exerciseNameFor, exerciseNameClass } from '../lib/i18n.js'
import { todayISO } from '../lib/format.js'
import { modeOf } from '../lib/history.js'
import { isWarmupRow, isSideSet } from '../lib/workout-model.js'
import { exUnitOf } from '../lib/ex-unit.js'
import { todayView } from '../lib/easy-today.js'
import {
  startToday, toggleRow, setRowField, addRow, removeRow, addWarmup, pickAndAddExercise, finishAndSave,
} from '../lib/easy-quick-record.js'
import { exerciseDetailSheet, workoutDetailSheet } from '../sheets.jsx'
import EasySettingsLink from '../components/EasySettingsLink.jsx'
import EasyTrainingSwitch from '../components/EasyTrainingSwitch.jsx'
import Icon from '../components/Icon.jsx'
import { getEasyAccount } from '../lib/easy-account-singleton.js'
import { getLocalProfiles } from '../lib/easy-local-profiles-singleton.js'

// 训练 — Easy Pro 三个一级入口之一。
//
// 首屏只回答：今天练什么、练到哪了、要点哪里。只留 日期、训练标题、器械地图与设置入口、
// 「今日训练 ↔ 每周计划」切换、今日状态、动作清单与添加动作入口；其余操作收进动作详情面板。
//
// 重量、次数与组的编辑只在点开一个动作之后出现（底部操作面板，components/Modals.jsx）：
// 列表本身不展开任何输入框。超级组、递减组与组内备注仍然只在完整训练页（/workout）。
//
// 记组写的是底座唯一的那份进行中会话（S.active），保存走训练页自己的 finishWorkoutNow
// （lib/easy-quick-record.js），这里没有第二条写历史的路径。

const list = v => (Array.isArray(v) ? v : [])
const cnDate = iso => { const d = new Date(iso + 'T12:00:00'); return `${d.getMonth() + 1}月${d.getDate()}日` }

/** 一个数字输入：显示动作自己的单位下的值，敲进去就写；清空时不写（失焦后回到原值）。 */
function NumField({ value, label, integer = false, onCommit }) {
  const shown = value == null || Number.isNaN(Number(value)) ? '' : String(value)
  const [text, setText] = useState(shown)
  const [focused, setFocused] = useState(false)
  useEffect(() => { if (!focused) setText(shown) }, [shown, focused])
  return (
    <input
      className="ep-set-input"
      type="text"
      inputMode={integer ? 'numeric' : 'decimal'}
      aria-label={label}
      value={text}
      onFocus={() => setFocused(true)}
      onBlur={() => { setFocused(false); setText(shown) }}
      onChange={e => {
        const raw = e.target.value
        setText(raw)
        const n = Number(raw)
        if (raw.trim() !== '' && Number.isFinite(n) && n >= 0) onCommit(integer ? Math.round(n) : n)
      }}
    />
  )
}

/** 一条动作展开后的记组区：每组一行，勾选即完成并开始休息计时。 */
function SetEditor({ row, unit }) {
  const sets = list(row.entry?.sets)
  const mode = modeOf({ ...(row.entry?.target || {}), id: row.id })
  let n = 0
  return (
    <div className="ep-set-editor">
      {row.last && <p className="ep-set-last">{row.last}</p>}
      {sets.map((set, i) => {
        const warm = isWarmupRow(set)
        if (!warm) n += 1
        const label = warm ? '热身' : `第 ${n} 组`
        const side = isSideSet(set)
        return (
          <div key={i} className="ep-set-row" data-done={set.done || undefined} data-warmup={warm || undefined}>
            <span className="ep-set-n">{warm ? '热' : n}</span>
            {side ? (
              <div className="ep-set-sides">
                {['L', 'R'].map(k => (
                  <div key={k} className="ep-set-side">
                    <span className="ep-set-side-k">{k === 'L' ? '左' : '右'}</span>
                    <NumField value={set.sides[k].w} label={`${row.name} ${label}${k === 'L' ? '左' : '右'}重量`} onCommit={v => setRowField(row.idx, i, 'w', v, k)} />
                    <span className="ep-set-unit">{unit}</span>
                    <NumField value={set.sides[k].r} integer label={`${row.name} ${label}${k === 'L' ? '左' : '右'}次数`} onCommit={v => setRowField(row.idx, i, 'r', v, k)} />
                    <span className="ep-set-unit">次</span>
                    <button
                      type="button"
                      className="ep-set-check"
                      aria-pressed={set.sides[k].done === true}
                      aria-label={`${row.name} ${label}${k === 'L' ? '左' : '右'}完成`}
                      onClick={() => toggleRow(row.idx, i, k)}
                    ><Icon name="check" /></button>
                  </div>
                ))}
              </div>
            ) : (
              <>
                {mode !== 'cardio' && mode !== 'time' && (
                  <>
                    <NumField value={set.w} label={`${row.name} ${label}重量`} onCommit={v => setRowField(row.idx, i, 'w', v)} />
                    <span className="ep-set-unit">{unit}</span>
                  </>
                )}
                {mode === 'reps' && (
                  <>
                    <NumField value={set.r} integer label={`${row.name} ${label}次数`} onCommit={v => setRowField(row.idx, i, 'r', v)} />
                    <span className="ep-set-unit">次</span>
                  </>
                )}
                {mode === 'time' && (
                  <>
                    <NumField value={set.sec} integer label={`${row.name} ${label}秒数`} onCommit={v => setRowField(row.idx, i, 'sec', v)} />
                    <span className="ep-set-unit">秒</span>
                  </>
                )}
                {mode === 'cardio' && (
                  <>
                    <NumField value={set.min} integer label={`${row.name} ${label}分钟`} onCommit={v => setRowField(row.idx, i, 'min', v)} />
                    <span className="ep-set-unit">分钟</span>
                  </>
                )}
                {mode === 'distance' && (
                  <>
                    <NumField value={set.m} label={`${row.name} ${label}距离`} onCommit={v => setRowField(row.idx, i, 'm', v)} />
                    <span className="ep-set-unit">米</span>
                  </>
                )}
                <button
                  type="button"
                  className="ep-set-check"
                  aria-pressed={set.done === true}
                  aria-label={`${row.name} ${label}完成`}
                  onClick={() => toggleRow(row.idx, i)}
                ><Icon name="check" /></button>
              </>
            )}
            <button type="button" className="ep-set-del" aria-label={`删除${row.name}${label}`} onClick={() => removeRow(row.idx, i)}><Icon name="xmark" /></button>
          </div>
        )
      })}
      <div className="ep-set-actions">
        <button type="button" className="ep-btn" onClick={() => addRow(row.idx)}>加一组</button>
        <button type="button" className="ep-btn" onClick={() => addWarmup(row.idx)}>加热身组</button>
      </div>
    </div>
  )
}

/**
 * 动作详情面板：点开一个动作才出现。面板自己读会话，所以勾组、改数字之后这里的数字跟着变，
 * 不需要关掉再打开。
 */
function SetSheet({ idx, id, close }) {
  const S = useStore(s => s.S)
  const today = todayISO()
  const row = useMemo(() => {
    const rows = todayView(S, today).rows
    return rows.find(r => r.idx === idx && r.id === id) || rows.find(r => r.id === id)
  }, [S, today, idx, id])
  if (!row) return <>
    <h3>动作已不在这次训练里</h3>
    <p className="ep-note">它被移除了，或者这次训练已经保存。关掉后重新打开列表即可。</p>
    <div className="ep-actions"><button type="button" className="ep-btn" onClick={close}>关闭</button></div>
  </>
  return <>
    <h3 className={row.nameClass}>{row.name}</h3>
    <p className="ep-note" style={{ marginTop: -6 }}>{row.suggest} · 已完成 {row.done} / {row.total} 组</p>
    <SetEditor row={row} unit={exUnitOf(S, row.id)} />
    <div className="ep-set-links">
      <button type="button" className="ep-link" onClick={() => exerciseDetailSheet(exOr(row.id))}>动作指导</button>
      <button type="button" className="ep-link" onClick={close}>完成</button>
    </div>
  </>
}

export default function EasyTraining() {
  const nav = useNavigate()
  const S = useStore(s => s.S)
  const today = todayISO()
  const view = useMemo(() => todayView(S, today), [S, today])
  // 本机档案（lib/easy-local-profiles.js）：这台设备上是谁在记录。账户模式下只有一个人，入口不出现。
  const account = getEasyAccount().status()
  const profile = account.signedIn ? null : getLocalProfiles().status().current

  const allDone = view.rows.length > 0 && view.progress.done >= view.progress.total
  const doneToday = !view.live && !view.pending && view.sessions.length > 0
  const status = allDone ? '今天的训练完成啦'
    : view.live ? '按自己的节奏来'
      : view.pending ? `今日 ${view.pending} 个训练待完成`
        : doneToday ? '今天的训练完成啦'
          : view.hasRoutines ? '今天好好休息' : '还没有训练计划'

  // 还没有会话：直接开始今天这堂，留在这一页（没有体重询问，也没有开始确认）。
  // 正在编辑历史记录 / 补记过去的训练时 startToday 会拒绝并说明原因，这一步也就停在原地。
  const ensure = () => view.live || startToday(view.ids)
  const openRow = row => {
    if (!ensure()) return
    // 开始之后会话里的下标才有效（预览时是 -1）：按动作重新取一次，再打开面板。
    const fresh = todayView(useStore.getState().S, today).rows
    const target = fresh.find(r => r.id === row.id && r.idx >= 0) || fresh.find(r => r.id === row.id)
    if (!target) return
    useUI.getState().openSheet(close => <SetSheet idx={target.idx} id={target.id} close={close} />)
  }
  const addExercise = () => {
    if (!ensure()) return
    pickAndAddExercise()
  }

  return (
    <div className="ep-page ep-training">
      <header className="ep-page-head ep-page-head-row">
        <div>
          <h1 className="ep-page-title">训练</h1>
          <p className="ep-page-summary">{cnDate(today)}{view.title ? ` · ${view.title}` : ''}</p>
        </div>
        <div className="ep-head-actions">
          {!account.signedIn && (
            <button type="button" className="ep-profile-btn" onClick={() => nav('/profiles')} aria-label={`本机档案：${profile?.name || '我'}`}>
              <Icon name="person" />
              <span>{profile?.name || '我'}</span>
            </button>
          )}
          <button type="button" className="ep-gear" onClick={() => nav('/gym-map')} aria-label="器械地图">
            <Icon name="map" />
          </button>
          <EasySettingsLink />
        </div>
      </header>

      <EasyTrainingSwitch active="today" />

      {/* 今日状态：一行字加一条细进度条；没有动作时只有一句话。 */}
      {view.rows.length > 0 ? (
        <section className="ep-today-progress" aria-label="今日训练进度">
          <div className="ep-today-count">
            <strong>{view.progress.done}</strong>
            <span>/ {view.progress.total} 组</span>
            <span className="ep-today-status">{status}</span>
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
      ) : (
        <section className="ep-card ep-feature" aria-label="今天">
          <h2 className="ep-card-title">{status}</h2>
          {doneToday && view.sessions.map(s => (
            <div key={s.ids.join('+')} className="ep-row-actions">
              <button type="button" className="ep-btn ep-btn-primary" onClick={() => workoutDetailSheet(s.done)}>查看今天的记录</button>
            </div>
          ))}
        </section>
      )}

      {/* 动作清单：平铺的每一行只是一条动作；重量、次数与组的编辑在点开之后的面板里。 */}
      {view.rows.length > 0 && (
        <ul className="ep-list-reset ep-today-list" aria-label="今日训练动作">
          {view.rows.map(row => (
            <li key={row.key} data-key={row.key} data-complete={row.complete || undefined}>
              <div className="ep-row ep-row-static ep-today-row">
                <button
                  type="button"
                  className="ep-today-main"
                  aria-expanded={false}
                  onClick={() => openRow(row)}
                >
                  <span className={'ep-today-name ' + row.nameClass}>{row.name}</span>
                  <span className="ep-today-suggest">{row.suggest}</span>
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
                  <span className="ep-today-sets" aria-label={`${row.name}已完成 ${row.done} 组，共 ${row.total} 组`}>{row.done}/{row.total}</span>
                  {row.complete && <span className="ep-today-done" aria-label={`${row.name}已完成`}><Icon name="checkCircle" /></span>}
                </span>
              </div>
            </li>
          ))}
        </ul>
      )}

      {/* 这一页只有这一个主动作：训练中时是「结束并保存」；其余时候是「添加动作」。 */}
      <section className="ep-today-actions" aria-label="训练操作">
        <div className="ep-actions">
          {view.live
            ? <button type="button" className="ep-btn ep-btn-primary" onClick={finishAndSave}>结束并保存</button>
            : <button type="button" className="ep-btn ep-btn-primary" onClick={addExercise}>添加动作</button>}
          {view.live && <button type="button" className="ep-btn" onClick={addExercise}>添加动作</button>}
        </div>
      </section>
    </div>
  )
}
