import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { exOr } from '../lib/exercises.js'
import { exerciseNameFor, exerciseNameClass } from '../lib/i18n.js'
import { modeOf } from '../lib/history.js'
import { isWarmupRow, isSideSet } from '../lib/workout-model.js'
import { exUnitOf, viewEntry } from '../lib/ex-unit.js'
import { speedUnitOf } from '../lib/speed.js'
import { liveActive, lastLine } from '../lib/easy-today.js'
import { toggleRow, setRowField, addRow, removeRow, addWarmup } from '../lib/easy-quick-record.js'
import { exerciseDetailSheet } from '../sheets.jsx'
import Icon from './Icon.jsx'

// 记组面板 —— 训练首页点开一个动作后出现的底部操作面板。
//
// 训练首页只留动作清单；重量、次数、勾选完成、加组、加热身组、动作指导、上次重量参考都在这里。
// 写的仍然是底座唯一的那份进行中会话（S.active）：勾一组、加一组、改重量与进训练页记一组结果一致，
// 保存走训练页同一条路（lib/easy-quick-record.js）。勾选完成后休息计时由底座的休息条接手。

const list = v => (Array.isArray(v) ? v : [])

/** 一个数字输入：显示动作自己单位下的值，敲进去就写；清空时不写（失焦后回到原值）。 */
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

export default function EasySetPanel({ exId, idx = -1, close }) {
  const nav = useNavigate()
  const S = useStore(s => s.S)
  const A = liveActive(S)
  const entries = list(A?.entries)
  // 预览时没有下标（idx < 0）：按动作 id 找进行中会话里的那一条。
  const at = idx >= 0 && entries[idx]?.id === exId ? idx : entries.findIndex(e => e?.id === exId)
  const stored = at >= 0 ? entries[at] : null
  const ex = exOr(exId)
  const name = ex ? exerciseNameFor(ex) : exId
  const unit = exUnitOf(S, exId)

  if (!stored) {
    return <>
      <h3 className="ep-panel-title">{name}</h3>
      <p className="ep-note" style={{ marginTop: 0 }}>这个动作已经不在当前训练里。</p>
      <div className="ep-actions">
        <button type="button" className="ep-btn ep-btn-primary" onClick={close}>完成</button>
      </div>
    </>
  }

  const entry = viewEntry(S, stored)
  const sets = list(entry.sets)
  const mode = modeOf({ ...(entry.target || {}), id: exId })
  const last = lastLine(S, stored, { speedUnit: speedUnitOf(S) })
  let n = 0

  return <>
    <h3 className={'ep-panel-title ' + exerciseNameClass(ex)}>{name}</h3>
    {last && <p className="ep-set-last">{last}</p>}
    <div className="ep-set-editor">
      {sets.map((set, i) => {
        const warm = isWarmupRow(set)
        if (!warm) n += 1
        const label = warm ? '热身' : `第 ${n} 组`
        const side = isSideSet(set)
        return (
          <div key={i} className="ep-set-row" data-done={set.done || undefined} data-warmup={warm || undefined}>
            <span className="ep-set-n">{warm ? '热' : n}</span>
            {side ? (
              <div className="ep-set-sides">
                {['L', 'R'].map(k => (
                  <div key={k} className="ep-set-side">
                    <span className="ep-set-side-k">{k === 'L' ? '左' : '右'}</span>
                    <NumField value={set.sides[k].w} label={`${name} ${label}${k === 'L' ? '左' : '右'}重量`} onCommit={v => setRowField(at, i, 'w', v, k)} />
                    <span className="ep-set-unit">{unit}</span>
                    <NumField value={set.sides[k].r} integer label={`${name} ${label}${k === 'L' ? '左' : '右'}次数`} onCommit={v => setRowField(at, i, 'r', v, k)} />
                    <span className="ep-set-unit">次</span>
                    <button
                      type="button"
                      className="ep-set-check"
                      aria-pressed={set.sides[k].done === true}
                      aria-label={`${name} ${label}${k === 'L' ? '左' : '右'}完成`}
                      onClick={() => toggleRow(at, i, k)}
                    ><Icon name="check" /></button>
                  </div>
                ))}
              </div>
            ) : (
              <>
                {mode !== 'cardio' && mode !== 'time' && (
                  <>
                    <NumField value={set.w} label={`${name} ${label}重量`} onCommit={v => setRowField(at, i, 'w', v)} />
                    <span className="ep-set-unit">{unit}</span>
                  </>
                )}
                {mode === 'reps' && (
                  <>
                    <NumField value={set.r} integer label={`${name} ${label}次数`} onCommit={v => setRowField(at, i, 'r', v)} />
                    <span className="ep-set-unit">次</span>
                  </>
                )}
                {mode === 'time' && (
                  <>
                    <NumField value={set.sec} integer label={`${name} ${label}秒数`} onCommit={v => setRowField(at, i, 'sec', v)} />
                    <span className="ep-set-unit">秒</span>
                  </>
                )}
                {mode === 'cardio' && (
                  <>
                    <NumField value={set.min} integer label={`${name} ${label}分钟`} onCommit={v => setRowField(at, i, 'min', v)} />
                    <span className="ep-set-unit">分钟</span>
                  </>
                )}
                {mode === 'distance' && (
                  <>
                    <NumField value={set.m} label={`${name} ${label}距离`} onCommit={v => setRowField(at, i, 'm', v)} />
                    <span className="ep-set-unit">米</span>
                  </>
                )}
                <button
                  type="button"
                  className="ep-set-check"
                  aria-pressed={set.done === true}
                  aria-label={`${name} ${label}完成`}
                  onClick={() => toggleRow(at, i)}
                ><Icon name="check" /></button>
              </>
            )}
            <button type="button" className="ep-set-del" aria-label={`删除${name}${label}`} onClick={() => removeRow(at, i)}><Icon name="xmark" /></button>
          </div>
        )
      })}
    </div>
    <div className="ep-set-actions">
      <button type="button" className="ep-btn" onClick={() => addRow(at)}>加一组</button>
      <button type="button" className="ep-btn" onClick={() => addWarmup(at)}>加热身组</button>
    </div>
    <div className="ep-set-links">
      <button type="button" className="ep-link" onClick={() => exerciseDetailSheet(ex)}>动作指导</button>
      <button type="button" className="ep-link" onClick={() => { close(); nav('/workout') }}>完整训练页</button>
    </div>
    <div className="ep-actions" style={{ marginTop: 6 }}>
      <button type="button" className="ep-btn ep-btn-primary" onClick={close}>完成</button>
    </div>
  </>
}
