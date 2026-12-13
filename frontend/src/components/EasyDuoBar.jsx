import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useStore } from '../store/useStore.js'
import { useDuo } from '../store/useDuo.js'
import { useLocation } from 'react-router-dom'
import { restSecFor } from '../lib/supersetFlow.js'
import { exOr } from '../lib/exercises.js'
import { exerciseNameText } from '../lib/format.js'
import { traineeOf, restLeft } from '../lib/easy-duo.js'
import { Button, Switch, TextField } from './ui.jsx'

// 双人训练条：只在用户**主动开启**双人训练、且正在进行训练时出现。
// 复用现有训练页面：不新增一级页面、不加底部导航。搭子的组在这里记，归属在创建时就定死。

export default function EasyDuoBar() {
  const { pathname } = useLocation()
  const end = useDuo(s => s.end)
  const defaultRest = useStore(s => s.S.restSec)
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
  const [open, setOpen] = useState(false)
  const [, setTick] = useState(0)
  const ref = useRef(null)
  const shown = !!session?.on && !!active && !active.editingWorkoutId && pathname === '/workout'

  // 两个人的休息计时各自走：每秒刷新一次显示。
  useEffect(() => {
    const id = setInterval(() => setTick(t => t + 1), 1000)
    return () => clearInterval(id)
  }, [])

  // 这条固定在窗口顶部：把页面内容整体往下让出它的高度，训练页顶部的「结束」等按钮才不会被盖住。
  useLayoutEffect(() => {
    const el = ref.current
    if (!shown || !el) return
    const root = document.documentElement
    const apply = () => { root.style.setProperty('--duo-offset', Math.ceil(el.getBoundingClientRect().height + 16) + 'px') }
    apply()
    root.classList.add('duo-on')
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(apply) : null
    observer?.observe(el)
    return () => { observer?.disconnect(); root.classList.remove('duo-on'); root.style.removeProperty('--duo-offset') }
  }, [shown, open])

  if (!shown) return null
  const entry = (session.current === 'partner' && active.entries?.find(e => e.id === session.exercise))
    || active.entries?.[active.cur ?? 0] || active.entries?.[0]
  const exId = entry?.id || ''
  const now = Date.now()
  const weight = Number(w)
  const reps = Number(r)
  const valid = exId && w.trim() && Number.isFinite(weight) && weight >= 0 && Number.isSafeInteger(reps) && reps > 0
  const partner = traineeOf(session, 'partner')
  const last = exId ? lastFor(exId) : null
  const restMe = restLeft(session, 'me', now)
  const restPartner = restLeft(session, 'partner', now)

  const save = e => {
    e.preventDefault()
    if (!valid) return
    if (!record({ exId, set: { w: weight, r: reps }, restSec: restSecFor([entry], [0], defaultRest) })) return
    setW(''); setR('')
  }

  // 默认收起成一条小胶囊：不挡训练页的任何内容；点开才是完整面板。
  // 这两处都要量自己的高度（上面的 --duo-offset），所以用原生按钮挂第二套的按钮样式。
  if (!open) {
    return (
      <button ref={ref} type="button" className="btn tinted sm" aria-label="双人训练" aria-expanded="false" onClick={() => setOpen(true)}
        style={{ position: 'fixed', left: '50%', transform: 'translateX(-50%)', top: 8, zIndex: 40, padding: '0 12px' }}>
        双人 · 轮到{traineeOf(session).name || (session.current === 'me' ? '我' : '搭子')}{pending ? ` · ${pending} 组未送达` : ''}
      </button>
    )
  }

  return (
    <aside ref={ref} className="card" aria-label="双人训练" style={{ position: 'fixed', left: 8, right: 8, top: 'calc(8px + env(safe-area-inset-top))', maxHeight: '60dvh', overflowY: 'auto', zIndex: 40, maxWidth: 520, margin: '0 auto' }}>
      <div className="row between">
        <h2 className="card-head-title">双人训练 · 现在轮到 {traineeOf(session).name || (session.current === 'me' ? '我' : '搭子')}</h2>
        <Button variant="tinted" size="sm" onClick={() => switchTo(session.current === 'me' ? 'partner' : 'me')}>换人</Button>
      </div>
      <p className="small dim" style={{ marginTop: 8 }}>
        我 {restMe ? `休息 ${restMe}s` : '可以练'} · {partner.name || '搭子'} {restPartner ? `休息 ${restPartner}s` : '可以练'}
        {pending ? ` · ${pending} 组代记还没送达` : ''}
      </p>
      {session.current === 'partner' && (
        <form onSubmit={save} noValidate style={{ marginTop: 10 }}>
          <p className="small dim">{exId ? exerciseNameText(exOr(exId)) : '请先选择动作'}</p>
          <div className="measure-form" style={{ marginTop: 8 }}>
            <label className="measure-field">
              <span>搭子的重量（kg）</span>
              <span className="measure-input">
                <TextField className="num" type="number" inputMode="decimal" step="any" value={w} onChange={e => setW(e.target.value)} placeholder={last?.w != null ? String(last.w) : ''} />
              </span>
            </label>
            <label className="measure-field">
              <span>次数</span>
              <span className="measure-input">
                <TextField className="num" type="number" inputMode="numeric" step="1" value={r} onChange={e => setR(e.target.value)} placeholder={last?.r != null ? String(last.r) : ''} />
              </span>
            </label>
          </div>
          <div className="row" style={{ marginTop: 10 }}>
            <Button type="submit" variant="primary" disabled={!valid}>记搭子这一组</Button>
            {pending > 0 && <Button variant="tinted" onClick={() => { flush().catch(() => {}) }}>立即投递</Button>}
          </div>
          {last && <p className="small dim" style={{ marginTop: 8 }}>上次代记 {last.w ?? '–'} × {last.r ?? '–'}（{last.d}）。</p>}
        </form>
      )}
      <div className="row between" style={{ marginTop: 12 }}>
        <span>自动轮换</span>
        <Switch checked={!!session.autoRotate} onChange={v => autoRotate(v)} aria-label="自动轮换" />
      </div>
      <div className="row" style={{ marginTop: 10 }}>
        <Button variant="tinted" onClick={() => setOpen(false)}>收起</Button>
        <Button variant="danger" onClick={end}>退出双人</Button>
      </div>
      {note && <p className="small err" role="status" style={{ marginTop: 8 }}>{note}</p>}
    </aside>
  )
}
