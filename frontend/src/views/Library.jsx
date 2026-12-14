import { useEffect, useMemo, useState } from 'react'
import { useUI } from '../store/useUI.js'
import { useStore } from '../store/useStore.js'
import { EXDB, BODYPARTS, allExercises, warmSearch, similarExercises } from '../lib/exercises.js'
import { exerciseList, filterOptions, rowName } from '../lib/easy-exercise-list.js'
import { isKept, setKept, linkedIdsOf } from '../lib/easy-available-exercises.js'
import { t, tn } from '../lib/i18n.js'
import { addToRoutineSheet, customExSheet, exerciseDetailSheet, menuSheet } from '../sheets.jsx'
import SpNav from '../components/SpNav.jsx'
import { Button, SearchField } from '../components/ui.jsx'
import EasyExerciseRow from '../components/EasyExerciseRow.jsx'
import EasyExerciseFilters from '../components/EasyExerciseFilters.jsx'
import { exerciseGearSheet } from '../components/GymMapSheets.jsx'
import { useAutoMore } from '../lib/use-auto-more.js'
import { EASY_EXERCISE_MEDIA } from '../lib/easy-defaults.js'

// 动作库 —— 管理入口：完整动作库只在这里出现，用来给可用动作清单补充动作。
//
// 普通入口（添加、替换、搜索、按肌群、最近练过）只列可用动作：当前场馆已启用器材明确关联的动作，
// 以及手动保留的动作（lib/easy-available-exercises.js）。在这里可以把一个动作关联到当前场馆的器材，
// 或设为手动保留；历史记录、已有计划与进行中的训练里的原动作不受影响。
//
// 搜索、筛选、排序、名称规范与列表样式和「添加动作」弹窗是同一套（lib/easy-exercise-list.js、
// components/EasyExerciseRow.jsx、components/EasyExerciseFilters.jsx），不各维护一份。
// 这个构建不带内置动作媒体（lib/easy-defaults.js），所以没有宫格模式、没有灰色图片占位；
// 名称默认只显示中文，英文原名与别名在动作详情里，搜索仍然认中英文与别名。

