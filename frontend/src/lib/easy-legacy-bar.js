// 旧版「每侧挂片」记录换算成总重量需要的杠铃重量。
//
// 旧版应用只记了每侧挂片，没有把杠铃重量存下来，所以这一项只能由用户给出；不给就不换算，
// 这些记录留在未迁移清单里（原记录不丢）。只存在这台设备上，不进同步文档、不进备份。

export const BAR_WEIGHT_KEY = 'easy_legacy_bar_weight_v1'
const MAX_BAR_KG = 100

/** 这台设备上记的杠铃重量（kg）；没记或记的不是有效数字时返回 null。 */
export function readBarWeight(storage = globalThis.localStorage) {
  let text = null
  try { text = storage.getItem(BAR_WEIGHT_KEY) } catch { return null }
  if (text == null || text === '') return null
  const v = Number(text)
  return Number.isFinite(v) && v >= 0 && v <= MAX_BAR_KG ? v : null
}

/** 记下杠铃重量（kg）；不是有效数字就清掉这一项。返回实际生效的值。 */
export function writeBarWeight(storage, kg) {
  const v = Number(kg)
  if (kg === '' || kg == null || !Number.isFinite(v) || v < 0 || v > MAX_BAR_KG) {
    try { storage.removeItem(BAR_WEIGHT_KEY) } catch { /* 存不下就当没记 */ }
    return null
  }
  try { storage.setItem(BAR_WEIGHT_KEY, String(v)) } catch { /* 存不下：这次会话里仍然用这个值 */ }
  return v
}

/** 交给 migrateProfile / migrateAccountRows 的 barWeights；没记就什么都不给（挂片记录进未迁移清单）。 */
export const barWeightsOf = (storage = globalThis.localStorage) => {
  const kg = readBarWeight(storage)
  return kg == null ? {} : { '*': kg }
}
