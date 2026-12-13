import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useStore } from '../store/useStore.js'
import { useDuo } from '../store/useDuo.js'
import { useLocation } from 'react-router-dom'
import { traineeOf, restLeft } from '../lib/easy-duo.js'
import { Button, Switch } from './ui.jsx'

// 双人训练条：只在用户主动开启双人训练、且正在进行训练时出现，固定在训练首页上方。
//
// 它只回答三件事：现在轮到谁、谁在休息、自动轮换开没开；换人、暂停自动轮换、退出双人都在这里。
// 搭子的组不在这里记：轮到搭子时点开动作，记组弹层里记的就是他的那一组（components/EasySetPanel.jsx），
// 记完按设置自动换回我。代记记录在后台自动投递，没有「立即投递」按钮；只有没送达或被拒时才显示数量。

export default function EasyDuoBar() {
  const { pathname } = useLocation()
  const end = useDuo(s => s.end)
  const session = useDuo(s => s.session)
  const note = useDuo(s => s.note)
  const switchTo = useDuo(s => s.switchTo)
  const autoRotate = useDuo(s => s.autoRotate)
  const pending = useDuo(s => s.pending())
  const active = useStore(s => s.S.active)
  const [open, setOpen] = useState(false)
  const [, setTick] = useState(0)
  const ref = useRef(null)
  const shown = !!session?.on && !!active && !active.editingWorkoutId && !active.backfill && pathname === '/training'

  // 两个人的休息计时各自走：每秒刷新一次显示。
  useEffect(() => {
    if (!shown) return undefined
    const id = setInterval(() => setTick(t => t + 1), 1000)
    return () => clearInterval(id)
  }, [shown])

  // 这条固定在窗口顶部：把页面内容整体往下让出它的高度，训练首页的页头才不会被盖住。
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
  const now = Date.now()
  const restMe = restLeft(session, 'me', now)
  const restPartner = restLeft(session, 'partner', now)
  const partner = traineeOf(session, 'partner')
  const who = traineeOf(session).name || (session.current === 'me' ? '我' : '搭子')
  const other = session.current === 'me' ? partner.name || '搭子' : session.me.name || '我'
  // 队列详情只在异常时出现：有没送达的、被拒的，或者后台投递留了话。
  const trouble = pending > 0 || !!note

  // 默认收起成一条小胶囊：不挡训练页的任何内容；点开才是完整面板。
  // 这两处都要量自己的高度（上面的 --duo-offset），所以用原生按钮挂第二套的按钮样式。
  if (!open) {
    return (
      <button ref={ref} type="button" className="btn tinted sm" aria-label="双人训练" aria-expanded="false" onClick={() => setOpen(true)}
        style={{ position: 'fixed', left: '50%', transform: 'translateX(-50%)', top: 8, zIndex: 40, padding: '0 12px' }}>
        双人 · 轮到{who}{pending ? ` · ${pending} 组未送达` : ''}
      </button>
    )
  }

  return (
    <aside ref={ref} className="card" aria-label="双人训练" style={{ position: 'fixed', left: 8, right: 8, top: 'calc(8px + env(safe-area-inset-top))', maxHeight: '60dvh', overflowY: 'auto', zIndex: 40, maxWidth: 520, margin: '0 auto' }}>
      <div className="row between">
        <h2 className="card-head-title">双人训练 · 现在轮到 {who}</h2>
        <Button variant="tinted" size="sm" onClick={() => switchTo(session.current === 'me' ? 'partner' : 'me')}>换{other}练</Button>
      </div>
      <p className="small dim" style={{ marginTop: 8 }}>
        {session.me.name || '我'} {restMe ? `休息 ${restMe} 秒` : '可以练'} · {partner.name || '搭子'} {restPartner ? `休息 ${restPartner} 秒` : '可以练'}
      </p>
      <div className="row between" style={{ marginTop: 12 }}>
        <span>每组自动轮换</span>
        <Switch checked={!!session.autoRotate} onChange={v => autoRotate(v)} aria-label="每组自动轮换" />
      </div>
      {trouble && <p className="small err" role="status" style={{ marginTop: 8 }}>{note || `${pending} 组代记还没送达，联网后自动补发。`}</p>}
      <div className="row" style={{ marginTop: 12 }}>
        <Button variant="tinted" onClick={() => setOpen(false)}>收起</Button>
        <Button variant="danger" onClick={end}>退出双人</Button>
      </div>
    </aside>
  )
}
