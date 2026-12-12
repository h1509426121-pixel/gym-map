import { useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { confirmSheet } from '../sheets.jsx'
import { applyXiaomiPayload, restoreXiaomiDevice, unbindXiaomiDevice, xiaomiSummary } from '../lib/easy-xiaomi.js'
import { parseHealthFile } from '../lib/easy-xiaomi-client.js'

// 小米健康 —— 数据下的二级页：手环 / 体脂秤读到的数据、它们的来源，以及设备列表。
//
// 读数本身在状态里（lib/easy-xiaomi.js 落库、随账户同步），这里只负责看与导入：
// 「导入 JSON」把一份健康数据落库。账户读取随第四代的 Supabase 账户体系接入，
// 在那之前页面不做任何网络请求，也没有「健康口令」这种东西 —— 没有读到数据就是没有读到，
// 页面不会用任何假数据假装设备已经连上。

const SOURCE_LABEL = { xiaomi_scale: '小米体脂秤', xiaomi_band: '小米手环', mi_fitness_cloud: '小米运动健康' }
const KIND_LABEL = { scale: '体脂秤', band: '手环', cloud: '云端同步' }
const PRECISION_LABEL = { minute: '分钟', date: '仅日期', second: '秒' }
const PAGE = 10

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
const fieldText = (f, v) => `${f.name} ${v}${f.unit === 'none' ? '' : f.unit === '%' ? '%' : ' ' + f.unit}`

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
  const S = useStore(s => s.S)
  const update = useStore(s => s.update)
  const sum = useMemo(() => xiaomiSummary(S), [S])
  const unit = S.unit === 'lb' ? 'lb' : 'kg'
  const [result, setResult] = useState(null)
  const [showAll, setShowAll] = useState(false)
  const fileRef = useRef(null)

  const apply = payload => {
    let out = null
    update(s => { out = applyXiaomiPayload(s, payload) })
    return out
  }

  const onImport = file => {
    if (!file) return
    const rd = new FileReader()
    rd.onload = () => {
      const parsed = parseHealthFile(String(rd.result || ''))
      if (!parsed.ok) { setResult({ ok: false, text: parsed.error }); return }
      setResult({ ok: true, text: '已导入：' + describe(apply(parsed.payload)) })
    }
    rd.readAsText(file)
  }

  const removeDevice = d => confirmSheet({
    title: `把「${d.name}」从列表里移除？`,
    message: '历史读数与来源标记都会保留；服务端的绑定没有变。',
    confirmText: '移除', danger: true,
    onConfirm: () => update(s => { unbindXiaomiDevice(s, d.id) }),
  })

  // 状态只说真话：没有读到就是没有读到。
  const status = result && !result.ok
    ? { tone: 'warn', label: '导入失败' }
    : result?.ok || sum.readings.length
      ? { tone: 'done', label: '已导入' }
      : { tone: 'warn', label: '未连接' }
  const summary = sum.readings.length
    ? `${sum.devices.length} 台设备 · ${sum.readings.length} 天读数${sum.lastSyncAt ? ' · 上次同步 ' + when(sum.lastSyncAt) : ''}`
    : '还没有读到任何设备数据'
  const shown = showAll ? sum.readings : sum.readings.slice(0, PAGE)

  return (
    <div className="ep-page ep-xiaomi">
      <header className="ep-page-head">
        <button type="button" className="ep-back" onClick={() => nav('/data')}>‹ 数据</button>
        <h1 className="ep-page-title">小米健康</h1>
        <p className="ep-page-summary">{summary}</p>
      </header>

      <section className="ep-card" aria-label="数据来源">
        <p className="ep-xm-status">
          <span className="ep-badge" data-tone={status.tone}>{status.label}</span>
          <span>账户读取尚未接入本分支</span>
        </p>
        <div className="ep-actions">
          <button type="button" className="ep-btn ep-btn-primary" onClick={() => fileRef.current?.click()}>导入 JSON 文件</button>
        </div>
        {result && <p className="ep-xm-result" role="status" data-tone={result.ok ? undefined : 'warn'}>{result.text}</p>}
        <p className="ep-note">设备数据由登录账户读取，随第四代的账户体系一起接入；在此之前可以导入一份健康数据 JSON 查看。设备绑定与解绑由服务端决定。</p>
      </section>

      <section className="ep-card" aria-label="设备">
        <h2 className="ep-card-title">设备</h2>
        {sum.devices.length ? (
          <ul className="ep-list-reset">
            {sum.devices.map(d => (
              <li key={d.id}>
                <div className="ep-row ep-row-static">
                  <span className="ep-row-label ep-stack">
                    <span>{d.name}</span>
                    <span className="ep-row-sub">{KIND_LABEL[d.kind] || ''}{d.lastSeenAt ? ' · 最近 ' + when(d.lastSeenAt) : ''}</span>
                  </span>
                  <button type="button" className="ep-link" onClick={() => removeDevice(d)}>移除</button>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="ep-note" style={{ marginTop: 0 }}>还没有读到任何设备。</p>
        )}
        {sum.unbound.length > 0 && (
          <>
            <p className="ep-note">已从这台设备的列表里移除（历史读数保留）：</p>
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
        <p className="ep-note">移除的只是这台设备上的列表；同步不会把它带回来，直到你把它放回。</p>
      </section>

      <section className="ep-card" aria-label="最近读数">
        <h2 className="ep-card-title">最近读数{sum.readings.length ? `（${sum.readings.length} 天）` : ''}</h2>
        {shown.length ? (
          <ul className="ep-list-reset">
            {shown.map(r => {
              const parts = []
              if (r.weight) parts.push(`体重 ${r.weight.w} ${unit}${r.weight.at ? '（' + r.weight.at + '）' : ''}${r.weight.src ? '' : ' · 手填'}`)
              if (r.bodyFat != null) parts.push(`体脂 ${r.bodyFat}%`)
              if (r.whr != null) parts.push(`腰臀比 ${r.whr}`)
              for (const f of sum.fields) { const v = r.values[f.id]; if (v != null) parts.push(fieldText(f, v)) }
              const prov = [
                r.device ? '设备 ' + r.device : '',
                r.sid ? '原始记录 ' + r.sid : '',
                r.precision ? '时间精度 ' + (PRECISION_LABEL[r.precision] || r.precision) : '',
              ].filter(Boolean).join(' · ')
              return (
                <li key={r.d}>
                  <div className="ep-row ep-row-static">
                    <span className="ep-row-label ep-stack">
                      <span className="ep-xm-head">
                        {cnDate(r.d)}
                        <span className="ep-badge" data-tone={r.kind === 'body' ? 'done' : undefined}>{SOURCE_LABEL[r.source] || r.source}</span>
                        {r.kind === 'daily' && <span className="ep-badge">仅手环</span>}
                      </span>
                      <span className="ep-row-sub">{parts.length ? parts.join(' · ') : '这一天没有可显示的数值'}</span>
                      {prov && <span className="ep-row-sub">{prov}</span>}
                    </span>
                  </div>
                </li>
              )
            })}
          </ul>
        ) : (
          <p className="ep-note" style={{ marginTop: 0 }}>导入之后，这里会按天列出体重、体脂与其它测量值，并标明来源。</p>
        )}
        {sum.readings.length > PAGE && (
          <div className="ep-row-actions" style={{ paddingTop: 10 }}>
            <button type="button" className="ep-btn" onClick={() => setShowAll(v => !v)}>{showAll ? `只看最近 ${PAGE} 天` : `显示全部 ${sum.readings.length} 天`}</button>
          </div>
        )}
        <p className="ep-note">设备读数不会覆盖你手填的体重；设备没有提供的值不显示，也不换算。</p>
      </section>

      <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={e => { onImport(e.target.files?.[0]); e.target.value = '' }} />
    </div>
  )
}
