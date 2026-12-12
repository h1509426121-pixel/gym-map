import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { recentLifts, recentWorkouts, trainingOverview } from '../lib/easy-summary.js'
import { yearActivity, strengthTrends, personalBests, muscleVolume } from '../lib/easy-analytics.js'
import { xiaomiSummary } from '../lib/easy-xiaomi.js'
import { healthLine } from '../lib/easy-health.js'
import { recoverableOf } from '../lib/easy-recover.js'
import EasySettingsLink from '../components/EasySettingsLink.jsx'
import { exOr } from '../lib/exercises.js'
import { exerciseNameClass, exerciseNameFor } from '../lib/i18n.js'
import { lastBW, workoutDay } from '../lib/history.js'
import { todayISO } from '../lib/format.js'
import { workoutDetailSheet, exerciseHistorySheet, calendarSheet, dayOverrideSheet } from '../sheets.jsx'
import Heatmap from '../components/Heatmap.jsx'

// 数据 — Easy Pro 三个一级入口之一。
//
// 只放真实可用的分析，不做入口堆砌：训练概览、年度活动（热力图）、力量趋势、个人最佳、
// 肌群训练量、近期进步、身体数据、训练历史。所有数字都来自已保存的训练记录
// （lib/easy-summary.js 与 lib/easy-analytics.js 的纯函数）；上游更细的图表仍在 /stats。

const dateOf = iso => new Date(iso + 'T12:00:00')
const cnDate = iso => `${dateOf(iso).getMonth() + 1}月${dateOf(iso).getDate()}日`
const num = n => Math.round(Number(n) || 0).toLocaleString('en-US')
const signed = n => `${n > 0 ? '+' : ''}${Math.round(n * 10) / 10}`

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

