// 这台设备上的**旧版** Easy Pro 数据（旧版应用写进 localStorage 的那份）→ 旧版备份的形状。
//
// 为什么需要它：旧版应用和统一底座在同一个地址下运行，但两边的存储键不同名。升级到统一底座之后，
// 旧版本机数据原样留在这台设备上——其中身体数据、训练计划、其它运动这些内容**从来没有进过账户表**
// （账户表里只有训练人、训练组和自定义动作），所以只靠登录读账户是读不回它们的。
// 这里只读：把这些键原样读出来，交给 lib/easy-migrate.js 的同一套转换（只做没有歧义的换算）。
// 旧版的键一个都不改、不删；导入是叠加的（lib/easy-migrate-import.js），可以撤销。
//
// 旧版的键（第三代 src/app-settings.js 与 src/account/storage-scope.mjs）：
//   · 本机模式：gym-map-training-v1
//   · 账户模式：easy-pro-account-scope:<账户 id>:gym-map-training-v1（健康记录在这份状态里的 _manualHealth）
//   · 本机模式的健康记录：gym-map-health-local-v1（整份）+ gym-map-health-local-v1:<kind>:<id>[:<日期>]（逐条）

export const LEGACY_TRAINING_KEY = 'gym-map-training-v1'
export const LEGACY_SCOPE_PREFIX = 'easy-pro-account-scope:'
export const LEGACY_HEALTH_KEY = 'gym-map-health-local-v1'

const TRAINING_ARRAYS = ['profiles', 'movements', 'sets', 'activities', 'sports', 'bodyStats', 'plans', 'correctionBackups']
const isMap = v => !!v && typeof v === 'object' && !Array.isArray(v)
const list = v => (Array.isArray(v) ? v : [])

function readJson(storage, key) {
  let text = null
  try { text = storage.getItem(key) } catch { return null }
  if (!text) return null
  try { const v = JSON.parse(text); return isMap(v) ? v : null } catch { return null }
}

function keysOf(storage) {
  const out = []
  try { for (let i = 0; i < storage.length; i++) { const k = storage.key(i); if (typeof k === 'string') out.push(k) } } catch { /* 存储不可用：当作没有 */ }
  return out
}

/** 一份旧版训练状态 → 可以直接交给 migrateProfile 的备份形状；不是旧版训练状态就返回 null。 */
function trainingSource(storage, key, owner) {
  const data = readJson(storage, key)
  if (!data || !Array.isArray(data.profiles) || !Array.isArray(data.sets)) return null
  const counts = { manualHealth: isMap(data._manualHealth) ? Object.keys(data._manualHealth).length : 0 }
  for (const field of TRAINING_ARRAYS) counts[field] = list(data[field]).length
  return {
    key, owner, kind: 'training', data, counts,
    profiles: list(data.profiles).filter(isMap).map(p => ({ id: String(p.id ?? ''), name: String(p.name ?? '') })),
  }
}

/** 这台设备上所有旧版训练状态（本机一份 + 每个登录过的账户各一份）。 */
export function listLegacyTraining(storage = globalThis.localStorage) {
  const out = []
  const plain = trainingSource(storage, LEGACY_TRAINING_KEY, null)
  if (plain) out.push(plain)
  for (const key of keysOf(storage)) {
    if (!key.startsWith(LEGACY_SCOPE_PREFIX) || !key.endsWith(':' + LEGACY_TRAINING_KEY)) continue
    const owner = key.slice(LEGACY_SCOPE_PREFIX.length, key.length - LEGACY_TRAINING_KEY.length - 1)
    const scoped = trainingSource(storage, key, owner)
    if (scoped) out.push(scoped)
  }
  return out
}

/**
 * 旧版本机模式的健康记录：{ [训练人 id]: { profile, records, library } }。
 * 读取口径与旧版 src/journal/nutrition.js 的 load() 相同：整份根对象 + 逐条的键（逐条的覆盖整份里的）。
 */
export function readLegacyHealthAll(storage = globalThis.localStorage, { baseKey = LEGACY_HEALTH_KEY } = {}) {
  const parsed = readJson(storage, baseKey) || {}
  for (const k of keysOf(storage)) {
    if (!k.startsWith(baseKey + ':')) continue
    const [kind, encoded, date] = k.slice(baseKey.length + 1).split(':')
    if (!encoded || !['profile', 'day', 'library'].includes(kind)) continue
    let id = ''
    try { id = decodeURIComponent(encoded) } catch { continue }
    let value = null
    try { value = JSON.parse(storage.getItem(k)) } catch { continue }
    if (!Object.prototype.hasOwnProperty.call(parsed, id)) parsed[id] = { profile: null, records: {} }
    const entry = parsed[id]
    if (!isMap(entry)) continue
    if (!isMap(entry.records)) entry.records = {}
    if (kind === 'profile') entry.profile = value
    else if (kind === 'library') entry.library = value
    else if (/^\d{4}-\d{2}-\d{2}$/.test(date || '')) { if (value === null) delete entry.records[date]; else entry.records[date] = value }
  }
  return parsed
}

/** 某个训练人的旧版本机健康记录 → 旧版健康导出文件的形状（migrateHealthExport 认的那一种）。 */
export function readLegacyHealth(storage = globalThis.localStorage, { baseKey = LEGACY_HEALTH_KEY, profileId } = {}) {
  const entry = readLegacyHealthAll(storage, { baseKey })[profileId]
  if (!isMap(entry)) return null
  return {
    version: 3, profileId,
    records: isMap(entry.records) ? entry.records : {},
    profile: entry.profile ?? null,
    library: entry.library ?? null,
  }
}

/** 这台设备上有哪些旧版本机健康记录（按训练人）。 */
export function listLegacyHealth(storage = globalThis.localStorage) {
  const bases = [LEGACY_HEALTH_KEY]
  for (const key of keysOf(storage)) {
    if (!key.startsWith(LEGACY_SCOPE_PREFIX)) continue
    const at = key.indexOf(':' + LEGACY_HEALTH_KEY)
    if (at < 0) continue
    const base = key.slice(0, at + LEGACY_HEALTH_KEY.length + 1)
    if (!bases.includes(base)) bases.push(base)
  }
  const out = []
  for (const baseKey of bases) {
    for (const [profileId, entry] of Object.entries(readLegacyHealthAll(storage, { baseKey }))) {
      if (!isMap(entry)) continue
      const days = isMap(entry.records) ? Object.keys(entry.records).length : 0
      if (!days && entry.profile == null) continue
      out.push({ baseKey, profileId, days, hasGoal: entry.profile != null })
    }
  }
  return out
}
