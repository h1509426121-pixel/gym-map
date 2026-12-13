// @vitest-environment happy-dom
import { describe, it, expect, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'

// 搭子卡片只在登录后出现：账户门面与搭子状态都用替身，渲染出静态标记来核对内容。
const mocks = vi.hoisted(() => ({
  duo: { partners: [{ id: 'u2', name: '玉', account: null, allow: true, status: 'active' }], invite: null, note: '', busy: false },
}))

vi.mock('../lib/easy-account-singleton.js', () => ({
  getEasyAccount: () => ({
    status: () => ({ signedIn: true, account: { user_id: 'u1', display_name: '我', legacy_profile_id: 'p1' }, docSync: 'unavailable', sync: null, lastError: null }),
    ownerId: () => 'u1',
    rpc: async () => ({}),
  }),
}))
vi.mock('../store/useDuo.js', () => ({
  useDuo: Object.assign(
    selector => (typeof selector === 'function' ? selector(mocks.duo) : mocks.duo),
    { getState: () => ({ ...mocks.duo, refreshPartners: async () => {}, createInvite: async () => ({ token: 'ABC123' }), cancelInvite: async () => {}, accept: async () => {}, setAllow: async () => {}, start: () => {}, end: async () => {} }) },
  ),
}))

const { default: EasyAccount } = await import('./EasyAccount.jsx')

describe('账户页的搭子卡片', () => {
  const html = renderToStaticMarkup(<MemoryRouter><EasyAccount /></MemoryRouter>)

  it('登录后列出现有搭子、授权状态与可执行的操作', () => {
    expect(html).toContain('健身搭子')
    expect(html).toContain('玉')
    expect(html).toContain('可以帮你代记训练记录')
    expect(html).toContain('撤销代记')
    expect(html).toContain('开始双人训练')
    expect(html).toContain('生成邀请码')
    expect(html).toContain('搭子给你的邀请码')
  })

  it('写明边界：只代记训练记录、看不到身体与健康数据、服务端校验授权', () => {
    expect(html).toContain('搭子只能帮你记训练记录')
    expect(html).toContain('看不到你的身体、健康数据')
    expect(html).toContain('服务端校验授权')
  })
})
