import { useMemo } from 'react'
import { Navigate, useNavigate, useParams } from 'react-router-dom'
import EasySubHead from '../components/EasySubHead.jsx'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { todayISO } from '../lib/format.js'
import { cnDate } from '../lib/easy-date.js'
import { latestSleep } from '../lib/easy-surface.js'
import { activitySourcesOf } from '../lib/easy-recovery-read.js'
import { useEasyRecovery } from '../lib/use-easy-recovery.js'
import { EASY_BY_ID, EASY_STATES, EASY_STATE_LABEL, hoursToReady } from '../lib/easy-muscles.js'
import { STIMULUS_WINDOW_DAYS } from '../lib/easy-stimulus.js'
import { FEEDBACK_LABEL, clearRecoveryFeedback, lastFeedbackOf, setRecoveryFeedback } from '../lib/easy-recovery-feedback.js'
import { exercisesOfMuscle, gearLine, relevantExercises } from '../lib/easy-exercise-links.js'
import { exerciseNameClass, exerciseNamePlain, t } from '../lib/i18n.js'

// 肌群详情 —— 恢复首页点开一个肌群后的二级页。
//
// 这里才说细节：恢复估算（百分比与预计时间）、近两周的训练量、其它运动的影响、
// 睡眠（有真实记录时才说）和酸痛反馈。首页不摆这些。
// 百分比来自疲劳模型（1 − 疲劳值），是估算；没有记录的肌群不给百分比。

const pad = n => String(n).padStart(2, '0')
const when = at => {
  const d = new Date(at)
  const time = `${pad(d.getHours())}:${pad(d.getMinutes())}`
  return d.toDateString() === new Date().toDateString() ? `今天 ${time}` : `${d.getMonth() + 1}月${d.getDate()}日 ${time}`
}
const hm = minutes => {
  const total = Math.max(0, Math.round(minutes))
  const h = Math.floor(total / 60), m = total % 60
  return h ? `${h} 小时${m ? ` ${m} 分` : ''}` : `${m} 分`
}

