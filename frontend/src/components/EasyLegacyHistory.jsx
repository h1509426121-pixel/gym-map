import { useState } from 'react'
import { getEasyAccount } from '../lib/easy-account-singleton.js'
import { useEasyAccountStatus } from '../lib/easy-account-status.js'
import Icon from './Icon.jsx'

const modeLabels = {
  plates: '单侧挂片', dumbbell: '单只哑铃', assisted: '辅助重量',
  total: '总重量', bar: '杠铃记录', body: '自重',
}

function LegacyHistory({ owner, signIn }) {
  const [rows, setRows] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)
  const [open, setOpen] = useState(false)
  const [dayOpen, setDayOpen] = useState(null)

  async function read() {
    setBusy(true)
    setError(false)
    try { setRows(await getEasyAccount().readLegacySets()) }
    catch { setError(true) }
    finally { setBusy(false) }
  }

  const days = new Map()
  for (const row of rows || []) {
    const day = /^\d{4}-\d{2}-\d{2}$/.test(row.day) ? row.day : '日期未记录'
    if (!days.has(day)) days.set(day, [])
    days.get(day).push(row)
  }

  return <>
    <button type="button" className="ep-row" aria-expanded={owner ? open : undefined} onClick={() => {
      if (!owner) { signIn(); return }
      setOpen(!open)
      if (!open && !rows && !busy) read()
    }}>
      <span className="ep-row-label">查看旧训练记录</span>
      <span className="ep-chevron" aria-hidden="true"><Icon name={open ? 'chevronDown' : 'chevronRight'} /></span>
    </button>
    {open && <div className="ep-card">
      {busy && <p role="status">正在读取旧训练记录…</p>}
      {error && <>
        <p role="status">暂时读不到旧训练记录。</p>
        <button type="button" className="ep-btn" onClick={read} disabled={busy}>重新读取</button>
      </>}
      {rows && <>
        <p className="ep-card-title">云端旧记录 · {rows.length} 组</p>
        <p className="ep-note">{rows.length ? '这里显示原始记录。组别或计重不明确的组不参与恢复估算。' : '这个档案没有云端旧训练记录。'}</p>
        {[...days.keys()].sort().reverse().map(day => (
          <div key={day}>
            <button type="button" className="ep-row" aria-expanded={dayOpen === day} onClick={() => setDayOpen(dayOpen === day ? null : day)}>
              <span className="ep-row-label">{day}</span>
              <span className="ep-row-value">{days.get(day).length} 组</span>
            </button>
            {dayOpen === day && <ul className="ep-list-reset">
              {days.get(day).map((row, index) => (
                <li key={row.id ?? index} className="ep-row ep-stack">
                  <span className="ep-row-label">{row.name}</span>
                  <span className="ep-row-sub">
                    {modeLabels[row.mode] || '计重方式未记录'} · {row.weight == null ? '重量未记录' : `${row.weight} kg`} · {row.reps == null ? '数量未记录' : `${row.reps} ${row.timed ? '秒' : '次'}`} · {row.setType === 'warmup' ? '热身组' : row.setType === 'work' ? '正式组' : '组别未记录'}
                  </span>
                </li>
              ))}
            </ul>}
          </div>
        ))}
      </>}
    </div>}
  </>
}

export default function EasyLegacyHistory({ signIn }) {
  const { account } = useEasyAccountStatus()
  const owner = account?.user_id
  return <LegacyHistory key={owner || 'local'} owner={owner} signIn={signIn} />
}
