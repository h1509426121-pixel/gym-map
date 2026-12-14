// 数据首页的统计读取层：本周 / 累计训练与「近期进步 · 近 30 天」。
//
// 口径照旧版原样移植（旧底座 src/journal/history-report.js 的 renderDataOverview，与
// src/record-core.js 的 growthEligible / growthKey / growthDimensions / growthSummary），判定不改：
//   · 记录组数 = 记下来的每一组：热身组、缺组别标记的、换算不出重量的旧记录都算。
//   · 训练天数 = 训练日期去重；其它运动（已记录运动日期）同样算一天。
//   · 本周 = 周一到今天（旧版 GymPlans.currentWeekDates(end, localDate)[1]）。
//   · 近期进步 = 同一动作 + 同一计重方式 + 同一器械 + 同一单侧标记，按「同次数比重量 / 同重量比次数 /
//     计时比时长 / 助力比更少助力」比较；单位各自保留（kg / kg/侧 / kg/只 / 秒 / 次）。
//   · 没有足够证据的记录（没有器械归属、组别是热身、重量换不出来、备注标了待确认）不参与进步比较。
//
// 读两边：账户有权限查看的**原始旧训练组**（lib/easy-account.js 按账户隔离的缓存）与新版记录
// （S.workouts）。已经迁进新版的旧组用原始训练组 id（新版行上的 sid）去重，只算一次。
//
// 纯函数：不碰 DOM、不改状态、不读存储；时间由调用方注入（today），测试直接喂数据。

import { LEGACY_PRESET_MOVES } from './easy-legacy-moves.js'
import { LEGACY_EQUIPMENT } from './easy-gymmap-venue.js'
import { isAssisted } from './exercises.js'
import { workoutDay } from './history.js'
import { hasCompletedWork, isSideSet, modeForSet, phaseForSet } from './workout-model.js'
import { todayISO } from './format.js'

const list = v => (Array.isArray(v) ? v : [])
const isMap = v => !!v && typeof v === 'object' && !Array.isArray(v)
const pad = n => String(n).padStart(2, '0')
const isoOf = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const isDay = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)

/** 旧版周起始：周一（weekdayNumber 周一=1 … 周日=7，currentWeekDates(end)[1] 就是周一）。 */
export function legacyWeekStart(today) {
  if (!isDay(today)) return null
  const [y, m, d] = today.split('-').map(Number)
  const dow = new Date(y, m - 1, d).getDay()
  const weekday = dow === 0 ? 7 : dow
  return isoOf(new Date(y, m - 1, d + (1 - weekday)))
}

/** 「近 30 天」窗口的起点：今天往前 29 天（旧版 localDate(new Date(y, m - 1, d - 29))）。 */
export function recentWindowStart(today) {
  if (!isDay(today)) return null
  const [y, m, d] = today.split('-').map(Number)
  return isoOf(new Date(y, m - 1, d - 29))
}

// ---- 旧版 canonicalExercise：器械动作的名字与内置预置动作相同时，equipment:<器械 id> 归到那个预置动作 ----
let aliases = null
export function canonicalMove(id) {
  if (!aliases) {
    const byName = new Map(LEGACY_PRESET_MOVES.map(move => [move.name, move]))
    aliases = new Map()
    for (const point of list(LEGACY_EQUIPMENT?.equipment)) {
      if (!point || typeof point.id !== 'string') continue
      const shared = byName.get(point.actionName)
      if (shared) aliases.set(`equipment:${point.id}`, shared.id)
    }
  }
  return aliases.get(id) ?? id
}

/** 旧版 venueEquipment：场馆器械 id 形如 venue:<场馆>:<器械|unknown>；unknown 不是已核对的器械。 */
const venueEquipment = id => {
  const m = typeof id === 'string' && /^venue:([a-z0-9-]{8,80}):([a-z0-9-]{8,80}|unknown)$/.exec(id)
  return m ? { venue: m[1], equipment: m[2], known: m[2] !== 'unknown' } : null
}

