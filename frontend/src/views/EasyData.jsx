import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { recentWorkouts, trainingOverview } from '../lib/easy-summary.js'
import { todayHealth } from '../lib/easy-surface.js'
import { recoveryRows } from '../lib/easy-recovery-view.js'
import { xiaomiSummary } from '../lib/easy-xiaomi.js'
import EasySettingsLink from '../components/EasySettingsLink.jsx'
import EasyDataStatus from '../components/EasyDataStatus.jsx'
import { todayISO } from '../lib/format.js'
import { workoutDetailSheet } from '../sheets.jsx'

// 数据 — Easy Pro 三个一级入口之一。
//
// 首屏只留五样：睡眠与恢复摘要、身体数据摘要、简单趋势图、最近设备记录入口、训练历史入口。
// 恢复详情、训练量分析、个人最佳、肌群分析与训练周报在「数据详情」页（/data/detail）；
// 回收站、冲突记录、备份与旧数据导入在设置 → 数据与设备。
//
// 所有数字都来自已保存的记录（lib/easy-summary.js、lib/easy-surface.js、lib/easy-recovery-view.js
// 的纯函数）。没有读数就不出现这一格，不摆一排「暂无」。

const dateOf = iso => new Date(iso + 'T12:00:00')
const cnDate = iso => `${dateOf(iso).getMonth() + 1}月${dateOf(iso).getDate()}日`
const num = n => Math.round(Number(n) || 0).toLocaleString('en-US')

/** 分钟 → 「7 小时 20 分」。 */
const hm = minutes => {
  const total = Math.max(0, Math.round(minutes))
  const h = Math.floor(total / 60), m = total % 60
  return h ? `${h} 小时${m ? ` ${m} 分` : ''}` : `${m} 分`
}

