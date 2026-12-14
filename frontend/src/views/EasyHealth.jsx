import { useMemo, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import SpNav from '../components/SpNav.jsx'
import { Section, Row, Button, TextField, openSelectSheet } from '../components/ui.jsx'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { confirmSheet, menuSheet } from '../sheets.jsx'
import { isoOf, todayISO } from '../lib/format.js'
import { SOURCE_LABEL, hm, xiaomiSummary } from '../lib/easy-xiaomi.js'
import {
  HEALTH_FIELDS, HEALTH_GOALS, WATER_STEPS, addWater, dayLine, deleteHealthDay, healthDayOf, healthGoalOf,
  healthHistoryOf, healthLine, readHealthInput, setHealthGoal, setHealthValues,
} from '../lib/easy-health.js'

// 健康与营养 —— 数据下的二级页：一个记录工具。
//
// 首屏只有当天最常记的两项：饮水（快捷加减）和蛋白质。其余营养项在「更多记录」里按需展开，
// 不要求每天把一张统一表单填完。设备已经能自动读到的睡眠、步数与心率直接显示设备读数并标明来源，
// 手填入口收在「补充记录」里。记录本身在状态里（S.healthDays / S.healthGoal，随账户同步），
// 这里只负责看与写；不做任何热量或营养目标计算，也不给医疗建议。
// 个人目标（增肌 / 减脂 / 维持塑形）是一处设置，在「更多」里改，不在每天的记录里选。

const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']
const dateOf = iso => new Date(iso + 'T12:00:00')
const cnDate = iso => `${iso.slice(0, 4) === todayISO().slice(0, 4) ? '' : iso.slice(0, 4) + '年'}${dateOf(iso).getMonth() + 1}月${dateOf(iso).getDate()}日`
const shift = (iso, days) => { const d = dateOf(iso); d.setDate(d.getDate() + days); return isoOf(d) }
const dayName = (iso, today) => `${cnDate(iso)} ${WEEKDAYS[dateOf(iso).getDay()]}${iso === today ? ' · 今天' : ''}`

const FIELD = Object.fromEntries(HEALTH_FIELDS.map(f => [f.id, f]))
// 饮水用加减按钮记；蛋白质在首屏，热量 / 碳水 / 脂肪在「更多记录」，睡眠 / 步数在「补充记录」。
// 都在同一个表单里：只保存改过的项目。
const MAIN_FIELDS = [FIELD.protein]
const MORE_FIELDS = [FIELD.energy, FIELD.carb, FIELD.fat]
const EXTRA_FIELDS = [FIELD.sleep, FIELD.steps]
const FORM_FIELDS = [...MAIN_FIELDS, ...MORE_FIELDS, ...EXTRA_FIELDS]

// 只提交用户编辑过的字段。同步期间其它字段直接展示最新值，同一字段有变化先让用户选择。
function DayForm({ day, onSave, extraOpen, sleepDetails }) {
  const [draft, setDraft] = useState({})
  const [error, setError] = useState('')
  const [more, setMore] = useState(false)
  const [extra, setExtra] = useState(extraOpen)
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
  const field = f => (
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
  )
  return (
    // 不用浏览器自带的气泡：范围错误用下面那一行中文说明，样式与位置和别处一致。
    <form onSubmit={submit} noValidate>
      <div className="measure-form">{MAIN_FIELDS.map(field)}</div>
      <div className="row" style={{ marginTop: 12 }}>
        <Button type="button" variant={more ? 'ghost' : 'tinted'} aria-expanded={more} onClick={() => setMore(v => !v)}>更多记录</Button>
        {more && <Button type="button" variant={extra ? 'ghost' : 'tinted'} aria-expanded={extra} onClick={() => setExtra(v => !v)}>补充记录</Button>}
      </div>
      {more && (
        <>
          <div className="measure-form" style={{ marginTop: 12 }}>{MORE_FIELDS.map(field)}</div>
          {extra && (
            <>
              <p className="small dim" style={{ marginTop: 12 }}>{extraOpen ? '设备读不到这些数字，在这里补记。' : '设备能自动读到这些数字；想另记一份时在这里填。'}</p>
              <div className="measure-form">{EXTRA_FIELDS.map(field)}</div>
              {sleepDetails && (
                <p className="small dim" style={{ marginTop: 10 }}>
                  入睡 {sleepDetails.bed || '未记录'} · 起床 {sleepDetails.wake || '未记录'}
                  {sleepDetails.awake != null ? ` · 夜间清醒 ${sleepDetails.awake} 分钟` : ''}
                </p>
              )}
            </>
          )}
        </>
      )}
      {FORM_FIELDS.filter(conflict).map(f => (
        <div key={f.id} role="alert">
          <p className="small dim">{f.name}有更新，最新记录为{current(f.id) == null ? '空' : current(f.id) + ' ' + f.unit}。</p>
          <div className="row">
            <Button type="button" variant="tinted" onClick={() => setDraft({ ...draft, [f.id]: undefined })}>用最新记录</Button>
            <Button type="button" variant="tinted" onClick={() => setDraft({ ...draft, [f.id]: { ...draft[f.id], base: current(f.id) } })}>保留我的输入</Button>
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
  const xiaomi = useMemo(() => xiaomiSummary(S), [S])
  const history = useMemo(() => healthHistoryOf(S, xiaomi.readings), [S, xiaomi])
  const recent = history.slice(0, limit)
  const line = healthLine(S, iso)
  const water = day?.water ?? null
  const sleepDetails = day?.sleepDetails
  const unit = S.unit === 'lb' ? 'lb' : 'kg'

  // 设备读数：这一天设备读到了什么就显示什么，没有读到的项不显示，也不补零。
  const device = xiaomi.readings.find(r => r.d === iso) || null
  const deviceRows = device ? [
    device.values['xm-sleep-min'] != null && { key: 'sleep', icon: 'moon', title: '睡眠时长', value: hm(device.values['xm-sleep-min']) },
    device.values['xm-steps'] != null && { key: 'steps', icon: 'figureRun', title: '步数', value: `${Math.round(device.values['xm-steps'])} 步` },
    device.values['xm-resting-hr'] != null && { key: 'hr', icon: 'heart', title: '静息心率', value: `${Math.round(device.values['xm-resting-hr'])} bpm` },
  ].filter(Boolean) : []
  // 设备能自动读到睡眠或步数时，手填入口默认收起；一台设备都没有时直接展开。
  const autoRead = xiaomi.readings.some(r => r.values['xm-sleep-min'] != null || r.values['xm-steps'] != null)

  const manualLine = row => {
    const parts = []
    const numbers = dayLine(row.manual)
    if (numbers) parts.push(numbers)
    if (row.typed?.weight != null) parts.push(`体重 ${row.typed.weight} ${unit}`)
    if (row.typed?.bodyFat != null) parts.push(`体脂率 ${row.typed.bodyFat} %`)
    return parts.join(' · ')
  }
  const deviceLine = row => {
    const d = row.device
    if (!d) return ''
    const parts = []
    if (d.weight != null) parts.push(`体重 ${d.weight} ${unit}`)
    if (d.bodyFat != null) parts.push(`体脂率 ${d.bodyFat} %`)
    if (d.sleep != null) parts.push(`睡眠 ${hm(d.sleep)}`)
    if (d.steps != null) parts.push(`步数 ${Math.round(d.steps)} 步`)
    if (d.restingHr != null) parts.push(`静息心率 ${Math.round(d.restingHr)} bpm`)
    return parts.join(' · ')
  }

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
  const pickGoal = type => update(s => { setHealthGoal(s, { ...(goal || {}), type }) })
  const openMore = () => menuSheet({
    title: '更多',
    items: [
      { icon: 'target', label: '个人目标', sub: goal ? HEALTH_GOALS.find(g => g.id === goal.type).name : '还没有选',
        onClick: () => openSelectSheet({ title: '个人目标', value: goal?.type ?? null, options: HEALTH_GOALS.map(g => ({ value: g.id, label: g.name })), onChange: pickGoal }) },
      day && { icon: 'trash', label: '清空这一天的记录', sub: '饮水、睡眠、营养与步数都会清掉', danger: true, onClick: clear },
    ],
  })

  return (
    <div className="narrow">
      <SpNav title="健康与营养" backLabel={backLabel || '数据'} backTo={backLabel ? undefined : '/data'} onBack={backLabel ? () => nav(-1) : undefined}
        summary={line ? line : `${iso === today ? '今天' : cnDate(iso)}还没有手填记录`}
        actions={<Button variant="ghost" size="sm" onClick={openMore}>更多</Button>} />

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

      <section className="card" aria-label="蛋白质与更多记录">
        <h2>蛋白质</h2>
        <DayForm key={iso + reset} day={day} onSave={save} extraOpen={!autoRead} sleepDetails={sleepDetails} />
        <p className="small dim" style={{ marginTop: 10 }}>只保存改过的项目。清空数字后保存可删除该项，填 0 会保留。</p>
      </section>

      {deviceRows.length > 0 && (
        <Section title={`设备读数 · ${SOURCE_LABEL[device.source] || device.device || '设备'}`} footer="设备读到的数字，只读；想另记一份，在「更多记录」的「补充记录」里填。">
          {deviceRows.map(r => <Row key={r.key} icon={r.icon} iconTint="var(--indigo)" title={r.title} value={r.value} />)}
        </Section>
      )}

      <Section title="记录历史" footer={(recent.length ? '' : '记下的第一天会出现在这里。') + '仅供个人参考，不是医疗建议。'}>
        {recent.map(row => (
          <Row key={row.d} title={dayName(row.d, today)} accessory={row.d === iso ? 'check' : 'none'}
            subtitle={<>
              {manualLine(row) && <span className="ep-health-line"><span className="tag">手填</span>{manualLine(row)}</span>}
              {deviceLine(row) && <span className="ep-health-line"><span className="tag" data-tone="done">设备</span>{deviceLine(row)}</span>}
            </>}
            onClick={e => { setIso(row.d); e.currentTarget.closest('.page')?.scrollIntoView?.({ block: 'start' }) }} />
        ))}
      </Section>
      {history.length > limit && (
        <div className="row" style={{ marginBottom: 22 }}>
          <Button variant="tinted" onClick={() => setLimit(n => n + 14)}>查看更早的记录</Button>
        </div>
      )}
    </div>
  )
}
