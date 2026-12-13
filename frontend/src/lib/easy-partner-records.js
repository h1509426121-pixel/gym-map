// 健身搭子 · 代记记录：创建时即定归属；本机待发箱；授权投递（幂等、离线可排队）；
// 主人按游标拉回并入**自己的**历史。
//
// 规则（与 scripts/sql/easy_v2_partner_records.sql 的服务端规则一致，客户端只是先自检）：
//   · 归属在创建时定死：`owner` 是记录所属账户，`by` 是代记人；不靠训练结束后的拆分。
//   · 只带训练记录：组里的字段走白名单；归属字段与身体 / 健康字段一律不带。
//   · 幂等：记录 id 在创建时生成并保持不变；重复提交不会多出一条。
//   · 离线：记录先写本机待发箱，联网后投递；服务端拒绝（未授权 / 不合规）时记录留在本机并说明原因。
//   · 主人按游标拉回；响应丢了可以按同一游标再取一次，不会丢；并入时按记录 id 去重。

const ALLOWED_SET_FIELDS = ['w', 'r', 'sec', 'min', 'speed', 'incline', 'level', 'm', 'rir', 'rpe', 'note', 'type', 'done', 't', 'sides', 'id']
const FORBIDDEN_KEYS = ['owner_id', 'user_id', 'weight', 'bodyweight', 'bodyFat', 'measurements', 'healthDays', 'xiaomiReadings']
const MAX_PAYLOAD_CHARS = 65536

const isMap = v => !!v && typeof v === 'object' && !Array.isArray(v)
const isDay = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)

export const makeRecordId = (by, now, salt) => `pr-${String(by).slice(0, 8)}-${Number(now).toString(36)}-${String(salt)}`

/** 一条代记记录。`owner` 与 `by` 必须是两个不同的账户。 */
export function createPartnerSet({ owner, by, sessionId, d, start, exId, set, now = Date.now(), salt = Math.random().toString(36).slice(2, 8), id = null }) {
  if (typeof owner !== 'string' || !owner || typeof by !== 'string' || !by || owner === by) throw new Error('INVALID_OWNER')
  const clean = {}
  for (const k of ALLOWED_SET_FIELDS) if (set && set[k] !== undefined) clean[k] = set[k]
  const rec = { id: id || makeRecordId(by, now, salt), owner, by, at: now, payload: { kind: 'set', sessionId: String(sessionId), d, start: Number(start) || 0, exId: String(exId), set: clean } }
  if (!validPartnerRecord(rec)) throw new Error('INVALID_RECORD')
  return rec
}

export function validPartnerRecord(rec) {
  if (!isMap(rec) || typeof rec.id !== 'string' || !rec.id.length || rec.id.length > 250) return false
  if (typeof rec.owner !== 'string' || !rec.owner || typeof rec.by !== 'string' || !rec.by || rec.owner === rec.by) return false
  const p = rec.payload
  if (!isMap(p) || p.kind !== 'set' || typeof p.exId !== 'string' || !p.exId || !isDay(p.d) || !isMap(p.set)) return false
  if (typeof p.sessionId !== 'string' || !p.sessionId) return false
  for (const k of Object.keys(p)) if (FORBIDDEN_KEYS.includes(k)) return false
  for (const k of Object.keys(p.set)) if (FORBIDDEN_KEYS.includes(k) || !ALLOWED_SET_FIELDS.includes(k)) return false
  return JSON.stringify(p).length <= MAX_PAYLOAD_CHARS
}

// ── 本机待发箱（按记录所属账户分箱；只在这台设备上，不进同步文档） ─────────────────────
export const outboxKey = ownerId => `easy_partner_outbox_v1:${ownerId}`

export function readOutbox(storage, ownerId) {
  let raw = null
  try { raw = storage.getItem(outboxKey(ownerId)) } catch { return { records: [], rejected: [] } }
  if (!raw) return { records: [], rejected: [] }
  let box = null
  try { box = JSON.parse(raw) } catch { return { records: [], rejected: [] } }
  return {
    records: Array.isArray(box?.records) ? box.records.filter(validPartnerRecord) : [],
    rejected: Array.isArray(box?.rejected) ? box.rejected.filter(isMap) : [],
  }
}

export function writeOutbox(storage, ownerId, box) {
  try { storage.setItem(outboxKey(ownerId), JSON.stringify(box)); return true } catch { return false }
}

/** 入箱。同一 id 只留一条（重复提交不会多）。存不下时返回 false —— 调用方必须如实告诉用户。 */
export function enqueueRecord(storage, ownerId, rec) {
  if (!validPartnerRecord(rec) || rec.owner !== ownerId) return false
  const box = readOutbox(storage, ownerId)
  if (!box.records.some(r => r.id === rec.id)) box.records.push(rec)
  return writeOutbox(storage, ownerId, box)
}

export const pendingCount = (storage, ownerId) => readOutbox(storage, ownerId).records.length

/**
 * 投递待发箱。服务端整批拒绝（未授权等）时抛出错误，记录原样留在箱里；
 * 单条被拒（不合规）时移进 `rejected` 并带原因；服务端没提到的记录继续留在箱里等下次。
 */
