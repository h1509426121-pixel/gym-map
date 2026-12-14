// @vitest-environment happy-dom
// 肌群详情（产品精简 · 第十节）：预计恢复时间（估算）、最近训练过的动作、这个肌群的训练量、
// 酸痛反馈（可撤销）。不再有恢复百分比、其它运动和全身睡眠；数据不足写「尚无法评估」。
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import EasyRecoveryMuscle from './EasyRecoveryMuscle.jsx'
import { DEF, useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

// 账户门面在测试里不启动：肌群状态照常按本机记录算（readRecovery），旧训练组由测试给。
const m = vi.hoisted(() => ({ legacy: [], path: '' }))
vi.mock('../lib/use-easy-recovery.js', async () => {
  const { readRecovery } = await import('../lib/easy-recovery-read.js')
  return {
    useEasyRecovery: S => ({ ...readRecovery(S, Date.now(), m.legacy), legacyLoading: false, legacyError: false, retryLegacy: () => {} }),
  }
})

const DAY = 86400000
const pad = n => String(n).padStart(2, '0')
const isoOf = ms => { const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` }
const ago = days => Date.now() - days * DAY
const set = (over = {}) => ({ w: 60, r: 8, done: true, ...over })
const press = sets => ({ id: 'custom-press', n: '自定义卧推', tg: 'chest', sm: ['triceps'], sets })
const workout = (days, entries) => ({ id: 'w' + days, d: isoOf(ago(days)), start: ago(days), entries })
const today = isoOf(Date.now())
const state = (over = {}) => ({
  ...DEF, unit: 'kg', recoveryFeedback: {}, activities: {},
  workouts: [workout(0.1, [press(Array.from({ length: 10 }, () => set()))])],
  // 全身的睡眠和会练到肱二头肌的其它运动都在本机记录里：详情页不再重复显示它们。
  healthDays: { [today]: { sleep: 5 } },
  ...over,
})

let host, root
const unmount = () => { if (root) { act(() => root.unmount()); host.remove(); root = null } }
const render = (path = '/recovery/muscle/chest') => {
  unmount()
  window.location.hash = '#' + path   // the page reads its route from the address (components/SpNav.jsx)
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  const Probe = () => { m.path = useLocation().pathname; return null }
  act(() => root.render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/recovery" element={<Probe />} />
        <Route path="/recovery/muscle/:id" element={<EasyRecoveryMuscle />} />
      </Routes>
    </MemoryRouter>,
  ))
}
const click = el => act(() => el.dispatchEvent(new MouseEvent('click', { bubbles: true })))
const text = () => host.textContent
const button = label => [...host.querySelectorAll('button')].find(b => b.textContent === label)

beforeEach(() => {
  m.legacy = []
  m.path = ''
  useUI.setState({ toast: vi.fn() })
  useStore.setState({ S: state() })
})
afterEach(unmount)

it('预计恢复时间写成估算：没有百分比，没有把颜色说成身体真实状态的话', () => {
  render()
  const status = host.querySelector('.ep-recovery-status')
  expect(status.textContent).toMatch(/^(需要休息|恢复中) · 预计还要 \d+ 小时恢复（估算）$/)
  expect(host.querySelector('.ep-meter')).toBeNull()
  expect(text()).not.toMatch(/%/)
  expect(text()).not.toContain('受伤风险')
  // 状态只出现一次：导航下面不再重复一句同样的状态
  expect(host.querySelector('.sp-summary')).toBeNull()
  expect(text().split(status.textContent.split(' · ')[0]).length - 1).toBe(1)
  // 返回键回到恢复首页
  expect(host.querySelector('.sp-back').getAttribute('data-back')).toBe('/recovery')
  expect(host.querySelector('.sp-title').textContent).toBe('胸大肌')
})

it('最近训练过的动作和这个肌群的训练量', () => {
  render()
  expect(host.querySelector('.sect-t').textContent).toBe('近 14 天训练量')
  const rows = [...host.querySelectorAll('.sect .lrow')]
  expect(rows.map(r => r.querySelector('.lrow-t').textContent)).toEqual(['自定义卧推'])
  expect(rows[0].querySelector('.lrow-v').textContent).toBe('10 组 · 1 次')
})

it('全身睡眠与其它运动不在每个肌群详情里重复', () => {
  useStore.setState({ S: state({ activities: { a1: { d: today, sport: 'climb', min: 60, src: 'manual' } } }) })
  render('/recovery/muscle/biceps')
  expect(text()).not.toContain('睡眠')
  expect(text()).not.toContain('其它运动')
  expect(text()).not.toContain('分钟')
  expect(text()).not.toContain('反馈只调整恢复估算')
})

it('数据不足时写「尚无法评估」，不虚构恢复时间', () => {
  render('/recovery/muscle/calves')
  expect(host.querySelector('.ep-recovery-status').textContent).toBe('尚无法评估')
  expect(text()).not.toContain('暂无记录')
  expect(text()).not.toMatch(/小时恢复/)
  expect(host.querySelector('.sect-f').textContent).toBe('近 14 天没有记录到这个肌群的正式组。')
  // 没有可识别的训练、也没有自己的反馈：「感觉已经恢复」没有东西可清
  expect(button('感觉已经恢复').disabled).toBe(true)
  expect(button('仍有明显酸痛').disabled).toBe(false)
})

it('酸痛反馈可以撤销，训练记录不变', () => {
  render()
  const before = useStore.getState().S.workouts
  click(button('仍有明显酸痛'))
  expect(useStore.getState().S.recoveryFeedback.chest.log).toEqual([{ type: 'sore', at: expect.any(Number) }])
  expect(useUI.getState().toast).toHaveBeenCalledWith('已记录：仍有明显酸痛')
  expect(host.querySelector('p[role="status"]').textContent).toMatch(/^上次反馈：仍有明显酸痛（今天 \d{2}:\d{2}）撤销$/)

  click(button('撤销'))
  expect(useStore.getState().S.recoveryFeedback.chest.log).toEqual([])
  expect(host.querySelector('p[role="status"]')).toBeNull()
  expect(useStore.getState().S.workouts).toBe(before)
})

it('旧训练记录照常读、照常显示最近练过的动作', () => {
  m.legacy = Array.from({ length: 6 }, (_, id) => ({
    id: String(id), day: isoOf(ago(0.2)), movementId: 'preset:lat-pulldown', name: '高位下拉', reps: 8, mode: 'plates',
  }))
  useStore.setState({ S: state({ workouts: [] }) })
  render('/recovery/muscle/upper-back')
  expect(host.querySelector('.ep-recovery-status').textContent).toMatch(/^需要休息 · 预计还要 \d+ 小时恢复（估算）$/)
  expect(text()).toContain(`参考旧训练：${isoOf(ago(0.2))} · 高位下拉`)
})

it('不认识的肌群回到恢复首页', () => {
  render('/recovery/muscle/nope')
  expect(m.path).toBe('/recovery')
})
