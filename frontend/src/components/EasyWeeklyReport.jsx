import { useMemo, useState } from 'react'
import { weeklyReport } from '../lib/easy-weekly-report.js'

const range = w => [w.from, w.to].map(d => d.slice(5).replace('-', '/')).join(' – ')
const diff = (n, unit) => n === 0 ? '持平' : (n > 0 ? '多 ' : '少 ') + Math.abs(n).toLocaleString() + ' ' + unit

function comparison(w, prev, unit) {
  if (!prev.sessions) return '上一周期没有完成组记录，先把这次作为参考。'
  const changes = [
    '训练天数' + diff(w.days - prev.days, '天'),
    '完成组数' + diff(w.sets - prev.sets, '组'),
  ]
  if (prev.volume && w.volume) changes.push('容量' + diff(w.volume - prev.volume, unit))
  const tip = w.days > prev.days || w.sets > prev.sets
    ? '留意疲劳和酸痛，给练过的肌群留出恢复时间。'
    : '结合动作质量和几周的力量趋势看变化。'
  return `比 ${range(prev)}，${changes.join('，')}。${tip}`
}

export default function EasyWeeklyReport({ S, today, unit, bare = false }) {
  const [current, setCurrent] = useState(false)
  const { period: w, previous } = useMemo(() => weeklyReport(S, today, current), [S, today, current])
  // `bare`: 收在别的卡片里（数据首页的「详细分析」）时只出内容，不带自己的卡片外框。
  const Head = bare ? 'h3' : 'h2'
  return (
    <section className={bare ? 'ep-report-bare' : 'ep-card'} aria-label="训练周报">
      <div className="ep-page-head-row">
        <Head className="ep-card-title">训练周报 · {current ? '本周至今' : '上周'}</Head>
        <button type="button" className="ep-link" onClick={() => setCurrent(!current)}>
          {current ? '看上周' : '看本周'}
        </button>
      </div>
      <div aria-live="polite">
        <p className="ep-lead">{range(w)} · {w.sessions ? `训练 ${w.days} 天，共 ${w.sessions} 次` : '暂无完成组记录'}</p>
        {w.sessions > 0 && <>
          <p className="ep-note">
            完成 {w.sets} 组（含热身）{w.volume > 0 ? ` · 正式组容量 ${w.volume.toLocaleString()} ${unit}` : ''}
            {w.timed ? ` · ${w.timed < w.sessions ? w.timed + ' 次有计时，合计' : '总时长'} ${w.duration < 60000 ? '不到 1' : Math.round(w.duration / 60000)} 分钟` : ' · 暂无时长'}
          </p>
          <p className="ep-note">{comparison(w, previous, unit)}</p>
        </>}
      </div>
    </section>
  )
}
