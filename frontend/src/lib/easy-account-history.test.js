import { describe, it, expect } from 'vitest'
import { accountHistoryState } from './easy-account-history.js'

// 已登录但旧记录没显示时，页面要能区分读取中 / 读取失败 / 确实为空 / 已读到，并给出下一步。
describe('账户云端历史的读取状态', () => {
  it('没登录不归这里管', () => {
    expect(accountHistoryState({ signedIn: false })).toBeNull()
    expect(accountHistoryState(null)).toBeNull()
  })

  it('读取中：不写「没有记录」，也不给下一步', () => {
    const s = accountHistoryState({ signedIn: true, reading: true, lastImport: null })
    expect(s.kind).toBe('reading')
    expect(s.text).toContain('正在读取')
    expect(s.next).toBeNull()
  })

  it('读取失败：写明没读到，并给「重新读取」', () => {
    const s = accountHistoryState({ signedIn: true, lastImport: { ok: false, reason: 'import-failed', error: '网络连接失败' } })
    expect(s.kind).toBe('failed')
    expect(s.tone).toBe('warn')
    expect(s.text).toContain('没有读到')
    expect(s.text).toContain('网络连接失败')
    expect(s.next).toBe('reread')
  })

  it('读不出档案：按失败处理并写明原因', () => {
    expect(accountHistoryState({ signedIn: true, lastImport: { ok: false, reason: 'ambiguous-profile' } }).text).toContain('多个训练档案')
    expect(accountHistoryState({ signedIn: true, lastImport: { ok: false, reason: 'ambiguous-profile' } }).next).toBe('reread')
  })

  it('云端连训练档案都没有（一条记录都没有）：算「确实为空」，不是读取失败', () => {
    const s = accountHistoryState({ signedIn: true, lastImport: { ok: false, reason: 'no-profile', counts: { profiles: 0, sets: 0, bodyStats: 0, plans: 0, manualHealth: 0, measurements: 0 } } })
    expect(s.kind).toBe('empty')
    expect(s.next).toBe('train-or-import')
    // 档案读不出来但云端其实有记录：仍然是失败，要重新读取。
    expect(accountHistoryState({ signedIn: true, lastImport: { ok: false, reason: 'no-profile', counts: { sets: 3 } } }).kind).toBe('failed')
  })

  it('还没读过：给「读取」，不当成空账户', () => {
    const s = accountHistoryState({ signedIn: true, lastImport: null })
    expect(s.kind).toBe('never')
    expect(s.next).toBe('reread')
  })

  it('这次启动没再读、但这台设备上次读成功过：不报警，本机副本就是那次读到的结果', () => {
    const s = accountHistoryState({ signedIn: true, lastImport: null, historyRead: true })
    expect(s.kind).toBe('ok')
    expect(s.tone).toBeNull()
    expect(s.next).toBeNull()
    expect(s.text).toContain('已有这个账户的历史')
  })

  it('确实为空：云端一条都没有，给「去训练 / 导入旧版备份」', () => {
    const s = accountHistoryState({ signedIn: true, lastImport: { ok: true, counts: { sets: 0, bodyStats: 0, plans: 0, manualHealth: 0, measurements: 0 } } })
    expect(s.kind).toBe('empty')
    expect(s.text).toContain('还没有任何记录')
    expect(s.next).toBe('train-or-import')
  })

  it('读到了：写出读到的量；没有新记录时写明已是最新', () => {
    const s = accountHistoryState({ signedIn: true, lastImport: { ok: true, counts: { sets: 12, bodyStats: 3, plans: 1 } } })
    expect(s.kind).toBe('ok')
    expect(s.text).toContain('12')
    expect(s.next).toBeNull()
    expect(accountHistoryState({ signedIn: true, lastImport: { ok: true, unchanged: true } }).text).toContain('没有新的记录')
  })
})
