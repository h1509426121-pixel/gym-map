import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import SpNav from '../components/SpNav.jsx'
import { Section, Row, Button } from '../components/ui.jsx'
import { useStore } from '../store/useStore.js'
import { personalBests } from '../lib/easy-analytics.js'
import { activitySummary } from '../lib/easy-surface.js'
import EasyWeeklyReport from '../components/EasyWeeklyReport.jsx'
import { exOr } from '../lib/exercises.js'
import { exerciseNameClass, exerciseNamePlain, t } from '../lib/i18n.js'
import { todayISO } from '../lib/format.js'
import { cnDate } from '../lib/easy-date.js'
import { exerciseHistorySheet } from '../sheets.jsx'
import { distText, activitySheet } from '../components/ActivitySheet.jsx'

// 训练统计 —— 数据首页「训练统计」入口的二级页。
//
// 这一页只放不在别处出现的指标：训练周报、个人最佳、其它运动。训练概览与近期进步只在数据首页，
// 单动作重量趋势与每周肌群训练量在详细统计（/stats）。所有数字都来自已保存的记录
// （lib/easy-analytics.js、lib/easy-surface.js、lib/easy-weekly-report.js 的纯函数）。
//
// 没有记录就是没有：没有数据的卡片只留一句话，没有读数的格子不出现。

/** 分钟 → 「7 小时 20 分」。 */
const hm = minutes => {
  const total = Math.max(0, Math.round(minutes))
  const h = Math.floor(total / 60), m = total % 60
  return h ? `${h} 小时${m ? ` ${m} 分` : ''}` : `${m} 分`
}

export default function EasyAnalysis() {
  const nav = useNavigate()
  const S = useStore(s => s.S)
  const today = todayISO()
  const unit = S.unit === 'lb' ? 'lb' : 'kg'
  const bests = useMemo(() => personalBests(S, { limit: 5, today }), [S, today])
  const acts = useMemo(() => activitySummary(S, { days: 30, today }), [S, today])

  return (
    <div className="narrow">
      <SpNav title="训练统计" backLabel="数据" backTo="/data" />

      <EasyWeeklyReport S={S} today={today} unit={unit} />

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
