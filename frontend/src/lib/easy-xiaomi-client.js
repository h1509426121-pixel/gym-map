// 小米健康读数的解析 —— 只保留「导入一份健康数据 JSON」这一条纯函数通路。
//
// 旧的口令读取（`health_read` + `p_health_password` + 本机保存的连接设置）已经删除：
// 小米官方没有「健康口令」，那只是旧 Easy Pro 自己加的一层访问口令；服务端该接口也已退役。
// 账户读取（按登录账户返回属于它的数据）随第四代的 Supabase 账户体系一起接，
// 在那之前这里不做任何网络请求，也绝不假装已经连上设备。

/** 导入一份健康数据 JSON（文件里没有 ok 也认，只要带读数数组）。 */
export function parseHealthFile(content) {
  let data
  try { data = JSON.parse(String(content || '')) } catch { return { ok: false, error: '这不是 JSON 文件。' } }
  const root = Array.isArray(data) ? data[0] : data
  if (!root || typeof root !== 'object' || Array.isArray(root)) return { ok: false, error: '这个文件里没有小米健康读数。' }
  if (root.ok === false) return { ok: false, error: String(root.error || '这份数据读取失败。') }
  if (!['body_measurements', 'body', 'daily_summaries', 'daily'].some(k => Array.isArray(root[k]))) {
    return { ok: false, error: '这个文件里没有小米健康读数。' }
  }
  return { ok: true, payload: root }
}