// ---- 旧版同条件比较（src/record-core.js） ------------------------------------------------------
const UNCERTAIN = /估计|待确认|待核|重量待补/
const WEIGHT_MODES = ['total', 'plates', 'dumbbell', 'assisted']

/** 一条记录够不够证据参与力量进步比较（旧版 growthEligible）。 */
export function growthEligible(s, { timed = false } = {}) {
  if (!s?.profileId || !s.movementId || s.setType === 'warmup' || UNCERTAIN.test(s.note || '')) return false
  if (!Number.isInteger(s.reps) || s.reps < 1 || s.reps > 999) return false
  if (!(timed || (WEIGHT_MODES.includes(s.mode) && Number.isFinite(s.weight) && s.weight >= 0))) return false
  // 新版不在训练组上记器械（它没有这个字段），器械归属不是它的证据：按动作 + 计重方式 + 单侧 +
  // 重量/次数比较。旧记录照旧版原样要求器械归属，认不出是哪个器械的旧组不参与比较。
  if (s.source === 'new') return true
  return venueEquipment(s.equipmentId)?.known !== false && Boolean(s.equipmentId || (timed && s.mode === 'body'))
}

/** 同条件分组键：档案 + 动作 + 器械 + 计重方式 + 是否单侧。 */
export const growthKey = (s, canonical = id => id) =>
  `${s.profileId}\u0001${canonical(s.movementId)}\u0001${s.equipmentId || null}\u0001${s.mode}\u0001${Boolean(s.perSide)}`

/** 这条记录能比什么：计时比时长；否则「同次数比重量」与「同重量比次数」两条。 */
export function growthDimensions(s, timed = false) {
  if (timed) return [{ type: 'duration', metric: 'reps', basis: null, unit: ' 秒', lower: false }]
  const lower = s.mode === 'assisted'
  const unit = s.mode === 'plates' ? ' kg/侧' : s.mode === 'dumbbell' ? ' kg/只' : ' kg'
  return [
    { type: lower ? 'assistance' : 'weight', metric: 'weight', basis: s.reps, unit, lower },
    { type: 'reps', metric: 'reps', basis: s.weight, unit: ' 次', lower: false },
  ]
}

const better = (d, x, y) => (d.lower ? x < y : x > y)
const describeGrowth = (d, from, to) => ({
  from, to, delta: Math.round(Math.abs(to - from) * 100) / 100, type: d.type, unit: d.unit, basis: d.basis,
})

/**
 * 窗口内的同条件进步（旧版 growthSummary）：每天先取该条件下最好的一组，再沿日期走一遍，
 * 只有真的超过此前最好成绩的才计入；窗口内的第一次突破给出「从哪来」，最后一次给出「到哪去」。
 */
export function growthSummary(rows, { start, end, canonical = id => id, isTimed = () => false } = {}) {
  const groups = new Map(), unique = new Map()
  for (const s of list(rows)) {
    const timed = isTimed(s)
    if (!s.day || s.day > end || !growthEligible(s, { timed })) continue
    const group = growthKey(s, canonical)
    for (const d of growthDimensions(s, timed)) {
      // 键用拼接（\u0001 分隔，各段不会含它）：原来每条记录每个维度都要 JSON.stringify 一次，
      // 6000 条记录就是两万多次数组分配，是数据页打开时最大的一块主线程时间。
      const k = `${group}\u0001${d.type}\u0001${d.basis}`
      let g = groups.get(k)
      if (!g) { g = { group, d, days: new Map() }; groups.set(k, g) }
      const prior = g.days.get(s.day)
      if (!prior || better(d, s[d.metric], prior[d.metric])) g.days.set(s.day, s)
    }
  }
  for (const { group, d, days } of groups.values()) {
    let best = null, from = null, latest = null
    // 日期是定宽的 ISO 串，直接比大小就是按时间先后（localeCompare 在这里只是慢）。
    for (const [, s] of [...days].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))) {
      const v = s[d.metric]
      if (best === null) { best = v; continue }
      if (!better(d, v, best)) continue
      if (s.day >= start) { if (from === null) from = best; latest = s }
      best = v
    }
    if (!latest || from === null) continue
    const result = { ...describeGrowth(d, from, latest[d.metric]), set: latest }
    if (!result.delta) continue
    const k = `${group}\u0001${d.type}`, old = unique.get(k)
    if (!old || result.delta > old.delta || (result.delta === old.delta && result.set.day > old.set.day)) unique.set(k, result)
  }
  return [...unique.values()].sort((a, b) => b.set.day.localeCompare(a.set.day) || a.type.localeCompare(b.type))
}

