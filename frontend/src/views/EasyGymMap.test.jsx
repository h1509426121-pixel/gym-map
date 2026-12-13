// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import EasyGymMap from './EasyGymMap.jsx'
import { useStore } from '../store/useStore.js'
import { gymItemSheet } from '../components/GymMapSheets.jsx'
import { requestMapPick, takeMapPick, writeLastItem } from '../lib/easy-map-pick.js'

vi.mock('../components/GymMapSheets.jsx', () => ({ gymItemSheet: vi.fn() }))
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const item = { id: 'eq-2', label: '坐姿推胸机', kind: 'machine', x: 150, y: 210, w: 120, h: 80, exIds: [] }
const render = (entry = '/') => {
  const container = document.createElement('div')
  const root = createRoot(container)
  act(() => root.render(<MemoryRouter initialEntries={[entry]}><EasyGymMap /></MemoryRouter>))
  return { container, root }
}
const settle = async () => { await act(async () => { await new Promise(r => setTimeout(r, 0)) }) }

afterEach(() => { takeMapPick(); writeLastItem(null, null) })

it('选中器械后在地图上标出位置（坐标不变），点详情行打开原来的器械弹层', () => {
  useStore.setState({ S: { gymMaps: { venue: { name: '场馆', basemap: { kind: 'none' }, items: [item] } } } })
  const { container, root } = render()
  act(() => container.querySelector('svg [role="button"]').dispatchEvent(new MouseEvent('click', { bubbles: true })))
  expect(container.querySelector('svg [data-hit]').getAttribute('aria-label')).toBe(item.label)
  expect(container.querySelector('svg rect[aria-hidden]').getAttribute('x')).toBe('150')
  act(() => container.querySelector('.ep-gymmap-card .ep-row').click())
  expect(gymItemSheet).toHaveBeenCalledWith({ mapId: 'venue', itemId: 'eq-2', editing: false })
  act(() => root.unmount())
})

it('点器械是选中：蓝色高亮并在地图下方给出轻量详情，不直接弹整页', () => {
  gymItemSheet.mockClear()
  useStore.setState({ S: { gymMaps: { venue: { name: '场馆', basemap: { kind: 'none' }, items: [item] } } } })
  const { container, root } = render()
  act(() => container.querySelector('svg [role="button"]').dispatchEvent(new MouseEvent('click', { bubbles: true })))
  expect(gymItemSheet).not.toHaveBeenCalled()
  expect(container.querySelector('svg [data-hit]')).toBeTruthy()
  const detail = container.querySelector('.ep-gymmap-detail')
  expect(detail).toBeTruthy()
  expect(detail.textContent).toContain('坐姿推胸机')
  // 没有关联动作时不出现「记录训练」，也不编造动作。
  expect(detail.textContent).toContain('还没有关联动作')
  expect(detail.querySelector('.ep-btn-primary')).toBeNull()
  act(() => root.unmount())
})

it('从添加动作进来：点器械只列它能做的动作，添加后标记已添加', async () => {
  const onPick = vi.fn(() => true)
  requestMapPick({ title: '添加到今日训练', backTo: '/training', onPick })
  useStore.setState({ S: { gymMaps: { venue: { name: '场馆', basemap: { kind: 'none' }, items: [
    { ...item, exIds: ['0027'] },
    { ...item, id: 'eq-3', label: '高位下拉', x: 400, y: 210, exIds: [] },
  ] } } } })
  const { container, root } = render('/gym-map?pick=1')
  await settle()
  expect(container.querySelector('.ep-subhead-title').textContent).toBe('添加到今日训练')
  // 选动作时没有「管理」入口，只有「完成」。
  expect(container.querySelector('.ep-subhead-actions').textContent).toBe('完成')
  act(() => container.querySelector('svg [role="button"]').dispatchEvent(new MouseEvent('click', { bubbles: true })))
  const detail = container.querySelector('.ep-gymmap-detail')
  const rows = detail.querySelectorAll('.ep-ex-row')
  expect(rows).toHaveLength(1)                      // 只列这台器械关联的动作
  expect(detail.textContent).not.toContain('记录训练')
  act(() => rows[0].querySelector('.ep-icon-btn').click())
  expect(onPick).toHaveBeenCalledWith('0027')
  expect(detail.querySelector('.ep-ex-row').hasAttribute('data-added')).toBe(true)
  act(() => root.unmount())
})

it('选动作时先选中上一次用的那台器械', async () => {
  const onPick = vi.fn(() => true)
  requestMapPick({ title: '添加到今日训练', backTo: '/training', onPick })
  writeLastItem('venue', 'eq-3')
  useStore.setState({ S: { gymMaps: { venue: { name: '场馆', basemap: { kind: 'none' }, items: [item, { ...item, id: 'eq-3', label: '高位下拉', x: 400 }] } } } })
  const { container, root } = render('/gym-map?pick=1')
  await settle()
  expect(container.querySelector('.ep-gymmap-detail').textContent).toContain('高位下拉')
  act(() => root.unmount())
})

it('没有请求时（刷新之后）就是普通地图：不会把动作加到不存在的地方', async () => {
  useStore.setState({ S: { gymMaps: { venue: { name: '场馆', basemap: { kind: 'none' }, items: [{ ...item, exIds: ['0027'] }] } } } })
  const { container, root } = render('/gym-map?pick=1')
  await settle()
  expect(container.querySelector('.ep-subhead-title').textContent).toBe('器械地图')
  expect(container.querySelector('.ep-subhead-actions').textContent).toBe('管理')
  act(() => root.unmount())
})
