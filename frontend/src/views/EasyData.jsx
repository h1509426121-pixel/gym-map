import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { useShallow } from 'zustand/react/shallow'
import { useStore } from '../store/useStore.js'
import { todayISO } from '../lib/format.js'
import { cnDateWeek } from '../lib/easy-date.js'
import { exOr } from '../lib/exercises.js'
import { exerciseNameFor } from '../lib/i18n.js'
import { activityDays } from '../lib/activities.js'
import { trainingTotals, recentProgress } from '../lib/easy-data-stats.js'
import { bodySummary, bodyMetricText } from '../lib/easy-body-summary.js'
import { findLegacyTraining, legacyHasRecords } from '../lib/easy-legacy-device.js'
import { useEasyAccountStatus } from '../lib/easy-account-status.js'
import { useEasyLegacySets } from '../lib/use-easy-legacy-sets.js'
import { measurementLogSheet } from './Measurements.jsx'
import EasySettingsLink from '../components/EasySettingsLink.jsx'
import { AvatarFace } from '../components/Avatar.jsx'
import Icon from '../components/Icon.jsx'

// 数据 — Easy Pro 三个一级入口之一。
//
// 首屏按旧版的训练优先结构回答四件事：本周与累计练了多少、最近有什么进步、身体数据是什么、
// 去哪里看完整历史。所以顺序是：本周训练 / 累计训练 → 近期进步 · 近 30 天 → 身体数据 →
// 训练历史 / 训练统计 / 营养与健康记录。睡眠、心率、体重趋势与设备记录在「身体数据」详情里
// （/data/body），不在首页占训练概览的位置。
//
// 统计口径见 lib/easy-data-stats.js：读这个账户有权限查看的原始旧训练组，再合并新版记录，
// 已经迁进新版的旧组按原始训练组 id（新版 sid）去重；训练天数按日期去重，其它运动的日子也算。
// 第一次读账户历史时显示读取状态，不把「还没读到」写成 0 天 / 0 组。

