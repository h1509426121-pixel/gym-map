import { useEffect, useMemo, useRef, useState } from 'react'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { BODYPARTS, allExercises, warmSearch } from '../lib/exercises.js'
import { exerciseList, filterOptions, homeSections, frequentExercises } from '../lib/easy-exercise-list.js'
import { t } from '../lib/i18n.js'
import { customExSheet, exerciseDetailSheet } from '../sheets.jsx'
import EasyExerciseRow from './EasyExerciseRow.jsx'
import EasyExerciseFilters from './EasyExerciseFilters.jsx'
import { Button, SearchField } from './ui.jsx'
import Icon from './Icon.jsx'

// 添加动作 —— 今日训练、周计划、模板编辑共用的同一个选择器（产品指令 §2、§3）。
//
// 首屏只回答「我现在想加什么」：
//   三个入口（常用动作 / 按肌群 / 器械地图）+ 四小段（最近使用、常用动作、计划里的动作、少量推荐）
// 不一打开就铺几百个动作；搜索与新建动作在标题右侧，不占首屏。完整动作库通过搜索、分类和
// 「查看全部动作」进入。排序、搜索、名称规范与动作库共用 lib/easy-exercise-list.js。
//
// 器械地图不是必须步骤：自由重量、自重与自定义动作都能在这里直接添加。

const PAGE = 30
const VIEW_TITLE = { frequent: '常用动作', muscle: '按肌群', all: '全部动作' }
// 首屏不显示完整清单时用的空结果（同一个对象，不让页面因为新数组重绘）。
const NO_LIST = { list: [], hidden: 0, catOn: [], eqOn: [], profile: null }

