// @vitest-environment happy-dom
// 备份与恢复：导出、导入、旧数据导入与小米健康读数文件都在这里；导入前「替换还是合并」的确认照旧。
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const mocks = vi.hoisted(() => ({
  navs: [], toasts: [], from: null,
  menuSheet: vi.fn(), confirmSheet: vi.fn(),
  importConflict: vi.fn(async () => null), importBackup: vi.fn(),
  updates: [], applyXiaomiPayload: vi.fn(() => ({ weights: 1, fields: 2, skipped: [] })),
}))
vi.mock('react-router-dom', () => ({
  useLocation: () => ({ state: mocks.from ? { from: mocks.from } : null }),
  useNavigate: () => (...a) => mocks.navs.push(a),
}))
vi.mock('../store/useStore.js', () => {
  const snap = () => ({
    S: { workouts: [] }, importConflict: mocks.importConflict, importBackup: mocks.importBackup,
    update: fn => { mocks.updates.push(fn); fn({ workouts: [] }) },
  })
  const useStore = selector => selector(snap())
  useStore.getState = snap
  return { useStore }
})
vi.mock('../store/useUI.js', () => {
  const snap = () => ({ toast: m => mocks.toasts.push(m), openSheet: vi.fn() })
  const useUI = selector => selector(snap())
  useUI.getState = snap
  return { useUI }
})
vi.mock('../sheets.jsx', () => ({ menuSheet: opts => mocks.menuSheet(opts), confirmSheet: opts => mocks.confirmSheet(opts) }))
vi.mock('../lib/media-sync.js', () => ({ syncMedia: vi.fn() }))
vi.mock('../lib/backup-media.js', () => ({
  readBackupFile: async file => ({ state: { from: file.name, workouts: [], routines: [] }, files: [], zip: false }),
  backupImportError: () => '读不了这个文件。',
}))
vi.mock('../components/CsvExportSheet.jsx', () => ({ csvExportSheet: vi.fn() }))
vi.mock('../lib/mobile.js', () => ({ MOBILE: false, shareExport: vi.fn() }))
vi.mock('../lib/easy-account-singleton.js', () => ({ getEasyAccount: () => ({ status: () => ({ owner: 'u1' }) }) }))
vi.mock('../lib/easy-xiaomi.js', () => ({
  applyXiaomiPayload: (...a) => mocks.applyXiaomiPayload(...a),
  describeXiaomiApply: () => '读数已写入。',
}))
vi.mock('../lib/easy-xiaomi-client.js', () => ({
  parseHealthFile: text => (text.trim().startsWith('{') ? { ok: true, payload: { body: [] } } : { ok: false, error: '这不是 JSON 文件。' }),
}))

let host, root
const mount = async () => {
  const { default: EasyBackup } = await import('./EasyBackup.jsx')
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  await act(async () => { root.render(<EasyBackup />) })
}
const row = title => [...host.querySelectorAll('.lrow')].find(r => r.querySelector('.lrow-t')?.textContent === title)
const click = async el => { await act(async () => { el.click() }) }
const pick = async (name, nth = 0, text = '{}') => {
  const input = host.querySelectorAll('input[type="file"]')[nth]
  Object.defineProperty(input, 'files', { value: [new File([text], name, { type: 'application/json' })], configurable: true })
  await act(async () => { input.dispatchEvent(new Event('change', { bubbles: true })) })
  // 读文件是异步的：等两拍，让结果落到页面上。
  for (let i = 0; i < 2; i++) await act(async () => { await new Promise(r => setTimeout(r, 0)) })
}

beforeEach(() => {
  mocks.navs.length = 0
  mocks.toasts.length = 0
  mocks.updates.length = 0
  mocks.from = null
  mocks.menuSheet.mockClear()
  mocks.confirmSheet.mockClear()
  mocks.importBackup.mockClear()
  mocks.applyXiaomiPayload.mockClear()
  mocks.importConflict.mockReset().mockResolvedValue(null)
})
afterEach(() => { act(() => root.unmount()); host.remove() })

describe('备份与恢复', () => {
  it('导出、导入与旧数据导入都在这里；旧数据导入通向迁移页', async () => {
    await mount()
    expect(row('导出备份文件')).toBeTruthy()
    expect(row('导出为表格')).toBeTruthy()
    expect(row('导入备份文件')).toBeTruthy()
    expect(row('导入旧版数据')).toBeTruthy()
    expect(host.textContent).toContain('导入前会先问清楚是替换还是合并')
    await click(row('导入旧版数据'))
    expect(mocks.navs.at(-1)).toEqual(['/migrate', { state: { from: '/backup' } }])
  })

  it('小米健康读数文件在这里导入：只添加读数，并说出结果', async () => {
    await mount()
    expect(row('导入小米健康读数')).toBeTruthy()
    await pick('xiaomi.json', 1, '{"body":[]}')
    expect(mocks.applyXiaomiPayload).toHaveBeenCalledTimes(1)
    expect(host.querySelector('[role="status"]').textContent).toBe('已导入：读数已写入。')
  })

  it('读不了的文件只说一句原因，不写任何数据', async () => {
    await mount()
    await pick('notes.txt', 1, 'not json')
    expect(mocks.applyXiaomiPayload).not.toHaveBeenCalled()
    expect(mocks.updates).toHaveLength(0)
    expect(host.querySelector('[role="status"]').textContent).toBe('这不是 JSON 文件。')
  })

  it('从设置首页进来返回键回到设置；默认回到数据与同步', async () => {
    await mount()
    expect(host.querySelector('.sp-back').textContent).toContain('数据与同步')
    mocks.from = '/settings'
    await mount()
    expect(host.querySelector('.sp-back').textContent).toContain('设置')
    await click(host.querySelector('.sp-back'))
    expect(mocks.navs.at(-1)).toEqual(['/settings'])
  })

  it('导入备份：没有冲突时也要先确认，确认后才导入', async () => {
    await mount()
    await pick('backup.json')
    expect(mocks.confirmSheet).toHaveBeenCalledTimes(1)
    expect(mocks.importBackup).not.toHaveBeenCalled()
    const dialog = mocks.confirmSheet.mock.calls[0][0]
    expect(dialog.danger).toBe(true)
    expect(dialog.message).toContain('replaces all current data')
    await act(async () => { await dialog.onConfirm() })
    expect(mocks.importBackup).toHaveBeenCalledWith({ from: 'backup.json', workouts: [], routines: [] }, { mergeWith: null })
  })

  it('导入备份：这边有备份里没有的记录时，先问替换还是合并', async () => {
    mocks.importConflict.mockResolvedValue({ workouts: 2, state: { workouts: [{ id: 'w1' }] } })
    await mount()
    await pick('backup.json')
    expect(mocks.confirmSheet).not.toHaveBeenCalled()
    const sheet = mocks.menuSheet.mock.calls[0][0]
    expect(sheet.items.map(i => i.label)).toEqual(['Replace anyway', 'Merge them in', 'Cancel'])
    await act(async () => { await sheet.items[1].onClick() })
    expect(mocks.importBackup.mock.calls[0][1]).toEqual({ mergeWith: { workouts: 2, state: { workouts: [{ id: 'w1' }] } } })
    await act(async () => { await sheet.items[0].onClick() })
    expect(mocks.importBackup.mock.calls[1][1]).toEqual({ mergeWith: null })
  })
})
