// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import EasyGymMap from './EasyGymMap.jsx'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { gymItemSheet } from '../components/GymMapSheets.jsx'
import { recordFromMap } from '../lib/easy-quick-record.js'
import { requestMapPick, takeMapPick, writeLastItem } from '../lib/easy-map-pick.js'

vi.mock('../components/GymMapSheets.jsx', () => ({ gymItemSheet: vi.fn(), gymImportSheet: vi.fn(), gymVenueSheet: vi.fn() }))
vi.mock('../lib/easy-quick-record.js', () => ({ recordFromMap: vi.fn() }))
// 动作行内部（点哪里触发主动作）由训练分片维护；这里只验证地图页交给它的属性与回调。
vi.mock('../components/EasyExerciseRow.jsx', () => ({
  default: ({ ex, actionIcon, actionLabel, added, onAction }) => React.createElement('button', {
    type: 'button', className: 'ep-ex-row', 'data-added': added || undefined, 'data-icon': actionIcon || 'plus',
    'aria-label': actionLabel, onClick: () => onAction(ex),
  }, ex.id),
}))
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const BENCH = '0025'   // 杠铃卧推
const PULL = '0150'    // 绳索高位下拉
const item = { id: 'eq-2', label: '坐姿推胸机', kind: 'machine', x: 150, y: 210, w: 120, h: 80, exIds: [] }
const venue = (items, extra = {}) => ({ name: '场馆', basemap: { kind: 'none' }, items, ...extra })
const setMaps = (gymMaps, over = {}) => useStore.setState({ S: { unit: 'kg', workouts: [], gymMaps, ...over } })
const render = (entry = '/') => {
  const container = document.createElement('div')
  const root = createRoot(container)
  act(() => root.render(<MemoryRouter initialEntries={[entry]}><EasyGymMap /></MemoryRouter>))
  return { container, root }
}
const settle = async () => { await act(async () => { await new Promise(r => setTimeout(r, 0)) }) }
const select = container => act(() => container.querySelector('svg [role="button"]').dispatchEvent(new MouseEvent('click', { bubbles: true })))
const detailOf = container => container.querySelector('.ep-gmap-sheet')
const button = (host, text) => [...host.querySelectorAll('button')].find(b => b.textContent === text)
const click = (host, text) => act(() => button(host, text).click())
const type = (input, value) => act(() => {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  setter.call(input, value)
  input.dispatchEvent(new Event('input', { bubbles: true }))
})
// 把刚打开的弹层渲染出来（地图页的测试里没有弹层宿主）。
const openTopSheet = () => {
  const sheet = useUI.getState().sheets.at(-1)
  const host = document.createElement('div')
  const root = createRoot(host)
  act(() => root.render(sheet.render(() => useUI.getState().closeSheet(sheet.id))))
  return { host, root }
}
const menuLabels = host => [...host.querySelectorAll('.menu-item .tt')].map(n => n.textContent)

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
  useUI.setState({ sheets: [] })
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => 390 })
})
afterEach(() => { takeMapPick(); writeLastItem(null, null); useUI.setState({ sheets: [] }) })

