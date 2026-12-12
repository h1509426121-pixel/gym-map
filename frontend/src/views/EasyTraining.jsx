import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { daySessionsStatus, nextSessionIds } from '../lib/day-sessions.js'
import { buildCombinedEntries, deriveSessionName } from '../lib/session-merge.js'
import { recentTraining } from '../lib/easy-summary.js'
import { startOrPreview, startPickerSheet } from '../components/StartSheets.jsx'
import EasySettingsLink from '../components/EasySettingsLink.jsx'
import { startFlow, starterPlanSheet, workoutDetailSheet, repeatWorkout } from '../sheets.jsx'
import { exOr } from '../lib/exercises.js'
import { exerciseNameClass, exerciseNameFor } from '../lib/i18n.js'
import { setLabel } from '../lib/history.js'
import { isWarmupRow } from '../lib/workout-model.js'
import { speedUnitOf } from '../lib/speed.js'
import { todayISO } from '../lib/format.js'
import { mapsOf } from '../lib/easy-gymmap.js'
import MiniBodyMap from '../components/MiniBodyMap.jsx'

// 训练 — Easy Pro 三个一级入口之一。
//
// 这一页只做三件事：今天练什么、怎么开始、计划与动作在哪里。训练本身（组、重量、次数、休息）
// 仍然由 openGym 的训练页承担，这里不复制它的录入逻辑，只把入口收成一套。
//
// 开始训练一律走 openGym 自己的开始路径（startOrPreview / startFlow），所以这里的按钮与上游
// 「开始」按钮走同一套预览、遗留动作与训练记录写入逻辑，不会出现第二套训练状态。

