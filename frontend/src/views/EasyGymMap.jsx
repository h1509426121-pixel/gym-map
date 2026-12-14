import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import SpNav from '../components/SpNav.jsx'
import { Button, SearchField } from '../components/ui.jsx'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { exOr } from '../lib/exercises.js'
import { exerciseNameFor, exerciseNamePlain } from '../lib/i18n.js'
import { todayISO } from '../lib/format.js'
import { confirmSheet, exerciseDetailSheet, exerciseHistorySheet, menuSheet } from '../sheets.jsx'
import { recordFromMap } from '../lib/easy-quick-record.js'
import {
  mapsOf, mapById, searchItems, basemapHref, mapSummary, withItem, withItemPatch,
  normalizeItem, newItemId, parseGymMap, exportMap, sanitizeSvg,
  KIND_LABEL, ITEM_KINDS, MAX_BASEMAP_CHARS,
} from '../lib/easy-gymmap.js'
import { musclesOfMap, itemsForMuscle, lastUseOfItem, substitutesOfItem } from '../lib/easy-gymmap-surface.js'
import { hasPortraitLayout } from '../lib/easy-gymmap-portrait.js'
import EasyGymMapPortrait from '../components/EasyGymMapPortrait.jsx'
import { peekMapPick, takeMapPick, readLastItem, writeLastItem } from '../lib/easy-map-pick.js'
import { gymItemSheet, gymImportSheet, gymVenueSheet } from '../components/GymMapSheets.jsx'
import EasyExerciseRow from '../components/EasyExerciseRow.jsx'
import Icon from '../components/Icon.jsx'

// 器械地图 —— 训练下的二级页。打开就是一张能用的地图：看地图、搜器械或按肌群找、点一台器械看它能做的
// 动作和上次怎么练的、挑一个动作记训练、器械不可用时换替代动作。
//
// 地图本身是状态里的一份数据（S.gymMaps，按场馆整份同步），这里只负责看与改。改地图的事不摆在使用态里：
//   · 地图编辑模式（右上角「编辑地图」）：平面图上拖动改位置、添加器械、上传或更换底图，点器械改它的资料；
//   · 场馆管理（右上角「场馆管理」）：导入、导出或分享、场馆改名、新建、删除。
// 还没有场馆时只给一个「导入场馆地图」的入口；有场馆的页面上不常驻任何提示。
//
// 从地图记录训练复用当前训练对象（lib/easy-quick-record.js recordFromMap）：已经在练就加进那一堂，
// 没有才按今天开一堂，不会另开重复训练，也不会动已有记录。一次只记用户选中的那一个动作，不替用户全选。

const ACTIVE_KEY = 'easy-gym-map-id'
const TAP_PX = 44
const ZOOMS = [1, 1.5, 2, 3]
const HITS = 8

const readActive = () => { try { return localStorage.getItem(ACTIVE_KEY) } catch { return null } }
const writeActive = id => { try { if (id) localStorage.setItem(ACTIVE_KEY, id); else localStorage.removeItem(ACTIVE_KEY) } catch { /* private mode */ } }
const cnDate = iso => { const d = new Date(iso + 'T12:00:00'); return `${d.getMonth() + 1}月${d.getDate()}日` }

/** 筛选面板：器械类型与按肌群合并在这一个面板里，默认不占地图上方的屏幕。 */
function GymMapFilters({ close, kind, muscle, kinds, muscleRows, onChange }) {
  return (
    <div className="stack">
      <h3>筛选</h3>
      <h4 className="sect-t">器械类型</h4>
      <div className="chips wrap">
        <button type="button" className={'chip' + (kind === 'all' ? ' on' : '')} aria-pressed={kind === 'all'} onClick={() => onChange('all', muscle)}>全部</button>
        {kinds.map(k => (
          <button key={k} type="button" className={'chip' + (kind === k ? ' on' : '')} aria-pressed={kind === k} onClick={() => onChange(k, muscle)}>{KIND_LABEL[k]}</button>
        ))}
      </div>
      {muscleRows.length > 0 && (
        <>
          <h4 className="sect-t">按肌群</h4>
          <div className="chips wrap">
            <button type="button" className={'chip' + (!muscle ? ' on' : '')} aria-pressed={!muscle} onClick={() => onChange(kind, '')}>全部肌群</button>
            {muscleRows.map(m => (
              <button key={m.id} type="button" className={'chip' + (muscle === m.id ? ' on' : '')} aria-pressed={muscle === m.id}
                onClick={() => onChange(kind, muscle === m.id ? '' : m.id)}>{m.name}（{m.items}）</button>
            ))}
          </div>
        </>
      )}
      <div className="stack" style={{ marginTop: 8 }}>
        <Button variant="primary" onClick={close}>完成</Button>
        {(kind !== 'all' || muscle) && <Button variant="tinted" onClick={() => onChange('all', '')}>清除筛选</Button>}
      </div>
    </div>
  )
}