// ---- 两边的记录 → 同一套比较字段 -----------------------------------------------------------

/** 原始旧训练组 → 比较用的记录（字段与旧版一致，不改任何值）。 */
export function legacyRecord(row, profileId = null) {
  if (!isMap(row)) return null
  const movementId = row.movementId ?? null
  let equipmentId = row.equipmentId ?? null
  // 旧版 normalizeData：movementId 是 equipment:<器械 id> 时，器械归属默认就是它。
  if (equipmentId == null && typeof movementId === 'string' && movementId.startsWith('equipment:')) {
    equipmentId = movementId.slice('equipment:'.length)
  }
  return {
    id: row.id ?? null,
    profileId: row.profileId ?? profileId,
    day: row.day ?? null,
    movementId,
    equipmentId,
    mode: row.mode ?? null,
    perSide: Boolean(row.perSide),
    setType: row.setType ?? null,
    reps: row.reps ?? null,
    weight: row.weight ?? null,
    note: row.note ?? '',
    timed: Boolean(row.timed),
    name: row.name ?? null,
    source: 'legacy',
  }
}

/** 新版一行的计重方式：每只哑铃 / 助力 / 自重 / 总重量。 */
function weightModeOf(exId, target) {
  if (target.dbLoad === 'each') return 'dumbbell'
  if (isAssisted(exId)) return 'assisted'
  if (target.bodyweight) return 'body'
  return 'total'
}

/**
 * 新版一行 → 比较用的记录。证据不足就是 null（不参与力量进步）：
 * 没做完的行、有氧 / 里程行、左右不一致的单侧行、读不出次数或重量的行。
 */
export function newRowRecord(workout, entry, row, profileId = null, day = workoutDay(workout)) {
  if (!isMap(row) || row.done !== true) return null
  const movementId = entry?.id ?? null
  if (!day || !movementId) return null
  const target = isMap(entry.target) ? entry.target : {}
  const mode = modeForSet(row, target)
  if (mode !== 'reps' && mode !== 'time') return null
  const timed = mode === 'time'
  let reps = null, weight = null
  if (timed) {
    reps = row.sec ?? null
    weight = row.w ?? null
  } else if (isSideSet(row)) {
    // 旧版单侧记录的 reps 是**每侧**次数；新版单侧行的 r 是两侧之和。左右不一样就没法确定每侧是多少。
    const L = row.sides.L, R = row.sides.R
    if (L.r !== R.r || L.w !== R.w) return null
    reps = L.r
    weight = L.w
  } else {
    reps = row.r ?? null
    weight = row.w ?? null
  }
  return {
    id: row.sid ?? null,
    // 新版记录按动作 id 分组，档案只用来把两边分开：本机模式没有账户就用一个固定的占位。
    profileId: profileId ?? 'local',
    day,
    movementId,
    // 新版不在训练组上记器械：分组键里这一项恒为空，所以新版记录只和同条件的其它新版记录比较。
    equipmentId: null,
    mode: timed ? 'body' : weightModeOf(movementId, target),
    perSide: !timed && (isSideSet(row) || target.side === true),
    setType: phaseForSet(row) === 'warmup' ? 'warmup' : 'work',
    reps,
    weight,
    note: row.note ?? '',
    timed,
    name: null,
    source: 'new',
  }
}