export default function Library() {
  const S = useStore(s => s.S)
  const update = useStore(s => s.update)
  const [q, setQ] = useState('')
  const [bp, setBp] = useState('')
  const [cats, setCats] = useState([])
  const [eqs, setEqs] = useState([])
  const [shown, setShown] = useState(40)
  const moreRef = useAutoMore(() => setShown(s => s + 40))
  // 搜索词在第一次按键之前就准备好，第一次输入不卡。
  useEffect(() => { warmSearch(allExercises(useStore.getState().S)) }, [])
  // 管理入口列完整动作库：不按器械类型过滤（能不能用由场馆地图上的关联与手动保留决定）。
  const { list, catOn, eqOn } = useMemo(
    () => exerciseList(S, { q, bp, cats, eqs, onlyAvailable: false }),
    [S, q, bp, cats, eqs])
  // 当前场馆里已启用器材关联的动作：每次从状态现算，切换场馆或停用器材后跟着变。
  const linked = useMemo(() => linkedIdsOf(S), [S])
  // 自己的动作按清单里显示的个数算（allExercises 把自建动作排在最前）。
  const ownCount = (S.customEx || []).filter(c => c && c.id).length
  const filtersOn = catOn.length + eqOn.length
  const filtersFor = (nextCats, nextEqs) => filterOptions(S, { q, bp, cats: nextCats, eqs: nextEqs, onlyAvailable: false })
  const openFilters = () => useUI.getState().openSheet(close => (
    <EasyExerciseFilters close={close} cats={cats} eqs={eqs} filtersFor={filtersFor}
      onChange={(nextCats, nextEqs) => { setCats(nextCats); setEqs(nextEqs); setShown(40) }} />
  ))
  // 搜不到精确结果时给相近的，所以搜索很少以「没有匹配」结束。
  const similar = q.trim() && list.length <= shown
    ? similarExercises(allExercises(S).filter(e => !bp || e.bp === bp), q, list, list.length ? 12 : 30)
    : []
  const summary = EASY_EXERCISE_MEDIA
    ? (ownCount
      ? tn('{1} animated exercises + 1 of your own', '{1} animated exercises + {0} of your own', ownCount, EXDB.length)
      : t('{0} exercises with animations', EXDB.length))
    : t('{0} exercises', EXDB.length + ownCount)

  const statusOf = ex => {
    const parts = [linked.has(ex.id) && '已关联器材', isKept(S, ex.id) && '已手动保留'].filter(Boolean)
    return parts.length ? parts.join(' · ') : '不在可用清单'
  }
  // 每个动作的管理菜单：关联到器材、设为手动保留；「加入计划」和「查看详情」也收在这里，
  // 点动作名称本身就是打开详情。
  const manage = ex => {
    const name = rowName(ex)
    const kept = isKept(S, ex.id)
    menuSheet({
      title: name,
      items: [
        { icon: 'map', label: '关联到器材…', onClick: () => exerciseGearSheet({ exId: ex.id }) },
        { icon: kept ? 'xmark' : 'pin', label: kept ? '取消手动保留' : '设为手动保留', onClick: () => update(s => { setKept(s, ex.id, !kept) }) },
        { icon: 'plus', label: t('Add “{0}” to my plan', name), onClick: () => addToRoutineSheet(ex) },
        { icon: 'info', label: '查看详情', onClick: () => exerciseDetailSheet(ex) },
      ],
    })
  }
  const row = ex => (
    <EasyExerciseRow key={ex.id} ex={ex} openIcon="slider" openLabel={`管理「${rowName(ex)}」`} subExtra={statusOf(ex)}
      onAction={e => exerciseDetailSheet(e)} onOpen={manage} />
  )

  return (
    <div className="narrow">
      <SpNav title={t('Exercises')} summary={summary} />

      <p className="small dim" style={{ margin: '0 4px 12px' }}>
        完整动作库只在这里：把动作关联到当前场馆的器材，或设为手动保留，它才会出现在添加动作的可用清单里。
      </p>

      <div className="row" style={{ marginBottom: 12 }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <SearchField value={q} onChange={e => { setQ(e.target.value); setShown(40) }} onClear={() => { setQ(''); setShown(40) }}
            placeholder={t('Search…')} aria-label={t('Search…')} inputMode="search" />
        </div>
        <Button size="sm" icon="slider" aria-haspopup="dialog" onClick={openFilters}>{t('Filters')}{filtersOn ? `（${filtersOn}）` : ''}</Button>
      </div>

      <div className="chips wrap" role="group" aria-label="全部与部位">
        <button type="button" className={'chip' + (!bp ? ' on' : '')} aria-pressed={!bp} onClick={() => { setBp(''); setShown(40) }}>全部</button>
        {BODYPARTS.map(b => (
          <button key={b} type="button" className={'chip' + (bp === b ? ' on' : '')} aria-pressed={bp === b}
            onClick={() => { setBp(bp === b ? '' : b); setShown(40) }}>{t(b)}</button>
        ))}
      </div>

      <div className="sect-b ep-picker-list" aria-label="动作" style={{ marginTop: 12 }}>
        {list.slice(0, shown).map(row)}
      </div>

      {!list.length && !similar.length && <p className="small dim" style={{ margin: '12px 4px 0' }}>没有匹配的动作。换个词，或者放宽筛选。</p>}
      {similar.length > 0 && (
        <>
          <h4 className="sec similar-label">{list.length ? t('Similar exercises') : t('No exact match. These come close:')}</h4>
          <div className="sect-b ep-picker-list" aria-label="相近的动作">{similar.map(row)}</div>
        </>
      )}
      {/* 自动加载更多靠这个按钮上的 ref（lib/use-auto-more.js），所以这里用原生按钮挂第二套的按钮样式。 */}
      {list.length > shown && <button type="button" ref={moreRef} className="btn tinted" onClick={() => setShown(s => s + 40)} style={{ marginTop: 12 }}>{t('Show more')}</button>}

      <Button variant="ghost" icon="plus" onClick={() => customExSheet(null, ex => exerciseDetailSheet(ex), q.trim())} style={{ marginTop: 8 }}>新建动作</Button>
    </div>
  )
}
