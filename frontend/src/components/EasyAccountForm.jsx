import { useState } from 'react'
import { Section, Button, TextField } from './ui.jsx'
import { getEasyAccount } from '../lib/easy-account-singleton.js'
import { loginMessage } from '../lib/easy-account-auth.js'

// 账户表单 —— 数字账号 + 密码，登录与注册是同一套表单。
//
// 首次进入（views/EasyEntry.jsx）与账户页（views/EasyAccount.jsx）用的就是这一个组件：
// 登录入口只有一个，表单也只有一份。错误就地显示在表单里；成功之后把结果交给调用方
// （入口页进入应用；账户页刷新状态，并说明读到了什么）。

export default function EasyAccountForm({ onSignedIn }) {
  const [mode, setMode] = useState('login')
  const [number, setNumber] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const submit = async e => {
    e.preventDefault()
    if (busy) return
    if (mode === 'register' && password !== confirm) { setError('两次输入的密码不一致。'); return }
    setBusy(true); setError('')
    try {
      const account = getEasyAccount()
      const r = mode === 'login' ? await account.login(number, password) : await account.register(number, password)
      setNumber(''); setPassword(''); setConfirm('')
      onSignedIn?.({ mode, imported: r?.imported ?? null })
    } catch (err) {
      setError(loginMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Section title={mode === 'login' ? '登录账户' : '注册新账户'} footer="用 11 位数字账号和密码登录，不收短信验证码。登录后直接读取这个账户的全部历史数据。">
      <form onSubmit={submit} noValidate>
        <label className="lrow">
          <span className="lrow-m">
            <span className="lrow-t">数字账号</span>
            <span className="measure-input"><TextField className="num" type="text" inputMode="numeric" autoComplete="username" value={number} onChange={e => setNumber(e.target.value)} /></span>
          </span>
        </label>
        <label className="lrow">
          <span className="lrow-m">
            <span className="lrow-t">密码</span>
            <span className="measure-input"><TextField className="num" type="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} value={password} onChange={e => setPassword(e.target.value)} /></span>
          </span>
        </label>
        {mode === 'register' && (
          <label className="lrow">
            <span className="lrow-m">
              <span className="lrow-t">再输一遍密码</span>
              <span className="measure-input"><TextField className="num" type="password" autoComplete="new-password" value={confirm} onChange={e => setConfirm(e.target.value)} /></span>
            </span>
          </label>
        )}
        {error && <p className="small err" role="alert" style={{ padding: '10px 14px 0' }}>{error}</p>}
        <div className="lrow">
          <div className="row" style={{ width: '100%' }}>
            <Button variant="primary" type="submit" disabled={busy}>{busy ? '处理中…' : mode === 'login' ? '登录' : '注册并登录'}</Button>
            <Button variant="tinted" type="button" onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setError('') }}>
              {mode === 'login' ? '注册新账户' : '已有账户'}
            </Button>
          </div>
        </div>
      </form>
    </Section>
  )
}
