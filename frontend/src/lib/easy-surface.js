// Easy Pro 数据页的「把存下来的数据变成用户读得懂的结论」读取层。
//
// 全部是纯函数：不碰 DOM、不改状态、不写 localStorage；时间由调用方注入（today / now），
// 测试直接喂状态。口径与 lib/easy-analytics.js 一致：
//   · 没有记录就是没有：读不到的值是 null，页面写「暂无」，不放假数据、不补零。
//   · 没有可比对象不下结论：只练过一次的动作不算「进步」，回落不进「最近进步」。
//   · 设备读数与手填分开记来源，页面按来源如实标注；估算值（1RM、恢复度）页面写明是估算。

import { setsDone, workoutVolume, workoutDay, workoutDuration } from './history.js'
import { e1rmSeries } from './onerm.js'
import { loadOfWorkouts } from './muscles.js'
import { EASY_MUSCLES, EASY_BY_ID, SLUG_TO_EASY, EASY_STATES, easyFatigue } from './easy-muscles.js'
import { strengthOf, STRENGTH_FLOOR, LB_TO_KG } from './recovery.js'
import { activityStimuli } from './activities.js'
import { fatigueWithFeedback, soreActiveOf } from './easy-recovery-feedback.js'
import { healthDayOf } from './easy-health.js'
import { xiaomiSummary } from './easy-xiaomi.js'
import { recoverableOf } from './easy-recover.js'
import { weekTally } from './queue.js'
import { activitiesOf, SPORT_LABEL } from './activities.js'
import { isoOf, todayISO } from './format.js'

const atNoon = iso => new Date(iso + 'T12:00:00')
const daysAgo = (today, n) => { const d = atNoon(today); d.setDate(d.getDate() - n); return isoOf(d) }
const round1 = v => Math.round(v * 10) / 10
const list = v => (Array.isArray(v) ? v : [])
const isMap = v => !!v && typeof v === 'object' && !Array.isArray(v)
const inRange = (d, from, to) => !!d && d >= from && d <= to
const doneOnly = s => s?.done === true
const workoutsOf = S => list(S?.workouts).filter(w => w && Array.isArray(w.entries))
const byDateDesc = (a, b) => {
  const da = workoutDay(a), db = workoutDay(b)
  if (da !== db) return da < db ? 1 : -1
  return (Number(b.start) || 0) - (Number(a.start) || 0)
}
/** 最近一次训练；日期写错的未来记录不算。 */
const newestPastOf = (S, today) =>
  [...workoutsOf(S)].filter(w => { const d = workoutDay(w); return !d || d <= today }).sort(byDateDesc)[0] || null

/** openGym 的肌群负荷 → Easy Pro 的 16 个肌群（未跟踪的 slug 不进）。 */
function foldEasy(load) {
  const out = {}
  for (const [slug, v] of Object.entries(load || {})) {
    const id = SLUG_TO_EASY[slug]
    if (id) out[id] = (out[id] || 0) + Number(v) || 0
  }
  return out
}

/** 一次训练主要练了哪里：按已完成正式组的肌群负荷取前几个（没有就是空数组）。 */
export function focusOf(workout, limit = 2) {
  if (!workout) return []
  const fold = foldEasy(loadOfWorkouts([workout], doneOnly))
  return Object.entries(fold)
    .filter(([, v]) => v > 0)
    .sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0])))
    .slice(0, limit)
    .map(([id]) => ({ id, name: EASY_BY_ID[id]?.name || id }))
}

/**
 * 近 N 天的训练摘要：训练天数、次数、完成组数、用到的动作数、平均每周次数、最近一次训练与主要部位。
 * 组数是所有已完成的组（含热身）；容量只算正式组（workoutVolume 自己的口径）。
 */
export function recentSummary(S, { days = 30, today = todayISO() } = {}) {
  const from = daysAgo(today, days - 1)
  const inWindow = workoutsOf(S).filter(w => inRange(workoutDay(w), from, today))
  const exIds = new Set()
  let sets = 0, volume = 0, minutes = 0
  for (const w of inWindow) {
    sets += setsDone(w)
    volume += workoutVolume(w)
    minutes += Math.max(0, Math.round(workoutDuration(w) / 60000))
    for (const e of w.entries) if (e?.id) exIds.add(e.id)
  }
  const newest = newestPastOf(S, today)
  return {
    window: days, from, to: today,
    sessions: inWindow.length,
    days: new Set(inWindow.map(workoutDay).filter(Boolean)).size,
    sets,
    exercises: exIds.size,
    volume: Math.round(volume),
    // 训练时长：只算有起止时间的训练（补记的没有时间就不算），与年度活动的口径一致。
    minutes,
    perWeek: round1(inWindow.length / (days / 7)),
    lastDate: newest ? workoutDay(newest) : null,
    lastName: newest?.name ?? null,
    lastFocus: focusOf(newest),
  }
}

/**
 * 最近进步：窗口内至少练过两次、且最新一次的最佳组估算 1RM 高于上一次的动作，
 * 按提升幅度从大到小取前几条。没有可比对象、持平或回落的动作都不在这里出现。
 */
