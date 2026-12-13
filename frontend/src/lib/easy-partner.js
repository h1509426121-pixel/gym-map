// 健身搭子 · 关系与授权：复用已部署的接口，不新建关系表。
//
//   easy_v2_partners        列出关系
//   easy_v2_partner_invite  生成邀请码（发给搭子）
//   easy_v2_partner_accept  搭子输入邀请码确认
//   easy_v2_partner_cancel  撤销自己发出的邀请
//   easy_v2_partner_set     授权 / 撤销对方代记（p_allow）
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
})

/** 服务端返回的形状以实际部署为准：这里只取用得上的字段，认不出的条目丢掉。 */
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
      allow: p.allow === true || p.can_record === true,
      status: String(p.status ?? 'active'),
    })
  }
  return out
}

export async function listPartners(rpc) { return normalizePartners(await rpc(PARTNER_RPC.list)) }

export async function invitePartner(rpc) {
  const r = await rpc(PARTNER_RPC.invite)
  return { token: String(r?.token ?? r?.invite_token ?? r?.code ?? ''), expiresAt: r?.expires_at ?? null }
}

export const acceptPartnerInvite = (rpc, token) => rpc(PARTNER_RPC.accept, { p_token: String(token ?? '').trim() })
export const cancelPartnerInvite = rpc => rpc(PARTNER_RPC.cancel)
export const setPartnerAllow = (rpc, partnerId, allow) => rpc(PARTNER_RPC.set, { p_partner: String(partnerId), p_allow: allow === true })

/** 界面提示用：对方现在是不是被授权代记（服务端仍然会再校验一次）。 */
export const canRecordFor = (partners, partnerId) => partners.some(p => p.id === String(partnerId) && p.allow)
