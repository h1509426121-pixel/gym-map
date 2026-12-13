import { useMemo, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import SpNav from '../components/SpNav.jsx'
import { Section, Row, Button, TextField } from '../components/ui.jsx'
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
      <div className="measure-form">
        {FORM_FIELDS.map(f => (
          <label key={f.id} className="measure-field">
            <span>{f.name}（{f.unit}）</span>
            <span className="measure-input">
              <TextField
                className="num" type="number" inputMode="decimal" min="0" max={f.max} step="any"
                value={draft[f.id]?.value ?? current(f.id) ?? ''}
                onChange={e => {
                  const { value, validity } = e.target
                  setDraft({ ...draft, [f.id]: { base: draft[f.id] ? draft[f.id].base : current(f.id), value, invalid: validity.badInput } })
                  setError('')
                }}
              />
            </span>
          </label>
        ))}
      </div>
      {FORM_FIELDS.filter(conflict).map(f => (
        <div key={f.id} role="alert">
          <p className="small dim">{f.name}有更新，最新记录为{current(f.id) == null ? '空' : current(f.id) + ' ' + f.unit}。</p>
          <div className="row">
            <Button variant="tinted" onClick={() => setDraft({ ...draft, [f.id]: undefined })}>用最新记录</Button>
            <Button variant="tinted" onClick={() => setDraft({ ...draft, [f.id]: { ...draft[f.id], base: current(f.id) } })}>保留我的输入</Button>
          </div>
        </div>
      ))}
      {error && <p className="small err" role="alert">{error}</p>}
      <Button variant="primary" type="submit" disabled={!Object.values(draft).some(Boolean) || FORM_FIELDS.some(conflict)} style={{ marginTop: 12 }}>保存这一天的数字</Button>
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
    <div className="narrow">
      <SpNav title="健康记录" backLabel={backLabel || '数据'} backTo={backLabel ? undefined : '/data'} onBack={backLabel ? () => nav(-1) : undefined} summary={line ? line : `${iso === today ? '今天' : cnDate(iso)}还没有记录`} />

      <div className="ep-health-date">
        <Button size="sm" icon="chevronLeft" aria-label="前一天" onClick={() => setIso(shift(iso, -1))} />
        <div className="ep-health-day">
          <strong>{cnDate(iso)}</strong>
          <span>{WEEKDAYS[dateOf(iso).getDay()]}{iso === today ? ' · 今天' : ''}</span>
        </div>
        <Button size="sm" icon="chevronRight" aria-label="后一天" onClick={() => setIso(shift(iso, 1))} disabled={iso >= today} />
      </div>
      {iso !== today && (
        <p className="ep-health-today"><Button variant="ghost" size="sm" onClick={() => setIso(today)}>回到今天</Button></p>
      )}

      <section className="card" aria-label="饮水">
        <h2>饮水</h2>
        <div className="ep-health-water-count">
          {water != null ? water : '未记录'}{water != null && <small>ml</small>}
        </div>
        <div className="row" style={{ marginTop: 12 }}>
          {WATER_STEPS.map(ml => (
            <Button key={ml} variant="tinted" onClick={() => update(s => { addWater(s, iso, ml) })}>＋{ml}</Button>
          ))}
          <Button variant="tinted" onClick={() => update(s => { addWater(s, iso, -WATER_STEPS[0]) })} disabled={water == null}>−{WATER_STEPS[0]}</Button>
        </div>
      </section>

      <section className="card" aria-label="睡眠与营养">
        <h2>睡眠与营养</h2>
        <DayForm key={iso + reset} day={day} onSave={save} />
        {sleepDetails && (
          <p className="small dim" style={{ marginTop: 10 }}>
            入睡 {sleepDetails.bed || '未记录'} · 起床 {sleepDetails.wake || '未记录'}
            {sleepDetails.awake != null ? ` · 夜间清醒 ${sleepDetails.awake} 分钟` : ''}
          </p>
        )}
        <p className="small dim" style={{ marginTop: 10 }}>只保存改过的项目。清空数字后保存可删除该项，填 0 会保留。</p>
      </section>

      <section className="card" aria-label="身体目标">
        <h2>身体目标</h2>
        <p className="small dim">{goal ? '当前：' + HEALTH_GOALS.find(g => g.id === goal.type).name : '还没有选'}</p>
        <div className="chips fit" role="group" aria-label="身体目标">
          {HEALTH_GOALS.map(g => (
            <button
              key={g.id} type="button" className={'chip' + (goal?.type === g.id ? ' on' : '')}
              aria-pressed={goal?.type === g.id}
              onClick={() => update(s => { setHealthGoal(s, { ...(goal || {}), type: g.id }) })}
            >{g.name}</button>
          ))}
        </div>
      </section>

      <Section title="记录历史" footer={(recent.length ? '' : '记下的第一天会出现在这里。') + '仅供个人参考，不是医疗建议。'}>
        {recent.map(d => (
          <Row key={d.d} title={dayName(d.d, today)} subtitle={healthLine(S, d.d)} accessory={d.d === iso ? 'check' : 'none'}
            onClick={e => { setIso(d.d); e.currentTarget.closest('.page')?.scrollIntoView?.({ block: 'start' }) }} />
        ))}
      </Section>
      {(history.length > limit || day) && (
        <div className="row" style={{ marginBottom: 22 }}>
          {history.length > limit && <Button variant="tinted" onClick={() => setLimit(n => n + 14)}>查看更早的记录</Button>}
          {day && <Button variant="danger" onClick={clear}>清空这一天</Button>}
        </div>
      )}
    </div>
  )
}
