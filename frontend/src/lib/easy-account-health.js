// 统一账户下的设备健康数据：小米手环 11 / 米家 S800 体脂秤经**账户**读取真实数据。
//
// 走已部署的只读 RPC `easy_v2_health_read`（账户 → 健康数据集的绑定在服务端，客户端不提交任何
// 归属或口令）。返回的形状与旧版 health_read 相同，所以落库沿用 lib/easy-xiaomi.js 的同一套规则：
// 来源标记不丢、已被删除的读数不复活、去脂体重不换算成骨骼肌量。

import { applyXiaomiPayload } from './easy-xiaomi.js'

const isMap = v => !!v && typeof v === 'object' && !Array.isArray(v)
const pad = n => String(n).padStart(2, '0')

/** 东八区的今天：'YYYY-MM-DD'。服务端按东八区日历取范围。 */
export function shanghaiToday(at = Date.now()) {
  const d = new Date(at + 8 * 3600 * 1000)
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`
}

export function healthReadArgs({ days = 90, limit = 2000, today = shanghaiToday() } = {}) {
  const end = Date.parse(today + 'T00:00:00Z')
  const from = new Date(end - (Math.max(1, days) - 1) * 86400000)
  return { p_from: `${from.getUTCFullYear()}-${pad(from.getUTCMonth() + 1)}-${pad(from.getUTCDate())}`, p_to: today, p_limit: Math.min(5000, Math.max(1, limit)) }
}

/** 读账户的健康数据。`binding: 'unbound'` 表示这个账户还没有绑定任何设备数据 —— 如实说没有，不放假数据。 */
export async function readAccountHealth(rpc, args = healthReadArgs()) {
  const r = await rpc('easy_v2_health_read', args)
  if (!isMap(r) || r.ok !== true) throw new Error('健康数据返回格式有误。')
  if (r.binding !== 'bound') return { binding: 'unbound', payload: null, lastSyncAt: null }
  // 原样交给 applyXiaomiPayload（它自己会规范化一次；这里不能再规范化，否则读数会被读成空）。
  return { binding: 'bound', payload: r, lastSyncAt: r.last_sync_at ?? null, healthOwnerId: r.health_owner_id ?? null }
}

/** 把读到的健康数据落进状态（返回落库结果，页面据此说明写了什么、跳过了什么）。 */
export function applyAccountHealth(S, payload, { now = Date.now() } = {}) {
  return applyXiaomiPayload(S, payload, { now })
}
