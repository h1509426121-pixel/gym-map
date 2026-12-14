// @vitest-environment happy-dom
// 开始训练没有前置步骤（产品精简 · 第一节）：训练前称重、每日身体状态问卷都不再有。
// 老档案里这两个开关可能还开着，但 startFlow 直接开练，不弹任何弹层，也不问体重。
import { act } from 'react'
import { beforeEach, describe, expect, it } from 'vitest'
import { useStore } from './store/useStore.js'
import { useUI } from './store/useUI.js'
import { startFlow } from './sheets.jsx'

describe('starting a workout has no steps in front of it', () => {
  beforeEach(() => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true
    useUI.setState({ sheets: [], toasts: [] })
    useStore.setState(s => ({ S: { ...s.S, active: null, routines: [], workouts: [], bodyweight: [], weighIn: true, dailyForm: true } }))
  })

  it('the weigh-in left on in an old profile does not ask', () => {
    act(() => startFlow([]))
    expect(useUI.getState().sheets).toHaveLength(0)
    const { active } = useStore.getState().S
    expect(active).not.toBeNull()
    expect(active.bw).toBeNull()
    expect(active.routineIds).toEqual([])
  })

  it('the daily check-in left on in an old profile does not ask', () => {
    act(() => startFlow([]))
    expect(useUI.getState().sheets).toHaveLength(0)
    expect(useStore.getState().S.dayForm ?? {}).toEqual({})
    expect(useStore.getState().S.active).not.toBeNull()
  })
})
