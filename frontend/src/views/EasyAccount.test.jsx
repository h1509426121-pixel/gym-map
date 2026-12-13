// @vitest-environment happy-dom
// 账户页：首屏只回答三件事（我是谁、登录状态、同步状态）；隐私与数据、危险操作、登录 / 退出 / 改密码。
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const mocks = vi.hoisted(() => {
  const account = {
    signedIn: true,
    sync: { status: 'synced', rev: 7 },
    docSync: 'ready',
    history: { phase: 'ok', restored: true },
    status: () => ({
      signedIn: account.signedIn,
      account: account.signedIn ? { user_id: 'u1', display_name: '何', legacy_profile_id: 'p1' } : null,
      docSync: account.docSync, sync: account.sync, history: account.history,
      lastImport: null, lastHealth: null, lastError: null,
    }),
    logout: vi.fn(async () => ({ forgot: false })),
    login: vi.fn(), register: vi.fn(), importHistory: vi.fn(), syncHealth: vi.fn(), syncDocument: vi.fn(), changePassword: vi.fn(),
  }
  const duo = { partners: [], invite: null, links: [], linksAvailable: null, note: '' }
  return { account, duo, confirmSheet: vi.fn(), navs: [], sheets: [], deleteWorkouts: vi.fn() }
})
vi.mock('../lib/easy-account-singleton.js', () => ({ getEasyAccount: () => mocks.account }))
vi.mock('../lib/easy-account-auth.js', () => ({ loginMessage: e => String(e?.message || e) }))
vi.mock('../store/useStore.js', () => {
  const snap = () => ({ S: { workouts: [] } })
  const useStore = selector => selector(snap())
  useStore.getState = snap
  return { useStore }
})
vi.mock('../store/useUI.js', () => {
  const snap = () => ({ toast: vi.fn(), openSheet: render => { mocks.sheets.push(render); return { close: vi.fn() } } })
  const useUI = selector => selector(snap())
  useUI.getState = snap
  return { useUI }
})
vi.mock('../store/useDuo.js', () => ({
  useDuo: Object.assign(
    selector => selector(mocks.duo),
    {
      getState: () => ({
        ...mocks.duo,
        refreshPartners: async () => {}, refreshLinks: async () => {}, flush: async () => {}, pullInbox: async () => {},
        setAllow: async () => {}, start: () => {}, end: async () => {}, unlink: async () => {},
      }),
      setState: vi.fn(),
    },
  ),
}))
vi.mock('../components/Avatar.jsx', () => ({
  AvatarFace: ({ name }) => <span className="sp-avatar">{name || ''}</span>,
  AvatarSection: () => <div data-avatar-editor>头像编辑器</div>,
}))
vi.mock('../components/DeleteWorkouts.jsx', () => ({ deleteWorkoutsSheet: opts => mocks.deleteWorkouts(opts) }))
vi.mock('../lib/mobile.js', () => ({ MOBILE: false, shareExport: vi.fn() }))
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
const row = title => [...host.querySelectorAll('.lrow')].find(r => r.querySelector('.lrow-t')?.textContent === title)
const click = async el => { await act(async () => { el.click() }) }
const set = (input, value) => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value)
  input.dispatchEvent(new Event('input', { bubbles: true }))
}
const reset = () => {
  mocks.account.signedIn = true
  mocks.account.sync = { status: 'synced', rev: 7 }
  mocks.account.docSync = 'ready'
  mocks.account.history = { phase: 'ok', restored: true }
  mocks.account.logout.mockClear()
  mocks.account.changePassword.mockClear()
  mocks.confirmSheet.mockClear()
  mocks.deleteWorkouts.mockClear()
  mocks.navs.length = 0
  mocks.sheets.length = 0
  mocks.duo.partners = []
  mocks.duo.links = []
  mocks.duo.invite = null
  mocks.duo.linksAvailable = null
  mocks.duo.note = ''
}

