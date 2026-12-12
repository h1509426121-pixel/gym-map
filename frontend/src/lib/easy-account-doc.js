// 统一账户的云同步：Easy Pro 状态文档（每账户一份，rev + 冲突 409）。
//
// 这套契约是**分阶段**的：SQL 在 scripts/sql/easy_v2_doc_sync.sql（未在生产执行，需所有者评审、
// 备份、演练后由所有者执行）。服务端没有这两个 RPC 时，这里的探测如实回答「未部署」，
// 客户端继续本机保存、页面如实说明，不发假数据、不写旧表。
//
// 合并沿用 lib/sync-merge.js 的同一套规则（字段级盖章、能无损合并的自动合并），
// 真冲突由状态里的 `conflicts`（lib/easy-recover.js）保留双方版本交用户处理。

import { mergeStates } from './sync-merge.js'

export const DOC_PULL = 'easy_v2_doc_pull'
export const DOC_PUSH = 'easy_v2_doc_push'

const isMap = v => !!v && typeof v === 'object' && !Array.isArray(v)
export const isUnavailable = error => error?.code === 'RPC_UNAVAILABLE' || error?.status === 404

/** 服务端是否已经部署文档同步。 */
export async function probeDocumentSync(rpc) {
  try { await rpc(DOC_PULL, {}); return true }
  catch (e) { if (isUnavailable(e)) return false; throw e }
}

export async function pullDocument(rpc, ownerId) {
  const r = await rpc(DOC_PULL, {})
  if (!isMap(r) || String(r.owner_id) !== String(ownerId) || !Number.isSafeInteger(r.rev) || r.rev < 0) throw new Error('云端文档格式有误。')
  return { rev: r.rev, state: isMap(r.state) ? r.state : null, updatedAt: r.updated_at ?? null }
}

/** 推送。服务端发现基线修订已变（409 / 40001）时返回 { ok:false, conflict:true }，不覆盖任何东西。 */
export async function pushDocument(rpc, ownerId, { baseRev, state }) {
  try {
    const r = await rpc(DOC_PUSH, { p_base_rev: Number(baseRev) || 0, p_state: state })
    if (!isMap(r) || String(r.owner_id) !== String(ownerId) || !Number.isSafeInteger(r.rev)) throw new Error('云端确认格式有误。')
    return { ok: true, rev: r.rev }
  } catch (e) {
    if (e?.code === 'SYNC_CONFLICT' || e?.status === 409) return { ok: false, conflict: true }
    throw e
  }
}

export const mergeDocuments = (local, remote) => mergeStates(local, remote)