it('打开先看到地图：点器械选中并在地图上标出位置（坐标不变），详情逐个列出关联动作', () => {
  setMaps({ venue: venue([{ ...item, exIds: [BENCH, PULL] }]) })
  const { container, root } = render()
  // 地图在搜索上面。
  const card = container.querySelector('.ep-gymmap-card')
  expect(!!(card.compareDocumentPosition(container.querySelector('.searchf')) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true)
  select(container)
  expect(gymItemSheet).not.toHaveBeenCalled()
  expect(container.querySelector('svg [data-hit]').getAttribute('aria-label')).toBe(item.label)
  expect(container.querySelector('svg rect[aria-hidden]').getAttribute('x')).toBe('150')
  const detail = detailOf(container)
  expect(detail.querySelector('h2').textContent).toBe('坐姿推胸机')
  expect([...detail.querySelectorAll('.ep-ex-row')].map(r => r.textContent)).toEqual([BENCH, PULL])
  // 选中不等于开始训练：没有「一次开始全部」的按钮，使用态也没有编辑入口。
  expect(recordFromMap).not.toHaveBeenCalled()
  expect(detail.textContent).not.toContain('编辑')
  act(() => root.unmount())
})

it('记训练：只记用户点的那一个动作，不替用户全选', () => {
  setMaps({ venue: venue([{ ...item, exIds: [BENCH, PULL] }]) })
  const { container, root } = render()
  select(container)
  act(() => detailOf(container).querySelectorAll('.ep-ex-row')[1].click())
  expect(recordFromMap).toHaveBeenCalledTimes(1)
  expect(recordFromMap).toHaveBeenCalledWith([PULL], '坐姿推胸机')
  act(() => root.unmount())
})

it('没有关联动作时不出现记录入口，也不编造动作', () => {
  setMaps({ venue: venue([item]) })
  const { container, root } = render()
  select(container)
  expect(detailOf(container).querySelector('.ep-ex-row')).toBeNull()
  expect(detailOf(container).textContent).toContain('还没有关联动作')
  act(() => root.unmount())
})

it('编号、区域、备注只在有内容时显示', () => {
  setMaps({ venue: venue([item]) })
  let { container, root } = render()
  select(container)
  expect([...detailOf(container).querySelectorAll('p.small.dim')].map(p => p.textContent)).toEqual(['固定器械', '还没有关联动作。'])
  act(() => root.unmount())

  setMaps({ venue: venue([{ ...item, code: 'A09', zone: 'A', note: '座椅 4 档' }]) })
  ;({ container, root } = render())
  select(container)
  expect([...detailOf(container).querySelectorAll('p.small.dim')].map(p => p.textContent)).toEqual(['A09 · A 区 · 固定器械', '座椅 4 档', '还没有关联动作。'])
  act(() => root.unmount())
})

it('上次使用：详情给出最近一次训练与看记录入口', () => {
  const workout = {
    id: 'w1', d: '2026-01-05', name: 'w1', start: Date.parse('2026-01-05T10:00:00Z'), end: Date.parse('2026-01-05T11:00:00Z'),
    entries: [{ id: BENCH, target: { mode: 'reps' }, sets: [{ w: 60, r: 5, done: true }] }],
  }
  setMaps({ venue: venue([{ ...item, exIds: [BENCH] }]) }, { workouts: [workout] })
  const { container, root } = render()
  select(container)
  const detail = detailOf(container)
  expect(detail.textContent).toContain('上次使用')
  expect(detail.textContent).toContain('60 kg × 5')
  expect(detail.textContent).toContain('1月5日')
  expect(button(detail, '看记录')).toBeTruthy()
  act(() => root.unmount())
})

it('不可用：器械上的动作只给看记录，并给出替代动作', () => {
  setMaps({ venue: venue([{ ...item, off: true, exIds: [BENCH] }]) })
  const { container, root } = render()
  select(container)
  const detail = detailOf(container)
  expect(detail.querySelector('h2').textContent).toBe('坐姿推胸机（不可用）')
  const own = detail.querySelector('.ep-picker-list[aria-label="关联动作"] .ep-ex-row')
  expect(own.getAttribute('data-icon')).toBe('history')
  act(() => own.click())
  expect(recordFromMap).not.toHaveBeenCalled()
  const subs = detail.querySelectorAll('.ep-picker-list[aria-label="替代动作"] .ep-ex-row')
  expect(subs.length).toBeGreaterThan(0)
  act(() => subs[0].click())
  expect(recordFromMap).toHaveBeenCalledTimes(1)
  expect(recordFromMap.mock.calls[0][0]).toEqual([subs[0].textContent])
  act(() => root.unmount())
})

it('搜索：结果合并成搜索状态（计数 + 可点选定位），不再另起一份列表', () => {
  setMaps({ venue: venue([{ ...item, label: '胸托划船机' }, { ...item, id: 'eq-3', label: '坐姿推胸机', x: 400 }]) })
  const { container, root } = render()
  type(container.querySelector('.searchf input'), '划船')
  expect(container.querySelector('[role="status"]').textContent).toContain('符合条件的器械 1 台')
  expect(container.querySelectorAll('.lrow')).toHaveLength(0)
  const chips = container.querySelectorAll('[aria-label="搜索结果"] .chip')
  expect([...chips].map(c => c.textContent)).toEqual(['胸托划船机'])
  act(() => chips[0].click())
  expect(detailOf(container).querySelector('h2').textContent).toBe('胸托划船机')
  act(() => root.unmount())
})

it('多场馆切换只在有多个场馆时出现', () => {
  setMaps({ venue: venue([item]) })
  let { container, root } = render()
  expect(container.querySelector('.ep-gymmap-venues')).toBeNull()
  act(() => root.unmount())

  setMaps({ venue: venue([item]), other: venue([item], { name: '分馆' }) })
  ;({ container, root } = render())
  expect([...container.querySelectorAll('.ep-gymmap-venues .chip')].map(c => c.textContent)).toEqual(['场馆', '分馆'])
  act(() => root.unmount())
})

it('使用态不出现编辑与管理按钮，缩放只有一组；进了地图编辑模式才有', () => {
  setMaps({ venue: venue([item]) })
  const { container, root } = render()
  expect(container.querySelector('.sp-nav-actions').textContent).toBe('编辑地图场馆管理')
  for (const text of ['导入地图', '导出或分享', '上传底图', '更换底图', '添加器械', '场馆改名', '新建场馆', '删除场馆']) {
    expect(container.textContent).not.toContain(text)
  }
  expect(container.querySelectorAll('[aria-label="缩小"]')).toHaveLength(1)
  expect(container.querySelectorAll('[aria-label="放大"]')).toHaveLength(1)
  expect([...container.querySelectorAll('button')].filter(b => b.textContent === '适应宽度')).toHaveLength(1)

  click(container, '编辑地图')
  expect(container.querySelector('.sp-nav-actions').textContent).toBe('完成编辑')
  expect(container.querySelector('.searchf')).toBeNull()
  expect(button(container, '添加器械')).toBeTruthy()
  expect(button(container, '上传底图')).toBeTruthy()
  // 编辑模式里点器械（键盘同理）打开器械编辑。
  act(() => container.querySelector('svg [role="button"]').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })))
  expect(gymItemSheet).toHaveBeenCalledWith({ mapId: 'venue', itemId: 'eq-2' })

  click(container, '完成编辑')
  expect(container.querySelector('.sp-nav-actions').textContent).toBe('编辑地图场馆管理')
  expect(container.querySelector('.searchf')).toBeTruthy()
  act(() => root.unmount())
})

