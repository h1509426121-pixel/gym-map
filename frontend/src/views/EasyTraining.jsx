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
import { liveActive, todayView } from '../lib/easy-today.js'
import {
  startToday, toggleRow, setRowField, addRow, removeRow, addWarmup, pickAndAddExercise, finishAndSave,
} from '../lib/easy-quick-record.js'
import { exerciseDetailSheet, logPastWorkoutSheet, workoutDetailSheet, starterPlanSheet } from '../sheets.jsx'
import { startPickerSheet } from '../components/StartSheets.jsx'
import EasySettingsLink from '../components/EasySettingsLink.jsx'
import EasyTrainingSwitch from '../components/EasyTrainingSwitch.jsx'
import Icon from '../components/Icon.jsx'
import { getEasyAccount } from '../lib/easy-account-singleton.js'
import { getLocalProfiles } from '../lib/easy-local-profiles-singleton.js'

// 训练 — Easy Pro 三个一级入口之一，也是记录效率的第一现场。
//
// 这一页继承旧版训练首页的结构：左上角日期与训练标题、右上角器械地图与设置、顶部
// 「今日训练 ↔ 每周计划」切换、当前训练肌群、今日完成组数与总组数、横向进度条、平铺的动作列表
// （名称下方是建议次数，右侧是完成组数、绿色完成标记与器械定位图标）。
//
// 记组就在这一页完成：点开一个动作就能勾组、改重量次数、加组删组，不需要先进入训练会话页，
// 也不需要「开始训练」的确认。底层仍然是底座唯一的那份进行中会话（S.active）——开始、保存、
// 休息计时、双人轮换走的都是训练页同一套逻辑，这里只是把入口放在首页上。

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
function SetEditor({ row, unit, nav }) {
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
      <div className="ep-set-links">
        <button type="button" className="ep-link" onClick={() => exerciseDetailSheet(exOr(row.id))}>动作指导</button>
        <button type="button" className="ep-link" onClick={() => nav('/workout')}>完整训练页</button>
      </div>
    </div>
  )
}

