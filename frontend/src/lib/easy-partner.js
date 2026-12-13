// 健身搭子 · 关系与授权：复用已部署的接口，不新建关系表。
//
//   easy_v2_partners        列出关系
//   easy_v2_partner_invite  生成邀请码（发给搭子）
//   easy_v2_partner_accept  搭子输入邀请码确认
//   easy_v2_partner_cancel  撤销自己发出的邀请
//   easy_v2_partner_set     撤销对方代记（p_allow = false；已部署的接口在 p_allow = true 时直接拒绝，
//                           授权只能走「邀请码 + 对方确认」）
//
// staged（scripts/sql/easy_v2_partner_link.sql，**未部署**；没部署时接口返回 404，客户端如实说明）：
//   easy_v2_partner_link_request / _list / _respond / _cancel   按数字账号邀请
//   easy_v2_partner_unlink                                      一次解除绑定
//
// 一个账户永久对应一个独立用户：这里没有共享账户、没有重复训练人档案、没有旧共享房间。
// 代记的**服务端**授权在 scripts/sql/easy_v2_partner_records.sql（staged）；客户端的 canRecordFor
// 只是界面提示，真正能不能投递由服务端判定。

const isMap = v => !!v && typeof v === 'object' && !Array.isArray(v)

export const PARTNER_RPC = Object.freeze({
  list: 'easy_v2_partners',
  invite: 'easy_v2_partner_invite',
  cancel: 'easy_v2_partner_cancel',
  accept: 'easy_v2_partner_accept',
  set: 'easy_v2_partner_set',
  linkRequest: 'easy_v2_partner_link_request',
  linkList: 'easy_v2_partner_link_list',
  linkRespond: 'easy_v2_partner_link_respond',
  linkCancel: 'easy_v2_partner_link_cancel',
  unlink: 'easy_v2_partner_unlink',
})

/**
 * 服务端返回的形状以实际部署为准（2026-12-13 只读核对生产）：
 *   `[{ user_id, name, can_record_for, can_record_for_me }]`
 *   can_record_for    = 我可以帮他代记（他授权了我）
 *   can_record_for_me = 他可以帮我代记（我授权了他）
 * 两个方向是独立的，界面不能只用一个标志表示。认不出的条目丢掉。
 */
export function normalizePartners(raw) {
  const list = Array.isArray(raw) ? raw : Array.isArray(raw?.partners) ? raw.partners : Array.isArray(raw?.grants) ? raw.grants : []
  const out = []
  for (const p of list) {
    if (!isMap(p)) continue
    const id = String(p.partner_id ?? p.user_id ?? p.id ?? '')
    if (!id) continue
    out.push({
      id,
      name: String(p.display_name ?? p.name ?? ''),
      account: p.account == null ? null : String(p.account),
      /** 我可以帮他代记（已部署接口的 `can_record_for`）。 */
      allow: p.can_record_for === true || p.allow === true || p.can_record === true,
      /** 他可以帮我代记（已部署接口的 `can_record_for_me`）。 */
      allowForMe: p.can_record_for_me === true,
      status: String(p.status ?? 'active'),
    })
  }
  return out
}

export async function listPartners(rpc) { return normalizePartners(await rpc(PARTNER_RPC.list)) }

export async function invitePartner(rpc) {
  const r = await rpc(PARTNER_RPC.invite)
  // 已部署的 easy_v2_partner_invite() 直接返回邀请码文本（PostgREST 给的是 JSON 字符串）；
  // 也认对象形状 { token | invite_token | code }。
  const token = typeof r === 'string' ? r : String(r?.token ?? r?.invite_token ?? r?.code ?? '')
  return { token, expiresAt: typeof r === 'string' ? null : (r?.expires_at ?? null) }
}

export const acceptPartnerInvite = (rpc, token) => rpc(PARTNER_RPC.accept, { p_token: String(token ?? '').trim() })
export const cancelPartnerInvite = rpc => rpc(PARTNER_RPC.cancel)
export const setPartnerAllow = (rpc, partnerId, allow) => rpc(PARTNER_RPC.set, { p_partner: String(partnerId), p_allow: allow === true })

/** 界面提示用：我现在能不能帮他代记（服务端仍然会再校验一次）。 */
export const canRecordFor = (partners, partnerId) => partners.some(p => p.id === String(partnerId) && p.allow)

// ── 按数字账号邀请与解除绑定（staged；没部署时这些调用返回 404，调用方如实说明） ──────────

/** 待确认的邀请：收到的（incoming，要我确认）与发出的（等对方确认）。 */
export function normalizeLinkRequests(raw) {
  const list = Array.isArray(raw?.requests) ? raw.requests : []
  const out = []
  for (const r of list) {
    if (!isMap(r)) continue
    const id = String(r.request_id ?? '')
    const other = String(r.other_id ?? '')
    if (!id || !other) continue
    out.push({
      id,
      otherId: other,
      otherName: String(r.other_name ?? ''),
      incoming: r.direction === 'incoming',
      createdAt: r.created_at ?? null,
      expiresAt: r.expires_at ?? null,
    })
  }
  return out
}

/** 主人按对方的登录邮箱发起邀请（邮箱由已部署的 Edge Function 从数字账号解析出来，见 easy-account-auth.js）。 */
export const requestPartnerLink = (rpc, email) => rpc(PARTNER_RPC.linkRequest, { p_email: String(email ?? '').trim() })
export async function listPartnerLinks(rpc) { return normalizeLinkRequests(await rpc(PARTNER_RPC.linkList)) }
export const respondPartnerLink = (rpc, requestId, accept) => rpc(PARTNER_RPC.linkRespond, { p_request: String(requestId ?? ''), p_accept: accept === true })
export const cancelPartnerLink = (rpc, requestId) => rpc(PARTNER_RPC.linkCancel, { p_request: String(requestId ?? '') })
export const unlinkPartner = (rpc, partnerId) => rpc(PARTNER_RPC.unlink, { p_partner: String(partnerId ?? '') })
