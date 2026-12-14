// 搭子卡片：按数字账号邀请是主要方式；邀请码收进折叠处；代记队列只在异常时显示。
// 搭子状态用替身，渲染出静态标记来核对内容。
import { describe, it, expect, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'

const mocks = vi.hoisted(() => ({
  duo: { partners: [{ id: 'u2', name: '玉', account: null, allow: true, status: 'active' }], invite: null, links: [], linksAvailable: null, note: '' },
}))

vi.mock('../lib/easy-account-singleton.js', () => ({
  getEasyAccount: () => ({
    status: () => ({ signedIn: true, account: { user_id: 'u1', display_name: '我', legacy_profile_id: 'p1' }, docSync: 'unavailable', sync: null, history: { phase: 'ok', restored: true }, lastError: null }),
    ownerId: () => 'u1',
    rpc: async () => ({}),
  }),
}))
vi.mock('../store/useStore.js', () => {
  const snap = () => ({ S: { workouts: [] } })
  const useStore = selector => selector(snap())
  useStore.getState = snap
  return { useStore }
})
vi.mock('../store/useUI.js', () => {
  const snap = () => ({ toast: vi.fn(), openSheet: () => ({ close: vi.fn() }) })
  const useUI = selector => selector(snap())
  useUI.getState = snap
  return { useUI }
})
vi.mock('../components/Avatar.jsx', () => ({ AvatarFace: () => null, AvatarSection: () => null }))
vi.mock('../components/DeleteWorkouts.jsx', () => ({ deleteWorkoutsSheet: () => {} }))
vi.mock('../lib/mobile.js', () => ({ MOBILE: false, shareExport: vi.fn() }))
vi.mock('../store/useDuo.js', () => ({
  useDuo: Object.assign(
    selector => (typeof selector === 'function' ? selector(mocks.duo) : mocks.duo),
    { getState: () => ({ ...mocks.duo, refreshPartners: async () => {}, createInvite: async () => ({ token: 'ABC123' }), cancelInvite: async () => {}, accept: async () => {}, setAllow: async () => {}, start: () => {}, end: async () => {} }) },
  ),
}))

const { default: EasyAccount } = await import('./EasyAccount.jsx')

const render = () => renderToStaticMarkup(<MemoryRouter><EasyAccount /></MemoryRouter>)
const foldOf = (html, title) => {
  const start = html.indexOf(`<span>${title}</span>`)
  expect(start, title).toBeGreaterThan(-1)
  const head = html.slice(Math.max(0, start - 200), start)
  expect(head, title).toContain('aria-expanded="false"')
  return html.slice(start)
}

describe('账户页的搭子卡片', () => {
  it('登录后列出现有搭子、授权状态与可执行的操作', () => {
    const html = render()
    expect(html).toContain('健身搭子')
    expect(html).toContain('玉')
    // 已部署接口的两个方向：只有「我可以帮他记」的那一位能开始双人训练。
    expect(html).toContain('你可以帮他记训练记录')
    expect(html).toContain('开始双人训练')
    expect(html).not.toContain('他可以帮你记训练记录')
    expect(html).not.toContain('撤销他的代记')
  })

  it('「他可以帮我记」的方向只给撤销；没有必然被服务端拒绝的「允许代记」', () => {
    mocks.duo.partners = [{ id: 'u3', name: '路人', account: null, allow: false, allowForMe: true, status: 'active' }]
    const other = render()
    expect(other).toContain('他可以帮你记训练记录')
    expect(other).toContain('撤销他的代记')
    expect(other).not.toContain('开始双人训练')
    expect(other).not.toContain('允许代记')
    mocks.duo.partners = [{ id: 'u2', name: '玉', account: null, allow: true, status: 'active' }]
  })

  it('按数字账号添加搭子是主要方式；邀请可以确认或拒绝，搭子可以解除', () => {
    mocks.duo.linksAvailable = true
    mocks.duo.links = [{ id: 'l1', incoming: true, otherName: '阿明', otherId: 'u9' }, { id: 'l2', incoming: false, otherName: '小周', otherId: 'u8' }]
    const html = render()
    expect(html).toContain('按账号邀请')
    expect(html).toContain('对方的数字账号')
    expect(html).toContain('按账号发出邀请')
    expect(html).toContain('邀请你做搭子')
    expect(html).toContain('确认')
    expect(html).toContain('拒绝')
    expect(html).toContain('撤回邀请')
    expect(html).toContain('解除绑定')
    mocks.duo.links = []
    mocks.duo.linksAvailable = null
  })

  it('生成和输入邀请码不再是常规入口：收在默认收起的折叠处，老用户照常能用', () => {
    const html = render()
    const code = foldOf(html, '用邀请码（兼容旧方式）')
    expect(code).toContain('生成邀请码')
    expect(code).toContain('搭子给你的邀请码')
    expect(code).toContain('确认并建立关系')
    // 常规区域（折叠处之外）不再摆邀请码。
    expect(html.slice(0, html.indexOf('<span>用邀请码（兼容旧方式）</span>') - 200)).not.toContain('邀请码')
  })

  it('服务器还没部署「按账号邀请」时，折叠处里说清只能用邀请码', () => {
    mocks.duo.linksAvailable = false
    const html = render()
    expect(foldOf(html, '用邀请码（兼容旧方式）')).toContain('暂时只能用邀请码')
    expect(html).not.toContain('按账号发出邀请')
    mocks.duo.linksAvailable = null
  })

  it('代记队列只在有异常时显示', () => {
    expect(render()).not.toContain('组代记')
    mocks.duo.note = '2 组代记保存在本机，等待联网或对方授权。'
    const html = render()
    expect(html).toContain('2 组代记保存在本机，等待联网或对方授权。')
    // 这句话在健身搭子折叠处之外：收起搭子时也看得见。
    expect(html.indexOf('2 组代记保存在本机')).toBeLessThan(html.indexOf('<span>健身搭子</span>'))
    mocks.duo.note = ''
  })

  it('写明边界：只代记训练记录、看不到身体与健康数据、服务端校验授权', () => {
    const html = render()
    expect(html).toContain('搭子只能帮你记训练记录')
    expect(html).toContain('看不到你的身体、健康数据')
    expect(html).toContain('服务端校验授权')
  })
})
