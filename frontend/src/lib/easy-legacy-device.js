// 这台设备上的旧版数据（旧底座 3.16.x 那一套界面留下的本机记录）。
//
// 新版换了底座，存储键不同：旧版的训练记录在 `gym-map-training-v1`（登录过旧账户的话在
// `easy-pro-account-scope:<账户>:gym-map-training-v1`），新版只读自己的 `gym_state_v1`。
// 所以升级到新版的设备上，旧数据原样留在浏览器里，但新版看不到——这里只负责**只读**地把它找出来，
// 交给和「导入旧版备份文件」完全相同的预览 / 导入 / 撤销流程（lib/easy-migrate.js +
// lib/easy-migrate-import.js）。从不写、不删旧键。
//
// 旧版存的就是 schema 1 的那份数据（profiles / movements / sets / activities / sports /
// bodyStats / plans / correctionBackups），和它导出的备份文件是同一个形状。

export const LEGACY_TRAINING_KEY = 'gym-map-training-v1'
export const LEGACY_SCOPE_PREFIX = 'easy-pro-account-scope:'

const isMap = v => !!v && typeof v === 'object' && !Array.isArray(v)
const list = v => (Array.isArray(v) ? v : [])

/** 旧版这份数据是不是训练记录（和旧版自己的 normalizeData 同一套判断）。 */
export function isLegacyTraining(data) {
  return isMap(data) && Array.isArray(data.profiles) && Array.isArray(data.movements) && Array.isArray(data.sets)
    && (data._schemaVersion === undefined || data._schemaVersion === 1)
}

/** 这份旧数据里各有什么（只数条数，不改任何东西）。 */
export function legacyCounts(data) {
  if (!isLegacyTraining(data)) return null
  return {
    profiles: list(data.profiles).length,
    movements: list(data.movements).length,
    sets: list(data.sets).length,
    bodyStats: list(data.bodyStats).length,
    plans: list(data.plans).length,
    sports: list(data.sports).length,
    activities: list(data.activities).length,
  }
}

/**
 * 找出这台设备上的旧版训练数据：先看本机键，再看旧账户作用域的键。
 * @returns {{key: string, data: object, scoped: boolean}[]} 能读懂的那些，按「本机优先、账户键按名字」排好。
 */
export function findLegacyTraining(storage = globalThis.localStorage) {
  const found = []
  if (!storage || typeof storage.getItem !== 'function') return found
  const read = key => {
    let raw = null
    try { raw = storage.getItem(key) } catch { return null }
    if (!raw) return null
    try { const data = JSON.parse(raw); return isLegacyTraining(data) ? data : null } catch { return null }
  }
  const local = read(LEGACY_TRAINING_KEY)
  if (local) found.push({ key: LEGACY_TRAINING_KEY, data: local, scoped: false })
  // 旧账户作用域：`easy-pro-account-scope:<账户>:gym-map-training-v1`
  const scopedKeys = []
  try {
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i)
      if (typeof key === 'string' && key.startsWith(LEGACY_SCOPE_PREFIX) && key.endsWith(':' + LEGACY_TRAINING_KEY)) scopedKeys.push(key)
    }
  } catch { /* 存储不让列键：只按本机键找 */ }
  for (const key of scopedKeys.sort()) {
    const data = read(key)
    if (data) found.push({ key, data, scoped: true })
  }
  return found
}

/** 旧版数据里有没有真的记过东西（空壳不算）。 */
export function legacyHasRecords(data) {
  const c = legacyCounts(data)
  return !!c && (c.sets > 0 || c.bodyStats > 0 || c.plans > 0 || c.sports > 0 || c.activities > 0)
}

/**
 * 旧版数据 → 迁移用的备份形状（lib/easy-migrate.js 的 migrateProfile 认的那一种）。
 * 只做缺省补齐（和旧版 normalizeData 一样），不改任何一条记录的内容。
 */
export function legacyBackup(data) {
  if (!isLegacyTraining(data)) return null
  return {
    _schemaVersion: 1,
    profiles: list(data.profiles),
    movements: list(data.movements),
    sets: list(data.sets),
    activities: list(data.activities),
    sports: list(data.sports),
    bodyStats: list(data.bodyStats),
    plans: list(data.plans),
    correctionBackups: list(data.correctionBackups),
  }
}
