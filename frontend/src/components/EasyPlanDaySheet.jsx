import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { openEasyExercisePicker } from './EasyExercisePicker.jsx'
import { addExerciseToDate, clearDateOverride, clearDatePlan, dateExerciseIds, dayArrangement, plannedRoutines, restDate } from '../lib/easy-plan-date.js'
import { requestMapPick } from '../lib/easy-map-pick.js'
import { nav } from '../lib/nav.js'
import { withDayApart } from '../lib/day-sessions.js'
import { Segmented, Row, Button } from './ui.jsx'
import { exCount, exerciseNameText, fmtDate, todayISO, weekOrder, weekStartOf } from '../lib/format.js'
import { glyphOf } from '../lib/glyphs.js'

// 周计划里点开某一天：安排这一天的训练，或者直接给这一天加动作。
//
// 这一天现在练什么，用的是和「今日」同一个解析（lib/easy-plan-date.js dayArrangement）：
// 日期覆盖优先于星期模板。面板分两层写清楚：
//   · 这一天（日期）：给这一天加动作（只属于这一天）、仅这一天休息、恢复原有安排；
//   · 每周X的固定安排（星期模板）：选一个或多个训练、不排固定训练、复制到另一天。
// 「仅这一天休息」只写这一天的覆盖，星期模板、其它日子和任何历史训练记录都不动。
//
// 「给这一天加动作」用的是和今日训练同一个动作选择器（components/EasyExercisePicker.jsx），
// 器械地图也是同一个入口；选中的动作写进这一天的单独安排（lib/easy-plan-date.js）。
//
// 「复制到另一天」：点一下目标星期，这一周的固定安排（哪几个训练、合在一起还是各练各的）就落到那天，
// 模板本身不动。目标那天原来的安排记在提示里，可以撤销。

const DOW = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']

export default function EasyPlanDaySheet({ day, iso, close }) {
  const S = useStore(s => s.S)
  const update = useStore(s => s.update)
  const toast = useUI(s => s.toast)
  const cur = [].concat(S.week?.[day] || [])
  const routines = plannedRoutines(S)
  const arr = dayArrangement(S, iso)
  const editable = iso >= todayISO()
  const order = weekOrder(weekStartOf(S)).filter(d => d !== day)
  const names = arr.routines.map(r => r.name).join(' + ')
  const hasOverride = arr.override != null

  const toggle = id => update(s => {
    const ids = [].concat(s.week?.[day] || [])
    const next = ids.includes(id) ? ids.filter(x => x !== id) : [...ids, id]
    if (next.length) s.week[day] = next; else delete s.week[day]
  })
  const clearTemplate = () => { update(s => { delete s.week[day] }); close() }
  const rest = () => { restDate(iso); close() }
  const restore = () => {
    if (arr.own) clearDatePlan(iso); else clearDateOverride(iso)
    toast('已恢复这一天的原有安排')
  }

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

  const summary = {
    override: arr.own
      ? `这一天单独安排：${arr.own.name} · ${exCount(arr.own.ex.length)} · ${arr.workSets} 组`
      : `仅这一天练：${names} · ${exCount(arr.exercises)} · ${arr.workSets} 组`,
    template: `按每周${DOW[day]}的固定安排：${names} · ${exCount(arr.exercises)} · ${arr.workSets} 组`,
    queue: `循环计划进行中：这一天练循环里的下一堂${names ? `（${names}）` : ''}`,
    rest: '这一天明确休息（只影响这一天）',
    free: '自由安排，无固定训练',
    broken: `引用失效：这一天的安排指向了已经不存在的计划${names ? `，现在显示 ${names}` : ''}`,
  }[arr.source]

  return (
    <div className="stack">
      <h3>{DOW[day]} · {fmtDate(iso)}</h3>

      <p className="small dim" role="status" data-source={arr.source} data-sets={arr.workSets}>{summary}</p>

      {arr.live && (
        <p className="small dim" role="status">
          有训练正在进行：{arr.live.name}，已记 {arr.live.done} 组。进行中的训练和已记的组不会因为改排程而改变；这里改的是这一天的安排。
        </p>
      )}

      {editable && (
        <div className="sect-b">
          <Row icon="plusCircle" iconTint="var(--green)" title="给这一天加动作" subtitle="常用 · 按肌群 · 器械地图" accessory="chevron" onClick={add} />
          <Row icon="moon" iconTint="var(--grey)" title="仅这一天休息" subtitle="只影响这一天，星期模板不动" accessory={arr.source === 'rest' ? 'check' : 'none'} onClick={rest} />
          {hasOverride && (
            <Row icon="undo" title="恢复原有安排" subtitle={arr.own ? '拿掉这一天的单独安排' : '拿掉这一天的覆盖，回到星期模板'} accessory="chevron" onClick={restore} />
          )}
        </div>
      )}

      <h4 className="sec">每周{DOW[day]}的固定安排（星期模板）</h4>
      {hasOverride && <p className="small dim">这一天有单独的安排，星期模板的改动在这一天不显示。</p>}
      <div className="sect-b">
        {routines.map(r => {
          const on = cur.includes(r.id)
          return (
            <Row key={r.id} icon={glyphOf(r.emoji)} title={r.name} value={exCount(r.ex.length)}
              accessory={on ? 'check' : 'none'} onClick={() => toggle(r.id)} />
          )
        })}
        <Row icon="moon" iconTint="var(--grey)" title="不排固定训练" subtitle="每周这一天自由安排" accessory={!cur.length ? 'check' : 'none'} onClick={clearTemplate} />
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