export default function EasyRecoveryMuscle() {
  const { id } = useParams()
  const nav = useNavigate()
  const S = useStore(s => s.S)
  const update = useStore(s => s.update)
  const toast = useUI(s => s.toast)
  const today = todayISO()
  const muscle = EASY_BY_ID[id]

  const { states, sources } = useEasyRecovery(S)
  const current = states[id] || null
  const hours = current ? hoursToReady(current) : null
  const pct = current && !current.legacy && current.state !== EASY_STATES.UNKNOWN ? Math.round((1 - Math.min(1, Math.max(0, Number(current.value) || 0))) * 100) : null
  const muscleSources = sources[id] || []
  const activities = useMemo(() => activitySourcesOf(S, id), [S.activities, id]) // eslint-disable-line react-hooks/exhaustive-deps
  const sleep = useMemo(() => latestSleep(S, today), [S, today])
  const lastFeedback = lastFeedbackOf(S, id)
  // 练这个肌群的动作：和动作库、器械地图、今日训练、周计划用的是同一套关联与同一份清单。
  const moves = useMemo(() => exercisesOfMuscle(relevantExercises(S), id, { limit: 8 }), [S, id])
  // 没有可识别的刺激、也没有自己的反馈时，「感觉已经恢复」没有东西可清。
  const canReset = !!current && (current.state !== EASY_STATES.UNKNOWN || !!lastFeedback)

  if (!muscle) return <Navigate to="/recovery" replace />

  const state = current?.state || EASY_STATES.UNKNOWN
  const advice = state === EASY_STATES.REST ? `今天先让${muscle.name}好好休息。`
    : state === EASY_STATES.RECOVERING ? `${muscle.name}还在恢复中，先减轻负荷；仍明显酸痛就暂停。`
      : state === EASY_STATES.READY ? `${muscle.name}状态平稳，热身后再确认体感。`
        : `还没有${muscle.name}的记录。先轻松热身，根据体感决定强度。`
  const statusText = state === EASY_STATES.UNKNOWN
    ? '暂无近期可识别的训练，不代表已经恢复。'
    : EASY_STATE_LABEL[state] + (hours ? ` · 预计约 ${hours} 小时后恢复（估算）` : '')

  return (
    <div className="ep-page ep-recovery-detail-page">
      <EasySubHead title={muscle.name} backLabel="恢复" backTo="/recovery" summary={EASY_STATE_LABEL[state]} />

      <section className="ep-card" aria-label="恢复估算">
        <p className="ep-recovery-status" data-state={state}>{statusText}</p>
        {current?.legacy && <p className="ep-note">参考旧训练：{current.lastWorkout.day} · {current.lastWorkout.movementName}</p>}
        {pct != null && (
          <div className="ep-meter">
            <div className="ep-meter-track" role="progressbar" aria-label="恢复估算" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
              <span className="ep-meter-fill" data-state={state} style={{ width: `${pct}%` }} />
            </div>
            <p className="ep-note" style={{ marginTop: 6 }}>恢复估算约 {pct}%（模型估算，不是检测）</p>
          </div>
        )}
        <p className="ep-lead" style={{ marginTop: 10 }}>{advice}</p>
      </section>

      <section className="ep-card" aria-label="训练量">
        <h2 className="ep-card-title">近 {STIMULUS_WINDOW_DAYS} 天训练量</h2>
        {muscleSources.length > 0 ? (
          <ul className="ep-list-reset">
            {muscleSources.map(s => (
              <li key={s.id}>
                <div className="ep-row ep-row-static">
                  <span className="ep-row-label">{s.name}</span>
                  <span className="ep-row-value">{s.sets} 组 · {s.sessions} 次</span>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="ep-note" style={{ marginTop: 0 }}>近 {STIMULUS_WINDOW_DAYS} 天没有记录到这个肌群的正式组。</p>
        )}
      </section>

      {moves.length > 0 && (
        <section className="ep-card" aria-label="练这个肌群的动作">
          <h2 className="ep-card-title">练这个肌群的动作</h2>
          <ul className="ep-list-reset">
            {moves.map(ex => (
              <li key={ex.id}>
                <div className="ep-row ep-row-static">
                  <span className="ep-row-label ep-stack">
                    <span className={exerciseNameClass(ex)}>{exerciseNamePlain(ex)}</span>
                    <span className="ep-row-sub">{gearLine(S, ex.id) || (ex.eq ? t(ex.eq) : '')}</span>
                  </span>
                </div>
              </li>
            ))}
          </ul>
          <p className="ep-note">只列器械地图关联、练过、计划里和自己建的动作。</p>
        </section>
      )}

      <section className="ep-card" aria-label="其它运动">
        <h2 className="ep-card-title">其它运动（近 30 天）</h2>
        {activities.length > 0 ? (
          <ul className="ep-list-reset">
            {activities.map((a, i) => (
              <li key={a.d + ':' + i}>
                <div className="ep-row ep-row-static">
                  <span className="ep-row-label">{t(a.label)}</span>
                  <span className="ep-row-value">{cnDate(a.d)} · {a.min} 分钟</span>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="ep-note" style={{ marginTop: 0 }}>近 30 天没有登记会练到这个肌群的其它运动。</p>
        )}
      </section>

      {/* 只有真的记录了睡眠才说睡眠；没有记录就不写结论。 */}
      {sleep && (
        <section className="ep-card" aria-label="睡眠">
          <h2 className="ep-card-title">睡眠</h2>
          <p className="ep-note" style={{ marginTop: 0 }}>
            {`${cnDate(sleep.d)} 睡了 ${hm(sleep.minutes)}${sleep.source === 'device' ? '（设备记录）' : '（手动记录）'}。`}
            {sleep.d === today && sleep.minutes < 360 ? '不足 6 小时，今天建议降低强度或休息。' : ''}
          </p>
        </section>
      )}

      <section className="ep-card" aria-label="酸痛反馈">
        <h2 className="ep-card-title">酸痛反馈</h2>
        <div className="ep-row-actions" style={{ paddingTop: 0 }}>
          <button type="button" className="ep-btn" onClick={() => { update(s => { setRecoveryFeedback(s, id, 'sore') }); toast('已记录：仍有明显酸痛') }}>仍有明显酸痛</button>
          <button type="button" className="ep-btn" onClick={() => { update(s => { setRecoveryFeedback(s, id, 'reset') }); toast('已记录：感觉已经恢复') }} disabled={!canReset}>感觉已经恢复</button>
        </div>
        {lastFeedback && (
          <p className="ep-note" role="status">
            上次反馈：{FEEDBACK_LABEL[lastFeedback.type]}（{when(lastFeedback.at)}）
            <button type="button" className="ep-link" style={{ marginLeft: 4 }} onClick={() => update(s => { clearRecoveryFeedback(s, id) })}>撤销</button>
          </p>
        )}
        <p className="ep-note">反馈只调整恢复估算，训练记录不变。</p>
      </section>
    </div>
  )
}
