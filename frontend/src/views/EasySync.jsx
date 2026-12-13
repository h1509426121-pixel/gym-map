import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { getEasyAccount } from '../lib/easy-account-singleton.js'
import { historyStatus, useEasyAccountStatus } from '../lib/easy-account-status.js'
import { syncStateLabel, syncStatusText } from '../lib/easy-account-sync.js'
import { recoverableOf } from '../lib/easy-recover.js'
import Icon from '../components/Icon.jsx'

// 数据与同步 —— 设置首页「数据与同步」入口的二级页。
//
// 只回答两件事：现在同步到哪一步了（已同步 / 同步中 / 失败待重试 / 尚未连接），旧记录有没有读到。
// 冲突版本与回收站在这里进；账户本身（登录、退出、搭子）在「Easy Pro 账户」。
// 没有读到就是没有读到：不把「没读到」写成「没有记录」，也不假装迁移已经完成。

export default function EasySync() {
  const nav = useNavigate()
  const S = useStore(s => s.S)
  const st = useEasyAccountStatus()
  const account = getEasyAccount()
  const [busy, setBusy] = useState('')
  const [msg, setMsg] = useState(null)
  const workouts = (S.workouts || []).length
  const history = historyStatus(st, { workouts })
  const pending = recoverableOf(S)
  const state = syncStateLabel(st.sync, st.docSync)
  const line = syncStatusText(st.sync, st.docSync)

  const run = async (name, fn) => {
    setBusy(name); setMsg(null)
    try { await fn() } catch (e) { setMsg({ tone: 'error', text: e?.message || '操作没有成功，请重试。' }) } finally { setBusy('') }
  }
  const sync = () => run('sync', async () => {
    const r = await account.syncDocument()
    setMsg({ tone: r.conflict || r.error || r.offline ? 'error' : 'ok', text: !r.available ? '服务器还没有部署云同步，新数据先保存在这台设备上。' : r.conflict ? '云端一直在被另一台设备修改，这次没有同步成功，稍后自动重试。' : r.offline ? '当前离线，改动保存在这台设备，联网后自动同步。' : r.error ? `同步失败：${r.error}` : `已与云端同步（修订 ${r.rev}）。` })
  })
  const read = () => run('read', async () => {
    const result = await account.importHistory({ force: true })
    if (!result.ok) setMsg({ tone: 'error', text: '旧记录没有读到，请查看账户历史的状态。' })
  })

  return (
    <div className="ep-page ep-sync">
      <header className="ep-page-head">
        <button type="button" className="ep-back" onClick={() => nav('/settings')}>‹ 设置</button>
        <h1 className="ep-page-title">数据与同步</h1>
      </header>

      {msg && <p className={msg.tone === 'error' ? 'ep-error' : 'ep-note'} role="status">{msg.text}</p>}

      {!st.signedIn ? (
        <section className="ep-card" aria-label="云同步">
          <p className="ep-lead" style={{ marginTop: 0 }}>还没有登录账户</p>
          <p className="ep-note" style={{ marginTop: 0 }}>登录后才会读取账户历史并同步；不登录也能完整使用，数据只在这台设备上。</p>
          <div className="ep-actions" style={{ marginTop: 10 }}>
            <button type="button" className="ep-btn ep-btn-primary" onClick={() => nav('/account', { state: { from: '/sync' } })}>去登录</button>
          </div>
        </section>
      ) : (
        <section className="ep-card" aria-label="云同步">
          <ul className="ep-list-reset">
            <li>
              <div className="ep-row ep-row-static">
                <span className="ep-row-label">云同步</span>
                <span className="ep-row-value"><span className="ep-badge" data-tone={state === '已同步' ? 'done' : state === '失败待重试' ? 'warn' : undefined}>{state}</span></span>
              </div>
            </li>
            <li>
              <div className="ep-row ep-row-static">
                <span className="ep-row-label ep-stack">
                  <span>旧记录</span>
                  <span className="ep-row-sub">{history.title} · {history.detail}</span>
                </span>
                {history.tone ? <span className="ep-badge" data-tone={history.tone}>{history.tone === 'warn' ? '需处理' : '已读到'}</span> : null}
              </div>
            </li>
          </ul>
          {state !== '已同步' && <p className="ep-note">{line.text}</p>}
          <div className="ep-row-actions">
            <button type="button" className="ep-btn ep-btn-primary" onClick={sync} disabled={!!busy}>{busy === 'sync' ? '同步中…' : '立即同步'}</button>
            {history.read && <button type="button" className="ep-btn" onClick={read} disabled={!!busy}>{busy === 'read' ? '读取中…' : '重新读取'}</button>}
          </div>
        </section>
      )}

      <ul className="ep-list-reset">
        <li>
          <button type="button" className="ep-row" onClick={() => nav('/recover', { state: { from: '/sync' } })}>
            <span className="ep-row-label">冲突版本与回收站</span>
            <span className="ep-row-value">{pending.trash.length + pending.conflicts.length ? `${pending.trash.length + pending.conflicts.length} 条待处理` : '没有待处理'}</span>
            <span className="ep-chevron" aria-hidden="true"><Icon name="chevronRight" /></span>
          </button>
        </li>
        <li>
          <button type="button" className="ep-row" onClick={() => nav('/migrate', { state: { from: '/sync' } })}>
            <span className="ep-row-label">导入旧版数据</span>
            <span className="ep-chevron" aria-hidden="true"><Icon name="chevronRight" /></span>
          </button>
        </li>
      </ul>
    </div>
  )
}
