import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { confirmSheet } from '../sheets.jsx'
import { discardEntry, recoverableName, recoverableOf, restoreEntry, restoreEntryExists } from '../lib/easy-recover.js'

// 回收站与冲突版本 —— 数据下的二级页：被删掉的记录，和两台设备改出不同结果时被换下来的版本。
//
// 记录本身在状态里（lib/easy-recover.js：S.trash / S.conflicts，随账户同步），这里只负责看与处理：
// 「恢复」把它作为一条**新记录**放回去（新 id，不会被原来的删除记录再次删掉），「彻底删除 / 放弃」
// 留一个已处理的空壳。页面不替用户做决定：什么都不处理，记录就原样留着。

const list = v => (Array.isArray(v) ? v : [])
const cnDate = iso => { const d = new Date(String(iso) + 'T12:00:00'); return `${d.getMonth() + 1}月${d.getDate()}日` }
const pad = n => String(n).padStart(2, '0')
const when = ms => {
  const d = new Date(Number(ms) || 0)
  return Number(ms) > 0 ? `${d.getMonth() + 1}月${d.getDate()}日 ${pad(d.getHours())}:${pad(d.getMinutes())}` : ''
}

/** 一条记录的一行说明：计划写名字与动作数，训练写日期、动作数与组数。 */
function describeRecord(entry) {
  const r = entry.record || {}
  if (entry.of === 'routines') return `${r.name || '未命名计划'} · ${list(r.ex).length} 个动作`
  if (entry.of === 'customEx') return r.n || r.name || '未命名自定义动作'
  if (entry.of === 'bodyweight') return `${r.d ? cnDate(r.d) : '无日期'}${r.w != null ? ` · ${r.w} kg` : ''}`
  if (entry.of === 'measurements') return `${r.d ? cnDate(r.d) : '无日期'} · 身体测量`
  if (entry.of === 'gymCards' || entry.of === 'equipProfiles') return r.name || r.title || r.value || '未命名档案'
  const sets = list(r.entries).reduce((n, e) => n + list(e?.sets).length, 0)
  return `${r.d ? cnDate(r.d) : '无日期'} · ${list(r.entries).length} 个动作 · ${sets} 组${r.note ? ` · 备注「${String(r.note).slice(0, 24)}」` : ''}`
}

export default function EasyRecover() {
  const nav = useNavigate()
  const S = useStore(s => s.S)
  const update = useStore(s => s.update)
  const toast = useUI(s => s.toast)
  const { trash, conflicts } = useMemo(() => recoverableOf(S), [S])
  const total = trash.length + conflicts.length

  const restore = (mapName, e) => {
    if (restoreEntryExists(S, mapName, e.id)) {
      toast(e.of === 'bodyweight' || e.of === 'measurements' ? '这一天已有记录，未覆盖；请先查看或整理现有记录。' : '相同 ID 的记录已经存在，未覆盖；请先查看或整理现有记录。')
      return
    }
    let rec = null
    update(s => { rec = restoreEntry(s, mapName, e.id) })
    toast(rec
      ? (mapName === 'conflicts' || e.of === 'workouts' || e.of === 'routines'
        ? `已作为新记录恢复：${recoverableName(e.of)}`
        : `已恢复：${recoverableName(e.of)}`)
      : '这条记录已经处理过了')
  }
  const discard = (mapName, e) => confirmSheet({
    title: mapName === 'trash' ? '彻底删除这条记录？' : '放弃这个版本？',
    message: mapName === 'trash' ? '删除后无法再恢复。' : '放弃后这个版本不再保留，当前记录不受影响。',
    confirmText: mapName === 'trash' ? '彻底删除' : '放弃',
    danger: true,
    onConfirm: () => update(s => { discardEntry(s, mapName, e.id) }),
  })

  const row = (mapName, e) => (
    <li key={e.id}>
      <div className="ep-row ep-row-static">
        <span className="ep-row-label ep-stack">
          <span>{recoverableName(e.of)}</span>
          <span className="ep-row-sub">{describeRecord(e)}</span>
          <span className="ep-row-sub">
            {mapName === 'trash' ? `删除于 ${when(e.at) || '未知时间'}` : `另一台设备上的版本 · ${when(e.at) || '时间未知'}`}
          </span>
        </span>
        <span className="ep-row-actions-inline">
          <button type="button" className="ep-link" onClick={() => restore(mapName, e)}>恢复</button>
          <button type="button" className="ep-link" onClick={() => discard(mapName, e)}>{mapName === 'trash' ? '彻底删除' : '放弃'}</button>
        </span>
      </div>
    </li>
  )

  return (
    <div className="ep-page ep-recover">
      <header className="ep-page-head">
        <button type="button" className="ep-back" onClick={() => nav('/data')}>‹ 数据</button>
        <h1 className="ep-page-title">回收站与冲突版本</h1>
        <p className="ep-page-summary">
          {total ? `${conflicts.length} 个冲突版本 · ${trash.length} 条已删除的记录` : '没有待处理的记录'}
        </p>
      </header>

      <section className="ep-card" aria-label="冲突版本">
        <h2 className="ep-card-title">冲突版本</h2>
        {conflicts.length ? (
          <ul className="ep-list-reset">{conflicts.map(e => row('conflicts', e))}</ul>
        ) : (
          <p className="ep-note" style={{ marginTop: 0 }}>两台设备把同一条记录改成了不同的结果时，被换下来的那个版本会留在这里。</p>
        )}
        <p className="ep-note">恢复会把它作为一条新记录放回去，不会覆盖当前那条。</p>
      </section>

      <section className="ep-card" aria-label="回收站">
        <h2 className="ep-card-title">回收站</h2>
        {trash.length ? (
          <ul className="ep-list-reset">{trash.map(e => row('trash', e))}</ul>
        ) : (
          <p className="ep-note" style={{ marginTop: 0 }}>删掉的训练、计划、自定义动作、身体数据和器械档案会留在这里，可以恢复。</p>
        )}
        <p className="ep-note">训练和计划恢复为新记录；动作、身体数据与器械档案保留原身份，避免历史关联失效。同 ID 或同一天已有记录时不会覆盖。未处理的记录不会自动清空，永久删除需再次确认。</p>
      </section>
    </div>
  )
}
