// @vitest-environment happy-dom
// 登录 / 注册表单只有一份：首次进入与账户页用的都是这个组件。
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const mocks = vi.hoisted(() => ({
  account: { login: vi.fn(), register: vi.fn() },
  signedIn: vi.fn(),
}))
vi.mock('../lib/easy-account-singleton.js', () => ({ getEasyAccount: () => mocks.account }))
vi.mock('../lib/easy-account-auth.js', () => ({ loginMessage: e => '翻译：' + String(e?.message || e) }))

let host, root
const mount = async () => {
  const { default: EasyAccountForm } = await import('./EasyAccountForm.jsx')
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  await act(async () => { root.render(<EasyAccountForm onSignedIn={mocks.signedIn} />) })
}
const button = label => [...host.querySelectorAll('button')].find(b => b.textContent.trim() === label)
const set = (input, value) => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value)
  input.dispatchEvent(new Event('input', { bubbles: true }))
}
const fill = async (number, password) => {
  const [n, p] = host.querySelectorAll('input')
  await act(async () => { set(n, number); set(p, password) })
}
const submit = async () => { await act(async () => { host.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })) }) }

describe('账户表单', () => {
  beforeEach(() => {
    mocks.account.login.mockReset().mockResolvedValue({ account: { user_id: 'u1' }, imported: { ok: true } })
    mocks.account.register.mockReset().mockResolvedValue({ account: { user_id: 'u1' }, imported: null })
    mocks.signedIn.mockReset()
  })
  afterEach(() => { act(() => root.unmount()); host.remove() })

  it('默认是登录：数字账号 + 密码，说清不收短信验证码', async () => {
    await mount()
    expect(host.textContent).toContain('登录账户')
    expect(host.textContent).toContain('数字账号')
    expect(host.textContent).toContain('不收短信验证码')
    expect(host.querySelectorAll('input')).toHaveLength(2)
    await fill('13800138000', 'secret123')
    await submit()
    expect(mocks.account.login).toHaveBeenCalledWith('13800138000', 'secret123')
    expect(mocks.account.register).not.toHaveBeenCalled()
    expect(mocks.signedIn).toHaveBeenCalledWith({ mode: 'login', imported: { ok: true } })
    // 成功后输入框清空，密码不留在屏幕上。
    expect([...host.querySelectorAll('input')].map(i => i.value)).toEqual(['', ''])
  })

  it('切到注册：多一遍密码，两次不一致时不去注册', async () => {
    await mount()
    await act(async () => { button('注册新账户').click() })
    expect(host.textContent).toContain('注册新账户')
    expect(host.querySelectorAll('input')).toHaveLength(3)
    const [n, p, c] = host.querySelectorAll('input')
    await act(async () => { set(n, '13800138000'); set(p, 'secret123'); set(c, 'secret124') })
    await submit()
    expect(mocks.account.register).not.toHaveBeenCalled()
    expect(host.querySelector('[role="alert"]').textContent).toContain('两次输入的密码不一致')
    await act(async () => { set(c, 'secret123') })
    await submit()
    expect(mocks.account.register).toHaveBeenCalledWith('13800138000', 'secret123')
    expect(mocks.signedIn).toHaveBeenCalledWith({ mode: 'register', imported: null })
  })

  it('失败时就地显示一句中文，不把服务端的英文给用户看', async () => {
    mocks.account.login.mockRejectedValue(new Error('invalid login credentials'))
    await mount()
    await fill('13800138000', 'wrong')
    await submit()
    expect(host.querySelector('[role="alert"]').textContent).toBe('翻译：invalid login credentials')
    expect(mocks.signedIn).not.toHaveBeenCalled()
  })
})
