import { useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { todayISO, weekOrder, weekStartOf, weekDayOffset, startOfWeek, isoOf, exCount, uid } from '../lib/format.js'
import { queueOf } from '../lib/queue.js'
import { routineSources } from '../lib/session-routines.js'
import { DEFAULT_GLYPH } from '../lib/glyphs.js'
import { plannedRoutines, dayArrangement } from '../lib/easy-plan-date.js'
import { favRoutinesFirst, isFavRoutine } from '../lib/routine-favs.js'
import {
  starterPlanSheet, menuSheet, planHasRoutines,
  exportPlanFile, importPlanFile,
} from '../sheets.jsx'
import { routineFromWorkoutSheet } from '../components/RoutineFromWorkout.jsx'
import EasyPlanDaySheet from '../components/EasyPlanDaySheet.jsx'
import Icon from '../components/Icon.jsx'
import { Section, Row, Button } from '../components/ui.jsx'

// 周计划的正文（周计划这一站）——页头、日期与今日/周计划切换在容器 views/EasyTrainingPage.jsx 里，
// 和今日共用一套。
//
// 只有这一个计划页面：周一到周日七行（「本周计划」），排了训练写训练名、动作数与工作组数，
// 明确休息的那一天写「好好休息」，没有安排的一天写「自由安排」，指向已不存在计划的写「引用失效」；
// 点一天就编辑那一天的训练（components/EasyPlanDaySheet.jsx：选一个或多个训练、仅这一天休息、
// 复制到另一天，或者直接给这一天加动作——加的动作只属于这一天，不改模板、不改其它日子）。
// 下面是「我的计划」（常用模板排在最前面；点开编辑、新建）和两个低频入口（动作库、更多：导入、导出、
// 从过去的训练生成计划）。这里只改安排，不碰训练记录，也不从这里开始训练——今天练什么在训练首页。
//
// 旧版本里的循环计划、多周训练项目、模板文件夹、打印、扫码、周期化计划都不再有入口；它们留下的
// 数据照旧读得出（循环计划进行中时这里如实说明每天练的是循环里的下一堂），训练日程不因此改变。

const CN_DAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']

export function WeekBody() {
  const nav = useNavigate()
  const S = useStore(s => s.S)
  const update = useStore(s => s.update)
  const fileRef = useRef(null)
  const today = todayISO()
  const todayDow = new Date(today + 'T12:00:00').getDay()
  const order = weekOrder(weekStartOf(S))
  // 「我的计划」只列真正的模板：某一天的单独安排（lib/easy-plan-date.js）不是模板。
  const routines = favRoutinesFirst(plannedRoutines(S))
  const idsOf = d => [].concat(S?.week?.[d] || [])
  const daysOf = id => order.filter(d => idsOf(d).includes(id)).map(d => CN_DAYS[d])
  // 只有真的有一轮循环在跑（lib/queue.js 认得出来的队列）才说明；只是选过循环、还没排任何东西的
  // 旧状态并没有改变每天练什么，这里不写。
  const rotation = !!queueOf(S)
  // 这一周里每个星期对应的日期：某一天有单独安排时，那一行显示它。
  const weekStart = startOfWeek(today, weekStartOf(S))
  const isoOfDay = d => { const x = new Date(weekStart); x.setDate(weekStart.getDate() + weekDayOffset(d, weekStartOf(S))); return isoOf(x) }
  const openDay = d => useUI.getState().openSheet(close => <EasyPlanDaySheet day={d} iso={isoOfDay(d)} close={close} />)
  // 七天各自的有效安排：和「今日」用同一个解析（lib/easy-plan-date.js dayArrangement），
  // 日期覆盖优先于星期模板；明确休息只影响那一天，没有安排的一天是自由安排。
  const days = order.map(d => dayArrangement(S, isoOfDay(d), today))
  const weekSets = days.reduce((n, day) => n + day.workSets, 0)
  const subtitleOf = day => {
    const names = day.routines.map(r => r.name).join(' + ')
    if (day.source === 'rest') return '好好休息'
    if (day.source === 'broken') return names ? `引用失效 · 现在显示 ${names}` : '引用失效'
    if (!day.routines.length) return '自由安排'
    const tag = day.source === 'override' ? (day.own ? ' · 单独安排' : ' · 仅这一天') : ''
    return `${names} · ${exCount(day.exercises)} · ${day.workSets} 组${tag}`
  }

  // 新建一个空计划并直接进它的编辑页（自定义计划）。和上游「新建计划」是同一条路。
  const newRoutine = () => {
    const r = { id: uid(), name: '新计划', emoji: DEFAULT_GLYPH, ex: [] }
    update(s => { s.routines.push(r) })
    nav('/plan/r/' + r.id)
  }
  const pickFile = ev => { const f = ev.target.files[0]; ev.target.value = ''; importPlanFile(f) }
  const has = planHasRoutines(S)
  const openMore = () => menuSheet({
    title: '更多',
    items: [
      { icon: 'download', label: '导入计划', sub: '先完整预览，再选新增或替换', onClick: () => fileRef.current?.click() },
      { icon: 'share', label: '导出计划', sub: '只含计划，不含训练记录', disabled: !has, onClick: exportPlanFile },
      { icon: 'history', label: '从过去的训练生成计划', disabled: !routineSources(S.workouts, 1).length, onClick: () => routineFromWorkoutSheet(id => nav('/plan/r/' + id)) },
    ],
  })

  return (
    <>
      {rotation && (
        <p className="small dim" role="status" style={{ margin: '0 4px 14px' }}>
          循环计划进行中：每天练的是循环里的下一堂，下面是固定到某一天的训练。
        </p>
      )}

      <Section title="本周计划" footer={weekSets ? `本周合计 ${weekSets} 组（热身组不计）` : null}>
        {order.map((d, i) => {
          const day = days[i]
          return (
            <Row key={d} data-day={d} data-source={day.source} data-sets={day.workSets} data-own={day.own ? 'true' : undefined} accessory="chevron" onClick={() => openDay(d)}
              title={`${CN_DAYS[d]}${d === todayDow ? ' · 今天' : ''}`}
              subtitle={subtitleOf(day)} />
          )
        })}
      </Section>

      <Section title="我的计划" footer={routines.length ? null : '还没有计划。新建一个，或载入入门计划。'}>
        {routines.map(r => (
          <Row key={r.id} title={<>{isFavRoutine(r) && <Icon name="starFill" className="fav-star" />}{r.name}</>}
            subtitle={[exCount(r.ex?.length || 0), daysOf(r.id).join('、')].filter(Boolean).join(' · ')}
            accessory="chevron" onClick={() => nav('/plan/r/' + r.id)} />
        ))}
      </Section>
      <div className="row" style={{ gap: 8, flexWrap: 'wrap', marginBottom: 22 }}>
        <Button variant="ghost" icon="plus" onClick={newRoutine}>新建计划</Button>
        {/* 入门计划只在还没有任何计划时出现：有计划的人不需要再被推荐一套。 */}
        {!routines.length && <Button variant="ghost" icon="clipboard" onClick={starterPlanSheet}>载入入门计划</Button>}
      </div>

      <Section>
        <Row title="动作库" subtitle="按部位找动作" accessory="chevron" onClick={() => nav('/library')} />
        <Row title="更多" subtitle="导入、导出、从过去的训练生成计划" accessory="chevron" onClick={openMore} />
      </Section>

      <input ref={fileRef} type="file" accept="application/json,.json" onChange={pickFile} hidden />
    </>
  )
}
