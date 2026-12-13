// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import BodyMap from './BodyMap.jsx'
import { EASY_MUSCLES, SLUG_TO_EASY, UNTRACKED_SLUGS } from '../lib/easy-muscles.js'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const render = async element => {
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  await act(async () => { root.render(element) })
  // The geometry is fetched on first render (a dynamic import): wait for the first view to land.
  for (let i = 0; i < 50 && !container.querySelector('.bm-v'); i++) {
    await act(async () => { await new Promise(r => setTimeout(r, 10)) })
  }
  return { container, root }
}

const groupsFor = onGroup => ({
  of: slug => SLUG_TO_EASY[slug] || null,
  stateOf: id => (id === 'chest' ? 'rest' : 'ready'),
  labelOf: (id, state) => `${id}，${state}`,
  viewLabel: side => side,
  onGroup,
})

it('按肌群分组画：每个肌群是一个点击目标，状态来自调用方', async () => {
  const onGroup = vi.fn()
  const { container, root } = await render(<BodyMap groups={groupsFor(onGroup)} />)
  const groups = [...container.querySelectorAll('g.bm-g')]
  // 16 个肌群各自至少出现在正面或背面一次；一个肌群在两个视图里都有形状时各有一个目标。
  expect(new Set(groups.map(g => g.dataset.group)).size).toBe(EASY_MUSCLES.length)
  for (const g of groups) {
    expect(g.getAttribute('role')).toBe('button')
    expect(g.getAttribute('tabindex')).toBe('0')
    expect(g.getAttribute('aria-pressed')).toBe('false')
  }
  const chest = groups.find(g => g.dataset.group === 'chest')
  expect(chest.dataset.state).toBe('rest')
  expect(chest.getAttribute('aria-label')).toBe('chest，rest')
  expect(groups.find(g => g.dataset.group === 'biceps').dataset.state).toBe('ready')
  expect(container.querySelectorAll('.bm-v').length).toBe(2)

  chest.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  expect(onGroup).toHaveBeenLastCalledWith('chest')
  chest.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
  expect(onGroup).toHaveBeenLastCalledWith('chest')
  await act(async () => root.unmount())
})

it('没有肌群认领的解剖结构照常画出来，但永远没有状态', async () => {
  const { container, root } = await render(<BodyMap groups={groupsFor(vi.fn())} />)
  const untracked = [...container.querySelectorAll('path.bm-untracked')]
  expect(untracked.length).toBeGreaterThan(0)
  expect([...container.querySelectorAll('g.bm-g')].some(g => UNTRACKED_SLUGS.includes(g.dataset.group))).toBe(false)
  await act(async () => root.unmount())
})
