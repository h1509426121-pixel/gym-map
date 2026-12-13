// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Library from './Library.jsx'
import { EXDB } from '../lib/exercises.js'
import { cleanExerciseName } from '../lib/exercise-name-clean.js'
import { ownCasedNameLang, EXERCISE_NAME_LANGS, _setLangState } from '../lib/i18n-core.js'

// 动作库：和「添加动作」弹窗同一份清单（地图关联、练过、计划里、自己建的动作），按主要肌群分组；
// 底座那五千多个用不上的动作不在这里出现。

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const mocks = vi.hoisted(() => {
  const state = { S: null }
  state.snapshot = () => ({ S: state.S, user: null, update: mut => { const next = structuredClone(state.S); mut(next); state.S = next } })
  return state
})
vi.mock('../store/useStore.js', () => {
  const useStore = selector => selector ? selector(mocks.snapshot()) : mocks.snapshot()
  useStore.getState = mocks.snapshot
  return { useStore }
})
vi.mock('react-router-dom', () => ({ useNavigate: () => () => {} }))
vi.mock('../sheets.jsx', () => ({ exerciseDetailSheet: vi.fn(), addToRoutineSheet: vi.fn(), customExSheet: vi.fn() }))

const mounted = []
function render() {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  mounted.push(root)
  act(() => root.render(<Library />))
  return host
}
const names = host => [...host.querySelectorAll('.ep-ex-name')].map(el => el.textContent)
const search = (host, text) => {
  const input = host.querySelector('.ep-picker-search input')
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  act(() => { setter.call(input, text); input.dispatchEvent(new Event('input', { bubbles: true })) })
}

beforeEach(() => {
  mocks.S = { unit: 'kg', lang: 'en', routines: [], workouts: [], customEx: [], favEx: [], exWeights: {}, gymMaps: {} }
  document.body.innerHTML = ''
})
afterEach(() => { act(() => { mounted.splice(0).forEach(root => root.unmount()) }) })

describe('动作库的清单', () => {
  it('没有历史、计划、地图与自建动作时是空的，不铺开那五千多个动作', () => {
    const host = render()
    expect(names(host)).toEqual([])
    expect(host.textContent).toContain('还没有动作')
    expect(EXDB.length).toBeGreaterThan(5000)
  })

  it('只列用得上的动作：收藏、练过、计划里、地图关联与自己建的', () => {
    const fav = EXDB[6], used = EXDB[40], planned = EXDB[41], mapped = EXDB[42]
    mocks.S.favEx = [fav.id]
    mocks.S.workouts = [{ id: 'w1', d: '2026-12-10', entries: [{ id: used.id, sets: [] }] }]
    mocks.S.routines = [{ id: 'r1', name: '推', ex: [{ id: planned.id }] }]
    mocks.S.gymMaps = { v: { v: 1, name: '场馆', basemap: { kind: 'none', w: 10, h: 10 }, items: [{ id: 'i1', label: '器械', exIds: [mapped.id] }] } }
    mocks.S.customEx = [{ id: 'own-1', n: 'my own move', custom: true, bp: 'chest', eq: 'dumbbell' }]
    const host = render()
    const ids = [...host.querySelectorAll('.ep-ex-row .ep-icon-btn')].map(b => b.getAttribute('aria-label'))
    expect(ids).toHaveLength(5)
    expect(names(host)).toContain('my own move')
    for (const ex of [fav, used, planned, mapped]) expect(names(host)).toContain(cleanExerciseName(ex.n))
  })

  it('按主要肌群分组', () => {
    const chest = EXDB.filter(e => e.bp === 'chest').slice(0, 2)
    const back = [EXDB.find(e => e.id === '0027')]   // 杠铃俯身划船：背阔肌 / 上背部
    mocks.S.favEx = [...chest, ...back].map(e => e.id)
    const host = render()
    const groups = [...host.querySelectorAll('section[aria-label]')].map(s => s.getAttribute('aria-label'))
    expect(groups).toContain('胸大肌')
    expect(groups).toContain('背阔肌 / 上背部')
    expect(host.querySelector('section[aria-label="胸大肌"]').querySelectorAll('.ep-ex-row')).toHaveLength(2)
  })

  it('搜索只在这份清单里搜，搜不到时说明', () => {
    const used = EXDB[40]
    mocks.S.workouts = [{ id: 'w1', d: '2026-12-10', entries: [{ id: used.id, sets: [] }] }]
    const host = render()
    search(host, used.n)
    expect(names(host)).toEqual([cleanExerciseName(used.n)])
    expect(host.querySelector('.ep-subhead-summary').textContent).toContain('的搜索结果')
    search(host, 'zzz-not-a-move')
    expect(names(host)).toEqual([])
    expect(host.textContent).toContain('没有匹配的动作')
  })

  it('用统一的二级页面头部：返回键、居中标题、数量说明；新建动作在底部', () => {
    mocks.S.favEx = [EXDB[6].id]
    const host = render()
    expect(host.querySelector('.ep-subhead-title').textContent).toBe('动作库')
    expect(host.querySelector('.ep-back')?.getAttribute('data-back')).toBe('/training')
    expect(host.querySelector('.ep-subhead-summary').textContent).toContain('1')
    expect([...host.querySelectorAll('button')].some(b => b.textContent.includes('新建动作'))).toBe(true)
    // 没有筛选面板与分类标签
    expect(host.querySelector('.ep-chip')).toBeNull()
    expect(host.querySelectorAll('.ep-picker-search button')).toHaveLength(0)
  })
})

// #290 去掉了译名的逐词首字母大写；只有德语等自己的大小写规则保留。
describe('动作名在各种语言下的大小写', () => {
  const packs = import.meta.glob('../exercise-names/*.js', { eager: true, import: 'default' })
  afterEach(() => _setLangState('en', {}, null, null))

  for (const lang of EXERCISE_NAME_LANGS) {
    it(`${lang}：译名按该语言自己的大小写规则显示`, () => {
      const pack = packs[`../exercise-names/${lang}.js`]
      _setLangState(lang, {}, null, pack)
      // 收藏它们，好让它们出现在清单里。
      mocks.S.favEx = Object.keys(pack).slice(0, 3)
      const rows = [...render().querySelectorAll('.ep-ex-name')]
      expect(rows.length).toBeGreaterThan(0)
      const translated = rows.filter(el => Object.values(pack).some(n => el.textContent.toLocaleLowerCase(lang).startsWith(n.toLocaleLowerCase(lang))))
      expect(translated.length, lang).toBeGreaterThan(0)
      for (const el of translated) expect(el.classList.contains('capitalize'), `${lang}: ${el.textContent}`).toBe(!ownCasedNameLang(lang))
    })
  }
})
