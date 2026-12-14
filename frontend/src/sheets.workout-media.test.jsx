// @vitest-environment happy-dom
// A logged workout's photos and videos in its detail sheet and the history row: the grid shows
// posters and opens the full-screen viewer, where one can be removed. There is no entry for
// shooting or uploading new ones any more — existing media is only viewed, removed and exported.
import React, { act } from 'react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createRoot } from 'react-dom/client'

import { DEF, useStore } from './store/useStore.js'
import { useUI } from './store/useUI.js'
import { _setLangState } from './lib/i18n-core.js'
import { bindUI } from './components/ui.jsx'
import { createMediaStore, memoryBackend, _setMediaStore } from './lib/media-store.js'
import { workoutDetailSheet, WorkoutRow } from './sheets.jsx'
import WorkoutMediaSection, { openWorkoutMediaViewer } from './components/WorkoutMedia.jsx'
import { workoutOption } from './lib/workout-options.test-util.js'

bindUI(useUI)

const mounted = []
const S = () => useStore.getState().S
const hex = n => n.toString(16).padStart(2, '0').repeat(32)
const refOf = (n, kind = 'image') => kind === 'video'
  ? { kind: 'video', hash: hex(n), mime: 'video/mp4', size: 400000, width: 1280, height: 720, dur: 6, codec: 'avc1', poster: { hash: hex(n + 100), mime: 'image/webp', size: 2000, width: 480, height: 270 }, at: 1727000000000 }
  : { kind: 'image', hash: hex(n), mime: 'image/webp', size: 200000, width: 1600, height: 1200, poster: { hash: hex(n + 100), mime: 'image/webp', size: 2000, width: 480, height: 360 }, at: 1727000000000 }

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
  return Object.assign(render(sheet.render(() => useUI.getState().closeSheet(sheet.id))), { sheet })
}
const settle = async () => { for (let i = 0; i < 6; i++) await act(async () => { await new Promise(r => setTimeout(r, 0)) }) }
const workout = extra => ({ id: 'w1', d: '2026-09-15', start: Date.UTC(2026, 8, 15, 17), end: Date.UTC(2026, 8, 15, 18), name: 'Push', vol: 0, prs: [], routineIds: [], entries: [], _ts: 5, ...extra })

let media
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  useUI.setState({ sheets: [], toastMsg: '' })
  useStore.setState({ S: { ...structuredClone(DEF), workouts: [workout()] }, user: null, config: null })
  _setLangState('en', null, null, null)
  document.body.innerHTML = ''
  media = createMediaStore({ ...memoryBackend(), persistent: true, name: 'test' }, { objectURL: { createObjectURL: () => 'blob:t/1', revokeObjectURL() {} } })
  _setMediaStore(media)
})
afterEach(() => {
  act(() => { mounted.splice(0).forEach(root => root.unmount()) })
  _setMediaStore(null)
})

