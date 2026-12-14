// @vitest-environment happy-dom
// 动作库（管理入口）与「添加动作」弹窗共用一套搜索、筛选、排序与列表（lib/easy-exercise-list.js）；
// 完整动作库只在这里出现，用来给可用动作清单补充动作（关联到器材、设为手动保留）。
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Library from './Library.jsx'
import { EXDB } from '../lib/exercises.js'
import { ownCasedNameLang, EXERCISE_NAME_LANGS, _setLangState } from '../lib/i18n-core.js'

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
vi.mock('../sheets.jsx', () => ({ exerciseDetailSheet: vi.fn(), addToRoutineSheet: vi.fn(), customExSheet: vi.fn(), menuSheet: vi.fn() }))
vi.mock('../components/GymMapSheets.jsx', () => ({ exerciseGearSheet: vi.fn() }))
// 页头只在带动作媒体的构建里说「带动画」；Easy Pro 的构建不带（lib/easy-defaults.js，见 Library.easy.test.jsx）。
vi.mock('../lib/easy-defaults.js', () => ({ EASY_EXERCISE_MEDIA: true }))

const mounted = []
function render() {
  window.location.hash = '#/library'   // the page reads its route from the address (components/SpNav.jsx)
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  mounted.push(root)
  act(() => root.render(<Library />))
  return host
}
const names = host => [...host.querySelectorAll('.ep-ex-name')].map(el => el.textContent)
const search = (host, text) => {
  const input = host.querySelector('.searchf input')
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  act(() => { setter.call(input, text); input.dispatchEvent(new Event('input', { bubbles: true })) })
}

beforeEach(() => {
  mocks.S = { unit: 'kg', lang: 'en', routines: [], workouts: [], customEx: [], exWeights: {}, equipProfiles: [], activeEquipId: null, equipFilterOn: false, favEx: [], gymMaps: {}, exKeep: {} }
  document.body.innerHTML = ''
})
afterEach(() => { act(() => { mounted.splice(0).forEach(root => root.unmount()) }) })

describe('动作库的排序', () => {
  it('收藏或已在模板里的动作排在没练过的前面，其余顺序是确定的', () => {
    const plain = names(render())
    act(() => { mounted.splice(0).forEach(root => root.unmount()) })
    const fav = [plain[6], plain[2]]
    mocks.S.favEx = fav.map(n => EXDB.find(e => e.n === n).id)
    const first = names(render())
    expect(new Set(first.slice(0, 2))).toEqual(new Set(fav))
    expect(new Set(first.slice(2))).toEqual(new Set(plain.filter(n => !fav.includes(n))))
    // 同一份状态再渲染一次，顺序不变（不随机推荐）。
    act(() => { mounted.splice(0).forEach(root => root.unmount()) })
    expect(names(render())).toEqual(first)
  })

  it('最近练过的排在最前面', () => {
    const today = new Date().toISOString().slice(0, 10)
    const used = EXDB[40]
    mocks.S.workouts = [{ id: 'w1', d: today, entries: [{ id: used.id, sets: [] }] }]
    expect(names(render())[0]).toBe(used.n)
  })
})

