import { useMemo, useState } from 'react'
import { useStore } from '../store/useStore.js'
import { exerciseList, rowName } from '../lib/easy-exercise-list.js'
import { groupByMuscle } from '../lib/easy-exercise-links.js'
import { addToRoutineSheet, customExSheet, exerciseDetailSheet } from '../sheets.jsx'
import EasySubHead from '../components/EasySubHead.jsx'
import EasyExerciseRow from '../components/EasyExerciseRow.jsx'
import Icon from '../components/Icon.jsx'

// 动作库 —— 训练下的二级页。
//
// 和「添加动作」弹窗是同一份清单、同一套排序与名称规范（lib/easy-exercise-list.js）：
// 只列器械地图关联的动作、练过、计划里和自己建的动作，按主要肌群分组。底座那五千多个用不上的
// 动作不在这里出现；搜索框之外没有筛选面板、分类标签与视图切换。

export default function Library() {
  const S = useStore(s => s.S)
  const [q, setQ] = useState('')
  const list = useMemo(() => exerciseList(S, { q }), [S, q])
  const groups = useMemo(() => groupByMuscle(list), [list])
  const qNow = q.trim()

  return (
    <div className="ep-page ep-library">
      <EasySubHead title="动作库" backLabel="训练" backTo="/training"
        summary={qNow ? `「${qNow}」的搜索结果 · ${list.length} 个动作` : `${list.length} 个动作 · 地图关联、练过、计划里与自己建的`} />

      <div className="ep-picker-search">
        <input className="ep-input" type="search" value={q} placeholder="搜动作名称" aria-label="搜索动作"
          onChange={e => setQ(e.target.value)} />
      </div>

      {list.length ? groups.map(group => (
        <section key={group.id || 'other'} aria-label={group.name}>
          <h2 className="ep-day-head">{group.name}</h2>
          <ul className="ep-list-reset ep-picker-list">
            {group.items.map(ex => (
              <li key={ex.id}>
                <EasyExerciseRow ex={ex} actionLabel={`把「${rowName(ex)}」加入计划`}
                  onOpen={e => exerciseDetailSheet(e)} onAction={e => addToRoutineSheet(e)} />
              </li>
            ))}
          </ul>
        </section>
      )) : (
        <p className="ep-note">
          {qNow ? '没有匹配的动作。换个词，或者新建一个。'
            : '还没有动作。练过的、计划里的、器械地图上关联的和自己建的动作会出现在这里。'}
        </p>
      )}

      <button type="button" className="ep-add-link" onClick={() => customExSheet(null, ex => exerciseDetailSheet(ex), qNow)}>
        <Icon name="plus" />新建动作
      </button>
    </div>
  )
}
