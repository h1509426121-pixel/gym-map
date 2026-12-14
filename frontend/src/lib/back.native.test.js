// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { initBackButton } from './back.js'

const { App, ui, remove } = vi.hoisted(() => ({
  App: { addListener: vi.fn(), exitApp: vi.fn() },
  ui: { sheets: [], closeSheet: vi.fn(), toast: vi.fn() },
  remove: vi.fn(),
}))
vi.mock('@capacitor/app', () => ({ App }))
vi.mock('./mobile.js', () => ({ MOBILE: true }))
vi.mock('../store/useUI.js', () => ({ useUI: { getState: () => ui } }))

let back
beforeEach(() => {
  vi.clearAllMocks()
  App.addListener.mockResolvedValue({ remove })
  // lib/nav.js: the system back goes through history.go(-steps), past entries that would show the
  // page already on screen.
  back = vi.spyOn(window.history, 'go').mockImplementation(() => {})
})
afterEach(() => {
  back.mockRestore()
  window.dispatchEvent(new PopStateEvent('popstate'))   // a back press that has landed
  history.replaceState(null, '', '/')
})

describe('the native back listener', () => {
  it('reads the current hash route without its query and checks the current navigation key', async () => {
    history.replaceState({ key: 'data-1' }, '', '#/data?range=month')
    const stop = await initBackButton()
    expect(App.addListener.mock.calls[0][0]).toBe('backButton')
    const handler = App.addListener.mock.calls[0][1]
    expect(handler({ canGoBack: true })).toBe('arm-exit')
    // Router replacements change the key even if navigation returned to the same URL.
    history.replaceState({ key: 'data-2' }, '', '#/data?range=month')
    expect(handler({ canGoBack: true })).toBe('arm-exit')
    expect(App.exitApp).not.toHaveBeenCalled()
    expect(handler({ canGoBack: true })).toBe('exit')
    expect(App.exitApp).toHaveBeenCalledOnce()
    expect(back).not.toHaveBeenCalled()
    await stop()
    expect(remove).toHaveBeenCalledOnce()
  })

  it('keeps native Back navigating history on a detail page', async () => {
    history.replaceState({ key: 'detail' }, '', '#/plan/r/one')
    const stop = await initBackButton()
    const handler = App.addListener.mock.calls[0][1]
    expect(handler({ canGoBack: true })).toBe('history')
    expect(back).toHaveBeenCalledWith(-1)
    expect(ui.toast).not.toHaveBeenCalled()
    expect(App.exitApp).not.toHaveBeenCalled()
    await stop()
  })
})
