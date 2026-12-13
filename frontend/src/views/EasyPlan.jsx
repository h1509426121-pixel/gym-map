import { useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { todayISO, weekOrder, weekStartOf, weekDayOffset, startOfWeek, isoOf, exCount, uid } from '../lib/format.js'
import { cnDateWeek } from '../lib/easy-date.js'
import { scheduleModeOf } from '../lib/rotation.js'
import { routineSources } from '../lib/session-routines.js'
import { DEFAULT_GLYPH } from '../lib/glyphs.js'
import { oneOffFor, plannedRoutines } from '../lib/easy-plan-date.js'
import {
  starterPlanSheet, menuSheet, planHasRoutines,
  exportPlanFile, printWholePlan, importPlanFile,
} from '../sheets.jsx'
import { startPickerSheet } from '../components/StartSheets.jsx'
import { routineFromWorkoutSheet } from '../components/RoutineFromWorkout.jsx'
import EasyPlanDaySheet from '../components/EasyPlanDaySheet.jsx'
import EasySettingsLink from '../components/EasySettingsLink.jsx'
import EasyTrainingSwitch from '../components/EasyTrainingSwitch.jsx'
import Icon from '../components/Icon.jsx'

// 周计划 — 训练入口的第二个站点（今日 ↔ 周计划），和训练首页同一套 .ep-page 骨架：
// 日期、标题、设置入口、切换栏，下面是平铺的列表。
//
// 只回答「这一周每天练什么」：周一到周日七行，点一天就设置那天的计划（components/EasyPlanDaySheet.jsx：
// 选一个或多个计划、设为休息日，或者直接给这一天加动作——加的动作只属于这一天，不改模板、不改其它日子）。
// 下面是「我的计划」（自定义计划：点开编辑、新建）与两个低频入口（动作库、计划工具：导入导出、打印、
// 扫码、入门计划、从过去的训练、周期化计划）。这里只改安排，不碰训练记录；循环计划（上游的轮换）
// 只在「管理循环」里编辑。
// 多个计划，或者设为休息日）。下面是「我的计划」（自定义计划：点开编辑、新建）与两个低频入口
// （动作库、计划工具：导入导出、打印、扫码、入门计划、从过去的训练、周期化计划）。
// 这里只改安排，不碰训练记录；循环计划（上游的轮换）只在「管理循环」里编辑。

const CN_DAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']

export default function EasyPlan() {
  const nav = useNavigate()
  const S = useStore(s => s.S)
  const update = useStore(s => s.update)
  const fileRef = useRef(null)
  const today = todayISO()
  const todayDow = new Date(today + 'T12:00:00').getDay()
  const order = weekOrder(weekStartOf(S))
  const all = Array.isArray(S?.routines) ? S.routines : []
  // 「我的计划」只列真正的模板：某一天的单独安排（lib/easy-plan-date.js）不是模板。
  const routines = plannedRoutines(S)
  const idsOf = d => [].concat(S?.week?.[d] || [])
  const routinesOf = d => idsOf(d).map(id => all.find(r => r.id === id)).filter(Boolean)
  const daysOf = id => order.filter(d => idsOf(d).includes(id)).map(d => CN_DAYS[d])
  const rotation = scheduleModeOf(S) === 'rotation'
  // 这一周里每个星期对应的日期：某一天有单独安排时，那一行显示它。
  const weekStart = startOfWeek(today, weekStartOf(S))
  const isoOfDay = d => { const x = new Date(weekStart); x.setDate(weekStart.getDate() + weekDayOffset(d, weekStartOf(S))); return isoOf(x) }
  const openDay = d => useUI.getState().openSheet(close => <EasyPlanDaySheet day={d} iso={isoOfDay(d)} close={close} />)

  // 新建一个空计划并直接进它的编辑页（自定义计划）。和上游「新建计划」是同一条路。
  const newRoutine = () => {
    const r = { id: uid(), name: '新计划', emoji: DEFAULT_GLYPH, ex: [] }
    update(s => { s.routines.push(r) })
    nav('/plan/r/' + r.id)
  }
  const pickFile = ev => { const f = ev.target.files[0]; ev.target.value = ''; importPlanFile(f) }
  const has = planHasRoutines(S)
  const openTools = () => menuSheet({
    title: '计划工具',
    items: [
      { icon: 'play', label: '开始训练', sub: '从计划里挑一堂现在练', onClick: () => startPickerSheet() },
      { icon: 'download', label: '导入计划', sub: '先完整预览，再选新增或替换', onClick: () => fileRef.current?.click() },
      { icon: 'share', label: '导出计划', sub: '只含计划，不含训练记录', disabled: !has, onClick: exportPlanFile },
      { icon: 'note', label: '打印 / 保存为 PDF', disabled: !has, onClick: printWholePlan },
      { icon: 'qr', label: '扫码导入', onClick: () => import('../components/ScanCode.jsx').then(m => m.scanQrCode()) },
      { icon: 'clipboard', label: '载入入门计划', onClick: starterPlanSheet },
      { icon: 'history', label: '从过去的训练生成计划', disabled: !routineSources(S.workouts, 1).length, onClick: () => routineFromWorkoutSheet(id => nav('/plan/r/' + id)) },
      { icon: 'calendar', label: '周期化计划', sub: '把计划排成几周一个循环', onClick: () => nav('/plan/programmes') },
    ],
  })

  return (
    <div className="ep-page ep-plan">
      <header className="ep-page-head ep-page-head-row">
        <div>
          <p className="ep-page-date">{cnDateWeek(today)}</p>
          <h1 className="ep-page-title">周计划</h1>
        </div>
        <div className="ep-head-actions">
          <EasySettingsLink />
        </div>
      </header>

      <EasyTrainingSwitch active="week" />

      {rotation && (
        <p className="ep-note ep-plan-loop" role="status">
          循环计划进行中：每天练的是循环里的下一堂，下面是固定到某一天的训练。
          <button type="button" className="ep-link" onClick={() => nav('/plan/loop')}>管理循环</button>
        </p>
      )}

      <ul className="ep-list-reset ep-week-days" aria-label="每周安排">
        {order.map(d => {
          const own = oneOffFor(S, isoOfDay(d))
          const rs = own ? [own] : routinesOf(d)
          const names = rs.map(r => r.name)
          const count = rs.reduce((n, r) => n + (r.ex?.length || 0), 0)
          return (
            <li key={d}>
              <button type="button" className="ep-row" data-day={d} data-own={own ? 'true' : undefined} onClick={() => openDay(d)}>
                <span className="ep-row-label ep-stack">
                  <span>{CN_DAYS[d]}{d === todayDow ? ' · 今天' : ''}</span>
                  <span className="ep-row-sub">
                    {names.length ? `${names.join(' + ')} · ${exCount(count)}${own ? ' · 单独安排' : ''}` : '休息'}
                  </span>
                </span>
                <span className="ep-chevron" aria-hidden="true"><Icon name="chevronRight" /></span>
              </button>
            </li>
          )
        })}
      </ul>

      <section className="ep-plan-routines" aria-label="我的计划">
        <h2 className="ep-panel-title">我的计划</h2>
        {routines.length ? (
          <ul className="ep-list-reset">
            {routines.map(r => (
              <li key={r.id}>
                <button type="button" className="ep-row" onClick={() => nav('/plan/r/' + r.id)}>
                  <span className="ep-row-label ep-stack">
                    <span>{r.name}</span>
                    <span className="ep-row-sub">{[exCount(r.ex?.length || 0), daysOf(r.id).join('、')].filter(Boolean).join(' · ')}</span>
                  </span>
                  <span className="ep-chevron" aria-hidden="true"><Icon name="chevronRight" /></span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="ep-note ep-plan-empty">还没有计划。新建一个，或在「计划工具」里载入入门计划。</p>
        )}
        <button type="button" className="ep-add-link" onClick={newRoutine}><Icon name="plus" />新建计划</button>
      </section>

      <ul className="ep-list-reset ep-entries">
        <li>
          <button type="button" className="ep-row" onClick={() => nav('/library')}>
            <span className="ep-row-label ep-stack">
              <span>动作库</span>
              <span className="ep-row-sub">按部位找动作</span>
            </span>
            <span className="ep-chevron" aria-hidden="true"><Icon name="chevronRight" /></span>
          </button>
        </li>
        <li>
          <button type="button" className="ep-row" onClick={openTools}>
            <span className="ep-row-label ep-stack">
              <span>计划工具</span>
              <span className="ep-row-sub">导入、导出、打印、扫码与入门计划</span>
            </span>
            <span className="ep-chevron" aria-hidden="true"><Icon name="chevronRight" /></span>
          </button>
        </li>
      </ul>

      <input ref={fileRef} type="file" accept="application/json,.json" onChange={pickFile} hidden />
    </div>
  )
}
