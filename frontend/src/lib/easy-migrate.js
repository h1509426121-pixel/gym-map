// 旧版 Easy Pro（schema 1）→ 第四代状态文档的迁移（安全子集）。
//
// 这一层只做**没有歧义**的转换，并且**从不猜测**：
//   · 训练组按 (档案, 日期) 聚合成一次训练，动作按出现顺序成条目，**保留原 set id**（写在 `sid` 上）。
//   · 计重语义显式换算并逐条记录：total / bar 原样是总重量；dumbbell（每只）写成 openGym 的
//     `dbLoad: 'each'`；body 写成自重动作（w 是附加重量）；assisted 只有映射到的动作本身是助力类
//     才写；plates（每侧挂片）**必须给出杠铃重量**才换算成总重量，否则不写。
//   · 计时动作、单侧记录、未知计重方式、没能映射到动作库的动作……一律进 `report.pending`，
//     原记录留在报告里，**不写进新状态、不丢弃**。
//   · 体重（bodyStats.weight）→ 体重记录；体脂 / 骨骼肌 / 围度、计划、其它运动、更正备份、
//     待同步队列本刀不迁，报告里给出条数。
//
// 报告带校验值（已迁移与未迁移各自的 set id 哈希、Σ 重量×次数），便于人工核对「一条不少、一条没改」。
// `complete` 恒为 false：本工具不声称迁移已完成。

import { EXIDX, isAssisted, isBodyweightEq } from './exercises.js'
import { LEGACY_MOVE_EXIDS } from './easy-gymmap-venue.js'

export const MIGRATION_VERSION = 1
const MODES = ['total', 'plates', 'dumbbell', 'assisted', 'bar', 'body']
const BODY_METRICS = ['bodyFat', 'skeletalMuscle', 'chest', 'waist', 'hips']

const isMap = v => !!v && typeof v === 'object' && !Array.isArray(v)
const list = v => (Array.isArray(v) ? v : [])
const num = v => (v == null || v === '' ? null : Number(v))

/** 32 位 FNV-1a：只用来比对两份清单是否一致，不是安全哈希。 */
export function checksum(ids) {
  let h = 0x811c9dc5
  for (const id of ids) {
    const s = String(id)
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0 }
    h ^= 0x2c
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return h.toString(16).padStart(8, '0')
}

/** 旧动作 → openGym 动作 id：先按 slug（preset:xxx），再按动作中文名；都必须真的在动作库里。 */
export function resolveExercise(movement, moveExIds = LEGACY_MOVE_EXIDS) {
  if (!movement) return null
  const id = String(movement.id || '')
  const bySlug = id.startsWith('preset:') ? list(moveExIds[id.slice(7)]) : []
  const byName = list(moveExIds[String(movement.name || '').trim()])
  for (const exId of [...bySlug, ...byName]) if (EXIDX[exId]) return exId
  return null
}

/** 一组记录 → openGym 的组行；换不了就说明原因。 */
export function convertSet(set, movement, exId, barWeights = {}) {
  const reps = num(set.reps)
  if (!Number.isInteger(reps) || reps < 1 || reps > 999) return { pending: 'reps' }
  const mode = String(set.mode || '')
  if (!MODES.includes(mode)) return { pending: 'mode' }
  if (movement?.timed || set.movementId === 'preset:plank') return { pending: 'timed' }
  if (set.perSide || movement?.perSide) return { pending: 'per-side' }
  const setType = set.setType === 'warmup' ? 'warmup' : set.setType === 'work' ? 'work' : null
  if (!setType) return { pending: 'set-type' }
  const weight = num(set.weight)
  if (weight != null && (!Number.isFinite(weight) || weight < 0 || weight > 2000)) return { pending: 'weight' }
  const target = {}
  let w = null
  let conversion = null
  if (mode === 'total' || mode === 'bar') {
    if (weight == null) return { pending: 'weight' }
    w = weight
  } else if (mode === 'body') {
    if (!isBodyweightEq(exId)) return { pending: 'body-mismatch' }
    target.bodyweight = true
    w = weight ?? 0
  } else if (mode === 'dumbbell') {
    if (weight == null) return { pending: 'weight' }
    target.dbLoad = 'each'
    w = weight
    conversion = { from: 'dumbbell', to: 'dbLoad:each', detail: `每只 ${weight} kg` }
  } else if (mode === 'assisted') {
    if (weight == null) return { pending: 'weight' }
    if (!isAssisted(exId)) return { pending: 'assisted-mismatch' }
    w = weight
  } else {
    if (weight == null) return { pending: 'weight' }
    const bar = num(barWeights[set.equipmentId] ?? barWeights[set.movementId] ?? barWeights['*'])
    if (bar == null || !(bar >= 0)) return { pending: 'plates-no-bar' }
    w = bar + 2 * weight
    conversion = { from: 'plates', to: 'total', detail: `${bar} + 2 × ${weight} = ${w}` }
  }
  const row = {
    w, r: reps, done: true, sid: set.id,
    ...(setType === 'warmup' ? { phase: 'warmup' } : {}),
    ...(set.rir != null && Number.isFinite(Number(set.rir)) ? { rir: Number(set.rir) } : {}),
    ...(set.note ? { note: String(set.note) } : {}),
  }
  return { row, target, conversion }
}

