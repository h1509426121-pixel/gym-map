// @vitest-environment happy-dom
// 数据与同步：正常状态只给一个结果；立即同步、重新读取、读取游标与修订版本收在「诊断」里。
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const mocks = vi.hoisted(() => {
  const st = {
    signedIn: true, account: { user_id: 'u1', display_name: '何' }, docSync: 'ready',
    sync: { status: 'synced', rev: 7 }, history: { phase: 'ok', restored: true },
  }
  const account = {
    status: () => st,
    snapshot: () => st,
    subscribe: () => () => {},
    syncDocument: vi.fn(async () => ({ available: true, rev: 8 })),
    importHistory: vi.fn(async () => ({ ok: true })),
  }
  return { st, account, navs: [], from: null }
})
vi.mock('../lib/easy-account-singleton.js', () => ({ getEasyAccount: () => mocks.account }))
vi.mock('../store/useStore.js', () => {
  const snap = () => ({ S: { workouts: [], trash: {}, conflicts: {} } })
  const useStore = selector => selector(snap())
  useStore.getState = snap
  return { useStore }
})
vi.mock('react-router-dom', () => ({
  useLocation: () => ({ state: mocks.from ? { from: mocks.from } : null }),
  useNavigate: () => (...a) => mocks.navs.push(a),
}))

let host, root
const mount = async () => {
  const { default: EasySync } = await import('./EasySync.jsx')
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  await act(async () => { root.render(<EasySync />) })
}
const row = title => [...host.querySelectorAll('.lrow')].find(r => r.querySelector('.lrow-t')?.textContent === title)
// 首屏上的行：收起的折叠处（hidden）里的不算。
const titles = () => [...host.querySelectorAll('.lrow .lrow-t')].filter(e => !e.closest('.fold-b[hidden]')).map(e => e.textContent)
const button = label => [...host.querySelectorAll('button')].find(b => b.textContent.trim() === label)
const click = async el => { await act(async () => { el.click() }) }
const diag = () => host.querySelector('.fold-b')
const openDiag = async () => { await click(host.querySelector('.fold-h')) }

beforeEach(() => {
  mocks.st.signedIn = true
  mocks.st.docSync = 'ready'
  mocks.st.sync = { status: 'synced', rev: 7 }
  mocks.st.history = { phase: 'ok', restored: true }
  mocks.account.syncDocument.mockClear()
  mocks.account.importHistory.mockClear()
  mocks.navs.length = 0
  mocks.from = null
  localStorage.clear()
})
afterEach(() => { act(() => root.unmount()); host.remove() })

describe('数据与同步', () => {
  it('正常状态下只有同步状态与数据管理；技术细节在默认收起的「诊断」里', async () => {
    await mount()
    expect(titles()).toEqual(['同步状态', '备份与恢复', '回收站与冲突记录'])
    expect(row('同步状态').querySelector('.lrow-v').textContent).toBe('已同步')
    expect(diag().hasAttribute('hidden')).toBe(true)
    // 立即同步、重新读取、修订版本、读取游标都不在首屏，但还在（展开就能用）。
    const inDiag = diag().textContent
    expect(inDiag).toContain('服务器修订版本')
    expect(inDiag).toContain('读取游标')
    expect(inDiag).toContain('立即同步')
    expect(host.querySelector('.fold-h').textContent).toContain('诊断')
    // 旧数据导入只在「备份与恢复」里。
    expect(host.textContent).not.toContain('导入旧版数据')
  })

  it('三个结果：已同步 / 正在同步 / 暂时未同步；失败时才给重试', async () => {
    await mount()
    expect(button('重试同步')).toBeUndefined()
    mocks.st.sync = { status: 'syncing' }
    await mount()
    expect(row('同步状态').querySelector('.lrow-v').textContent).toBe('正在同步')
    mocks.st.sync = { status: 'error', lastError: '网络连接失败' }
    await mount()
    expect(row('同步状态').querySelector('.lrow-v').textContent).toBe('暂时未同步')
    expect(host.querySelector('.sect-f').textContent).toContain('网络连接失败')
    await click(button('重试同步'))
    expect(mocks.account.syncDocument).toHaveBeenCalledTimes(1)
    expect(host.querySelector('[role="status"]').textContent).toBe('已与云端同步。')
    // 同步成功的话里不再夹带修订号（修订版本只在诊断里）。
    expect(host.querySelector('[role="status"]').textContent).not.toContain('修订')
  })

  it('诊断：修订版本与读取游标如实显示；旧记录需要处理时才给「重新读取」', async () => {
    localStorage.setItem('easy_account_items_cursor_v1:u1', '42')
    await mount()
    await openDiag()
    expect(diag().hasAttribute('hidden')).toBe(false)
    expect(row('服务器修订版本').querySelector('.lrow-v').textContent).toBe('7')
    expect(row('读取游标').querySelector('.lrow-v').textContent).toBe('42')
    expect(row('账户历史')).toBeTruthy()
    expect(button('重新读取')).toBeUndefined()
    mocks.st.history = { phase: 'failed', reason: 'import-failed', error: '网络连接失败' }
    await mount()
    await openDiag()
    expect(row('账户历史').textContent).toContain('旧记录没有读到')
    await click(button('重新读取'))
    expect(mocks.account.importHistory).toHaveBeenCalledWith({ force: true })
  })

  it('没有游标就是还没读过；云同步没部署时不摆「立即同步」', async () => {
    mocks.st.docSync = 'unavailable'
    await mount()
    expect(row('同步状态').querySelector('.lrow-v').textContent).toBe('暂时未同步')
    expect(row('读取游标').querySelector('.lrow-v').textContent).toBe('还没有读过')
    expect(button('立即同步')).toBeUndefined()
    expect(host.querySelector('.sect-f').textContent).toContain('服务器还没有部署云同步')
  })

  it('未登录：说明数据只在这台设备上，并给登录入口', async () => {
    mocks.st.signedIn = false
    mocks.st.account = null
    mocks.st.sync = null
    await mount()
    expect(host.querySelector('.sect-f').textContent).toContain('还没有登录账户')
    await click(button('去登录'))
    expect(mocks.navs.at(-1)).toEqual(['/account', { state: { from: '/sync' } }])
    mocks.st.signedIn = true
    mocks.st.account = { user_id: 'u1', display_name: '何' }
    mocks.st.sync = { status: 'synced', rev: 7 }
  })

  it('回收站与冲突记录保留，并写明待处理的数量', async () => {
    await mount()
    expect(row('回收站与冲突记录').textContent).toContain('没有待处理')
    await click(row('回收站与冲突记录'))
    expect(mocks.navs.at(-1)).toEqual(['/recover', { state: { from: '/sync' } }])
  })

  it('返回键回到来时的页面：从账户页的「同步详情」进来就回账户', async () => {
    await mount()
    expect(host.querySelector('.sp-back').textContent).toContain('设置')
    await click(host.querySelector('.sp-back'))
    expect(mocks.navs.at(-1)).toEqual(['/settings'])
    mocks.from = '/account'
    await mount()
    expect(host.querySelector('.sp-back').textContent).toContain('账户')
    await click(host.querySelector('.sp-back'))
    expect(mocks.navs.at(-1)).toEqual([-1])
  })
})