export default function EasyExercisePicker({ title = '添加动作', onPick, close, actionIcon = 'plus', actionLabel, onOpen, onMap = null, planIds = null }) {
  const S = useStore(s => s.S)
  const [q, setQ] = useState('')
  const [view, setView] = useState('home')
  const [bp, setBp] = useState('')
  const [cats, setCats] = useState([])
  const [eqs, setEqs] = useState([])
  const [shown, setShown] = useState(PAGE)
  const [searching, setSearching] = useState(false)
  const searchRef = useRef(null)
  // 搜索词在第一次按键之前就准备好（lib/exercises.js warmSearch），第一次输入不卡。
  useEffect(() => { warmSearch(allExercises(useStore.getState().S)) }, [])
  useEffect(() => { if (searching) searchRef.current?.focus() }, [searching])

  const qNow = q.trim()
  const showHome = view === 'home' && !qNow
  // 首屏只有四小段，不需要完整清单：算完整清单是把整个动作库（约 5600 个）排一遍序，
  // 实测 4× CPU 降速下打开弹窗要卡 1.5 s。搜索、按肌群、全部动作、常用动作这几种视图才去算。
  const home = useMemo(() => (showHome ? homeSections(S, { planIds }) : []), [showHome, S, planIds])
  const frequent = useMemo(() => (view === 'frequent' && !qNow ? frequentExercises(S) : []), [S, view, qNow])
  const scopedBp = view === 'muscle' ? bp : ''
  const { list, hidden, catOn, eqOn, profile } = useMemo(
    () => (showHome ? NO_LIST : exerciseList(S, { q, bp: scopedBp, cats, eqs })),
    [showHome, S, q, scopedBp, cats, eqs])
  const filtersOn = catOn.length + eqOn.length
  const filtersFor = (nextCats, nextEqs) => filterOptions(S, { q, bp: scopedBp, cats: nextCats, eqs: nextEqs })
  const openFilters = () => useUI.getState().openSheet(c => (
    <EasyExerciseFilters close={c} cats={cats} eqs={eqs} filtersFor={filtersFor}
      onChange={(nextCats, nextEqs) => { setCats(nextCats); setEqs(nextEqs); setShown(PAGE) }} />
  ))

  const go = next => { setView(next); setQ(''); setSearching(false); setShown(PAGE) }
  const rows = items => (
    <div className="ep-picker-list" aria-label="动作">
      {items.map(ex => (
        <EasyExerciseRow key={ex.id} ex={ex} actionIcon={actionIcon} actionLabel={actionLabel}
          onOpen={onOpen || (e => exerciseDetailSheet(e))} onAction={e => onPick(e, true)} />
      ))}
    </div>
  )

  const items = qNow ? list : view === 'frequent' ? frequent : view === 'home' ? [] : list

  return (
    <div className="ep-picker">
      <div className="row between">
        <h3 style={{ margin: 0 }}>{title}</h3>
        <span className="row ep-picker-links" style={{ gap: 4 }}>
          <Button variant="ghost" size="sm" aria-expanded={searching}
            onClick={() => setSearching(v => { if (v) setQ(''); return !v })}>{searching ? '收起搜索' : '搜索'}</Button>
          <Button variant="ghost" size="sm" onClick={() => customExSheet(null, ex => onPick(ex, true), qNow)}>新建动作</Button>
        </span>
      </div>

      {searching && (
        <div className="row">
          <div style={{ flex: 1, minWidth: 0 }}>
            <SearchField ref={searchRef} value={q} onChange={e => { setQ(e.target.value); setShown(PAGE) }} onClear={() => setQ('')}
              placeholder="搜动作名称" aria-label="搜索动作" inputMode="search" />
          </div>
          {!showHome && (
            <Button size="sm" icon="slider" aria-haspopup="dialog" onClick={openFilters}>筛选{filtersOn ? `（${filtersOn}）` : ''}</Button>
          )}
        </div>
      )}

      {showHome ? (
        <>
          <div className="ep-picker-entries" role="group" aria-label="查找动作的三种方式">
            <button type="button" className="ep-picker-entry" onClick={() => go('frequent')}>
              <Icon name="star" /><span>常用动作</span>
            </button>
            <button type="button" className="ep-picker-entry" onClick={() => go('muscle')}>
              <Icon name="figureStrength" /><span>按肌群</span>
            </button>
            {onMap && (
              <button type="button" className="ep-picker-entry" onClick={() => { close?.(); onMap() }}>
                <Icon name="map" /><span>器械地图</span>
              </button>
            )}
          </div>

          {home.map(sec => (
            <section key={sec.key} className="ep-picker-sec" aria-label={sec.title}>
              <h4 className="sec">{sec.title}</h4>
              {rows(sec.items)}
            </section>
          ))}

          <Button variant="tinted" onClick={() => go('all')}>查看全部动作</Button>
        </>
      ) : (
        <>
          {qNow ? (
            <p className="small dim">「{qNow}」的搜索结果</p>
          ) : (
            <div className="row between">
              <Button variant="ghost" size="sm" icon="chevronLeft" onClick={() => go('home')}>返回</Button>
              <span className="ep-picker-bar-title">{VIEW_TITLE[view] || '动作'}</span>
              {view === 'all' ? (
                <Button variant="ghost" size="sm" aria-haspopup="dialog" onClick={openFilters}>筛选{filtersOn ? `（${filtersOn}）` : ''}</Button>
              ) : <span />}
            </div>
          )}

          {(view === 'muscle' || view === 'all') && !qNow && (
            <div className="chips" role="group" aria-label="部位">
              {view === 'all' && (
                <button type="button" className={'chip' + (!bp ? ' on' : '')} aria-pressed={!bp} onClick={() => { setBp(''); setShown(PAGE) }}>全部</button>
              )}
              {BODYPARTS.map(b => (
                <button key={b} type="button" className={'chip' + (bp === b ? ' on' : '')} aria-pressed={bp === b}
                  onClick={() => { setBp(bp === b ? '' : b); setShown(PAGE) }}>{t(b)}</button>
              ))}
            </div>
          )}

          {profile && <p className="small dim">只列出「{profile.name}」里有的器械。</p>}

          {items.length
            ? rows(items.slice(0, shown))
            : (
              <p className="small dim">
                {qNow ? '没有匹配的动作。换个词，或者放宽筛选。'
                  : view === 'frequent' ? '还没有常用的动作。练过、收藏过或放进模板的动作会出现在这里。'
                    : '没有匹配的动作。'}
              </p>
            )}
          {items.length > shown && <Button variant="tinted" onClick={() => setShown(n => n + PAGE)}>显示更多</Button>}
          {hidden > 0 && <p className="small dim">还有 {hidden} 个匹配的动作不在当前场馆的器械里。</p>}
        </>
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
