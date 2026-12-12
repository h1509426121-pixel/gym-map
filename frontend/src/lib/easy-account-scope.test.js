import { describe, it, expect } from 'vitest'
import { activeOwner, setActiveOwner, loadAccountState, saveAccountState, dropAccountState, stashLocalState, takeLocalState, dropLocalState, listAccountStates, accountStateKey, LOCAL_STATE_KEY } from './easy-account-scope.js'

const memoryStorage = (failWrites = false) => {
  const m = new Map()
  return {
    getItem: k => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { if (failWrites) throw new Error('QuotaExceededError'); m.set(k, String(v)) },
    removeItem: k => { m.delete(k) },
    get length() { return m.size },
    key: i => [...m.keys()][i] ?? null,
  }
}

describe('账户与本机模式的副本', () => {
  it('每个账户一份副本，键里带账户 id', () => {
    const s = memoryStorage()
    expect(saveAccountState(s, 'u1', { workouts: [1] })).toBe(true)
    expect(saveAccountState(s, 'u2', { workouts: [2] })).toBe(true)
    expect(loadAccountState(s, 'u1')).toEqual({ workouts: [1] })
    expect(loadAccountState(s, 'u2')).toEqual({ workouts: [2] })
    expect(loadAccountState(s, 'u3')).toBe(null)
    expect(listAccountStates(s).sort()).toEqual(['u1', 'u2'])
    dropAccountState(s, 'u1')
    expect(loadAccountState(s, 'u1')).toBe(null)
    expect(accountStateKey('u1')).toBe('easy_account_state_v1:u1')
  })

  it('本机副本单独存，退出登录时原样取回', () => {
    const s = memoryStorage()
    stashLocalState(s, { workouts: ['local'] })
    expect(takeLocalState(s)).toEqual({ workouts: ['local'] })
    dropLocalState(s)
    expect(s.getItem(LOCAL_STATE_KEY)).toBe(null)
  })

  it('当前是哪个账户：没登录就是没有', () => {
    const s = memoryStorage()
    expect(activeOwner(s)).toBe(null)
    setActiveOwner(s, 'u1')
    expect(activeOwner(s)).toBe('u1')
    setActiveOwner(s, null)
    expect(activeOwner(s)).toBe(null)
  })

  it('存不下时如实返回 false，不假装存好了', () => {
    const s = memoryStorage(true)
    expect(saveAccountState(s, 'u1', { workouts: [] })).toBe(false)
    expect(stashLocalState(s, { workouts: [] })).toBe(false)
  })

  it('坏掉的内容读成 null，不会让启动崩掉', () => {
    const s = memoryStorage()
    s.setItem(accountStateKey('u1'), '{not json')
    expect(loadAccountState(s, 'u1')).toBe(null)
  })
})
