import { Suspense, lazy, useEffect, useMemo, useState } from 'react'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { useDuo } from '../store/useDuo.js'
import { exOr } from '../lib/exercises.js'
import { exerciseNameFor, exerciseNameClass } from '../lib/i18n.js'
import { setLabel } from '../lib/history.js'
import { isWarmupRow, isSideSet } from '../lib/workout-model.js'
import { exUnitOf, viewEntry } from '../lib/ex-unit.js'
import { speedUnitOf } from '../lib/speed.js'
import { restSecFor } from '../lib/supersetFlow.js'
import { traineeOf } from '../lib/easy-duo.js'
import { liveActive, lastLine, todayIds } from '../lib/easy-today.js'
import { startToday, toggleRow } from '../lib/easy-quick-record.js'
import { buildCombinedEntries } from '../lib/session-merge.js'
import { todayISO } from '../lib/format.js'
import { Button, Check } from './ui.jsx'

// 单动作记录弹层 —— 训练首页点开一个动作后出现的底部面板，也是今天训练唯一的记组界面。
//
// 三种样子，只有一种会同时出现：
//   · 正在练：这个动作的原生记录块（views/Workout.jsx 的 ActiveWorkout，embedded），勾组、改重量
//     次数、加组删组、加热身组、更换同肌群动作、动作备注、历史都在这里；休息计时由底座的休息条接手。
//   · 还没开始：只读的计划预览（今天排的几组、建议重量、上次记录）。点任意一组的勾选才建立会话，
//     然后切到原生记录块——浏览、搜索、查看动作都不建立会话。
//   · 双人训练轮到搭子：记搭子这一组（他有自己的重量和次数），记完按设置自动换回我。
//
// 写的始终是底座唯一的那份进行中会话（S.active），保存走训练首页的「结束并保存」。

const list = v => (Array.isArray(v) ? v : [])
const store = () => useStore.getState()

// 原生记录块按需加载：只有真正记组时才需要它，训练首页本身不背着它。
const NativeBlock = lazy(() => import('../views/Workout.jsx').then(m => ({ default: m.ActiveWorkout })))

/** 一个数字输入：显示当前值，敲进去就写；清空时不写（失焦后回到原值）。 */
function NumField({ value, label, integer = false, onCommit }) {
  const shown = value == null || Number.isNaN(Number(value)) ? '' : String(value)
  const [text, setText] = useState(shown)
  const [focused, setFocused] = useState(false)
  useEffect(() => { if (!focused) setText(shown) }, [shown, focused])
  return (
    <input
      className="ep-set-input"
      type="text"
      inputMode={integer ? 'numeric' : 'decimal'}
      aria-label={label}
      value={text}
      onFocus={() => setFocused(true)}
      onBlur={() => { setFocused(false); setText(shown) }}
      onChange={e => {
        const raw = e.target.value
        setText(raw)
        const n = Number(raw)
        if (raw.trim() !== '' && Number.isFinite(n) && n >= 0) onCommit(integer ? Math.round(n) : n)
      }}
    />
  )
}

function LiveBlock({ idx, close }) {
  return <>
    <Suspense fallback={<p className="small dim">正在打开…</p>}>
      <NativeBlock embedded only={idx} />
    </Suspense>
    <Button variant="primary" onClick={close} style={{ marginTop: 10 }}>完成</Button>
  </>
}

