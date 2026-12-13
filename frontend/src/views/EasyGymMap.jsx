import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { exOr } from '../lib/exercises.js'
import { exerciseNameFor } from '../lib/i18n.js'
import { todayISO } from '../lib/format.js'
import { confirmSheet, exerciseDetailSheet } from '../sheets.jsx'
import { recordFromMap } from '../lib/easy-quick-record.js'
import {
  mapsOf, mapById, searchItems, basemapHref, mapSummary, withItem, withItemPatch,
  normalizeItem, newItemId, parseGymMap, exportMap, sanitizeSvg,
  KIND_LABEL, ITEM_KINDS, MAX_BASEMAP_CHARS,
} from '../lib/easy-gymmap.js'
import { musclesOfMap, itemsForMuscle, musclesOfItem } from '../lib/easy-gymmap-surface.js'
import { gymItemSheet, gymImportSheet, gymVenueSheet } from '../components/GymMapSheets.jsx'

// 器械地图 —— 训练下的二级页：场馆平面图 + 器械热区，器械与动作、训练记录连在一起。
//
// 地图本身是状态里的一份数据（S.gymMaps，按场馆整份同步），这里只负责看与改：
// 搜索 / 分类 / 缩放 / 点热区看详情；编辑模式里拖动位置、添加器械、换底图；导入导出 JSON。
// 详情弹层负责「从器械开始训练」「看这个动作的记录」「器械不可用时换替代动作」。

const ACTIVE_KEY = 'easy-gym-map-id'
const TAP_PX = 44
const ZOOMS = [1, 1.5, 2, 3]

