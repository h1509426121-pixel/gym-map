// 小米健康的真实读取通路 —— 原 Easy Pro 的 Supabase 只读 RPC `health_read`（与第三代同一份契约）。
//
// 这里只做三件事：拼请求（纯函数）、把服务端的返回翻成能落库的结果或能直接给用户看的错误
// （纯函数）、发一次请求。落库在 lib/easy-xiaomi.js。
//
// 服务端是只读的：设备绑定 / 解绑由服务端决定，这个客户端不假装自己拥有它。
// **授权口令只留在本机**（localStorage），绝不进同步文档。

export const XIAOMI_ENDPOINT = Object.freeze({
  url: 'https://imamiqvdqyhhxbzabnao.supabase.co',
  // 可公开的 publishable key（与第三代客户端里的同一个），不是服务密钥；真正的门是健康口令。
  key: 'sb_publishable_fHXqlbBUM2WFbl2mHdja6w_AqmoT0bW',
})

export const HEALTH_WINDOW_DAYS = 90
export const HEALTH_LIMIT = 200
export const MIN_PASSWORD = 24

const SHANGHAI = 8 * 3600000
const DAY = 86400000
const text = v => (typeof v === 'string' && v.trim() !== '' ? v.trim() : '')

/** 服务端按东八区的日历日取范围。 */
export const healthDate = (offsetDays = 0, now = Date.now()) => new Date(now + SHANGHAI - offsetDays * DAY).toISOString().slice(0, 10)

/** 一次 health_read 请求的全部内容（不发请求，方便核对）。 */
export function healthReadRequest({ url = XIAOMI_ENDPOINT.url, key = XIAOMI_ENDPOINT.key, password, days = HEALTH_WINDOW_DAYS, limit = HEALTH_LIMIT, now = Date.now() } = {}) {
  const base = text(url).replace(/\/+$/, '')
  return {
    endpoint: `${base}/rest/v1/rpc/health_read`,
    headers: { apikey: text(key), 'Content-Type': 'application/json' },
    body: { p_health_password: text(password), p_from: healthDate(days, now), p_to: healthDate(0, now), p_limit: limit },
  }
}

/** 服务端的返回 → { ok: true, payload } 或 { ok: false, code, error }；error 直接给用户看。 */
export function parseHealthRead(status, data) {
  const root = Array.isArray(data) ? data[0] : data
  if (!(status >= 200 && status < 300)) return { ok: false, code: 'HTTP', error: root?.message || `请求失败（HTTP ${status}）` }
  if (root?.ok !== true) {
    const code = text(root?.error) || null
    if (code === 'INVALID_ARGUMENTS') return { ok: false, code, error: `健康口令至少需要 ${MIN_PASSWORD} 位，或日期范围无效。` }
    if (code === 'HEALTH_AUTH_FAILED' || code === 'HEALTH_ACCESS_NOT_CONFIGURED') {
      return { ok: false, code, error: '健康授权已失效：口令不对，或服务端还没有为这台设备开通读取。' }
    }
    return { ok: false, code, error: code || '健康数据读取失败。' }
  }
  return { ok: true, payload: root }
}

/** 导入一份 health_read 的 JSON（文件里没有 ok 也认，只要带读数数组）。 */
export function parseHealthFile(content) {
  let data
  try { data = JSON.parse(String(content || '')) } catch { return { ok: false, error: '这不是 JSON 文件。' } }
  const root = Array.isArray(data) ? data[0] : data
  if (!root || typeof root !== 'object' || Array.isArray(root)) return { ok: false, error: '这个文件里没有小米健康读数。' }
  if (root.ok === false) return parseHealthRead(200, root)
  if (!['body_measurements', 'body', 'daily_summaries', 'daily'].some(k => Array.isArray(root[k]))) {
    return { ok: false, error: '这个文件里没有小米健康读数。' }
  }
  return { ok: true, payload: root }
}

/**
 * 读一次 health_read。窗口太宽被旧接口拒绝（INVALID_ARGUMENTS）时，改用 30 天 / 60 条再试一次，
 * 而不是整次失败。返回 { ok: true, payload } 或 { ok: false, code, error }。
 */
export async function readHealth({ url, key, password, days = HEALTH_WINDOW_DAYS, limit = HEALTH_LIMIT, signal, now = Date.now(), fetchImpl } = {}) {
  if (text(password).length < MIN_PASSWORD) return { ok: false, code: 'PASSWORD', error: `健康口令至少需要 ${MIN_PASSWORD} 位。` }
  const call = fetchImpl || (typeof fetch === 'function' ? (u, o) => fetch(u, o) : null)
  if (!call) return { ok: false, code: 'NETWORK', error: '这台设备无法发起网络请求。' }
  const attempt = async (d, l) => {
    const req = healthReadRequest({ url, key, password, days: d, limit: l, now })
    let resp
    try { resp = await call(req.endpoint, { method: 'POST', headers: req.headers, body: JSON.stringify(req.body), signal }) }
    catch (e) {
      if (e?.name === 'AbortError') throw e
      return { ok: false, code: 'NETWORK', error: '网络不可用或服务没有响应，请检查网络后重试。' }
    }
    const data = await resp.json().catch(() => null)
    return parseHealthRead(resp.status, data)
  }
  const first = await attempt(days, limit)
  if (first.ok || first.code !== 'INVALID_ARGUMENTS' || days <= 30) return first
  return attempt(30, 60)
}

// 连接设置（地址 / publishable key / 健康口令）只留在这台设备上。
const CONNECTION_KEY = 'easy-xiaomi-connection-v1'

export function readConnection() {
  const fallback = { url: XIAOMI_ENDPOINT.url, key: XIAOMI_ENDPOINT.key, password: '' }
  try {
    const saved = JSON.parse(localStorage.getItem(CONNECTION_KEY) || 'null')
    if (!saved || typeof saved !== 'object') return fallback
    return { url: text(saved.url) || fallback.url, key: text(saved.key) || fallback.key, password: text(saved.password) }
  } catch { return fallback }
}

/** 写回本机；写不进去（隐私模式等）返回 false。 */
export function writeConnection(cfg) {
  try {
    localStorage.setItem(CONNECTION_KEY, JSON.stringify({ url: text(cfg?.url) || XIAOMI_ENDPOINT.url, key: text(cfg?.key) || XIAOMI_ENDPOINT.key, password: text(cfg?.password) }))
    return true
  } catch { return false }
}
