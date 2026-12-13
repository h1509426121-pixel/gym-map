import { useMemo, useState } from 'react'
import { useStore } from '../store/useStore.js'
import { strengthOf, STRENGTH_FLOOR, LB_TO_KG } from '../lib/recovery.js'
import { activityStimuli } from '../lib/activities.js'
import { latestSleep } from '../lib/easy-surface.js'
import { todayISO } from '../lib/format.js'
import EasyBodyMap from '../components/EasyBodyMap.jsx'
import EasySettingsLink from '../components/EasySettingsLink.jsx'
import { EASY_MUSCLES, EASY_BY_ID, EASY_STATES, EASY_STATE_LABEL, easyFatigue, hoursToReady } from '../lib/easy-muscles.js'
import { easyStimulusSources, STIMULUS_WINDOW_DAYS } from '../lib/easy-stimulus.js'
import { FEEDBACK_LABEL, clearRecoveryFeedback, fatigueWithFeedback, lastFeedbackOf, setRecoveryFeedback, soreActiveOf } from '../lib/easy-recovery-feedback.js'

// 恢复 — the first of Easy Pro's three primary destinations.
//
// The estimate is openGym's fatigue model (lib/recovery.js: per-muscle half-life, quality-weighted
// effective sets, saturating curve), folded onto Easy Pro's 16 muscles by lib/easy-muscles.js.
// It is an estimate, not a measurement, and the page says so.
//
// The person's own report is part of the estimate, as events on the model's timeline
// (lib/easy-recovery-feedback.js): 「仍有明显酸痛」 adds one stimulus that then fades with the
// muscle's half-life, 「感觉已经恢复」 drops everything the model held from before that moment.
// The detail card also names what loaded the muscle recently (lib/easy-stimulus.js).

const ORDER = { [EASY_STATES.REST]: 0, [EASY_STATES.RECOVERING]: 1, [EASY_STATES.READY]: 2, [EASY_STATES.UNKNOWN]: 3 }
const pad = n => String(n).padStart(2, '0')
const cnDate = iso => { const d = new Date(String(iso) + 'T12:00:00'); return `${d.getMonth() + 1}月${d.getDate()}日` }

// The user's own last registered bodyweight, in kg: the body-mass part of a bodyweight exercise's
// load, exactly as Stats.jsx reads it, so both screens score the same set the same way.
function profileBodyweightKg(S) {
  const entries = S.bodyweight || []
  if (!entries.length) return null
  const last = entries.slice().sort((a, b) => String(a.d).localeCompare(String(b.d))).at(-1)
  if (!last || !(last.w > 0)) return null
  return S.unit === 'lb' ? last.w * LB_TO_KG : last.w
}

/** 一个时刻：今天只写时间，更早的写日期加时间。 */
function when(at) {
  const d = new Date(at)
  const time = `${pad(d.getHours())}:${pad(d.getMinutes())}`
  return d.toDateString() === new Date().toDateString() ? `今天 ${time}` : `${d.getMonth() + 1}月${d.getDate()}日 ${time}`
}

