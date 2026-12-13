import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import EasySubHead from '../components/EasySubHead.jsx'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { exOr } from '../lib/exercises.js'
import { exerciseNamePlain } from '../lib/i18n.js'
import { todayISO } from '../lib/format.js'
import { confirmSheet, exerciseDetailSheet, menuSheet } from '../sheets.jsx'
import { recordFromMap } from '../lib/easy-quick-record.js'
import {
  mapsOf, mapById, searchItems, basemapHref, mapSummary, withItem, withItemPatch,
  normalizeItem, newItemId, parseGymMap, exportMap, sanitizeSvg,
  KIND_LABEL, ITEM_KINDS, MAX_BASEMAP_CHARS,
} from '../lib/easy-gymmap.js'
import { musclesOfMap, itemsForMuscle } from '../lib/easy-gymmap-surface.js'
import { hasPortraitLayout } from '../lib/easy-gymmap-portrait.js'
import EasyGymMapPortrait from '../components/EasyGymMapPortrait.jsx'
import { exercisesOfItem } from '../lib/easy-exercise-links.js'
import { peekMapPick, takeMapPick, readLastItem, writeLastItem } from '../lib/easy-map-pick.js'
import { gymItemSheet, gymImportSheet, gymVenueSheet } from '../components/GymMapSheets.jsx'
import EasyExerciseRow from '../components/EasyExerciseRow.jsx'
import Icon from '../components/Icon.jsx'

// 器械地图 —— 训练下的二级页：场馆平面图 + 器械热区，器械与动作、训练记录连在一起。
//
// 地图本身是状态里的一份数据（S.gymMaps，按场馆整份同步），这里只负责看与改。首页保持简单：
// 搜索与筛选、平面图、点一台器械后的轻量详情（名称、关联动作、查看动作、记录训练）。
// 器械编辑、导入导出、底图、分享、新建与删除场馆都收在「管理」里；历史训练关联、完整动作说明、
// 替代动作在「更多」（器械的完整弹层）。
//
// 从地图记录训练复用当前训练对象（lib/easy-quick-record.js recordFromMap）：已经在练就加进那一堂，
// 没有才按今天开一堂，不会另开重复训练，也不会动已有记录。

const ACTIVE_KEY = 'easy-gym-map-id'
const TAP_PX = 44
const ZOOMS = [1, 1.5, 2, 3]
const HITS = 8

const readActive = () => { try { return localStorage.getItem(ACTIVE_KEY) } catch { return null } }
const writeActive = id => { try { if (id) localStorage.setItem(ACTIVE_KEY, id); else localStorage.removeItem(ACTIVE_KEY) } catch { /* private mode */ } }

/** 筛选面板：器械类型与按肌群合并在这一个面板里，默认不占地图上方的屏幕。 */
function GymMapFilters({ close, kind, muscle, kinds, muscleRows, onChange, extra = null }) {
  return (
    <div className="ep-picker-filters">
      <h3 className="ep-picker-title">筛选</h3>
      <h4 className="ep-picker-fhead">器械类型</h4>
      <div className="ep-chips">
        <button type="button" className="ep-chip" aria-pressed={kind === 'all'} data-on={kind === 'all' || undefined} onClick={() => onChange('all', muscle)}>全部</button>
        {kinds.map(k => (
          <button key={k} type="button" className="ep-chip" aria-pressed={kind === k} data-on={kind === k || undefined} onClick={() => onChange(k, muscle)}>{KIND_LABEL[k]}</button>
        ))}
      </div>
      {muscleRows.length > 0 && (
        <>
          <h4 className="ep-picker-fhead">按肌群</h4>
          <div className="ep-chips">
            <button type="button" className="ep-chip" aria-pressed={!muscle} data-on={!muscle || undefined} onClick={() => onChange(kind, '')}>全部肌群</button>
            {muscleRows.map(m => (
              <button key={m.id} type="button" className="ep-chip" aria-pressed={muscle === m.id} data-on={muscle === m.id || undefined}
                onClick={() => onChange(kind, muscle === m.id ? '' : m.id)}>{m.name}（{m.items}）</button>
            ))}
          </div>
        </>
      )}
      {extra}
      <div className="ep-actions" style={{ marginTop: 16 }}>
        <button type="button" className="ep-btn ep-btn-primary" onClick={close}>完成</button>
        {(kind !== 'all' || muscle) && <button type="button" className="ep-btn" onClick={() => onChange('all', '')}>清除筛选</button>}
      </div>
    </div>
  )
}

