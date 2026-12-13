import { useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { todayISO, weekOrder, weekStartOf, weekDayOffset, startOfWeek, isoOf, exCount, uid } from '../lib/format.js'
import { scheduleModeOf } from '../lib/rotation.js'
import { routineSources } from '../lib/session-routines.js'
import { DEFAULT_GLYPH } from '../lib/glyphs.js'
import { oneOffFor, plannedRoutines } from '../lib/easy-plan-date.js'
import {
  starterPlanSheet, menuSheet, planHasRoutines,
  exportPlanFile, importPlanFile,
} from '../sheets.jsx'
import { routineFromWorkoutSheet } from '../components/RoutineFromWorkout.jsx'
import EasyPlanDaySheet from '../components/EasyPlanDaySheet.jsx'
import { Section, Row, Button } from '../components/ui.jsx'

// 周计划的正文（周计划这一站）——页头、日期与今日/周计划切换在容器 views/EasyTrainingPage.jsx 里，
// 和今日共用一套。
//
// 只回答「这一周每天练什么」：周一到周日七行，点一天就设置那天的计划（components/EasyPlanDaySheet.jsx：
// 选一个或多个计划、设为休息日，或者直接给这一天加动作——加的动作只属于这一天，不改模板、不改其它日子）。
// 下面是「我的计划」（自定义计划：点开编辑、新建）与两个低频入口（动作库、计划工具：导入导出、从过去的
// 训练生成；还没有计划时才有入门计划）。这里只改安排，不碰训练记录；也不再从这里开始训练（今日训练
// 就在训练首页点动作）、不管理循环 / 周期化计划、不打印、不扫码——已有的循环与多周计划照旧按原数据运行。

const CN_DAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']

export function WeekBody() {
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
      { icon: 'download', label: '导入计划', sub: '先完整预览，再选新增或替换', onClick: () => fileRef.current?.click() },
      { icon: 'share', label: '导出计划', sub: '只含计划，不含训练记录', disabled: !has, onClick: exportPlanFile },
      { icon: 'history', label: '从过去的训练生成计划', disabled: !routineSources(S.workouts, 1).length, onClick: () => routineFromWorkoutSheet(id => nav('/plan/r/' + id)) },
      // 入门计划只在还没有任何计划时出现：有了自己的计划就不再摆这个入口。
      ...(routines.length ? [] : [{ icon: 'clipboard', label: '载入入门计划', onClick: starterPlanSheet }]),
    ],
  })

  return (
    <>
      {rotation && (
        <p className="small dim" role="status" style={{ margin: '0 4px 14px' }}>
          循环计划进行中：每天练的是循环里的下一堂，下面是固定到某一天的训练。
        </p>
      )}

      <Section>
        {order.map(d => {
          const own = oneOffFor(S, isoOfDay(d))
          const rs = own ? [own] : routinesOf(d)
          const names = rs.map(r => r.name)
          const count = rs.reduce((n, r) => n + (r.ex?.length || 0), 0)
          return (
            <Row key={d} data-day={d} data-own={own ? 'true' : undefined} accessory="chevron" onClick={() => openDay(d)}
              title={`${CN_DAYS[d]}${d === todayDow ? ' · 今天' : ''}`}
              subtitle={names.length ? `${names.join(' + ')} · ${exCount(count)}${own ? ' · 单独安排' : ''}` : '休息'} />
          )
        })}
      </Section>

      <Section title="我的计划" footer={routines.length ? null : '还没有计划。新建一个，或在「计划工具」里载入入门计划。'}>
        {routines.map(r => (
          <Row key={r.id} title={r.name} subtitle={[exCount(r.ex?.length || 0), daysOf(r.id).join('、')].filter(Boolean).join(' · ')}
            accessory="chevron" onClick={() => nav('/plan/r/' + r.id)} />
        ))}
      </Section>
      <Button variant="ghost" icon="plus" onClick={newRoutine} style={{ marginBottom: 22 }}>新建计划</Button>

      <Section>
        <Row title="动作库" subtitle="按部位找动作" accessory="chevron" onClick={() => nav('/library')} />
        <Row title="计划工具" subtitle={routines.length ? '导入、导出与从过去的训练生成' : '导入、导出与入门计划'} accessory="chevron" onClick={openTools} />
      </Section>

      <input ref={fileRef} type="file" accept="application/json,.json" onChange={pickFile} hidden />
    </>
  )
}
