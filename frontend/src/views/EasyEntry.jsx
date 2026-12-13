import { useState } from 'react'
import { useStore } from '../store/useStore.js'
import { getEasyAccount } from '../lib/easy-account-singleton.js'
import { loginMessage } from '../lib/easy-account-auth.js'

// Easy Pro 的入口：统一账户（数字账号 + 密码），或者本机模式。
//
// 上游的登录页（通行密钥 / 自托管服务器 / 设备配对 / 一次性码）不是 Easy Pro 的产品：统一底座
// 不携带服务器，账户只有一套（lib/easy-account-*.js），所以入口也只有这一个。

export default function EasyEntry() {
  const setGuest = useStore(s => s.setGuest)
  const [mode, setMode] = useState('login')
  const [number, setNumber] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const submit = async e => {
    e.preventDefault()
    if (mode === 'register' && password !== confirm) { setError('两次输入的密码不一致。'); return }
    setBusy(true); setError('')
    try {
      const account = getEasyAccount()
      if (mode === 'login') await account.login(number, password)
      else await account.register(number, password)
      // 上游没有会话：本机副本就是工作副本（账户副本已经换进来）。
      setGuest(true)
    } catch (err) {
      setError(loginMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="narrow" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', minHeight: '78vh' }}>
      <h1 className="ep-brand">Easy Pro</h1>
      <p className="ep-brand-note">基于 openGym（AGPL-3.0）构建</p>

      <form className="ep-card" onSubmit={submit} noValidate>
        <h2 className="ep-card-title">{mode === 'login' ? '登录账户' : '注册新账户'}</h2>
        <p className="ep-note">用 11 位数字账号和密码登录，不收短信验证码。登录后直接读取这个账户的全部历史数据。</p>
        <label className="ep-field">
          数字账号
          <input className="ep-input" type="text" inputMode="numeric" autoComplete="username" value={number} onChange={e => setNumber(e.target.value)} />
        </label>
        <label className="ep-field">
          密码
          <input className="ep-input" type="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} value={password} onChange={e => setPassword(e.target.value)} />
        </label>
        {mode === 'register' && (
          <label className="ep-field">
            再输一遍密码
            <input className="ep-input" type="password" autoComplete="new-password" value={confirm} onChange={e => setConfirm(e.target.value)} />
          </label>
        )}
        {error && <p className="ep-error" role="alert">{error}</p>}
        <div className="ep-row-actions">
          <button type="submit" className="ep-btn ep-btn-primary" disabled={busy}>{busy ? '处理中…' : mode === 'login' ? '登录' : '注册并登录'}</button>
          <button type="button" className="ep-btn" onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setError('') }}>
            {mode === 'login' ? '注册新账户' : '已有账户'}
          </button>
        </div>
      </form>

      <section className="ep-card" aria-label="本机模式">
        <h2 className="ep-card-title">先在这台设备上使用</h2>
        <p className="ep-note">不登录也能完整使用：训练、恢复、数据都保存在这台设备上，之后随时可以在「数据 → 账户」里登录。</p>
        <button type="button" className="ep-btn" onClick={() => setGuest(true)}>本机模式进入</button>
      </section>
    </div>
  )
}