const readActive = () => { try { return localStorage.getItem(ACTIVE_KEY) } catch { return null } }
const writeActive = id => { try { if (id) localStorage.setItem(ACTIVE_KEY, id); else localStorage.removeItem(ACTIVE_KEY) } catch { /* private mode */ } }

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
  const [zoom, setZoom] = useState(() => (typeof window !== 'undefined' && window.innerWidth < 700 ? 2 : 1))
  const [width, setWidth] = useState(0)
  const [dragPos, setDragPos] = useState(null)
  const dragRef = useRef(null)
  const scroller = useRef(null)
  const rects = useRef(new Map())
  const fileRef = useRef(null)
  const basemapRef = useRef(null)

  const mapId = venues.some(v => v.id === wanted) ? wanted : venues[0]?.id || null
  const map = mapId ? mapById(S, mapId) : null
  const exId = params.get('ex') || null
  const nameOf = useCallback(id => exerciseNameFor(exOr(id)), [])
  const summary = useMemo(() => (map ? mapSummary(map) : null), [map])
  const muscleRows = useMemo(() => (map ? musclesOfMap(map) : []), [map])
  const muscleNames = useMemo(() => new Map((map?.items || []).map(it => [it.id, musclesOfItem(it, { limit: 2 })])), [map])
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
  const resetFilters = () => {
    setQ('')
    setKind('all')
    setMuscle('')
    setTarget(null)
    if (exId) setParams({})
  }
  const located = target?.mapId === mapId && items.find(item => item.id === target.itemId)
  const locate = item => {
    setZoom(z => Math.max(z, 2))
    setTarget({ mapId, itemId: item.id })
  }
  // 点一下器械：选中并在地图下方给出轻量详情（名称、关联动作、动作指导、记录训练），不直接弹整页。
  const select = item => setTarget({ mapId, itemId: item.id })
  const linked = (located?.exIds || []).map(id => exOr(id)).filter(Boolean)

  // 从训练页带 ?ex=<动作> 进来：把用到这个动作的器械滚到视野中间。
  useEffect(() => {
    if (!located && (!exId || !items.length)) return
    const el = rects.current.get(located ? located.id : items[0].id)
    el?.scrollIntoView?.({ block: 'center', inline: 'center' })
  }, [exId, items, target, located])

  const setMap = next => update(s => { if (mapId) s.gymMaps = { ...(s.gymMaps || {}), [mapId]: { ...next, _ts: Date.now() } } })
  const open = item => gymItemSheet({ mapId, itemId: item.id, editing })
  // 地图管理面板：编辑、导入导出、分享、底图与场馆本身的操作都在这里（首屏只留看与找）。
  const openMore = () => useUI.getState().openSheet(close => <>
    <h3>地图管理</h3>
    <p className="ep-note" style={{ marginTop: -8 }}>{map.name} · {summary.total} 台器械</p>
    <ul className="ep-list-reset">
      <li>
        <button type="button" className="ep-row" onClick={() => { close(); setEditing(e => !e) }}>
          <span className="ep-row-label">{editing ? '完成编辑' : '编辑地图'}</span>
          <span className="ep-row-value">{editing ? '回到查看' : '拖动位置、添加器械'} ›</span>
        </button>
      </li>
      <li>
        <button type="button" className="ep-row" onClick={() => { close(); addItem() }}>
          <span className="ep-row-label">添加器械</span>
          <span className="ep-row-value">放在当前视野中央 ›</span>
        </button>
      </li>
      <li>
        <button type="button" className="ep-row" onClick={() => { close(); basemapRef.current?.click() }}>
          <span className="ep-row-label">{map.basemap.kind === 'none' ? '上传底图' : '更换底图'}</span>
          <span className="ep-row-value">SVG 或图片 ›</span>
        </button>
      </li>
      <li>
        <button type="button" className="ep-row" onClick={() => { close(); fileRef.current?.click() }}>
          <span className="ep-row-label">导入地图</span>
          <span className="ep-row-value">JSON 文件，只新增不覆盖 ›</span>
        </button>
      </li>
      <li>
        <button type="button" className="ep-row" onClick={() => { close(); exportNow() }}>
          <span className="ep-row-label">导出或分享地图</span>
          <span className="ep-row-value">保存成文件 ›</span>
        </button>
      </li>
      <li>
        <button type="button" className="ep-row" onClick={() => { close(); gymVenueSheet({ mode: 'rename', mapId }) }}>
          <span className="ep-row-label">场馆改名</span>
          <span className="ep-row-value">{map.name} ›</span>
        </button>
      </li>
      <li>
        <button type="button" className="ep-row" onClick={() => { close(); gymVenueSheet({ mode: 'new', onDone: id => { setWanted(id); writeActive(id) } }) }}>
          <span className="ep-row-label">新建场馆</span>
          <span className="ep-row-value">空白地图 ›</span>
        </button>
      </li>
      <li>
        <button type="button" className="ep-row" onClick={() => { close(); removeVenue() }}>
          <span className="ep-row-label">删除这个场馆</span>
          <span className="ep-row-value">只删地图，训练记录不受影响 ›</span>
        </button>
      </li>
    </ul>
    <div className="ep-actions" style={{ marginTop: 12 }}>
      <button type="button" className="ep-btn" onClick={close}>关闭</button>
    </div>
  </>)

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

  return (
    <div className="ep-page ep-gymmap">
      <header className="ep-page-head">
        <button type="button" className="ep-back" onClick={() => nav('/training')}>‹ 训练</button>
        <h1 className="ep-page-title">器械地图</h1>
        <p className="ep-page-summary">
          {map ? `${map.name} · ${summary.total} 台器械${summary.off ? ` · ${summary.off} 台不可用` : ''}` : '还没有场馆地图'}
        </p>
      </header>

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
          <section className="ep-card ep-gymmap-tools" aria-label="场馆">
            <div className="ep-chips" role="group" aria-label="场馆">
              {venues.map(v => (
                <button key={v.id} type="button" aria-pressed={v.id === mapId} className="ep-chip" data-on={v.id === mapId || undefined} onClick={() => { setWanted(v.id); writeActive(v.id) }}>{v.map.name}</button>
              ))}
            </div>
            {/* 地图编辑、导入导出、分享与底图管理都在「更多」里；这一页首屏只留看与找。 */}
            <div className="ep-row-actions">
              <button type="button" className="ep-btn" onClick={openMore}>更多</button>
              {editing && <button type="button" className="ep-btn" onClick={() => setEditing(false)}>完成编辑</button>}
            </div>
          </section>

          <section className="ep-card" aria-label="搜索与分类">
            <input className="ep-input" type="search" value={q} placeholder="搜器械、编号、区域或动作" aria-label="搜索器械" onChange={e => setQ(e.target.value)} />
            <div className="ep-chips" role="group" aria-label="器械分类">
              <button type="button" aria-pressed={kind === 'all'} className="ep-chip" data-on={kind === 'all' || undefined} onClick={() => setKind('all')}>全部</button>
              {ITEM_KINDS.filter(k => summary.kinds[k]).map(k => (
                <button key={k} type="button" aria-pressed={kind === k} className="ep-chip" data-on={kind === k || undefined} onClick={() => setKind(k)}>{KIND_LABEL[k]}</button>
              ))}
            </div>
            {exId && (
              <p className="ep-note">
                只显示能做「{nameOf(exId)}」的器械。
                <button type="button" className="ep-link" onClick={resetFilters}>显示全部</button>
              </p>
            )}
            {muscleRows.length > 0 && (
              <>
                <p className="ep-note" style={{ marginTop: 10 }}>按肌群找器械</p>
                <div className="ep-chips" role="group" aria-label="按肌群找器械">
                  <button type="button" aria-pressed={!muscle} className="ep-chip" data-on={!muscle || undefined} onClick={() => setMuscle('')}>全部肌群</button>
                  {muscleRows.map(m => (
                    <button key={m.id} type="button" aria-pressed={muscle === m.id} className="ep-chip" data-on={muscle === m.id || undefined} onClick={() => setMuscle(muscle === m.id ? '' : m.id)}>{m.name}（{m.items}）</button>
                  ))}
                </div>
              </>
            )}
            {filtered && (
              <div className="ep-row-actions" style={{ marginTop: 10 }}>
                {items.length ? (
                  <button type="button" className="ep-btn" onClick={() => locate(items[0])}>
                    {items.length === 1 ? '定位器械' : `定位首台（共 ${items.length} 台）`}
                  </button>
                ) : <span className="ep-note">没有符合条件的器械</span>}
                {!exId && <button type="button" className="ep-btn" onClick={resetFilters}>清除筛选</button>}
              </div>
            )}
          </section>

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
                  <>
                    <p className="ep-note">关联动作：{linked.map(ex => exerciseNameFor(ex)).join('、')}</p>
                    <div className="ep-row-actions">
                      <button type="button" className="ep-btn" onClick={() => exerciseDetailSheet(linked[0])}>动作指导</button>
                      {!located.off && (
                        <button type="button" className="ep-btn ep-btn-primary" onClick={() => recordFromMap(linked.map(ex => ex.id), located.label)}>记录训练</button>
                      )}
                    </div>
                  </>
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
            {map.basemap.kind === 'none' && <p className="ep-note">还没有底图。在编辑模式里上传 SVG 或图片，再把器械拖到对应位置。</p>}
            {editing && <p className="ep-note">编辑模式：拖动器械改位置，点一下打开编辑；添加器械会放在当前视野中央。</p>}
          </section>

          <section className="ep-card" aria-label="器械列表">
            <h2 className="ep-card-title">器械列表{items.length !== summary.total ? `（${items.length} / ${summary.total}）` : ''}</h2>
            {items.length ? (
              <ul className="ep-list-reset">
                {items.map(item => (
                  <li key={item.id} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <button type="button" className="ep-row" style={{ minWidth: 0, overflowWrap: 'anywhere' }} onClick={() => open(item)}>
                      <span className="ep-row-label ep-stack">
                        <span>{item.code ? `${item.code} · ` : ''}{item.label}</span>
                        <span className="ep-row-sub">
                          {[item.zone ? `${item.zone} 区` : '', KIND_LABEL[item.kind] || '', (item.exIds || []).length ? `${item.exIds.length} 个动作` : '未关联动作'].filter(Boolean).join(' · ')}
                        </span>
                        {(muscleNames.get(item.id) || []).length > 0 && (
                          <span className="ep-row-sub">练：{muscleNames.get(item.id).map(m => m.name).join('、')}</span>
                        )}
                      </span>
                      <span className="ep-row-value">
                        {item.off ? <span className="ep-badge" data-tone="warn">不可用</span> : (item.exIds || []).length ? <span className="ep-badge" data-tone="done">可练</span> : null}
                      </span>
                    </button>
                    <button type="button" className="ep-btn" style={{ flexShrink: 0 }} aria-label={`定位${item.label}`} onClick={() => locate(item)}>定位</button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="ep-note">{q || kind !== 'all' || exId || muscle ? '没有符合条件的器械。' : '这张地图还没有器械。'}</p>
            )}
          </section>
        </>
      )}

      <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={e => { onImport(e.target.files?.[0]); e.target.value = '' }} />
      <input ref={basemapRef} type="file" accept=".svg,image/svg+xml,image/png,image/jpeg,image/webp,image/gif" hidden onChange={e => { onBasemap(e.target.files?.[0]); e.target.value = '' }} />
    </div>
  )
}
