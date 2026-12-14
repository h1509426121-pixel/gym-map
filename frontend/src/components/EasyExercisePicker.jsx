import { useEffect, useMemo, useState } from 'react'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { BODYPARTS, EXIDX, allExercises, warmSearch } from '../lib/exercises.js'
import { exerciseList, filterOptions, frequentExercises, recentExercises } from '../lib/easy-exercise-list.js'
import { sameMuscleFirst, swapMuscleOf } from '../lib/similar-exercises.js'
import { t } from '../lib/i18n.js'
import { MUSCLE_NAME } from '../lib/muscles.js'
import { customExSheet, exerciseDetailSheet } from '../sheets.jsx'
import EasyExerciseRow from './EasyExerciseRow.jsx'
import EasyExerciseFilters from './EasyExerciseFilters.jsx'
import { Button, SearchField } from './ui.jsx'
import Icon from './Icon.jsx'

// 添加动作 —— 全软件唯一的一个动作选择器（今日训练、周计划、模板、替换动作都用它）。
//
// 只有一条路：搜索框 + 几个页签（常用 / 最近练过 / 全部 / 按肌群；替换动作时多一个「同肌群」；
// 发起方给了地图入口时多一个「地图」）+ 一份清单。点动作就是直接添加，不先弹配置；动作详情在
// 每行右侧的信息按钮里。器械与动作类型收在「筛选」面板里，没有收藏 / 已选 / 卡片列表切换。
// 排序、搜索、名称规范与动作库共用 lib/easy-exercise-list.js。

const PAGE = 30

