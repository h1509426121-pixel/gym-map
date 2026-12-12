import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { listTrash, restoreFromTrash, purgeFromTrash } from '../lib/easy-trash.js'
import { confirmSheet } from '../sheets.jsx'

// 回收站 — 数据页的二级页。删除的记录先留在这里（lib/easy-trash.js）：
// 恢复生成新的记录 ID、原记录保持删除；永久删除要确认；不自动清空。

const KIND = {
  workouts: '训练', routines: '计划', customEx: '动作',
  bodyweight: '体重', measurements: '身体测量', gymCards: '场馆', equipProfiles: '器械档案',
}
const dateOf = iso => new Date(iso + 'T12:00:00')
const cnDate = iso => (iso ? `${dateOf(iso).getMonth() + 1}月${dateOf(iso).getDate()}日` : '')
const when = at => {
  const d = new Date(Number(at) || 0)
  const p = n => String(n).padStart(2, '0')
  return `${d.getMonth() + 1}月${d.getDate()}日 ${p(d.getHours())}:${p(d.getMinutes())}`
}
const countSets = w => (w.entries || []).reduce((n, e) => n + (e.sets || []).filter(s => s && s.done !== false).length, 0)

function describe(item, unit) {
  const r = item.record || {}
  switch (item.kind) {
    case 'workouts':
      return { title: r.name || '训练', sub: `${cnDate(r.d)} · ${(r.entries || []).length} 个动作 · ${countSets(r)} 组` }
    case 'routines':
      return { title: r.name || '计划', sub: `${(r.ex || []).length} 个动作` }
    case 'customEx':
      return { title: r.name || '自定义动作', sub: '自定义动作' }
    case 'bodyweight':
      return { title: r.w != null ? `${r.w} ${unit}` : '体重记录', sub: cnDate(r.d) }
    case 'measurements':
      return { title: '身体测量', sub: cnDate(r.d) }
    default:
      return { title: r.name || KIND[item.kind] || '记录', sub: '' }
  }
}

export default function EasyTrash() {
  const nav = useNavigate()
  const S = useStore(s => s.S)
  const update = useStore(s => s.update)
  const toast = useUI(s => s.toast)
  const unit = S.unit === 'lb' ? 'lb' : 'kg'
  const items = useMemo(() => listTrash(S), [S])

  const restore = item => {
    let res = null
    update(s => { res = restoreFromTrash(s, item.id, Date.now()) })
    if (res?.ok) toast(res.isNewId ? '已恢复为一条新记录' : '已恢复到当天')
    else if (res?.reason === 'exists') toast('当天已经有记录，未覆盖')
  }
  const purge = item => confirmSheet({
    title: '永久删除？',
    message: '这条记录的内容将不再保留，无法找回。',
    confirmText: '永久删除',
    danger: true,
    onConfirm: () => { update(s => { purgeFromTrash(s, item.id, Date.now()) }); toast('已永久删除') },
  })

  return (
    <div className="ep-page ep-trash">
      <header className="ep-page-head">
        <button type="button" className="ep-back" onClick={() => nav('/data')}>‹ 数据</button>
        <h1 className="ep-page-title">回收站</h1>
        <p className="ep-page-summary">{items.length ? `${items.length} 条已删除的记录` : '回收站是空的'}</p>
      </header>

      <section className="ep-card" aria-label="已删除的记录">
        {items.length ? (
          <ul className="ep-list-reset">
            {items.map(item => {
              const d = describe(item, unit)
              return (
                <li key={item.id}>
                  <div className="ep-row ep-row-static">
                    <span className="ep-row-label ep-stack">
                      <span>{d.title}</span>
                      <span className="ep-row-sub">
                        {KIND[item.kind] || item.kind}{d.sub ? ` · ${d.sub}` : ''} · 删除于 {when(item.at)}
                      </span>
                    </span>
                  </div>
                  <div className="ep-row-actions">
                    <button type="button" className="ep-btn" onClick={() => restore(item)}>恢复</button>
                    <button type="button" className="ep-btn ep-btn-danger" onClick={() => purge(item)}>永久删除</button>
                  </div>
                </li>
              )
            })}
          </ul>
        ) : (
          <p className="ep-note">删除的训练、计划、动作、体重与测量会先放在这里，随时可以恢复。</p>
        )}
        <p className="ep-note">恢复会生成新的记录 ID，原记录保持删除；永久删除后无法找回。回收站不会自动清空。</p>
      </section>
    </div>
  )
}
