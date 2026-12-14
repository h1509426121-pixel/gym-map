import { useEffect, useMemo, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { confirmSheet, menuSheet } from '../sheets.jsx'
import { KIND_LABEL, SOURCE_LABEL, restoreXiaomiDevice, unbindXiaomiDevice, when, xiaomiSummary } from '../lib/easy-xiaomi.js'
import { getEasyAccount } from '../lib/easy-account-singleton.js'
import { loginMessage } from '../lib/easy-account-auth.js'
import SpNav from '../components/SpNav.jsx'
import { Section, Row, Button } from '../components/ui.jsx'

// 小米健康（设备与健康）—— 数据与设置下的二级页（产品指令 §13）。
//
// 首页只回答四件事：授权状态、最近一次成功更新时间、数据来源、更新数据的入口，以及读到了哪些设备。
// 原始读数不在这里铺开：点开一台设备，在设备详情页（/xiaomi/device/:id）按天看它读到的数值与来源。
// 导入 JSON 文件属于备份与导入，不在这一页；隐藏与恢复来源这些低频操作收在「更多」里；隐藏只是从
// 这台设备的列表里去掉，不叫「解除授权」——授权、解绑、读取与同步显示的都是真实状态。

/** 落库结果 → 一句给用户看的话。 */
function describe(out) {
  const parts = []
  if (out.weights) parts.push(`新增体重 ${out.weights} 条`)
  if (out.fields) parts.push(`更新测量值 ${out.fields} 项`)
  const manual = out.skipped.filter(x => x.reason === 'manual-wins').length
  const removed = out.skipped.filter(x => x.reason === 'removed').length
  if (manual) parts.push(`${manual} 条体重因当天已有手填记录而没有写入`)
  if (removed) parts.push(`${removed} 条体重已被你删除，没有恢复`)
  return parts.length ? parts.join('；') + '。' : '没有新的读数。'
}

export default function EasyXiaomi() {
  const nav = useNavigate()
  const from = useLocation().state?.from
  const backLabel = from === '/settings/privacy' ? '隐私与安全' : from === '/settings' ? '设置' : from === '/account' ? '账户' : null
  const S = useStore(s => s.S)
  const update = useStore(s => s.update)
  const sum = useMemo(() => xiaomiSummary(S), [S])
  const [result, setResult] = useState(null)
  const [showSources, setShowSources] = useState(false)

  const account = getEasyAccount()
  const { signedIn, lastHealth, owner } = account.status()
  const [busy, setBusy] = useState(false)
  const [retry, setRetry] = useState(null)

  const read = async () => {
    if (busy || !owner || owner !== account.status().owner) return
    setBusy(true)
    setRetry(null)
    setResult(null)
    try {
      const r = await account.syncHealth()
      if (owner !== account.status().owner) return
      setResult({ ok: true, text: r.binding === 'bound'
        ? '已读取近 90 天。' + describe(r.out)
        : '这个账户还没有绑定设备数据。请联系管理员确认授权。' })
    } catch (e) {
      const offline = !navigator.onLine && owner === account.status().owner
      if (offline) setRetry(owner)
      const text = offline ? '网络已断开。留在本页，联网后会自动重试。'
        : e?.status === 403 ? '读取权限不足，请确认设备授权。' : loginMessage(e)
      setResult({ ok: false, text })
    } finally { setBusy(false) }
  }
  useEffect(() => {
    if (!retry || retry !== owner || busy) return
    if (navigator.onLine) { read(); return }
    window.addEventListener('online', read, { once: true })
    return () => window.removeEventListener('online', read)
  }, [retry, owner, busy])

  // 隐藏的是这台设备上的列表项，不是解除授权：历史读数与来源标记保留，服务端的绑定没有变。
  const hideSource = d => confirmSheet({
    title: `把「${d.name}」从这台设备的列表里隐藏？`,
    message: '历史读数与来源标记都会保留；授权没有变，同步也不会把它带回来，直到你把它放回列表。',
    confirmText: '隐藏',
    onConfirm: () => update(s => { unbindXiaomiDevice(s, d.id) }),
  })
  const openMore = () => menuSheet({
    title: '更多',
    items: [
      { icon: 'list', label: showSources ? '收起数据来源' : '管理数据来源', sub: '在这台设备上隐藏或放回某个来源', onClick: () => setShowSources(v => !v) },
    ],
  })

  const bound = lastHealth?.binding === 'bound'
  const authLabel = !signedIn ? '没有登录账户' : !lastHealth ? '还没有检查' : bound ? '已授权' : '未授权'
  const lastUpdate = sum.lastSyncAt ? when(sum.lastSyncAt) : lastHealth?.at ? `${when(lastHealth.at)}（只检查了授权）` : '还没有读到数据'
  const sources = [...new Set(sum.readings.map(r => SOURCE_LABEL[r.source] || r.source).filter(Boolean))]

  return (
    <div className="narrow">
      <SpNav
        title="小米健康"
        backLabel={backLabel || '数据'}
        backTo={backLabel ? undefined : '/data'}
        onBack={backLabel ? () => nav(-1) : undefined}
        actions={<Button variant="ghost" size="sm" onClick={openMore}>更多</Button>}
      />

      <Section footer={
        <>
          {result && <span className={result.ok ? '' : 'err'} role="status">{result.ok ? result.text : `读取失败：${result.text}`} </span>}
          登录后可读取近 90 天已授权的数据。绑定或解除授权需要管理员操作。
        </>
      }>
        <Row icon="shield" iconTint="var(--green)" title="授权状态" value={<span className="tag" data-tone={bound ? 'done' : undefined}>{authLabel}</span>} />
        <Row icon="clock" iconTint="var(--indigo)" title="最近成功更新" value={lastUpdate} />
        <Row icon="list" iconTint="var(--teal)" title="数据来源" value={sources.length ? sources.join(' · ') : '还没有读数'} />
      </Section>
      <Button variant="primary" disabled={busy} onClick={signedIn ? read : () => nav('/account')} style={{ marginBottom: 22 }}>
        {busy ? '读取中…' : !signedIn ? '登录账户' : result && !result.ok ? '重新读取' : '更新健康数据'}
      </Button>

      <Section title="设备" footer={sum.devices.length ? '点开一台设备，按天看它读到的原始读数与来源。' : '更新之后，读到数据的设备会出现在这里。'}>
        {sum.devices.map(d => (
          <Row key={d.id} icon="watch" iconTint="var(--grey)" title={d.name} accessory="chevron"
            subtitle={`${KIND_LABEL[d.kind] || ''}${d.lastSeenAt ? ' · 最近 ' + when(d.lastSeenAt) : ''}`}
            onClick={() => nav('/xiaomi/device/' + encodeURIComponent(d.id))} />
        ))}
      </Section>

      {/* 设备读不到时，手动记录照常可用：这一行永远在。 */}
      <Section>
        <Row icon="heart" iconTint="var(--red)" title="手动健康与营养记录" subtitle="饮水 · 睡眠 · 营养 · 步数，不依赖设备" accessory="chevron"
          onClick={() => nav('/health', { state: { from: '/xiaomi' } })} />
      </Section>

      {showSources && (
        <>
          <Section title="数据来源" footer={sum.devices.length ? null : '还没有读到任何来源。'}>
            {sum.devices.map(d => (
              <Row key={d.id} icon="watch" iconTint="var(--grey)" title={d.name}
                subtitle={`${KIND_LABEL[d.kind] || ''}${d.lastSeenAt ? ' · 最近 ' + when(d.lastSeenAt) : ''}`}>
                <Button variant="ghost" size="sm" onClick={() => hideSource(d)}>隐藏</Button>
              </Row>
            ))}
          </Section>
          {sum.unbound.length > 0 && (
            <Section title="已在这台设备上隐藏（历史读数保留）">
              {sum.unbound.map(d => (
                <Row key={d.id} icon="watch" iconTint="var(--grey)" title={d.name}
                  subtitle={`${KIND_LABEL[d.kind] || ''}${d.lastSeenAt ? ' · 最近 ' + when(d.lastSeenAt) : ''}`}>
                  <Button variant="ghost" size="sm" onClick={() => update(s => { restoreXiaomiDevice(s, d.id) })}>放回列表</Button>
                </Row>
              ))}
            </Section>
          )}
          <p className="small dim" style={{ margin: '-8px 4px 22px' }}>隐藏的只是这台设备上的列表；授权没有变，同步不会把它带回来，直到你把它放回。</p>
        </>
      )}
    </div>
  )
}
