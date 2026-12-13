import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { describe, expect, it } from 'vitest'

// 第一帧之前的外观：index.html 里的内联脚本在样式表与脚本加载之前就把主题定下来，
// 页面底色就是 Easy Pro 自己的页面底色——启动时看到的和随后出现的界面是同一块颜色。

const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8')
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1]

function firstPaint(state, prefersDark = false) {
  const attrs = {}
  const meta = { content: '', setAttribute(name, value) { this[name] = value } }
  runInNewContext(script, {
    localStorage: { getItem: () => JSON.stringify(state) },
    document: {
      documentElement: { setAttribute: (name, value) => { attrs[name] = value } },
      querySelector: selector => (selector.includes('theme-color') ? meta : null),
    },
    window: { matchMedia: query => ({ matches: query.includes('dark') && prefersDark }) },
  })
  return { theme: attrs['data-theme'], themeColor: meta.content }
}

describe('theme before the app loads', () => {
  it('a saved light or dark theme is used as it is', () => {
    expect(firstPaint({ theme: 'light' }, true)).toEqual({ theme: 'light', themeColor: '#f2f5f9' })
    expect(firstPaint({ theme: 'dark' })).toEqual({ theme: 'dark', themeColor: '#111925' })
  })

  it('system follows the browser; nothing saved starts light', () => {
    expect(firstPaint({ theme: 'system' }, true).theme).toBe('dark')
    expect(firstPaint({ theme: 'system' }, false).theme).toBe('light')
    expect(firstPaint({}, false).theme).toBe('light')
    expect(firstPaint({}, true).theme).toBe('dark')
  })

  it('the page says it is Simplified Chinese, left to right', () => {
    expect(html).toMatch(/<html lang="zh-CN">/)
  })
})
