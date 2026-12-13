import { useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { confirmSheet, menuSheet } from '../sheets.jsx'
import { applyXiaomiPayload, restoreXiaomiDevice, unbindXiaomiDevice, xiaomiSummary } from '../lib/easy-xiaomi.js'
import { parseHealthFile } from '../lib/easy-xiaomi-client.js'
import { getEasyAccount } from '../lib/easy-account-singleton.js'
import { loginMessage } from '../lib/easy-account-auth.js'
import EasySubHead from '../components/EasySubHead.jsx'
import Icon from '../components/Icon.jsx'

// 小米健康 —— 数据下的二级页（产品指令 §13）。
//
// 首页只回答五件事：授权状态、最近一次成功更新时间、数据来源、更新数据的入口、健康记录摘要。
// 健康记录按日期分组，默认先看常用指标（体重、体脂率、睡眠时长、静息心率），其余指标点开再看；
// 睡眠写成小时和分钟；没有读到的指标不显示，也不换算。
// 导入文件、隐藏与恢复来源这些低频操作收在「更多」里；隐藏只是从这台设备的列表里去掉，
// 不叫「解除授权」——授权、解绑、读取与同步显示的都是真实状态。

const SOURCE_LABEL = { xiaomi_scale: '小米体脂秤', xiaomi_band: '小米手环', mi_fitness_cloud: '小米运动健康' }
const KIND_LABEL = { scale: '体脂秤', band: '手环', cloud: '云端同步' }
const PAGE = 10
/** 每天先看的指标；其余在「更多指标」里。 */
const COMMON = ['xm-sleep-min', 'xm-resting-hr']

const pad = n => String(n).padStart(2, '0')
const cnDate = iso => { const d = new Date(String(iso) + 'T12:00:00'); return `${d.getMonth() + 1}月${d.getDate()}日` }
/** 一个时刻：'M月D日 HH:mm'；只有日期时只显示日期；读不出来就原样显示。 */
function when(value) {
  if (!value) return ''
  if (/^\d{4}-\d{2}-\d{2}$/.test(String(value))) return cnDate(value)
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return String(value)
  return `${d.getMonth() + 1}月${d.getDate()}日 ${pad(d.getHours())}:${pad(d.getMinutes())}`
}
/** 分钟 → 「6 小时 10 分」。 */
const hm = minutes => {
  const total = Math.max(0, Math.round(minutes))
  const h = Math.floor(total / 60), m = total % 60
  return h ? `${h} 小时${m ? ` ${m} 分` : ''}` : `${m} 分`
}
/** 一个指标的显示文字：数值 + 单位；没有单位或单位是 none 的按指标自己补。 */
const fieldText = (f, v) => {
  if (f.id === 'xm-sleep-min') return `${hm(v)}`
  const unit = f.unit === 'none' ? { 'xm-resting-hr': ' 次/分', 'xm-steps': ' 步', 'xm-basal': ' 千卡' }[f.id] || '' : f.unit === '%' ? '%' : ' ' + f.unit
  return `${v}${unit}`
}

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
  const unit = S.unit === 'lb' ? 'lb' : 'kg'
  const [result, setResult] = useState(null)
  const [showAll, setShowAll] = useState(false)
  const [showSources, setShowSources] = useState(false)
  const fileRef = useRef(null)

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

  const apply = payload => {
    let out = null
    update(s => { out = applyXiaomiPayload(s, payload) })
    return out
  }

  const onImport = file => {
    if (!file) return
    const rd = new FileReader()
    rd.onerror = () => setResult({ ok: false, text: '无法打开文件，请重新选择。' })
    rd.onload = () => {
      if (owner !== account.status().owner) {
        setResult({ ok: false, text: '账户已切换，请重新选择文件。' })
        return
      }
      const parsed = parseHealthFile(String(rd.result || ''))
      if (!parsed.ok) { setResult({ ok: false, text: parsed.error }); return }
      setResult({ ok: true, text: '已导入：' + describe(apply(parsed.payload)) })
    }
    rd.readAsText(file)
  }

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
      { icon: 'download', label: '导入 JSON 文件', sub: '只添加读数，不会绑定设备', onClick: () => fileRef.current?.click() },
      { icon: 'list', label: showSources ? '收起数据来源' : '管理数据来源', sub: '在这台设备上隐藏或放回某个来源', onClick: () => setShowSources(v => !v) },
    ],
  })

  const bound = lastHealth?.binding === 'bound'
  const authLabel = !signedIn ? '没有登录账户' : !lastHealth ? '还没有检查' : bound ? '已授权' : '未授权'
  const lastUpdate = sum.lastSyncAt ? when(sum.lastSyncAt) : lastHealth?.at ? `${when(lastHealth.at)}（只检查了授权）` : '还没有读到数据'
  const sources = [...new Set(sum.readings.map(r => SOURCE_LABEL[r.source] || r.source).filter(Boolean))]
  const shown = showAll ? sum.readings : sum.readings.slice(0, PAGE)
  const fieldOf = id => sum.fields.find(f => f.id === id)

  return (
    <div className="ep-page ep-xiaomi">
      <EasySubHead
        title="小米健康"
        backLabel={backLabel || '数据'}
        backTo={backLabel ? undefined : '/data'}
        onBack={backLabel ? () => nav(-1) : undefined}
        actions={<button type="button" className="ep-link" onClick={openMore}>更多</button>}
      />

      <section className="ep-card" aria-label="授权与读取">
        <ul className="ep-list-reset">
          <li>
            <div className="ep-row ep-row-static">
              <span className="ep-row-label">授权状态</span>
              <span className="ep-row-value">
                <span className="ep-badge" data-tone={bound ? 'done' : undefined}>{authLabel}</span>
              </span>
            </div>
          </li>
          <li><div className="ep-row ep-row-static"><span className="ep-row-label">最近成功更新</span><span className="ep-row-value">{lastUpdate}</span></div></li>
          <li><div className="ep-row ep-row-static"><span className="ep-row-label">数据来源</span><span className="ep-row-value">{sources.length ? sources.join(' · ') : '还没有读数'}</span></div></li>
        </ul>
        {result && <p className={result.ok ? 'ep-xm-result' : 'ep-error'} role="status" data-tone={result.ok ? undefined : 'warn'} style={{ marginTop: 10 }}>{result.ok ? result.text : `读取失败：${result.text}`}</p>}
        <div className="ep-actions" style={{ marginTop: 10 }}>
          <button type="button" className="ep-btn ep-btn-primary" disabled={busy} onClick={signedIn ? read : () => nav('/account')}>
            {busy ? '读取中…' : !signedIn ? '登录账户' : result && !result.ok ? '重新读取' : '更新健康数据'}
          </button>
        </div>
        <p className="ep-note">登录后可读取近 90 天已授权的数据。绑定或解除授权需要管理员操作。</p>
        {/* 设备读不到时，手动记录照常可用：这一行永远在。 */}
        <button type="button" className="ep-row" onClick={() => nav('/health', { state: { from: '/xiaomi' } })}>
          <span className="ep-row-label ep-stack">
            <span>手动健康与营养记录</span>
            <span className="ep-row-sub">饮水 · 睡眠 · 营养 · 步数，不依赖设备</span>
          </span>
          <span className="ep-chevron" aria-hidden="true"><Icon name="chevronRight" /></span>
        </button>
      </section>

      <section className="ep-card" aria-label="健康记录">
        <div className="ep-card-head">
          <h2 className="ep-card-title">健康记录</h2>
          {sum.readings.length > 0 && <span className="ep-period">{sum.readings.length} 天</span>}
        </div>
        {shown.length ? (
          <ul className="ep-list-reset">
            {shown.map(r => {
              const common = COMMON.map(id => { const f = fieldOf(id), v = r.values[id]; return f && v != null ? `${f.name} ${fieldText(f, v)}` : null }).filter(Boolean)
              const parts = []
              if (r.weight) parts.push(`体重 ${r.weight.w} ${unit}${r.weight.src ? '' : ' · 手填'}`)
              if (r.bodyFat != null) parts.push(`体脂率 ${r.bodyFat}%`)
              parts.push(...common)
              const rest = sum.fields.filter(f => !COMMON.includes(f.id) && r.values[f.id] != null)
                .map(f => `${f.name} ${fieldText(f, r.values[f.id])}`)
              if (r.whr != null) rest.push(`腰臀比 ${r.whr}`)
              return (
                <li key={r.d}>
                  <div className="ep-row ep-row-static">
                    <span className="ep-row-label ep-stack">
                      <span className="ep-xm-head">
                        {cnDate(r.d)}
                        <span className="ep-badge" data-tone={r.kind === 'body' ? 'done' : undefined}>{SOURCE_LABEL[r.source] || r.source}</span>
                      </span>
                      <span className="ep-row-sub">{parts.length ? parts.join(' · ') : '这一天没有可显示的数值'}</span>
                      {rest.length > 0 && (
                        <details className="ep-xm-more">
                          <summary>更多指标（{rest.length}）</summary>
                          <span className="ep-row-sub">{rest.join(' · ')}</span>
                        </details>
                      )}
                    </span>
                  </div>
                </li>
              )
            })}
          </ul>
        ) : (
          <p className="ep-note" style={{ marginTop: 0 }}>更新之后，这里会按天列出体重、体脂率、睡眠与其它测量值，并标明来源。</p>
        )}
        {sum.readings.length > PAGE && (
          <div className="ep-row-actions" style={{ paddingTop: 10 }}>
            <button type="button" className="ep-btn" onClick={() => setShowAll(v => !v)}>{showAll ? `只看最近 ${PAGE} 天` : `显示全部 ${sum.readings.length} 天`}</button>
          </div>
        )}
        <p className="ep-note">设备读数不会覆盖你手填的体重；设备没有提供的值不显示，也不换算。</p>
      </section>

      {showSources && (
        <section className="ep-card" aria-label="数据来源">
          <h2 className="ep-card-title">数据来源</h2>
          {sum.devices.length ? (
            <ul className="ep-list-reset">
              {sum.devices.map(d => (
                <li key={d.id}>
                  <div className="ep-row ep-row-static">
                    <span className="ep-row-label ep-stack">
                      <span>{d.name}</span>
                      <span className="ep-row-sub">{KIND_LABEL[d.kind] || ''}{d.lastSeenAt ? ' · 最近 ' + when(d.lastSeenAt) : ''}</span>
                    </span>
                    <button type="button" className="ep-link" onClick={() => hideSource(d)}>隐藏</button>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="ep-note" style={{ marginTop: 0 }}>还没有读到任何来源。</p>
          )}
          {sum.unbound.length > 0 && (
            <>
              <p className="ep-note">已在这台设备上隐藏（历史读数保留）：</p>
              <ul className="ep-list-reset">
                {sum.unbound.map(d => (
                  <li key={d.id}>
                    <div className="ep-row ep-row-static">
                      <span className="ep-row-label ep-stack">
                        <span>{d.name}</span>
                        <span className="ep-row-sub">{KIND_LABEL[d.kind] || ''}{d.lastSeenAt ? ' · 最近 ' + when(d.lastSeenAt) : ''}</span>
                      </span>
                      <button type="button" className="ep-link" onClick={() => update(s => { restoreXiaomiDevice(s, d.id) })}>放回列表</button>
                    </div>
                  </li>
                ))}
              </ul>
            </>
          )}
          <p className="ep-note">隐藏的只是这台设备上的列表；授权没有变，同步不会把它带回来，直到你把它放回。</p>
        </section>
      )}

      <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={e => { onImport(e.target.files?.[0]); e.target.value = '' }} />
    </div>
  )
}
