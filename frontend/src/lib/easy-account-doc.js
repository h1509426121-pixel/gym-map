// 统一账户的云同步：Easy Pro 状态文档（每账户一份，rev + 冲突 409）。
//
// 这套契约是**分阶段**的：SQL 在 scripts/sql/easy_v2_doc_sync.sql（未在生产执行，需所有者评审、
// 备份、演练后由所有者执行）。服务端没有这两个 RPC 时，这里的探测如实回答「未部署」，
// 客户端继续本机保存、页面如实说明，不发假数据、不写旧表。
//
// 合并沿用 lib/sync-merge.js 的同一套规则（字段级盖章、能无损合并的自动合并），
// 真冲突由状态里的 `conflicts`（lib/easy-recover.js）保留双方版本交用户处理。
//
// 文档在线路上是**压缩**的（gzip + base64，见 encodeDocument）：一份几年的训练记录有几千组，
// 原始 JSON 几 MB，每次改动都整份上传既慢又容易顶到服务端上限；浏览器没有 CompressionStream
// 时退回原始 JSON（`{ v: 1, state }`），服务端两种都原样存成 jsonb，不解释内容。

import { mergeStates } from './sync-merge.js'

export const DOC_PULL = 'easy_v2_doc_pull'
export const DOC_PUSH = 'easy_v2_doc_push'

const isMap = v => !!v && typeof v === 'object' && !Array.isArray(v)
export const isUnavailable = error => error?.code === 'RPC_UNAVAILABLE' || error?.status === 404

// 小文档不压缩：省一次流式往返，收益可以忽略。
const GZ_MIN_CHARS = 32 * 1024

const toBase64 = bytes => {
  let out = ''
  const CHUNK = 0x8000
  for (let i = 0; i < bytes.length; i += CHUNK) out += String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK))
  return btoa(out)
}
const fromBase64 = text => {
  const bin = atob(text)
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return bytes
}
async function pipe(bytes, stream) {
  const res = new Response(new Blob([bytes]).stream().pipeThrough(stream))
  return new Uint8Array(await res.arrayBuffer())
}

/** 状态 → 线路上的文档。压缩可用且文档够大时是 `{ v: 2, gz, len }`，否则是 `{ v: 1, state }`。 */
export async function encodeDocument(state) {
  const json = JSON.stringify(state)
  if (json.length < GZ_MIN_CHARS || typeof CompressionStream === 'undefined' || typeof Response === 'undefined') return { v: 1, state }
  try {
    const gz = await pipe(new TextEncoder().encode(json), new CompressionStream('gzip'))
    return { v: 2, gz: toBase64(gz), len: json.length }
  } catch {
    return { v: 1, state }
  }
}

/** 线路上的文档 → 状态；读不出来就抛错（宁可报错，也不把半份文档当真）。 */
export async function decodeDocument(doc) {
  if (!isMap(doc)) throw new Error('云端文档格式有误。')
  if (doc.v === 2 && typeof doc.gz === 'string') {
    if (typeof DecompressionStream === 'undefined') throw new Error('这台设备不支持解压云端文档。')
    const json = new TextDecoder().decode(await pipe(fromBase64(doc.gz), new DecompressionStream('gzip')))
    const state = JSON.parse(json)
    if (!isMap(state)) throw new Error('云端文档格式有误。')
    return state
  }
  if (doc.v === 1 && isMap(doc.state)) return doc.state
  // 没有版本标记：按原始状态处理（服务端将来直接存状态时也能读）。
  return doc
}

/** 服务端是否已经部署文档同步。 */
export async function probeDocumentSync(rpc) {
  try { await rpc(DOC_PULL, {}); return true }
  catch (e) { if (isUnavailable(e)) return false; throw e }
}

export async function pullDocument(rpc, ownerId) {
  const r = await rpc(DOC_PULL, {})
  if (!isMap(r) || String(r.owner_id) !== String(ownerId) || !Number.isSafeInteger(r.rev) || r.rev < 0) throw new Error('云端文档格式有误。')
  return { rev: r.rev, state: r.state == null ? null : await decodeDocument(r.state), updatedAt: r.updated_at ?? null }
}

/** 推送。服务端发现基线修订已变（409 / 40001）时返回 { ok:false, conflict:true }，不覆盖任何东西。 */
export async function pushDocument(rpc, ownerId, { baseRev, state }) {
  try {
    const r = await rpc(DOC_PUSH, { p_base_rev: Number(baseRev) || 0, p_state: await encodeDocument(state) })
    if (!isMap(r) || String(r.owner_id) !== String(ownerId) || !Number.isSafeInteger(r.rev)) throw new Error('云端确认格式有误。')
    return { ok: true, rev: r.rev }
  } catch (e) {
    if (e?.code === 'SYNC_CONFLICT' || e?.status === 409) return { ok: false, conflict: true }
    throw e
  }
}

export const mergeDocuments = (local, remote) => mergeStates(local, remote)
