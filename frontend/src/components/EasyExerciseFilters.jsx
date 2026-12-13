import { useState } from 'react'
import { togglePick } from '../lib/exercises.js'
import { t } from '../lib/i18n.js'
import { Button } from './ui.jsx'

// 添加动作弹窗与动作库共用的筛选面板：动作类型与器械合并在这一个面板里（产品指令 §8）。
//
// 面板自己记着选了什么（每次点选立刻生效，背后的列表跟着变）；选项由 `filtersFor(选中的类型, 选中的器械)`
// 现算，所以面板里出现的每一项都有结果，不会点进死胡同。

export default function EasyExerciseFilters({ close, cats, eqs, filtersFor, onChange }) {
  const [c, setC] = useState(cats)
  const [e, setE] = useState(eqs)
  const { catOpts, catOn, eqOpts, eqOn } = filtersFor(c, e)
  const set = (nextCats, nextEqs) => { setC(nextCats); setE(nextEqs); onChange(nextCats, nextEqs) }
  return (
    <div className="stack">
      <h3>筛选</h3>
      {catOpts.length > 1 && (
        <>
          <h4 className="sec">动作类型</h4>
          <div className="chips wrap">
            <button type="button" className={'chip' + (!catOn.length ? ' on' : '')} aria-pressed={!catOn.length} onClick={() => set([], e)}>不限</button>
            {catOpts.map(x => (
              <button type="button" key={x} className={'chip' + (catOn.includes(x) ? ' on' : '')} aria-pressed={catOn.includes(x)} onClick={() => set(togglePick(c, x), e)}>{t(x)}</button>
            ))}
          </div>
        </>
      )}
      {eqOpts.length > 1 && (
        <>
          <h4 className="sec">器械</h4>
          <div className="chips wrap">
            <button type="button" className={'chip' + (!eqOn.length ? ' on' : '')} aria-pressed={!eqOn.length} onClick={() => set(c, [])}>不限</button>
            {eqOpts.map(x => (
              <button type="button" key={x} className={'chip' + (eqOn.includes(x) ? ' on' : '')} aria-pressed={eqOn.includes(x)} onClick={() => set(c, togglePick(e, x))}>{t(x)}</button>
            ))}
          </div>
        </>
      )}
      <div className="stack" style={{ marginTop: 8 }}>
        <Button variant="primary" onClick={close}>完成</Button>
        {(catOn.length > 0 || eqOn.length > 0) && (
          <Button variant="tinted" onClick={() => set([], [])}>清除筛选</Button>
        )}
      </div>
    </div>
  )
}
