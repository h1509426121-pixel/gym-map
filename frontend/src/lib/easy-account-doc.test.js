import { describe, it, expect } from 'vitest'
import { probeDocumentSync, pullDocument, pushDocument, isUnavailable } from './easy-account-doc.js'

const unavailable = () => Object.assign(new Error('missing'), { code: 'RPC_UNAVAILABLE', status: 404 })

describe('文档同步（分阶段契约）', () => {
  it('服务端没部署时如实回答不可用，不抛错', async () => {
    expect(await probeDocumentSync(async () => { throw unavailable() })).toBe(false)
    expect(isUnavailable(unavailable())).toBe(true)
  })

  it('拉：归属与修订都要对得上', async () => {
    const doc = await pullDocument(async () => ({ owner_id: 'u1', rev: 3, state: { workouts: [] }, updated_at: '2026-12-13T00:00:00Z' }), 'u1')
    expect(doc).toEqual({ rev: 3, state: { workouts: [] }, updatedAt: '2026-12-13T00:00:00Z' })
    await expect(pullDocument(async () => ({ owner_id: 'other', rev: 1, state: {} }), 'u1')).rejects.toThrow('云端文档格式有误。')
    await expect(pullDocument(async () => ({ owner_id: 'u1', rev: -1 }), 'u1')).rejects.toThrow('云端文档格式有误。')
  })

  it('推：基线修订已变（409 / 40001）时报告冲突，不覆盖任何东西', async () => {
    const ok = await pushDocument(async () => ({ owner_id: 'u1', rev: 4 }), 'u1', { baseRev: 3, state: {} })
    expect(ok).toEqual({ ok: true, rev: 4 })
    const conflict = await pushDocument(async () => { throw Object.assign(new Error('conflict'), { code: 'SYNC_CONFLICT', status: 409 }) }, 'u1', { baseRev: 3, state: {} })
    expect(conflict).toEqual({ ok: false, conflict: true })
  })

  it('推：服务端确认的形状不对时拒绝', async () => {
    await expect(pushDocument(async () => ({ owner_id: 'u1' }), 'u1', { baseRev: 0, state: {} })).rejects.toThrow('云端确认格式有误。')
  })
})
