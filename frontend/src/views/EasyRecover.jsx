import { useMemo } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { confirmSheet } from '../sheets.jsx'
import { discardEntry, recoverableOf, restoreEntry } from '../lib/easy-recover.js'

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

/** 一条记录属于哪一类。 */
const KIND = {
  workouts: '训练', routines: '计划', customEx: '自定义动作', equipProfiles: '场馆档案',
  gymCards: '场馆卡', measurements: '身体测量', gymMaps: '场馆地图',
}
const kindOf = of => KIND[of] || '记录'
/** 恢复之后告诉用户发生了什么。 */
const RESTORED = {
  workouts: '已恢复为一条新训练', routines: '已恢复为一条新计划', customEx: '已恢复为一个新的自定义动作',
  equipProfiles: '已恢复为一份新的场馆档案', gymCards: '已恢复为一张新的场馆卡',
  measurements: '已换成这个版本，原来的版本留在了冲突版本里', gymMaps: '已换成这个版本，原来的版本留在了冲突版本里',
}

/** 一条记录的一行说明：计划写名字与动作数，训练写日期、动作数与组数。 */
function describeRecord(entry) {
  const r = entry.record || {}
  if (entry.of === 'routines') return `${r.name || '未命名计划'} · ${list(r.ex).length} 个动作`
  if (entry.of === 'customEx') return r.n || r.name || '未命名动作'
  if (entry.of === 'equipProfiles') return `${r.name || '未命名场馆'} · ${list(r.equipment).length} 种器械`
  if (entry.of === 'gymCards') return r.label || '场馆卡'
  if (entry.of === 'measurements') {
    const n = Object.entries(r).filter(([k, v]) => k !== 'd' && k !== 't' && v != null && v !== '' && !(Array.isArray(v) && !v.length)).length
    return `${r.d ? cnDate(r.d) : '无日期'} · ${n} 项数值`
  }
  if (entry.of === 'gymMaps') return `${r.name || '未命名场馆'} · ${list(r.items).length} 个器械`
  const sets = list(r.entries).reduce((n, e) => n + list(e?.sets).length, 0)
  return `${r.d ? cnDate(r.d) : '无日期'} · ${list(r.entries).length} 个动作 · ${sets} 组${r.note ? ` · 备注「${String(r.note).slice(0, 24)}」` : ''}`
}

export default function EasyRecover() {
  const nav = useNavigate()
  const from = useLocation().state?.from
  const backLabel = from === '/settings/privacy' ? '隐私与安全' : from === '/settings' ? '设置'
    : from === '/sync' ? '数据与同步' : from === '/backup' ? '备份与恢复' : from === '/account' ? '账户' : null
  const S = useStore(s => s.S)
  const update = useStore(s => s.update)
  const toast = useUI(s => s.toast)
  const { trash, conflicts } = useMemo(() => recoverableOf(S), [S])
  const total = trash.length + conflicts.length

  const restore = (mapName, e) => {
    let rec = null
    update(s => { rec = restoreEntry(s, mapName, e.id) })
    toast(rec ? (RESTORED[e.of] || '已恢复') : '这条记录已经处理过了')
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
          <span>{kindOf(e.of)}</span>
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
        <button type="button" className="ep-back" onClick={() => backLabel ? nav(-1) : nav('/data')}>‹ {backLabel || '数据'}</button>
        <h1 className="ep-page-title">回收站与冲突记录</h1>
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
        <p className="ep-note">恢复会把它作为一条新记录放回去，不会覆盖当前那条；身体测量和场馆地图每天、每个场馆只有一份，恢复是把两个版本对调，换下来的那份同样留在这里。</p>
      </section>

      <section className="ep-card" aria-label="回收站">
        <h2 className="ep-card-title">回收站</h2>
        {trash.length ? (
          <ul className="ep-list-reset">{trash.map(e => row('trash', e))}</ul>
        ) : (
          <p className="ep-note" style={{ marginTop: 0 }}>删掉的训练和计划会留在这里，可以随时恢复。</p>
        )}
        <p className="ep-note">恢复会生成新的记录 id；原来的删除记录保持不变，所以不会和别的设备上的同名记录冲突。最多保留最近 50 条。</p>
      </section>
    </div>
  )
}
