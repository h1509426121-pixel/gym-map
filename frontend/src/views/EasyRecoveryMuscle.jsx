import { Navigate, useParams } from 'react-router-dom'
import SpNav from '../components/SpNav.jsx'
import { Section, Row, Button } from '../components/ui.jsx'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { useEasyRecovery } from '../lib/use-easy-recovery.js'
import { EASY_BY_ID, EASY_STATES, EASY_STATE_LABEL, hoursToReady } from '../lib/easy-muscles.js'
import { STIMULUS_WINDOW_DAYS } from '../lib/easy-stimulus.js'
import { FEEDBACK_LABEL, clearRecoveryFeedback, lastFeedbackOf, setRecoveryFeedback } from '../lib/easy-recovery-feedback.js'

// 肌群详情 —— 恢复首页点开一个肌群后的二级页。
//
// 这里只说这个肌群自己的事：预计恢复时间（估算）、近两周练到它的动作与训练量、酸痛反馈。
// 全身的睡眠在数据 → 身体数据里，不在每个肌群里重复；估算怎么来的在恢复首页右上角的信息入口里。
// 没有可识别的训练时写「尚无法评估」：不给百分比，也不把颜色说成身体真实的状态。

const pad = n => String(n).padStart(2, '0')
const when = at => {
  const d = new Date(at)
  const time = `${pad(d.getHours())}:${pad(d.getMinutes())}`
  return d.toDateString() === new Date().toDateString() ? `今天 ${time}` : `${d.getMonth() + 1}月${d.getDate()}日 ${time}`
}

export default function EasyRecoveryMuscle() {
  const { id } = useParams()
  const S = useStore(s => s.S)
  const update = useStore(s => s.update)
  const toast = useUI(s => s.toast)
  const muscle = EASY_BY_ID[id]

  const { states, sources } = useEasyRecovery(S)
  const current = states[id] || null
  const hours = current ? hoursToReady(current) : null
  const muscleSources = sources[id] || []
  const lastFeedback = lastFeedbackOf(S, id)
  // 没有可识别的刺激、也没有自己的反馈时，「感觉已经恢复」没有东西可清。
  const canReset = !!current && (current.state !== EASY_STATES.UNKNOWN || !!lastFeedback)

  if (!muscle) return <Navigate to="/recovery" replace />

  const state = current?.state || EASY_STATES.UNKNOWN
  const statusText = EASY_STATE_LABEL[state] + (hours ? ` · 预计还要 ${hours} 小时恢复（估算）` : '')

  return (
    <div className="narrow">
      <SpNav title={muscle.name} backLabel="恢复" backTo="/recovery" />

      <section className="card" aria-label="恢复估算">
        <p className="ep-recovery-status" data-state={state}>{statusText}</p>
        {current?.legacy && <p className="small dim" style={{ marginTop: 6 }}>参考旧训练：{current.lastWorkout.day} · {current.lastWorkout.movementName}</p>}
      </section>

      <Section title={`近 ${STIMULUS_WINDOW_DAYS} 天训练量`} footer={muscleSources.length ? null : `近 ${STIMULUS_WINDOW_DAYS} 天没有记录到这个肌群的正式组。`}>
        {muscleSources.map(s => <Row key={s.id} title={s.name} value={`${s.sets} 组 · ${s.sessions} 次`} />)}
      </Section>

      <section className="card" aria-label="酸痛反馈">
        <h2>酸痛反馈</h2>
        <div className="row">
          <Button onClick={() => { update(s => { setRecoveryFeedback(s, id, 'sore') }); toast('已记录：仍有明显酸痛') }}>仍有明显酸痛</Button>
          <Button onClick={() => { update(s => { setRecoveryFeedback(s, id, 'reset') }); toast('已记录：感觉已经恢复') }} disabled={!canReset}>感觉已经恢复</Button>
        </div>
        {lastFeedback && (
          <p className="small dim" role="status" style={{ marginTop: 10 }}>
            上次反馈：{FEEDBACK_LABEL[lastFeedback.type]}（{when(lastFeedback.at)}）
            <Button variant="ghost" size="sm" onClick={() => update(s => { clearRecoveryFeedback(s, id) })}>撤销</Button>
          </p>
        )}
      </section>
    </div>
  )
}
