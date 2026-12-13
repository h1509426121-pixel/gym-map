import { useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { getEasyAccount } from '../lib/easy-account-singleton.js'
import { historyStatus, useEasyAccountStatus } from '../lib/easy-account-status.js'
import { syncStateLabel } from '../lib/easy-account-sync.js'
import { itemsCursorKey } from '../lib/easy-account.js'
import { recoverableOf } from '../lib/easy-recover.js'
import SpNav from '../components/SpNav.jsx'
import { Section, Row, Button } from '../components/ui.jsx'
import Icon from '../components/Icon.jsx'

// 数据与同步 —— 账户页「同步详情」与设置首页「数据与同步」入口的二级页。
//
// 正常状态下只给一个结果：已同步 / 正在同步 / 暂时未同步（syncStateLabel），外加一句原因。
// 立即同步、手动读取旧记录、读取游标、服务器修订版本这些技术操作收在「诊断」里，默认收起：
// 它们有存在的必要，但不应该出现在正常使用界面里。
// 备份、导入、回收站与冲突各一个入口，不在别的页面再开一套；旧数据导入只在「备份与恢复」里。

/** 同步状态 → 一句说明。只说事实，不掩盖服务端没部署、没读到、同步失败这些真实情况。 */
function describe(st, conflicts) {
  if (!st.signedIn) return '还没有登录账户：数据只保存在这台设备上，不登录也能完整使用。'
  if (st.docSync === 'unavailable') return '服务器还没有部署云同步，新数据先保存在这台设备上。'
  if (!st.sync) return '还没有检测到云同步。'
  if (conflicts > 0) return `有 ${conflicts} 个冲突需要你处理：两边都保留着，没有自动合并。`
  switch (st.sync.status) {
    case 'syncing': return '正在与云端同步…'
    case 'pending': return '有改动正在同步。'
    case 'offline': return '当前离线，改动保存在这台设备，联网后自动同步。'
    case 'conflict': return '云端一直在被另一台设备修改，这次没有同步成功，稍后自动重试。'
    case 'error': return st.sync.lastError ? `同步失败：${st.sync.lastError}` : '同步失败，改动仍在这台设备上。'
    case 'synced': return '数据已经和云端一致。'
    default: return '还没有检测到云同步。'
  }
}

export default function EasySync() {
  const nav = useNavigate()
  // 从账户页的「同步详情」进来时，返回键回到账户；其它情况回到设置。
  const from = useLocation().state?.from
  const fromAccount = from === '/account'
  const S = useStore(s => s.S)
  const st = useEasyAccountStatus()
  const account = getEasyAccount()
  const [busy, setBusy] = useState('')
  const [msg, setMsg] = useState(null)
  const [diagOpen, setDiagOpen] = useState(false)
  const workouts = (S.workouts || []).length
  const history = historyStatus(st, { workouts })
  const pending = recoverableOf(S)
  const conflicts = pending.conflicts.length
  const total = pending.trash.length + conflicts

  const available = st.signedIn && st.docSync !== 'unavailable' && !!st.sync
  const state = syncStateLabel(st.sync, st.docSync)
  const failed = available && (st.sync.status === 'error' || st.sync.status === 'conflict')
  // 诊断里的两个只读数字：服务器修订版本、账户历史的读取游标（没有就是还没有）。
  const rev = st.sync?.rev ?? st.docRev ?? null
  let cursor = 0
  try { cursor = Number(localStorage.getItem(itemsCursorKey(st.account?.user_id))) || 0 } catch { /* 存储不可用：按还没读过显示 */ }

  const run = async (name, fn) => {
    setBusy(name); setMsg(null)
    try { await fn() } catch (e) { setMsg({ tone: 'error', text: e?.message || '操作没有成功，请重试。' }) } finally { setBusy('') }
  }
  const sync = () => run('sync', async () => {
    const r = await account.syncDocument()
    setMsg({ tone: r.conflict || r.error || r.offline ? 'error' : 'ok', text: !r.available ? '服务器还没有部署云同步，新数据先保存在这台设备上。' : r.conflict ? '云端一直在被另一台设备修改，这次没有同步成功，稍后自动重试。' : r.offline ? '当前离线，改动保存在这台设备，联网后自动同步。' : r.error ? `同步失败：${r.error}` : '已与云端同步。' })
  })
  const read = () => run('read', async () => {
    const result = await account.importHistory({ force: true })
    if (!result.ok) setMsg({ tone: 'error', text: '账户历史没有读到，请稍后重试。' })
  })

  return (
    <div className="narrow">
      <SpNav title="数据与同步" backLabel={fromAccount ? '账户' : '设置'} backTo={fromAccount ? undefined : '/settings'} onBack={fromAccount ? () => nav(-1) : undefined} />

      {msg && <p className={msg.tone === 'error' ? 'small err' : 'small dim'} role="status" style={{ marginBottom: 12 }}>{msg.text}</p>}

      <Section footer={describe(st, conflicts)}>
        <Row icon="reset" iconTint="var(--acc)" title="同步状态"
          value={<span className="tag" data-tone={state === '已同步' ? 'done' : state === '暂时未同步' ? 'warn' : undefined}>{state}</span>} />
      </Section>

      {/* 同步没成功时才给一个重试；平时不需要用户按任何按钮。 */}
      {failed && (
        <Button variant="primary" onClick={sync} disabled={!!busy || st.sync.status === 'syncing'} style={{ marginBottom: 22 }}>
          {busy === 'sync' ? '同步中…' : '重试同步'}
        </Button>
      )}
      {!st.signedIn && (
        <Button variant="primary" onClick={() => nav('/account', { state: { from: '/sync' } })} style={{ marginBottom: 22 }}>去登录</Button>
      )}

      {/* 数据管理：备份与恢复、回收站与冲突各一个入口，不在别的页面重复。 */}
      <Section title="数据管理">
        <Row icon="folder" iconTint="var(--blue)" title="备份与恢复" accessory="chevron" onClick={() => nav('/backup', { state: { from: '/sync' } })} />
        <Row icon="trash" iconTint="var(--orange)" title="回收站与冲突记录" value={total ? `${total} 条待处理` : '没有待处理'} accessory="chevron"
          onClick={() => nav('/recover', { state: { from: '/sync' } })} />
      </Section>

      {/* 诊断：技术细节只在需要时展开。正常状态下这里什么都不用管。 */}
      <div className={'fold' + (diagOpen ? ' open' : '')}>
        <button type="button" className="fold-h" aria-expanded={diagOpen} onClick={() => setDiagOpen(o => !o)}>
          <span>诊断</span><Icon name={diagOpen ? 'chevronUp' : 'chevronDown'} />
        </button>
        <div className="fold-b" hidden={!diagOpen}>
          <Section>
            <Row icon="info" iconTint="var(--grey)" title="服务器修订版本" value={rev != null ? String(rev) : '还没有'} />
            <Row icon="clock" iconTint="var(--indigo)" title="读取游标" value={cursor > 0 ? String(cursor) : '还没有读过'} />
            {st.signedIn && (
              <Row icon="history" iconTint="var(--indigo)" title="账户历史" subtitle={`${history.title} · ${history.detail}`}
                value={history.tone ? <span className="tag" data-tone={history.tone}>{history.tone === 'warn' ? '需处理' : '已读到'}</span> : null} />
            )}
          </Section>
          {(available || history.read) && (
            <div className="row" style={{ marginBottom: 22 }}>
              {/* 云同步不可用时不摆「立即同步」；读取账户历史与云同步无关，读不到时照样可以重试。 */}
              {available && (
                <Button variant="tinted" onClick={sync} disabled={!!busy || st.sync.status === 'syncing'}>
                  {busy === 'sync' ? '同步中…' : '立即同步'}
                </Button>
              )}
              {history.read && <Button variant="tinted" onClick={read} disabled={!!busy}>{busy === 'read' ? '读取中…' : '重新读取'}</Button>}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