/**
 * 两边的记录并成一份：原始旧训练组 + 新版里**不是**从旧组迁过来的行（用 sid 去重）。
 * 迁进新版的旧组一律以原始记录为准，不算两次。
 */
export function comparableRecords({ legacyRows = [], workouts = [], profileId = null, today = null } = {}) {
  const legacy = list(legacyRows)
    .map(row => legacyRecord(row, profileId))
    .filter(row => row && isDay(row.day) && (!today || row.day <= today))
  const legacyIds = new Set(legacy.map(row => String(row.id)))
  const out = [...legacy]
  for (const workout of list(workouts)) {
    // 这一堂的日期只算一次：原来每一组都重新解析一遍日期（6000 组就是 6000 次）。
    const day = workoutDay(workout)
    for (const entry of list(workout?.entries)) {
      for (const row of list(entry?.sets)) {
        if (row?.sid != null && legacyIds.has(String(row.sid))) continue
        const record = newRowRecord(workout, entry, row, profileId, day)
        if (record && (!today || record.day <= today)) out.push(record)
      }
    }
  }
  return out
}

/**
 * 本周 / 累计：训练天数（按日期去重，含其它运动的日子）与记录组数。
 * 旧记录按原始行数算，新版按已完成且不是从旧组迁过来的行算。
 */
export function trainingTotals({ legacyRows = [], sportDays = [], workouts = [], today = todayISO() } = {}) {
  const legacy = list(legacyRows).filter(row => isMap(row) && isDay(row.day) && row.day <= today)
  const legacyIds = new Set(legacy.map(row => String(row.id)))
  const setDays = []
  for (const row of legacy) setDays.push(row.day)
  for (const workout of list(workouts)) {
    const day = workoutDay(workout)
    if (!day || day > today) continue
    for (const entry of list(workout?.entries)) {
      for (const row of list(entry?.sets)) {
        if (row?.sid != null && legacyIds.has(String(row.sid))) continue
        if (!hasCompletedWork(row)) continue
        setDays.push(day)
      }
    }
  }
  const sports = list(sportDays).filter(day => isDay(day) && day <= today)
  const start = legacyWeekStart(today)
  const daysOf = from => {
    const seen = new Set()
    for (const day of setDays) if (!from || day >= from) seen.add(day)
    for (const day of sports) if (!from || day >= from) seen.add(day)
    return seen.size
  }
  const setsOf = from => {
    let n = 0
    for (const day of setDays) if (!from || day >= from) n++
    return n
  }
  return {
    today,
    weekStart: start,
    week: { days: daysOf(start), sets: setsOf(start) },
    all: { days: daysOf(''), sets: setDays.length },
  }
}

/**
 * 「近期进步 · 近 30 天」：窗口内最多 limit 条同条件进步（按发生日期从新到旧）。
 * 每条给出动作名（或动作 id）、符号与幅度、单位——与旧版数据页的写法一致。
 */
export function recentProgress({ legacyRows = [], workouts = [], today = todayISO(), profileId = null, limit = 3 } = {}) {
  const start = recentWindowStart(today)
  const rows = comparableRecords({ legacyRows, workouts, profileId, today })
  const growth = growthSummary(rows, { start, end: today, canonical: canonicalMove, isTimed: row => row.timed })
  return growth.slice(0, limit).map(g => ({
    key: JSON.stringify([g.set.movementId, g.type, g.set.day]),
    name: g.set.name ?? null,
    movementId: g.set.movementId,
    day: g.set.day,
    type: g.type,
    from: g.from,
    to: g.to,
    delta: g.delta,
    unit: g.unit,
    text: (g.type === 'assistance' ? '−' : '+') + Math.abs(Number((g.to - g.from).toFixed(2))) + g.unit,
  }))
}
