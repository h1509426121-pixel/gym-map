import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { openEasyExercisePicker } from './EasyExercisePicker.jsx'
import { addExerciseToDate, clearDatePlan, dateExerciseIds, oneOffFor, plannedRoutines } from '../lib/easy-plan-date.js'
import { muscleNamesOfEntries } from '../lib/easy-exercise-links.js'
import { requestMapPick } from '../lib/easy-map-pick.js'
import { nav } from '../lib/nav.js'
import { withDayApart } from '../lib/day-sessions.js'
import { Segmented } from './ui.jsx'
import { exCount, exerciseNameText, fmtDate, todayISO } from '../lib/format.js'
import { glyphOf } from '../lib/glyphs.js'
import Icon from './Icon.jsx'

// 周计划里点开某一天：安排这一天的训练，或者直接给这一天加动作。
//
// 「给这一天加动作」用的是和今日训练同一个动作选择器（components/EasyExercisePicker.jsx），
// 器械地图也是同一个入口；选中的动作写进这一天的单独安排（lib/easy-plan-date.js），
// 不会改到模板、其它日子和任何历史记录。

const DOW = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']

export default function EasyPlanDaySheet({ day, iso, close }) {
  const S = useStore(s => s.S)
  const update = useStore(s => s.update)
  const toast = useUI(s => s.toast)
  const cur = [].concat(S.week?.[day] || [])
  const routines = plannedRoutines(S)
  const own = oneOffFor(S, iso)
  const editable = iso >= todayISO()

  const toggle = id => update(s => {
    const ids = [].concat(s.week?.[day] || [])
    const next = ids.includes(id) ? ids.filter(x => x !== id) : [...ids, id]
    if (next.length) s.week[day] = next; else delete s.week[day]
  })
  const rest = () => { update(s => { delete s.week[day] }); close() }

  const add = () => {
    const title = `添加到 ${fmtDate(iso)}`
    openEasyExercisePicker({
      title,
      planIds: dateExerciseIds(useStore.getState().S, iso),
      onMap: () => {
        requestMapPick({ title, backTo: '/plan', onPick: id => addExerciseToDate(iso, id) })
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
    <div className="ep-day-sheet">
      <h3 className="ep-picker-title">{DOW[day]} · {fmtDate(iso)}</h3>

      {editable && (
        <button type="button" className="ep-row ep-day-add" onClick={add}>
          <span className="ep-row-label"><Icon name="plus" />给这一天加动作</span>
          <span className="ep-row-value">常用 · 按肌群 · 器械地图</span>
        </button>
      )}

      {own && (
        <section className="ep-day-own" aria-label="这一天的单独安排">
          <p className="ep-note" style={{ marginTop: 0 }}>这一天单独安排：{own.name} · {exCount(own.ex.length)}</p>
          <button type="button" className="ep-link" onClick={() => { clearDatePlan(iso); toast('已撤销这一天的单独安排') }}>撤销</button>
        </section>
      )}

      <h4 className="ep-picker-fhead">这一天的训练</h4>
      <ul className="ep-list-reset ep-day-routines">
        {routines.map(r => {
          const on = cur.includes(r.id)
          return (
            <li key={r.id}>
              <button type="button" className="ep-row" aria-pressed={on} onClick={() => toggle(r.id)}>
                <span className="ep-plan-ic" aria-hidden="true"><Icon name={glyphOf(r.emoji)} /></span>
                <span className="ep-row-label ep-stack">
                  <span>{r.name}</span>
                  <span className="ep-row-sub">{[exCount(r.ex.length), muscleNamesOfEntries(r.ex).join(' · ')].filter(Boolean).join(' · ')}</span>
                </span>
                {on && <span className="ep-day-on" aria-hidden="true"><Icon name="check" /></span>}
              </button>
            </li>
          )
        })}
        <li>
          <button type="button" className="ep-row" aria-pressed={!cur.length} onClick={rest}>
            <span className="ep-plan-ic rest" aria-hidden="true"><Icon name="moon" /></span>
            <span className="ep-plan-name">休息</span>
            {!cur.length && <span className="ep-day-on" aria-hidden="true"><Icon name="check" /></span>}
          </button>
        </li>
      </ul>

      {/* 同一天两个以上模板：合在一起练，还是各练各的（和上游 dayAssignSheet 同一套数据）。 */}
      {cur.length > 1 && (
        <div className="ep-day-apart">
          <p className="ep-note" style={{ marginTop: 0 }}>这一天有两个以上训练</p>
          <Segmented value={S.weekApart?.[day] === true ? 'apart' : 'together'}
            onChange={v => update(s => { s.weekApart = withDayApart(s.weekApart, day, v === 'apart') })}
            options={[{ value: 'together', label: '合在一起练' }, { value: 'apart', label: '各练各的' }]} />
          <p className="ep-note">{S.weekApart?.[day] === true ? '每个训练各是一堂，各自有开始入口。' : '合成一堂，按顺序练完。'}</p>
        </div>
      )}

      <div className="ep-actions">
        <button type="button" className="ep-btn ep-btn-primary" onClick={close}>完成</button>
      </div>
    </div>
  )
}
