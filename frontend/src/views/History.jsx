import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { t, tn } from '../lib/i18n.js'
import { WorkoutRow, DayNoteRow, workoutDetailSheet, logPastWorkoutSheet } from '../sheets.jsx'
import { Button } from '../components/ui.jsx'
import Icon from '../components/Icon.jsx'
import EmptyState from '../components/EmptyState.jsx'
import { dayNoteOf } from '../lib/day-notes.js'
import { reportSheet } from '../components/ReportSheet.jsx'
import { recoverySessionsOf } from '../lib/recovery-sessions.js'
import { recoverySheet, RecoveryRow } from '../components/RecoverySheet.jsx'
import { activitiesOf } from '../lib/activities.js'
import { ActivityRow } from '../components/ActivitySheet.jsx'
import { cnDate } from '../lib/easy-date.js'
import { useEasyLegacySets } from '../lib/use-easy-legacy-sets.js'

// 旧账户记录里还没并入这台设备的那部分：按天只读列出（已并入的组按原组 id `sid` 排除）。
// 这里不做换算、不写状态——原记录还在账户里，并入之后才能修改或删除。
export function legacyOnlyDays(S, rows) {
  const imported = new Set()
  for (const w of S?.workouts || []) {
    for (const e of w?.entries || []) {
      for (const s of e?.sets || []) if (typeof s?.sid === 'string' && s.sid) imported.add(s.sid)
    }
  }
  const byDay = new Map()
  for (const row of rows || []) {
    const day = typeof row?.day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(row.day) ? row.day : null
    if (!day || imported.has(String(row.id))) continue
    if (!byDay.has(day)) byDay.set(day, { day, sets: 0, names: [] })
    const bucket = byDay.get(day)
    bucket.sets += 1
    if (row.name && !bucket.names.includes(row.name)) bucket.names.push(row.name)
  }
  return [...byDay.values()].sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : 0))
}

// Newest first: every workout, and in between them the days off you left a note on (#261) and the
// recovery sessions (sauna, ice bath, lib/recovery-sessions.js). A note on a day that has a workout
// too stays in the day sheet; the workout speaks for that day. A recovery session is always its own row,
// and so is an activity (a run, a match: lib/activities.js).
export function historyRows(S) {
  const trained = new Set((S.workouts || []).map(w => w?.d))
  const notes = Object.keys(S.dayNotes || {}).filter(d => !trained.has(d)).map(d => ({ d, note: dayNoteOf(S, d) })).filter(x => x.note)
  const rows = [...(S.workouts || []).map(w => ({ d: w.d, w })), ...notes, ...recoverySessionsOf(S).map(r => ({ d: r.d, rec: r })), ...activitiesOf(S).map(a => ({ d: a.d, act: a }))]
  // Stable, so workouts keep the order they are stored in (by day, then start) within a day.
  return rows.map((r, i) => [r, i]).sort((a, b) => (a[0].d < b[0].d ? 1 : a[0].d > b[0].d ? -1 : b[1] - a[1])).map(([r]) => r)
}

// The list grows as it is scrolled: the first PAGE rows, then PAGE more whenever its end comes
// within a screen or so. A 400-workout history rendered every row (some 1500 components) on each
// open. How far it had grown is kept for the session, so coming back (the back button, the edge
// swipe) renders the same rows and the page lands where it was scrolled to.
export const HISTORY_PAGE = 60
let grownTo = HISTORY_PAGE

