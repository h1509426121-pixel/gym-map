import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { recentWorkouts, trainingOverview } from '../lib/easy-summary.js'
import { yearActivity, strengthTrends, personalBests, muscleVolume, muscleBalance } from '../lib/easy-analytics.js'
import { recentSummary, progressHighlights, todayHealth, dataStatus, weekPlan, activitySummary } from '../lib/easy-surface.js'
import { xiaomiSummary } from '../lib/easy-xiaomi.js'
import { healthLine } from '../lib/easy-health.js'
import { recoverableOf } from '../lib/easy-recover.js'
import { getEasyAccount } from '../lib/easy-account-singleton.js'
import { accountHistoryState } from '../lib/easy-account-history.js'
import { syncStatusText } from '../lib/easy-account-sync.js'
import EasySettingsLink from '../components/EasySettingsLink.jsx'
import EasyWeeklyReport from '../components/EasyWeeklyReport.jsx'
import { exOr } from '../lib/exercises.js'
import { exerciseNameClass, exerciseNameFor, t } from '../lib/i18n.js'
import { lastBW, workoutDay } from '../lib/history.js'
import { todayISO } from '../lib/format.js'
import { workoutDetailSheet, exerciseHistorySheet, calendarSheet, dayOverrideSheet } from '../sheets.jsx'
import Heatmap from '../components/Heatmap.jsx'
import { distText, activitySheet } from '../components/ActivitySheet.jsx'

// 数据 — Easy Pro 三个一级入口之一。
//
// 只放真实可用的分析，不做入口堆砌：我的数据（确认数据在这里）、今日状态、近 30 天、年度活动
// （热力图）、力量趋势、个人最佳、肌群训练量、最近进步、身体数据、训练历史。所有数字都来自
// 已保存的记录（lib/easy-summary.js、lib/easy-analytics.js、lib/easy-surface.js 的纯函数）；
// 上游更细的图表仍在 /stats。

const dateOf = iso => new Date(iso + 'T12:00:00')
const cnDate = iso => `${dateOf(iso).getMonth() + 1}月${dateOf(iso).getDate()}日`
const num = n => Math.round(Number(n) || 0).toLocaleString('en-US')
const signed = n => `${n > 0 ? '+' : ''}${Math.round(n * 10) / 10}`
const pad2 = n => String(n).padStart(2, '0')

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