/** 体重走势的小折线：只表达走势，具体数字在旁边的文字里；少于两个读数时不画。 */
function WeightSpark({ points }) {
  if (points.length < 2) return null
  const w = 240, h = 40, pad = 3
  const ys = points.map(p => p.w)
  const min = Math.min(...ys), max = Math.max(...ys)
  const span = max - min || 1
  const x = i => pad + (i / (points.length - 1)) * (w - pad * 2)
  const y = v => h - pad - ((v - min) / span) * (h - pad * 2)
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(p.w).toFixed(1)}`).join(' ')
  return (
    <svg className="ep-spark" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" role="img" aria-label={`最近 ${points.length} 次体重走势`}>
      <path d={d} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

export default function EasyData() {
  const nav = useNavigate()
  const S = useStore(s => s.S)
  const today = todayISO()
  const overview = useMemo(() => trainingOverview(S, today), [S, today])
  const workouts = useMemo(() => recentWorkouts(S, 3), [S])
  const health = useMemo(() => todayHealth(S, { today }), [S, today])
  const recovery = useMemo(() => recoveryRows(S), [S.workouts, S.unit, S.bodyweight, S.activities, S.activityRecovery, S.recoveryFeedback]) // eslint-disable-line react-hooks/exhaustive-deps
  const xiaomi = useMemo(() => xiaomiSummary(S), [S])
  const unit = S.unit === 'lb' ? 'lb' : 'kg'
  const total = (S.workouts || []).length
  const byId = useMemo(() => new Map((S.workouts || []).map(w => [w.id, w])), [S.workouts])

  // 体重：按日期排好的最近读数；只有一条时只有数字，不画趋势。
  const weights = useMemo(() => (S.bodyweight || [])
    .filter(b => b && Number.isFinite(Number(b.w)))
    .slice()
    .sort((a, b) => String(a.d).localeCompare(String(b.d))), [S.bodyweight])
  const bw = weights.length ? weights[weights.length - 1] : null
  const prevBw = weights.length > 1 ? weights[weights.length - 2] : null
  const bwDelta = bw && prevBw ? bw.w - prevBw.w : null
  const trend = weights.slice(-14)

  const sleep = health.sleep
  const recoveryLine = recovery.rest || recovery.recovering
    ? [recovery.rest ? `${recovery.rest} 个肌群需要休息` : '', recovery.recovering ? `${recovery.recovering} 个恢复中` : ''].filter(Boolean).join(' · ')
    : recovery.known ? '肌群状态平稳' : '还没有可识别的近期训练'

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

      {/* 旧记录有没有读到、这些数据从哪来：需要处理时这里才出现按钮。 */}
      <EasyDataStatus workouts={total} />

      {/* 睡眠与恢复摘要。 */}
      <section className="ep-card" aria-label="睡眠与恢复">
        <h2 className="ep-card-title">睡眠与恢复</h2>
        <ul className="ep-list-reset">
          {sleep && (
            <li>
              <div className="ep-row ep-row-static">
                <span className="ep-row-label">睡眠</span>
                <span className="ep-row-value">{hm(sleep.minutes)} · {cnDate(sleep.d)}{sleep.source === 'device' ? ' · 设备' : ' · 手填'}</span>
              </div>
            </li>
          )}
          <li>
            <div className="ep-row ep-row-static">
              <span className="ep-row-label">恢复</span>
              <span className="ep-row-value">{recoveryLine}</span>
            </div>
          </li>
        </ul>
        {!sleep && <p className="ep-note" style={{ marginTop: 0 }}>还没有睡眠读数；记录或连接设备后会出现在这里。</p>}
        <button type="button" className="ep-row" onClick={() => nav('/data/detail', { state: { from: '/data' } })}>
          <span className="ep-row-label">数据详情</span>
          <span className="ep-row-value">恢复详情 · 训练量 · 个人最佳 · 周报 ›</span>
        </button>
      </section>

      {/* 身体数据摘要 + 简单趋势图。 */}
      <section className="ep-card" aria-label="身体数据">
        <h2 className="ep-card-title">身体数据</h2>
        <button type="button" className="ep-row" onClick={() => nav('/measurements')}>
          <span className="ep-row-label ep-stack">
            <span>体重</span>
            {bw && <span className="ep-row-sub">{cnDate(bw.d)}</span>}
          </span>
          <span className="ep-row-value">
            {bw ? `${bw.w} ${unit}${bwDelta ? `（${bwDelta > 0 ? '+' : ''}${Math.round(bwDelta * 10) / 10}）` : ''}` : '记录体重'}
          </span>
        </button>
        {trend.length > 1 && (
          <div className="ep-trend" aria-label="体重趋势">
            <WeightSpark points={trend} />
            <p className="ep-note" style={{ margin: 0 }}>最近 {trend.length} 次读数：{trend[0].w} → {trend[trend.length - 1].w} {unit}</p>
          </div>
        )}
        {health.restingHr && (
          <div className="ep-row ep-row-static">
            <span className="ep-row-label">静息心率</span>
            <span className="ep-row-value">{health.restingHr.bpm} · {cnDate(health.restingHr.d)}</span>
          </div>
        )}
        {health.bodyFat && (
          <div className="ep-row ep-row-static">
            <span className="ep-row-label">体脂率</span>
            <span className="ep-row-value">{health.bodyFat.v}% · {cnDate(health.bodyFat.d)}</span>
          </div>
        )}
        {/* 最近设备记录入口：明细在健康设备页。 */}
        <button type="button" className="ep-row" onClick={() => nav('/xiaomi')}>
          <span className="ep-row-label ep-stack">
            <span>最近设备记录</span>
            <span className="ep-row-sub">小米手环与体脂秤</span>
          </span>
          <span className="ep-row-value">
            {xiaomi.readings.length ? `${xiaomi.devices.length} 台设备 · 最近 ${cnDate(xiaomi.readings[0].d)}` : '还没有读数'} ›
          </span>
        </button>
      </section>

      {/* 训练历史入口。 */}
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
          <p className="ep-note" style={{ marginTop: 0 }}>保存的第一条训练会出现在这里。</p>
        )}
        <button type="button" className="ep-row" onClick={() => nav('/history')}>
          <span className="ep-row-label">全部历史</span>
          <span className="ep-row-value">按日期查看 ›</span>
        </button>
      </section>
    </div>
  )
}
