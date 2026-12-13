import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { todayISO } from '../lib/format.js'
import { cnDate, cnDateWeek, cnDateTime } from '../lib/easy-date.js'
import { recentWorkouts } from '../lib/easy-summary.js'
import { recentSummary, todayHealth, progressHighlights } from '../lib/easy-surface.js'
import { xiaomiSummary } from '../lib/easy-xiaomi.js'
import { weightTrend } from '../lib/weigh-ins.js'
import EasySettingsLink from '../components/EasySettingsLink.jsx'
import Icon from '../components/Icon.jsx'
import { exOr } from '../lib/exercises.js'
import { exerciseNameClass, exerciseNameFor } from '../lib/i18n.js'
import { workoutDetailSheet, exerciseHistorySheet } from '../sheets.jsx'
import { findLegacyTraining, legacyCounts, legacyHasRecords } from '../lib/easy-legacy-device.js'
import { useEasyAccountStatus } from '../lib/easy-account-status.js'

// 数据 — Easy Pro 三个一级入口之一。
//
// 首屏按既定层级排四块：训练概览 → 近期进步 → 身体数据 → 历史记录。
// 更细的分析（训练量、个人最佳、力量趋势、肌群分布、训练日历与周报）在「训练分析」二级页
// （/data/analysis）；账户、云同步、回收站、导入早先版本的数据与备份在设置里。
//
// 只显示真实数据：没有读数就不摆格子，没有记录就只留一句说明和一个入口；同一个入口不摆两次。

/** 分钟 → 「6 小时 10 分」。 */
const hm = minutes => {
  const total = Math.max(0, Math.round(minutes))
  const h = Math.floor(total / 60), m = total % 60
  return h ? `${h} 小时${m ? ` ${m} 分` : ''}` : `${m} 分`
}
/** 容量这类大数字：千分位。 */
const num = n => Math.round(Number(n) || 0).toLocaleString('en-US')

