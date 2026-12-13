import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { getEasyAccount } from '../lib/easy-account-singleton.js'
import { historyStatus, useEasyAccountStatus } from '../lib/easy-account-status.js'
import { recoverableOf } from '../lib/easy-recover.js'
import SpNav from '../components/SpNav.jsx'
import { Section, Row, Button } from '../components/ui.jsx'

// 数据与同步 —— 设置首页「数据与同步」入口的二级页（产品指令 §14）。
//
// 只让用户看懂三件事：数据保存在哪里、是否已经同步、要不要用户处理。
// 状态只有七种：已同步 / 正在同步 / 等待联网 / 同步失败 / 尚未登录 / 云同步暂不可用 / 有冲突待处理。
// 云同步不可用时不摆「立即同步」按钮；可重试的失败保留重试；不显示修订编号这类技术表达。
// 备份、导入、回收站与冲突统一放在「数据管理」里，不在别的页面再开一套。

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

const STATE_OF = { synced: '已同步', syncing: '正在同步', pending: '正在同步', offline: '等待联网', conflict: '同步失败', error: '同步失败' }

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
  const conflicts = pending.conflicts.length
  const total = pending.trash.length + conflicts

  const available = st.signedIn && st.docSync !== 'unavailable' && !!st.sync
  const state = !st.signedIn ? '尚未登录'
    : st.docSync === 'unavailable' || !st.sync ? '云同步暂不可用'
      : conflicts > 0 ? '有冲突待处理'
        : STATE_OF[st.sync.status] || '云同步暂不可用'
  const failed = available && (st.sync.status === 'error' || st.sync.status === 'conflict')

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
      <SpNav title="数据与同步" backLabel="设置" backTo="/settings" />

      {msg && <p className={msg.tone === 'error' ? 'small err' : 'small dim'} role="status" style={{ marginBottom: 12 }}>{msg.text}</p>}

      <Section footer={describe(st, conflicts)}>
        <Row icon="reset" iconTint="var(--acc)" title="同步状态"
          value={<span className="tag" data-tone={state === '已同步' ? 'done' : state === '同步失败' || state === '有冲突待处理' || state === '云同步暂不可用' ? 'warn' : undefined}>{state}</span>} />
        {st.signedIn && (
          <Row icon="clock" iconTint="var(--indigo)" title="账户历史" subtitle={`${history.title} · ${history.detail}`}
            value={history.tone ? <span className="tag" data-tone={history.tone}>{history.tone === 'warn' ? '需处理' : '已读到'}</span> : null} />
        )}
      </Section>

      {(available || history.read) && (
        <div className="row" style={{ marginBottom: 22 }}>
          {/* 云同步不可用时不摆「立即同步」；读取账户历史与云同步无关，读不到时照样可以重试。 */}
          {available && (
            <Button variant="primary" onClick={sync} disabled={!!busy || st.sync.status === 'syncing'}>
              {busy === 'sync' ? '同步中…' : failed ? '重试同步' : '立即同步'}
            </Button>
          )}
          {history.read && <Button variant="tinted" onClick={read} disabled={!!busy}>{busy === 'read' ? '读取中…' : '重新读取'}</Button>}
        </div>
      )}
      {!st.signedIn && (
        <Button variant="primary" onClick={() => nav('/account', { state: { from: '/sync' } })} style={{ marginBottom: 22 }}>去登录</Button>
      )}

      {/* 数据管理：备份、导入、回收站与冲突各一个入口，不在别的页面重复。 */}
      <Section title="数据管理">
        <Row icon="folder" iconTint="var(--blue)" title="备份与恢复" accessory="chevron" onClick={() => nav('/backup', { state: { from: '/sync' } })} />
        <Row icon="download" iconTint="var(--teal)" title="导入旧版数据" accessory="chevron" onClick={() => nav('/migrate', { state: { from: '/sync' } })} />
        <Row icon="trash" iconTint="var(--orange)" title="回收站与冲突记录" value={total ? `${total} 条待处理` : '没有待处理'} accessory="chevron"
          onClick={() => nav('/recover', { state: { from: '/sync' } })} />
      </Section>
    </div>
  )
}
