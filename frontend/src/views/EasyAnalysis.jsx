import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import SpNav from '../components/SpNav.jsx'
import { Section, Row, Button } from '../components/ui.jsx'
import { useStore } from '../store/useStore.js'
import { trainingOverview } from '../lib/easy-summary.js'
import { yearActivity, strengthTrends, personalBests, muscleVolume, muscleBalance } from '../lib/easy-analytics.js'
import { recentSummary, progressHighlights, weekPlan, activitySummary } from '../lib/easy-surface.js'
import { weeklyReport } from '../lib/easy-weekly-report.js'
import EasyWeeklyReport from '../components/EasyWeeklyReport.jsx'
import Heatmap from '../components/Heatmap.jsx'
import { exOr } from '../lib/exercises.js'
import { exerciseNameClass, exerciseNamePlain, t } from '../lib/i18n.js'
import { workoutDay } from '../lib/history.js'
import { todayISO } from '../lib/format.js'
import { cnDate } from '../lib/easy-date.js'
import { workoutDetailSheet, exerciseHistorySheet, calendarSheet, dayOverrideSheet } from '../sheets.jsx'
import { distText, activitySheet } from '../components/ActivitySheet.jsx'

// 训练分析 —— 数据首页「训练分析」入口的二级页。
//
// 训练量、最近进步、周报、年度活动、力量趋势、个人最佳、肌群分布与其它运动都在这里；
// 数据首页只留睡眠、体重与三个入口。所有数字都来自已保存的记录（lib/easy-summary.js、
// lib/easy-analytics.js、lib/easy-surface.js 的纯函数）；更细的图表在 /stats。
//
// 没有记录就是没有：没有数据的卡片只留一句话，没有读数的格子不出现。

const num = n => Math.round(Number(n) || 0).toLocaleString('en-US')
const signed = n => `${n > 0 ? '+' : ''}${Math.round(n * 10) / 10}`

/** 分钟 → 「7 小时 20 分」。 */
const hm = minutes => {
  const total = Math.max(0, Math.round(minutes))
  const h = Math.floor(total / 60), m = total % 60
  return h ? `${h} 小时${m ? ` ${m} 分` : ''}` : `${m} 分`
}

