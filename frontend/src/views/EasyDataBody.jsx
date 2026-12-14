import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { todayISO } from '../lib/format.js'
import { cnDate, cnDateTime } from '../lib/easy-date.js'
import { todayHealth } from '../lib/easy-surface.js'
import { xiaomiSummary } from '../lib/easy-xiaomi.js'
import { weightTrend } from '../lib/weigh-ins.js'
import { measurementSeries } from '../lib/measurements.js'
import { SKELETAL_MUSCLE_KEY } from '../lib/easy-body-summary.js'
import { isOn } from '../lib/modules.js'
import { measurementLogSheet } from './Measurements.jsx'
import SpNav from '../components/SpNav.jsx'
import { Section, Row, Button } from '../components/ui.jsx'

// 身体数据详情 —— 数据首页「身体数据」那一行点进来的二级页。
//
// 体重、体脂率、骨骼肌量三条趋势只在这里画（数据首页只有一行摘要），再加最近睡眠与恢复
// （设备读数）、设备记录入口与完整测量历史入口。三条趋势的读数口径与首页摘要相同：
// 体重按档案的每日取值规则（lib/weigh-ins.js），体脂率与骨骼肌量按测量记录（lib/measurements.js）。
// 只显示真实数据：没有读数的指标不摆卡片，三项都没有时只留一张空状态。

const DAYS = 30

/** 分钟 → 「6 小时 10 分」。 */
const hm = minutes => {
  const total = Math.max(0, Math.round(minutes))
  const h = Math.floor(total / 60), m = total % 60
  return h ? `${h} 小时${m ? ` ${m} 分` : ''}` : `${m} 分`
}

/** 趋势折线：横轴按日期，标出最早与最新两个值。只画真实记录。 */
function TrendChart({ points, unit, label }) {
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
    <svg className="ep-weight-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`近 ${DAYS} 天${label}趋势，最新 ${last.y} ${unit}（${cnDate(last.d)}）`}>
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

export default function EasyDataBody() {
  const nav = useNavigate()
  const S = useStore(s => s.S)
  const today = todayISO()
  const unit = S.unit === 'lb' ? 'lb' : 'kg'
  const xiaomi = useMemo(() => xiaomiSummary(S), [S])
  const health = useMemo(() => todayHealth(S, { today }), [S, today])
  const weights = useMemo(() => weightTrend(S, DAYS), [S.bodyweight, S.bwDaily]) // eslint-disable-line react-hooks/exhaustive-deps
  const fat = useMemo(() => measurementSeries(S, 'bodyFat', DAYS), [S.measurements]) // eslint-disable-line react-hooks/exhaustive-deps
  const muscle = useMemo(() => measurementSeries(S, SKELETAL_MUSCLE_KEY, DAYS), [S.measurements, S.customMeasurements]) // eslint-disable-line react-hooks/exhaustive-deps

  // 三条趋势：有读数的才出现；只有一条读数时只写一句话，不画一个孤零零的点。
  const trends = [
    { key: 'weight', label: '体重', unit, points: weights },
    { key: 'bodyFat', label: '体脂率', unit: '%', points: fat },
    { key: 'muscle', label: '骨骼肌量', unit: 'kg', points: muscle },
  ].filter(trend => trend.points.length > 0)

  // 最近睡眠与恢复：只摆真的有的读数；一项都没有就只留一句话。
  const tiles = [
    health.sleep ? { key: 'sleep', label: '睡眠时长', value: hm(health.sleep.minutes), sub: health.sleep.source === 'device' ? '设备记录' : '手动记录' } : null,
    health.sleepScore ? { key: 'score', label: '睡眠评分', value: String(Math.round(health.sleepScore.v)), unit: '/ 100', sub: '设备记录' } : null,
    health.restingHr ? { key: 'hr', label: '静息心率', value: String(health.restingHr.bpm), unit: 'bpm', sub: '设备记录' } : null,
  ].filter(Boolean)
  const sleepDate = health.sleep?.d || health.sleepScore?.d || health.restingHr?.d || null
  // 最近一次数据更新时间：有设备同步时刻就用它，没有就用最新一条读数的时刻。
  const stamp = xiaomi.lastSyncAt || xiaomi.readings[0]?.measuredAt || null
  const updated = stamp ? cnDateTime(Date.parse(stamp)) : ''

  return (
    <div className="narrow">
      <SpNav title="身体数据" summary="体重、体脂率、骨骼肌量趋势，睡眠、心率与设备记录。" />

      {trends.length ? trends.map(trend => {
        const latest = trend.points[trend.points.length - 1]
        return (
          <section className="card" aria-label={`${trend.label}趋势`} key={trend.key}>
            <h2>{trend.label}趋势 · 近 {DAYS} 天</h2>
            {trend.points.length > 1 ? (
              <>
                <TrendChart points={trend.points} unit={trend.unit} label={trend.label} />
                <p className="small dim" style={{ marginTop: 4 }}>最近一次 {cnDate(latest.d)} · {latest.y} {trend.unit}</p>
              </>
            ) : (
              <p className="small dim">最近一次 {cnDate(latest.d)} · {latest.y} {trend.unit}</p>
            )}
          </section>
        )
      }) : (
        <section className="card" aria-label="还没有身体数据">
          <p className="card-lead">还没有身体数据</p>
          <p className="small dim">用下面的「记录身体数据」记一次体重、体脂率或骨骼肌量，这里就会画出各自的趋势。</p>
        </section>
      )}

      <section className="card" aria-label="最近睡眠与恢复">
        <h2>{sleepDate ? `最近睡眠与恢复 · ${cnDate(sleepDate)}` : '最近睡眠与恢复'}</h2>
        {tiles.length > 0 ? (
          <div className="ep-metrics">
            {tiles.map(m => (
              <div className="ep-metric" key={m.key}>
                <span className="ep-metric-label">{m.label}</span>
                <strong className="ep-metric-value">{m.value}{m.unit ? <small>{m.unit}</small> : null}</strong>
                <span className="ep-metric-sub">{m.sub}</span>
              </div>
            ))}
          </div>
        ) : (
          <p className="small dim">
            还没有睡眠或心率记录。
            <Button variant="ghost" size="sm" onClick={() => nav('/health')}>手动记录</Button>
          </p>
        )}
      </section>

      <Section>
        <Row icon="watch" iconTint="var(--grey)" title="查看近期设备记录" accessory="chevron" onClick={() => nav('/xiaomi')} />
        <Row icon="ruler" iconTint="var(--teal)" title="测量历史与全部指标" accessory="chevron" onClick={() => nav('/measurements')} />
        {isOn(S, 'body') && <Row icon="image" iconTint="var(--blue)" title="进度照片" subtitle="已有的进度照在这里查看、对比与导出" accessory="chevron" onClick={() => nav('/progress-photos')} />}
        <Row icon="plusCircle" iconTint="var(--green)" title="记录身体数据" accessory="chevron" onClick={() => measurementLogSheet()} />
      </Section>
      {updated && <p className="small dim" style={{ margin: '-8px 4px 22px' }}>{updated}</p>}
    </div>
  )
}