export default function History() {
  const nav = useNavigate()
  const S = useStore(s => s.S)
  const rows = historyRows(S)
  const legacy = useEasyLegacySets()
  const legacyDays = useMemo(() => legacyOnlyDays(S, legacy.rows), [S, legacy.rows])
  const [shown, setShown] = useState(() => Math.max(HISTORY_PAGE, grownTo))
  const end = useRef(null)
  const more = rows.length > shown
  useEffect(() => { grownTo = Math.max(grownTo, shown) }, [shown])
  useEffect(() => {
    if (!more) return
    const IO = typeof window !== 'undefined' ? window.IntersectionObserver : undefined
    // Without an observer (an old engine) the list is simply whole, as before.
    if (typeof IO !== 'function') { setShown(Infinity); return }
    const io = new IO(es => { if (es.some(e => e.isIntersecting)) setShown(n => n + HISTORY_PAGE) }, { rootMargin: '0px 0px 1200px 0px' })
    if (end.current) io.observe(end.current)
    return () => io.disconnect()
  }, [more, shown])
  return <>
    <header className="ep-page-head">
      {/* Easy Pro's second-level head: the parent is 数据, not the base's Stats tab. */}
      <button type="button" className="ep-back" data-back="/data" data-tour="history-back" onClick={() => nav('/data')}>‹ 数据</button>
      <div className="ep-page-head-row">
        <div>
          <h1 className="ep-page-title">{t('History')}</h1>
          <p className="ep-page-summary">{tn('{0} workout', '{0} workouts', S.workouts.length)}</p>
        </div>
        <div className="ep-head-actions">
          {/* A sauna, an ice bath (components/RecoverySheet.jsx): logged from here, listed below with the workouts. */}
          {rows.length > 0 && <button className="iconbtn" onClick={() => recoverySheet()} aria-label={t('Log recovery')} title={t('Log recovery')}><Icon name="sparkles" /></button>}
          {S.workouts.length > 0 && <button className="iconbtn" onClick={reportSheet} aria-label={t('Performance report')} title={t('Performance report')}><Icon name="note" /></button>}
        </div>
      </div>
    </header>
    {legacyDays.length > 0 && (
      <section className="ep-card" aria-label="旧账户记录">
        <h2 className="ep-card-title">旧账户记录（只读）</h2>
        <p className="ep-note" style={{ marginTop: 0 }}>这些记录读到了，但还没有并入这台设备；并入之后才能修改或删除。</p>
        <ul className="ep-list-reset">
          {legacyDays.map(day => (
            <li key={day.day}>
              <div className="ep-row ep-row-static">
                <span className="ep-row-label ep-stack">
                  <span>{cnDate(day.day)}</span>
                  <span className="ep-row-sub">{day.sets} 组{day.names.length ? ` · ${day.names.slice(0, 3).join('、')}${day.names.length > 3 ? ' 等' : ''}` : ''}</span>
                </span>
              </div>
            </li>
          ))}
        </ul>
        <div className="ep-row-actions">
          <button type="button" className="ep-btn" onClick={() => nav('/sync')}>去并入这些记录</button>
        </div>
      </section>
    )}
    {rows.length > 0 && <Button icon="plus" data-tour="history-add" onClick={logPastWorkoutSheet} style={{ marginBottom: 12 }}>{t('Log a past workout')}</Button>}
    {rows.length ? <><div className="list">{(more ? rows.slice(0, shown) : rows).map((r, i) => r.w
      ? <WorkoutRow key={r.w.id} w={r.w} tour={i === 0 ? 'history-row' : undefined} onClick={() => workoutDetailSheet(r.w)} />
      : r.rec ? <RecoveryRow key={'rec-' + r.rec.id} r={r.rec} />
      : r.act ? <ActivityRow key={'act-' + r.act.id} a={r.act} />
      : <DayNoteRow key={'note-' + r.d} iso={r.d} note={r.note} />)}</div>
      {more && <div ref={end} aria-hidden="true" style={{ height: 1 }} />}</>
      : <EmptyState icon="history" text={t('No workouts yet. Your first one will land here.')}>
        <Button variant="tinted" icon="plus" data-tour="history-add" onClick={logPastWorkoutSheet}>{t('Log a past workout')}</Button>
        <div style={{ height: 8 }} />
        <Button variant="ghost" icon="sparkles" onClick={() => recoverySheet()}>{t('Log recovery')}</Button>
      </EmptyState>}
  </>
}