export default function EasyGymMap() {
  const nav = useNavigate()
  const [params, setParams] = useSearchParams()
  const S = useStore(s => s.S)
  const update = useStore(s => s.update)
  const toast = useUI(s => s.toast)
  const venues = mapsOf(S)
  const [wanted, setWanted] = useState(() => readActive())
  const [q, setQ] = useState('')
  const [kind, setKind] = useState('all')
  const [muscle, setMuscle] = useState('')
  const [target, setTarget] = useState(null)
  const [editing, setEditing] = useState(false)
  // 「从地图选动作」：添加动作时点器械地图进来的那一次（lib/easy-map-pick.js）。刷新后请求就没了，
  // 页面退回普通地图——不会把动作加进已经不存在的训练里。
  const picking = params.get('pick') === '1'
  const req = useMemo(() => (picking ? peekMapPick() : null), [picking])
  const [added, setAdded] = useState(() => new Set())
  // 默认展示完整场馆；放大是手势或按钮的事。
  const [zoom, setZoom] = useState(1)
  const [width, setWidth] = useState(0)
  const [dragPos, setDragPos] = useState(null)
  const dragRef = useRef(null)
  const scroller = useRef(null)
  const rects = useRef(new Map())
  const fileRef = useRef(null)
  const basemapRef = useRef(null)

  const mapId = venues.some(v => v.id === wanted) ? wanted : venues[0]?.id || null
  const map = mapId ? mapById(S, mapId) : null
  // 竖版示意图（旧版手机上的那张图）是默认样子；平面图用来改位置、换底图。
  const allItems = useMemo(() => (map && Array.isArray(map.items) ? map.items : []), [map])
  const canPortrait = useMemo(() => hasPortraitLayout(allItems), [allItems])
  const [planView, setPlanView] = useState(false)
  const [focusKey, setFocusKey] = useState(0)
  const portrait = canPortrait && !planView
  useEffect(() => { setPlanView(false) }, [mapId])
  useEffect(() => { if (portrait) setZoom(1) }, [portrait])
  const exId = params.get('ex') || null
  const nameOf = useCallback(id => exerciseNamePlain(exOr(id)), [])
  const summary = useMemo(() => (map ? mapSummary(map) : null), [map])
  const muscleRows = useMemo(() => (map ? musclesOfMap(map) : []), [map])
  const items = useMemo(() => {
    if (!map) return []
    const base = searchItems(map, { q, kind, exId, nameOf })
    return muscle ? itemsForMuscle({ items: base }, muscle) : base
  }, [map, q, kind, exId, nameOf, muscle])

  useEffect(() => { if (mapId && mapId !== wanted) { setWanted(mapId); writeActive(mapId) } }, [mapId, wanted])
  useEffect(() => {
    const el = scroller.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(() => setWidth(el.clientWidth))
    ro.observe(el)
    setWidth(el.clientWidth)
    return () => ro.disconnect()
  }, [mapId])

  const filtered = Boolean(q || kind !== 'all' || exId || muscle)
  const filterCount = (kind !== 'all' ? 1 : 0) + (muscle ? 1 : 0)
  // 底图里已经画了编号的器械，交互层不再重复写一遍编号（产品指令 §10）。
  const basemapCodes = useMemo(() => {
    const data = map?.basemap?.kind === 'svg' && typeof map.basemap.data === 'string' ? map.basemap.data : ''
    if (!data) return new Set()
    return new Set((map.items || []).map(i => i.code).filter(c => c && data.includes(c)))
  }, [map])
  const openFilters = (extra = null) => useUI.getState().openSheet(close => (
    <GymMapFilters close={close} kind={kind} muscle={muscle} kinds={ITEM_KINDS.filter(k => summary?.kinds?.[k])} muscleRows={muscleRows}
      extra={extra}
      onChange={(nextKind, nextMuscle) => { setKind(nextKind); setMuscle(nextMuscle) }} />
  ))
  const resetFilters = () => {
    setQ('')
    setKind('all')
    setMuscle('')
    setTarget(null)
    if (exId) setParams({})
  }
  const located = target?.mapId === mapId && (portrait ? allItems : items).find(item => item.id === target.itemId)
  const locate = item => {
    // 竖版图里不放大：选中并把那一台滚到中间就够。
    if (portrait) {
      setTarget({ mapId, itemId: item.id })
      writeLastItem(mapId, item.id)
      setFocusKey(k => k + 1)
      return
    }
    setZoom(z => Math.max(z, 2))
    setTarget({ mapId, itemId: item.id })
    writeLastItem(mapId, item.id)
  }
  // 点一下器械：选中并在地图下方给出轻量详情，不直接弹整页。顺手记住这台器械，下次先选它。
  const select = item => {
    setTarget({ mapId, itemId: item.id })
    writeLastItem(mapId, item.id)
  }
  const linked = exercisesOfItem(located)

  // 选动作的那一次：进来先把上一次用的那台器械选上，少翻一次地图。
  useEffect(() => {
    if (!picking || !map) return
    const last = readLastItem()
    if (!last || last.mapId !== mapId) return
    if (map.items.some(i => i.id === last.itemId)) setTarget({ mapId, itemId: last.itemId })
  }, [picking, map, mapId])
  // 离开页面时把这次请求收走，避免之后打开普通地图时还带着它。
  useEffect(() => () => { takeMapPick() }, [])

  // 选一个动作交给发起方（今日训练 / 周计划的某一天 / 模板）；已经在目标里就不再加一遍。
  const pick = ex => {
    if (!req) return
    const ok = req.onPick(ex.id)
    if (ok === false) return
    setAdded(prev => new Set(prev).add(ex.id))
    const where = located ? (located.code ? `${located.code} ${located.label}` : located.label) : ''
    toast(where ? `已添加「${exerciseNamePlain(ex)}」· ${where}` : `已添加「${exerciseNamePlain(ex)}」`)
  }

  // 从训练页带 ?ex=<动作> 进来：把用到这个动作的器械滚到视野中间。
  useEffect(() => {
    if (portrait) { if (exId && items.length) setFocusKey(k => k + 1); return }
    if (!located && (!exId || !items.length)) return
    const el = rects.current.get(located ? located.id : items[0].id)
    el?.scrollIntoView?.({ block: 'center', inline: 'center' })
  }, [portrait, exId, items, target, located])

  const setMap = next => update(s => { if (mapId) s.gymMaps = { ...(s.gymMaps || {}), [mapId]: { ...next, _ts: Date.now() } } })
  const open = item => gymItemSheet({ mapId, itemId: item.id, editing })

  const W = map?.basemap?.w || 1000
  const H = map?.basemap?.h || 1400
  const pxPerUnit = width ? (width * zoom) / W : 0
  const minUnits = pxPerUnit ? TAP_PX / pxPerUnit : 0
  const boxOf = item => {
    const pos = dragPos && dragPos.id === item.id ? { ...item, x: dragPos.x, y: dragPos.y } : item
    const w = Math.max(pos.w, minUnits), h = Math.max(pos.h, minUnits)
    return { x: pos.x - (w - pos.w) / 2, y: pos.y - (h - pos.h) / 2, w, h }
  }

  const addItem = () => {
    const el = scroller.current
    const cx = el ? (el.scrollLeft + el.clientWidth / 2) / (pxPerUnit || 1) : W / 2
    const cy = el ? (el.scrollTop + el.clientHeight / 2) / (pxPerUnit || 1) : H / 2
    const item = normalizeItem({ id: newItemId(), label: '新器械', kind: 'machine', x: Math.round(cx - 60), y: Math.round(cy - 40), w: 120, h: 80 })
    setMap(withItem(map, item))
    gymItemSheet({ mapId, itemId: item.id, editing: true })
  }

  const onBasemap = file => {
    if (!file) return
    const read = text => {
      if (file.type === 'image/svg+xml' || /\.svg$/i.test(file.name)) {
        const svg = sanitizeSvg(text)
        if (!svg) { toast('这不是可用的 SVG，或体积超过限制'); return }
        setMap({ ...map, basemap: { kind: 'svg', data: svg, w: W, h: H } })
        toast('底图已更新；器械位置不会自动跟着变，可在编辑模式里拖动')
        return
      }
      const url = `data:${file.type};base64,${text}`
      if (!/^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(url) || url.length > MAX_BASEMAP_CHARS) { toast('只支持 PNG / JPG / WebP / GIF 图片，且不超过 600 KB'); return }
      const img = new Image()
      img.onload = () => setMap({ ...map, basemap: { kind: 'image', data: url, w: img.naturalWidth || W, h: img.naturalHeight || H } })
      img.onerror = () => toast('这张图片读不出来')
      img.src = url
    }
    const rd = new FileReader()
    if (file.type === 'image/svg+xml' || /\.svg$/i.test(file.name)) { rd.onload = () => read(String(rd.result || '')); rd.readAsText(file) }
    else { rd.onload = () => read(String(rd.result || '').replace(/^data:[^,]*,/, '')); rd.readAsDataURL(file) }
  }

  const onImport = file => {
    if (!file) return
    const rd = new FileReader()
    rd.onload = async () => {
      const text = String(rd.result || '')
      // 旧版 equipment.json 需要动作映射表；映射表和内置场馆在同一个模块里，按需加载。
      const { LEGACY_MOVE_EXIDS } = await import('../lib/easy-gymmap-venue.js')
      const parsed = parseGymMap(text, { moveExIds: LEGACY_MOVE_EXIDS })
      if (!parsed.ok) { toast(parsed.error === 'not-json' ? '这不是 JSON 文件' : parsed.error === 'unknown-format' ? '不认识的地图格式' : '这个文件里没有场馆地图'); return }
      gymImportSheet({ parsed, currentId: mapId, onDone: id => { setWanted(id); writeActive(id) } })
    }
    rd.readAsText(file)
  }

  const importBuiltIn = async () => {
    const { legacyVenue } = await import('../lib/easy-gymmap-venue.js')
    gymImportSheet({ parsed: legacyVenue(), currentId: mapId, onDone: id => { setWanted(id); writeActive(id) } })
  }

  const exportNow = async () => {
    if (!map) return
    const json = exportMap(map)
    const name = `easy-pro-map-${todayISO()}.json`
    if (typeof navigator !== 'undefined' && navigator.share) {
      try { await navigator.share({ title: map.name, text: json }); return } catch { /* dismissed */ }
    }
    const blob = new Blob([json], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob); a.download = name; a.click(); URL.revokeObjectURL(a.href)
    toast('地图文件已保存')
  }

  const removeVenue = () => confirmSheet({
    title: `删除「${map.name}」？`,
    message: '只删除这张地图，训练记录与动作关联不受影响。',
    confirmText: '删除', danger: true,
    onConfirm: () => { update(s => { const next = { ...(s.gymMaps || {}) }; delete next[mapId]; s.gymMaps = next }); writeActive(null); setWanted(null) },
  })

  // 地图自己的管理功能：首页只留一个「管理」入口。
  const openManage = () => menuSheet({
    title: '管理场馆',
    items: [
      ...(portrait
        ? [{ icon: 'map', label: '平面图（改位置、换底图）', onClick: () => setPlanView(true) }]
        : [
          { icon: 'pencil', label: editing ? '完成编辑' : '编辑器械位置', onClick: () => setEditing(e => !e) },
          { icon: 'plus', label: '添加器械', onClick: () => { setEditing(true); addItem() } },
          { icon: 'image', label: map.basemap.kind === 'none' ? '上传底图' : '更换底图', onClick: () => basemapRef.current?.click() },
        ]),
      ...(canPortrait && !portrait ? [{ icon: 'grid', label: '竖版示意图', onClick: () => { setPlanView(false); setEditing(false) } }] : []),
      { icon: 'download', label: '导入地图', onClick: () => fileRef.current?.click() },
      { icon: 'share', label: '导出或分享', onClick: exportNow },
      { icon: 'pencil', label: '场馆改名', onClick: () => gymVenueSheet({ mode: 'rename', mapId }) },
      { icon: 'plusCircle', label: '新建场馆', onClick: () => gymVenueSheet({ mode: 'new', onDone: id => { setWanted(id); writeActive(id) } }) },
      { icon: 'trash', label: '删除场馆', danger: true, onClick: removeVenue },
    ],
  })

  // 编辑模式：按住拖动改位置（移动超过 6px 才算拖动），没动就是点开编辑。
  const pointer = item => editing ? {
    onPointerDown: e => {
      e.currentTarget.setPointerCapture?.(e.pointerId)
      dragRef.current = { id: item.id, x0: e.clientX, y0: e.clientY, x: item.x, y: item.y, cx: item.x, cy: item.y, moved: false }
    },
    onPointerMove: e => {
      const d = dragRef.current
      if (!d || d.id !== item.id) return
      const dx = e.clientX - d.x0, dy = e.clientY - d.y0
      if (!d.moved && Math.hypot(dx, dy) <= 6) return
      d.moved = true
      if (pxPerUnit) { d.cx = d.x + dx / pxPerUnit; d.cy = d.y + dy / pxPerUnit }
      setDragPos({ id: item.id, x: d.cx, y: d.cy })
    },
    onPointerUp: () => {
      const d = dragRef.current
      dragRef.current = null
      setDragPos(null)
      if (!d || d.id !== item.id) return
      if (d.moved) setMap(withItemPatch(map, item.id, { x: Math.round(d.cx), y: Math.round(d.cy) }))
      else open(item)
    },
    onPointerCancel: () => { dragRef.current = null; setDragPos(null) },
  } : { onClick: () => select(item) }

  // 搜索或筛选出结果时把匹配的几台列出来，点一下就在地图上定位；平时不摆列表。
  const hits = filtered ? (
    items.length ? (
      <>
        <ul className="ep-list-reset ep-gymmap-hits">
          {items.slice(0, HITS).map(item => (
            <li key={item.id}>
              <button type="button" className="ep-row" onClick={() => locate(item)}>
                <span className="ep-row-label ep-stack">
                  <span>{item.code ? `${item.code} · ` : ''}{item.label}{item.off ? '（不可用）' : ''}</span>
                  <span className="ep-row-sub">{[item.zone ? `${item.zone} 区` : '', KIND_LABEL[item.kind] || ''].filter(Boolean).join(' · ')}</span>
                </span>
                <span className="ep-row-value">定位</span>
              </button>
            </li>
          ))}
        </ul>
        <p className="ep-note">
          {items.length > HITS ? `共 ${items.length} 台，先列前 ${HITS} 台。` : `共 ${items.length} 台。`}
          <button type="button" className="ep-link" onClick={resetFilters}>清除筛选</button>
        </p>
      </>
    ) : (
      <p className="ep-note" style={{ marginTop: 0 }}>
        没有符合条件的器械。
        <button type="button" className="ep-link" onClick={resetFilters}>清除筛选</button>
      </p>
    )
  ) : null

  return (
    <div className="ep-page ep-gymmap">
      <EasySubHead
        title={req ? req.title || '选择器械' : portrait ? '地图' : '器械地图'}
        backLabel={req ? '返回' : '训练'}
        backTo={req ? req.backTo || '/training' : '/training'}
        summary={map ? `${map.name} · ${summary.total} 台器械${summary.off ? ` · ${summary.off} 台不可用` : ''}` : '还没有场馆地图'}
        actions={req
          ? <button type="button" className="ep-link" onClick={() => nav(req.backTo || '/training')}>完成</button>
          : map ? <button type="button" className="ep-link" onClick={openManage}>管理</button> : null}
      />

      {req && (
        <p className="ep-note" style={{ marginTop: 0 }}>
          点一台器械，下面只列它能做的动作；选好点「完成」回去。地图只是其中一种找法，自由重量、自重和自定义动作都能在列表里直接加。
        </p>
      )}

      {!map ? (
        <section className="ep-card" aria-label="开始">
          <h2 className="ep-card-title">把场馆装进来</h2>
          <p className="ep-note" style={{ marginTop: 0 }}>导入地图后，可以在平面图上找器械、从器械直接开始训练、标记坏掉的器械并换替代动作。</p>
          <div className="ep-actions">
            <button type="button" className="ep-btn ep-btn-primary" onClick={importBuiltIn}>载入原有场馆（二楼健身房）</button>
            <button type="button" className="ep-btn" onClick={() => fileRef.current?.click()}>导入 JSON 文件</button>
            <button type="button" className="ep-btn" onClick={() => gymVenueSheet({ mode: 'new', onDone: id => { setWanted(id); writeActive(id) } })}>新建空白场馆</button>
          </div>
        </section>
      ) : (
        <>
          {/* 只有一个场馆时不摆场馆切换。 */}
          {venues.length > 1 && (
            <div className="ep-chips ep-gymmap-venues" role="group" aria-label="场馆">
              {venues.map(v => (
                <button key={v.id} type="button" aria-pressed={v.id === mapId} className="ep-chip" data-on={v.id === mapId || undefined} onClick={() => { setWanted(v.id); writeActive(v.id) }}>{v.map.name}</button>
              ))}
            </div>
          )}

          {portrait ? (
            <>
              <section className="ep-card ep-gmap-card" aria-label="器械地图">
                <EasyGymMapPortrait
                  items={allItems}
                  selectedId={located?.id || null}
                  matchIds={filtered ? new Set(items.map(i => i.id)) : null}
                  zoom={zoom}
                  focusId={located?.id || (exId ? items[0]?.id : null) || null}
                  focusKey={focusKey}
                  onSelect={select}
                />
                {zoom > 1 && (
                  <div className="ep-gmap-zoom">
                    <button type="button" className="ep-btn" onClick={() => setZoom(z => ZOOMS[Math.max(0, ZOOMS.indexOf(z) - 1)])} aria-label="缩小">−</button>
                    <button type="button" className="ep-btn" onClick={() => setZoom(z => ZOOMS[Math.min(ZOOMS.length - 1, ZOOMS.indexOf(z) + 1)])} aria-label="放大">＋</button>
                    <button type="button" className="ep-btn" onClick={() => setZoom(1)}>适应宽度</button>
                  </div>
                )}
              </section>

              {located && (
                <section className="ep-gmap-sheet" aria-label="器械详情">
                  <div className="ep-gmap-sheet-head">
                    <h2>{located.label}{located.off ? '（不可用）' : ''}</h2>
                    <button type="button" className="ep-gmap-close" aria-label="关闭详情" onClick={() => setTarget(null)}>×</button>
                  </div>
                  {linked.length > 0 ? (
                    req ? (
                      located.off ? (
                        <p className="ep-note">这台器械现在不可用。换一台，或者回到列表里直接加动作。</p>
                      ) : (
                        <ul className="ep-list-reset ep-picker-list" aria-label="这台器械能做的动作">
                          {linked.map(ex => (
                            <li key={ex.id}>
                              <EasyExerciseRow ex={ex} added={added.has(ex.id)} actionLabel={`添加「${exerciseNamePlain(ex)}」`}
                                onOpen={e => exerciseDetailSheet(e)} onAction={pick} />
                            </li>
                          ))}
                        </ul>
                      )
                    ) : (
                      <>
                        <button type="button" className="ep-gmap-guide" onClick={() => exerciseDetailSheet(linked[0])}>
                          <span>动作指导</span><span aria-hidden="true">›</span>
                        </button>
                        {!located.off && (
                          <button type="button" className="ep-gmap-record" onClick={() => recordFromMap(linked.map(ex => ex.id), located.label)}>记录训练</button>
                        )}
                      </>
                    )
                  ) : (
                    <p className="ep-note">还没有关联动作。</p>
                  )}
                  <button type="button" className="ep-gmap-more" onClick={() => open(located)}>更多：历史记录、替代动作、编辑</button>
                </section>
              )}

              {/* 搜索与筛选在地图下面（旧版就是这样）；筛选收在面板里，「放大地图」也在里面。 */}
              <div className="ep-gmap-search">
                <input className="ep-gmap-search-input" type="search" value={q} placeholder="搜索器械" aria-label="搜索器械" onChange={e => setQ(e.target.value)} />
                <button type="button" className="ep-gmap-filter" aria-label="筛选" aria-haspopup="dialog"
                  onClick={() => openFilters(
                    <button type="button" className="ep-btn" onClick={() => setZoom(z => (z > 1 ? 1 : ZOOMS[Math.min(ZOOMS.length - 1, ZOOMS.indexOf(z) + 1)]))}>{zoom > 1 ? '适应宽度' : '放大地图'}</button>,
                  )}>
                  <Icon name="slider" />
                </button>
              </div>
              {exId && (
                <p className="ep-note">
                  只显示能做「{nameOf(exId)}」的器械。
                  <button type="button" className="ep-link" onClick={resetFilters}>显示全部</button>
                </p>
              )}
              {hits}
            </>
          ) : (
            <>
              {/* 搜索与筛选在同一行；分类与肌群筛选收在面板里，不占地图上方的屏幕。 */}
              <div className="ep-gymmap-search">
                <input className="ep-input" type="search" value={q} placeholder="搜器械、编号、区域或动作" aria-label="搜索器械" onChange={e => setQ(e.target.value)} />
                <button type="button" className="ep-btn ep-picker-filter" aria-haspopup="dialog" onClick={() => openFilters()}>
                  <Icon name="slider" />筛选{filterCount ? `（${filterCount}）` : ''}
                </button>
              </div>
              {exId && (
                <p className="ep-note" style={{ marginTop: 0 }}>
                  只显示能做「{nameOf(exId)}」的器械。
                  <button type="button" className="ep-link" onClick={resetFilters}>显示全部</button>
                </p>
              )}
              {hits}

          <section className="ep-card ep-gymmap-card" aria-label="场馆平面图">
            <div className="ep-gymmap-scroll" ref={scroller}>
              <svg
                className="ep-gymmap-svg"
                style={{ width: `${zoom * 100}%` }}
                viewBox={`0 0 ${W} ${H}`}
                role="group"
                data-editing={editing || undefined}
                aria-label={`${map.name} 平面图`}
              >
                {basemapHref(map.basemap) && <image href={basemapHref(map.basemap)} x="0" y="0" width={W} height={H} preserveAspectRatio="none" />}
                {items.map(item => {
                  const b = boxOf(item)
                  const hit = located ? located.id === item.id : Boolean(exId && (item.exIds || []).includes(exId))
                  return (
                    <rect
                      key={item.id}
                      ref={el => { if (el) rects.current.set(item.id, el); else rects.current.delete(item.id) }}
                      className="ep-gymmap-hot"
                      data-off={item.off || undefined}
                      data-hit={hit || undefined}
                      data-drag={dragPos && dragPos.id === item.id ? 'true' : undefined}
                      x={b.x} y={b.y} width={b.w} height={b.h}
                      role="button"
                      tabIndex={0}
                      aria-label={`${item.code ? item.code + ' ' : ''}${item.label}${item.off ? '（不可用）' : ''}`}
                      onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); select(item) } }}
                      {...pointer(item)}
                    />
                  )
                })}
                {located && (
                  <rect x={located.x} y={located.y} width={located.w} height={located.h}
                    fill="none" stroke="var(--ep-ink)" strokeWidth="3" vectorEffect="non-scaling-stroke"
                    pointerEvents="none" aria-hidden="true" />
                )}
                {/* 器械名称直接写在地图上：够宽的器械块写编号或名称，字号固定为屏幕上的 12px。 */}
                {pxPerUnit > 0 && items.map(item => {
                  const b = boxOf(item)
                  if (b.w * pxPerUnit < 44) return null
                  if (item.code && basemapCodes.has(item.code)) return null
                  const text = String(item.code || item.label || '').slice(0, 8)
                  if (!text) return null
                  return (
                    <text
                      key={'label-' + item.id}
                      className="ep-gymmap-label"
                      x={b.x + b.w / 2}
                      y={b.y + b.h / 2}
                      fontSize={12 / pxPerUnit}
                      textAnchor="middle"
                      dominantBaseline="middle"
                      pointerEvents="none"
                      aria-hidden="true"
                    >{text}</text>
                  )
                })}
              </svg>
            </div>
            {/* 轻量详情：名称、关联动作、查看动作、记录训练；其它都在「更多」。 */}
            {located && (
              <div className="ep-gymmap-detail" aria-label="器械详情">
                <button type="button" className="ep-row" onClick={() => open(located)}>
                  <span className="ep-row-label ep-stack">
                    <span>{located.code ? located.code + ' · ' : ''}{located.label}{located.off ? '（不可用）' : ''}</span>
                    <span className="ep-row-sub">{[located.zone ? `${located.zone} 区` : '', KIND_LABEL[located.kind] || ''].filter(Boolean).join(' · ')}</span>
                  </span>
                  <span className="ep-row-value">{editing ? '编辑' : '更多'} ›</span>
                </button>
                {linked.length > 0 ? (
                  req ? (
                    located.off ? (
                      <p className="ep-note">这台器械现在不可用。换一台，或者回到列表里直接加动作。</p>
                    ) : (
                      <ul className="ep-list-reset ep-picker-list" aria-label="这台器械能做的动作">
                        {linked.map(ex => (
                          <li key={ex.id}>
                            <EasyExerciseRow ex={ex} added={added.has(ex.id)} actionLabel={`添加「${exerciseNamePlain(ex)}」`}
                              onOpen={e => exerciseDetailSheet(e)} onAction={pick} />
                          </li>
                        ))}
                      </ul>
                    )
                  ) : (
                    <>
                      <p className="ep-note">关联动作：{linked.map(ex => exerciseNamePlain(ex)).join('、')}</p>
                      <div className="ep-row-actions">
                        <button type="button" className="ep-btn" onClick={() => exerciseDetailSheet(linked[0])}>查看动作</button>
                        {!located.off && (
                          <button type="button" className="ep-btn ep-btn-primary" onClick={() => recordFromMap(linked.map(ex => ex.id), located.label)}>记录训练</button>
                        )}
                      </div>
                    </>
                  )
                ) : (
                  <p className="ep-note">还没有关联动作。点「更多」可以把这台器械和动作连起来。</p>
                )}
              </div>
            )}
            <div className="ep-gymmap-zoom">
              <button type="button" className="ep-btn" onClick={() => setZoom(z => ZOOMS[Math.max(0, ZOOMS.indexOf(z) - 1)])} disabled={zoom <= ZOOMS[0]} aria-label="缩小">−</button>
              <button type="button" className="ep-btn" onClick={() => setZoom(z => ZOOMS[Math.min(ZOOMS.length - 1, ZOOMS.indexOf(z) + 1)])} disabled={zoom >= ZOOMS[ZOOMS.length - 1]} aria-label="放大">＋</button>
              <button type="button" className="ep-btn" onClick={() => setZoom(1)} disabled={zoom === 1}>适应宽度</button>
            </div>
            {editing && (
              <>
                <div className="ep-row-actions">
                  <button type="button" className="ep-btn" onClick={addItem}>添加器械</button>
                  <button type="button" className="ep-btn ep-btn-primary" onClick={() => setEditing(false)}>完成编辑</button>
                </div>
                <p className="ep-note">拖动器械改位置，点一下打开编辑。</p>
              </>
            )}
            {map.basemap.kind === 'none' && !editing && <p className="ep-note">还没有底图。在「管理」里上传 SVG 或图片，再把器械拖到对应位置。</p>}
          </section>
            </>
          )}
        </>
      )}

      <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={e => { onImport(e.target.files?.[0]); e.target.value = '' }} />
      <input ref={basemapRef} type="file" accept=".svg,image/svg+xml,image/png,image/jpeg,image/webp,image/gif" hidden onChange={e => { onBasemap(e.target.files?.[0]); e.target.value = '' }} />
    </div>
  )
}
