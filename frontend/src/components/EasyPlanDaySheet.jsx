import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { openEasyExercisePicker } from './EasyExercisePicker.jsx'
import { addExerciseToDate, clearDatePlan, dateExerciseIds, oneOffFor, plannedRoutines } from '../lib/easy-plan-date.js'
import { requestMapPick } from '../lib/easy-map-pick.js'
import { nav } from '../lib/nav.js'
import { withDayApart } from '../lib/day-sessions.js'
import { Segmented, Row, Button } from './ui.jsx'
import { exCount, exerciseNameText, fmtDate, todayISO, weekOrder, weekStartOf } from '../lib/format.js'
import { glyphOf } from '../lib/glyphs.js'
import { effectiveRoutineIds } from '../lib/history.js'

// 周计划里点开某一天：安排这一天的训练，或者直接给这一天加动作。
//
// 「给这一天加动作」用的是和今日训练同一个动作选择器（components/EasyExercisePicker.jsx），
// 器械地图也是同一个入口；选中的动作写进这一天的单独安排（lib/easy-plan-date.js），
// 不会改到模板、其它日子和任何历史记录。
//
// 「复制到另一天」：点一下目标星期，这一天的安排（哪几个训练、合在一起还是各练各的）就落到那天，
// 模板本身不动。目标那天原来的安排记在提示里，可以撤销。

const DOW = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']

export default function EasyPlanDaySheet({ day, iso, close }) {
  const S = useStore(s => s.S)
  const update = useStore(s => s.update)
  const toast = useUI(s => s.toast)
  const cur = [].concat(S.week?.[day] || [])
  const routines = plannedRoutines(S)
  const own = oneOffFor(S, iso)
  const editable = iso >= todayISO()
  const order = weekOrder(weekStartOf(S)).filter(d => d !== day)
  const restOverride = S?.dayPlan?.[iso] === 'rest'
  const effective = restOverride ? [] : effectiveRoutineIds(S, iso, todayISO())

  const toggle = id => update(s => {
    const ids = [].concat(s.week?.[day] || [])
    const next = ids.includes(id) ? ids.filter(x => x !== id) : [...ids, id]
    if (next.length) s.week[day] = next; else delete s.week[day]
    if (s.dayPlan?.[iso] === 'rest') {
      const nextDay = { ...(s.dayPlan || {}) }
      delete nextDay[iso]
      s.dayPlan = nextDay
    }
  })
  const rest = () => { update(s => {
    const nextDay = { ...(s.dayPlan || {}) }
    nextDay[iso] = 'rest'
    s.dayPlan = nextDay
    const one = oneOffFor(s, iso)
    if (one) s.routines = (s.routines || []).filter(r => r.id !== one.id)
  }); close() }
  const clearRest = () => update(s => {
    const nextDay = { ...(s.dayPlan || {}) }
    delete nextDay[iso]
    s.dayPlan = nextDay
  })

  const copyTo = target => {
    const was = [].concat(S.week?.[target] || [])
    const apart = S.weekApart?.[day] === true
    const wasApart = S.weekApart?.[target] === true
    if (was.join() === cur.join() && wasApart === apart) {
      toast(`${DOW[target]}已经是同样的安排`)
      return
    }
    update(s => {
      s.week[target] = [...cur]
      s.weekApart = withDayApart(s.weekApart, target, apart)
    })
    toast(`已复制到${DOW[target]}`, { action: '撤销', onAction: () => update(s => {
      if (was.length) s.week[target] = was; else delete s.week[target]
      s.weekApart = withDayApart(s.weekApart, target, wasApart)
    }) })
  }

  const add = () => {
    const title = `添加到 ${fmtDate(iso)}`
    openEasyExercisePicker({
      title,
      planIds: dateExerciseIds(useStore.getState().S, iso),
      onMap: () => {
        requestMapPick({ title, onPick: id => addExerciseToDate(iso, id) })
        useUI.getState().closeAll()
        nav('/gym-map?pick=1')
      },
      onPick: ex => {
        const ok = addExerciseToDate(iso, ex.id)
        toast(ok ? `已加入 ${fmtDate(iso)}` : `「${exerciseNameText(ex)}」已经在这一天里`)
        return ok
      },
    })
  }

  return (
    <div className="stack">
      <h3>{DOW[day]} · {fmtDate(iso)}</h3>

      {editable && (
        <div className="sect-b">
          <Row icon="plusCircle" iconTint="var(--green)" title="给这一天加动作" subtitle="常用 · 按肌群 · 器械地图" accessory="chevron" onClick={add} />
        </div>
      )}

      {own && (
        <div className="row between" aria-label="这一天的单独安排">
          <p className="small dim">这一天单独安排：{own.name} · {exCount(own.ex.length)}</p>
          <Button variant="ghost" size="sm" onClick={() => { clearDatePlan(iso); toast('已撤销这一天的单独安排') }}>撤销</Button>
        </div>
      )}

      <h4 className="sec">这一天的训练</h4>
      <div className="sect-b">
        {routines.map(r => {
          const on = effective.includes(r.id)
          return (
            <Row key={r.id} icon={glyphOf(r.emoji)} title={r.name} value={exCount(r.ex.length)}
              accessory={on ? 'check' : 'none'} onClick={() => toggle(r.id)} />
          )
        })}
        <Row icon="moon" iconTint="var(--grey)" title="休息" accessory={restOverride ? 'check' : 'none'} onClick={rest} />
        {restOverride && <Button variant="ghost" size="sm" onClick={clearRest}>取消当天休息</Button>}
      </div>

      {/* 同一天两个以上模板：合在一起练，还是各练各的（和上游 dayAssignSheet 同一套数据）。 */}
      {cur.length > 1 && (
        <div className="stack">
          <p className="small dim">这一天有两个以上训练</p>
          <Segmented value={S.weekApart?.[day] === true ? 'apart' : 'together'}
            onChange={v => update(s => { s.weekApart = withDayApart(s.weekApart, day, v === 'apart') })}
            options={[{ value: 'together', label: '合在一起练' }, { value: 'apart', label: '各练各的' }]} />
          <p className="small dim">{S.weekApart?.[day] === true ? '每个训练各是一堂，各自有开始入口。' : '合成一堂，按顺序练完。'}</p>
        </div>
      )}

      {cur.length > 0 && (
        <>
          <h4 className="sec">复制到另一天</h4>
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            {order.map(d => <Button key={d} size="sm" data-copy-to={d} onClick={() => copyTo(d)}>{DOW[d]}</Button>)}
          </div>
        </>
      )}

      <Button variant="primary" onClick={close}>完成</Button>
    </div>
  )
}
