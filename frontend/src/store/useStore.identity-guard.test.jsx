// @vitest-environment happy-dom

/* 另一个标签页切换了身份（统一账户登录 / 退出、本机档案切换，lib/easy-account-tabs.js）之后，
   这个标签页手里的副本已经不是当前身份的，不能再写回去：写回去会把两个身份的文档合并在一起。
   闸门在 persist 里、写在任何东西之前，同步读信号——storage 事件可能排在另一个标签页自己的
   定时器后面，那时旧身份的副本已经写进去了。 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({ api: null }))
vi.mock('../lib/api.js', () => ({ api: (...a) => h.api(...a), setRemoteAuth: () => {} }))
vi.mock('./useUI.js', () => ({ useUI: { getState: () => ({ toast: () => {} }) } }))

// The store's heavy imports are transformed while the file is collected (see useStore.tabs.test.jsx).
await Promise.all([
  import('../lib/exercises.js'), import('../lib/mobile.js'), import('../lib/sync-merge.js'), import('../lib/media-store.js'),
  import('../lib/remote.js'), import('../lib/health-sync.js'), import('../lib/i18n.js'),
])

const EPOCH = 'easy_account_doc_epoch_v1'
const savedRaw = () => localStorage.getItem('gym_state_v1')
const saved = () => JSON.parse(savedRaw())
const openTab = async () => {
  vi.resetModules()
  const m = await import('./useStore.js')
  m.useStore.setState({ user: null, ready: true })
  return m.useStore
}

describe('身份切换的同步闸', () => {
  beforeEach(() => { localStorage.clear() })
  afterEach(() => { vi.resetModules() })

  it('没有信号时照常写入', async () => {
    const store = await openTab()
    store.getState().update(S => { S.unit = 'lb' })
    expect(saved().unit).toBe('lb')
  })

  it('自己宣告的信号不挡自己的写入', async () => {
    const store = await openTab()
    const { announceIdentityChange } = await import('../lib/easy-account-tabs.js')
    announceIdentityChange(localStorage)
    store.getState().update(S => { S.unit = 'lb' })
    expect(saved().unit).toBe('lb')
  })

  // 放最后：这一条会把本文件的 Storage 写入封住（这个标签页正在离开）。
  it('别的标签页宣告切换后，这个标签页的改动不再写进存储', async () => {
    const store = await openTab()
    store.getState().update(S => { S.unit = 'lb' })
    const before = savedRaw()
    expect(saved().unit).toBe('lb')
    localStorage.setItem(EPOCH, '1:1:tab-other')
    store.getState().update(S => { S.restSec = 120 })
    expect(savedRaw()).toBe(before)
    // 这次改动哪都不去：这个标签页正在离开，随后重新加载成新身份的文档。
    expect(store.getState().S.restSec).toBe(90)
  })
})