/** 一条估算 1RM 曲线的小折线：只表达走势，具体数字在旁边的文字里。 */
function Sparkline({ points }) {
  const w = 240, h = 36, pad = 3
  const ys = points.map(p => p.y)
  const min = Math.min(...ys), max = Math.max(...ys)
  const span = max - min || 1
  const x = i => pad + (i / Math.max(1, points.length - 1)) * (w - pad * 2)
  const y = v => h - pad - ((v - min) / span) * (h - pad * 2)
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(p.y).toFixed(1)}`).join(' ')
  return (
    <svg className="ep-spark" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden="true">
      <path d={d} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

export default function EasyAnalysis() {
  const nav = useNavigate()
  const S = useStore(s => s.S)
  const update = useStore(s => s.update)
  const today = todayISO()
  const unit = S.unit === 'lb' ? 'lb' : 'kg'
  const overview = useMemo(() => trainingOverview(S, today), [S, today])
  const month = useMemo(() => recentSummary(S, { days: 30, today }), [S, today])
  const progress = useMemo(() => progressHighlights(S, { limit: 3, today }), [S, today])
  const week = useMemo(() => weekPlan(S, { today }), [S, today])
  const lastWeek = useMemo(() => weeklyReport(S, today, false), [S, today])
  const acts = useMemo(() => activitySummary(S, { days: 30, today }), [S, today])
  const year = useMemo(() => yearActivity(S, today), [S, today])
  const trends = useMemo(() => strengthTrends(S, { limit: 3, today }), [S, today])
  const bests = useMemo(() => personalBests(S, { limit: 5, today }), [S, today])
  const muscles = useMemo(() => muscleVolume(S, { days: 30, today }), [S, today])
  const maxSets = Math.max(1, ...muscles.rows.map(r => r.sets))
  const trained = muscles.rows.filter(r => r.sets > 0)
  const balance = muscleBalance(muscles)
  const muscleName = id => muscles.rows.find(r => r.id === id)?.name

  const summary = overview.total
    ? `累计 ${overview.total} 次训练 · 最近一次 ${cnDate(overview.lastDate)}`
    : '还没有训练记录'
  const lastWeekLine = lastWeek.period.sessions
    ? `上周训练 ${lastWeek.period.days} 天，共 ${lastWeek.period.sessions} 次`
    : '上周没有训练记录'

  return (
    <div className="narrow">
      <SpNav title="训练分析" backLabel="数据" backTo="/data" summary={summary} />

      <section className="card" aria-label="训练概览">
        <h2>训练概览 · 近 30 天</h2>
        {month.sessions > 0 ? (
          <>
            <div className="ep-tiles">
              <div className="ep-tile"><strong>{month.days}</strong><span>训练天数</span></div>
              <div className="ep-tile"><strong>{month.sets}</strong><span>完成组数</span></div>
              <div className={'ep-tile' + (String(month.minutes ? hm(month.minutes) : '–').length > 5 ? ' ep-tile-long' : '')}>
                <strong>{month.minutes ? hm(month.minutes) : '–'}</strong><span>训练时长</span>
              </div>
              <div className="ep-tile"><strong>{month.perWeek}</strong><span>平均每周次数</span></div>
            </div>
            <p className="small dim" style={{ marginTop: 10 }}>
              {`${month.sessions} 次训练 · ${month.exercises} 个动作 · 容量 ${num(month.volume)} ${unit}`}
              {month.lastDate && month.lastFocus.length ? ` · 最近一次 ${cnDate(month.lastDate)}：${month.lastFocus.map(f => f.name).join('、')}` : ''}
            </p>
          </>
        ) : (
          <p className="small dim">近 30 天还没有训练记录。</p>
        )}
      </section>
      {week.hasPlan && (
        <Section footer={month.sessions > 0 ? `${lastWeekLine}。` : null}>
          <Row icon="calendar" iconTint="var(--orange)" title="本周计划" subtitle={week.left ? `还差 ${week.left} 次` : '本周计划已完成'} value={`${week.done} / ${week.planned} 次`} />
        </Section>
      )}
      {month.sessions > 0 && !week.hasPlan && <p className="small dim" style={{ margin: '-8px 4px 22px' }}>{lastWeekLine}。</p>}

      <Section title="最近进步" footer={progress.length ? null : '同一个动作练过两次以上、并且最近一次更好，这里会列出来。'}>
        {progress.map(p => {
          const ex = exOr(p.exId)
          return (
            <Row key={p.exId} title={<span className={exerciseNameClass(ex)}>{exerciseNamePlain(ex)}</span>}
              subtitle={`${p.from.w} ${unit} × ${p.from.r} → ${p.to.w} ${unit} × ${p.to.r} · ${cnDate(p.to.d)}`}
              value={<span className="tag" data-tone="done">+{p.delta} {unit}</span>}
              accessory="chevron" onClick={() => exerciseHistorySheet(p.exId)} />
          )
        })}
      </Section>

      <EasyWeeklyReport S={S} today={today} unit={unit} />

      <section className="card" aria-label="年度活动">
        <h2>年度活动</h2>
        <Heatmap
          S={S}
          metric={S.heatmapMetric}
          onMetricChange={metric => update(s => { s.heatmapMetric = metric })}
          onDay={iso => {
            const ws = (S.workouts || []).filter(w => workoutDay(w) === iso)
            if (ws.length === 1) workoutDetailSheet(ws[0])
            else if (ws.length) calendarSheet(iso)
            else dayOverrideSheet(iso)
          }}
        />
        <p className="small dim" style={{ marginTop: 10 }}>
          近一年 {year.sessions} 次训练 · {year.days} 个训练日 · 最长连续 {year.longest} 天
          {year.current > 0 ? ` · 当前连续 ${year.current} 天` : ''}
        </p>
      </section>

      <Section title="力量趋势" footer={trends.length ? null : '同一动作练过两次以上，这里会画出估算最大重量的走势。'}>
        {trends.map(tr => {
          const ex = exOr(tr.exId)
          return (
            <button type="button" className="lrow tap" key={tr.exId} onClick={() => exerciseHistorySheet(tr.exId)}>
              <span className="lrow-m">
                <span className={'lrow-t ' + exerciseNameClass(ex)}>{exerciseNamePlain(ex)}</span>
                <span className="lrow-s">估算最大重量 {tr.last.y} {unit} · {cnDate(tr.last.d)}</span>
              </span>
              <span className="ep-trend-line">
                <Sparkline points={tr.points} />
                {tr.delta != null && (
                  <span className="tag" data-tone={tr.improved ? 'done' : 'warn'}>{signed(tr.delta)}</span>
                )}
              </span>
            </button>
          )
        })}
      </Section>

      <Section title="个人最佳" footer={bests.length ? null : '完成训练后，这里会列出每个动作的历史最佳。'}>
        {bests.map(b => {
          const ex = exOr(b.exId)
          return (
            <Row key={b.exId} title={<span className={exerciseNameClass(ex)}>{exerciseNamePlain(ex)}</span>}
              subtitle={`${b.recent ? '新纪录 · ' : ''}${b.w} ${unit} × ${b.r} · ${cnDate(b.d)}`}
              value={`${b.est} ${unit}`} accessory="chevron" onClick={() => exerciseHistorySheet(b.exId)} />
          )
        })}
      </Section>

      <section className="card" aria-label="肌群训练量">
        <h2>肌群训练量（近 {muscles.days} 天）</h2>
        {trained.length ? (
          <ul className="ep-bars">
            {trained.map(r => (
              <li key={r.id} className="ep-bar-row">
                <span className="ep-bar-label">{r.name}</span>
                <span className="ep-bar-track"><span className="ep-bar-fill" style={{ width: `${Math.round((r.sets / maxSets) * 100)}%` }} /></span>
                <span className="ep-bar-value">{r.sets} 组</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="small dim">近 {muscles.days} 天还没有已完成的正式组。</p>
        )}
        {muscles.neglected.length > 0 && (
          <p className="small dim" style={{ marginTop: 10 }}>上个周期练过、这个周期没练：{muscles.neglected.map(muscleName).join('、')}</p>
        )}
        {(muscles.high.length > 0 || muscles.low.length > 0) && (
          <p className="small dim" style={{ marginTop: 10 }}>
            {muscles.high.length > 0 ? `占比偏高：${muscles.high.map(muscleName).join('、')}` : ''}
            {muscles.high.length > 0 && muscles.low.length > 0 ? '；' : ''}
            {muscles.low.length > 0 ? `占比偏低：${muscles.low.map(muscleName).join('、')}` : ''}
          </p>
        )}
        {balance.kind === 'even' && (
          <p className="small dim" style={{ marginTop: 10 }}>练到的 {balance.trained} 个肌群占比都在 5%–35% 之间，没有明显偏科。</p>
        )}
        {balance.kind === 'thin' && trained.length > 0 && (
          <p className="small dim" style={{ marginTop: 10 }}>近 {muscles.days} 天完成的组数还不够（不到 10 组），暂不判断是否均衡。</p>
        )}
      </section>

      <section className="card" aria-label="其它运动">
        <h2>其它运动（近 {acts.window} 天）</h2>
        {acts.sessions ? (
          <div className="ep-tiles">
            <div className="ep-tile"><strong>{acts.sessions}</strong><span>次数</span></div>
            <div className="ep-tile"><strong>{acts.days}</strong><span>天数</span></div>
            <div className={'ep-tile' + (hm(acts.minutes).length > 5 ? ' ep-tile-long' : '')}><strong>{hm(acts.minutes)}</strong><span>总时长</span></div>
          </div>
        ) : (
          <p className="small dim">近 {acts.window} 天还没有登记其它运动。跑步、骑行、球类、瑜伽都可以记在这里。</p>
        )}
      </section>
      {acts.sessions > 0 && (
        <>
          <Section footer={`在历史里逐天登记的其它运动；它会进入恢复估算，但不增加训练组数。${acts.lastDate ? `最近一次 ${cnDate(acts.lastDate)}：${t(acts.lastSport)}` : ''}`}>
            {acts.rows.map(r => (
              <Row key={r.sport} title={t(r.label)} value={`${r.sessions} 次 · ${hm(r.minutes)}${r.km ? ` · ${distText(S, r.km)}` : ''}`} />
            ))}
          </Section>
        </>
      )}
      <div className="row" style={{ marginBottom: 22 }}>
        <Button variant="tinted" onClick={() => activitySheet({ day: today })}>记录其它运动</Button>
        <Button variant="tinted" onClick={() => nav('/stats')}>详细图表与趋势</Button>
      </div>

      <p className="small dim">组数含热身，训练容量按正式组计算；估算最大重量由重量与次数推算，只在相同动作、相同计重方式之间比较。</p>
    </div>
  )
}
