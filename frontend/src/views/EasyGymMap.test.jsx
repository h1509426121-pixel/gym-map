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

it('locates equipment and opens the original item without changing coordinates', () => {
  const item = { id: 'eq-2', label: '坐姿推胸机', kind: 'machine', x: 150, y: 210, w: 120, h: 80, exIds: [] }
  useStore.setState({ S: { gymMaps: { venue: { name: '场馆', basemap: { kind: 'none' }, items: [item] } } } })
  const container = document.createElement('div')
  const root = createRoot(container)
  act(() => root.render(<MemoryRouter><EasyGymMap /></MemoryRouter>))
  act(() => container.querySelector('[aria-label="定位坐姿推胸机"]').click())
  expect(container.querySelector('svg [data-hit]').getAttribute('aria-label')).toBe(item.label)
  expect(container.querySelector('svg [aria-hidden]').getAttribute('x')).toBe('150')
  act(() => container.querySelector('.ep-gymmap-card .ep-row').click())
  expect(gymItemSheet).toHaveBeenCalledWith({ mapId: 'venue', itemId: 'eq-2', editing: false })
  act(() => root.unmount())
})
