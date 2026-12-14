// @vitest-environment happy-dom
// 训练中换动作（swapActiveWorkoutExercise）：打开的是全软件唯一的那个动作选择器，点一下就换，
// 不先弹配置、不重新选场馆。这里验证替换本身：计时回调作废、只换选中的那一个、休息计时跟着走、
// 计划里排除进阶的位置换完仍然排除、已记的组先问一句。
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { swapActiveWorkoutExercise } from './sheets.jsx'
import { EXDB } from './lib/exercises.js'
import { DEF, useStore } from './store/useStore.js'
import { useUI } from './store/useUI.js'
import { LANGS, DERIVED_LOCALES } from './lib/i18n-core.js'

const clone = value => JSON.parse(JSON.stringify(value))
const ids = EXDB.slice(0, 3).map(exercise => exercise.id)
const mounted = []

function renderTop() {
  const sheet = useUI.getState().sheets.at(-1)
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  mounted.push(root)
  act(() => root.render(sheet.render(() => useUI.getState().closeSheet(sheet.id))))
  return host
}

function entry(id, done = false) {
  return {
    id,
    target: { mode: 'reps', sets: 1, reps: 5, weight: 40 },
    sets: [{ w: 40, r: 5, done }]
  }
}

function installActive() {
  const S = clone(DEF)
  // 可用动作清单来自当前场馆已启用器材关联的动作：把用例用到的三个动作都关联上。
  S.gymMaps = { v1: { v: 1, name: '二楼', basemap: { kind: 'none', w: 1000, h: 1400 }, items: [{ id: 'eq-1', label: '综合架', exIds: ids }] } }
  S.active = {
    id: 'swap-test', d: '2026-08-27', start: Date.now(), routineId: null,
    name: 'Swap test', bw: null, cur: 1,
    entries: [entry(ids[0]), entry(ids[0]), entry(ids[1])]
  }
  useStore.setState({ S, user: null })
}

// 打开替换用的选择器，搜一下这个动作，点一下就换。
function type(el, value) {
  Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(el, value)
  el.dispatchEvent(new Event('input', { bubbles: true }))
}
function pickIn(host, exercise) {
  act(() => type(host.querySelector('.searchf input'), exercise.n))
  act(() => host.querySelector(`.ep-ex-row[data-id="${exercise.id}"] .ep-ex-main`).click())
}
function submitSwap(index, exercise) {
  swapActiveWorkoutExercise(index)
  pickIn(renderTop(), exercise)
}
const confirmSwap = () => {
  const confirm = useUI.getState().sheets.at(-1)
  act(() => confirm.render(confirm.close).props.onConfirm())
}

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  vi.useFakeTimers()
  localStorage.clear()
  useUI.getState().stopRest()
  useUI.getState().stopWork()
  useUI.setState({ sheets: [], timer: null, work: null })
  installActive()
})

afterEach(() => {
  act(() => { mounted.splice(0).forEach(root => root.unmount()) })
})

describe('active exercise swap sheet flow', () => {
  it('invalidates a timed callback and replaces only the selected duplicate', () => {
    const callback = vi.fn()
    useUI.getState().startWork(5, 'Hold', callback)

    submitSwap(1, EXDB[2])
    vi.advanceTimersByTime(10_000)

    const active = useStore.getState().S.active
    expect(useUI.getState().work).toBeNull()
    expect(callback).not.toHaveBeenCalled()
    expect(active.entries.map(value => value.id)).toEqual([ids[0], ids[2], ids[1]])
    // 自由训练里没有计划可依：换进来的动作沿用这个位置原来的组数与次数。
    expect(active.entries[1].target).toMatchObject({ mode: 'reps', sets: 1, reps: 5 })
    expect(active.entries[0].sets).toEqual([{ w: 40, r: 5, done: false }])
    expect(active.entries[2].sets).toEqual([{ w: 40, r: 5, done: false }])
    expect(active.cur).toBe(1)
  })
})