export async function flushOutbox({ storage, rpc, ownerId, by, batch = 50 }) {
  const mine = r => r.owner === ownerId && (!by || r.by === by)
  const head = readOutbox(storage, ownerId).records.filter(mine).slice(0, batch)
  if (!head.length) return { sent: 0, rejected: 0, pending: 0 }
  const res = await rpc('easy_v2_partner_record_push', { p_owner: ownerId, p_records: head.map(r => ({ id: r.id, payload: r.payload })) })
  if (!isMap(res) || res.owner_id !== ownerId || !Array.isArray(res.accepted) || !Array.isArray(res.rejected)) throw new Error('云端返回的数据格式有误。')
  const accepted = new Set(res.accepted.map(String))
  const rejected = new Map(res.rejected.filter(isMap).map(x => [String(x.id), String(x.reason || 'REJECTED')]))
  // 请求期间仍可连续记组。只从最新待发箱移除本批已确认的记录。
  const ids = new Set(head.map(r => r.id))
  const box = readOutbox(storage, ownerId)
  let sent = 0, failed = 0
  box.records = box.records.filter(r => {
    if (!mine(r) || !ids.has(r.id)) return true
    if (accepted.has(r.id)) { sent++; return false }
    if (!rejected.has(r.id)) return true
    box.rejected.push({ ...r, reason: rejected.get(r.id) })
    failed++
    return false
  })
  if (!writeOutbox(storage, ownerId, box)) throw new Error('无法更新本机待发箱，稍后会重新确认送达情况。')
  return { sent, rejected: failed, pending: box.records.filter(mine).length }
}

export function pendingOwners(storage, by) {
  const prefix = outboxKey('')
  const owners = []
  if (!by) return owners
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i)
    if (!key?.startsWith(prefix)) continue
    const owner = key.slice(prefix.length)
    if (readOutbox(storage, owner).records.some(r => r.by === by && r.owner === owner)) owners.push(owner)
  }
  return owners
}

// ── 这台设备上次给搭子记的组（推荐用；只含训练数据，只在本机） ─────────────────────────
export const lastSetsKey = ownerId => `easy_partner_last_sets_v1:${ownerId}`

export function rememberLastSet(storage, ownerId, exId, set, d) {
  let map = {}
  try { map = JSON.parse(storage.getItem(lastSetsKey(ownerId)) || '{}') || {} } catch { map = {} }
  const row = {}
  for (const k of ['w', 'r', 'sec', 'min']) if (set && set[k] != null) row[k] = set[k]
  map[String(exId)] = { ...row, d }
  try { storage.setItem(lastSetsKey(ownerId), JSON.stringify(map)); return true } catch { return false }
}

export function lastSetFor(storage, ownerId, exId) {
  try { const map = JSON.parse(storage.getItem(lastSetsKey(ownerId)) || '{}') || {}; return map?.[String(exId)] ?? null } catch { return null }
}

// ── 主人一侧：按游标拉回 ────────────────────────────────────────────────────────────
export const inboxCursorKey = ownerId => `easy_partner_inbox_cursor_v1:${ownerId}`

export function readCursor(storage, ownerId) {
  try { const n = Number(storage.getItem(inboxCursorKey(ownerId))); return Number.isSafeInteger(n) && n > 0 ? n : 0 } catch { return 0 }
}
export function writeCursor(storage, ownerId, seq) {
  try { storage.setItem(inboxCursorKey(ownerId), String(Number(seq) || 0)); return true } catch { return false }
}

export async function pullPartnerRecords({ storage, rpc, ownerId, limit = 200 }) {
  const r = await rpc('easy_v2_partner_record_pull', { p_since_seq: readCursor(storage, ownerId), p_limit: limit })
  if (!isMap(r) || String(r.owner_id) !== String(ownerId) || !Array.isArray(r.records) || !Number.isSafeInteger(r.server_seq)) throw new Error('云端返回的数据格式有误。')
  return { records: r.records, serverSeq: r.server_seq }
}

/**
 * 把别人给自己代记的记录并进**自己的**状态（call inside store.update）。
 * 按场次聚成一次训练；按记录 id 去重；每组带着 `pid`（记录 id）与 `by`（代记人）。
 * 返回 { added, skipped }。
 */
export function mergePartnerRecords(S, records, { ownerId }) {
  if (!Array.isArray(S.workouts)) S.workouts = []
  const seen = new Set()
  for (const w of S.workouts) for (const e of w?.entries || []) for (const s of e?.sets || []) if (s?.pid) seen.add(s.pid)
  let added = 0, skipped = 0
  const fresh = new Map()
  for (const r of records || []) {
    const rec = { id: r?.id, owner: ownerId, by: r?.created_by, payload: r?.payload }
    if (!validPartnerRecord(rec) || seen.has(rec.id)) { skipped += 1; continue }
    seen.add(rec.id)
    const p = rec.payload
    const wid = `duo-${p.sessionId}`
    let w = fresh.get(wid) || S.workouts.find(x => x?.id === wid)
    if (!w) {
      w = { id: wid, d: p.d, start: p.start || 0, end: p.start || 0, name: '双人训练', routineIds: [], duo: true, entries: [] }
      S.workouts.push(w)
      fresh.set(wid, w)
    }
    let entry = w.entries.find(e => e.id === p.exId)
    if (!entry) { entry = { id: p.exId, target: {}, sets: [] }; w.entries.push(entry) }
    entry.sets.push({ ...p.set, done: true, pid: rec.id, by: rec.by })
    added += 1
  }
  return { added, skipped }
}
