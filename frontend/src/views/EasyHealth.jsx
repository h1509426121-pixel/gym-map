import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { confirmSheet } from '../sheets.jsx'
import { isoOf, todayISO } from '../lib/format.js'
import {
  HEALTH_FIELDS, HEALTH_GOALS, WATER_STEPS, addWater, deleteHealthDay, healthDayOf, healthDaysOf, healthGoalOf,
  healthLine, readHealthInput, setHealthGoal, setHealthValues,
} from '../lib/easy-health.js'

// 健康记录 —— 数据下的二级页：饮水、睡眠、营养四项、步数与身体目标。
//
// 轻量：一天一条记录，加一次水、填几个数、选一个目标就记完了。记录本身在状态里
// （S.healthDays / S.healthGoal，随账户同步），这里只负责看与写。这里不做任何热量或营养目标
// 计算，也不给医疗建议 —— 记下的只是你自己的数字。

const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']
const dateOf = iso => new Date(iso + 'T12:00:00')
const cnDate = iso => `${dateOf(iso).getMonth() + 1}月${dateOf(iso).getDate()}日`
const shift = (iso, days) => { const d = dateOf(iso); d.setDate(d.getDate() + days); return isoOf(d) }
const dayName = (iso, today) => `${cnDate(iso)} ${WEEKDAYS[dateOf(iso).getDay()]}${iso === today ? ' · 今天' : ''}`
// 饮水用加减按钮记，其余几项一个表单一次保存。
const FORM_FIELDS = HEALTH_FIELDS.filter(f => f.id !== 'water')

/** 一天的表单：换一天就重新挂载（key），输入框从那一天已有的记录开始。 */
function DayForm({ day, onSave }) {
  const [values, setValues] = useState(() => Object.fromEntries(FORM_FIELDS.map(f => [f.id, day?.[f.id] != null ? String(day[f.id]) : ''])))
  const [error, setError] = useState('')
  const submit = e => {
    e.preventDefault()
    const patch = {}
    for (const f of FORM_FIELDS) {
      const r = readHealthInput(f.id, values[f.id])
      if (!r.ok) { setError(`「${f.name}」请填 0 到 ${f.max} 之间的数字`); return }
      patch[f.id] = r.value
    }
    setError('')
    onSave(patch)
  }
  return (
    // 不用浏览器自带的气泡：范围错误用下面那一行中文说明，样式与位置和别处一致。
    <form onSubmit={submit} noValidate>
      <div className="ep-field-row">
        {FORM_FIELDS.map(f => (
          <label key={f.id} className="ep-field">
            {f.name}（{f.unit}）
            <input
              className="ep-input" type="number" inputMode="decimal" min="0" max={f.max} step="any"
              value={values[f.id]} onChange={e => setValues(v => ({ ...v, [f.id]: e.target.value }))}
            />
          </label>
        ))}
      </div>
      {error && <p className="ep-health-error" role="alert">{error}</p>}
      <button type="submit" className="ep-btn ep-btn-primary">保存这一天的数字</button>
    </form>
  )
}