// Discord, tharun_01: swapping an exercise while resting took the countdown and its Skip away
// until the next set. The rest is not the swap's business: it keeps running, pointing at its set.
describe('a rest running through a swap', () => {
  it('keeps running when the next exercise is replaced in place', () => {
    useUI.getState().startRest(90, 0, { forSet: 0 })
    submitSwap(1, EXDB[2])
    const rest = useUI.getState().timer
    expect(rest).not.toBeNull()
    expect(rest.ready).toBeFalsy()
    expect(rest.forIdx).toBe(0)
    expect(rest.forSet).toBe(0)
  })

  it('follows its set when the replacement is inserted before it', () => {
    const S = useStore.getState().S
    useStore.setState({ S: { ...S, active: { ...S.active, entries: [entry(ids[0], true), entry(ids[1], true), entry(ids[2])] } } })
    useUI.getState().startRest(90, 1, { forSet: 0 })
    submitSwap(0, EXDB[2])
    confirmSwap()
    expect(useStore.getState().S.active.entries.map(e => e.id)).toEqual([ids[0], ids[2], ids[1], ids[2]])
    const rest = useUI.getState().timer
    expect(rest).not.toBeNull()
    expect(rest.forIdx).toBe(2)
    expect(rest.forSet).toBe(0)
  })
})

// A slot of a routine kept out of progression (rehab, deload) stays out when it is swapped,
// whether the replacement takes its place or, beside logged sets, goes in after it.
describe('swapping an exercise kept out of progression', () => {
  const install = done => {
    const S = clone(DEF)
    S.gymMaps = { v1: { v: 1, name: '二楼', basemap: { kind: 'none', w: 1000, h: 1400 }, items: [{ id: 'eq-1', label: '综合架', exIds: ids }] } }
    S.routines = [{ id: 'rehab', name: 'Rehab', excludeFromProgression: true, ex: [] }]
    S.active = {
      id: 'swap-noprog', d: '2026-08-27', start: Date.now(), routineIds: ['rehab'], name: 'Rehab', bw: null, cur: 0,
      entries: [{ ...entry(ids[0], done), rid: 'rehab', noProg: true }],
    }
    useStore.setState({ S, user: null })
  }

  it('keeps it out when the replacement takes the slot', () => {
    install(false)
    submitSwap(0, EXDB[2])
    const [swapped] = useStore.getState().S.active.entries
    expect(swapped).toMatchObject({ id: ids[2], rid: 'rehab', noProg: true })
    expect(swapped.plan.kind).toBe('off')
  })

  it('keeps it out when the replacement goes in after logged sets', () => {
    install(true)
    submitSwap(0, EXDB[2])
    confirmSwap()
    const entries = useStore.getState().S.active.entries
    expect(entries.map(e => e.id)).toEqual([ids[0], ids[2]])
    expect(entries[1]).toMatchObject({ rid: 'rehab', noProg: true })
    expect(entries[1].plan.kind).toBe('off')
  })
})

describe('active exercise swap locale coverage', () => {
  const required = [
    'Swap exercise',
    'Swap exercise?',
    'Logged sets stay with the original exercise. Choose where the replacement belongs.',
    'Keep replacement in this group',
    'Insert after this group',
    'Logged sets stay with the original exercise. The replacement will be inserted afterward.'
  ]
  const packs = import.meta.glob('./locales/*.js', { eager: true, import: 'default' })

  it('defines every new prompt in all twelve locale packs', () => {
    // Minus English (the source language) and minus any derived locale, which transforms its
    // base language's pack at load time instead of shipping one.
    const packed = Object.keys(LANGS).filter(code => code !== 'en' && !DERIVED_LOCALES[code])
    expect(Object.keys(packs)).toHaveLength(packed.length)
    Object.entries(packs).forEach(([path, pack]) => {
      required.forEach(key => expect(pack, `${path} is missing ${key}`).toHaveProperty(key))
    })
  })
})

// QA 1.3.9: the swap borrowed the routine editor's words — "Add exercise" over the picker and
// "Add to routine" on the confirm — while it changes only today's session.
describe('swap wording', () => {
  it('titles the picker as a swap, and a logged slot asks before inserting the replacement after it', () => {
    const S = useStore.getState().S
    useStore.setState({ S: { ...S, active: { ...S.active, entries: [entry(ids[0], true), entry(ids[1])] } } })
    swapActiveWorkoutExercise(0)
    const host = renderTop()
    expect(host.querySelector('h3').textContent).toBe('Swap exercise')
    pickIn(host, EXDB[2])
    const confirm = useUI.getState().sheets.at(-1)
    const view = confirm.render(confirm.close)
    expect(view.props.title).toBe('Swap exercise?')
    expect(view.props.message).toBe('Logged sets stay with the original exercise. The replacement will be inserted afterward.')
    expect(view.props.confirmText).toBe('Continue')
    act(() => view.props.onConfirm())
    expect(useStore.getState().S.active.entries.map(e => e.id)).toEqual([ids[0], ids[2], ids[1]])
  })
})
