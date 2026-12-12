// @vitest-environment happy-dom
// The Easy Pro build ships no built-in exercise media (lib/easy-defaults.js: Gym visual licence).
// A built-in figure must therefore never be requested or drawn; the neutral tile stands in for a
// thumbnail, and a custom exercise still goes to its own media.
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Media, { Thumb } from './Media.jsx'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const mocks = vi.hoisted(() => {
  const state = { S: { gifSize: 'full' } }
  state.snapshot = () => ({ S: state.S, update: mut => { const next = structuredClone(state.S); mut(next); state.S = next } })
  return state
})
vi.mock('../store/useStore.js', () => {
  const useStore = selector => selector(mocks.snapshot())
  useStore.getState = mocks.snapshot
  return { useStore }
})
vi.mock('../lib/easy-defaults.js', () => ({ EASY_EXERCISE_MEDIA: false }))

const EX = { id: 'bench', n: 'bench press', gif: 'bench.gif', img: 'bench.jpg' }

let host, root
const mount = (props = {}) => act(() => root.render(<Media ex={EX} {...props} />))

beforeEach(() => {
  window.happyDOM.settings.disableIframePageLoading = true
  mocks.S = { gifSize: 'full' }
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})
afterEach(() => { act(() => root.unmount()); host.remove() })

describe('a build without exercise media', () => {
  it('draws no built-in figure and asks for no file', () => {
    mount()
    expect(host.querySelector('.exmedia')).toBeNull()
    expect(host.querySelector('img')).toBeNull()
    expect(host.querySelector('video')).toBeNull()
  })

  it('draws none either when the workout would show it small or full', () => {
    for (const gifSize of ['mini', 'full', 'off']) {
      mocks.S = { gifSize }
      mount({ minimizable: true })
      expect(host.querySelector('.exmedia'), gifSize).toBeNull()
    }
  })

  it('stands a neutral tile in for a thumbnail instead of an image', () => {
    act(() => root.render(<Thumb ex={EX} />))
    expect(host.querySelector('img.thumb')).toBeNull()
    expect(host.querySelector('.thumb-x')).toBeTruthy()
  })

  it('leaves a custom exercise to its own media', () => {
    act(() => root.render(<Media ex={{ id: 'c1', n: 'sandbag carry', custom: true }} />))
    expect(host.querySelector('.exmedia')).toBeNull()
    expect(host.querySelector('img[src*="exercise-media"]')).toBeNull()
  })
})