export default function EasyHealth() {
  const nav = useNavigate()
  const S = useStore(s => s.S)
  const update = useStore(s => s.update)
  const toast = useUI(s => s.toast)
  const today = todayISO()
  const [iso, setIso] = useState(today)
  const day = healthDayOf(S, iso)
  const goal = healthGoalOf(S)
  const recent = useMemo(() => healthDaysOf(S).slice(-7).reverse(), [S])
  const line = healthLine(S, iso)
  const water = day?.water ?? null
  const sleepDetails = day?.sleepDetails

  const save = patch => {
    update(s => { setHealthValues(s, iso, patch) })
    toast('已保存')
  }
  const clear = () => confirmSheet({
    title: `清空${iso === today ? '今天' : cnDate(iso)}的记录？`,
    message: '这一天的饮水、睡眠、营养与步数都会清掉；其它设备上这一天的记录也不会再回来。',
    confirmText: '清空', danger: true,
    onConfirm: () => update(s => { deleteHealthDay(s, iso) }),
  })

  return (
    <div className="ep-page ep-health">
      <header className="ep-page-head">
        <button type="button" className="ep-back" onClick={() => nav('/data')}>‹ 数据</button>
        <h1 className="ep-page-title">健康记录</h1>
        <p className="ep-page-summary">{line ? line : `${iso === today ? '今天' : cnDate(iso)}还没有记录`}</p>
      </header>

      <div className="ep-health-date">
        <button type="button" className="ep-btn" aria-label="前一天" onClick={() => setIso(shift(iso, -1))}>‹</button>
        <div className="ep-health-day">
          <strong>{cnDate(iso)}</strong>
          <span>{WEEKDAYS[dateOf(iso).getDay()]}{iso === today ? ' · 今天' : ''}</span>
        </div>
        <button type="button" className="ep-btn" aria-label="后一天" onClick={() => setIso(shift(iso, 1))} disabled={iso >= today}>›</button>
      </div>
      {iso !== today && (
        <p className="ep-health-today"><button type="button" className="ep-link" onClick={() => setIso(today)}>回到今天</button></p>
      )}

      <section className="ep-card" aria-label="饮水">
        <h2 className="ep-card-title">饮水</h2>
        <div className="ep-health-water">
          <div className="ep-health-water-count">
            {water != null ? water : '未记录'}{water != null && <small>ml</small>}
          </div>
        </div>
        <div className="ep-row-actions">
          {WATER_STEPS.map(ml => (
            <button key={ml} type="button" className="ep-btn" onClick={() => update(s => { addWater(s, iso, ml) })}>＋{ml}</button>
          ))}
          <button type="button" className="ep-btn" onClick={() => update(s => { addWater(s, iso, -WATER_STEPS[0]) })} disabled={water == null}>−{WATER_STEPS[0]}</button>
        </div>
      </section>

      <section className="ep-card" aria-label="睡眠与营养">
        <h2 className="ep-card-title">睡眠与营养</h2>
        <DayForm key={iso} day={day} onSave={save} />
        {sleepDetails && (
          <p className="ep-note">
            入睡 {sleepDetails.bed || '未记录'} · 起床 {sleepDetails.wake || '未记录'}
            {sleepDetails.awake != null ? ` · 夜间清醒 ${sleepDetails.awake} 分钟` : ''}
          </p>
        )}
        <p className="ep-note">留空的项不会写进去；填 0 就是 0。</p>
      </section>

      <section className="ep-card" aria-label="身体目标">
        <h2 className="ep-card-title">身体目标</h2>
        <p className="ep-note" style={{ marginTop: 0 }}>{goal ? '当前：' + HEALTH_GOALS.find(g => g.id === goal.type).name : '还没有选'}</p>
        <div className="ep-chips">
          {HEALTH_GOALS.map(g => (
            <button
              key={g.id} type="button" className="ep-chip" data-on={goal?.type === g.id ? '' : undefined}
              aria-pressed={goal?.type === g.id}
              onClick={() => update(s => { setHealthGoal(s, { ...(goal || {}), type: g.id }) })}
            >{g.name}</button>
          ))}
        </div>
      </section>

      <section className="ep-card" aria-label="最近 7 天">
        <h2 className="ep-card-title">最近 7 天</h2>
        {recent.length ? (
          <ul className="ep-list-reset">
            {recent.map(d => (
              <li key={d.d}>
                <button type="button" className="ep-row" onClick={() => setIso(d.d)} aria-pressed={d.d === iso}>
                  <span className="ep-row-label ep-stack">
                    <span>{dayName(d.d, today)}</span>
                    <span className="ep-row-sub">{healthLine(S, d.d)}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="ep-note" style={{ marginTop: 0 }}>记下的第一天会出现在这里。</p>
        )}
        {day && (
          <div className="ep-row-actions" style={{ paddingTop: 10 }}>
            <button type="button" className="ep-btn ep-btn-danger" onClick={clear}>清空这一天</button>
          </div>
        )}
        <p className="ep-note">仅供个人参考，不是医疗建议。</p>
      </section>
    </div>
  )
}
