// @vitest-environment happy-dom
// 旧记录读取状态的说法：正在读取 / 读取失败 / 确实没有记录 / 读到了但没并入 / 已读到。
// 这几句话是数据首页与账户页共用的，措辞变了这里先知道。
import { describe, expect, it } from 'vitest'
import { historyStatus } from './easy-account-status.js'

const signedIn = history => ({ signedIn: true, account: { user_id: 'u1' }, history })

describe('旧记录状态', () => {
  it('没登录：本机数据，给登录入口', () => {
    const s = historyStatus({ signedIn: false })
    expect(s.title).toBe('本机数据')
    expect(s.read).toBe(false)
  })

  it('正在读取与还没开始：都不给「没有记录」的结论', () => {
    expect(historyStatus(signedIn({ phase: 'reading' })).title).toMatch(/正在读取/)
    expect(historyStatus(signedIn({ phase: 'idle' })).title).toMatch(/正在读取/)
  })

  it('读取失败：如实说没读到，给重新读取与导入旧版数据', () => {
    const s = historyStatus(signedIn({ phase: 'failed', reason: 'import-failed', error: '网络连接失败' }))
    expect(s.tone).toBe('warn')
    expect(s.title).toBe('旧记录没有读到')
    expect(s.detail).toContain('网络连接失败')
    expect(s.read).toBe(true)
    expect(s.importOld).toBe(true)
  })

  it('账户里没有训练档案：是「没有记录」，不是失败', () => {
    const s = historyStatus(signedIn({ phase: 'failed', reason: 'no-profile' }))
    expect(s.tone).toBeNull()
    expect(s.title).toBe('这个账户里没有训练记录')
    expect(s.detail).toContain('原来的设备')
    expect(s.importOld).toBe(true)
    // 再读一遍也不会多出记录：不给「重新读取」。
    expect(s.read).toBe(false)
  })

  it('读成功但一条记录都没有：同样不给「重新读取」', () => {
    const s = historyStatus(signedIn({ phase: 'ok', counts: { sets: 0 }, added: { workoutIds: [] } }))
    expect(s.title).toBe('这个账户里没有训练记录')
    expect(s.read).toBe(false)
    expect(s.importOld).toBe(true)
  })

  it('多个档案认不出是哪一个：算没读到', () => {
    const s = historyStatus(signedIn({ phase: 'failed', reason: 'ambiguous-profile' }))
    expect(s.tone).toBe('warn')
    expect(s.title).toBe('旧记录没有读到')
  })

  it('读到了但一条也没并进来：不写成「已读到」', () => {
    const s = historyStatus(signedIn({ phase: 'ok', counts: { sets: 12 }, added: { workoutIds: [] } }))
    expect(s.tone).toBe('warn')
    expect(s.title).toContain('没能并入')
    expect(s.read).toBe(true)
  })

  it('读到并并入：说清并入了几次', () => {
    const s = historyStatus(signedIn({ phase: 'ok', counts: { sets: 12 }, added: { workoutIds: ['w1', 'w2'] } }))
    expect(s.tone).toBeNull()
    expect(s.title).toBe('已读到 12 组训练记录')
    expect(s.detail).toContain('2 次训练')
  })

  it('这台设备以前读过：不再说「正在读取」', () => {
    const s = historyStatus(signedIn({ phase: 'ok', restored: true }), { workouts: 3 })
    expect(s.title).toBe('账户历史已在这台设备上')
    expect(s.detail).toContain('3 次')
  })
})