describe('a workout\'s photos and videos', () => {
  it('offers no way to shoot or upload new ones', () => {
    workoutDetailSheet(S().workouts[0])
    const host = renderTop()
    expect(host.querySelector('.wmedia input[type="file"]')).toBeNull()
    expect(host.querySelector('.wmedia-add')).toBeNull()
  })

  it('shows nothing at all while there is nothing to show', async () => {
    expect(render(<WorkoutMediaSection w={S().workouts[0]} />).querySelector('.wmedia')).toBeNull()
    await settle()
  })

  it('shows posters in the grid, and opens the viewer on the one tapped', async () => {
    useStore.setState(s => ({ S: { ...s.S, workouts: [workout({ media: [refOf(1), refOf(2, 'video')] })] } }))
    await media.put(hex(101), new Blob(['p']), { mime: 'image/webp' })
    workoutDetailSheet(S().workouts[0])
    const host = renderTop()
    await settle()
    expect(host.querySelector('.wmedia-item img.thumb')?.getAttribute('src')).toBe('blob:t/1')
    act(() => host.querySelectorAll('.wmedia-item')[1].click())
    const top = useUI.getState().sheets.at(-1)
    expect(top.kind).toBe('viewer')
    const viewer = renderTop()
    expect(viewer.querySelector('.mviewer-count').textContent).toBe('2 / 2')
    expect(viewer.querySelector('.exmedia.viewer')).toBeTruthy()
    act(() => viewer.querySelector('button[aria-label="Previous"]').click())
    expect(viewer.querySelector('.mviewer-count').textContent).toBe('1 / 2')
  })

  it('Remove in the viewer asks, then takes it off the record and stamps it', async () => {
    useStore.setState(s => ({ S: { ...s.S, workouts: [workout({ media: [refOf(1), refOf(3)] })] } }))
    workoutDetailSheet(S().workouts[0])
    const detail = renderTop()
    act(() => detail.querySelectorAll('.wmedia-item')[0].click())
    const viewer = renderTop()
    act(() => viewer.querySelector('button[aria-label="Remove"]').click())
    expect(viewer.textContent).toContain('Remove this photo or video?')
    expect(S().workouts[0].media).toHaveLength(2)
    act(() => [...viewer.querySelectorAll('.mviewer-ask button')].find(b => b.textContent.trim() === 'Remove').click())
    expect(S().workouts[0].media.map(m => m.hash)).toEqual([hex(3)])
    expect(S().workouts[0]._ts).toBeGreaterThan(5)
    expect(viewer.querySelector('.mviewer-count').textContent).toBe('1 / 1')
  })

  it('the viewer takes focus, keeps Tab inside, and steps with the arrow keys (mirrored right to left)', async () => {
    useStore.setState(s => ({ S: { ...s.S, workouts: [workout({ media: [refOf(1), refOf(3), refOf(5)] })] } }))
    const opener = document.createElement('button')
    document.body.appendChild(opener)
    opener.focus()
    openWorkoutMediaViewer(S().workouts[0], 0)
    const host = renderTop()
    const box = host.querySelector('.mviewer')
    const count = () => host.querySelector('.mviewer-count').textContent
    expect(document.activeElement).toBe(host.querySelector('button[aria-label="Close"]'))
    const key = (k, extra = {}) => act(() => { document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...extra })) })
    key('ArrowRight')
    expect(count()).toBe('2 / 3')
    key('ArrowLeft')
    key('ArrowLeft')
    expect(count()).toBe('3 / 3')
    // Tab from the last control wraps to the first; Shift+Tab from the first to the last.
    const buttons = [...box.querySelectorAll('button')]
    buttons.at(-1).focus()
    key('Tab')
    expect(document.activeElement).toBe(buttons[0])
    key('Tab', { shiftKey: true })
    expect(document.activeElement).toBe(buttons.at(-1))
    document.documentElement.dir = 'rtl'
    try {
      key('ArrowRight')
      expect(count()).toBe('2 / 3')
    } finally { document.documentElement.dir = 'ltr' }
    // Let the media store's async answers land inside act, not after the test.
    await settle()
  })

  it('Delete workout in the detail sheet says its photos and videos go with it', async () => {
    useStore.setState(s => ({ S: { ...s.S, workouts: [workout({ media: [refOf(1)] })] } }))
    workoutDetailSheet(S().workouts[0])
    const host = renderTop()
    const option = workoutOption(host, 'Delete workout')
    act(() => option.click())
    expect(renderTop().textContent).toContain('This moves it to the recycle bin, where you can restore it. Its photo or video is deleted with it.')
    // Let the media store's async answers land inside act, not after the test.
    await settle()
  })

  it('Delete workout without any says nothing about them', () => {
    workoutDetailSheet(S().workouts[0])
    const host = renderTop()
    const option = workoutOption(host, 'Delete workout')
    act(() => option.click())
    expect(renderTop().textContent).not.toContain('deleted with it')
  })

  it('the history row shows how many a workout has', () => {
    const plain = render(<WorkoutRow w={workout()} onClick={() => {}} />)
    expect(plain.querySelector('.wrow-media')).toBeNull()
    const row = render(<WorkoutRow w={workout({ media: [refOf(1), refOf(2, 'video'), { hash: 'bad' }] })} onClick={() => {}} />)
    expect(row.querySelector('.wrow-media').textContent).toBe('2')
    expect(row.querySelector('.wrow-media').getAttribute('aria-label')).toBe('2 photos or videos')
  })
})
