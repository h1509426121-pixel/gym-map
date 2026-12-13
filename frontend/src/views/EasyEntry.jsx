import { useStore } from '../store/useStore.js'
import { Button } from '../components/ui.jsx'
import EasyAccountForm from '../components/EasyAccountForm.jsx'

// Easy Pro 的入口：统一账户（数字账号 + 密码），或者本机模式。
//
// 上游的登录页（通行密钥 / 自托管服务器 / 设备配对 / 一次性码）不是 Easy Pro 的产品：统一底座
// 不携带服务器，账户只有一套（lib/easy-account-*.js），所以入口也只有这一个。
// 登录 / 注册表单与账户页用的是同一个组件（components/EasyAccountForm.jsx）。

export default function EasyEntry() {
  const setGuest = useStore(s => s.setGuest)

  return (
    <div className="narrow" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', minHeight: '78vh' }}>
      <h1 className="sp-root-title">Easy Pro</h1>
      <p className="small dim" style={{ marginBottom: 18 }}>基于 openGym（AGPL-3.0）构建</p>

      {/* 上游没有会话：本机副本就是工作副本（账户副本已经换进来）。 */}
      <EasyAccountForm onSignedIn={() => setGuest(true)} />

      <section className="card" aria-label="本机模式">
        <h2>先在这台设备上使用</h2>
        <p className="small dim">不登录也能完整使用：训练、恢复、数据都保存在这台设备上，之后随时可以在「数据 → 账户」里登录。</p>
        <Button variant="tinted" onClick={() => setGuest(true)}>本机模式进入</Button>
      </section>
    </div>
  )
}