export default function EasyData() {
  const nav = useNavigate()
  const S = useStore(s => s.S)
  const update = useStore(s => s.update)
  const today = todayISO()
  const overview = useMemo(() => trainingOverview(S, today), [S, today])
  const workouts = useMemo(() => recentWorkouts(S, 8), [S])
  const lifts = useMemo(() => recentLifts(S, 6), [S])
  const year = useMemo(() => yearActivity(S, today), [S, today])
  const trends = useMemo(() => strengthTrends(S, { limit: 3, today }), [S, today])
  const bests = useMemo(() => personalBests(S, { limit: 5, today }), [S, today])
  const muscles = useMemo(() => muscleVolume(S, { days: 30, today }), [S, today])
  const xiaomi = useMemo(() => xiaomiSummary(S), [S])
  const pending = useMemo(() => { const r = recoverableOf(S); return r.trash.length + r.conflicts.length }, [S])
  const unit = S.unit === 'lb' ? 'lb' : 'kg'
  const bw = lastBW(S)
  const prevBw = (S.bodyweight || []).length > 1 ? S.bodyweight[S.bodyweight.length - 2] : null
  const bwDelta = bw && prevBw ? bw.w - prevBw.w : null
  const byId = useMemo(() => new Map((S.workouts || []).map(w => [w.id, w])), [S.workouts])
  const maxSets = Math.max(1, ...muscles.rows.map(r => r.sets))
  const trained = muscles.rows.filter(r => r.sets > 0)

  const summary = overview.total
    ? `累计 ${overview.total} 次训练 · 最近一次 ${cnDate(overview.lastDate)}`
    : '还没有训练记录'

  return (
    <div className="ep-page ep-data">
      <header className="ep-page-head ep-page-head-row">
        <div>
          <h1 className="ep-page-title">数据</h1>
          <p className="ep-page-summary">{summary}</p>
        </div>
        <EasySettingsLink />
      </header>

      <section className="ep-card" aria-label="训练概览">
        <h2 className="ep-card-title">训练概览</h2>
        <div className="ep-tiles">
          <div className="ep-tile"><strong>{overview.weekSessions}</strong><span>本周训练</span></div>
          <div className="ep-tile"><strong>{overview.monthSessions}</strong><span>近 30 天</span></div>
          <div className="ep-tile"><strong>{num(overview.monthVolume)}</strong><span>近 30 天容量（{unit}）</span></div>
          <div className="ep-tile"><strong>{overview.total}</strong><span>累计次数</span></div>
        </div>
        <p className="ep-note">容量只统计已完成的正式组，不含热身与未完成的组。</p>
      </section>

      <section className="ep-card" aria-label="年度活动">
        <h2 className="ep-card-title">年度活动</h2>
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
        <p className="ep-note">
          近一年 {year.sessions} 次训练 · {year.days} 个训练日 · 最长连续 {year.longest} 天
          {year.current > 0 ? ` · 当前连续 ${year.current} 天` : ''}
        </p>
      </section>

      <section className="ep-card" aria-label="力量趋势">
        <h2 className="ep-card-title">力量趋势</h2>
        {trends.length ? (
          <ul className="ep-list-reset">
            {trends.map(t => {
              const ex = exOr(t.exId)
              return (
                <li key={t.exId}>
                  <button type="button" className="ep-row ep-trend" onClick={() => exerciseHistorySheet(t.exId)}>
                    <span className="ep-row-label ep-stack">
                      <span className={exerciseNameClass(ex)}>{exerciseNameFor(ex)}</span>
                      <span className="ep-row-sub">估算 1RM {t.last.y} {unit} · {cnDate(t.last.d)}</span>
                    </span>
                    <span className="ep-trend-line">
                      <Sparkline points={t.points} />
                      {t.delta != null && (
                        <span className="ep-badge" data-tone={t.improved ? 'done' : 'warn'}>{signed(t.delta)}</span>
                      )}
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        ) : (
          <p className="ep-note">同一动作练过两次以上，这里会画出估算 1RM 的走势。</p>
        )}
        <p className="ep-note">估算 1RM 由重量与次数推算，只在相同动作、相同计重方式之间比较。</p>
      </section>

      <section className="ep-card" aria-label="个人最佳">
        <h2 className="ep-card-title">个人最佳</h2>
        {bests.length ? (
          <ul className="ep-list-reset">
            {bests.map(b => {
              const ex = exOr(b.exId)
              return (
                <li key={b.exId}>
                  <button type="button" className="ep-row" onClick={() => exerciseHistorySheet(b.exId)}>
                    <span className="ep-row-label ep-stack">
                      <span className={exerciseNameClass(ex)}>{exerciseNameFor(ex)}</span>
                      <span className="ep-row-sub">{b.w} {unit} × {b.r} · {cnDate(b.d)}</span>
                    </span>
                    <span className="ep-row-value">
                      {b.recent ? <span className="ep-badge" data-tone="done">新纪录</span> : null} {b.est} {unit}
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        ) : (
          <p className="ep-note">完成训练后，这里会列出每个动作的历史最佳。</p>
        )}
      </section>

      <section className="ep-card" aria-label="肌群训练量">
        <h2 className="ep-card-title">肌群训练量（近 {muscles.days} 天）</h2>
        {trained.length ? (
          <ul className="ep-list-reset ep-bars">
            {trained.map(r => (
              <li key={r.id} className="ep-bar-row">
                <span className="ep-bar-label">{r.name}</span>
                <span className="ep-bar-track"><span className="ep-bar-fill" style={{ width: `${Math.round((r.sets / maxSets) * 100)}%` }} /></span>
                <span className="ep-bar-value">{r.sets} 组</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="ep-note">近 {muscles.days} 天还没有已完成的正式组。</p>
        )}
        {muscles.neglected.length > 0 && (
          <p className="ep-note">上个周期练过、这个周期没练：{muscles.neglected.map(id => muscles.rows.find(r => r.id === id)?.name).join('、')}</p>
        )}
        {muscles.high.length > 0 && (
          <p className="ep-note">占比偏高：{muscles.high.map(id => muscles.rows.find(r => r.id === id)?.name).join('、')}；偏低：{muscles.low.map(id => muscles.rows.find(r => r.id === id)?.name).join('、') || '无'}</p>
        )}
        <p className="ep-note">只统计已完成的正式组；肌群按动作的主要与辅助肌群折算。</p>
      </section>

      <section className="ep-card" aria-label="近期进步">
        <h2 className="ep-card-title">近期进步</h2>
        {lifts.length ? (
          <ul className="ep-list-reset">
            {lifts.map(l => {
              const ex = exOr(l.exId)
              return (
                <li key={l.exId}>
                  <div className="ep-row ep-row-static">
                    <span className="ep-row-label ep-stack">
                      <span className={exerciseNameClass(ex)}>{exerciseNameFor(ex)}</span>
                      <span className="ep-row-sub">{cnDate(l.date)} · {l.best.w} {unit} × {l.best.r} · 估算 1RM {l.best.est} {unit}</span>
                    </span>
                    <span className="ep-row-value">
                      {l.improved === null
                        ? <span className="ep-badge">首次记录</span>
                        : l.improved
                          ? <span className="ep-badge" data-tone="done">进步</span>
                          : <span className="ep-badge" data-tone="warn">回落</span>}
                    </span>
                  </div>
                </li>
              )
            })}
          </ul>
        ) : (
          <p className="ep-note">完成训练后，这里会对比同一动作最近两次的最佳组。</p>
        )}
      </section>

      <section className="ep-card" aria-label="身体数据">
        <h2 className="ep-card-title">身体数据</h2>
        <ul className="ep-list-reset">
          <li>
            <button type="button" className="ep-row" onClick={() => nav('/measurements?from=data')}>
              <span className="ep-row-label">体重</span>
              <span className="ep-row-value">
                {bw ? `${bw.w} ${unit} · ${cnDate(bw.d)}${bwDelta ? `（${bwDelta > 0 ? '+' : ''}${Math.round(bwDelta * 10) / 10}）` : ''}` : '暂无记录'}
              </span>
            </button>
          </li>
          <li>
            <button type="button" className="ep-row" onClick={() => nav('/xiaomi')}>
              <span className="ep-row-label">小米健康</span>
              <span className="ep-row-value">
                {xiaomi.readings.length ? `${xiaomi.devices.length} 台设备 · 最近 ${cnDate(xiaomi.readings[0].d)}` : '手环 / 体脂秤'}
              </span>
            </button>
          </li>
          <li>
            <button type="button" className="ep-row" onClick={() => nav('/health')}>
              <span className="ep-row-label ep-stack">
                <span>健康记录</span>
                <span className="ep-row-sub">{healthLine(S, today) || '饮水 · 睡眠 · 营养'}</span>
              </span>
            </button>
          </li>
        </ul>
      </section>

      <section className="ep-card" aria-label="训练历史">
        <h2 className="ep-card-title">训练历史</h2>
        {workouts.length ? (
          <ul className="ep-list-reset">
            {workouts.map(w => (
              <li key={w.id}>
                <button type="button" className="ep-row" onClick={() => { const full = byId.get(w.id); if (full) workoutDetailSheet(full) }}>
                  <span className="ep-row-label ep-stack">
                    {w.name || '训练'}
                    <span className="ep-row-sub">{cnDate(w.d)} · {w.exercises} 个动作 · {w.sets} 组完成</span>
                  </span>
                  <span className="ep-row-value">{num(w.volume)} {unit}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="ep-note">保存的第一条训练会出现在这里。</p>
        )}
        <ul className="ep-list-reset">
          <li>
            <button type="button" className="ep-row" onClick={() => nav('/history?from=data')}>
              <span className="ep-row-label">全部历史</span>
              <span className="ep-row-value">按日期查看</span>
            </button>
          </li>
          <li>
            <button type="button" className="ep-row" onClick={() => nav('/stats?from=data')}>
              <span className="ep-row-label">详细图表与趋势</span>
              <span className="ep-row-value">力量、容量、肌群</span>
            </button>
          </li>
          <li>
            <button type="button" className="ep-row" onClick={() => nav('/recover')}>
              <span className="ep-row-label">回收站与冲突版本</span>
              <span className="ep-row-value">{pending ? `${pending} 条待处理` : '暂无'}</span>
            </button>
          </li>
          <li>
            <button type="button" className="ep-row" onClick={() => nav('/migrate')}>
              <span className="ep-row-label">导入旧版数据</span>
              <span className="ep-row-value">备份文件</span>
            </button>
          </li>
        </ul>
      </section>
    </div>
  )
}
