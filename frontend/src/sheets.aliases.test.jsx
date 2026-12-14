// @vitest-environment happy-dom
// Other names an exercise is found by. 动作详情里不再有「添加别名」的入口：已有的别名照旧显示、
// 照旧参与搜索，也照旧可以选择用哪个名字显示；自建动作的编辑表单里仍可填写。
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { DEF, useStore } from './store/useStore.js'
import { useUI } from './store/useUI.js'
import { bindUI } from './components/ui.jsx'
import { customExSheet, exerciseDetailSheet } from './sheets.jsx'
import { CATALOGUE, registerCustom, searchExercises } from './lib/exercises.js'
import { registerExerciseAliases } from './lib/exercise-aliases.js'
import { _setLangState } from './lib/i18n-core.js'

bindUI(useUI)
let root, host
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  useStore.setState({ S: structuredClone(DEF), user: null, config: null })
  useUI.setState({ sheets: [], toastMsg: '' })
  registerCustom([]); registerExerciseAliases({}); _setLangState('en', null, null, null)
  host = document.createElement('div'); document.body.append(host); root = createRoot(host)
})
afterEach(() => { act(() => root.unmount()); host.remove(); registerCustom([]); registerExerciseAliases({}) })
const render = () => act(() => root.render(useUI.getState().sheets.at(-1).render(() => {})))
const type = (el, value) => act(() => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, value)
  el.dispatchEvent(new Event('input', { bubbles: true }))
})
const field = () => host.querySelector('input[aria-describedby]')
const click = text => act(() => [...host.querySelectorAll('button')].find(b => b.textContent.trim() === text).click())

const link = () => host.querySelector('.exalias-link')
const openNames = () => act(() => link().click())
const withAliases = (ex, names) => {
  useStore.setState(s => ({ S: { ...s.S, exAliases: { [ex.id]: names } } }))
  registerExerciseAliases({ [ex.id]: names })
}

it('the detail sheet offers no way to add a name; existing aliases show and still answer a search', () => {
  const ex = CATALOGUE.find(e => e.id === '1162')
  withAliases(ex, ['OHP', 'Military press'])
  exerciseDetailSheet(ex); render()
  expect(field()).toBeNull()
  expect(link()).toBeNull()
  expect(host.textContent).not.toContain('Add another name')
  expect(host.textContent).toContain('Also called OHP, Military press')
  // 已有别名继续参与搜索。
  expect(searchExercises([ex], 'Military press')).toEqual([ex])
})

it('a detail sheet without aliases says nothing about names', () => {
  exerciseDetailSheet(CATALOGUE.find(e => e.id === '1162')); render()
  expect(field()).toBeNull()
  expect(link()).toBeNull()
  expect(host.textContent).not.toContain('Add another name')
  expect(host.querySelector('[aria-label="Shown as"]')).toBeNull()
})

it('picks which name the exercise is shown by, and back to its own (#903)', () => {
  const ex = CATALOGUE.find(e => e.id === '1162')
  withAliases(ex, ['OHP', 'Military press'])
  exerciseDetailSheet(ex); render()
  const chips = () => [...host.querySelectorAll('[aria-label="Shown as"] button')]
  expect(chips().map(b => b.textContent)).toEqual([ex.n, 'OHP', 'Military press'])
  expect(chips()[0].getAttribute('aria-pressed')).toBe('true')
  click('OHP')
  expect(useStore.getState().S.exShownName[ex.id]).toBe('OHP')
  expect(chips()[1].getAttribute('aria-pressed')).toBe('true')
  click(ex.n)
  expect(useStore.getState().S.exShownName[ex.id]).toBeNull()
})

it('edits custom aliases and preserves its media, name and identity', () => {
  const ex = { id: 'c1', n: 'My press', bp: 'shoulders', eq: 'barbell', custom: true, aliases: ['Old name'], url: 'https://example.com/demo' }
  useStore.setState(s => ({ S: { ...s.S, customEx: [ex] } })); registerCustom([ex])
  customExSheet(ex); render()
  expect(field()).toBeNull()
  expect(link().textContent.trim()).toBe('Also called Old name')
  openNames()
  expect(field().value).toBe('Old name')
  type(field(), 'Viking lift'); click('Save')
  const saved = useStore.getState().S.customEx[0]
  expect(saved).toMatchObject({ id: ex.id, n: ex.n, url: ex.url, aliases: ['Viking lift'] })
  expect(searchExercises([saved], 'Viking lift')).toEqual([saved])
})

it('a custom exercise saved without opening the field keeps the names it had', () => {
  const ex = { id: 'c1', n: 'My press', bp: 'shoulders', eq: 'barbell', custom: true, aliases: ['Old name'] }
  useStore.setState(s => ({ S: { ...s.S, customEx: [ex] } })); registerCustom([ex])
  customExSheet(ex); render()
  click('Save')
  expect(useStore.getState().S.customEx[0].aliases).toEqual(['Old name'])
})
