// @vitest-environment happy-dom
// 训练历史按天分页：先渲染最近 30 天，点「显示更早的记录」再往前加 30 天；
// 记录不多时一次全部渲染。
import React, { act } from 'react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import EasyHistory, { HISTORY_DAYS } from './EasyHistory.jsx'
import { DEF, useStore } from '../store/useStore.js'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const clone = v => JSON.parse(JSON.stringify(v))
const day = i => new Date(Date.UTC(2025, 0, 1) + i * 864e5).toISOString().slice(0, 10)

function install(n) {
  const st = clone(DEF)
  const workouts = Array.from({ length: n }, (_, i) => ({
    id: 'w' + i, d: day(i), start: Date.parse(day(i) + 'T10:00:00Z'), end: Date.parse(day(i) + 'T11:00:00Z'),
    name: 'Push ' + i, entries: [{ id: '0027', sets: [{ w: 60, r: 8, done: true }] }], prs: [],
  }))
  Object.assign(st, { routines: [], week: {}, dayPlan: {}, active: null, workouts, weighIn: false })
  useStore.setState({ S: st, user: null })
}

const roots = []
function mount() {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  roots.push(root)
  act(() => root.render(<MemoryRouter><EasyHistory /></MemoryRouter>))
  return host
}
const rows = host => host.querySelectorAll('.ep-history .ep-row').length
const more = host => [...host.querySelectorAll('button')].find(b => b.textContent.trim() === '显示更早的记录')

describe('训练历史按天分页', () => {
  beforeEach(() => { document.body.innerHTML = '' })
  afterEach(() => { for (const r of roots.splice(0)) act(() => r.unmount()) })

  it('先渲染最近 30 天，点一次再加 30 天', () => {
    install(100)
    const host = mount()
    expect(rows(host)).toBe(HISTORY_DAYS)
    act(() => more(host).click())
    expect(rows(host)).toBe(2 * HISTORY_DAYS)
    // 全部显示后没有「显示更早的记录」
    for (let i = 0; i < 3; i++) act(() => more(host)?.click())
    expect(rows(host)).toBe(100)
    expect(more(host)).toBeUndefined()
  })

  it('记录不多时一次全部渲染', () => {
    install(12)
    const host = mount()
    expect(rows(host)).toBe(12)
    expect(more(host)).toBeUndefined()
  })

  it('空会话不计入有效训练次数，并且标明自己是什么记录', () => {
    install(0)
    useStore.setState(s => ({ S: { ...s.S, workouts: [
      { id: 'e1', d: day(1), name: '空', entries: [], prs: [] },
      { id: 'l1', d: day(2), name: '只记动作', entries: [{ id: '0027', sets: [{ w: 60, r: 8, done: false }] }], prs: [] },
      { id: 's1', d: day(3), name: '正式组', entries: [{ id: '0027', sets: [{ w: 60, r: 8, done: true }] }], prs: [] },
    ] } }))
    const host = mount()
    expect(host.textContent).toContain('共 2 次有效训练')
    expect(host.textContent).toContain('1 条空会话不计入')
    expect(host.textContent).toContain('空会话')
    expect(host.textContent).toContain('只记了动作')
    expect(host.textContent).toContain('正式组')
  })
})
