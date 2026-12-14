// @vitest-environment happy-dom
// A set's own form video on screen (components/SetVideo.jsx): the player, and an exercise's "Your
// form videos" with two dates side by side. There is no sheet that films one any more — existing
// videos are only watched, compared and removed.
import React, { act } from 'react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createRoot } from 'react-dom/client'

import { DEF, useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { _setLangState } from '../lib/i18n-core.js'
import { bindUI } from './ui.jsx'
import { createMediaStore, memoryBackend, _setMediaStore } from '../lib/media-store.js'
import { FormVideosSection, FormVideoPlayer, CompareVideos } from './SetVideo.jsx'
import { formVideosFor } from '../lib/set-videos.js'

bindUI(useUI)

const mounted = []
const S = () => useStore.getState().S
const hex = n => n.toString(16).padStart(2, '0').repeat(32)
const video = (n, extra = {}) => ({ kind: 'video', hash: hex(n), mime: 'video/mp4', size: 400000, width: 720, height: 1280, dur: 6, codec: 'avc1', poster: { hash: hex(n + 100), mime: 'image/webp', size: 2000, width: 270, height: 480 }, at: 1, ...extra })
const CAPS = { imageMB: 2, gifMB: 8, videoMB: 25, videoSec: 30, quotaMB: 200, workouts: true, days: true }

function render(el) {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  mounted.push(root)
  act(() => root.render(el))
  return host
}
function renderTop() {
  const sheet = useUI.getState().sheets.at(-1)
  return render(sheet.render(() => useUI.getState().closeSheet(sheet.id)))
}
const settle = async () => { for (let i = 0; i < 8; i++) await act(async () => { await new Promise(r => setTimeout(r, 0)) }) }
const active = () => ({ id: 'live', d: '2026-10-28', start: 1, name: 'Legs', entries: [{ id: '0043', target: { sets: 2, reps: 5 }, sets: [{ w: 100, r: 5, done: true }, { w: 100, r: 5, done: false }] }] })

let media
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  useUI.setState({ sheets: [], toastMsg: '' })
  useStore.setState({ S: { ...structuredClone(DEF), active: active(), workouts: [] }, user: null, config: null })
  _setLangState('en', null, null, null)
  document.body.innerHTML = ''
  media = createMediaStore({ ...memoryBackend(), persistent: true, name: 'test' }, { objectURL: { createObjectURL: () => 'blob:t/1', revokeObjectURL() {} } })
  _setMediaStore(media)
})
afterEach(() => {
  act(() => { mounted.splice(0).forEach(root => root.unmount()) })
  _setMediaStore(null)
})

describe('playing one', () => {
  it('loops muted inline with controls, and switches to half speed', async () => {
    await media.put(hex(1), new Blob(['main']), { mime: 'video/mp4', pending: true })
    const host = render(<FormVideoPlayer m={video(1)} label="Set 1" />)
    await settle()
    const v = host.querySelector('video')
    expect(v).not.toBeNull()
    expect(v.muted).toBe(true)
    expect(v.loop).toBe(true)
    expect(v.controls).toBe(true)
    expect(v.hasAttribute('playsinline')).toBe(true)
    const half = [...host.querySelectorAll('.fv-speed button')].find(b => b.textContent === '0.5×')
    act(() => { half.click() })
    expect(v.playbackRate).toBe(0.5)
    expect(host.querySelector('button[aria-label="Full screen"]')).not.toBeNull()
  })
  it('one kept on another phone says so and is never fetched', async () => {
    useStore.setState({ user: { id: 'u1' }, config: { media: { ...CAPS, sets: true } } })
    const host = render(<FormVideoPlayer m={video(2, { local: true })} />)
    await settle()
    expect(host.querySelector('video')).toBeNull()
    expect(host.textContent).toContain('On the phone that filmed it')
  })
})

describe('Your form videos', () => {
  const saved = (id, d, n, w) => ({ id, d, start: Date.parse(d + 'T08:00:00Z'), end: Date.parse(d + 'T09:00:00Z'), name: 'Legs', prs: [], entries: [{ id: '0043', target: { sets: 1, reps: 5 }, sets: [{ w, r: 5, done: true, media: [video(n)] }] }] })
  beforeEach(() => {
    useStore.setState({ S: { ...S(), active: null, workouts: [saved('w1', '2026-08-01', 1, 80), saved('w2', '2026-09-01', 2, 90), saved('w3', '2026-10-01', 3, 100)] } })
  })
  it('lists the exercise\'s videos newest first and plays one in a sheet, with Remove', async () => {
    const host = render(<FormVideosSection exId="0043" />)
    expect(host.querySelector('h4').textContent).toBe('Your form videos')
    const tiles = [...host.querySelectorAll('.fv-tile')]
    const sets = tiles.map(t => t.querySelector('.fv-set').textContent)
    expect(sets[0]).toContain('100')
    expect(sets[1]).toContain('90')
    expect(sets[2]).toContain('80')
    act(() => { tiles[0].click() })
    const sheet = renderTop()
    expect(sheet.querySelector('.fv-player')).not.toBeNull()
    act(() => { sheet.querySelector('button[aria-label="Remove video"]').click() })
    const remove = [...sheet.querySelectorAll('.fv-ask button')].find(b => b.textContent === 'Remove')
    act(() => { remove.click() })
    expect(formVideosFor(S(), '0043').map(x => x.d)).toEqual(['2026-09-01', '2026-08-01'])
    expect(S().workouts.find(w => w.id === 'w3')._ts).toBeGreaterThan(0)
  })
  it('compares two dates: the newest with the oldest to start, both muted and in step', async () => {
    const host = render(<FormVideosSection exId="0043" />)
    act(() => { [...host.querySelectorAll('button')].find(b => b.textContent === 'Compare two dates').click() })
    const picked = [...host.querySelectorAll('.fv-tile')].map(t => t.getAttribute('aria-pressed'))
    expect(picked).toEqual(['true', 'false', 'true'])
    act(() => { [...host.querySelectorAll('button')].find(b => b.textContent === 'Compare').click() })
    const sheet = renderTop()
    expect([...sheet.querySelectorAll('figcaption b')].map(b => b.textContent)).toHaveLength(2)
    expect(sheet.querySelector('button[aria-label="Restart both"]')).not.toBeNull()
    expect(sheet.querySelector('button[aria-label="Pause both"]')).not.toBeNull()
  })
  it('shows nothing for an exercise without videos', () => {
    const host = render(<FormVideosSection exId="0025" />)
    expect(host.innerHTML).toBe('')
  })
  it('the compare view renders a pair it is handed', () => {
    const items = formVideosFor(S(), '0043')
    const host = render(<CompareVideos pair={[items[0], items[2]]} exId="0043" />)
    expect(host.querySelectorAll('.fv-side')).toHaveLength(2)
  })
})