it('场馆管理：入口打开后才有导入、导出或分享、改名、新建、删除', () => {
  setMaps({ venue: venue([item]) })
  const { container, root } = render()
  click(container, '场馆管理')
  const sheet = openTopSheet()
  expect(sheet.host.querySelector('h3').textContent).toBe('场馆管理')
  expect(menuLabels(sheet.host)).toEqual(['导入地图', '导出或分享', '场馆改名', '新建场馆', '删除场馆'])
  act(() => sheet.root.unmount())
  act(() => root.unmount())
})

it('有竖版布局的场馆：打开先看到地图，搜索在地图下面；进编辑模式后平面图按容器宽度换算', () => {
  const ids = ['eq-09', 'eq-08', 'eq-07', 'eq-12', 'eq-03d', 'eq-13', 'eq-14', 'eq-15', 'eq-17', 'eq-21']
  setMaps({ venue: venue(ids.map((id, i) => ({ id, label: `器械${i}`, kind: 'machine', x: i * 10, y: 0, w: 40, h: 40, exIds: [] }))) })
  const { container, root } = render()
  const card = container.querySelector('.ep-gmap-card')
  expect(card).toBeTruthy()
  expect(!!(card.compareDocumentPosition(container.querySelector('.searchf')) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true)
  expect(container.querySelectorAll('[aria-label="缩小"]')).toHaveLength(1)
  expect(container.querySelectorAll('[aria-label="放大"]')).toHaveLength(1)

  click(container, '编辑地图')
  // 平面图挂上之后才量得到宽度：热区不小于 44px，器械名写在图上。
  const hot = container.querySelector('.ep-gymmap-hot')
  expect(Number(hot.getAttribute('width'))).toBeGreaterThanOrEqual(44 / 0.39 - 0.01)
  expect(container.querySelectorAll('.ep-gymmap-label').length).toBeGreaterThan(0)
  act(() => root.unmount())
})

it('没有地图：只给一个「导入场馆地图」入口，没有常驻提示', () => {
  setMaps({})
  const { container, root } = render()
  expect([...container.querySelectorAll('.btn')].map(b => b.textContent)).toEqual(['导入场馆地图'])
  expect(container.querySelector('.sect')).toBeNull()
  expect(container.textContent).not.toContain('把场馆装进来')
  click(container, '导入场馆地图')
  const sheet = openTopSheet()
  expect(menuLabels(sheet.host)).toEqual(['载入原有场馆（二楼健身房）', '导入 JSON 文件', '新建空白场馆'])
  act(() => sheet.root.unmount())
  act(() => root.unmount())
})

it('从添加动作进来：点器械只列它能做的动作，添加后标记已添加', async () => {
  const onPick = vi.fn(() => true)
  requestMapPick({ title: '添加到今日训练', backTo: '/training', onPick })
  setMaps({ venue: venue([
    { ...item, exIds: ['0027'] },
    { ...item, id: 'eq-3', label: '高位下拉', x: 400, exIds: [] },
  ]) })
  const { container, root } = render('/gym-map?pick=1')
  await settle()
  expect(container.querySelector('.sp-title').textContent).toBe('添加到今日训练')
  // 选动作时没有编辑与场馆入口，只有「完成」。
  expect(container.querySelector('.sp-nav-actions').textContent).toBe('完成')
  select(container)
  const detail = detailOf(container)
  const rows = detail.querySelectorAll('.ep-ex-row')
  expect(rows).toHaveLength(1)                      // 只列这台器械关联的动作
  expect(rows[0].getAttribute('aria-label')).toMatch(/^添加「/)
  expect(recordFromMap).not.toHaveBeenCalled()
  act(() => rows[0].click())
  expect(onPick).toHaveBeenCalledWith('0027')
  expect(detail.querySelector('.ep-ex-row').hasAttribute('data-added')).toBe(true)
  act(() => root.unmount())
})

it('选动作时先选中上一次用的那台器械', async () => {
  const onPick = vi.fn(() => true)
  requestMapPick({ title: '添加到今日训练', backTo: '/training', onPick })
  writeLastItem('venue', 'eq-3')
  setMaps({ venue: venue([item, { ...item, id: 'eq-3', label: '高位下拉', x: 400 }]) })
  const { container, root } = render('/gym-map?pick=1')
  await settle()
  expect(detailOf(container).textContent).toContain('高位下拉')
  act(() => root.unmount())
})

it('没有请求时（刷新之后）就是普通地图：不会把动作加到不存在的地方', async () => {
  setMaps({ venue: venue([{ ...item, exIds: ['0027'] }]) })
  const { container, root } = render('/gym-map?pick=1')
  await settle()
  expect(container.querySelector('.sp-title').textContent).toBe('器械地图')
  expect(container.querySelector('.sp-nav-actions').textContent).toBe('编辑地图场馆管理')
  act(() => root.unmount())
})
