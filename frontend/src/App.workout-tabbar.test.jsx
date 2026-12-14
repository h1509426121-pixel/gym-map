// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import App from './App.jsx'
import { DEF, useStore } from './store/useStore.js'
import { useUI } from './store/useUI.js'

vi.mock('./lib/sound.js', () => ({ prepareAudio: vi.fn(),
  setPlayOnSilent: vi.fn(), setVibrate: vi.fn(), setAlarmBuzzer: vi.fn(),
  beep: vi.fn(), chime: vi.fn(), vibrate: vi.fn(), alertBuzz: vi.fn(), unlock: vi.fn(),
}))
vi.mock('./lib/api.js', async importOriginal => ({
  ...await importOriginal(), api: vi.fn(() => Promise.resolve({})), beacon: vi.fn(),
}))
globalThis.IS_REACT_ACT_ENVIRONMENT = true
let host, root, original

beforeEach(() => {
  original = useStore.getState()
  localStorage.setItem('gym_guest', '1')
  window.location.hash = '#/workout'
  window.scrollTo = vi.fn()
  const S = structuredClone(DEF)
  S.sound = false
  S.active = { id: 'test', name: 'Test', start: Date.now(), cur: 0, entries: [
    { id: '1001', target: { mode: 'reps' }, sets: [{ w: 10, r: 5, done: false }, { w: 10, r: 5, done: false }] },
  ] }
  useStore.setState({ S, user: null, ready: true, boot: vi.fn() })
  useUI.setState({ sheets: [], work: null, timer: null })
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})

afterEach(async () => {
  // 让还在加载的懒加载视图先落地：否则它会在用例结束后才 resolve，React 报「挂起的资源没包在 act 里」，
  // vitest 关闭 worker 时那条控制台消息还没发完，整次运行就以 EnvironmentTeardownError 退出。
  // 等两拍（宏任务），全量运行机器忙的时候一拍可能不够。
  for (let i = 0; i < 2; i++) await act(async () => { await new Promise(r => setTimeout(r, 0)) })
  act(() => root.unmount())
  host.remove()
  useUI.getState().stopRest()
  useUI.getState().stopWork()
  useStore.setState(original)
  localStorage.clear()
})

// The owner, 2026-10-14: no extra bottom button to complete or finish during a workout (#563 is
// undone). The running workout has the whole screen again; Finish lives in its header.
// Easy Pro keeps that rule with its own three-entry bar: three tabs, no centre Start button. The
// training state never changes what a tab does: no dot, no label, and 训练 always goes to the
// training home — the minimised session stays exactly as it was.
it('a running workout has no tab bar; minimized, three plain tabs and 训练 goes to the training home', async () => {
  await act(async () => root.render(<App />))
  expect(host.querySelector('#tabbar')).toBeNull()
  expect(document.body.classList.contains('no-tabbar')).toBe(true)
  await act(async () => host.querySelector('.whdr button[aria-label="Minimize"]').click())
  const tabs = host.querySelectorAll('#tabbar button')
  expect(tabs).toHaveLength(3)
  expect([...tabs].map(b => b.dataset.tab)).toEqual(['recovery', 'training', 'data'])
  expect(host.querySelector('#tabbar .tab-dot')).toBeNull()
  const training = host.querySelector('#tabbar button[data-tab="training"]')
  expect(training.hasAttribute('data-running')).toBe(false)
  expect(training.getAttribute('aria-label')).toBeNull()
  await act(async () => training.click())
  expect(window.location.hash).toContain('/training')
  expect(host.querySelector('#tabbar')).not.toBeNull()
  expect(useStore.getState().S.active.entries[0].sets.map(s => s.done)).toEqual([false, false])
})

it.each([{ editingWorkoutId: 'saved' }, { backfill: true }])('past workouts have no tab bar either: %j', async flags => {
  useStore.getState().update(s => Object.assign(s.active, flags), false)
  await act(async () => root.render(<App />))
  expect(host.querySelector('#tabbar')).toBeNull()
  expect(document.body.classList.contains('no-tabbar')).toBe(true)
})
