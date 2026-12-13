import { useState } from 'react'
import { togglePick } from '../lib/exercises.js'
import { t } from '../lib/i18n.js'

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
    <div className="ep-picker-filters">
      <h3 className="ep-picker-title">筛选</h3>
      {catOpts.length > 1 && (
        <>
          <h4 className="ep-picker-fhead">动作类型</h4>
          <div className="ep-chips">
            <button type="button" className="ep-chip" aria-pressed={!catOn.length} data-on={!catOn.length || undefined} onClick={() => set([], e)}>不限</button>
            {catOpts.map(x => (
              <button type="button" key={x} className="ep-chip" aria-pressed={catOn.includes(x)} data-on={catOn.includes(x) || undefined} onClick={() => set(togglePick(c, x), e)}>{t(x)}</button>
            ))}
          </div>
        </>
      )}
      {eqOpts.length > 1 && (
        <>
          <h4 className="ep-picker-fhead">器械</h4>
          <div className="ep-chips">
            <button type="button" className="ep-chip" aria-pressed={!eqOn.length} data-on={!eqOn.length || undefined} onClick={() => set(c, [])}>不限</button>
            {eqOpts.map(x => (
              <button type="button" key={x} className="ep-chip" aria-pressed={eqOn.includes(x)} data-on={eqOn.includes(x) || undefined} onClick={() => set(c, togglePick(e, x))}>{t(x)}</button>
            ))}
          </div>
        </>
      )}
      <div className="ep-actions" style={{ marginTop: 16 }}>
        <button type="button" className="ep-btn ep-btn-primary" onClick={close}>完成</button>
        {(catOn.length > 0 || eqOn.length > 0) && (
          <button type="button" className="ep-btn" onClick={() => set([], [])}>清除筛选</button>
        )}
      </div>
    </div>
  )
}
