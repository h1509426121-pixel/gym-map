import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

// Full QA 146: with the Community button the Library header held three buttons in a row that could
// not wrap. Easy Pro 的动作库页头现在只有统一二级页面的一个操作（components/EasySubHead.jsx），
// 那一排按钮连同它的换行样式一起没有了（产品指令 §8 / §18）。
describe('the Library header', () => {
  const jsx = readFileSync(resolve(process.cwd(), 'src/views/Library.jsx'), 'utf8')
  it('uses the shared second-level head instead of its own button row', () => {
    expect(jsx).toContain("import EasySubHead from '../components/EasySubHead.jsx'")
    expect(jsx).not.toContain('lib-hdr-btns')
  })
})
