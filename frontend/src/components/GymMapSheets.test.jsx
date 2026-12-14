// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { beforeEach, expect, it, vi } from 'vitest'
import { gymItemSheet } from './GymMapSheets.jsx'
import { openEasyExercisePicker } from './EasyExercisePicker.jsx'
import { DEF, useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'

// 器械弹层：地图编辑模式里点一台器械，直接就是编辑表单——资料、是否可用、关联动作、删除。

vi.mock('./EasyExercisePicker.jsx', () => ({ openEasyExercisePicker: vi.fn() }))
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const BENCH = '0025'
const PULL = '0150'
const item = { id: 'eq-2', label: '坐姿推胸机', kind: 'machine', x: 150, y: 210, w: 120, h: 80, exIds: [BENCH] }
const state = () => ({ ...DEF, sound: false, gymMaps: { venue: { name: '场馆', basemap: { kind: 'none' }, items: [{ ...item }] } } })
const saved = () => useStore.getState().S.gymMaps.venue.items[0]

const open = () => {
  gymItemSheet({ mapId: 'venue', itemId: 'eq-2' })
  const sheet = useUI.getState().sheets.at(-1)
  const host = document.createElement('div')
  const root = createRoot(host)
  act(() => root.render(sheet.render(() => useUI.getState().closeSheet(sheet.id))))
  return { host, root, close: () => useUI.getState().closeSheet(sheet.id) }
}
const button = (host, text) => [...host.querySelectorAll('button')].find(b => b.textContent === text)
const click = (host, text) => act(() => button(host, text).click())
const type = (input, value) => act(() => {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  setter.call(input, value)
  input.dispatchEvent(new Event('input', { bubbles: true }))
})

beforeEach(() => {
  vi.clearAllMocks()
  useUI.setState({ sheets: [] })
  useStore.setState({ ready: true, S: state() })
})

it('打开就是编辑表单：没有「开始训练」「标记为不可用」这些使用态按钮', () => {
  const { host, root } = open()
  expect(host.querySelector('h3').textContent).toBe('编辑器械')
  for (const text of ['开始训练', '标记为不可用', '看记录']) expect(button(host, text)).toBeUndefined()
  expect(button(host, '添加关联动作')).toBeTruthy()
  expect(button(host, '删除这台器械')).toBeTruthy()
  act(() => root.unmount())
})

it('保存写入资料，器械 id 不变；取消不写', () => {
  let { host, root } = open()
  type(host.querySelector('input'), '坐姿推胸机（靠窗）')
  click(host, '取消')
  expect(saved()).toMatchObject({ id: 'eq-2', label: '坐姿推胸机' })
  act(() => root.unmount())

  ;({ host, root } = open())
  type(host.querySelector('input'), '坐姿推胸机（靠窗）')
  click(host, '保存')
  expect(saved()).toMatchObject({ id: 'eq-2', label: '坐姿推胸机（靠窗）', x: 150, y: 210, exIds: [BENCH] })
  act(() => root.unmount())
})

it('不可用随保存一起写入', () => {
  const { host, root } = open()
  act(() => host.querySelector('[role="switch"]').click())
  expect(saved().off).not.toBe(true)
  click(host, '保存')
  expect(saved().off).toBe(true)
  act(() => root.unmount())
})

it('添加关联动作走统一的动作选择器，选中即关联；移除同样写回地图', () => {
  const { host, root } = open()
  click(host, '添加关联动作')
  expect(openEasyExercisePicker).toHaveBeenCalledTimes(1)
  const opts = openEasyExercisePicker.mock.calls[0][0]
  expect(opts.title).toBe('关联动作')
  act(() => opts.onPick({ id: PULL }, true))
  expect(saved().exIds).toEqual([BENCH, PULL])
  click(host, '移除')
  expect(saved().exIds).toEqual([PULL])
  act(() => root.unmount())
})
