// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it } from 'vitest'
import EasyWeeklyReport from './EasyWeeklyReport.jsx'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

it('switches between closed and current week without treating a missing duration as zero', () => {
  const host = document.createElement('div')
  const root = createRoot(host)
  const workouts = ['2026-11-28', '2026-12-05', '2026-12-08', '2026-12-09'].map(d => ({
    d, entries: [{ id: '0025', target: { mode: 'reps' }, sets: [{ done: true, w: 50, r: 5 }] }],
  }))
  try {
    act(() => root.render(<EasyWeeklyReport S={{ workouts }} today="2026-12-12" unit="kg" />))
    expect(host.textContent).toContain('11/30 – 12/06')
    expect(host.textContent).toContain('暂无时长')
    expect(host.textContent).toContain('完成组数持平')
    act(() => host.querySelector('button').click())
    expect(host.textContent).toContain('12/07 – 12/12')
    expect(host.textContent).toContain('完成组数多 1 组')
    expect(host.textContent).toContain('容量多 250 kg')
    act(() => host.querySelector('button').click())
    expect(host.textContent).toContain('11/30 – 12/06')
  } finally {
    act(() => root.unmount())
  }
})
