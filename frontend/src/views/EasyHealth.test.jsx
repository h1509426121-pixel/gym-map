// @vitest-environment happy-dom
// 健康与营养页是一个记录工具：首屏只有饮水与蛋白质，其余按需展开；设备读到的数字直接显示并标明
// 来源；历史按天一行，手填与设备并排；个人目标与清空整天都在「更多」里。
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import EasyHealth from './EasyHealth.jsx'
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
  act(() => root.render(<MemoryRouter>{node}</MemoryRouter>))
  return host
}
function topSheet() {
  const sheet = useUI.getState().sheets.at(-1)
  return sheet ? render(sheet.render(() => useUI.getState().closeSheet(sheet.id))) : null
}
const buttons = host => [...host.querySelectorAll('button')]
const button = (host, text) => buttons(host).find(el => el.textContent.trim() === text)
const labels = host => [...host.querySelectorAll('.measure-field > span:first-child')].map(el => el.textContent)
const type = (input, value) => act(() => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value)
  input.dispatchEvent(new Event('input', { bubbles: true }))
})
const menuItem = (host, text) => [...host.querySelectorAll('.menu-item')].find(el => el.textContent.includes(text))
const blank = () => ({ unit: 'kg', healthDays: {}, healthGoal: null, bodyweight: [], measurements: [], customMeasurements: [] })
const install = S => useStore.setState({ S, update: fn => fn(useStore.getState().S), user: null })
const band = (date, over = {}) => ({ summary_date: date, source: 'mi_fitness_cloud', device: '小米手环 11', device_id: 'dev-2', updated_at: date + 'T08:00:00Z', sleep_minutes: 430, resting_hr_bpm: 54, steps: 8200, ...over })
const scale = (date, over = {}) => ({ measured_at: date + 'T07:30:00+08:00', source: 'mi_fitness_cloud', source_record_id: 'rec-1', device: '米家八电极体脂秤 S800', device_id: 'dev-1', time_precision: 'minute', updated_at: date + 'T07:31:00Z', weight_kg: 70.4, body_fat_pct: 18.2, ...over })

beforeEach(() => {
  bindUI(useUI)
  useUI.setState({ sheets: [], toast: vi.fn() })
  install(blank())
})
afterEach(() => { act(() => mounted.splice(0).forEach(([root, host]) => { root.unmount(); host.remove() })) })

it('opens on water and protein only, and unfolds the other numbers on demand', () => {
  const host = render(<EasyHealth />)
  expect(button(host, '＋250')).toBeTruthy()
  expect(labels(host)).toEqual(['蛋白质（g）'])
  expect(button(host, '补充记录')).toBeUndefined()
  act(() => button(host, '更多记录').click())
  // 没有设备时，睡眠与步数没有别的来源，「补充记录」直接展开。
  expect(labels(host)).toEqual(['蛋白质（g）', '热量（kcal）', '碳水（g）', '脂肪（g）', '睡眠（小时）', '步数（步）'])
  act(() => button(host, '补充记录').click())
  expect(labels(host)).toEqual(['蛋白质（g）', '热量（kcal）', '碳水（g）', '脂肪（g）'])
})

it('keeps newer numbers during a nutrition edit and surfaces concurrent edits to the same field', () => {
  const renderDay = day => act(() => useStore.setState({ S: { ...useStore.getState().S, healthDays: { [today]: day } } }))
  renderDay({ sleep: 7, protein: 40 })
  const save = vi.fn(fn => fn(useStore.getState().S))
  useStore.setState({ update: save })
  const host = render(<EasyHealth />)
  act(() => button(host, '更多记录').click())
  const inputs = () => [...host.querySelectorAll('input')]
  const protein = inputs()[0]
  type(protein, '50')
  renderDay({ sleep: 8, protein: 60 })
  expect(inputs()[4].value).toBe('8')      // 睡眠：没有在改，直接显示最新值
  expect(inputs()[0].value).toBe('50')     // 蛋白质：保留我的输入
  expect(host.querySelector('[type=submit]').disabled).toBe(true)
  act(() => button(host, '保留我的输入').click())
  act(() => { host.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true })) })
  expect(save).toHaveBeenCalledOnce()
  expect(useStore.getState().S.healthDays[today]).toMatchObject({ sleep: 8, protein: 50 })
})

it('shows what the device read, with its source, and keeps the manual sleep and steps entries folded away', () => {
  const S = blank()
  applyXiaomiPayload(S, { body: [], daily: [band(today)], last_sync_at: today + 'T08:05:00Z' }, { now: 1 })
  install(S)
  const host = render(<EasyHealth />)
  expect(host.textContent).toContain('设备读数 · 小米运动健康')
  expect(host.textContent).toContain('7 小时 10 分')
  expect(host.textContent).toContain('8200 步')
  expect(host.textContent).toContain('54 bpm')
  expect(labels(host)).toEqual(['蛋白质（g）'])
  act(() => button(host, '更多记录').click())
  expect(labels(host)).toEqual(['蛋白质（g）', '热量（kcal）', '碳水（g）', '脂肪（g）'])
  act(() => button(host, '补充记录').click())
  expect(labels(host)).toEqual(['蛋白质（g）', '热量（kcal）', '碳水（g）', '脂肪（g）', '睡眠（小时）', '步数（步）'])
})

it('lists history by day with the device readings and the typed numbers side by side, each labelled', () => {
  const S = blank()
  S.healthDays = { [yesterday]: { water: 1500, protein: 50, _ts: 1 } }
  applyXiaomiPayload(S, { body: [scale(today)], daily: [band(today)], last_sync_at: today + 'T08:05:00Z' }, { now: 2 })
  install(S)
  const host = render(<EasyHealth />)
  const lines = [...host.querySelectorAll('.ep-health-line')].map(el => ({ tag: el.querySelector('.tag').textContent, text: el.lastChild.textContent }))
  expect(lines).toEqual([
    { tag: '设备', text: '体重 70.4 kg · 体脂率 18.2 % · 睡眠 7 小时 10 分 · 步数 8200 步 · 静息心率 54 bpm' },
    { tag: '手填', text: '饮水 1500 ml · 蛋白质 50 g' },
  ])
})

it('sets the personal goal from 更多, with no goal chips on the page, and clears the day only after the confirmation', () => {
  install({ ...blank(), healthDays: { [today]: { water: 250, _ts: 1 } } })
  const host = render(<EasyHealth />)
  expect(host.textContent).not.toContain('维持塑形')
  expect(host.textContent).not.toContain('增肌增重')
  act(() => button(host, '更多').click())
  let menu = topSheet()
  expect(menu.textContent).toContain('个人目标')
  expect(menu.textContent).toContain('清空这一天的记录')
  act(() => menuItem(menu, '个人目标').click())
  const picker = topSheet()
  act(() => button(picker, '减脂保肌').click())
  expect(useStore.getState().S.healthGoal).toEqual({ type: 'cut' })

  act(() => button(host, '更多').click())
  menu = topSheet()
  act(() => menuItem(menu, '清空这一天的记录').click())
  expect(useStore.getState().S.healthDays[today]).toMatchObject({ water: 250 })   // 没有确认之前什么都不动
  const confirm = topSheet()
  act(() => button(confirm, '清空').click())
  expect(useStore.getState().S.healthDays[today]).toEqual({ gone: true, _ts: expect.any(Number) })
})
