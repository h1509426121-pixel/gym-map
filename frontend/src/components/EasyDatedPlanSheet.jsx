import { useMemo, useState } from 'react'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { applyShownNames, datedPlanState } from '../lib/easy-dated-plan.js'
import { applyMigratedState, previewMigratedImport } from '../lib/easy-migrate-import.js'
import { plannedUnits } from '../lib/day-arrangement.js'
import { exOr } from '../lib/exercises.js'
import { exerciseNamePlain } from '../lib/i18n.js'
import { Section, Row, Button, Segmented } from './ui.jsx'

// 单周计划（只属于某几天的安排）的导入预览：先看清单，再逐日确认，最后保存。
//
//   · 模板：新建的写明是新建；已有的同源模板内容一致就复用（不重复新建）；你改过的保留现有内容，
//     并把差异列出来。
//   · 日期：目标日期没有别的安排就直接写；已有别的安排或明确休息的逐日确认 ——
//     「保留现有安排」或「仅替换这一天」。替换只写这一天的覆盖，星期模板、其它日子和训练历史都不动。
//   · 预览时记下档案的指纹，保存前再核对一次：预览之后档案或排程变过，就重新核对，不按旧预览保存。
// 不改每周循环模板，不写任何训练记录。

const DOW = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']
const md = iso => { const [, m, d] = iso.split('-').map(Number); return `${m}月${d}日` }
const weekdayOf = iso => DOW[new Date(iso + 'T12:00:00').getDay()]
const SOURCE = { override: '单日覆盖', template: '星期模板', rest: '明确休息', free: '自由安排', broken: '引用失效', queue: '循环计划' }

export default function EasyDatedPlanSheet({ file, close }) {
  const S = useStore(s => s.S)
  const update = useStore(s => s.update)
  const toast = useUI(s => s.toast)
  const migrated = useMemo(() => datedPlanState(file), [file])
  const preview = useMemo(() => previewMigratedImport(S, migrated), [S, migrated])
  // 预览时记下的指纹；保存前用它再核对一次。
  const [lease, setLease] = useState(preview.stamp)
  const [decisions, setDecisions] = useState({})
  const stale = lease !== preview.stamp

  const byId = new Map(file.routines.map(r => [r.id, r]))
  const nameOf = id => migrated.shown[id] || (exOr(id) ? exerciseNamePlain(exOr(id)) : id)
  const lineOf = r => `${r.ex.length} 个动作 · ${r.ex.reduce((n, e) => n + plannedUnits(e), 0)} 组`
  const wantOf = d => (d.free ? '自由安排，无固定训练' : d.want.map(id => byId.get(id)).filter(Boolean).map(r => `${r.name}（${lineOf(r)}）`).join(' + '))
  const nowOf = d => {
    const now = d.source === 'free' ? '自由安排' : `${SOURCE[d.source] || d.source}${d.currentNames.length ? `：${d.currentNames.join(' + ')}` : ''}`
    return now + (d.live ? `；有训练正在进行：${d.live.name}（已记 ${d.live.done} 组）` : '')
  }
  const statusOf = d => ({
    fill: '将写入这一天', same: '已经是这样，不改', replaced: '仅替换这一天', skip: '文件里的模板找不到，没有写入',
  }[d.status] || (d.decision === 'replace' ? '仅替换这一天' : '保留现有安排'))

  const decide = (iso, v) => { setDecisions(d => ({ ...d, [iso]: v })); setLease(preview.stamp) }
  const recheck = () => { setLease(preview.stamp); setDecisions({}) }
  const apply = () => {
    const out = applyMigratedState(useStore.getState().S, migrated, { decisions, lease })
    if (out.stale) { recheck(); toast('档案或排程在预览之后变了，已重新核对，请再看一遍'); return }
    update(s => { Object.assign(s, out.patch); applyShownNames(s, migrated.shown) })
    const c = out.counts
    toast(c.routines || c.dates ? `已保存：${c.routines} 个新模板 · ${c.dates} 天安排` : '已经是这样，没有新增')
    close()
  }

  return (
    <div className="stack">
      <h3>{file.name || '单周计划'}</h3>
      <p className="small dim">只安排文件里写明的这几天，不改每周循环模板，不动任何训练记录。</p>

      {stale && <p className="small err" role="alert">档案或排程在预览之后变了。下面的内容已按现在的档案重新算过，请再看一遍，然后保存。</p>}

      <Section title="模板">
        {preview.routines.map(r => (
          <Row key={r.sourceId} title={r.name} subtitle={r.status === 'new' ? '新建' : r.status === 'reuse' ? '已有，内容一致，直接复用' : '你改过这个模板：保留现有内容'} />
        ))}
        {preview.routines.filter(r => r.status === 'modified').map(r => (
          <div key={r.sourceId + ':diff'} className="small dim" style={{ padding: '0 2px 8px' }}>
            {r.diff.map((d, i) => (
              <p key={i}>
                {d.field === 'name' ? `名字：现有「${d.from}」· 文件「${d.to}」`
                  : d.field === 'exercise' ? (d.to ? `文件多一个：${nameOf(d.id)} ${d.to}` : `文件少一个：${nameOf(d.id)} ${d.from}`)
                    : `${nameOf(d.id)}：现有 ${d.from} · 文件 ${d.to}`}
              </p>
            ))}
          </div>
        ))}
      </Section>

      <Section title="这几天">
        {preview.dates.map(d => (
          <div key={d.iso} className="stack" data-date={d.iso} data-status={d.status} style={{ padding: '8px 2px', borderTop: '1px solid var(--sep)' }}>
            <p style={{ margin: 0 }}><strong>{md(d.iso)} · {weekdayOf(d.iso)}</strong>　{wantOf(d)}</p>
            <p className="small dim" style={{ margin: 0 }}>现在：{nowOf(d)}</p>
            <p className="small dim" style={{ margin: 0 }}>{statusOf(d)}</p>
            {d.status === 'conflict' && (
              <Segmented value={d.decision === 'replace' ? 'replace' : 'keep'}
                onChange={v => decide(d.iso, v)}
                options={[{ value: 'keep', label: '保留现有安排' }, { value: 'replace', label: `仅替换 ${md(d.iso)}` }]} />
            )}
          </div>
        ))}
      </Section>

      {file.dropped.length > 0 && (
        <p className="small dim">文件里有 {file.dropped.length} 个动作不在你的动作库里，没有导入：{file.dropped.map(d => d.name || d.id).filter(Boolean).join('、')}</p>
      )}

      <div className="stack">
        {stale ? <Button variant="primary" onClick={recheck}>重新核对</Button> : <Button variant="primary" onClick={apply}>保存到这台设备</Button>}
        <Button variant="tinted" onClick={close}>取消</Button>
      </div>
      <p className="small dim">有训练正在进行时，进行中的训练和已记的组不会因为这里保存而改变。</p>
    </div>
  )
}
