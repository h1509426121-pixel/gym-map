import { useMemo, useState } from 'react'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { exerciseList, homeSections } from '../lib/easy-exercise-list.js'
import { customExSheet, exerciseDetailSheet } from '../sheets.jsx'
import EasyExerciseRow from './EasyExerciseRow.jsx'
import Icon from './Icon.jsx'

// 添加动作 —— 今日训练、周计划某一天、模板编辑共用的同一个选择器。
//
// 整个弹窗只有三样东西：一个搜索框、旁边一个「器械地图」入口、下面按用途分好的几小段
// （最近使用 / 常用动作 / 计划里的动作 / 器械地图上的动作，一台器械一段 / 自己建的动作）。
// 没有占位图片、没有筛选面板、没有分类标签、没有视图切换——要找什么，搜一下，或者从地图上点一台器械。
// 清单的来源只有一处（lib/easy-exercise-links.js）：地图关联、练过、计划里与自己建的动作。
//
// 器械地图不是必须步骤：自由重量、自重与自定义动作都能在这里直接添加。

export default function EasyExercisePicker({ title = '添加动作', onPick, close, actionIcon = 'plus', actionLabel, onOpen, onMap = null, planIds = null }) {
  const S = useStore(s => s.S)
  const [q, setQ] = useState('')
  const qNow = q.trim()
  const home = useMemo(() => homeSections(S, { planIds }), [S, planIds])
  const results = useMemo(() => (qNow ? exerciseList(S, { q }) : []), [S, q])
  const rows = items => (
    <ul className="ep-list-reset ep-picker-list" aria-label="动作">
      {items.map(ex => (
        <li key={ex.id}>
          <EasyExerciseRow ex={ex} actionIcon={actionIcon} actionLabel={actionLabel}
            onOpen={onOpen || (e => exerciseDetailSheet(e))} onAction={e => onPick(e, true)} />
        </li>
      ))}
    </ul>
  )

  return (
    <div className="ep-picker">
      <div className="ep-picker-head">
        <h3 className="ep-picker-title">{title}</h3>
        <span className="ep-picker-links">
          <button type="button" className="ep-link" onClick={() => customExSheet(null, ex => onPick(ex, true), qNow)}>新建动作</button>
        </span>
      </div>

      <div className="ep-picker-search">
        <input className="ep-input" type="search" value={q} placeholder="搜动作名称" aria-label="搜索动作"
          onChange={e => setQ(e.target.value)} />
        {onMap && (
          <button type="button" className="ep-btn ep-picker-filter" onClick={() => { close?.(); onMap() }}>
            <Icon name="map" />器械地图
          </button>
        )}
      </div>

      {qNow ? (
        results.length
          ? rows(results)
          : <p className="ep-note">没有匹配的动作。换个词，或者新建一个。</p>
      ) : home.length ? home.map(sec => (
        <section key={sec.key} className="ep-picker-sec" aria-label={sec.title}>
          <h4 className="ep-picker-sec-h">{sec.title}</h4>
          {rows(sec.items)}
        </section>
      )) : (
        <p className="ep-note">还没有可添加的动作。从器械地图选一台器械，或者新建一个动作。</p>
      )}
    </div>
  )
}

/**
 * 打开添加动作弹窗；`onPick(ex, quick)` 只在点右侧按钮（或刚建好自定义动作）时调用。
 * `onMap` 给了才会出现「器械地图」入口；`planIds` 是首屏「计划里的动作」那一段要用的动作。
 */
export function openEasyExercisePicker({ title, onPick, actionIcon, actionLabel, onOpen, onMap, planIds }) {
  return useUI.getState().openSheet(close => (
    <EasyExercisePicker title={title} onPick={onPick} close={close} actionIcon={actionIcon} actionLabel={actionLabel}
      onOpen={onOpen} onMap={onMap} planIds={planIds} />
  ))
}
