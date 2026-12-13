// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { beforeEach, expect, it, vi } from 'vitest'
import EasyBodyLogSheet from './EasyBodyLogSheet.jsx'
import { DEF, useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { todayISO } from '../lib/format.js'
import { measurementValue } from '../lib/measurements.js'
import { readingsOf } from '../lib/weigh-ins.js'

// 「记录身体数据」表单：打开就是体重、体脂率、骨骼肌量、肌肉量、脂肪量；只保存填了的项。

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const iso = todayISO()
let host, root, close, toast
const mount = () => {
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  act(() => root.render(<EasyBodyLogSheet close={close} />))
}
const field = label => host.querySelector(`input[aria-label="${label}"]`)
const type = (label, value) => act(() => {
  const input = field(label)
  Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(input, value)
  input.dispatchEvent(new Event('input', { bubbles: true }))
})
const save = () => act(() => [...host.querySelectorAll('button')].find(b => b.textContent === '保存').click())

beforeEach(() => {
  close = vi.fn()
  toast = vi.fn()
  useUI.setState({ toast })
  useStore.setState({ S: { ...DEF, sound: false, measurements: [], customMeasurements: [], bodyweight: [] } })
})

it('打开就是常用身体数据，不是围度测量', () => {
  mount()
  const labels = [...host.querySelectorAll('.ep-body-field > span:first-child')].map(s => s.textContent)
  expect(labels).toEqual(['体重', '体脂率', '骨骼肌量', '肌肉量', '脂肪量'])
  expect(host.textContent).not.toContain('腰围')
  expect(field('体重').placeholder).toBe('未记录')
  expect(host.querySelector('.ep-body-input i').textContent).toBe('kg')
  act(() => root.unmount())
})

it('保存：只写填了的项，没填的保持空', () => {
  mount()
  type('体重', '70.3')
  type('体脂率', '15')
  type('骨骼肌量', '33.2')
  save()
  const S = useStore.getState().S
  expect(readingsOf(S.bodyweight[0])[0].w).toBe(70.3)
  const entry = S.measurements.find(e => e.d === iso)
  expect(entry.bodyFat).toBe(15)
  expect(measurementValue(entry, 'other:xm-skeletal-muscle')).toBe(33.2)
  expect(measurementValue(entry, 'other:xm-muscle-mass')).toBeNull()
  expect(close).toHaveBeenCalled()
  act(() => root.unmount())
})

it('一项都没填：不保存，只提示', () => {
  mount()
  save()
  expect(useStore.getState().S.measurements).toEqual([])
  expect(toast).toHaveBeenCalledWith('至少填一项再保存')
  expect(close).not.toHaveBeenCalled()
  act(() => root.unmount())
})
