// @vitest-environment happy-dom
// 单动作记录弹层里「轮到搭子」那一格：重量和次数用原生 NumberField（ui.jsx），不是自研输入框。
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
import EasySetPanel from './EasySetPanel.jsx'
import { DEF, useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

vi.mock('../views/Workout.jsx', () => ({ ActiveWorkout: () => null, default: () => null }))
vi.mock('../lib/easy-quick-record.js', () => ({ startToday: vi.fn(() => true), toggleRow: vi.fn() }))

const duo = vi.hoisted(() => ({ session: null, recordPartnerSet: vi.fn(() => ({ id: 'rec' })), lastFor: vi.fn(() => null) }))
vi.mock('../store/useDuo.js', () => {
  const useDuo = sel => sel(duo)
  useDuo.getState = () => duo
  return { useDuo }
})

const BENCH = '0027' // 杠铃卧推
let host, root, toast

const render = () => {
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  act(() => root.render(<EasySetPanel exId={BENCH} close={vi.fn()} />))
}
const input = label => host.querySelector(`input[aria-label="${label}"]`)
const type = (el, value) => act(() => {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
  setter.call(el, value)
  el.dispatchEvent(new Event('input', { bubbles: true }))
})
const check = () => act(() => host.querySelector('.chk').click())

beforeEach(() => {
  duo.recordPartnerSet.mockClear()
  duo.lastFor.mockReturnValue(null)
  duo.session = { on: true, current: 'partner', me: { id: 'me', name: '我' }, partner: { id: 'p', name: '阿玉' } }
  toast = vi.fn()
  useUI.setState({ toast, openSheet: vi.fn(), closeAll: vi.fn() })
  useStore.setState({ S: { ...DEF, sound: false, routines: [], week: {}, dayPlan: {}, workouts: [], active: null } })
  render()
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

describe('轮到搭子时记他这一组', () => {
  it('两个输入框是原生 NumberField（带 num 类），各说各的标签', () => {
    expect(host.textContent).toContain('现在记的是阿玉的这一组')
    const fields = [...host.querySelectorAll('input.ep-set-input')]
    expect(fields).toHaveLength(2)
    expect(fields.every(f => f.classList.contains('num'))).toBe(true)
    expect(input('阿玉的重量')).toBeTruthy()
    expect(input('阿玉的次数')).toBeTruthy()
  })

  it('填好重量和次数点勾：记下的是数字，不是字符串', () => {
    type(input('阿玉的重量'), '62.5')
    type(input('阿玉的次数'), '8')
    check()
    expect(duo.recordPartnerSet).toHaveBeenCalledTimes(1)
    expect(duo.recordPartnerSet.mock.calls[0][0]).toMatchObject({ exId: BENCH, set: { w: 62.5, r: 8 } })
    expect(toast).toHaveBeenCalledWith('已记下阿玉的这一组')
  })

  it('次数只认整数：8.5 记成 8', () => {
    type(input('阿玉的重量'), '40')
    type(input('阿玉的次数'), '8.5')
    check()
    expect(duo.recordPartnerSet.mock.calls[0][0].set).toEqual({ w: 40, r: 8 })
  })

  it('重量清空就是没填：不记', () => {
    type(input('阿玉的次数'), '8')
    check()
    expect(duo.recordPartnerSet).not.toHaveBeenCalled()
  })
})
