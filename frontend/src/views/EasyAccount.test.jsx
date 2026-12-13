// @vitest-environment happy-dom
// 账户页的隐私与数据：归属说明、移除这台设备上的账户数据（先说清楚后果，再退出并删除副本）。
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const mocks = vi.hoisted(() => {
  const account = {
    signedIn: true,
    status: () => ({ signedIn: account.signedIn, account: account.signedIn ? { user_id: 'u1', display_name: '何', legacy_profile_id: 'p1' } : null, docSync: 'unknown', lastImport: null, lastHealth: null, lastError: null }),
    logout: vi.fn(async () => ({ forgot: false })),
    login: vi.fn(), register: vi.fn(), importHistory: vi.fn(), syncHealth: vi.fn(), syncDocument: vi.fn(), changePassword: vi.fn(),
  }
  return { account, confirmSheet: vi.fn(), navs: [] }
})
vi.mock('../lib/easy-account-singleton.js', () => ({ getEasyAccount: () => mocks.account }))
vi.mock('../lib/easy-account-auth.js', () => ({ loginMessage: e => String(e?.message || e) }))
vi.mock('../store/useStore.js', () => ({ useStore: selector => selector({ resetDemo: vi.fn() }) }))
vi.mock('../lib/demo.js', () => ({ DEMO: false }))
vi.mock('../sheets.jsx', () => ({ confirmSheet: opts => mocks.confirmSheet(opts) }))
vi.mock('react-router-dom', () => ({ useLocation: () => ({}), useNavigate: () => (...a) => mocks.navs.push(a) }))

let host, root
const mount = async () => {
  const { default: EasyAccount } = await import('./EasyAccount.jsx')
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  await act(async () => { root.render(<EasyAccount />) })
}
const button = label => [...host.querySelectorAll('button')].find(b => b.textContent.trim() === label)
const click = async el => { await act(async () => { el.click() }) }

describe('账户页：隐私与数据', () => {
  beforeEach(() => { mocks.account.signedIn = true; mocks.account.logout.mockClear(); mocks.confirmSheet.mockClear() })
  afterEach(() => { act(() => root.unmount()); host.remove() })

  it('已登录时写明数据归属，并说明普通退出后副本还留着', async () => {
    await mount()
    const text = host.textContent
    expect(text).toContain('隐私与数据')
    expect(text).toContain('别的账户读不到')
    expect(text).toContain('留在本机，登录不会把它们带到账户里')
    expect(text).toContain('退出后，这个账户在这台设备上的副本会留着')
  })

  it('移除账户数据：先弹确认并说清后果，确认后才退出并删除副本', async () => {
    await mount()
    await click(button('从这台设备上移除这个账户的数据'))
    expect(mocks.account.logout).not.toHaveBeenCalled()
    const opts = mocks.confirmSheet.mock.calls[0][0]
    expect(opts.danger).toBe(true)
    expect(opts.confirmText).toBe('移除并退出')
    expect(opts.message).toContain('还没同步到云端的数据会一起消失')
    await act(async () => { await opts.onConfirm() })
    expect(mocks.account.logout).toHaveBeenCalledWith({ forget: true })
    expect(host.textContent).toContain('已退出登录，并移除了这个账户在这台设备上的数据')
  })

  it('普通退出不动这台设备上的副本', async () => {
    await mount()
    await click(button('退出登录'))
    expect(mocks.account.logout).toHaveBeenCalledWith()
    expect(host.textContent).toContain('已退出登录，回到本机模式')
  })

  it('没有登录时不显示隐私与数据这一段', async () => {
    mocks.account.signedIn = false
    await mount()
    expect(host.textContent).not.toContain('隐私与数据')
    expect(host.textContent).toContain('当前是本机模式')
  })
})
