// @vitest-environment happy-dom
// 恢复首页（产品精简 · 第十节）：正背面人体图 + 一句状态 + 最多几行需要关注的肌群；全部肌群是
// 人体图的补充视图（同一个切换），不再是一套并列的入口；估算说明在右上角的信息入口；旧记录的
// 提示只在账户历史需要处理时才出现。恢复时间一律写成估算，颜色只表示估算的状态。
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import Recovery from './Recovery.jsx'
import { DEF, useStore } from '../store/useStore.js'
import { readRecovery, attentionRows, recoveryStatusLine } from '../lib/easy-recovery-read.js'
import { EASY_MUSCLES, EASY_STATE_LABEL } from '../lib/easy-muscles.js'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

// 账户门面在测试里不启动：肌群状态照常按本机记录算（readRecovery），只把「旧记录读到没有」
// 和账户历史的状态交给测试控制。
const m = vi.hoisted(() => ({ status: { signedIn: false }, error: false, loading: false, retried: 0, path: '/recovery' }))
vi.mock('../lib/use-easy-recovery.js', async () => {
  const { readRecovery } = await import('../lib/easy-recovery-read.js')
  return {
    useEasyRecovery: S => ({
      ...readRecovery(S, Date.now()),
      legacyLoading: m.loading,
      legacyError: m.error,
      retryLegacy: () => { m.retried += 1 },
    }),
  }
})
vi.mock('../lib/easy-account-status.js', async orig => ({ ...(await orig()), useEasyAccountStatus: () => m.status }))