describe('动作库的头部与筛选', () => {
  it('用统一的二级页面头部：返回键、居中标题、数量说明', () => {
    const host = render()
    expect(host.querySelector('.sp-title').textContent).toBe('Exercises')
    expect(host.querySelector('.sp-back')?.getAttribute('data-back')).toBe('/training')
    expect(host.querySelector('.sp-summary')).not.toBeNull()
  })

  it('部位筛选只留该部位，不会把别处的动作拉进来', () => {
    const chest = EXDB.filter(e => e.bp === 'chest')
    const legs = EXDB.find(e => e.bp !== 'chest')
    mocks.S.favEx = [chest[4].id, legs.id]
    const host = render()
    const chip = [...host.querySelectorAll('.chips .chip')].find(b => b.textContent === 'chest')
    act(() => chip.click())
    const shown = names(host)
    expect(shown[0]).toBe(chest[4].n)
    expect(shown).not.toContain(legs.n)
  })

  it('筛选面板可以多选器械，按钮上显示选了几项', async () => {
    const { useUI } = await import('../store/useUI.js')
    useUI.setState({ sheets: [] })
    const host = render()
    act(() => { host.querySelector('.row > .btn').click() })
    const sheet = useUI.getState().sheets.at(-1)
    const sh = document.createElement('div'); document.body.appendChild(sh)
    const root = createRoot(sh); mounted.push(root)
    act(() => root.render(sheet.render(() => {})))
    const chip = text => [...sh.querySelectorAll('.chip')].find(b => b.textContent.trim() === text)
    act(() => { chip('dumbbell').click() })
    act(() => { chip('cable').click() })
    expect(chip('dumbbell').getAttribute('aria-pressed')).toBe('true')
    expect(chip('cable').getAttribute('aria-pressed')).toBe('true')
    expect(host.querySelector('.row > .btn').textContent).toContain('2')
    // 第二行是「主要肌群 · 器械 · 在不在可用清单」，器械是第二段。
    const eqs = new Set([...host.querySelectorAll('.ep-ex-sub')].map(x => x.textContent.split(' · ')[1]))
    expect([...eqs].sort()).toEqual(['cable', 'dumbbell'])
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
      // 收藏它们，好让它们出现在第一页：不全的语言包未必覆盖前几行。
      mocks.S.favEx = Object.keys(pack).slice(0, 3)
      const rows = [...render().querySelectorAll('.ep-ex-name')]
      expect(rows.length).toBeGreaterThan(0)
      const translated = rows.filter(el => Object.values(pack).some(n => el.textContent.toLocaleLowerCase(lang).startsWith(n.toLocaleLowerCase(lang))))
      expect(translated.length, lang).toBeGreaterThan(0)
      for (const el of translated) expect(el.classList.contains('capitalize'), `${lang}: ${el.textContent}`).toBe(!ownCasedNameLang(lang))
    })
  }
})

describe('动作库页头的数量', () => {
  const sub = host => host.querySelector('.sp-summary').textContent
  const own = n => Array.from({ length: n }, (_, i) => ({ id: 'c' + i, n: 'my move ' + i, bp: 'chest', eq: '', custom: true }))
  afterEach(() => _setLangState('en', {}, null, null))

  it('没有自建动作时只说动作库的数量', () => {
    expect(sub(render())).toBe(`${EXDB.length} exercises with animations`)
  })

  it('自建动作计入总数', () => {
    mocks.S.customEx = own(5)
    expect(sub(render())).toBe(`${EXDB.length} animated exercises + 5 of your own`)
  })

  it('用语言自己的复数形式（俄语：1 своё、2 своих、5 своих）', async () => {
    const { default: ru } = await import('../locales/ru.js')
    _setLangState('ru', ru, null, null)
    const forms = ru['{1} animated exercises + {0} of your own']
    expect(typeof forms).toBe('object')
    mocks.S.customEx = own(1)
    const one = sub(render())
    act(() => { mounted.splice(0).forEach(root => root.unmount()) })
    mocks.S.customEx = own(5)
    const five = sub(render())
    expect(one).toContain(String(EXDB.length))
    expect(five).toBe(forms.many.replace('{0}', '5').replace('{1}', String(EXDB.length)))
    expect(one).not.toBe(five.replace('5', '1'))
  })
})

describe('相近的动作', () => {
  const label = host => host.querySelector('.similar-label')?.textContent || null

  it('没有精确结果时给相近的，而不是一句「没有匹配」', () => {
    const host = render()
    search(host, 'dumbbell curl qwxz')
    expect(label(host)).toBe('No exact match. These come close:')
    expect(names(host).slice(0, 5).some(n => /dumbbell.*curl/.test(n))).toBe(true)
  })

  it('结果少时把相近的列在下面，不重复已列出的结果', () => {
    const host = render()
    search(host, 'face pull')
    expect(label(host)).toBe('Similar exercises')
    const all = names(host)
    expect(new Set(all).size).toBe(all.length)
  })
})

