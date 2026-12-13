// @vitest-environment happy-dom
import { describe, it, expect } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import EasyEntry from './EasyEntry.jsx'

// 入口只有一套账户：数字账号 + 密码（统一账户），或者本机模式。上游的通行密钥 / 自托管服务器 /
// 设备配对入口已经不属于这个产品（views/Login.jsx 已删除）。
describe('Easy Pro 的入口', () => {
  // 登录后要能把用户带到「导入旧版数据」，所以入口用到了路由。
  const html = renderToStaticMarkup(<MemoryRouter><EasyEntry /></MemoryRouter>)

  it('提供数字账号 + 密码的登录与注册', () => {
    expect(html).toContain('登录账户')
    expect(html).toContain('数字账号')
    expect(html).toContain('密码')
    expect(html).toContain('注册新账户')
    expect(html).toContain('不收短信验证码')
  })

  it('保留本机独立使用模式', () => {
    expect(html).toContain('先在这台设备上使用')
    expect(html).toContain('本机模式进入')
  })

  it('不再出现上游的账户方式', () => {
    for (const gone of ['Passkey', 'passkey', '通行密钥', 'Use a code from your other device', 'Create new profile', 'Sign in with']) {
      expect(html, gone).not.toContain(gone)
    }
  })
})
