import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { cnDate, cnDateWeek } from '../lib/easy-date.js'
import { historyDays, workoutKind, workoutLine, validWorkoutCount, WORKOUT_KIND } from '../lib/easy-history.js'
import { useEasyLegacySets } from '../lib/use-easy-legacy-sets.js'
import { workoutDetailSheet, logPastWorkoutSheet, dayNoteSheet } from '../sheets.jsx'
import { recoverySheet } from '../components/RecoverySheet.jsx'
import { activitySheet } from '../components/ActivitySheet.jsx'
import { activityName } from '../lib/activities.js'
import { RECOVERY_LABEL } from '../lib/recovery-sessions.js'
import { t } from '../lib/i18n.js'
import EasySubHead from '../components/EasySubHead.jsx'
import Icon from '../components/Icon.jsx'

// 训练历史 —— 数据下的二级页（产品指令 §11）。
//
// 统一的二级页面头部，补记在右上角；记录按日期分组，同一天的日期只出现一次；每一行是紧凑的一行，
// 不摆大卡片。桑拿、冰浴这类恢复活动与其它运动照旧列在这里（已有的记录不会消失），只是新建入口
// 不再占这一页；表现报告与数据分析重复，合并到「训练分析」。
//
// 真正的空会话（没有任何组）不计入有效训练次数，并且每一行都标明自己是哪一种记录。
// 这里只读历史：不重算、不删除任何已有记录。

const PAGE_DAYS = 30
export const HISTORY_DAYS = PAGE_DAYS

/**
 * 旧账户记录里还没并入这台设备的那部分：按天只读列出（已并入的组按原组 id `sid` 排除）。
 * 这里不做换算、不写状态——原记录还在账户里，并入之后才能修改或删除。
 */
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

export default function EasyHistory() {
  const nav = useNavigate()
  const S = useStore(s => s.S)
  const [shown, setShown] = useState(PAGE_DAYS)
  const days = useMemo(() => historyDays(S), [S])
  const legacy = useEasyLegacySets()
  const legacyDays = useMemo(() => legacyOnlyDays(S, legacy.rows), [S, legacy.rows])
  const valid = validWorkoutCount(S)
  const empty = (S.workouts || []).length - valid
  const summary = valid
    ? `共 ${valid} 次有效训练${empty > 0 ? ` · ${empty} 条空会话不计入` : ''}`
    : '还没有有效训练记录'

  const row = r => {
    let title = '', sub = '', open = null
    if (r.type === 'workout') {
      const kind = workoutKind(r.w)
      title = r.w.name || '训练'
      sub = [WORKOUT_KIND[kind], workoutLine(S, r.w)].filter(Boolean).join(' · ')
      open = () => workoutDetailSheet(r.w)
    } else if (r.type === 'recovery') {
      title = t(RECOVERY_LABEL[r.r.kind] || r.r.kind)
      sub = ['恢复活动', `${r.r.min} 分钟`, r.r.note].filter(Boolean).join(' · ')
      open = () => recoverySheet({ id: r.r.id })
    } else if (r.type === 'activity') {
      title = activityName(r.a, t)
      sub = ['其它运动', `${r.a.min} 分钟`, r.a.note].filter(Boolean).join(' · ')
      open = () => activitySheet({ id: r.a.id })
    } else {
      title = '休息日备注'
      sub = r.note.text || ''
      open = () => dayNoteSheet(r.d)
    }
    return (
      <li key={r.key}>
        <button type="button" className="ep-row" onClick={open}>
          <span className="ep-row-label ep-stack">
            <span>{title}</span>
            {sub && <span className="ep-row-sub">{sub}</span>}
          </span>
          <span className="ep-chevron" aria-hidden="true"><Icon name="chevronRight" /></span>
        </button>
      </li>
    )
  }

  return (
    <div className="ep-page ep-history">
      <EasySubHead
        title="训练历史"
        backLabel="数据"
        backTo="/data"
        summary={summary}
        actions={<button type="button" className="ep-link" onClick={() => logPastWorkoutSheet()}>补记</button>}
      />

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

      {days.length ? (
        <>
          {days.slice(0, shown).map(day => (
            <section key={day.d} aria-label={cnDateWeek(day.d)}>
              <h2 className="ep-day-head">{cnDateWeek(day.d)}</h2>
              <ul className="ep-list-reset ep-card ep-list-card">{day.rows.map(row)}</ul>
            </section>
          ))}
          {days.length > shown && (
            <button type="button" className="ep-btn" onClick={() => setShown(n => n + PAGE_DAYS)}>显示更早的记录</button>
          )}
        </>
      ) : (
        <section className="ep-card" aria-label="还没有记录">
          <p className="ep-lead" style={{ marginTop: 0 }}>还没有训练记录</p>
          <p className="ep-note" style={{ marginTop: 0 }}>练完一次，或者补记一次过去的训练，都会出现在这里。</p>
        </section>
      )}
    </div>
  )
}
