// @vitest-environment happy-dom
// The muscle explorer's long list loads its next page by itself once the "Show more" button at
// its foot comes near the screen (lib/use-auto-more.js). The button stays, and without
// IntersectionObserver it is the way on. happy-dom has no IntersectionObserver, so a fake one
// stands in and is fired by hand.
// Easy Pro's own 动作库 and 添加动作弹窗 page by hand (产品指令 §8).
import React, { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createRoot } from 'react-dom/client'
import { DEF, useStore } from './store/useStore.js'
import MuscleExplorer from './components/MuscleExplorer.jsx'

vi.mock('react-router-dom', () => ({ useNavigate: () => () => {} }))

const observers = []
class FakeIntersectionObserver {
  constructor(cb) { this.cb = cb; this.els = new Set(); observers.push(this) }
  observe(el) { this.els.add(el) }
  unobserve(el) { this.els.delete(el) }
  disconnect() { this.els.clear() }
}
// The button scrolls into the observed band: every live observer reports what it watches.
const comeIntoView = () => act(() => observers.forEach(o => o.els.size && o.cb([...o.els].map(target => ({ target, isIntersecting: true })))))

const mounted = []
function render(node) {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  mounted.push(root)
  act(() => root.render(node))
  return host
}

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  vi.stubGlobal('IntersectionObserver', FakeIntersectionObserver)
  observers.length = 0
  useStore.setState({ S: structuredClone(DEF), user: null })
  document.body.innerHTML = ''
})
afterEach(() => {
  act(() => { mounted.splice(0).forEach(root => root.unmount()) })
  vi.unstubAllGlobals()
})

describe('lists load their next page as you scroll', () => {
  it('muscle explorer: the results of a muscle load on too', () => {
    const host = render(<MuscleExplorer onDetail={vi.fn()} onPlan={vi.fn()} />)
    // the muscle with the most exercises, so there is a second page to load
    const chips = [...host.querySelectorAll('.chip[aria-pressed]')].filter(c => c.querySelector('.dim'))
    const biggest = chips.reduce((a, b) => (+b.querySelector('.dim').textContent > +a.querySelector('.dim').textContent ? b : a))
    act(() => biggest.click())
    const before = host.querySelectorAll('.list > .item').length
    expect(before).toBe(40)
    comeIntoView()
    expect(host.querySelectorAll('.list > .item').length).toBeGreaterThan(before)
  })
})
