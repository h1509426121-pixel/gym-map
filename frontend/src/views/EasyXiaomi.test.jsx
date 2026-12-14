// @vitest-environment happy-dom
// 小米健康页只留授权状态、数据来源与设备列表：原始读数在设备详情页按设备、按天看，导入 JSON 文件
// 不在这一页。
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

vi.mock('../lib/easy-account-singleton.js', () => ({
  getEasyAccount: () => ({ status: () => ({ signedIn: false, lastHealth: null, owner: null }) }),
}))

import EasyXiaomi from './EasyXiaomi.jsx'
import EasyXiaomiDevice from './EasyXiaomiDevice.jsx'
import { isoOf, todayISO } from '../lib/format.js'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { bindUI } from '../components/ui.jsx'
import { applyXiaomiPayload } from '../lib/easy-xiaomi.js'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
const today = todayISO()
const yesterday = isoOf(new Date(new Date(today + 'T12:00:00').getTime() - 86400000))
const mounted = []
function render(node) {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  mounted.push([root, host])
  act(() => root.render(node))
  return host
}
function topSheet() {
  const sheet = useUI.getState().sheets.at(-1)
  return sheet ? render(sheet.render(() => useUI.getState().closeSheet(sheet.id))) : null
}
const button = (host, text) => [...host.querySelectorAll('button')].find(el => el.textContent.trim() === text)
const band = (date, over = {}) => ({ summary_date: date, source: 'mi_fitness_cloud', device: '小米手环 11', device_id: 'dev-2', updated_at: date + 'T08:00:00Z', sleep_minutes: 430, resting_hr_bpm: 54, steps: 8200, ...over })
const scale = date => ({ measured_at: date + 'T07:30:00+08:00', source: 'mi_fitness_cloud', source_record_id: 'rec-1', device: '米家八电极体脂秤 S800', device_id: 'dev-1', time_precision: 'minute', updated_at: date + 'T07:31:00Z', weight_kg: 70.4, body_fat_pct: 18.2, skeletal_muscle_mass_kg: 31.2 })
const device = id => {
  // the page reads its route from the address (components/SpNav.jsx)
  window.location.hash = '#/xiaomi/device/' + encodeURIComponent(id)
  return (
    <MemoryRouter initialEntries={['/xiaomi/device/' + encodeURIComponent(id)]}>
      <Routes><Route path="/xiaomi/device/:id" element={<EasyXiaomiDevice />} /></Routes>
    </MemoryRouter>
  )
}
const install = () => {
  const S = { unit: 'kg', healthDays: {}, healthGoal: null, bodyweight: [], measurements: [], customMeasurements: [] }
  applyXiaomiPayload(S, { body: [scale(today)], daily: [band(today), band(yesterday)], last_sync_at: today + 'T08:05:00Z' }, { now: 1 })
  useStore.setState({ S, update: fn => fn(useStore.getState().S), user: null })
}

beforeEach(() => {
  bindUI(useUI)
  useUI.setState({ sheets: [], toast: vi.fn() })
  install()
})
afterEach(() => { act(() => mounted.splice(0).forEach(([root, host]) => { root.unmount(); host.remove() })) })

it('lists the devices, and no longer lays out the raw readings or the JSON import', () => {
  const host = render(<MemoryRouter><EasyXiaomi /></MemoryRouter>)
  expect(host.textContent).toContain('米家八电极体脂秤 S800')
  expect(host.textContent).toContain('小米手环 11')
  expect(host.textContent).not.toContain('骨骼肌量')
  expect(host.textContent).not.toContain('导入 JSON 文件')
  expect(host.querySelector('input[type=file]')).toBeNull()
  act(() => button(host, '更多').click())
  const menu = topSheet()
  expect(menu.textContent).toContain('管理数据来源')
  expect(menu.textContent).not.toContain('导入 JSON 文件')
})

it('a device page shows that device\'s own readings by day, with the source', () => {
  const host = render(device('dev-1'))
  expect(host.textContent).toContain('米家八电极体脂秤 S800')
  expect(host.textContent).toContain('原始读数 · 1 天')
  expect(host.textContent).toContain('体重 70.4 kg')
  expect(host.textContent).toContain('体脂率 18.2%')
  expect(host.textContent).toContain('骨骼肌量')
  expect(host.textContent).not.toContain('睡眠时长')   // 那是手环读到的
})

it('the band\'s page holds its own two days, newest first', () => {
  const host = render(device('dev-2'))
  expect(host.textContent).toContain('原始读数 · 2 天')
  expect(host.textContent).toContain('睡眠时长 7 小时 10 分')
  expect(host.textContent).not.toContain('体重 70.4')
  expect(host.textContent).not.toContain('骨骼肌量')
  expect(host.querySelector('[data-back]').getAttribute('data-back')).toBe('/xiaomi')
})

it('says so when the device is not in the list', () => {
  const host = render(device('nope'))
  expect(host.textContent).toContain('这台设备不在列表里')
  expect(host.textContent).not.toContain('原始读数')
})

it('opens a device whose key is its name, spaces and all', () => {
  const S = { unit: 'kg', healthDays: {}, healthGoal: null, bodyweight: [], measurements: [], customMeasurements: [] }
  applyXiaomiPayload(S, { body: [], daily: [{ summary_date: today, source: 'mi_fitness_cloud', device: '小米手环 11', updated_at: today + 'T08:00:00Z', sleep_minutes: 430 }], last_sync_at: today + 'T08:05:00Z' }, { now: 1 })
  useStore.setState({ S, update: fn => fn(useStore.getState().S), user: null })
  const host = render(device('小米手环 11'))
  expect(host.textContent).toContain('小米手环 11')
  expect(host.textContent).toContain('睡眠时长 7 小时 10 分')
})