/** 热身建议：给今天这堂里的每个动作在正式组前加一组热身。 */
function WarmupSheet({ close }) {
  const S = useStore(s => s.S)
  const A = liveActive(S)
  const rows = list(A?.entries).map((e, idx) => ({
    idx, id: e.id, ex: exOr(e.id), warm: list(e.sets).filter(isWarmupRow).length,
  }))
  return <>
    <h3>热身建议</h3>
    <p className="ep-note" style={{ marginTop: -8 }}>在正式组前面加一组轻的，重量按这个动作的梯度往上搭；自己加的热身下次会带上。</p>
    {rows.length ? (
      <ul className="ep-list-reset">
        {rows.map(r => (
          <li key={r.idx}>
            <div className="ep-row ep-row-static">
              <span className="ep-row-label ep-stack">
                <span className={exerciseNameClass(r.ex)}>{r.ex ? exerciseNameFor(r.ex) : r.id}</span>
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
  const nav = useNavigate()
  const S = useStore(s => s.S)
  const today = todayISO()
  const view = useMemo(() => todayView(S, today), [S, today])
  const [open, setOpen] = useState(null)
  // 本机档案（lib/easy-local-profiles.js）：这台设备上是谁在记录。账户模式下只有一个人，入口不出现。
  const account = getEasyAccount().status()
  const profile = account.signedIn ? null : getLocalProfiles().status().current

  const allDone = view.rows.length > 0 && view.progress.done >= view.progress.total
  const doneToday = !view.live && !view.pending && view.sessions.length > 0
  const summary = allDone ? '今天的训练完成啦'
    : view.live ? '按自己的节奏来'
      : view.pending ? `今日 ${view.pending} 个训练待完成`
        : doneToday ? '今天的训练完成啦'
          : '今天好好休息'

  // 还没有会话：直接开始今天这堂，留在这一页（没有体重询问，也没有开始确认）。
  // 正在编辑历史记录 / 补记过去的训练时 startToday 会拒绝并说明原因，这一步也就停在原地。
  const ensure = () => view.live || startToday(view.ids)
  const openRow = row => {
    if (!ensure()) return
    setOpen(row.key)
  }
  const openWarmups = () => {
    if (!ensure()) return
    useUI.getState().openSheet(close => <WarmupSheet close={close} />)
  }
  const addExercise = () => {
    if (!ensure()) return
    pickAndAddExercise()
  }

  return (
    <div className="ep-page ep-training">
      <header className="ep-page-head ep-page-head-row">
        <div>
          <h1 className="ep-page-title">{cnDate(today)}{view.title ? ` ${view.title}` : ''}</h1>
          <p className="ep-page-summary">{view.muscles.length ? view.muscles.join(' · ') : summary}</p>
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

      {view.rows.length > 0 && (
        <section className="ep-today-progress" aria-label="今日训练进度">
          <div className="ep-today-count">
            <strong>{view.progress.done}</strong>
            <span>/ {view.progress.total} 组</span>
            <span className="ep-today-status">{summary}</span>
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
        <ul className="ep-list-reset ep-today-list" aria-label="今日训练动作">
          {view.rows.map(row => (
            <li key={row.key} data-key={row.key} data-complete={row.complete || undefined}>
              <div className="ep-row ep-row-static ep-today-row">
                <button
                  type="button"
                  className="ep-today-main"
                  aria-expanded={open === row.key}
                  onClick={() => (open === row.key ? setOpen(null) : openRow(row))}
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
              {open === row.key && row.idx >= 0 && (
                <SetEditor row={row} unit={exUnitOf(S, row.id)} nav={nav} />
              )}
            </li>
          ))}
        </ul>
      ) : (
        <section className="ep-card ep-feature" aria-label="今天">
          <h2 className="ep-card-title">{doneToday ? '今天的训练完成啦' : view.hasRoutines ? '今天好好休息' : '还没有训练计划'}</h2>
          {doneToday && view.sessions.map(s => (
            <div key={s.ids.join('+')} className="ep-row-actions">
              <button type="button" className="ep-btn" onClick={() => workoutDetailSheet(s.done)}>查看今天的记录</button>
            </div>
          ))}
          {!view.hasRoutines && (
            <>
              <div className="ep-actions">
                <button type="button" className="ep-btn ep-btn-primary" onClick={() => starterPlanSheet()}>载入入门计划</button>
                <button type="button" className="ep-btn" onClick={() => nav('/plan')}>自己建立计划</button>
              </div>
              <p className="ep-note">入门计划载入后就是普通计划，可以随时修改；已有的训练记录不会受影响。</p>
            </>
          )}
        </section>
      )}

      <section className="ep-today-actions" aria-label="训练操作">
        <div className="ep-actions">
          {view.live && !allDone && (
            <button type="button" className="ep-btn ep-btn-primary" onClick={finishAndSave}>结束并保存</button>
          )}
          <button type="button" className="ep-btn" onClick={addExercise}>添加动作</button>
          <button type="button" className="ep-btn" onClick={openWarmups}>热身建议</button>
          {!view.live && (
            <button type="button" className="ep-btn" onClick={() => startToday([])}>自由训练</button>
          )}
        </div>
      </section>

      <section className="ep-card" aria-label="更多">
        <ul className="ep-list-reset">
          {view.live && (
            <li>
              <button type="button" className="ep-row" onClick={() => nav('/workout')}>
                <span className="ep-row-label">完整训练页</span>
                <span className="ep-row-value">超级组、递减组、备注</span>
              </button>
            </li>
          )}
          {!view.live && (
            <li>
              <button type="button" className="ep-row" onClick={() => startPickerSheet()}>
                <span className="ep-row-label">选择其它计划或动作</span>
                <span className="ep-row-value">从全部计划里挑</span>
              </button>
            </li>
          )}
          <li>
            <button type="button" className="ep-row" onClick={() => logPastWorkoutSheet()}>
              <span className="ep-row-label">补记过去的训练</span>
              <span className="ep-row-value">选日期</span>
            </button>
          </li>
          <li>
            <button type="button" className="ep-row" onClick={() => nav('/history')}>
              <span className="ep-row-label">修改历史记录</span>
              <span className="ep-row-value">训练历史</span>
            </button>
          </li>
          <li>
            <button type="button" className="ep-row" onClick={() => nav('/library')}>
              <span className="ep-row-label">动作库</span>
              <span className="ep-row-value">按肌群与器械筛选</span>
            </button>
          </li>
        </ul>
      </section>
    </div>
  )
}