/**
 * 选中一台器械后的轻量详情：名称，编号 / 区域 / 分类 / 备注（有内容才写），上次使用，关联动作。
 * 动作由用户逐个选：每个动作一行，点它记这一个；不可用的器械只给看记录，并列出替代动作。
 */
function GymItemDetail({ item, linked, lastUse, substitutes, unit, req, added, onPick, onRecord, onClose }) {
  const meta = [item.code, item.zone ? `${item.zone} 区` : '', KIND_LABEL[item.kind] || ''].filter(Boolean).join(' · ')
  return (
    <section className="ep-gmap-sheet" aria-label="器械详情">
      <div className="ep-gmap-sheet-head">
        <h2>{item.label}{item.off ? '（不可用）' : ''}</h2>
        <button type="button" className="iconbtn" aria-label="关闭详情" onClick={onClose}><Icon name="xmark" /></button>
      </div>
      {meta && <p className="small dim">{meta}</p>}
      {item.note && <p className="small dim">{item.note}</p>}
      {lastUse && (
        <p className="small dim">
          上次使用：{exerciseNameFor(exOr(lastUse.exId))} · {lastUse.w != null ? `${lastUse.w} ${unit} × ${lastUse.r}` : '练过'} · {cnDate(lastUse.d)}
          <Button variant="ghost" size="sm" onClick={() => exerciseHistorySheet(lastUse.exId)}>看记录</Button>
        </p>
      )}

      {req ? (
        item.off ? (
          <p className="small dim">这台器械现在不可用。换一台，或者回到列表里直接加动作。</p>
        ) : linked.length ? (
          <div className="ep-picker-list" aria-label="这台器械能做的动作">
            {linked.map(ex => (
              <EasyExerciseRow key={ex.id} ex={ex} added={added.has(ex.id)} actionLabel={`添加「${exerciseNamePlain(ex)}」`}
                onOpen={e => exerciseDetailSheet(e)} onAction={onPick} />
            ))}
          </div>
        ) : (
          <p className="small dim">还没有关联动作。</p>
        )
      ) : (
        <>
          {linked.length ? (
            <div className="ep-picker-list" aria-label="关联动作">
              {linked.map(ex => (
                <EasyExerciseRow key={ex.id} ex={ex} actionIcon={item.off ? 'history' : 'plus'}
                  actionLabel={item.off ? `看「${exerciseNamePlain(ex)}」的记录` : `记录「${exerciseNamePlain(ex)}」`}
                  onOpen={e => exerciseDetailSheet(e)} onAction={e => (item.off ? exerciseHistorySheet(e.id) : onRecord(e))} />
              ))}
            </div>
          ) : (
            <p className="small dim">还没有关联动作。</p>
          )}
          {item.off && (substitutes.length ? (
            <>
              <p className="small dim" style={{ marginTop: 10 }}>这台器械现在不可用，可以换成这些动作：</p>
              <div className="ep-picker-list" aria-label="替代动作">
                {substitutes.map(({ ex }) => (
                  <EasyExerciseRow key={ex.id} ex={ex} actionLabel={`记录「${exerciseNamePlain(ex)}」`}
                    onOpen={e => exerciseDetailSheet(e)} onAction={onRecord} />
                ))}
              </div>
            </>
          ) : (
            <p className="small dim" style={{ marginTop: 10 }}>这台器械现在不可用，动作库里没有找到同类的替代动作。</p>
          ))}
        </>
      )}
    </section>
  )
}