export function progressHighlights(S, { limit = 3, days = 120, today = todayISO() } = {}) {
  const from = daysAgo(today, days - 1)
  const ids = new Set()
  for (const w of workoutsOf(S)) for (const e of w.entries) if (e?.id) ids.add(e.id)
  const out = []
  for (const exId of ids) {
    const pts = e1rmSeries(S, exId).filter(p => inRange(p.d, from, today)).sort((a, b) => (a.t || 0) - (b.t || 0))
    if (pts.length < 2) continue
    const prev = pts[pts.length - 2], cur = pts[pts.length - 1]
    const delta = round1(cur.y - prev.y)
    if (!(delta > 0)) continue
    out.push({
      exId,
      from: { d: prev.d, w: prev.w, r: prev.r, est: prev.y },
      to: { d: cur.d, w: cur.w, r: cur.r, est: cur.y },
      delta,
      pct: prev.y > 0 ? round1((cur.y - prev.y) / prev.y * 100) : null,
      sessions: pts.length,
    })
  }
  return out.sort((a, b) => b.delta - a.delta || String(a.exId).localeCompare(String(b.exId))).slice(0, limit)
}

/** 最近一条有该字段的小米读数（按天从新到旧找第一个有值的）；晚于今天的读数不算。 */
function latestDeviceValue(readings, fieldId, today) {
  for (const r of readings) {
    if (r?.d && r.d > today) continue
    const v = r?.values?.[fieldId]
    if (v != null) return { v, d: r.d, source: r.source || null, device: r.device || null }
  }
  return null
}

/** 体重记录里最新的一条（按日期；S.bodyweight 的顺序不保证按日期）；晚于今天的不算。 */
function latestBodyweight(S, today) {
  const rows = list(S?.bodyweight).filter(e => e && e.d && e.d <= today && Number.isFinite(Number(e.w)))
  if (!rows.length) return null
  const last = [...rows].sort((a, b) => String(a.d).localeCompare(String(b.d))).at(-1)
  return { w: Number(last.w), d: last.d, src: last.src || null }
}

/** 最近一条有体脂的测量；晚于今天的不算。 */
function latestBodyFat(S, today) {
  const rows = list(S?.measurements).filter(e => e && e.d && e.d <= today && e.bodyFat != null && Number.isFinite(Number(e.bodyFat)))
  if (!rows.length) return null
  const last = [...rows].sort((a, b) => String(a.d).localeCompare(String(b.d))).at(-1)
  return { v: Number(last.bodyFat), d: last.d }
}

/** 最近一条体重（kg），与恢复页同一口径：档案用磅时换算。 */
function bodyweightKg(S) {
  const last = latestBodyweight(S, todayISO())
  if (!last || !(last.w > 0)) return null
  return S?.unit === 'lb' ? last.w * LB_TO_KG : last.w
}

/**
 * 恢复状态摘要：需要休息 / 恢复中 / 状态平稳的肌群各有多少，需要休息的是哪几个。
 * 估算与恢复页完全同一套（openGym 疲劳模型 + 自己的酸痛反馈），不是生理检测。
 */
export function recoveryBrief(S, now = Date.now()) {
  const workouts = list(S?.workouts)
  const opts = { unit: S?.unit, bodyweightKg: bodyweightKg(S), activities: activityStimuli(S, now) }
  const reported = new Set(EASY_MUSCLES.map(m => m.id).filter(id => soreActiveOf(S, id, now)))
  const states = easyFatigue(fatigueWithFeedback(workouts, now, opts, S), strengthOf(workouts, now, opts), STRENGTH_FLOOR, reported)
  const rows = EASY_MUSCLES.map(m => ({ id: m.id, name: m.name, state: states[m.id]?.state ?? EASY_STATES.UNKNOWN }))
  const of = state => rows.filter(r => r.state === state)
  return {
    rest: of(EASY_STATES.REST),
    recovering: of(EASY_STATES.RECOVERING),
    ready: of(EASY_STATES.READY).length,
    unknown: of(EASY_STATES.UNKNOWN).length,
    known: rows.length - of(EASY_STATES.UNKNOWN).length,
  }
}

/** 同日设备优先，历史设备读数不遮挡今天的手填记录。 */
export function latestSleep(S, today = todayISO(), readings = xiaomiSummary(S).readings) {
  const manual = healthDayOf(S, today)
  const device = latestDeviceValue(readings, 'xm-sleep-min', today)
  if (device && device.v > 0 && device.v <= 1440 && (device.d === today || manual?.sleep == null)) {
    return { minutes: Math.round(device.v), d: device.d, source: 'device', device: device.device }
  }
  return manual?.sleep != null
    ? { minutes: Math.round(manual.sleep * 60), d: today, source: 'manual', device: null }
    : null
}

/**
 * 今日健康摘要：睡眠、静息心率、体重、体脂、近 7 天训练负荷、恢复状态。
 * 每一项都是「有就读数、没有就是 null」；设备读数与手填分开记来源。
 */
