// @vitest-environment happy-dom
// The photo, GIF or video of a custom exercise, and its link, in the create/edit form: there is no
// entry for shooting or uploading a new one any more — an existing one shows and can be taken off,
// a link that is not a web address stops the save, and an edit that leaves the media alone keeps it.
import React, { act } from 'react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createRoot } from 'react-dom/client'

import { registerCustom } from './lib/exercises.js'
import { DEF, useStore } from './store/useStore.js'
import { useUI } from './store/useUI.js'
import { _setLangState } from './lib/i18n-core.js'
import { bindUI } from './components/ui.jsx'
import { createMediaStore, memoryBackend, _setMediaStore } from './lib/media-store.js'
import { customExSheet } from './sheets.jsx'

bindUI(useUI)

const mounted = []
const S = () => useStore.getState().S
const HASH = 'a'.repeat(64)
const POSTER = 'b'.repeat(64)
const REF = { kind: 'image', hash: HASH, mime: 'image/webp', size: 204800, width: 1600, height: 1200, poster: { hash: POSTER, mime: 'image/webp', size: 20480, width: 480, height: 360 }, at: 1727000000000 }

function renderTop() {
  const sheet = useUI.getState().sheets.at(-1)
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  mounted.push(root)
  act(() => root.render(sheet.render(() => useUI.getState().closeSheet(sheet.id))))
  return host
}
function type(el, value) {
  Object.getOwnPropertyDescriptor(el.constructor.prototype, 'value').set.call(el, value)
  el.dispatchEvent(new Event('input', { bubbles: true }))
}
const click = (host, sel, text) => {
  const el = [...host.querySelectorAll(sel)].find(e => e.textContent.trim() === text)
  if (!el) throw new Error(`nothing with text "${text}"`)
  act(() => el.click())
}
const settle = async () => { for (let i = 0; i < 6; i++) await act(async () => { await new Promise(r => setTimeout(r, 0)) }) }
const custom = (over = {}) => ({ id: 'cm1', n: 'Sandbag carry', bp: 'back', eq: 'barbell', custom: true, desc: '', tg: '', sm: [], primaries: [], secondaries: [], muscleGroups: [], ...over })
function seed(ex) {
  useStore.setState(s => ({ S: { ...s.S, customEx: [ex] } }))
  registerCustom([ex])
}

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  useUI.setState({ sheets: [], toastMsg: '' })
  useStore.setState({ S: structuredClone(DEF), user: null, config: null })
  registerCustom([])
  _setLangState('en', null, null, null)
  document.body.innerHTML = ''
  _setMediaStore(createMediaStore({ ...memoryBackend(), persistent: true, name: 'test' }, { objectURL: { createObjectURL: () => 'blob:t/1', revokeObjectURL() {} } }))
})
afterEach(() => {
  act(() => { mounted.splice(0).forEach(root => root.unmount()) })
  _setMediaStore(null)
  registerCustom([])
})

describe('custom exercise photo, GIF or video, and link', () => {
  it('offers no way to shoot or upload a new one; the link field still works', async () => {
    customExSheet(null)
    const form = renderTop()
    await settle()
    expect(form.querySelector('input[type="file"]')).toBeNull()
    expect([...form.querySelectorAll('button')].some(b => ['Add', 'Change'].includes(b.textContent.trim()))).toBe(false)
    expect(form.querySelector('input[type="url"]')).toBeTruthy()
  })

  it('an existing photo shows with its size, and Remove takes it off on save', async () => {
    seed(custom({ media: REF }))
    customExSheet(S().customEx[0])
    const form = renderTop()
    await settle()
    expect(form.querySelector('.cmf-thumb')).toBeTruthy()
    expect(form.textContent).toContain('0.2 MB')
    act(() => { form.querySelector('button[aria-label$=": Remove"]').click() })
    expect(form.querySelector('.cmf-thumb')).toBeNull()
    click(form, 'button', 'Save')
    expect(S().customEx[0].media).toBeUndefined()
  })

  it('a link that is not a web address says so and saves nothing', () => {
    seed(custom({ url: 'https://exrx.net/a' }))
    customExSheet(S().customEx[0])
    const form = renderTop()
    act(() => type(form.querySelector('input[type="url"]'), 'javascript:alert(1)'))
    click(form, 'button', 'Save')
    expect(useUI.getState().toastMsg).toBe('That link is not a web address')
    expect(S().customEx[0].url).toBe('https://exrx.net/a')
    expect(useUI.getState().sheets).toHaveLength(1)   // the form stays open with the edit
  })

  it('an edit that leaves the media alone keeps it; an empty link field removes the link', () => {
    seed(custom({ media: REF, url: 'https://exrx.net/a' }))
    customExSheet(S().customEx[0])
    const form = renderTop()
    act(() => type(form.querySelector('[data-tour="cx-name"]'), 'Sandbag carry, heavy'))
    act(() => type(form.querySelector('input[type="url"]'), ''))
    click(form, 'button', 'Save')
    expect(S().customEx[0]).toMatchObject({ n: 'Sandbag carry, heavy', media: REF })
    expect(S().customEx[0].url).toBeUndefined()
  })

  it('an edit that leaves the media alone keeps a ref this version cannot read (a newer app wrote it)', () => {
    const future = { ...REF, kind: 'video', mime: 'video/mp4', codec: 'vvc1', dur: 12 }
    seed(custom({ media: future }))
    customExSheet(S().customEx[0])
    const form = renderTop()
    act(() => type(form.querySelector('[data-tour="cx-name"]'), 'Sandbag carry, renamed'))
    click(form, 'button', 'Save')
    expect(S().customEx[0]).toMatchObject({ n: 'Sandbag carry, renamed', media: future })
  })
})