/**
 * 迁移一个档案。`barWeights` 给出杠铃重量（按 equipmentId、movementId 或 '*'），
 * 没有就不换算 plates 记录。返回 { state, report }；state 是不带训练历史的其余字段由应用补齐的片段。
 */
export function migrateProfile(backup, { profileId = null, barWeights = {}, moveExIds = LEGACY_MOVE_EXIDS, now = Date.now() } = {}) {
  if (!isMap(backup) || !Array.isArray(backup.profiles) || !Array.isArray(backup.sets)) throw new Error('not-a-backup')
  if (backup._schemaVersion !== undefined && backup._schemaVersion !== 1) throw new Error('unsupported-schema')
  const profiles = backup.profiles.filter(isMap)
  const profile = (profileId && profiles.find(p => p.id === profileId)) || profiles[0]
  if (!profile) throw new Error('no-profile')

  const movements = new Map(list(backup.movements).filter(isMap).map(m => [m.id, m]))
  const own = list(backup.sets).filter(s => isMap(s) && s.profileId === profile.id && typeof s.day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s.day))
  const ordered = own.map((s, i) => [s, i]).sort((a, b) => (a[0].day < b[0].day ? -1 : a[0].day > b[0].day ? 1 : a[1] - b[1])).map(([s]) => s)

  const byDay = new Map()
  const pending = [], conversions = [], unmapped = new Map()
  const migratedIds = [], pendingIds = []
  let sumWR = 0, pendingSumWR = 0, migratedSets = 0

  for (const set of ordered) {
    const movement = movements.get(set.movementId) || null
    const exId = resolveExercise(movement, moveExIds)
    const wr = (num(set.weight) ?? 0) * (num(set.reps) ?? 0)
    if (!exId) {
      const hit = unmapped.get(set.movementId) || { id: set.movementId, name: movement?.name || '', count: 0 }
      hit.count += 1
      unmapped.set(set.movementId, hit)
      pending.push({ id: set.id, day: set.day, movementId: set.movementId, reason: 'unmapped-movement' })
      pendingIds.push(set.id); pendingSumWR += wr
      continue
    }
    const out = convertSet(set, movement, exId, barWeights)
    if (out.pending) {
      pending.push({ id: set.id, day: set.day, movementId: set.movementId, reason: out.pending })
      pendingIds.push(set.id); pendingSumWR += wr
      continue
    }
    migratedIds.push(set.id)
    migratedSets += 1
    sumWR += out.row.w * out.row.r
    if (out.conversion) conversions.push({ id: set.id, ...out.conversion })
    if (!byDay.has(set.day)) byDay.set(set.day, { order: [], entries: new Map() })
    const bucket = byDay.get(set.day)
    if (!bucket.entries.has(exId)) {
      bucket.entries.set(exId, { id: exId, target: { mode: 'reps', ...out.target }, sets: [] })
      bucket.order.push(exId)
    }
    bucket.entries.get(exId).sets.push(out.row)
  }

  const workouts = [...byDay.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([day, bucket]) => {
    const at = Date.parse(day + 'T12:00:00')
    return { id: `mig-${profile.id}-${day}`, d: day, start: at, end: at, name: '', routineIds: [], entries: bucket.order.map(id => bucket.entries.get(id)) }
  })

  const bodyRows = list(backup.bodyStats).filter(b => isMap(b) && b.profileId === profile.id)
  const bodyweight = bodyRows.filter(b => num(b.weight) > 0 && typeof b.day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(b.day))
    .map(b => ({ d: b.day, w: Number(b.weight), t: 0 }))

  const state = { unit: 'kg', workouts, bodyweight, routines: [], week: {}, customEx: [], gymMaps: {} }
  const report = {
    version: MIGRATION_VERSION,
    at: now,
    complete: false,
    profile: { id: profile.id, name: profile.name || '' },
    source: {
      profiles: profiles.length, sets: own.length, movements: movements.size,
      bodyStats: bodyRows.length, plans: list(backup.plans).length, sports: list(backup.sports).length,
      activities: list(backup.activities).length, correctionBackups: list(backup.correctionBackups).length,
    },
    migrated: { workouts: workouts.length, entries: workouts.reduce((n, w) => n + w.entries.length, 0), sets: migratedSets, weighIns: bodyweight.length },
    checksums: {
      setIds: checksum([...migratedIds].sort()),
      sumWR: Math.round(sumWR * 100) / 100,
      pendingSetIds: checksum([...pendingIds].sort()),
      pendingSumWR: Math.round(pendingSumWR * 100) / 100,
    },
    conversions,
    pending,
    unmappedMovements: [...unmapped.values()],
    notMigrated: {
      bodyMetrics: bodyRows.filter(b => BODY_METRICS.some(k => num(b[k]) != null)).length,
      plans: list(backup.plans).length,
      sports: list(backup.sports).length,
      activities: list(backup.activities).length,
      correctionBackups: list(backup.correctionBackups).length,
    },
    notes: [
      '训练时长未知：旧数据没有训练起止时间，迁移后的训练时长为 0。',
      '体重记录没有时间：按当天一条写入，时间戳为 0。',
      '未迁移的记录原样保留在本报告的 pending 里，旧版数据仍是唯一来源。',
    ],
  }
  return { state, report }
}