/** 体重折线：横轴按日期，标出最早与最新两个值。只画真实记录。 */
function WeightChart({ points, unit }) {
  const W = 320, H = 132, padX = 12, padY = 22
  const t0 = points[0].t, t1 = points[points.length - 1].t
  const ys = points.map(p => p.y)
  const min = Math.min(...ys), max = Math.max(...ys)
  const span = max - min || 1
  const x = t => padX + (t1 === t0 ? 0.5 : (t - t0) / (t1 - t0)) * (W - padX * 2)
  const y = v => H - padY - ((v - min) / span) * (H - padY * 2)
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${x(p.t).toFixed(1)} ${y(p.y).toFixed(1)}`).join(' ')
  const last = points[points.length - 1]
  return (
    <svg className="ep-weight-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`近 30 天体重趋势，最新 ${last.y} ${unit}（${cnDate(last.d)}）`}>
      {[0.25, 0.5, 0.75].map(f => {
        const gy = padY + f * (H - padY * 2)
        return <line key={f} className="ep-chart-grid" x1={padX} x2={W - padX} y1={gy} y2={gy} />
      })}
      <path className="ep-chart-line" d={d} />
      {points.map(p => <circle key={p.d} className="ep-chart-dot" cx={x(p.t)} cy={y(p.y)} r="2.6" />)}
      <text className="ep-chart-label" x={padX} y={14}>{points[0].y} {unit}</text>
      <text className="ep-chart-label" x={W - padX} y={H - 6} textAnchor="end">{last.y} {unit}</text>
    </svg>
  )
}

export default function EasyData() {
  const nav = useNavigate()
  const S = useStore(s => s.S)
  const today = todayISO()
  const unit = S.unit === 'lb' ? 'lb' : 'kg'
  const xiaomi = useMemo(() => xiaomiSummary(S), [S])
  const health = useMemo(() => todayHealth(S, { today }), [S, today])
  const month = useMemo(() => recentSummary(S, { days: 30, today }), [S, today])
  const progress = useMemo(() => progressHighlights(S, { limit: 3, today }), [S, today])
  const weights = useMemo(() => weightTrend(S, 30), [S.bodyweight, S.bwDaily]) // eslint-disable-line react-hooks/exhaustive-deps
  const recent = useMemo(() => recentWorkouts(S, 3), [S])
  const total = (S.workouts || []).length
  const byId = useMemo(() => new Map((S.workouts || []).map(w => [w.id, w])), [S.workouts])
  // 这台设备上旧版（升级前的界面）留下的记录：只读地找一次，页面只提示、不自动导入。
  const { account, owner } = useEasyAccountStatus()
  const legacy = useMemo(() => findLegacyTraining(undefined, {
    owner, profileId: account?.legacy_profile_id, pending: !!owner && account?.user_id !== owner,
  }).filter(item => legacyHasRecords(item.data)), [account, owner])
  const legacySets = legacy.reduce((n, item) => n + (legacyCounts(item.data)?.sets || 0), 0)

  // 最近睡眠与恢复：只摆真的有的读数；一项都没有就只留一句话。
  const tiles = [
    health.sleep ? { key: 'sleep', label: '睡眠时长', value: hm(health.sleep.minutes), sub: health.sleep.source === 'device' ? '设备记录' : '手动记录' } : null,
    health.sleepScore ? { key: 'score', label: '睡眠评分', value: String(Math.round(health.sleepScore.v)), unit: '/ 100', sub: '设备记录' } : null,
    health.restingHr ? { key: 'hr', label: '静息心率', value: String(health.restingHr.bpm), unit: 'bpm', sub: '设备记录' } : null,
  ].filter(Boolean)
  const sleepDate = health.sleep?.d || health.sleepScore?.d || health.restingHr?.d || null
  const latest = weights.length ? weights[weights.length - 1] : null
  const hasAny = tiles.length > 0 || weights.length > 0 || total > 0
  // 最近一次数据更新时间：有设备同步时刻就用它，没有就用最新一条读数的时刻。
  const stamp = xiaomi.lastSyncAt || xiaomi.readings[0]?.measuredAt || null
  const updated = stamp ? cnDateTime(Date.parse(stamp)) : ''

  return (
    <div className="ep-page ep-data">
      <header className="ep-page-head ep-page-head-row">
        <div>
          <p className="ep-page-date">{cnDateWeek(today)}</p>
          {/* 标题用「数据」：发布闸门 scripts/ci/release-browser.py 按这个名字找这一页。 */}
          <h1 className="ep-page-title">数据</h1>
        </div>
        <EasySettingsLink />
      </header>

      {!hasAny ? (
        <section className="ep-card" aria-label="还没有记录">
          <p className="ep-lead" style={{ marginTop: 0 }}>还没有训练、体重或睡眠记录</p>
          <p className="ep-note" style={{ marginTop: 0 }}>开始第一次训练后，这里会出现你的训练、身体数据与历史。</p>
          {/* 升级到新版后「以前的数据看不到」最常见的原因：旧版记录还在这台设备上（旧版用另一套存储键），新版默认不读。 */}
          {legacySets > 0 && (
            <p className="ep-note" role="status">
              这台设备上有更早版本留下的记录（{legacySets} 组训练），新版默认不显示。
              <button type="button" className="ep-link" onClick={() => nav('/migrate')}>导入更早版本的数据</button>
            </p>
          )}
          <div className="ep-actions" style={{ marginTop: 10 }}>
            <button type="button" className="ep-btn ep-btn-primary" onClick={() => nav('/training')}>去训练</button>
          </div>
        </section>
      ) : (
        <>
          {/* 1. 训练概览 */}
          <section className="ep-card" aria-label="训练概览">
            <div className="ep-card-head">
              <h2 className="ep-card-title">训练概览</h2>
              <span className="ep-period">近 30 天</span>
            </div>
            {month.sessions > 0 ? (
              <>
                <div className="ep-tiles">
                  <div className="ep-tile"><strong>{month.days}</strong><span>训练天数</span></div>
                  <div className="ep-tile"><strong>{month.sets}</strong><span>完成组数</span></div>
                  <div className="ep-tile"><strong>{month.minutes ? hm(month.minutes) : '–'}</strong><span>训练时长</span></div>
                  <div className="ep-tile"><strong>{month.perWeek}</strong><span>平均每周</span></div>
                </div>
                {month.lastDate && month.lastFocus.length > 0 && (
                  <p className="ep-note" style={{ marginTop: 8 }}>最近一次 {cnDate(month.lastDate)}：{month.lastFocus.map(f => f.name).join('、')}</p>
                )}
              </>
            ) : (
              <p className="ep-note" style={{ marginTop: 0 }}>近 30 天还没有训练记录。</p>
            )}
            <button type="button" className="ep-row" onClick={() => nav('/data/analysis')}>
              <span className="ep-row-label">训练分析</span>
              <span className="ep-row-value">训练量 · 个人最佳 · 周报 ›</span>
            </button>
          </section>

          {/* 2. 近期进步 */}
          <section className="ep-card" aria-label="近期进步">
            <h2 className="ep-card-title">近期进步</h2>
            {progress.length ? (
              <ul className="ep-list-reset">
                {progress.map(p => {
                  const ex = exOr(p.exId)
                  return (
                    <li key={p.exId}>
                      <button type="button" className="ep-row" onClick={() => exerciseHistorySheet(p.exId)}>
                        <span className="ep-row-label ep-stack">
                          <span className={exerciseNameClass(ex)}>{exerciseNameFor(ex)}</span>
                          <span className="ep-row-sub">{p.from.w} {unit} × {p.from.r} → {p.to.w} {unit} × {p.to.r} · {cnDate(p.to.d)}</span>
                        </span>
                        <span className="ep-row-value"><span className="ep-badge" data-tone="done">+{p.delta} {unit}</span></span>
                      </button>
                    </li>
                  )
                })}
              </ul>
            ) : (
              <p className="ep-note" style={{ marginTop: 0 }}>同一个动作练过两次以上、并且最近一次更好，这里会列出来。</p>
            )}
          </section>

          {/* 3. 身体数据：睡眠与恢复读数 + 体重趋势 + 设备记录入口 */}
          <section className="ep-card" aria-label="身体数据">
            <div className="ep-card-head">
              <h2 className="ep-card-title">身体数据</h2>
              {sleepDate && <span className="ep-period">{cnDate(sleepDate)}</span>}
            </div>
            {tiles.length > 0 && (
              <div className="ep-metrics">
                {tiles.map(m => (
                  <div className="ep-metric" key={m.key}>
                    <span className="ep-metric-label">{m.label}</span>
                    <strong className="ep-metric-value">{m.value}{m.unit ? <small>{m.unit}</small> : null}</strong>
                    <span className="ep-metric-sub">{m.sub}</span>
                  </div>
                ))}
              </div>
            )}
            {weights.length > 1 ? (
              <>
                <WeightChart points={weights} unit={unit} />
                <p className="ep-note" style={{ marginTop: 4 }}>体重最近一次 {cnDate(latest.d)} · {latest.y} {unit}</p>
              </>
            ) : latest ? (
              <p className="ep-note" style={{ marginTop: 0 }}>
                体重最近一次 {cnDate(latest.d)} · {latest.y} {unit}
                <button type="button" className="ep-link" onClick={() => nav('/measurements')}>再记一次</button>
              </p>
            ) : (
              <p className="ep-note" style={{ marginTop: 0 }}>
                还没有体重和睡眠记录。
                <button type="button" className="ep-link" onClick={() => nav('/measurements')}>记录体重</button>
              </p>
            )}
            <button type="button" className="ep-row" onClick={() => nav('/xiaomi')}>
              <span className="ep-row-label">设备记录</span>
              <span className="ep-row-value">{xiaomi.readings.length ? `最近 ${cnDate(xiaomi.readings[0].d)}` : '还没有读数'} ›</span>
            </button>
          </section>

          {/* 4. 历史记录 */}
          <section className="ep-card" aria-label="历史记录">
            <h2 className="ep-card-title">历史记录</h2>
            {recent.length ? (
              <ul className="ep-list-reset">
                {recent.map(w => (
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
              <p className="ep-note" style={{ marginTop: 0 }}>保存的第一条训练会出现在这里。</p>
            )}
            <button type="button" className="ep-row" onClick={() => nav('/history')}>
              <span className="ep-row-label">全部历史</span>
              <span className="ep-row-value">{total ? `共 ${total} 次` : '按日期查看'} ›</span>
            </button>
          </section>
          {updated && <p className="ep-note ep-updated">{updated}</p>}
        </>
      )}
    </div>
  )
}