export default function EasyGymMap() {
  const nav = useNavigate()
  const loc = useLocation()
  // 从设置首页的「训练场馆」进来，返回就回设置；其它时候回训练。
  const home = loc.state?.from === '/settings' ? { label: '设置', to: '/settings' } : { label: '训练', to: '/training' }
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
  // 竖版示意图（旧版手机上的那张图）是默认样子；平面图只在地图编辑模式里出现（改位置、换底图）。
  // 没有竖版位置的场馆一直用平面图。
  const allItems = useMemo(() => (map && Array.isArray(map.items) ? map.items : []), [map])
  const canPortrait = useMemo(() => hasPortraitLayout(allItems), [allItems])
  const [planView, setPlanView] = useState(false)
  const [focusKey, setFocusKey] = useState(0)
  const portrait = canPortrait && !planView
  useEffect(() => { setPlanView(false); setEditing(false) }, [mapId])
  useEffect(() => { if (portrait) setZoom(1) }, [portrait])
  const exId = params.get('ex') || null
  const nameOf = useCallback(id => exerciseNameFor(exOr(id)), [])
  const summary = useMemo(() => (map ? mapSummary(map) : null), [map])
  const muscleRows = useMemo(() => (map ? musclesOfMap(map) : []), [map])
  const items = useMemo(() => {
    if (!map) return []
    const base = searchItems(map, { q, kind, exId, nameOf })
    return muscle ? itemsForMuscle({ items: base }, muscle) : base
  }, [map, q, kind, exId, nameOf, muscle])
  // 编辑模式里所有器械都要摆在图上，搜索与筛选不参与。
  const shown = editing ? allItems : items

  useEffect(() => { if (mapId && mapId !== wanted) { setWanted(mapId); writeActive(mapId) } }, [mapId, wanted])
  // 平面图是按容器宽度换算像素的：竖版切到平面图（进入编辑模式）时容器才挂上，这里要跟着重新量一次。
  useEffect(() => {
    const el = scroller.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(() => setWidth(el.clientWidth))
    ro.observe(el)
    setWidth(el.clientWidth)
    return () => ro.disconnect()
  }, [mapId, portrait])

  const filtered = Boolean(q || kind !== 'all' || exId || muscle)
  const filterCount = (kind !== 'all' ? 1 : 0) + (muscle ? 1 : 0)
  // 底图里已经画了编号的器械，交互层不再重复写一遍编号（产品指令 §10）。
  const basemapCodes = useMemo(() => {
    const data = map?.basemap?.kind === 'svg' && typeof map.basemap.data === 'string' ? map.basemap.data : ''
    if (!data) return new Set()
    return new Set((map.items || []).map(i => i.code).filter(c => c && data.includes(c)))
  }, [map])
  const openFilters = () => useUI.getState().openSheet(close => (
    <GymMapFilters close={close} kind={kind} muscle={muscle} kinds={ITEM_KINDS.filter(k => summary?.kinds?.[k])} muscleRows={muscleRows}
      onChange={(nextKind, nextMuscle) => { setKind(nextKind); setMuscle(nextMuscle) }} />
  ))
  const resetFilters = () => {
    setQ('')
    setKind('all')
    setMuscle('')
    setTarget(null)
    if (exId) setParams({})
  }
  const located = target?.mapId === mapId && (portrait ? allItems : shown).find(item => item.id === target.itemId)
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
  const linked = (located?.exIds || []).map(id => exOr(id)).filter(Boolean)
  const today = todayISO()
  const lastUse = useMemo(() => (located ? lastUseOfItem(S, located, { today }) : null), [S, located, today])
  const substitutes = useMemo(() => (located?.off ? substitutesOfItem(S, located) : []), [S, located])
  // 记训练：只记用户点的这一个动作，关联的是当前训练对象与今天（lib/easy-quick-record.js）。
  const record = ex => recordFromMap([ex.id], located.label)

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
  const open = item => gymItemSheet({ mapId, itemId: item.id })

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
    gymItemSheet({ mapId, itemId: item.id })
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

  // 地图编辑模式：进来先把搜索、筛选与选中清掉，所有器械都摆在平面图上。
  const enterEdit = () => {
    setQ('')
    setKind('all')
    setMuscle('')
    setTarget(null)
    if (exId) setParams({})
    setPlanView(true)
    setEditing(true)
  }
  const exitEdit = () => { setEditing(false); setPlanView(false) }

  // 场馆管理：导入、导出或分享、改名、新建、删除。还没有场馆时，它就是「导入场馆地图」这一个入口。
  const newVenue = () => gymVenueSheet({ mode: 'new', onDone: id => { setWanted(id); writeActive(id) } })
  const openVenues = () => menuSheet({
    title: map ? '场馆管理' : '导入场馆地图',
    items: map ? [
      { icon: 'download', label: '导入地图', onClick: () => fileRef.current?.click() },
      { icon: 'share', label: '导出或分享', onClick: exportNow },
      { icon: 'pencil', label: '场馆改名', onClick: () => gymVenueSheet({ mode: 'rename', mapId }) },
      { icon: 'plusCircle', label: '新建场馆', onClick: newVenue },
      { icon: 'trash', label: '删除场馆', danger: true, onClick: removeVenue },
    ] : [
      { icon: 'map', label: '载入原有场馆（二楼健身房）', onClick: importBuiltIn },
      { icon: 'folder', label: '导入 JSON 文件', onClick: () => fileRef.current?.click() },
      { icon: 'plusCircle', label: '新建空白场馆', onClick: newVenue },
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

  // 缩放只有这一组：放大、缩小、适应宽度。
  const zoomRow = (
    <div className="row" style={{ marginTop: 10 }}>
      <Button variant="tinted" onClick={() => setZoom(z => ZOOMS[Math.max(0, ZOOMS.indexOf(z) - 1)])} disabled={zoom <= ZOOMS[0]} aria-label="缩小">−</Button>
      <Button variant="tinted" onClick={() => setZoom(z => ZOOMS[Math.min(ZOOMS.length - 1, ZOOMS.indexOf(z) + 1)])} disabled={zoom >= ZOOMS[ZOOMS.length - 1]} aria-label="放大">＋</Button>
      <Button variant="tinted" onClick={() => setZoom(1)} disabled={zoom === 1}>适应宽度</Button>
    </div>
  )

  // 搜索或筛选出结果时只给一个搜索状态：结果数量、地图上高亮、点一下定位；不再另起一份列表。
  const status = filtered ? (
    <>
      <p className="small dim" role="status" style={{ margin: '0 4px 12px' }}>
        {items.length ? `${exId ? `能做「${nameOf(exId)}」的器械` : '符合条件的器械'} ${items.length} 台` : '没有符合条件的器械。'}
        <Button variant="ghost" size="sm" onClick={resetFilters}>清除筛选</Button>
      </p>
      {items.length > 0 && (
        <div className="chips fit" role="group" aria-label="搜索结果">
          {items.slice(0, HITS).map(item => (
            <button key={item.id} type="button" className={'chip' + (located?.id === item.id ? ' on' : '')} aria-pressed={located?.id === item.id}
              onClick={() => locate(item)}>{item.code ? `${item.code} ${item.label}` : item.label}{item.off ? '（不可用）' : ''}</button>
          ))}
        </div>
      )}
      {items.length > HITS && <p className="small dim" style={{ margin: '0 4px 12px' }}>其余 {items.length - HITS} 台在地图上高亮。</p>}
    </>
  ) : null

  return (
    <div className="narrow">
      <SpNav
        title={req ? req.title || '选择器械' : portrait ? '地图' : '器械地图'}
        backLabel={req ? '返回' : home.label}
        backTo={req ? req.backTo || '/training' : home.to}
        summary={map ? `${map.name} · ${summary.total} 台器械${summary.off ? ` · ${summary.off} 台不可用` : ''}` : '还没有场馆地图'}
        actions={req
          ? <Button variant="ghost" size="sm" onClick={() => nav(req.backTo || '/training')}>完成</Button>
          : editing
            ? <Button variant="ghost" size="sm" onClick={exitEdit}>完成编辑</Button>
            : map ? (
              <>
                <Button variant="ghost" size="sm" onClick={enterEdit}>编辑地图</Button>
                <Button variant="ghost" size="sm" onClick={openVenues}>场馆管理</Button>
              </>
            ) : null}
      />

      {!map ? (
        <Button variant="primary" onClick={openVenues}>导入场馆地图</Button>
      ) : (
        <>
          {/* 只有一个场馆时不摆场馆切换。 */}
          {venues.length > 1 && (
            <div className="chips wrap ep-gymmap-venues" role="group" aria-label="场馆">
              {venues.map(v => (
                <button key={v.id} type="button" aria-pressed={v.id === mapId} className={'chip' + (v.id === mapId ? ' on' : '')} onClick={() => { setWanted(v.id); writeActive(v.id) }}>{v.map.name}</button>
              ))}
            </div>
          )}

          {portrait ? (
            <section className="card ep-gmap-card" aria-label="器械地图">
              <EasyGymMapPortrait
                items={allItems}
                selectedId={located?.id || null}
                matchIds={filtered ? new Set(items.map(i => i.id)) : null}
                zoom={zoom}
                focusId={located?.id || (exId ? items[0]?.id : null) || null}
                focusKey={focusKey}
                onSelect={select}
              />
            </section>
          ) : (
            <section className="card ep-gymmap-card" aria-label="场馆平面图">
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
                  {shown.map(item => {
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
                        onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (editing) open(item); else select(item) } }}
                        {...pointer(item)}
                      />
                    )
                  })}
                  {located && (
                    <rect x={located.x} y={located.y} width={located.w} height={located.h}
                      fill="none" stroke="var(--label)" strokeWidth="3" vectorEffect="non-scaling-stroke"
                      pointerEvents="none" aria-hidden="true" />
                  )}
                  {/* 器械名称直接写在地图上：够宽的器械块写编号或名称，字号固定为屏幕上的 12px。 */}
                  {pxPerUnit > 0 && shown.map(item => {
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
              {editing && (
                <>
                  <div className="row" style={{ marginTop: 10 }}>
                    <Button variant="tinted" onClick={addItem}>添加器械</Button>
                    <Button variant="tinted" onClick={() => basemapRef.current?.click()}>{map.basemap.kind === 'none' ? '上传底图' : '更换底图'}</Button>
                  </div>
                  <p className="small dim" style={{ margin: '10px 4px 0' }}>拖动器械改位置，点一下打开编辑。</p>
                  {map.basemap.kind === 'none' && <p className="small dim" style={{ margin: '10px 4px 0' }}>还没有底图。上传 SVG 或图片，再把器械拖到对应位置。</p>}
                </>
              )}
            </section>
          )}
          {zoomRow}

          {located && !editing && (
            <GymItemDetail
              item={located}
              linked={linked}
              lastUse={lastUse}
              substitutes={substitutes}
              unit={S.unit === 'lb' ? 'lb' : 'kg'}
              req={req}
              added={added}
              onPick={pick}
              onRecord={record}
              onClose={() => setTarget(null)}
            />
          )}

          {!editing && (
            <>
              {/* 搜索与筛选在地图下面；分类与肌群筛选收在面板里，不占地图上方的屏幕。 */}
              <div className="row" style={{ marginTop: 10, marginBottom: 12 }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <SearchField value={q} onChange={e => setQ(e.target.value)} onClear={() => setQ('')} placeholder="搜器械、编号、区域或动作" aria-label="搜索器械" inputMode="search" />
                </div>
                <Button size="sm" icon="slider" aria-haspopup="dialog" onClick={openFilters}>筛选{filterCount ? `（${filterCount}）` : ''}</Button>
              </div>
              {status}
            </>
          )}
        </>
      )}

      <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={e => { onImport(e.target.files?.[0]); e.target.value = '' }} />
      <input ref={basemapRef} type="file" accept=".svg,image/svg+xml,image/png,image/jpeg,image/webp,image/gif" hidden onChange={e => { onBasemap(e.target.files?.[0]); e.target.value = '' }} />
    </div>
  )
}