/** 还没开始：今天排的这个动作的几组，只读。点勾选才建立会话并记下这一组。 */
function PlannedPreview({ exId, close }) {
  const S = useStore(s => s.S)
  const ex = exOr(exId)
  const name = ex ? exerciseNameFor(ex) : exId
  const today = todayISO()
  const speedUnit = speedUnitOf(S)
  const unit = exUnitOf(S, exId)
  // 正在编辑历史记录 / 补记过去的训练时不能开新的一堂：直说，不建会话。
  const editing = !!S.active
  const plan = useMemo(() => {
    const ids = todayIds(S, today)
    const entries = ids ? buildCombinedEntries(S, ids).entries : []
    const at = entries.findIndex(e => e?.id === exId)
    return { at, entry: at >= 0 ? viewEntry(S, entries[at]) : null }
  }, [S, exId, today])

  const tick = (i, side) => {
    if (!startToday(todayIds(store().S))) return
    const at = liveActive(store().S)?.entries.findIndex(e => e?.id === exId) ?? -1
    if (at >= 0) toggleRow(at, i, side)
  }

  if (editing) return <>
    <h3 className={exerciseNameClass(ex)}>{name}</h3>
    <p className="small dim">正在编辑另一条训练记录。先保存或放弃它，再开始今天这堂。</p>
    <Button variant="primary" onClick={close} style={{ marginTop: 12 }}>完成</Button>
  </>

  if (!plan.entry) return <>
    <h3 className={exerciseNameClass(ex)}>{name}</h3>
    <p className="small dim">这个动作不在今天的计划里。</p>
    <Button variant="primary" onClick={close} style={{ marginTop: 12 }}>完成</Button>
  </>

  const entry = plan.entry
  const last = lastLine(S, entry, { speedUnit })
  let n = 0
  return <>
    <h3 className={exerciseNameClass(ex)}>{name}</h3>
    {last && <p className="small dim" style={{ margin: '-8px 0 10px' }}>{last}</p>}
    <div className="ep-set-editor">
      {list(entry.sets).map((set, i) => {
        const warm = isWarmupRow(set)
        if (!warm) n += 1
        const label = warm ? '热身' : `第 ${n} 组`
        const row = (key, side) => (
          <div key={key} className="ep-set-row" data-warmup={warm || undefined}>
            <span className="ep-set-n">{warm ? '热' : n}</span>
            {side && <span className="ep-set-side-k">{side === 'L' ? '左' : '右'}</span>}
            <span className="ep-set-plan">{setLabel(exId, side ? { ...set, w: set.sides[side].w, r: set.sides[side].r } : set, entry.target, speedUnit, unit)}</span>
            <Check checked={false} onChange={() => tick(i, side)} label={`完成${name}${label}${side ? (side === 'L' ? '左' : '右') : ''}`} />
          </div>
        )
        if (isSideSet(set)) return ['L', 'R'].map(side => row(i + side, side))
        return row(i, null)
      })}
    </div>
    <p className="small dim" style={{ margin: 0 }}>点一组后面的勾，开始记录。</p>
    <Button variant="primary" onClick={close} style={{ marginTop: 10 }}>完成</Button>
  </>
}

/** 双人训练轮到搭子：记的是搭子的这一组（他自己的重量和次数），不是我这一堂里的组。 */
function PartnerTurn({ exId, close }) {
  const S = useStore(s => s.S)
  const session = useDuo(s => s.session)
  const record = useDuo(s => s.recordPartnerSet)
  const lastFor = useDuo(s => s.lastFor)
  const ex = exOr(exId)
  const name = ex ? exerciseNameFor(ex) : exId
  const partner = traineeOf(session, 'partner')
  const who = partner.name || '搭子'
  const unit = exUnitOf(S, exId)
  const last = lastFor(exId)
  const [w, setW] = useState(last?.w != null ? String(last.w) : '')
  const [r, setR] = useState(last?.r != null ? String(last.r) : '')
  const entry = liveActive(S)?.entries.find(e => e?.id === exId)
  const weight = Number(w)
  const reps = Number(r)
  const valid = w.trim() !== '' && Number.isFinite(weight) && weight >= 0 && Number.isSafeInteger(reps) && reps > 0
  const save = () => {
    if (!valid) return
    const rec = record({ exId, set: { w: weight, r: reps }, restSec: entry ? restSecFor([entry], [0], S.restSec) : S.restSec })
    if (rec) useUI.getState().toast(`已记下${who}的这一组`)
  }
  return <>
    <h3 className={exerciseNameClass(ex)}>{name}</h3>
    <p className="small dim" style={{ margin: '-8px 0 10px' }}>现在记的是{who}的这一组，他有自己的重量和次数。</p>
    <div className="ep-set-editor">
      <div className="ep-set-row">
        <span className="ep-set-n">1</span>
        <NumField value={w} label={`${who}的重量`} onCommit={v => setW(String(v))} />
        <span className="ep-set-unit">{unit}</span>
        <NumField value={r} integer label={`${who}的次数`} onCommit={v => setR(String(v))} />
        <span className="ep-set-unit">次</span>
        <Check checked={false} onChange={save} label={`完成${who}的这一组`} />
      </div>
    </div>
    {last && <p className="small dim" style={{ margin: 0 }}>上次代记 {last.w ?? '–'} × {last.r ?? '–'}（{last.d}）。</p>}
    <Button variant="primary" onClick={close} style={{ marginTop: 10 }}>完成</Button>
  </>
}

export default function EasySetPanel({ exId, idx = -1, close }) {
  const S = useStore(s => s.S)
  const A = liveActive(S)
  const entries = list(A?.entries)
  // 预览时没有下标（idx < 0）：按动作 id 找进行中会话里的那一条。
  const at = A ? (idx >= 0 && entries[idx]?.id === exId ? idx : entries.findIndex(e => e?.id === exId)) : -1
  const partnerTurn = useDuo(s => !!s.session?.on && s.session.current === 'partner')
  if (partnerTurn) return <PartnerTurn exId={exId} close={close} />
  if (at >= 0) return <LiveBlock idx={at} close={close} />
  return <PlannedPreview exId={exId} close={close} />
}
