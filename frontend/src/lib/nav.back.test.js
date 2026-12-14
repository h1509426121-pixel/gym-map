// @vitest-environment happy-dom
// Where a back press lands: the page this one was opened from, past the entries that would show
// the page already on screen (a sheet's entry the app moved on from, the same route pushed twice).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { backSteps, beginBack, keyBefore, notePath, noteSheet, pathBefore, settling } from './nav.js'

// Each test gets its own range of router indexes, so what one notes never answers for another
// (the tests about the first entry put it at the router's own index 0).
let base = -10
beforeEach(() => { base += 10; history.replaceState(null, '', '#/') })
afterEach(() => {
  // A back press left on its way (a fake timer never fires) is landed here.
  history.replaceState(null, '', '#/')
  window.dispatchEvent(new PopStateEvent('popstate'))
  vi.useRealTimers()
  vi.restoreAllMocks()
})

const at = (idx, hash, state = {}) => history.pushState({ idx: base + idx, ...state }, '', hash)
const page = (idx, hash, key = 'k' + idx) => {
  history.pushState({ idx: base + idx }, '', hash)
  const [path, search = ''] = hash.slice(1).split('?')
  notePath(path, key, search ? '?' + search : '')
}
const sheet = (idx, hash = '#/training') => { at(idx, hash, { openGymSheet: true }); noteSheet() }

describe('backSteps', () => {
  it('is 0 on the first entry: there is nothing behind it', () => {
    page(0, '#/data')
    expect(backSteps()).toBe(0)
    expect(pathBefore()).toBeNull()
    expect(keyBefore('/data')).toBeNull()
  })

  it('is one step to the page this one was opened from', () => {
    page(0, '#/data'); page(1, '#/history')
    expect(backSteps()).toBe(1)
    expect(pathBefore()).toBe('/data')
    expect(keyBefore('/data')).toBe('k0')
    expect(keyBefore('/history')).toBeNull()
  })

  it('goes past an entry a sheet left behind when the app moved on', () => {
    page(0, '#/training'); sheet(1); page(2, '#/gym-map?pick=1')
    expect(backSteps()).toBe(2)
    expect(pathBefore()).toBe('/training')
  })

  it('goes past several of them', () => {
    page(0, '#/plan'); sheet(1, '#/plan'); sheet(2, '#/plan'); page(3, '#/gym-map?pick=1')
    expect(backSteps()).toBe(3)
    expect(pathBefore()).toBe('/plan')
  })

  it('stops at a page that took a sheet\'s entry over', () => {
    page(0, '#/training'); sheet(1)
    history.replaceState({ idx: base + 1 }, '', '#/workout'); notePath('/workout', 'k1')
    expect(backSteps()).toBe(1)
    expect(pathBefore()).toBe('/training')
  })

  it('is one step while a sheet is open on this very entry: the page is right under it', () => {
    page(0, '#/training'); sheet(1)
    expect(backSteps()).toBe(1)
    expect(pathBefore()).toBe('/training')
  })

  it('goes past the same route pushed twice (a double tap on a row)', () => {
    page(0, '#/data'); page(1, '#/history'); page(2, '#/history')
    expect(backSteps()).toBe(2)
    expect(pathBefore()).toBe('/data')
  })

  it('takes the same path with another query for another page', () => {
    page(0, '#/library'); page(1, '#/muscles?m=a'); page(2, '#/muscles?m=b')
    expect(backSteps()).toBe(1)
    expect(pathBefore()).toBe('/muscles')
  })

  it('takes an entry nothing is known about (from before a reload) for a page', () => {
    page(0, '#/data'); at(1, '#/history')
    expect(backSteps()).toBe(1)
    expect(pathBefore()).toBe('/data')
  })

  it('never goes past the first entry', () => {
    base = 0   // the router's own first index
    page(0, '#/data'); page(1, '#/data')
    expect(backSteps()).toBe(1)
  })
})

describe('a back press on its way', () => {
  const landed = () => window.dispatchEvent(new PopStateEvent('popstate'))

  it('drops a second press until the first one has landed', () => {
    vi.useFakeTimers()
    page(0, '#/data'); page(1, '#/history')
    expect(beginBack()).toBe(true)
    expect(beginBack()).toBe(false)
    at(0, '#/data'); landed()
    expect(beginBack()).toBe(true)
  })

  it('goes on when it lands on the route it left (the entry a double tap pushed before it was drawn)', () => {
    vi.useFakeTimers()
    const go = vi.spyOn(window.history, 'go').mockImplementation(() => {})
    page(0, '#/data'); page(1, '#/history'); page(2, '#/history')
    expect(beginBack()).toBe(true)
    at(1, '#/history'); landed()                       // the first step lands on the same route
    expect(go).toHaveBeenCalledWith(-1)
    at(0, '#/data'); landed()                          // the next one is a page
    expect(go).toHaveBeenCalledTimes(1)
    expect(beginBack()).toBe(true)                     // and the press is over
  })

  it('does not go on from the first entry', () => {
    base = 0   // the router's own first index
    vi.useFakeTimers()
    const go = vi.spyOn(window.history, 'go').mockImplementation(() => {})
    page(0, '#/history'); page(1, '#/history')
    expect(beginBack()).toBe(true)
    at(0, '#/history'); landed()
    expect(go).not.toHaveBeenCalled()
    expect(beginBack()).toBe(true)
  })

  it('lets go after a while when nothing lands', () => {
    vi.useFakeTimers()
    page(0, '#/data'); page(1, '#/history')
    expect(beginBack()).toBe(true)
    vi.advanceTimersByTime(700)
    expect(beginBack()).toBe(true)
  })
})

describe('settling', () => {
  it('is true right after a page arrived, and false with no window', () => {
    page(0, '#/data')
    expect(settling()).toBe(true)
    expect(settling(0)).toBe(false)
  })
})