export function todayHealth(S, { today = todayISO(), now = Date.now() } = {}) {
  const readings = xiaomiSummary(S).readings
  const sleep = latestSleep(S, today, readings)
  const resting = latestDeviceValue(readings, 'xm-resting-hr', today)
  const sleepScore = latestDeviceValue(readings, 'xm-sleep-score', today)
  const steps = latestDeviceValue(readings, 'xm-steps', today)
  const from7 = daysAgo(today, 6)
  const week = workoutsOf(S).filter(w => inRange(workoutDay(w), from7, today))
  const load = {
    from: from7, to: today,
    sessions: week.length,
    sets: week.reduce((n, w) => n + setsDone(w), 0),
    volume: Math.round(week.reduce((n, w) => n + workoutVolume(w), 0)),
    todaySessions: week.filter(w => workoutDay(w) === today).length,
  }
  return {
    today,
    sleep,
    sleepScore: sleepScore ? { v: sleepScore.v, d: sleepScore.d } : null,
    restingHr: resting ? { bpm: Math.round(resting.v), d: resting.d, device: resting.device } : null,
    steps: steps ? { n: Math.round(steps.v), d: steps.d } : null,
    weight: latestBodyweight(S, today),
    bodyFat: latestBodyFat(S, today),
    load,
    recovery: recoveryBrief(S, now),
  }
}

/** 这台设备上的数据规模与待处理项（同步状态由页面从 store 读，不在 S 里）。 */
export function dataStatus(S, { today = todayISO() } = {}) {
  const all = workoutsOf(S)
  const exIds = new Set()
  let sets = 0
  for (const w of all) {
    sets += setsDone(w)
    for (const e of w.entries) if (e?.id) exIds.add(e.id)
  }
  // 「最近训练」只认今天之前的记录：日期写错的未来记录不算最近一次。
  const newest = newestPastOf(S, today)
  const days = isMap(S?.healthDays) ? S.healthDays : {}
  const rec = recoverableOf(S)
  const xiaomi = xiaomiSummary(S)
  return {
    sessions: all.length,
    sets,
    exercises: exIds.size,
    lastDate: newest ? workoutDay(newest) : null,
    weightDays: list(S?.bodyweight).length,
    healthDays: Object.values(days).filter(v => isMap(v) && !v.gone).length,
    devices: xiaomi.devices.length,
    lastHealthSyncAt: xiaomi.lastSyncAt || null,
    trash: rec.trash.length,
    conflicts: rec.conflicts.length,
  }
}

/**
 * 本周计划完成度：计划次数与已完成次数都来自 lib/queue.js 的 weekTally（固定周计划按「排了计划的工作日」算，
 * 有浮动周队列时按队列的课次算，自己的训练另计）。没有排计划就是没有计划：planned 为 0 时页面写
 * 「本周没有排计划」，不摆「0 / 0」。这里只读，不改任何状态。
 */
export function weekPlan(S, { today = todayISO() } = {}) {
  const safe = {
    ...S,
    workouts: list(S?.workouts),
    routines: list(S?.routines),
    week: isMap(S?.week) ? S.week : {},
  }
  const tally = weekTally(safe, today)
  const planned = Math.max(0, Number(tally?.planned) || 0)
  const done = Math.max(0, Number(tally?.done) || 0)
  return { planned, done, hasPlan: planned > 0, left: Math.max(0, planned - done) }
}

/**
 * 近 N 天的其它运动（跑步、骑行、球类等，在历史里逐天登记）：次数、天数、总时长、里程与项目分布。
 * 没有记录就是没有；`label` 是 i18n 键（英文原文），由页面用 t() 翻译。
 * 日期晚于今天的登记不算（写错的未来记录不进统计）。
 */
export function activitySummary(S, { days = 30, today = todayISO() } = {}) {
  const from = daysAgo(today, days - 1)
  const all = activitiesOf(S).filter(a => inRange(a.d, from, today))
  const bySport = new Map()
  let minutes = 0, km = 0
  for (const a of all) {
    minutes += a.min
    if (a.km) km += a.km
    const row = bySport.get(a.sport) || { sport: a.sport, label: SPORT_LABEL[a.sport] || SPORT_LABEL.other, sessions: 0, minutes: 0, km: 0 }
    row.sessions += 1
    row.minutes += a.min
    if (a.km) row.km += a.km
    bySport.set(a.sport, row)
  }
  const rows = [...bySport.values()]
    .map(r => ({ ...r, km: Math.round(r.km * 100) / 100 }))
    .sort((a, b) => b.minutes - a.minutes || a.sport.localeCompare(b.sport))
  const newest = all[0] || null
  return {
    window: days, from, to: today,
    sessions: all.length,
    days: new Set(all.map(a => a.d)).size,
    minutes,
    km: Math.round(km * 100) / 100,
    rows,
    lastDate: newest?.d ?? null,
    lastSport: newest ? (SPORT_LABEL[newest.sport] || SPORT_LABEL.other) : null,
  }
}
