import { describe, it, expect, vi } from 'vitest'
import { DOC_EPOCH_KEY, announceIdentityChange, createIdentityGuard, identityChangedElsewhere, watchIdentityChanges } from './easy-account-tabs.js'

const memoryStorage = () => {
  const m = new Map()
  return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)) }, removeItem: k => { m.delete(k) } }
}

describe('身份切换的跨标签页保护', () => {
  it('切换身份前发出信号；存储写不进去时如实返回 false', () => {
    const storage = memoryStorage()
    expect(announceIdentityChange(storage, 1)).toBe(true)
    expect(storage.getItem(DOC_EPOCH_KEY)).toMatch(/^1:/)
    const full = { setItem() { throw new Error('QuotaExceededError') } }
    expect(announceIdentityChange(full, 1)).toBe(false)
  })

  it('其它标签页收到信号后封住写入并重新加载，之后不再处理任何事件', () => {
    const freeze = vi.fn(), reload = vi.fn()
    const guard = createIdentityGuard({ freeze, reload })
    expect(guard.handle({ key: 'gym_state_wid', newValue: 'w1' })).toBe(false)
    expect(freeze).not.toHaveBeenCalled()
    expect(guard.handle({ key: DOC_EPOCH_KEY, newValue: '2:abc' })).toBe(true)
    expect(freeze).toHaveBeenCalledTimes(1)
    expect(reload).toHaveBeenCalledTimes(1)
    expect(guard.leaving).toBe(true)
    expect(guard.handle({ key: 'gym_state_wid', newValue: 'w2' })).toBe(true)
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('同名键没有新值（被清空）不是信号', () => {
    const guard = createIdentityGuard({ freeze: vi.fn(), reload: vi.fn() })
    expect(guard.handle({ key: DOC_EPOCH_KEY, newValue: null })).toBe(false)
    expect(guard.handle({ key: DOC_EPOCH_KEY })).toBe(false)
    expect(guard.leaving).toBe(false)
  })

  it('监听器挂在目标上，可以取消', () => {
    const listeners = []
    const target = {
      addEventListener: (type, fn) => { listeners.push([type, fn]) },
      removeEventListener: (type, fn) => { const i = listeners.findIndex(l => l[1] === fn); if (i >= 0) listeners.splice(i, 1) },
    }
    const reload = vi.fn()
    const stop = watchIdentityChanges(target, { freeze: vi.fn(), reload })
    expect(listeners.map(l => l[0])).toEqual(['storage'])
    listeners[0][1]({ key: DOC_EPOCH_KEY, newValue: '3:x' })
    expect(reload).toHaveBeenCalledTimes(1)
    stop()
    expect(listeners).toEqual([])
  })

  it('没有监听能力的目标不报错', () => {
    expect(() => watchIdentityChanges(null, {})()).not.toThrow()
  })

  it('同一毫秒里的两次宣告也是两个不同的值', () => {
    const storage = memoryStorage()
    announceIdentityChange(storage, 1)
    const first = storage.getItem(DOC_EPOCH_KEY)
    announceIdentityChange(storage, 1)
    expect(storage.getItem(DOC_EPOCH_KEY)).not.toBe(first)
  })

  it('同步读信号：没变、读不到、自己宣告的都不算，别的标签页宣告的才算', () => {
    const storage = memoryStorage()
    expect(identityChangedElsewhere(storage, null)).toBe(null)
    announceIdentityChange(storage, 1)
    const mine = storage.getItem(DOC_EPOCH_KEY)
    expect(identityChangedElsewhere(storage, null)).toBe(null)
    expect(identityChangedElsewhere(storage, mine)).toBe(null)
    storage.setItem(DOC_EPOCH_KEY, '2:9:tab-other')
    expect(identityChangedElsewhere(storage, mine)).toBe('2:9:tab-other')
    expect(identityChangedElsewhere(storage, '2:9:tab-other')).toBe(null)
    expect(identityChangedElsewhere({ getItem() { throw new Error('blocked') } }, null)).toBe(null)
  })
})
