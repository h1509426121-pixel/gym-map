// @vitest-environment happy-dom
// 竖版示意图：器械画成卡片、名字写在卡片上、点一下选中、筛选时变淡、按需出现的训练凳。
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import EasyGymMapPortrait from './EasyGymMapPortrait.jsx'
import { portraitBounds } from '../lib/easy-gymmap-portrait.js'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const ITEMS = [
  { id: 'eq-09', label: '腹部举腿机', code: 'A01' },
  { id: 'eq-30a', label: '史密斯综合训练架', code: 'G08' },
  { id: 'eq-33a', label: '平板训练凳', code: 'G03' },
]

let host, root
const render = async el => { await act(async () => { root.render(el) }); await act(async () => {}) }
const station = id => host.querySelector(`.ep-gmap-station[aria-label*="${id === 'eq-09' ? '腹部举腿机' : id === 'eq-30a' ? '史密斯综合训练架' : '平板训练凳'}"]`)
const labels = () => [...host.querySelectorAll('.ep-gmap-label')]

beforeEach(() => {
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => 390 })
  Element.prototype.getBoundingClientRect = () => ({ left: 0, top: 0, width: 390, height: 592, right: 390, bottom: 592, x: 0, y: 0, toJSON: () => {} })
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})
afterEach(() => { act(() => root.unmount()); host.remove() })

describe('竖版示意图', () => {
  it('普通器械写名字，史密斯架画符号，训练凳先不出现', async () => {
    await render(<EasyGymMapPortrait items={ITEMS} selectedId={null} onSelect={() => {}} />)
    expect(host.querySelectorAll('.ep-gmap-station')).toHaveLength(3)
    expect(station('eq-09').style.display).toBe('')
    expect(station('eq-33a').style.display).toBe('none')
    expect(station('eq-33a').getAttribute('aria-hidden')).toBe('true')
    // 只有写了名字的那台有标签；史密斯架是符号。
    expect(labels().map(l => l.textContent)).toEqual(['腹部举腿'])
    expect(station('eq-30a').querySelector('.ep-gmap-symbol')).toBeTruthy()
    expect(station('eq-09').querySelector('.ep-gmap-symbol')).toBeNull()
  })

  it('点一下卡片选中那一台', async () => {
    const onSelect = vi.fn()
    await render(<EasyGymMapPortrait items={ITEMS} selectedId={null} onSelect={onSelect} />)
    const b = portraitBounds('eq-09')
    const svg = host.querySelector('.ep-gmap-svg')
    await act(async () => {
      svg.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: b.x + b.width / 2, clientY: b.y + b.height / 2 }))
    })
    expect(onSelect).toHaveBeenCalledTimes(1)
    expect(onSelect.mock.calls[0][0].id).toBe('eq-09')
  })

  it('点空白处不选', async () => {
    const onSelect = vi.fn()
    await render(<EasyGymMapPortrait items={ITEMS} selectedId={null} onSelect={onSelect} />)
    const svg = host.querySelector('.ep-gmap-svg')
    await act(async () => { svg.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 200, clientY: 560 })) })
    expect(onSelect).not.toHaveBeenCalled()
  })

  it('选中的那台蓝色描边，训练凳被选中时才出现', async () => {
    await render(<EasyGymMapPortrait items={ITEMS} selectedId="eq-33a" onSelect={() => {}} />)
    expect(station('eq-33a').style.display).toBe('')
    expect(station('eq-33a').dataset.state).toBe('selected')
    expect(station('eq-33a').getAttribute('aria-pressed')).toBe('true')
  })

  it('筛选时：结果里的高亮，其它的变淡', async () => {
    await render(<EasyGymMapPortrait items={ITEMS} selectedId={null} matchIds={new Set(['eq-30a'])} onSelect={() => {}} />)
    expect(station('eq-30a').dataset.state).toBe('match')
    expect(station('eq-09').dataset.state).toBe('muted')
    expect(labels()[0].dataset.state).toBe('muted')
  })

  it('键盘也能选中', async () => {
    const onSelect = vi.fn()
    await render(<EasyGymMapPortrait items={ITEMS} selectedId={null} onSelect={onSelect} />)
    await act(async () => {
      station('eq-09').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    })
    expect(onSelect).toHaveBeenCalledTimes(1)
  })
})