const CN_DAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']
const dateOf = iso => new Date(iso + 'T12:00:00')
const cnDate = iso => `${dateOf(iso).getMonth() + 1}月${dateOf(iso).getDate()}日`
const cnWeekday = iso => CN_DAYS[dateOf(iso).getDay()]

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
  const recent = useMemo(() => recentTraining(S, 3), [S])
  const speedUnit = speedUnitOf(S)
  const pending = sessions.filter(s => !s.done)
  const hasRoutines = (S.routines || []).length > 0
  // 场馆地图（lib/easy-gymmap.js）：哪些动作在某个场馆有对应器械，以及一共几台器械。
  const venues = useMemo(() => mapsOf(S), [S.gymMaps]) // eslint-disable-line react-hooks/exhaustive-deps
  const mappedEx = useMemo(() => new Set(venues.flatMap(v => (v.map.items || []).flatMap(i => i.exIds || []))), [venues])
  const itemCount = useMemo(() => venues.reduce((n, v) => n + (v.map.items || []).length, 0), [venues])

  const summary = running
    ? '训练进行中'
    : pending.length ? `今日 ${pending.length} 个训练待完成` : sessions.length ? '今天的训练已完成' : '今天是休息日'

  return (
    <div className="ep-page ep-training">
      <header className="ep-page-head ep-page-head-row">
        <div>
          <h1 className="ep-page-title">训练</h1>
          <p className="ep-page-summary">{cnDate(today)} · {cnWeekday(today)} · {summary}</p>
        </div>
        <EasySettingsLink />
      </header>

      {running && (
        <section className="ep-card ep-card-strong" aria-label="进行中的训练">
          <h2 className="ep-card-title">进行中的训练</h2>
          <p className="ep-note">{S.active.name || '自由训练'}</p>
          <button type="button" className="ep-btn ep-btn-primary" onClick={() => nav('/workout')}>继续训练</button>
        </section>
      )}

      <section className="ep-card" aria-label="今日训练">
        <h2 className="ep-card-title">今日训练</h2>
        {sessions.length ? (
          <ul className="ep-list-reset">
            {sessions.map(s => {
              const name = deriveSessionName(s.routines.map(r => r.name)) || '训练'
              const count = s.routines.reduce((n, r) => n + (r.ex || []).length, 0)
              return (
                <li key={s.ids.join('+')}>
                  <div className="ep-row ep-row-static">
                    <span className="ep-row-label ep-stack">
                      {name}
                      <span className="ep-row-sub">{count} 个动作</span>
                    </span>
                    <span className="ep-row-value">
                      {s.done ? <span className="ep-badge" data-tone="done">已完成</span> : <span className="ep-badge">待完成</span>}
                    </span>
                  </div>
                  <div className="ep-row-actions">
                    {s.done
                      ? <button type="button" className="ep-btn" onClick={() => workoutDetailSheet(s.done)}>查看记录</button>
                      : <button type="button" className="ep-btn ep-btn-primary" onClick={() => startOrPreview(s.ids)}>开始训练</button>}
                  </div>
                </li>
              )
            })}
          </ul>
        ) : (
          <p className="ep-note">今天没有安排训练。可以选择任意计划或动作开始，记录同样会保存。</p>
        )}
      </section>

      <section className="ep-card" aria-label="开始训练">
        <h2 className="ep-card-title">开始训练</h2>
        <div className="ep-actions">
          {/* 今日待完成的训练上面已经各有一个「开始训练」；这里不再重复同一个入口。 */}
          <button type="button" className="ep-btn" onClick={() => startPickerSheet()}>选择计划或动作</button>
          <button type="button" className="ep-btn" onClick={() => startFlow([])}>自由训练（边练边选）</button>
        </div>
        <p className="ep-note">训练结束后记录会保存到本机，并出现在「数据」的训练历史里。</p>
      </section>

      {recent.length > 0 && !running && (
        <section className="ep-card" aria-label="最近训练">
          <h2 className="ep-card-title">最近训练</h2>
          <ul className="ep-list-reset">
            {recent.map(w => {
              const workSets = (w.entries || []).reduce((n, e) => n + (e.sets || []).filter(s => s.done).length, 0)
              return (
                <li key={w.id || `${w.d}:${w.start}`} className="ep-recent-workout">
                  <button type="button" className="ep-row ep-recent-main" onClick={() => workoutDetailSheet(w)}>
                    <span className="ep-row-label ep-stack">
                      <span>{w.name || '自由训练'}</span>
                      <span className="ep-row-sub">{cnDate(w.d)} · {(w.entries || []).length} 个动作 · {workSets} 组</span>
                    </span>
                    <span className="ep-row-value">详情</span>
                  </button>
                  <div className="ep-recent-actions">
                    <button type="button" className="ep-btn ep-btn-primary" onClick={() => repeatWorkout(w)}>再练一次</button>
                  </div>
                </li>
              )
            })}
          </ul>
          <p className="ep-note">「再练一次」会复制上次的动作和重量作为新草稿；完成组需要重新勾选，原记录不会改动。</p>
        </section>
      )}

      {!hasRoutines && (
        <section className="ep-card" aria-label="训练计划">
          <h2 className="ep-card-title">还没有训练计划</h2>
          <div className="ep-actions">
            <button type="button" className="ep-btn ep-btn-primary" onClick={() => starterPlanSheet()}>载入入门计划</button>
            <button type="button" className="ep-btn" onClick={() => nav('/plan')}>自己建立计划</button>
          </div>
          <p className="ep-note">入门计划载入后就是普通计划，可以随时修改；已有的训练记录不会受影响。</p>
        </section>
      )}

      {preview && preview.entries.length > 0 && !running && (
        <section className="ep-card" aria-label="今日训练内容">
          <div className="ep-card-head">
            <h2 className="ep-card-title">今日训练内容</h2>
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
        </section>
      )}

      <section className="ep-card" aria-label="计划与动作">
        <h2 className="ep-card-title">计划与动作</h2>
        <ul className="ep-list-reset">
          <li>
            <button type="button" className="ep-row" onClick={() => nav('/plan')}>
              <span className="ep-row-label">每周计划</span>
              <span className="ep-row-value">{(S.routines || []).length} 个计划</span>
            </button>
          </li>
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