export default function EasyData() {
  const nav = useNavigate()
  const S = useStore(s => s.S)
  const update = useStore(s => s.update)
  const account = getEasyAccount().status()
  // 账户云端历史读取失败时这里也要变（没有新的训练记录写进 store），所以自己留一个刷新计数。
  const [, setTick] = useState(0)
  const [rereading, setRereading] = useState(false)
  const reread = async () => {
    setRereading(true)
    try { await getEasyAccount().importHistory() } catch { /* 失败原因留在 lastImport 里，下面会写出来 */ }
    setRereading(false)
    setTick(n => n + 1)
  }
  const hist = accountHistoryState({ ...account, reading: account.reading || rereading })
  const today = todayISO()
  const overview = useMemo(() => trainingOverview(S, today), [S, today])
  const workouts = useMemo(() => recentWorkouts(S, 8), [S])
  const month = useMemo(() => recentSummary(S, { days: 30, today }), [S, today])
  const progress = useMemo(() => progressHighlights(S, { limit: 3, today }), [S, today])
  const health = useMemo(() => todayHealth(S, { today }), [S, today])
  const status = useMemo(() => dataStatus(S), [S])
  const week = useMemo(() => weekPlan(S, { today }), [S, today])
  const acts = useMemo(() => activitySummary(S, { days: 30, today }), [S, today])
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
  const balance = muscleBalance(muscles)
  const muscleName = id => muscles.rows.find(r => r.id === id)?.name

  // 数据在这台设备上、而且用户知道它可信：没有记录就直说没有，不摆一排 0。
  const owned = status.sessions > 0
  // 云同步只有一套：统一账户的文档同步（lib/easy-account-doc.js）。上游自托管服务器的同步状态
  // 不再显示 —— Easy Pro 不携带那台服务器。
  const syncLine = account.signedIn
    ? syncStatusText(account.sync, account.docSync)
    : { text: '当前仅显示本机数据 · 登录后可读取账户历史', tone: null }
  const recoveryLine = (() => {
    const r = health.recovery
    if (!r.known) return '暂无近期训练，恢复状态会在记录后出现'
    const parts = [r.rest.length ? `${r.rest.length} 个需要休息` : '', r.recovering.length ? `${r.recovering.length} 个恢复中` : ''].filter(Boolean)
    return parts.length ? parts.join(' · ') : '肌群状态平稳'
  })()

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

      <section className="ep-card ep-feature ep-data-overview" aria-label="近 30 天">
        <div className="ep-card-head">
          <h2 className="ep-card-title">训练概览</h2>
          <span className="ep-period">近 30 天</span>
        </div>
        {month.sessions > 0 && <div className="ep-tiles">
          <div className="ep-tile"><strong>{month.days}</strong><span>训练天数</span></div>
          <div className="ep-tile"><strong>{month.sets}</strong><span>完成组数</span></div>
          <div className="ep-tile"><strong>{month.minutes ? hm(month.minutes) : '–'}</strong><span>训练时长</span></div>
          <div className="ep-tile"><strong>{month.perWeek}</strong><span>平均每周次数</span></div>
        </div>}
        <p className="ep-note">
          {month.sessions
            ? `${month.sessions} 次训练 · ${month.exercises} 个动作 · 容量 ${num(month.volume)} ${unit} · 本周 ${overview.weekSessions} 次`
            : '近 30 天还没有训练记录。'}
          {month.lastDate && month.lastFocus.length ? ` · 最近一次 ${cnDate(month.lastDate)}：${month.lastFocus.map(f => f.name).join('、')}` : ''}
        </p>
        <ul className="ep-list-reset">
          <li>
            <div className="ep-row ep-row-static">
              <span className="ep-row-label ep-stack">
                <span>本周计划</span>
                <span className="ep-row-sub">
                  {week.hasPlan
                    ? (week.left ? `还差 ${week.left} 次` : '本周计划已完成')
                    : '本周没有排计划；到训练页排一个周计划或开始轮换'}
                </span>
              </span>
              <span className="ep-row-value">{week.hasPlan ? `${week.done} / ${week.planned} 次` : '暂无'}</span>
            </div>
          </li>
        </ul>
        {month.sessions > 0 && <p className="ep-note">组数含热身，训练容量按正式组计算。</p>}
        {!owned && <button type="button" className="ep-btn ep-btn-primary" onClick={() => nav('/training')}>去训练</button>}
      </section>

      <EasyWeeklyReport S={S} today={today} unit={unit} />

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
          <p className="ep-note">上个周期练过、这个周期没练：{muscles.neglected.map(muscleName).join('、')}</p>
        )}
        {(muscles.high.length > 0 || muscles.low.length > 0) && (
          <p className="ep-note">
            {muscles.high.length > 0 ? `占比偏高：${muscles.high.map(muscleName).join('、')}` : ''}
            {muscles.high.length > 0 && muscles.low.length > 0 ? '；' : ''}
            {muscles.low.length > 0 ? `占比偏低：${muscles.low.map(muscleName).join('、')}` : ''}
          </p>
        )}
        {balance.kind === 'even' && (
          <p className="ep-note">练到的 {balance.trained} 个肌群占比都在 5%–35% 之间，没有明显偏科。</p>
        )}
        {balance.kind === 'thin' && trained.length > 0 && (
          <p className="ep-note">近 {muscles.days} 天完成的组数还不够（不到 10 组），暂不判断是否均衡。</p>
        )}
        <p className="ep-note">只统计已完成的正式组；肌群按动作的主要与辅助肌群折算。</p>
      </section>

      <section className="ep-card" aria-label="其它运动">
        <h2 className="ep-card-title">其它运动（近 {acts.window} 天）</h2>
        {acts.sessions ? (
          <>
            <div className="ep-tiles">
              <div className="ep-tile"><strong>{acts.sessions}</strong><span>次数</span></div>
              <div className="ep-tile"><strong>{acts.days}</strong><span>天数</span></div>
              <div className="ep-tile"><strong>{hm(acts.minutes)}</strong><span>总时长</span></div>
            </div>
            <ul className="ep-list-reset">
              {acts.rows.map(r => (
                <li key={r.sport}>
                  <div className="ep-row ep-row-static">
                    <span className="ep-row-label">{t(r.label)}</span>
                    <span className="ep-row-value">{r.sessions} 次 · {hm(r.minutes)}{r.km ? ` · ${distText(S, r.km)}` : ''}</span>
                  </div>
                </li>
              ))}
            </ul>
            <p className="ep-note">在历史里逐天登记的其它运动；它会进入恢复估算，但不增加训练组数。{acts.lastDate ? `最近一次 ${cnDate(acts.lastDate)}：${t(acts.lastSport)}` : ''}</p>
          </>
        ) : (
          <p className="ep-note">近 {acts.window} 天还没有登记其它运动。跑步、骑行、球类、瑜伽都可以记在这里。</p>
        )}
        <div className="ep-actions">
          <button type="button" className="ep-btn" onClick={() => activitySheet({ day: today })}>记录其它运动</button>
        </div>
      </section>

      <section className="ep-card" aria-label="最近进步">
        <h2 className="ep-card-title">最近进步</h2>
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
                    <span className="ep-row-value">
                      <span className="ep-badge" data-tone="done">+{p.delta} {unit}</span>
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        ) : (
          <p className="ep-note">同一个动作练过两次以上、并且最近一次比上一次更重或更多次，这里会列出进步最大的几个。</p>
        )}
        <p className="ep-note">按估算 1RM 比较，只在相同动作、相同计重方式之间比；点一行看这个动作的完整记录。</p>
      </section>

      {/* 每周训练总结：按真实记录算，和上一周期比；放在「最近进步」后面，属于同一组内容。 */}

      <section className="ep-card" aria-label="今日状态">
        <h2 className="ep-card-title">今日状态</h2>
        <div className="ep-tiles">
          <div className="ep-tile">
            <strong>{health.sleep ? hm(health.sleep.minutes) : '暂无'}</strong>
            <span>睡眠{health.sleep ? ` · ${cnDate(health.sleep.d)}${health.sleep.source === 'device' ? ' · 设备' : ' · 手填'}` : ''}</span>
          </div>
          <div className="ep-tile">
            <strong>{health.restingHr ? `${health.restingHr.bpm}` : '暂无'}</strong>
            <span>静息心率{health.restingHr ? ` · ${cnDate(health.restingHr.d)}` : ''}</span>
          </div>
          <div className="ep-tile">
            <strong>{health.weight ? `${health.weight.w} ${unit}` : '暂无'}</strong>
            <span>体重{health.weight ? ` · ${cnDate(health.weight.d)}` : ''}</span>
          </div>
          <div className="ep-tile">
            <strong>{health.bodyFat ? `${health.bodyFat.v}%` : '暂无'}</strong>
            <span>体脂率{health.bodyFat ? ` · ${cnDate(health.bodyFat.d)}` : ''}</span>
          </div>
        </div>
        <ul className="ep-list-reset">
          <li>
            <div className="ep-row ep-row-static">
              <span className="ep-row-label">近 7 天训练</span>
              <span className="ep-row-value">{health.load.sessions} 次 · {health.load.sets} 组 · {num(health.load.volume)} {unit}</span>
            </div>
          </li>
          <li>
            <div className="ep-row ep-row-static">
              <span className="ep-row-label ep-stack">
                恢复
                {health.recovery.rest.length ? <span className="ep-row-sub">需要休息：{health.recovery.rest.slice(0, 3).map(r => r.name).join('、')}{health.recovery.rest.length > 3 ? '…' : ''}</span> : null}
              </span>
              <span className="ep-row-value">{recoveryLine}</span>
            </div>
          </li>
        </ul>
        <p className="ep-note">没有读数的就是还没有记录。设备测量存在误差，趋势仅供参考；恢复度是估算，不是生理检测。</p>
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
          <p className="ep-note">{hist?.kind === 'reading' ? '正在读取这个账户的云端历史…'
            : hist?.kind === 'failed' ? '没有读到这个账户的云端历史，所以这里还没有记录。到下面「我的数据」重新读取。'
            : hist?.kind === 'never' ? '还没有读取这个账户的云端历史，所以这里可能不完整。到下面「我的数据」读取。'
            : hist?.kind === 'empty' ? '这个账户在云端还没有记录。保存的第一条训练会出现在这里；也可以在下面导入旧版备份。'
            : '保存的第一条训练会出现在这里。'}</p>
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
      <section className="ep-card" aria-label="我的数据">
        <h2 className="ep-card-title">我的数据</h2>
        <p className="ep-note" style={{ marginTop: -6 }}>{account.signedIn ? `已登录${account.account?.display_name ? ' · ' + account.account.display_name : ''}` : '本机模式（没有登录账户）'}</p>
        <ul className="ep-list-reset">
          <li>
            <button type="button" className="ep-row" onClick={() => nav('/account')}>
              <span className="ep-row-label ep-stack">
                <span>
                  账户与云同步
                  {syncLine.tone ? <span className="ep-badge" data-tone={syncLine.tone}>{syncLine.tone === 'done' ? '已同步' : '需注意'}</span>
                    : hist?.tone === 'warn' ? <span className="ep-badge" data-tone="warn">需注意</span> : null}
                </span>
                <span className="ep-row-sub">{syncLine.text}</span>
                {hist ? <span className="ep-row-sub">{hist.text}</span> : null}
              </span>
              <span className="ep-row-value">{account.signedIn ? '管理' : '登录 / 注册'}</span>
            </button>
            {hist?.next === 'reread' && (
              <div className="ep-row-actions">
                <button type="button" className="ep-btn" onClick={reread} disabled={rereading}>{rereading ? '读取中…' : '重新读取账户历史'}</button>
              </div>
            )}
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
