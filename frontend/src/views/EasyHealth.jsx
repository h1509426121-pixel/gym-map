import { useMemo, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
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
const cnDate = iso => `${iso.slice(0, 4) === todayISO().slice(0, 4) ? '' : iso.slice(0, 4) + '年'}${dateOf(iso).getMonth() + 1}月${dateOf(iso).getDate()}日`
const shift = (iso, days) => { const d = dateOf(iso); d.setDate(d.getDate() + days); return isoOf(d) }
const dayName = (iso, today) => `${cnDate(iso)} ${WEEKDAYS[dateOf(iso).getDay()]}${iso === today ? ' · 今天' : ''}`
// 饮水用加减按钮记，其余几项一个表单一次保存。
const FORM_FIELDS = HEALTH_FIELDS.filter(f => f.id !== 'water')

// 只提交用户编辑过的字段。同步期间其它字段直接展示最新值，同一字段有变化先让用户选择。
function DayForm({ day, onSave }) {
  const [draft, setDraft] = useState({})
  const [error, setError] = useState('')
  const current = id => day?.[id] ?? null
  const conflict = f => draft[f.id] && draft[f.id].base !== current(f.id)
  const submit = e => {
    e.preventDefault()
    if (FORM_FIELDS.some(conflict)) return
    const patch = {}
    for (const f of FORM_FIELDS) {
      if (!draft[f.id]) continue
      const r = readHealthInput(f.id, draft[f.id].value)
      if (!r.ok || draft[f.id].invalid) { setError(`「${f.name}」请填 0 到 ${f.max} 之间的数字`); return }
      if (r.value !== current(f.id)) patch[f.id] = r.value
    }
    setError('')
    if (Object.keys(patch).length) onSave(patch)
    setDraft({})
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
              value={draft[f.id]?.value ?? current(f.id) ?? ''}
              onChange={e => {
                const { value, validity } = e.target
                setDraft({ ...draft, [f.id]: { base: draft[f.id] ? draft[f.id].base : current(f.id), value, invalid: validity.badInput } })
                setError('')
              }}
            />
          </label>
        ))}
      </div>
      {FORM_FIELDS.filter(conflict).map(f => (
        <div key={f.id} role="alert">
          <p className="ep-note">{f.name}有更新，最新记录为{current(f.id) == null ? '空' : current(f.id) + ' ' + f.unit}。</p>
          <div className="ep-row-actions">
            <button type="button" className="ep-btn" onClick={() => setDraft({ ...draft, [f.id]: undefined })}>用最新记录</button>
            <button type="button" className="ep-btn" onClick={() => setDraft({ ...draft, [f.id]: { ...draft[f.id], base: current(f.id) } })}>保留我的输入</button>
          </div>
        </div>
      ))}
      {error && <p className="ep-error" role="alert">{error}</p>}
      <button type="submit" disabled={!Object.values(draft).some(Boolean) || FORM_FIELDS.some(conflict)} className="ep-btn ep-btn-primary">保存这一天的数字</button>
    </form>
  )
}

export default function EasyHealth() {
  const nav = useNavigate()
  // 从小米健康页进来时，返回键回到那一页；其它情况回到数据。
  const from = useLocation().state?.from
  const backLabel = from === '/xiaomi' ? '小米健康' : from === '/account' ? '账户' : null
  const S = useStore(s => s.S)
  const update = useStore(s => s.update)
  const toast = useUI(s => s.toast)
  const today = todayISO()
  const [iso, setIso] = useState(today)
  const day = healthDayOf(S, iso)
  const goal = healthGoalOf(S)
  const [limit, setLimit] = useState(7)
  const [reset, setReset] = useState(0)
  const history = useMemo(() => healthDaysOf(S).reverse(), [S])
  const recent = history.slice(0, limit)
  const line = healthLine(S, iso)
  const water = day?.water ?? null
  const sleepDetails = day?.sleepDetails

  const save = patch => {
    update(s => { setHealthValues(s, iso, patch) })
    toast('已保存')
  }
  const clear = () => confirmSheet({
    title: `清空${iso === today ? '今天' : cnDate(iso)}的记录？`,
    message: '这一天的饮水、睡眠、营养与步数都会清掉；清空后无法在这里撤销。',
    confirmText: '清空', danger: true,
    onConfirm: () => { update(s => { deleteHealthDay(s, iso) }); setReset(n => n + 1) },
  })

  return (
    <div className="ep-page ep-health">
      <header className="ep-page-head">
        <button type="button" className="ep-back" onClick={() => backLabel ? nav(-1) : nav('/data')}>‹ {backLabel || '数据'}</button>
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
        <DayForm key={iso + reset} day={day} onSave={save} />
        {sleepDetails && (
          <p className="ep-note">
            入睡 {sleepDetails.bed || '未记录'} · 起床 {sleepDetails.wake || '未记录'}
            {sleepDetails.awake != null ? ` · 夜间清醒 ${sleepDetails.awake} 分钟` : ''}
          </p>
        )}
        <p className="ep-note">只保存改过的项目。清空数字后保存可删除该项，填 0 会保留。</p>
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

      <section className="ep-card" aria-label="记录历史">
        <h2 className="ep-card-title">记录历史</h2>
        {recent.length ? (
          <ul className="ep-list-reset">
            {recent.map(d => (
              <li key={d.d}>
                <button type="button" className="ep-row" onClick={e => { setIso(d.d); e.currentTarget.closest('.ep-page')?.scrollIntoView?.({ block: 'start' }) }} aria-pressed={d.d === iso}>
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
        {history.length > limit && (
          <button type="button" className="ep-btn" onClick={() => setLimit(n => n + 14)}>查看更早的记录</button>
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
