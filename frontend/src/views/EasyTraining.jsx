import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { daySessionsStatus, nextSessionIds } from '../lib/day-sessions.js'
import { buildCombinedEntries, deriveSessionName } from '../lib/session-merge.js'
import { startOrPreview, startPickerSheet } from '../components/StartSheets.jsx'
import EasySettingsLink from '../components/EasySettingsLink.jsx'
import { startFlow, starterPlanSheet, workoutDetailSheet } from '../sheets.jsx'
import { exOr } from '../lib/exercises.js'
import Icon from '../components/Icon.jsx'
import { getEasyAccount } from '../lib/easy-account-singleton.js'
import { getLocalProfiles } from '../lib/easy-local-profiles-singleton.js'
import { exerciseNameClass, exerciseNameFor } from '../lib/i18n.js'
import { setLabel, setsDoneActive, setUnitsTotal } from '../lib/history.js'
import { isWarmupRow } from '../lib/workout-model.js'
import { speedUnitOf } from '../lib/speed.js'
import { todayISO } from '../lib/format.js'
import { mapsOf } from '../lib/easy-gymmap.js'
import MiniBodyMap from '../components/MiniBodyMap.jsx'

// 训练 — Easy Pro 三个一级入口之一。
//
// 这一页只回答三件事：现在该点哪里开始、今天练什么、计划与动作在哪里。训练本身（组、重量、次数、
// 休息）仍然由 openGym 的训练页承担，这里不复制它的录入逻辑，只把入口收成一套。
//
// 一个状态只给一个首要操作：训练中 →「继续训练」；今天有计划 →「开始今日训练」；今天没有计划 →
// 「自由训练」。今日训练只留一张卡片（会话 + 今天的动作），不再有第二张同名卡片。
//
// 开始训练一律走 openGym 自己的开始路径（startOrPreview / startFlow），所以这里的按钮与上游
// 「开始」按钮走同一套预览、遗留动作与训练记录写入逻辑，不会出现第二套训练状态。

const dateOf = iso => new Date(iso + 'T12:00:00')
const cnDate = iso => `${dateOf(iso).getMonth() + 1}月${dateOf(iso).getDate()}日`

/** 一条动作的组数与重量说明，和训练预览用的是同一套读法。 */
function setsLine(entry, speedUnit) {
  const sets = (entry.sets || []).filter(s => !isWarmupRow(s))
  const labels = sets.map(s => setLabel(entry.id, s, entry.target, speedUnit))
  if (!labels.length) return '开始后逐组记录'
  const same = labels.every(l => l === labels[0])
  return same ? `${labels.length} 组 · ${labels[0]}` : labels.join('，')
}