describe('完整动作库不按器械类型过滤', () => {
  const homeOnlyDumbbells = () => {
    mocks.S.equipProfiles = [{ id: 'home', name: 'Home', equipment: ['dumbbell'], accV: 1 }]
    mocks.S.activeEquipId = 'home'
    mocks.S.equipFilterOn = true
  }

  it('管理入口列的是完整动作库：器械类型不匹配的动作也在，也不再提示「不在当前场馆」', () => {
    homeOnlyDumbbells()
    const host = render()
    search(host, 'bench press')
    const subs = [...host.querySelectorAll('.ep-ex-sub')].map(x => x.textContent)
    expect(subs.some(s => /barbell/.test(s))).toBe(true)
    expect([...host.querySelectorAll('p.small.dim')].map(el => el.textContent).join(' | ')).not.toMatch(/不在当前场馆/)
  })
})

describe('管理入口：给可用动作清单补充动作', () => {
  const LINKED = EXDB[0].id
  const FREE = EXDB[1].id
  const nameOf = id => EXDB.find(e => e.id === id).n
  const venue = { v1: { v: 1, name: '二楼', basemap: { kind: 'none', w: 1000, h: 1400 }, items: [{ id: 'eq-1', label: '卧推架', exIds: [LINKED] }] } }
  const open = over => {
    mocks.S = { unit: 'kg', lang: 'en', routines: [], workouts: [], customEx: [], exWeights: {}, equipProfiles: [], activeEquipId: null, equipFilterOn: false, favEx: [], gymMaps: venue, exKeep: {}, ...over }
    return render()
  }
  const rowOf = (host, id) => host.querySelector(`.ep-ex-row[data-id="${id}"]`)
  const manage = (host, id) => act(() => rowOf(host, id).querySelector('.ep-icon-btn').click())

  it('列完整动作库，并标出每个动作在不在可用清单里', () => {
    const host = open()
    search(host, nameOf(LINKED))
    expect(rowOf(host, LINKED).textContent).toContain('已关联器材')
    search(host, nameOf(FREE))
    expect(rowOf(host, FREE).textContent).toContain('不在可用清单')
    // 第一个标签是「全部」，没有「常用」。
    const chips = [...render().querySelectorAll('.chips .chip')].map(b => b.textContent.trim())
    expect(chips[0]).toBe('全部')
    expect(chips).not.toContain('常用')
  })

  it('手动保留：菜单里设为保留，再点一次取消', async () => {
    const { menuSheet } = await import('../sheets.jsx')
    let host = open()
    search(host, nameOf(FREE))
    manage(host, FREE)
    let items = menuSheet.mock.calls.at(-1)[0].items
    expect(items.map(i => i.label)).toEqual(['关联到器材…', '设为手动保留', expect.stringContaining('Add'), '查看详情'])
    act(() => items[1].onClick())
    expect(mocks.S.exKeep[FREE]).toBe(true)
    act(() => { mounted.splice(0).forEach(root => root.unmount()) })
    host = open({ exKeep: { [FREE]: true } })
    search(host, nameOf(FREE))
    expect(rowOf(host, FREE).textContent).toContain('已手动保留')
    manage(host, FREE)
    items = menuSheet.mock.calls.at(-1)[0].items
    expect(items[1].label).toBe('取消手动保留')
    act(() => items[1].onClick())
    expect(mocks.S.exKeep[FREE]).toBeUndefined()
  })

  it('关联到器材：打开当前场馆的器材列表', async () => {
    const { menuSheet } = await import('../sheets.jsx')
    const { exerciseGearSheet } = await import('../components/GymMapSheets.jsx')
    const host = open()
    search(host, nameOf(LINKED))
    manage(host, LINKED)
    act(() => menuSheet.mock.calls.at(-1)[0].items[0].onClick())
    expect(exerciseGearSheet).toHaveBeenCalledWith({ exId: LINKED })
  })
})
