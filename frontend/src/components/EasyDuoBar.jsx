import { useEffect, useState } from 'react'
import { useStore } from '../store/useStore.js'
import { useDuo } from '../store/useDuo.js'
import { traineeOf, restLeft } from '../lib/easy-duo.js'

// 双人训练条：只在用户**主动开启**双人训练、且正在进行训练时出现。
// 复用现有训练页面：不新增一级页面、不加底部导航。搭子的组在这里记，归属在创建时就定死。

export default function EasyDuoBar() {
  const session = useDuo(s => s.session)
  const note = useDuo(s => s.note)
  const switchTo = useDuo(s => s.switchTo)
  const autoRotate = useDuo(s => s.autoRotate)
  const record = useDuo(s => s.recordPartnerSet)
  const lastFor = useDuo(s => s.lastFor)
  const pending = useDuo(s => s.pending())
  const flush = useDuo(s => s.flush)
  const active = useStore(s => s.S.active)
  const [w, setW] = useState('')
  const [r, setR] = useState('')
  const [, setTick] = useState(0)

  // 两个人的休息计时各自走：每秒刷新一次显示。
  useEffect(() => {
    const id = setInterval(() => setTick(t => t + 1), 1000)
    return () => clearInterval(id)
  }, [])

  if (!session?.on || !active) return null
  const entry = active.entries?.[active.cur ?? 0] || active.entries?.[0]
  const exId = entry?.id || ''
  const now = Date.now()
  const me = traineeOf(session, 'me')
  const partner = traineeOf(session, 'partner')
  const last = exId ? lastFor(exId) : null
  const restMe = restLeft(session, 'me', now)
  const restPartner = restLeft(session, 'partner', now)

  const save = e => {
    e.preventDefault()
    const weight = Number(w)
    const reps = Number(r)
    if (!exId || !Number.isFinite(weight) || !Number.isFinite(reps) || reps <= 0) return
    record({ exId, set: { w: weight, r: reps }, restSec: entry?.restSec ?? 90 })
    setW(''); setR('')
  }

  return (
    <aside className="ep-card" aria-label="双人训练" style={{ position: 'fixed', left: 8, right: 8, top: 8, zIndex: 40, maxWidth: 520, margin: '0 auto' }}>
      <div className="ep-card-head">
        <h2 className="ep-card-title">双人训练 · 现在轮到 {traineeOf(session).name || (session.current === 'me' ? '我' : '搭子')}</h2>
        <button type="button" className="ep-btn" onClick={() => switchTo(session.current === 'me' ? 'partner' : 'me')}>换人</button>
      </div>
      <p className="ep-note">
        我 {restMe ? `休息 ${restMe}s` : '可以练'} · {partner.name || '搭子'} {restPartner ? `休息 ${restPartner}s` : '可以练'}
        {pending ? ` · ${pending} 组代记还没送达` : ''}
      </p>
      {session.current === 'partner' && (
        <form onSubmit={save} noValidate>
          <div className="ep-field-row">
            <label className="ep-field">
              搭子的重量
              <input className="ep-input" type="number" inputMode="decimal" step="any" value={w} onChange={e => setW(e.target.value)} placeholder={last?.w != null ? String(last.w) : ''} />
            </label>
            <label className="ep-field">
              次数
              <input className="ep-input" type="number" inputMode="numeric" step="1" value={r} onChange={e => setR(e.target.value)} placeholder={last?.r != null ? String(last.r) : ''} />
            </label>
          </div>
          <div className="ep-row-actions">
            <button type="submit" className="ep-btn ep-btn-primary">记搭子这一组</button>
            {pending > 0 && <button type="button" className="ep-btn" onClick={() => { flush().catch(() => {}) }}>立即投递</button>}
          </div>
          {last && <p className="ep-note">上次在这台设备上给他记的是 {last.w ?? '—'} × {last.r ?? '—'}（{last.d}）。</p>}
        </form>
      )}
      <div className="ep-row-actions">
        <button type="button" className="ep-btn" aria-pressed={session.autoRotate} onClick={() => autoRotate(!session.autoRotate)}>
          {session.autoRotate ? '自动轮换：开' : '自动轮换：关'}
        </button>
      </div>
      {note && <p className="ep-error" role="status">{note}</p>}
    </aside>
  )
}
