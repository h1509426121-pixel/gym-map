import { useMemo, useState } from 'react'
import { useStore } from '../store/useStore.js'
import { fatigueOf, strengthOf, STRENGTH_FLOOR, LB_TO_KG } from '../lib/recovery.js'
import { activityStimuli } from '../lib/activities.js'
import EasyBodyMap from '../components/EasyBodyMap.jsx'
import EasySettingsLink from '../components/EasySettingsLink.jsx'
import { EASY_MUSCLES, EASY_BY_ID, EASY_STATES, EASY_STATE_LABEL, easyFatigue, hoursToReady } from '../lib/easy-muscles.js'

// 恢复 — the first of Easy Pro's three primary destinations.
//
// The estimate is openGym's fatigue model (lib/recovery.js: per-muscle half-life, quality-weighted
// effective sets, saturating curve), folded onto Easy Pro's 16 muscles by lib/easy-muscles.js.
// It is an estimate, not a measurement, and the page says so.

const ORDER = { [EASY_STATES.REST]: 0, [EASY_STATES.RECOVERING]: 1, [EASY_STATES.READY]: 2, [EASY_STATES.UNKNOWN]: 3 }

// The user's own last registered bodyweight, in kg: the body-mass part of a bodyweight exercise's
// load, exactly as Stats.jsx reads it, so both screens score the same set the same way.
function profileBodyweightKg(S) {
  const entries = S.bodyweight || []
  if (!entries.length) return null
  const last = entries.slice().sort((a, b) => String(a.d).localeCompare(String(b.d))).at(-1)
  if (!last || !(last.w > 0)) return null
  return S.unit === 'lb' ? last.w * LB_TO_KG : last.w
}

export default function Recovery() {
  const S = useStore(s => s.S)
  const [selected, setSelected] = useState('chest')
  const body = S.body === 'female' ? 'female' : 'male'

  const { states, rows, rest, recovering, known } = useMemo(() => {
    const now = Date.now()
    const workouts = S.workouts || []
    const opts = { unit: S.unit, bodyweightKg: profileBodyweightKg(S), activities: activityStimuli(S, now) }
    const states = easyFatigue(fatigueOf(workouts, now, opts), strengthOf(workouts, now, opts), STRENGTH_FLOOR)
    const rows = EASY_MUSCLES
      .map(m => ({ id: m.id, name: m.name, ...states[m.id] }))
      .sort((a, b) => ORDER[a.state] - ORDER[b.state] || a.name.localeCompare(b.name, 'zh-Hans-CN'))
    return {
      states,
      rows,
      rest: rows.filter(r => r.state === EASY_STATES.REST).length,
      recovering: rows.filter(r => r.state === EASY_STATES.RECOVERING).length,
      known: rows.filter(r => r.state !== EASY_STATES.UNKNOWN).length,
    }
  }, [S.workouts, S.unit, S.bodyweight, S.activities, S.activityRecovery]) // eslint-disable-line react-hooks/exhaustive-deps

  const summary = rest || recovering
    ? [rest ? `${rest} 个需要休息` : '', recovering ? `${recovering} 个恢复中` : ''].filter(Boolean).join(' · ')
    : known ? '肌群状态平稳' : '暂无近期训练，恢复状态会在记录后出现'

  const current = states[selected] || states.chest
  const hours = hoursToReady(current)
  const detailStatus = current.state === EASY_STATES.UNKNOWN
    ? '暂无近期可识别刺激，不代表已经恢复。'
    : EASY_STATE_LABEL[current.state] + (hours ? ` · 预计约 ${hours} 小时后恢复（估算）` : '')

  return (
    <div className="ep-page ep-recovery">
      <header className="ep-page-head ep-page-head-row">
        <div>
          <h1 className="ep-page-title">恢复</h1>
          <p className="ep-page-summary">{summary}</p>
        </div>
        <EasySettingsLink />
      </header>

      <section className="ep-card ep-recovery-map" aria-label="人体肌群恢复图">
        <EasyBodyMap body={body} states={states} selected={selected} onSelect={setSelected} />
        <p className="ep-note">恢复度是训练模型估算，不是生理检测；实际酸痛、睡眠和动作质量优先。</p>
      </section>

      <section className="ep-card ep-recovery-detail" aria-live="polite">
        <h2 className="ep-card-title">{EASY_BY_ID[selected]?.name || '选择肌群'}</h2>
        <p className="ep-recovery-status" data-state={current.state}>{detailStatus}</p>
      </section>

      <section className="ep-card ep-recovery-list" aria-label="全部肌群">
        <h2 className="ep-card-title">全部肌群</h2>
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
      </section>
    </div>
  )
}
