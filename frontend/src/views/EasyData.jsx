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
import EasySettingsLink from '../components/EasySettingsLink.jsx'
import { Section, Row, Button } from '../components/ui.jsx'
import { AvatarFace } from '../components/Avatar.jsx'

// 数据 — Easy Pro 三个一级入口之一。
//
// 首屏只回答三件事：本周与累计练了多少、最近有什么进步、身体数据是什么；去哪里看完整内容
// 放在最后。所以顺序是：训练概览（本周训练 / 累计训练）→ 近期进步 · 近 30 天 → 身体数据（一行摘要
// 加入口）→ 训练历史 / 训练统计 / 健康与营养。体重、体脂率、骨骼肌量的趋势与睡眠、心率、设备记录
// 都在「身体数据」详情里（/data/body），首页不再画图，也不再放第二个记录入口。
//
// 同一个指标只在这里出现一次：训练概览与近期进步只在数据首页；单动作重量趋势与每周肌群训练量在
// 详细统计（/stats），个人最佳与训练周报在训练统计（/data/analysis）。
//
// 统计口径见 lib/easy-data-stats.js：读这个账户有权限查看的原始旧训练组，再合并新版记录，
// 已经迁进新版的旧组按原始训练组 id（新版 sid）去重；训练天数按日期去重，其它运动的日子也算。
// 第一次读账户历史时显示读取状态，不把「还没读到」写成 0 天 / 0 组。
//
// 什么都没有时只有一张空状态和一个入口（去训练），不摆 0 天 / 0 组与「未记录」的空白卡片。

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

  // 身体数据只留一行摘要：有哪些读数写哪些，一个都没有就写一句话；趋势在详情里。
  const readings = body.filter(metric => metric.value != null)
  const bodyLine = readings.length ? readings.map(metric => `${metric.label} ${bodyMetricText(metric)}`).join(' · ') : '还没有记录'
  // 账户历史还在读时不算「没有数据」：不能把「还没读到」当成什么都没有。
  const empty = !pending && !totals.all.days && !totals.all.sets && !progress.length && !readings.length

  const stat = (label, part) => (
    <div className="ep-tile">
      <span className="ep-metric-label">{label}</span>
      <strong>{pending ? '–' : `${part.days} 天`}</strong>
      <span className="ep-metric-sub">{pending ? '正在读取账户历史…' : `${part.sets} 组`}</span>
    </div>
  )

  return (
    <div className="narrow">
      <header className="sp-root-head">
        <div>
          <p className="sp-root-kicker">{cnDateWeek(today)}</p>
          {/* 标题用「数据」：发布闸门 scripts/ci/release-browser.py 按这个名字找这一页。 */}
          <h1 className="sp-root-title">数据</h1>
        </div>
        <div className="row" style={{ gap: 4 }}>
          <button type="button" className="ep-data-avatar" onClick={() => nav('/account')}
            aria-label={account?.display_name ? `账户：${account.display_name}` : '账户'}>
            <AvatarFace name={account?.display_name ?? null} className="ep-data-avatar-face" />
          </button>
          <EasySettingsLink />
        </div>
      </header>

      {legacy.error && !legacy.rows && (
        <p className="small dim" role="status" style={{ margin: '-4px 4px 12px' }}>
          账户里的旧记录没有读到。
          <Button variant="ghost" size="sm" onClick={legacy.retry}>重新读取</Button>
        </p>
      )}
      {deviceLegacySets > 0 && (
        <p className="small dim" role="status" style={{ margin: '-4px 4px 12px' }}>
          这台设备上有旧版留下的记录（{deviceLegacySets} 组训练）还没并进来。
          <Button variant="ghost" size="sm" onClick={() => nav('/migrate')}>导入旧版数据</Button>
        </p>
      )}

      {empty ? (
        <section className="card" aria-label="还没有数据">
          <p className="card-lead">还没有数据</p>
          <p className="small dim">练完一次训练，或者记一次身体数据，这里就会出现本周与累计训练、近期进步和身体数据。</p>
          <div className="row" style={{ marginTop: 10 }}>
            <Button variant="tinted" onClick={() => nav('/training')}>去训练</Button>
          </div>
        </section>
      ) : (
        <>
          <section className="ep-data-overview" aria-label="训练概览">
            {stat('本周训练', totals.week)}
            {stat('累计训练', totals.all)}
          </section>

          <Section title="近期进步 · 近 30 天" footer={pending ? '正在读取账户历史…' : progress.length ? null : '近 30 天还没有可比较的进步记录。'}>
            {progress.map(row => (
              <Row key={row.key} title={row.name || exerciseNameFor(exOr(row.movementId))}
                value={<strong className="ep-data-progress-delta">{row.text}</strong>} />
            ))}
          </Section>

          <Section>
            <Row icon="scale" iconTint="var(--teal)" title="身体数据" subtitle={bodyLine} accessory="chevron" onClick={() => nav('/data/body')} />
          </Section>
        </>
      )}

      <Section>
        <Row icon="calendar" iconTint="var(--orange)" title="训练历史" subtitle="按日期查看训练日历和每组记录" accessory="chevron" onClick={() => nav('/history')} />
        <Row icon="chartLine" iconTint="var(--blue)" title="训练统计" subtitle="个人最佳、训练周报与详细图表" accessory="chevron" onClick={() => nav('/data/analysis')} />
        <Row icon="heart" iconTint="var(--red)" title="健康与营养" subtitle="饮食、饮水、睡眠与每日营养" accessory="chevron" onClick={() => nav('/health')} />
      </Section>
    </div>
  )
}