describe('账户页：首屏只回答三件事', () => {
  beforeEach(reset)
  afterEach(() => { act(() => root.unmount()); host.remove() })

  it('已登录：头像 + 名字、登录状态、同步状态；立即同步、修订版本、设备与健康都不在这里', async () => {
    await mount()
    expect(host.querySelector('.sp-acct .lrow-t').textContent).toBe('何')
    expect(host.querySelector('.sp-avatar').textContent).toBe('何')
    expect(row('登录状态').textContent).toContain('已登录')
    expect(row('云同步').textContent).toContain('已同步')
    for (const gone of ['立即同步', '修订', '设备与健康', '重新读取', '旧记录与同步']) expect(host.textContent, gone).not.toContain(gone)
    // 登录状态只说一次：标题下面那句不再重复「已登录」。
    expect(host.querySelector('.sp-summary').textContent).not.toContain('已登录')
  })

  it('同步状态只有三个结果：已同步 / 正在同步 / 暂时未同步', async () => {
    const seen = {}
    for (const [status, label] of [['synced', '已同步'], ['syncing', '正在同步'], ['pending', '正在同步'],
      ['offline', '暂时未同步'], ['conflict', '暂时未同步'], ['error', '暂时未同步']]) {
      mocks.account.sync = { status }
      await mount()
      seen[status] = row('云同步').querySelector('.lrow-v').textContent
      expect(seen[status], status).toBe(label)
      act(() => root.unmount())
    }
    // 云同步没部署、或还没有检测到：同样只说「暂时未同步」，不另造第四种说法。
    mocks.account.sync = null
    mocks.account.docSync = 'unavailable'
    await mount()
    expect(row('云同步').querySelector('.lrow-v').textContent).toBe('暂时未同步')
    expect(new Set(Object.values(seen))).toEqual(new Set(['已同步', '正在同步', '暂时未同步']))
  })

  it('技术细节收进「同步详情」；旧记录需要处理时才在这一行提一句', async () => {
    await mount()
    expect(row('同步详情').querySelector('.lrow-s')).toBeNull()
    await click(row('同步详情'))
    expect(mocks.navs.at(-1)).toEqual(['/sync', { state: { from: '/account' } }])
    mocks.account.history = { phase: 'failed', reason: 'import-failed', error: '网络连接失败' }
    await mount()
    expect(row('同步详情').querySelector('.lrow-s').textContent).toBe('旧记录没有读到')
  })

  it('头像并在这一页：点名字那一行就打开头像编辑器，不再另开一个账户入口', async () => {
    await mount()
    expect(mocks.sheets).toHaveLength(0)
    await click(host.querySelector('.sp-acct'))
    expect(mocks.sheets).toHaveLength(1)
    const h = document.createElement('div'); document.body.appendChild(h)
    const r = createRoot(h)
    await act(async () => { r.render(mocks.sheets[0](vi.fn())) })
    expect(h.querySelector('[data-avatar-editor]')).toBeTruthy()
    act(() => r.unmount()); h.remove()
  })
})

describe('账户页：登录、退出与密码', () => {
  beforeEach(reset)
  afterEach(() => { act(() => root.unmount()); host.remove() })

  it('未登录：与首次进入共用同一套登录 / 注册表单；本机档案只在未登录时出现', async () => {
    mocks.account.signedIn = false
    await mount()
    expect(host.textContent).toContain('登录账户')
    expect(host.textContent).toContain('数字账号')
    expect(host.textContent).toContain('不收短信验证码')
    expect(host.textContent).toContain('本机档案')
    expect(host.textContent).toContain('当前是本机模式')
    expect(host.textContent).not.toContain('登录状态')
    // 登录后一个账户就是一个人：这一行不再出现。
    mocks.account.signedIn = true
    await mount()
    expect(host.textContent).not.toContain('同一台设备上多人轮流记录')
  })

  it('普通退出不动这台设备上的副本', async () => {
    await mount()
    await click(button('退出登录'))
    expect(mocks.account.logout).toHaveBeenCalledWith()
    expect(host.textContent).toContain('已退出登录，回到本机模式')
  })

  it('存储写满时退出被拒绝：说清原因，并给「仍要退出」的出口', async () => {
    mocks.account.logout.mockRejectedValueOnce(Object.assign(new Error('设备空间不足'), { code: 'SAVE_FAILED' }))
    await mount()
    await click(button('退出登录'))
    expect(host.querySelector('[role="status"]').textContent).toContain('设备空间不足')
    await click(button('仍要退出（放弃这台设备上没存下的账户副本）'))
    expect(mocks.account.logout).toHaveBeenLastCalledWith({ forget: true })
  })

  it('修改密码', async () => {
    await mount()
    await click(row('修改密码'))
    const input = host.querySelector('input[type="password"]')
    await act(async () => { set(input, 'newsecret123') })
    await act(async () => { input.closest('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })) })
    expect(mocks.account.changePassword).toHaveBeenCalledWith('newsecret123')
    expect(host.textContent).toContain('密码已修改')
  })
})

describe('账户页：隐私与数据、危险操作', () => {
  beforeEach(reset)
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

  it('删除全部训练记录在「危险操作」里：登录与否都在，并先给一份备份', async () => {
    await mount()
    const danger = [...host.querySelectorAll('.sect')].find(s => s.querySelector('.sect-t')?.textContent === '危险操作')
    expect(danger).toBeTruthy()
    expect(danger.textContent).toContain('删除全部训练记录')
    expect(danger.textContent).toContain('不能撤销')
    await click(row('删除全部训练记录'))
    expect(mocks.deleteWorkouts).toHaveBeenCalledTimes(1)
    expect(mocks.deleteWorkouts.mock.calls[0][0].signedIn).toBe(true)
    expect(typeof mocks.deleteWorkouts.mock.calls[0][0].onBackup).toBe('function')
    mocks.account.signedIn = false
    await mount()
    expect(row('删除全部训练记录')).toBeTruthy()
    await click(row('删除全部训练记录'))
    expect(mocks.deleteWorkouts.mock.calls.at(-1)[0].signedIn).toBe(false)
  })

  it('没有登录时不显示隐私与数据这一段，也不出现移除账户数据的按钮', async () => {
    mocks.account.signedIn = false
    await mount()
    expect(host.textContent).not.toContain('隐私与数据')
    expect(button('从这台设备上移除这个账户的数据')).toBeUndefined()
    expect(host.textContent).toContain('当前是本机模式')
  })

  it('演示数据重置不再出现在账户页', async () => {
    await mount()
    expect(host.textContent).not.toContain('演示数据')
  })
})
