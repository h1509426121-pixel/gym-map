import { useMemo } from 'react'
import { Navigate, useNavigate, useParams } from 'react-router-dom'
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
import { t } from '../lib/i18n.js'
import { Button, Row, Section } from '../components/ui.jsx'
import Icon from '../components/Icon.jsx'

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
    <div className="narrow">
      <div className="hdr">
        <button type="button" className="iconbtn" data-back="/recovery" onClick={() => nav('/recovery')} aria-label="恢复"><Icon name="chevronLeft" /></button>
        <div>
          <h1>{muscle.name}</h1>
          <div className="sub">{EASY_STATE_LABEL[state]}</div>
        </div>
      </div>

      <div className="card" aria-label="恢复估算">
        <p className="ep-recovery-status" data-state={state}>{statusText}</p>
        {current?.legacy && <p className="muted small">参考旧训练：{current.lastWorkout.day} · {current.lastWorkout.movementName}</p>}
        {pct != null && (
          <>
            <div
              className="ep-progress"
              role="progressbar"
              aria-label="恢复估算"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={pct}
            >
              <span className="ep-progress-fill" data-state={state} style={{ width: `${pct}%` }} />
            </div>
            <p className="muted small">恢复估算约 {pct}%（模型估算，不是检测）</p>
          </>
        )}
        <p>{advice}</p>
      </div>

      <Section title={`近 ${STIMULUS_WINDOW_DAYS} 天训练量`}>
        {muscleSources.length > 0
          ? muscleSources.map(s => <Row key={s.id} title={s.name} value={`${s.sets} 组 · ${s.sessions} 次`} />)
          : <Row title={`近 ${STIMULUS_WINDOW_DAYS} 天没有记录到这个肌群的正式组。`} />}
      </Section>

      <Section title="其它运动（近 30 天）">
        {activities.length > 0
          ? activities.map((a, i) => <Row key={a.d + ':' + i} title={t(a.label)} value={`${cnDate(a.d)} · ${a.min} 分钟`} />)
          : <Row title="近 30 天没有登记会练到这个肌群的其它运动。" />}
      </Section>

      {/* 只有真的记录了睡眠才说睡眠；没有记录就不写结论。 */}
      {sleep && (
        <div className="card" aria-label="睡眠">
          <h2>睡眠</h2>
          <p className="muted">
            {`${cnDate(sleep.d)} 睡了 ${hm(sleep.minutes)}${sleep.source === 'device' ? '（设备记录）' : '（手动记录）'}。`}
            {sleep.d === today && sleep.minutes < 360 ? '不足 6 小时，今天建议降低强度或休息。' : ''}
          </p>
        </div>
      )}

      <Section title="酸痛反馈" footer="反馈只调整恢复估算，训练记录不变。">
        <Row title="仍有明显酸痛" subtitle="给这个肌群加一份负荷">
          <Button size="sm" onClick={() => { update(s => { setRecoveryFeedback(s, id, 'sore') }); toast('已记录：仍有明显酸痛') }}>记录</Button>
        </Row>
        <Row title="感觉已经恢复" subtitle="清掉之前的负荷">
          <Button size="sm" disabled={!canReset} onClick={() => { update(s => { setRecoveryFeedback(s, id, 'reset') }); toast('已记录：感觉已经恢复') }}>记录</Button>
        </Row>
        {lastFeedback && (
          <Row title={`上次反馈：${FEEDBACK_LABEL[lastFeedback.type]}（${when(lastFeedback.at)}）`}>
            <Button size="sm" variant="ghost" onClick={() => update(s => { clearRecoveryFeedback(s, id) })}>撤销</Button>
          </Row>
        )}
      </Section>
    </div>
  )
}
