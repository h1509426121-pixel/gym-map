import { useMemo, useState } from 'react'
import { useParams } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { KIND_LABEL, SOURCE_LABEL, deviceReadingsOf, fieldText, when, xiaomiSummary } from '../lib/easy-xiaomi.js'
import { cnDate } from '../lib/easy-date.js'
import SpNav from '../components/SpNav.jsx'
import { Button, Section } from '../components/ui.jsx'

// 设备详情 —— 小米健康页点开一台设备：它读到的原始读数，按天一行，标明来源。
//
// 体重、体脂率与身体成分来自体脂秤那条，睡眠 / 心率 / 步数来自手环那条；同一天两台设备各有一条，
// 各自一行。设备没有提供的值不显示，也不换算；设备读数不会覆盖你手填的体重。

const PAGE = 10
/** 每天先看的指标；其余在「更多指标」里。 */
const COMMON = ['xm-sleep-min', 'xm-resting-hr']

export default function EasyXiaomiDevice() {
  const { id } = useParams()
  const S = useStore(s => s.S)
  const unit = S.unit === 'lb' ? 'lb' : 'kg'
  const sum = useMemo(() => xiaomiSummary(S), [S])
  const rows = useMemo(() => deviceReadingsOf(S, id), [S, id])
  const [showAll, setShowAll] = useState(false)
  const device = sum.devices.find(d => d.id === id) || sum.unbound.find(d => d.id === id) || null
  const fieldOf = fid => sum.fields.find(f => f.id === fid)
  const shown = showAll ? rows : rows.slice(0, PAGE)
  const summary = device
    ? `${KIND_LABEL[device.kind] || ''}${device.lastSeenAt ? ' · 最近 ' + when(device.lastSeenAt) : ''}`
    : '这台设备不在列表里。'

  return (
    <div className="narrow">
      <SpNav title={device?.name || '设备详情'} backLabel="小米健康" backTo="/xiaomi" summary={summary} />

      {rows.length ? (
        <>
          <Section title={`原始读数 · ${rows.length} 天`} footer="设备读数不会覆盖你手填的体重；设备没有提供的值不显示，也不换算。">
            {shown.map(r => {
              const common = COMMON.map(fid => { const f = fieldOf(fid), v = r.values[fid]; return f && v != null ? `${f.name} ${fieldText(f, v)}` : null }).filter(Boolean)
              const parts = []
              if (r.weight) parts.push(`体重 ${r.weight.w} ${unit}`)
              if (r.bodyFat != null) parts.push(`体脂率 ${r.bodyFat}%`)
              parts.push(...common)
              const rest = sum.fields.filter(f => !COMMON.includes(f.id) && r.values[f.id] != null).map(f => `${f.name} ${fieldText(f, r.values[f.id])}`)
              if (r.whr != null) rest.push(`腰臀比 ${r.whr}`)
              return (
                <div className="lrow" key={r.d + r.kind}>
                  <span className="lrow-m">
                    <span className="lrow-t ep-xm-head">
                      {cnDate(r.d)}
                      <span className="tag" data-tone={r.kind === 'body' ? 'done' : undefined}>{SOURCE_LABEL[r.source] || r.source}</span>
                    </span>
                    <span className="lrow-s">{parts.length ? parts.join(' · ') : '这一天没有可显示的数值'}</span>
                    {rest.length > 0 && (
                      <details className="disclose">
                        <summary>更多指标（{rest.length}）</summary>
                        <span className="lrow-s">{rest.join(' · ')}</span>
                      </details>
                    )}
                  </span>
                </div>
              )
            })}
          </Section>
          {rows.length > PAGE && (
            <Button variant="tinted" onClick={() => setShowAll(v => !v)} style={{ marginBottom: 22 }}>{showAll ? `只看最近 ${PAGE} 天` : `显示全部 ${rows.length} 天`}</Button>
          )}
        </>
      ) : (
        <p className="small dim" style={{ margin: '0 4px 22px' }}>{device ? '这台设备还没有读到数据。' : '它可能已经从这台设备的列表里隐藏，或者链接已经过期。'}</p>
      )}
    </div>
  )
}
