// 搭子关系与授权：按**已部署**的接口形状读（easy_v2_partners），以及按账号邀请 / 解除绑定的请求封装。
import { describe, expect, it, vi } from 'vitest'
import {
  PARTNER_RPC, normalizePartners, canRecordFor, invitePartner,
  normalizeLinkRequests, requestPartnerLink, listPartnerLinks, respondPartnerLink, cancelPartnerLink, unlinkPartner,
} from './easy-partner.js'

describe('已部署的 easy_v2_partners', () => {
  it('两个方向分开读：我可以帮他代记 / 他可以帮我代记', () => {
    const partners = normalizePartners([
      { user_id: 'u2', name: '玉', can_record_for: false, can_record_for_me: true },
      { user_id: 'u3', name: '何', can_record_for: true, can_record_for_me: false },
      { user_id: 'u4', name: '路人', can_record_for: false, can_record_for_me: false },
    ])
    expect(partners.map(p => [p.id, p.name, p.allow, p.allowForMe])).toEqual([
      ['u2', '玉', false, true],
      ['u3', '何', true, false],
      ['u4', '路人', false, false],
    ])
    // 只有「我可以帮他代记」的那一位能开始双人训练。
    expect(canRecordFor(partners, 'u3')).toBe(true)
    expect(canRecordFor(partners, 'u2')).toBe(false)
    expect(canRecordFor(partners, 'nobody')).toBe(false)
  })

  it('没有 user_id 的条目丢掉，空的返回空表', () => {
    expect(normalizePartners([{ name: '无 id' }, null, 3])).toEqual([])
    expect(normalizePartners({})).toEqual([])
    expect(normalizePartners(undefined)).toEqual([])
  })
})

describe('按账号邀请与解除绑定（staged）', () => {
  it('已部署的邀请码接口直接返回文本，客户端也认对象形状', async () => {
    const token = 'a'.repeat(36) + '-' + 'b'.repeat(36)
    expect(await invitePartner(async () => token)).toEqual({ token, expiresAt: null })
    expect(await invitePartner(async () => ({ token, expires_at: '2026-12-13T00:00:00Z' }))).toEqual({ token, expiresAt: '2026-12-13T00:00:00Z' })
    expect(await invitePartner(async () => ({ code: 'abc' }))).toEqual({ token: 'abc', expiresAt: null })
    expect(await invitePartner(async () => null)).toEqual({ token: '', expiresAt: null })
  })

  it('请求参数按服务端的契约给', async () => {
    const rpc = vi.fn(async () => ({ owner_id: 'me', request_id: 'r1' }))
    await requestPartnerLink(rpc, ' a@b.example ')
    await respondPartnerLink(rpc, 'r1', true)
    await respondPartnerLink(rpc, 'r2', false)
    await cancelPartnerLink(rpc, 'r3')
    await unlinkPartner(rpc, 'u2')
    expect(rpc.mock.calls).toEqual([
      [PARTNER_RPC.linkRequest, { p_email: 'a@b.example' }],
      [PARTNER_RPC.linkRespond, { p_request: 'r1', p_accept: true }],
      [PARTNER_RPC.linkRespond, { p_request: 'r2', p_accept: false }],
      [PARTNER_RPC.linkCancel, { p_request: 'r3' }],
      [PARTNER_RPC.unlink, { p_partner: 'u2' }],
    ])
  })

  it('待确认的邀请分清收到的与发出的，认不出的丢掉', async () => {
    const rpc = vi.fn(async () => ({
      owner_id: 'me',
      requests: [
        { request_id: 'r1', direction: 'incoming', other_id: 'u2', other_name: '玉', created_at: '2026-12-13T00:00:00Z', expires_at: '2026-12-20T00:00:00Z' },
        { request_id: 'r2', direction: 'outgoing', other_id: 'u3', other_name: '何' },
        { request_id: 'r3', direction: 'incoming' },
        { nothing: true },
      ],
    }))
    expect(await listPartnerLinks(rpc)).toEqual([
      { id: 'r1', otherId: 'u2', otherName: '玉', incoming: true, createdAt: '2026-12-13T00:00:00Z', expiresAt: '2026-12-20T00:00:00Z' },
      { id: 'r2', otherId: 'u3', otherName: '何', incoming: false, createdAt: null, expiresAt: null },
    ])
  })

  it('服务器没部署时如实抛出（由调用方说明），不假装成功', async () => {
    const rpc = vi.fn(async () => { throw Object.assign(new Error('missing'), { code: 'RPC_UNAVAILABLE' }) })
    await expect(listPartnerLinks(rpc)).rejects.toMatchObject({ code: 'RPC_UNAVAILABLE' })
  })

  it('normalizeLinkRequests 对空输入返回空表', () => {
    expect(normalizeLinkRequests(null)).toEqual([])
    expect(normalizeLinkRequests({ requests: 'x' })).toEqual([])
  })
})
