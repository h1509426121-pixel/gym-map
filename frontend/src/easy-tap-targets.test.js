// Easy Pro 的触控热区补齐（easy.css 最后一段）：分段选项、.btn.xs 与「?」按钮的看不见热区
// 补到 44px，可见尺寸不变。真实的点按范围由浏览器实测（elementFromPoint）验收，这里只守住规则本身。
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const css = readFileSync(fileURLToPath(new URL('./easy.css', import.meta.url)), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
// 一条规则的声明；`own` 为真时只认自己单独成行的规则（不匹配选择器列表里的那一条）。
const block = (sel, own = false) => css.match(new RegExp((own ? '\\}\\s*\\n' : '') + sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*\\{([^}]*)\\}'))?.[1] || ''

describe('Easy Pro 的触控热区', () => {
  it('分段选项与 .btn.xs 的热区是 44px 高、以控件为中心', () => {
    const rule = block('.seg button::before,\n.btn.xs::before')
    expect(rule).toMatch(/top:\s*50%/)
    expect(rule).toMatch(/bottom:\s*auto/)
    expect(rule).toMatch(/height:\s*var\(--ep-tap\)/)
    expect(rule).toMatch(/transform:\s*translateY\(-50%\)/)
  })

  it('.btn.xs 原来没有热区：给它一个只长高的', () => {
    expect(block('.btn.xs', true)).toMatch(/position:\s*relative/)
    const rule = block('.btn.xs::before', true)
    expect(rule).toMatch(/content:\s*''/)
    expect(rule).toMatch(/position:\s*absolute/)
    expect(rule).toMatch(/left:\s*0/)
    expect(rule).toMatch(/right:\s*0/)
  })

  it('「?」按钮的热区是 44×44', () => {
    const rule = block('.helpbtn::before', true)
    expect(rule).toMatch(/width:\s*var\(--ep-tap\)/)
    expect(rule).toMatch(/height:\s*var\(--ep-tap\)/)
    expect(rule).toMatch(/transform:\s*translate\(-50%,\s*-50%\)/)
  })

  it('热区不画任何东西；滚动标签条里的标签只补高度', () => {
    const start = css.indexOf('.seg button::before')
    const layer = css.slice(start, css.indexOf('@supports', start))
    const chipsAt = layer.indexOf('.chips .chip')
    // 看不见的热区（分段选项、.btn.xs、「?」按钮）：不画任何东西，也不改可见尺寸。
    expect(layer.slice(0, chipsAt === -1 ? layer.length : chipsAt)).not.toMatch(/background|border|padding|font-size|box-shadow|outline/)
    // 标签（.chip）：上游把滚动标签条里的纵向热区裁成 0，2026-12-13 起直接做成 44px 高
    // （可见尺寸跟着变）；这一段里只给它补高度，不画任何东西。
    const chip = block('.chips .chip,\n.chips-row .chip')
    expect(chip).toMatch(/min-height:\s*var\(--ep-tap\)/)
    expect(chip).not.toMatch(/background|border|padding|font-size|box-shadow|outline/)
  })
})