export default function EasyData() {
  const nav = useNavigate()
  // 只订阅这一页真正读的那几项（训练记录、其它运动、体重、身体数据、单位）：记一组训练不会让
  // 数据页把全部记录重新统计一遍。三个一级页面是并排挂着的，隐藏着的页面不应该为别人的改动买单。
  const S = useStore(useShallow(s => ({
    workouts: s.S.workouts, activities: s.S.activities, bodyweight: s.S.bodyweight,
    measurements: s.S.measurements, unit: s.S.unit,
  })))
  const today = todayISO()
  const { account, owner } = useEasyAccountStatus()
  const legacy = useEasyLegacySets()

  // 第一次读 / 读失败且没有缓存：账户旧记录还没到手，不能把新版记录的数字当成全部。
  const pending = legacy.loading || (legacy.error && !legacy.rows)
  const profileId = account?.legacy_profile_id ?? null

  const totals = useMemo(() => trainingTotals({
    legacyRows: legacy.rows || [],
    sportDays: [...legacy.sportDays, ...activityDays(S)],
    workouts: S.workouts,
    today,
  }), [legacy.rows, legacy.sportDays, S, today])
  const progress = useMemo(() => recentProgress({
    legacyRows: legacy.rows || [],
    workouts: S.workouts,
    today,
    profileId,
    limit: 3,
  }), [legacy.rows, S.workouts, today, profileId])
  const body = useMemo(() => bodySummary(S, today), [S, today])

  // 这台设备上旧版（升级前的界面）留下的记录：只读地找一次，页面只提示、不自动导入。
  // 账户里的原始记录已经在上面的统计里；这里只提示还没被读到的那些。
  const deviceLegacy = useMemo(() => {
    const found = findLegacyTraining(undefined, {
      owner, profileId: account?.legacy_profile_id, pending: !!owner && account?.user_id !== owner,
    }).filter(item => legacyHasRecords(item.data))
    const counted = new Set((legacy.rows || []).map(row => String(row.id)))
    return found.reduce((n, item) => n + (item.data.sets || []).filter(set => !counted.has(String(set.id))).length, 0)
  }, [account, owner, legacy.rows])
  const deviceLegacySets = deviceLegacy || 0

  const stat = (label, part) => (
    <div className="ep-tile ep-week-stat">
      <span className="ep-metric-label">{label}</span>
      <strong>{pending ? '–' : `${part.days} 天`}</strong>
      <span className="ep-metric-sub">{pending ? '正在读取账户历史…' : `${part.sets} 组`}</span>
    </div>
  )

  return (
    <div className="ep-page ep-data">
      <header className="ep-page-head ep-page-head-row">
        <div>
          <p className="ep-page-date">{cnDateWeek(today)}</p>
          {/* 标题用「数据」：发布闸门 scripts/ci/release-browser.py 按这个名字找这一页。 */}
          <h1 className="ep-page-title">数据</h1>
        </div>
        <div className="ep-head-actions">
          <button type="button" className="ep-data-avatar" onClick={() => nav('/account')}
            aria-label={account?.display_name ? `账户：${account.display_name}` : '账户'}>
            <AvatarFace name={account?.display_name ?? null} className="ep-data-avatar-face" />
          </button>
          <EasySettingsLink />
        </div>
      </header>

      <section className="ep-data-overview" aria-label="训练概览">
        {stat('本周训练', totals.week)}
        {stat('累计训练', totals.all)}
      </section>
      {legacy.error && !legacy.rows && (
        <p className="ep-note" role="status" style={{ marginTop: -4 }}>
          账户里的旧记录没有读到。
          <button type="button" className="ep-link" onClick={legacy.retry}>重新读取</button>
        </p>
      )}
      {deviceLegacySets > 0 && (
        <p className="ep-note" role="status" style={{ marginTop: -4 }}>
          这台设备上有旧版留下的记录（{deviceLegacySets} 组训练）还没并进来。
          <button type="button" className="ep-link" onClick={() => nav('/migrate')}>导入旧版数据</button>
        </p>
      )}

      <section className="ep-card" aria-label="近期进步">
        <h2 className="ep-card-title">近期进步 · 近 30 天</h2>
        {pending ? (
          <p className="ep-note" style={{ marginTop: 0 }}>正在读取账户历史…</p>
        ) : progress.length ? (
          <ul className="ep-list-reset">
            {progress.map(row => (
              <li className="ep-data-progress" key={row.key}>
                <span className="ep-data-progress-name">{row.name || exerciseNameFor(exOr(row.movementId))}</span>
                <strong className="ep-data-progress-delta">{row.text}</strong>
              </li>
            ))}
          </ul>
        ) : (
          <p className="ep-note" style={{ marginTop: 0 }}>近 30 天还没有可比较的进步记录。</p>
        )}
      </section>

      <section className="ep-data-section" aria-label="身体数据">
        <div className="ep-body-summary-head">
          <button type="button" className="ep-data-heading" onClick={() => nav('/data/body')}>
            <span>身体数据</span>
            <span className="ep-chevron" aria-hidden="true"><Icon name="chevronRight" /></span>
          </button>
          <button type="button" className="ep-link" onClick={() => measurementLogSheet()}>＋ 记录</button>
        </div>
        <div className="ep-data-metrics">
          {body.map(metric => (
            <div className="ep-data-metric" key={metric.key}>
              <span className="ep-metric-label">{metric.label}</span>
              <strong className={metric.value == null ? 'ep-data-metric-empty' : undefined}>{bodyMetricText(metric)}</strong>
            </div>
          ))}
        </div>
      </section>

      <ul className="ep-list-reset ep-entries">
        <li>
          <button type="button" className="ep-row" onClick={() => nav('/history')}>
            <span className="ep-row-label ep-stack">
              <span>训练历史</span>
              <span className="ep-row-sub">按日期查看训练日历和每组记录</span>
            </span>
            <span className="ep-chevron" aria-hidden="true"><Icon name="chevronRight" /></span>
          </button>
        </li>
        <li>
          <button type="button" className="ep-row" onClick={() => nav('/data/analysis')}>
            <span className="ep-row-label ep-stack">
              <span>训练统计</span>
              <span className="ep-row-sub">训练量、进步与周报</span>
            </span>
            <span className="ep-chevron" aria-hidden="true"><Icon name="chevronRight" /></span>
          </button>
        </li>
        <li>
          <button type="button" className="ep-row" onClick={() => nav('/health')}>
            <span className="ep-row-label ep-stack">
              <span>营养与健康记录</span>
              <span className="ep-row-sub">饮食、饮水、睡眠与每日营养</span>
            </span>
            <span className="ep-chevron" aria-hidden="true"><Icon name="chevronRight" /></span>
          </button>
        </li>
      </ul>
    </div>
  )
}