const DAY = 86400000
const pad = n => String(n).padStart(2, '0')
const isoOf = ms => { const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` }
const ago = days => Date.now() - days * DAY
const set = (over = {}) => ({ w: 60, r: 8, done: true, ...over })
const press = sets => ({ id: 'custom-press', n: '自定义卧推', tg: 'chest', sm: ['triceps'], sets })
const workout = (days, entries) => ({ id: 'w' + days, d: isoOf(ago(days)), start: ago(days), entries })
const state = (over = {}) => ({
  ...DEF, unit: 'kg', body: 'male', recoveryFeedback: {}, activities: {},
  workouts: [workout(0.1, [press(Array.from({ length: 10 }, () => set()))])],
  ...over,
})

let host, root
const unmount = () => { if (root) { act(() => root.unmount()); host.remove(); root = null } }
const render = () => {
  unmount()
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  const Probe = () => { m.path = useLocation().pathname; return null }
  act(() => root.render(
    <MemoryRouter initialEntries={['/recovery']}>
      <Routes>
        <Route path="/recovery" element={<Recovery />} />
        <Route path="/recovery/about" element={<Probe />} />
        <Route path="/recovery/muscle/:id" element={<Probe />} />
      </Routes>
    </MemoryRouter>,
  ))
}
const click = el => act(() => el.dispatchEvent(new MouseEvent('click', { bubbles: true })))
const pressKey = (el, key) => act(() => el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true })))
const text = () => host.textContent
const viewButton = label => [...host.querySelectorAll('[role="group"][aria-label="恢复视图"] button')].find(b => b.textContent === label)

beforeEach(() => {
  m.status = { signedIn: false }
  m.error = false
  m.loading = false
  m.retried = 0
  m.path = '/recovery'
  useStore.setState({ S: state() })
})
afterEach(unmount)

it('首页只留人体图、一句状态和需要关注的肌群；恢复时间写成估算，没有百分比', () => {
  render()
  const model = readRecovery(useStore.getState().S, Date.now())
  expect(model.rest + model.recovering).toBeGreaterThan(0)

  expect(host.querySelector('.sp-root-title').textContent).toBe('恢复')
  expect(host.querySelector('.sp-root-kicker').textContent).toMatch(/月.*日 · 周/)
  expect(host.querySelector('.sp-root-lead').textContent).toBe(recoveryStatusLine(model))

  // 正背面人体图：两个视图，肌群可点选、键盘可达，状态写进可访问的名字
  const views = host.querySelectorAll('svg.ep-bm-v')
  expect(views).toHaveLength(2)
  expect([...views].map(v => v.getAttribute('aria-label'))).toEqual(['男性人体正面肌群图', '男性人体背面肌群图'])
  const chest = host.querySelector('[data-muscle="chest"]')
  expect(chest.getAttribute('role')).toBe('button')
  expect(chest.getAttribute('tabindex')).toBe('0')
  expect(chest.getAttribute('aria-label')).toBe(`胸大肌，${EASY_STATE_LABEL[model.states.chest.state]}`)
  // 16 个肌群都画在图上（有的同时出现在正面和背面）
  expect([...new Set([...host.querySelectorAll('[data-muscle]')].map(g => g.getAttribute('data-muscle')))].sort())
    .toEqual(EASY_MUSCLES.map(muscle => muscle.id).sort())
  // 图例：四种状态各有形状和文字；数据不足写「尚无法评估」
  expect([...host.querySelectorAll('.ep-legend li')].map(li => li.textContent)).toEqual(['需要休息', '恢复中', '状态平稳', '尚无法评估'])
  expect(text()).toContain('颜色只表示估算的状态，不是身体真实情况。')
  expect(text()).not.toContain('暂无记录')

  // 需要关注的肌群：最多三行，每行一条估算时间
  const rows = [...host.querySelectorAll('.sect .lrow')]
  expect(rows).toHaveLength(attentionRows(model.rows).length)
  expect(rows.length).toBeGreaterThan(0)
  expect(rows.length).toBeLessThanOrEqual(3)
  for (const row of rows) expect(row.querySelector('.lrow-s').textContent).toMatch(/^预计还要 \d+ 小时恢复（估算）$/)
  expect(text()).not.toMatch(/%/)

  // 原来那套并列入口没有了
  expect([...host.querySelectorAll('.lrow')].some(r => r.textContent === '全部肌群' || r.textContent === '关于恢复估算')).toBe(false)
  expect(m.path).toBe('/recovery')
})

it('全部肌群是人体图的补充视图：切换后是一份完整列表，不再有第二套并列的页面', () => {
  render()
  const group = host.querySelector('[role="group"][aria-label="恢复视图"]')
  expect(group).toBeTruthy()
  expect(viewButton('人体图').getAttribute('aria-pressed')).toBe('true')
  expect(viewButton('全部肌群').getAttribute('aria-pressed')).toBe('false')
  expect(host.querySelector('.ep-bm')).toBeTruthy()

  click(viewButton('全部肌群'))
  expect(viewButton('全部肌群').getAttribute('aria-pressed')).toBe('true')
  const model = readRecovery(useStore.getState().S, Date.now())
  const rows = [...host.querySelectorAll('.sect .lrow')]
  expect(rows).toHaveLength(EASY_MUSCLES.length)
  expect(rows.map(r => r.querySelector('.lrow-t').textContent)).toEqual(model.rows.map(r => r.name))
  // 列表里已经按状态排好，人体图、图例和「需要关注」那几行都不再重复出现
  expect(host.querySelector('.ep-bm')).toBeNull()
  expect(host.querySelector('.ep-legend')).toBeNull()
  expect(host.querySelector('.card')).toBeNull()
  for (const row of rows) expect(row.querySelector('.lrow-v').textContent).toBe(EASY_STATE_LABEL[model.rows.find(r => r.name === row.querySelector('.lrow-t').textContent).state])

  click(viewButton('人体图'))
  expect(host.querySelector('.ep-bm')).toBeTruthy()
})

it('点肌群、键盘回车、点列表里的一行都进入肌群详情', () => {
  render()
  click(host.querySelector('[data-muscle="chest"]'))
  expect(m.path).toBe('/recovery/muscle/chest')

  render()
  pressKey(host.querySelector('[data-muscle="chest"]'), 'Enter')
  expect(m.path).toBe('/recovery/muscle/chest')

  render()
  pressKey(host.querySelector('[data-muscle="chest"]'), ' ')
  expect(m.path).toBe('/recovery/muscle/chest')

  render()
  click(viewButton('全部肌群'))
  click([...host.querySelectorAll('.sect .lrow')].find(r => r.textContent.includes('胸大肌')))
  expect(m.path).toBe('/recovery/muscle/chest')
})

it('估算说明在右上角的信息入口，首页正文不铺解释', () => {
  render()
  const info = host.querySelector('.sp-root-head [aria-label="关于恢复估算"]')
  expect(info).toBeTruthy()
  expect(info.classList.contains('iconbtn')).toBe(true)
  expect(info.querySelector('svg[data-icon="info"]')).toBeTruthy()
  expect(host.querySelector('.sp-root-head [aria-label="设置"]')).toBeTruthy()
  expect(text()).not.toContain('怎么算的')
  expect(text()).not.toContain('它不是检测')
  click(info)
  expect(m.path).toBe('/recovery/about')
})

it('旧记录的提示只在账户历史需要处理、且这次没读到时出现；迁移完成后不显示', () => {
  const migrated = { signedIn: true, account: { user_id: 'u1' }, history: { phase: 'ok', counts: { sets: 12 }, added: { workoutIds: ['w1'] } } }
  const failed = { signedIn: true, account: { user_id: 'u1' }, history: { phase: 'failed', reason: 'import-failed', error: '网络连接失败' } }

  m.status = migrated
  m.error = true
  render()
  expect(text()).not.toContain('暂时读不到')
  expect(text()).not.toContain('重新读取')
  // 迁移完成后，状态句照常是模型给的那一句
  expect(host.querySelector('.sp-root-lead').textContent).toBe(recoveryStatusLine(readRecovery(useStore.getState().S, Date.now())))

  m.status = failed
  m.error = false
  render()
  expect(text()).not.toContain('暂时读不到')

  m.status = failed
  m.error = true
  render()
  const hint = host.querySelector('p[role="status"]')
  expect(hint.textContent).toContain('暂时读不到账户里的旧训练记录。')
  expect(host.querySelector('.sp-root-lead').textContent).toBe(recoveryStatusLine(readRecovery(useStore.getState().S, Date.now())))
  click([...hint.querySelectorAll('button')].find(b => b.textContent === '重新读取'))
  expect(m.retried).toBe(1)

  // 没登录（本机模式）不读账户旧记录，也就不提示
  m.status = { signedIn: false }
  m.error = false
  render()
  expect(text()).not.toContain('暂时读不到')
})

it('还没有可算的记录时，状态句如实说正在读取或读不到，不写成「没有足够记录」', () => {
  useStore.setState({ S: state({ workouts: [] }) })
  m.loading = true
  render()
  expect(host.querySelector('.sp-root-lead').textContent).toBe('正在读取训练记录…')

  m.loading = false
  m.error = true
  render()
  expect(host.querySelector('.sp-root-lead').textContent).toBe('暂时读不到训练记录')

  // 读到了（或者本机本来就有记录）：状态句照常是模型给的那一句。
  m.error = false
  render()
  expect(host.querySelector('.sp-root-lead').textContent).toBe(recoveryStatusLine(readRecovery(useStore.getState().S, Date.now())))
})
