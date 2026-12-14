import { useEffect, useMemo, useRef, useState } from 'react'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { BODYPARTS, EXIDX, allExercises, warmSearch } from '../lib/exercises.js'
import { exerciseList, filterOptions, recentExercises } from '../lib/easy-exercise-list.js'
import { availableExercises } from '../lib/easy-available-exercises.js'
import { sameMuscleFirst, swapMuscleOf } from '../lib/similar-exercises.js'
import { useSheetKeyboard } from '../lib/use-sheet-keyboard.js'
import { nav } from '../lib/nav.js'
import { t } from '../lib/i18n.js'
import { MUSCLE_NAME } from '../lib/muscles.js'
import { customExSheet, exerciseDetailSheet } from '../sheets.jsx'
import EasyExerciseRow from './EasyExerciseRow.jsx'
import EasyExerciseFilters from './EasyExerciseFilters.jsx'
import { Button, SearchField } from './ui.jsx'
import Icon from './Icon.jsx'

// 动作选择器 —— 普通添加、替换动作、搜索、按肌群筛选与「最近练过」都用它，也只用同一份清单：
// 可用动作（lib/easy-available-exercises.js：当前场馆已启用器材明确关联的动作 + 手动保留的动作）。
// 不再有「常用」页签，也不再有「全部」页签：完整动作库只在管理入口（动作库）里用来补充动作
// （关联到器材、设为手动保留）；管理流程（地图关联动作、合并动作、导入映射）传 scope="library"
// 时才列完整动作库。
//
// 搜索区（搜索框 + 查找方式）固定在弹层顶部，结果列表自己纵向滚动；键盘弹出时沿用弹层已有的
// 键盘与可视视口逻辑（lib/use-sheet-keyboard.js + index.css 的 .sheet:has(.picker-search)）。
// 点动作就是直接添加，不先弹配置；动作详情在每行右侧的信息按钮里。

const PAGE = 30

export default function EasyExercisePicker({ title = '添加动作', onPick, close, onOpen, onMap = null, like = null, scope = 'available' }) {
  const S = useStore(s => s.S)
  const full = scope === 'library'
  const [q, setQ] = useState('')
  // 替换动作从「同肌群」开始；可用清单里没有别的动作练这块肌肉时从「可用动作」开始，不会开在一张空清单上。
  const [tab, setTab] = useState(() => {
    if (!like) return full ? 'all' : 'available'
    const live = useStore.getState().S
    const ex = EXIDX[like] || allExercises(live).find(e => e.id === like) || null
    const poolOf = full ? allExercises(live) : availableExercises(live)
    if (!ex || !sameMuscleFirst(poolOf, ex).length) return full ? 'all' : 'available'
    return 'same'
  })
  const [bp, setBp] = useState('')
  const [cats, setCats] = useState([])
  const [eqs, setEqs] = useState([])
  const [shown, setShown] = useState(PAGE)
  const inputRef = useRef(null)
  // 键盘弹出时把弹层抬到键盘之上并按可视视口封顶（lib/use-sheet-keyboard.js）。
  useSheetKeyboard(inputRef)
  // 搜索词在第一次按键之前就准备好（lib/exercises.js warmSearch），第一次输入不卡。
  useEffect(() => { warmSearch(allExercises(useStore.getState().S)) }, [])

  const qNow = q.trim()
  // 可用清单每次从状态现算：切换场馆或停用器材之后，这里跟着变。
  const pool = useMemo(() => (full ? null : availableExercises(S)), [S, full])
  // 替换动作：默认只列可用清单里练同一块肌肉的动作（同器械的在前）。
  const likeEx = like ? (EXIDX[like] || allExercises(S).find(e => e.id === like) || null) : null
  const same = useMemo(() => (likeEx ? sameMuscleFirst(pool || allExercises(S), likeEx) : []), [S, likeEx, pool])
  const sameTg = likeEx ? swapMuscleOf(likeEx) : ''
  const scopedBp = tab === 'muscle' && !qNow ? bp : ''
  const scopeAll = tab === 'same' && !qNow ? same : null
  const { list, hidden, catOn, eqOn, profile } = useMemo(
    () => exerciseList(S, { q, bp: scopedBp, cats, eqs, all: scopeAll, available: !full }),
    [S, q, scopedBp, cats, eqs, scopeAll, full])
  // 「最近练过」也只用可用清单：已经隐藏的动作不会从这里再出现。
  const recent = useMemo(() => (tab === 'recent' && !qNow ? recentExercises(S, { all: pool }) : []), [S, tab, qNow, pool])
  const filtersOn = catOn.length + eqOn.length
  const filtersFor = (nextCats, nextEqs) => filterOptions(S, { q, bp: scopedBp, cats: nextCats, eqs: nextEqs, all: scopeAll, available: !full })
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
  const plain = tab === 'recent'
  const items = qNow || !plain ? list : recent
  const canFilter = qNow || !plain
  const tabs = [
    likeEx && same.length > 0 && { key: 'same', label: '同肌群' },
    full ? { key: 'all', label: '全部' } : { key: 'available', label: '可用动作' },
    !full && { key: 'recent', label: '最近练过' },
    { key: 'muscle', label: '按肌群' },
  ].filter(Boolean)
  const caption = qNow ? `「${qNow}」的搜索结果`
    : tab === 'same' ? `练同一块肌肉的动作（${t(MUSCLE_NAME[sameTg] || sameTg)}）`
      : tab === 'muscle' ? (bp ? `${t(bp)}的动作` : '按肌群挑动作')
        : full ? '全部动作' : '当前场馆可用的动作'
  const empty = qNow ? '没有匹配的动作。换个词，或者放宽筛选。'
    : tab === 'same' ? '可用动作里没有练同一块肌肉的。'
      : tab === 'recent' ? '最近 30 天没有练过可用动作。'
        : !full && !pool.length ? '当前场馆还没有可用动作。到动作库里把动作关联到器材，或设为手动保留。'
          : '没有匹配的动作。'

  return (
    <div className="ep-picker">
      <h3 style={{ margin: 0 }}>{title}</h3>

      {/* 搜索区固定在弹层里：搜索框与查找方式不随列表滚动。 */}
      <div className="picker-search ep-picker-head">
        <SearchField ref={inputRef} value={q} onChange={e => { setQ(e.target.value); setShown(PAGE) }} onClear={() => setQ('')}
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
      </div>

      {/* 结果列表承担纵向滚动。 */}
      <div className="ep-picker-scroll">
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

        <div className="ep-picker-foot">
          <Button variant="ghost" icon="plus" onClick={() => customExSheet(null, ex => onPick(ex, true), qNow)}>自定义动作</Button>
          {!full && <Button variant="ghost" icon="list" onClick={() => { close?.(); nav('/library') }}>到动作库补充动作</Button>}
        </div>
      </div>
    </div>
  )
}

/**
 * 打开动作选择器；`onPick(ex, quick)` 在点动作行（或刚建好自定义动作）时调用。
 * `onMap` 给了才会出现「地图」入口；`like` 是被替换动作的 id（选择器默认只列同肌群的可用动作）。
 * `scope="library"` 只给管理流程用（地图关联动作、合并动作、导入映射）：列完整动作库。
 */
export function openEasyExercisePicker({ title, onPick, onOpen, onMap, like, scope }) {
  return useUI.getState().openSheet(close => (
    <EasyExercisePicker title={title} onPick={onPick} close={close} onOpen={onOpen} onMap={onMap} like={like} scope={scope} />
  ))
}
