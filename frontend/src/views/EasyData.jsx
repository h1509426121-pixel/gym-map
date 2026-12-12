import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { recentLifts, recentWorkouts, trainingOverview } from '../lib/easy-summary.js'
import { exOr } from '../lib/exercises.js'
import { exerciseNameClass, exerciseNameFor } from '../lib/i18n.js'
import { lastBW } from '../lib/history.js'
import { todayISO } from '../lib/format.js'
import { workoutDetailSheet } from '../sheets.jsx'

// 数据 — Easy Pro 三个一级入口之一。
//
// 只放四块：训练概览、近期进步、身体数据、训练历史。详细图表与完整历史在二级页
// （/stats、/history、/measurements），这里不重复它们的内容，只给入口和最近的结果。
// 所有数字都来自 lib/easy-summary.js 的纯函数，读的是 store 里已保存的训练记录。

const dateOf = iso => new Date(iso + 'T12:00:00')
const cnDate = iso => `${dateOf(iso).getMonth() + 1}月${dateOf(iso).getDate()}日`
const num = n => Math.round(Number(n) || 0).toLocaleString('en-US')

export default function EasyData() {
  const nav = useNavigate()
  const S = useStore(s => s.S)
  const today = todayISO()
  const overview = useMemo(() => trainingOverview(S, today), [S, today])
  const workouts = useMemo(() => recentWorkouts(S, 8), [S])
  const lifts = useMemo(() => recentLifts(S, 6), [S])
  const unit = S.unit === 'lb' ? 'lb' : 'kg'
  const bw = lastBW(S)
  const prevBw = (S.bodyweight || []).length > 1 ? S.bodyweight[S.bodyweight.length - 2] : null
  const bwDelta = bw && prevBw ? bw.w - prevBw.w : null
  const byId = useMemo(() => new Map((S.workouts || []).map(w => [w.id, w])), [S.workouts])

  const summary = overview.total
    ? `累计 ${overview.total} 次训练 · 最近一次 ${cnDate(overview.lastDate)}`
    : '还没有训练记录'

  return (
    <div className="ep-page ep-data">
      <header className="ep-page-head">
        <h1 className="ep-page-title">数据</h1>
        <p className="ep-page-summary">{summary}</p>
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
            <button type="button" className="ep-row" onClick={() => nav('/measurements')}>
              <span className="ep-row-label">体重</span>
              <span className="ep-row-value">
                {bw ? `${bw.w} ${unit} · ${cnDate(bw.d)}${bwDelta ? `（${bwDelta > 0 ? '+' : ''}${Math.round(bwDelta * 10) / 10}）` : ''}` : '暂无记录'}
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
            <button type="button" className="ep-row" onClick={() => nav('/history')}>
              <span className="ep-row-label">全部历史</span>
              <span className="ep-row-value">按日期查看</span>
            </button>
          </li>
          <li>
            <button type="button" className="ep-row" onClick={() => nav('/stats')}>
              <span className="ep-row-label">详细图表与趋势</span>
              <span className="ep-row-value">力量、容量、肌群</span>
            </button>
          </li>
        </ul>
      </section>
    </div>
  )
}