export default function EasyTraining() {
  const nav = useNavigate()
  const S = useStore(s => s.S)
  const today = todayISO()
  const sessions = useMemo(() => daySessionsStatus(S, today), [S, today])
  const nextIds = useMemo(() => nextSessionIds(S, today), [S, today])
  // A saved workout being edited also holds S.active; it is not a session in progress.
  const running = !!S.active && !S.active.editingWorkoutId && !S.active.backfill
  const preview = useMemo(() => (nextIds ? buildCombinedEntries(S, nextIds) : null), [S, nextIds])
  const speedUnit = speedUnitOf(S)
  const pending = sessions.filter(s => !s.done)
  const doneToday = sessions.filter(s => s.done)
  const hasRoutines = (S.routines || []).length > 0
  const noHistory = (S.workouts || []).length === 0
  // 场馆地图（lib/easy-gymmap.js）：哪些动作在某个场馆有对应器械，以及一共几台器械。
  const venues = useMemo(() => mapsOf(S), [S.gymMaps]) // eslint-disable-line react-hooks/exhaustive-deps
  const mappedEx = useMemo(() => new Set(venues.flatMap(v => (v.map.items || []).flatMap(i => i.exIds || []))), [venues])
  const itemCount = useMemo(() => venues.reduce((n, v) => n + (v.map.items || []).length, 0), [venues])
  // 本机档案（lib/easy-local-profiles.js）：这台设备上是谁在记录。账户模式下只有一个人，入口不出现。
  const account = getEasyAccount().status()
  const profile = account.signedIn ? null : getLocalProfiles().status().current

  const summary = running
    ? '训练进行中'
    : pending.length ? `今日 ${pending.length} 个训练待完成` : sessions.length ? '今天的训练已完成' : '今天没有排计划'

  // 训练中：这一页只留「继续训练」，今天还没做完的会话不再各摆一个开始按钮（同一个训练两个入口）。
  const rows = running ? doneToday : [...pending, ...doneToday]
  const firstPending = running ? null : pending[0] || null
  const activeTotal = running ? setUnitsTotal(S.active.entries) : 0
  const activeDone = running ? setsDoneActive(S.active) : 0

  return (
    <div className="ep-page ep-training">
      <header className="ep-page-head ep-page-head-row">
        <div>
          <h1 className="ep-page-title">训练</h1>
          <p className="ep-page-summary">{cnDate(today)} · {summary}</p>
        </div>
        <div className="ep-head-actions">
          {!account.signedIn && (
            <button type="button" className="ep-profile-btn" onClick={() => nav('/profiles')} aria-label={`本机档案：${profile?.name || '我'}`}>
              <Icon name="person" />
              <span>{profile?.name || '我'}</span>
            </button>
          )}
          <EasySettingsLink />
        </div>
      </header>

      {/* 一张卡片回答「现在点哪里」：训练中 / 今日训练 / 没有计划，三种状态只给一个首要操作。 */}
      <section className={'ep-card' + (running || firstPending ? ' ep-card-strong' : ' ep-feature')} aria-label={running ? '进行中的训练' : '今日训练'}>
        {running && (
          <>
            <h2 className="ep-card-title">训练进行中</h2>
            <p className="ep-lead">{S.active.name || '自由训练'} · 已完成 {activeDone} / {activeTotal} 组</p>
            <div className="ep-actions">
              <button type="button" className="ep-btn ep-btn-primary" onClick={() => nav('/workout')}>继续训练</button>
            </div>
          </>
        )}

        {!running && firstPending && (
          <>
            <h2 className="ep-card-title">今日训练</h2>
            <div className="ep-actions">
              <button type="button" className="ep-btn ep-btn-primary" onClick={() => startOrPreview(firstPending.ids)}>开始今日训练</button>
            </div>
          </>
        )}

        {!running && !firstPending && (
          <>
            <h2 className="ep-card-title">{doneToday.length ? '今天的训练已完成' : '开始训练'}</h2>
            <div className="ep-actions">
              <button type="button" className="ep-btn ep-btn-primary" onClick={() => startFlow([])}>自由训练</button>
              <button type="button" className="ep-btn" onClick={() => startPickerSheet()}>选择计划或动作</button>
            </div>
          </>
        )}

        {rows.length > 0 && (
          <ul className="ep-list-reset">
            {rows.map(s => {
              const name = deriveSessionName(s.routines.map(r => r.name)) || '训练'
              const count = s.routines.reduce((n, r) => n + (r.ex || []).length, 0)
              // 第一个待完成的会话已经由上面的「开始今日训练」开始；其余的各自给一个次要入口。
              const secondary = !s.done && s !== firstPending
              return (
                <li key={s.ids.join('+')}>
                  <div className="ep-row ep-row-static">
                    <span className="ep-row-label ep-stack">
                      {name}
                      <span className="ep-row-sub">{count} 个动作</span>
                    </span>
                    <span className="ep-row-actions-inline">
                      {s.done ? <span className="ep-badge" data-tone="done">已完成</span> : <span className="ep-badge">待完成</span>}
                      {s.done && <button type="button" className="ep-link" onClick={() => workoutDetailSheet(s.done)}>查看记录</button>}
                      {secondary && <button type="button" className="ep-link" onClick={() => startOrPreview(s.ids)}>开始</button>}
                    </span>
                  </div>
                </li>
              )
            })}
          </ul>
        )}

        {!running && preview && preview.entries.length > 0 && (
          <div className="ep-today-preview">
            <div className="ep-card-head">
              <p className="ep-note" style={{ margin: 0 }}>今天的动作</p>
              <MiniBodyMap routines={preview.routines} body={S.body} />
            </div>
            <ul className="ep-list-reset">
              {preview.entries.map((e, i) => {
                const ex = exOr(e.id)
                return (
                  <li key={e.id + ':' + i}>
                    <div className="ep-row ep-row-static">
                      <span className={'ep-row-label ' + exerciseNameClass(ex)}>{exerciseNameFor(ex)}</span>
                      <span className="ep-row-actions-inline">
                        <span className="ep-row-value">{setsLine(e, speedUnit)}</span>
                        {mappedEx.has(e.id) && (
                          <button type="button" className="ep-link" onClick={() => nav('/gym-map?ex=' + encodeURIComponent(e.id))}>器械</button>
                        )}
                      </span>
                    </div>
                  </li>
                )
              })}
            </ul>
          </div>
        )}

        {noHistory && <p className="ep-note">保存后可在「数据」查看训练历史。</p>}
      </section>

      <section className="ep-card" aria-label="计划与动作">
        <h2 className="ep-card-title">计划与动作</h2>
        <ul className="ep-list-reset">
          <li>
            <button type="button" className="ep-row" onClick={() => nav('/plan')}>
              <span className="ep-row-label">每周计划</span>
              <span className="ep-row-value">{hasRoutines ? `${(S.routines || []).length} 个计划` : '还没有计划'}</span>
            </button>
          </li>
          {!hasRoutines && (
            <li>
              <button type="button" className="ep-row" onClick={() => starterPlanSheet()}>
                <span className="ep-row-label">载入入门计划</span>
                <span className="ep-row-value">可以随时改</span>
              </button>
            </li>
          )}
          <li>
            <button type="button" className="ep-row" onClick={() => nav('/library')}>
              <span className="ep-row-label">动作库</span>
              <span className="ep-row-value">按肌群与器械筛选</span>
            </button>
          </li>
          <li>
            <button type="button" className="ep-row" onClick={() => nav('/gym-map')}>
              <span className="ep-row-label">器械地图</span>
              <span className="ep-row-value">{itemCount ? `${venues.length} 个场馆 · ${itemCount} 台器械` : '导入场馆平面图'}</span>
            </button>
          </li>
        </ul>
      </section>
    </div>
  )
}
