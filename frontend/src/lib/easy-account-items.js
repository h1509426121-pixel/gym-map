// 统一账户的历史数据：把现有 Supabase 账户里的**全部**记录读出来，换成 Easy Pro 的状态。
//
// 现有账户（easy_private.account_items）里是旧版 Easy Pro 的记录：profile / movement / set /
// activity（body:、plan:、sport:、其它）/ health（manual:）/ measurement / backup。
// 这里只读、从不写回：读取 → 按旧版备份的形状拼回去 → 交给 lib/easy-migrate.js 的同一套转换
// （只做没有歧义的换算，读不出来的进报告，不猜、不丢）。
//
// 为什么不直接写回去：新旧两套客户端共用同一个账户表时，旧客户端会把不认识的记录当成自己的
// 数据处理（显示、覆盖、删除），也会把整份记录塞进本机缓存；所以新底座对这张表**只读**，
// 新数据走独立的文档同步（easy-account-doc.js），互不干扰。

import { migrateProfile } from './easy-migrate.js'

export const ITEM_KINDS = Object.freeze(['profile', 'movement', 'set', 'activity', 'backup', 'health', 'measurement'])

const isMap = v => !!v && typeof v === 'object' && !Array.isArray(v)

export function validRow(row) {
  return isMap(row) && ITEM_KINDS.includes(row.kind) && typeof row.item_id === 'string' && row.item_id.length > 0 && row.item_id.length <= 250 &&
    typeof row.deleted === 'boolean' && Number.isSafeInteger(row.seq) && row.seq > 0 && (row.deleted || isMap(row.payload))
}

/** 分页读完账户里的每一条记录（含墓碑）。服务端每页最多 100 条；`since` 之后没有新记录就只读到空。 */
export async function pullAllItems(rpc, ownerId, { pageSize = 100, maxPages = 50, since: from = 0 } = {}) {
  const rows = []
  let since = Number.isSafeInteger(from) && from > 0 ? from : 0
  for (let page = 0; page < maxPages; page++) {
    const r = await rpc('easy_v2_pull', { p_since: since, p_limit: pageSize })
    if (!isMap(r) || String(r.owner_id) !== String(ownerId) || !Array.isArray(r.items) || !Number.isSafeInteger(r.server_seq) ||
      r.server_seq < since || typeof r.has_more !== 'boolean' || r.items.length > pageSize) throw new Error('云端返回的数据格式有误。')
    let last = since
    for (const row of r.items) {
      if (!validRow(row) || row.seq <= last) throw new Error('云端返回的数据格式有误。')
      last = row.seq
      rows.push({ kind: row.kind, item_id: row.item_id, payload: row.deleted ? {} : row.payload, deleted: row.deleted, seq: row.seq })
    }
    if (last !== r.server_seq || (r.has_more && last === since)) throw new Error('云端返回的数据格式有误。')
    since = r.server_seq
    if (!r.has_more) return { rows, serverSeq: since }
  }
  throw new Error('云端数据页数超出上限，请联系管理员。')
}

const isBody = row => String(row.item_id).startsWith('body:') || row.payload?.entryType === 'body'
const isPlan = row => String(row.item_id).startsWith('plan:') || row.payload?.entryType === 'plan' || row.payload?.entryType === 'planDay'
const isSport = row => String(row.item_id).startsWith('sport:') || row.payload?.entryType === 'sport'

/** 账户记录 → 旧版备份的形状（migrateProfile 认的那一种），并数清每类有多少条。 */
export function buildLegacyBackup(rows) {
  const live = (rows || []).filter(r => validRow(r) && !r.deleted)
  const of = kind => live.filter(r => r.kind === kind)
  const activities = of('activity')
  const manualHealth = {}
  for (const row of of('health')) if (String(row.item_id).startsWith('manual:')) manualHealth[row.item_id] = { payload: row.payload, seq: row.seq }
  const backup = {
    _schemaVersion: 1,
    profiles: of('profile').map(r => r.payload),
    movements: of('movement').map(r => r.payload),
    sets: of('set').map(r => r.payload),
    bodyStats: activities.filter(isBody).map(r => r.payload),
    plans: activities.filter(isPlan).map(r => r.payload),
    sports: activities.filter(isSport).map(r => r.payload),
    activities: activities.filter(r => !isBody(r) && !isPlan(r) && !isSport(r)).map(r => r.payload),
    _manualHealth: manualHealth,
  }
  const counts = {
    profiles: backup.profiles.length,
    movements: backup.movements.length,
    sets: backup.sets.length,
    bodyStats: backup.bodyStats.length,
    plans: backup.plans.length,
    sports: backup.sports.length,
    activities: backup.activities.length,
    manualHealth: Object.keys(manualHealth).length,
    measurements: of('measurement').length,
    backups: of('backup').length,
    tombstones: (rows || []).filter(r => validRow(r) && r.deleted).length,
  }
  return { backup, counts }
}

/**
 * 读到的账户记录 → Easy Pro 状态片段 + 报告。
 * 一个账户只对应一个本人档案：优先用账户自己的 legacy_profile_id；没有就只有在恰好一个档案时才用，
 * 有多个又认不出是哪个时不猜，整份进报告（`ambiguous-profile`）。
 */
export function migrateAccountRows(rows, { profileId = null, barWeights = {}, now = Date.now() } = {}) {
  const { backup, counts } = buildLegacyBackup(rows)
  const profiles = backup.profiles
  let chosen = null
  if (profileId && profiles.some(p => String(p.id) === String(profileId))) chosen = String(profileId)
  else if (!profileId && profiles.length === 1) chosen = String(profiles[0].id)
  if (!chosen) {
    return { state: null, profileId: null, counts, report: { complete: false, reason: profiles.length ? 'ambiguous-profile' : 'no-profile', pending: [], counts } }
  }
  const { state, report } = migrateProfile(backup, { profileId: chosen, barWeights, now })
  return { state, profileId: chosen, counts, report: { ...report, complete: false, counts } }
}
