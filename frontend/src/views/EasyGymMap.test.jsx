// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { expect, it, vi } from 'vitest'
import EasyGymMap from './EasyGymMap.jsx'
import { useStore } from '../store/useStore.js'
import { gymItemSheet } from '../components/GymMapSheets.jsx'

vi.mock('../components/GymMapSheets.jsx', () => ({ gymItemSheet: vi.fn() }))
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const item = { id: 'eq-2', label: '坐姿推胸机', kind: 'machine', x: 150, y: 210, w: 120, h: 80, exIds: [] }
const render = () => {
  const container = document.createElement('div')
  const root = createRoot(container)
  act(() => root.render(<MemoryRouter><EasyGymMap /></MemoryRouter>))
  return { container, root }
}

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