export default function EasyExercisePicker({ title = '添加动作', onPick, close, onOpen, onMap = null, like = null }) {
  const S = useStore(s => s.S)
  const [q, setQ] = useState('')
  // 替换动作从「同肌群」开始；没有别的动作练这块肌肉时直接从「全部」开始，替换不会开在一张空清单上。
  const [tab, setTab] = useState(() => {
    if (!like) return 'frequent'
    const live = useStore.getState().S
    const ex = EXIDX[like] || allExercises(live).find(e => e.id === like) || null
    return ex && sameMuscleFirst(allExercises(live), ex).length ? 'same' : 'all'
  })
  const [bp, setBp] = useState('')
  const [cats, setCats] = useState([])
  const [eqs, setEqs] = useState([])
  const [shown, setShown] = useState(PAGE)
  // 搜索词在第一次按键之前就准备好（lib/exercises.js warmSearch），第一次输入不卡。
  useEffect(() => { warmSearch(allExercises(useStore.getState().S)) }, [])

  const qNow = q.trim()
  // 替换动作：默认只列练同一块肌肉的动作（同器械的在前），「全部」页签里是所有动作。
  const likeEx = like ? (EXIDX[like] || allExercises(S).find(e => e.id === like) || null) : null
  const same = useMemo(() => (likeEx ? sameMuscleFirst(allExercises(S), likeEx) : []), [S, likeEx])
  const sameTg = likeEx ? swapMuscleOf(likeEx) : ''
  const scopedBp = tab === 'muscle' && !qNow ? bp : ''
  const scopeAll = tab === 'same' && !qNow ? same : null
  const { list, hidden, catOn, eqOn, profile } = useMemo(
    () => exerciseList(S, { q, bp: scopedBp, cats, eqs, all: scopeAll }),
    [S, q, scopedBp, cats, eqs, scopeAll])
  const frequent = useMemo(() => (tab === 'frequent' && !qNow ? frequentExercises(S) : []), [S, tab, qNow])
  const recent = useMemo(() => (tab === 'recent' && !qNow ? recentExercises(S) : []), [S, tab, qNow])
  const filtersOn = catOn.length + eqOn.length
  const filtersFor = (nextCats, nextEqs) => filterOptions(S, { q, bp: scopedBp, cats: nextCats, eqs: nextEqs, all: scopeAll })
  const openFilters = () => useUI.getState().openSheet(c => (
    <EasyExerciseFilters close={c} cats={cats} eqs={eqs} filtersFor={filtersFor}
      onChange={(nextCats, nextEqs) => { setCats(nextCats); setEqs(nextEqs); setShown(PAGE) }} />
  ))

  const go = next => { setTab(next); setQ(''); setShown(PAGE) }
  const rows = items => (
    <div className="ep-picker-list" aria-label="动作">
      {items.map(ex => (
        <EasyExerciseRow key={ex.id} ex={ex} onOpen={onOpen || (e => exerciseDetailSheet(e))} onAction={e => onPick(e, true)} />
      ))}
    </div>
  )
  const plain = tab === 'frequent' || tab === 'recent'
  const items = qNow || !plain ? list : tab === 'frequent' ? frequent : recent
  const canFilter = qNow || !plain
  const tabs = [
    likeEx && same.length > 0 && { key: 'same', label: '同肌群' },
    { key: 'frequent', label: '常用' },
    { key: 'recent', label: '最近练过' },
    { key: 'all', label: '全部' },
    { key: 'muscle', label: '按肌群' },
  ].filter(Boolean)
  const caption = qNow ? `「${qNow}」的搜索结果`
    : tab === 'same' ? `练同一块肌肉的动作（${t(MUSCLE_NAME[sameTg] || sameTg)}）`
      : tab === 'muscle' ? (bp ? `${t(bp)}的动作` : '按肌群挑动作')
        : '全部动作'
  const empty = qNow ? '没有匹配的动作。换个词，或者放宽筛选。'
    : tab === 'frequent' ? '还没有常用的动作。练过、收藏过或放进计划的动作会出现在这里。'
      : tab === 'recent' ? '最近 30 天没有练过动作。'
        : tab === 'same' ? '没有练同一块肌肉的动作，到「全部」里看看。'
          : '没有匹配的动作。'

  return (
    <div className="ep-picker">
      <h3 style={{ margin: 0 }}>{title}</h3>

      <SearchField value={q} onChange={e => { setQ(e.target.value); setShown(PAGE) }} onClear={() => setQ('')}
        placeholder="搜索动作" aria-label="搜索动作" inputMode="search" />

      <div className="chips" role="group" aria-label="查找动作的方式">
        {tabs.map(x => (
          <button key={x.key} type="button" className={'chip' + (tab === x.key && !qNow ? ' on' : '')} aria-pressed={tab === x.key && !qNow}
            onClick={() => go(x.key)}>{x.label}</button>
        ))}
        {onMap && (
          <button type="button" className="chip" onClick={() => { close?.(); onMap() }}><Icon name="map" /> 地图</button>
        )}
      </div>

      {tab === 'muscle' && !qNow && (
        <div className="chips wrap" role="group" aria-label="肌群">
          {BODYPARTS.map(b => (
            <button key={b} type="button" className={'chip' + (bp === b ? ' on' : '')} aria-pressed={bp === b}
              onClick={() => { setBp(bp === b ? '' : b); setShown(PAGE) }}>{t(b)}</button>
          ))}
        </div>
      )}

      {canFilter && (
        <div className="row between">
          <span className="small dim">{caption}</span>
          <Button size="sm" icon="slider" aria-haspopup="dialog" onClick={openFilters}>筛选{filtersOn ? `（${filtersOn}）` : ''}</Button>
        </div>
      )}

      {items.length
        ? rows(items.slice(0, shown))
        : <p className="small dim">{empty}</p>}
      {items.length > shown && <Button variant="tinted" onClick={() => setShown(n => n + PAGE)}>显示更多</Button>}
      {canFilter && profile && <p className="small dim">只列出「{profile.name}」里有的器械。</p>}
      {hidden > 0 && <p className="small dim">还有 {hidden} 个匹配的动作不在当前场馆的器械里。</p>}

      <Button variant="ghost" icon="plus" onClick={() => customExSheet(null, ex => onPick(ex, true), qNow)}>自定义动作</Button>
    </div>
  )
}

/**
 * 打开添加动作弹窗；`onPick(ex, quick)` 在点动作行（或刚建好自定义动作）时调用。
 * `onMap` 给了才会出现「地图」入口；`like` 是被替换动作的 id（选择器默认只列同肌群动作）。
 */
export function openEasyExercisePicker({ title, onPick, onOpen, onMap, like }) {
  return useUI.getState().openSheet(close => (
    <EasyExercisePicker title={title} onPick={onPick} close={close} onOpen={onOpen} onMap={onMap} like={like} />
  ))
}
