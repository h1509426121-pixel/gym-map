// @vitest-environment happy-dom
// Easy Pro 的构建不携带动作图片与动画（lib/easy-defaults.js）：动作库页头只说有多少个动作，
// 不再说它们「带动画」。
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Library from './Library.jsx'
import { EXDB } from '../lib/exercises.js'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const mocks = vi.hoisted(() => {
  const state = { S: null }
  state.snapshot = () => ({ S: state.S, user: null, update: mut => { const next = structuredClone(state.S); mut(next); state.S = next } })
  return state
})
vi.mock('../store/useStore.js', () => {
  const useStore = selector => selector ? selector(mocks.snapshot()) : mocks.snapshot()
  useStore.getState = mocks.snapshot
  return { useStore }
})
vi.mock('react-router-dom', () => ({ useNavigate: () => () => {} }))
vi.mock('../sheets.jsx', () => ({ exerciseDetailSheet: vi.fn(), addToRoutineSheet: vi.fn(), customExSheet: vi.fn() }))

let host, root
const sub = () => host.querySelector('.ep-subhead-summary').textContent
beforeEach(() => {
  mocks.S = { unit: 'kg', lang: 'en', routines: [], workouts: [], customEx: [], exWeights: {}, equipProfiles: [], activeEquipId: null, equipFilterOn: false }
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  act(() => root.render(<Library />))
})
afterEach(() => { act(() => root.unmount()); host.remove() })

describe('动作库页头（没有动作媒体的构建）', () => {
  it('只说动作数量，不说带动画', () => {
    expect(sub()).toBe(`${EXDB.length} exercises`)
    expect(sub()).not.toMatch(/animat/i)
  })

  it('自建动作计入总数', () => {
    mocks.S.customEx = [{ id: 'c1', n: 'my move', bp: 'chest', eq: '', custom: true }, { id: 'c2', n: 'my move 2', bp: 'chest', eq: '', custom: true }]
    act(() => root.render(<Library />))
    expect(sub()).toBe(`${EXDB.length + 2} exercises`)
  })
})