export default function Recovery() {
  const S = useStore(s => s.S)
  const update = useStore(s => s.update)
  // 肌群详情（恢复时间、刺激来源、酸痛反馈）放在点开之后：首页只留人体图、整体状态和一条建议。
  const [selected, setSelected] = useState(null)
  const body = S.body === 'female' ? 'female' : 'male'

  const { states, rows, rest, recovering, known, sources } = useMemo(() => {
    const now = Date.now()
    const workouts = S.workouts || []
    const opts = { unit: S.unit, bodyweightKg: profileBodyweightKg(S), activities: activityStimuli(S, now) }
    // 自己报过「仍有明显酸痛」的肌群，即使没有可识别的训练可读，也不是「暂无记录」。
    const reported = new Set(EASY_MUSCLES.map(m => m.id).filter(id => soreActiveOf(S, id, now)))
    const states = easyFatigue(fatigueWithFeedback(workouts, now, opts, S), strengthOf(workouts, now, opts), STRENGTH_FLOOR, reported)
    const rows = EASY_MUSCLES
      .map(m => ({ id: m.id, name: m.name, ...states[m.id] }))
      .sort((a, b) => ORDER[a.state] - ORDER[b.state] || a.name.localeCompare(b.name, 'zh-Hans-CN'))
    return {
      states,
      rows,
      rest: rows.filter(r => r.state === EASY_STATES.REST).length,
      recovering: rows.filter(r => r.state === EASY_STATES.RECOVERING).length,
      known: rows.filter(r => r.state !== EASY_STATES.UNKNOWN).length,
      sources: easyStimulusSources(workouts, now),
    }
  }, [S.workouts, S.unit, S.bodyweight, S.activities, S.activityRecovery, S.recoveryFeedback]) // eslint-disable-line react-hooks/exhaustive-deps

  const today = todayISO()
  const sleep = useMemo(() => latestSleep(S, today), [S, today])
  const shortSleep = sleep?.d === today && sleep.minutes < 360
  const advice = rest
    ? `今天先让${rows.slice(0, Math.min(3, rest)).map(r => r.name).join('、')}${rest > 3 ? '等部位' : ''}好好休息。`
    : recovering ? '恢复中的肌群先减轻负荷，仍有明显酸痛就暂停训练。'
    : !known ? '还缺少训练记录。先轻松热身，根据体感决定强度。'
    : '热身后再确认状态，仍有酸痛的部位先休息。'

  const summary = rest || recovering
    ? [rest ? `${rest} 个需要休息` : '', recovering ? `${recovering} 个恢复中` : ''].filter(Boolean).join(' · ')
    : known ? '肌群状态平稳' : '近期训练与体感反馈'

  // 重点肌群：需要休息与恢复中的排在前面，最多三个；一个都没有时这一段不出现。
  const keyRows = rows.filter(r => r.state === EASY_STATES.REST || r.state === EASY_STATES.RECOVERING).slice(0, 3)

  const current = selected ? (states[selected] || states.chest) : null
  const hours = current ? hoursToReady(current) : 0
  const detailStatus = !current ? ''
    : current.state === EASY_STATES.UNKNOWN
      ? '暂无近期可识别刺激，不代表已经恢复。'
      : EASY_STATE_LABEL[current.state] + (hours ? ` · 预计约 ${hours} 小时后恢复（估算）` : '')
  const muscleSources = selected ? (sources[selected] || []) : []
  const lastFeedback = selected ? lastFeedbackOf(S, selected) : null
  // 没有可识别的刺激、也没有自己的反馈时，「感觉已经恢复」没有东西可清。
  const canReset = !!current && (current.state !== EASY_STATES.UNKNOWN || !!lastFeedback)

  return (
    <div className="ep-page ep-recovery">
      <header className="ep-page-head ep-page-head-row">
        <div>
          <h1 className="ep-page-title">恢复</h1>
          <p className="ep-page-summary">{cnDate(today)} · {summary}</p>
        </div>
        <EasySettingsLink />
      </header>

      <section className="ep-card ep-recovery-map" aria-label="人体肌群恢复图">
        <div className="ep-recovery-advice">
          <h2 className="ep-card-title">今日建议</h2>
          <p className="ep-lead">{advice}</p>
        </div>
        <div className="ep-recovery-figure">
          <EasyBodyMap body={body} states={states} selected={selected} onSelect={setSelected} />
          <div className="ep-recovery-orientation" aria-hidden="true"><span>正面</span><span>背面</span></div>
        </div>
        <p className="ep-note">
          {shortSleep && '今天记录的睡眠不足 6 小时，建议降低强度或休息。'}
          恢复时间仅为训练模型估算，请以实际感受为准。
        </p>
        {/* 少量重点肌群：今天最需要留意的几个；全部肌群收在下面的折叠里。 */}
        {keyRows.length > 0 && (
          <ul className="ep-list-reset ep-recovery-key" aria-label="重点肌群">
            {keyRows.map(row => (
              <li key={row.id}>
                <button
                  type="button"
                  className="ep-row"
                  data-muscle={row.id}
                  aria-pressed={selected === row.id}
                  onClick={() => setSelected(row.id)}
                >
                  <span className="ep-row-label">
                    <span className="ep-dot" data-state={row.state} aria-hidden="true" />
                    {row.name}
                  </span>
                  <span className="ep-row-value">{EASY_STATE_LABEL[row.state]}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* 肌群详情：点开才出现。 */}
      {selected && (
        <section className="ep-card ep-recovery-detail" aria-live="polite">
          <div className="ep-card-head">
            <h2 className="ep-card-title">{EASY_BY_ID[selected]?.name || '选择肌群'}</h2>
            <button type="button" className="ep-link" onClick={() => setSelected(null)}>收起</button>
          </div>
          <p className="ep-recovery-status" data-state={current.state}>{detailStatus}</p>
          {muscleSources.length > 0 && (
            <p className="ep-note">近 {STIMULUS_WINDOW_DAYS} 天主要来自：{muscleSources.map(s => `${s.name} ${s.sets} 组`).join('、')}</p>
          )}
          <div className="ep-row-actions" style={{ paddingTop: 10 }}>
            <button type="button" className="ep-btn" onClick={() => update(s => { setRecoveryFeedback(s, selected, 'sore') })}>仍有明显酸痛</button>
            <button type="button" className="ep-btn" onClick={() => update(s => { setRecoveryFeedback(s, selected, 'reset') })} disabled={!canReset}>感觉已经恢复</button>
          </div>
          {lastFeedback && (
            <p className="ep-note" role="status">
              你上次反馈：{FEEDBACK_LABEL[lastFeedback.type]}（{when(lastFeedback.at)}）
              <button type="button" className="ep-link" style={{ marginLeft: 4 }} onClick={() => update(s => { clearRecoveryFeedback(s, selected) })}>撤销</button>
            </p>
          )}
          <p className="ep-note">反馈会调整恢复估算，训练记录保持不变。</p>
        </section>
      )}

      {/* 全部肌群：人体图之外的另一条路（放大、搜索、列表），收在折叠里。 */}
      <details className="ep-card ep-fold ep-recovery-list">
        <summary>全部肌群（{rows.length}）</summary>
        <ul className="ep-list-reset">
          {rows.map(row => (
            <li key={row.id}>
              <button
                type="button"
                className="ep-row"
                data-muscle={row.id}
                aria-pressed={selected === row.id}
                onClick={() => setSelected(row.id)}
              >
                <span className="ep-row-label">
                  <span className="ep-dot" data-state={row.state} aria-hidden="true" />
                  {row.name}
                </span>
                <span className="ep-row-value">{EASY_STATE_LABEL[row.state]}</span>
              </button>
            </li>
          ))}
        </ul>
      </details>
    </div>
  )
}
