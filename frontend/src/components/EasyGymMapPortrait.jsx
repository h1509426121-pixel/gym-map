import { useEffect, useMemo, useRef, useState } from 'react'
import {
  PORTRAIT_FLOOR, PORTRAIT_STAIRS, portraitBounds, stationLines, presentationType, stationVisible,
  symbolPath, nameTypography, hitStation,
} from '../lib/easy-gymmap-portrait.js'

// 器械地图的竖版示意图 —— 旧版 Easy Pro 手机上的那张图（390 × 592 的竖版场地）。
//
// 器械按竖版位置画成圆角卡片，名字直接写在卡片上；训练凳按需出现，史密斯架、杠铃杆架与固定杠铃区
// 画符号、不写名字；楼梯口是左下角的两块横线。选中的一台蓝色描边。点一下选中，详情在地图下方。
//
// 这是展示层：不改任何数据，位置仍然在平面图上编辑（views/EasyGymMap.jsx 的「平面图」）。

const ROOT_UNIT = () => {
  try { return parseFloat(getComputedStyle(document.documentElement).fontSize) || 16 } catch { return 16 }
}

// 名字宽度（单位：字号的倍数）。有 canvas 就量，没有就按中日韩一个字、拉丁半个字估。
const measureCache = new Map()
let measureCtx = null
const approxUnits = text => [...String(text)].reduce((sum, ch) => sum + (/[\u2e80-\u9fff\uff00-\uffef]/.test(ch) ? 1 : 0.55), 0)
function units(text) {
  if (measureCache.has(text)) return measureCache.get(text)
  let u
  try {
    measureCtx = measureCtx || document.createElement('canvas').getContext('2d')
    measureCtx.font = '400 100px system-ui, sans-serif'
    u = Math.max(0.1, measureCtx.measureText(text).width / 100)
  } catch {
    u = Math.max(0.1, approxUnits(text))
  }
  measureCache.set(text, u)
  return u
}

const levelFor = (scale, typicalWidth) => {
  const px = scale * typicalWidth
  return px >= 116 ? 'near' : px >= 48 ? 'browse' : 'overview'
}

/**
 * items      当前地图的全部器械（{ id, label, code, off }）
 * selectedId 选中的器械 id
 * matchIds   筛选结果（Set）；有筛选时，不在结果里的器械变淡
 * zoom       放大倍数（1 = 适应宽度）
 * onSelect   选中回调（item）
 */
export default function EasyGymMapPortrait({ items, selectedId, matchIds = null, zoom = 1, focusId = null, focusKey = 0, onSelect }) {
  const host = useRef(null)
  const svgRef = useRef(null)
  const [width, setWidth] = useState(0)

  useEffect(() => {
    const el = host.current
    if (!el || typeof ResizeObserver === 'undefined') { setWidth(el?.clientWidth || 0); return }
    const ro = new ResizeObserver(() => setWidth(el.clientWidth))
    ro.observe(el)
    setWidth(el.clientWidth)
    return () => ro.disconnect()
  }, [])

  const stations = useMemo(() => (Array.isArray(items) ? items : [])
    .map(item => {
      const bounds = portraitBounds(item?.id)
      if (!bounds) return null
      const type = presentationType(item.id)
      const selected = item.id === selectedId
      const match = !!matchIds && matchIds.has(item.id)
      const state = selected ? 'selected' : match ? 'match' : matchIds ? 'muted' : 'normal'
      const visible = stationVisible(item.id, selected || match)
      return { item, bounds, type, state, visible }
    })
    .filter(Boolean), [items, selectedId, matchIds])

  const typicalWidth = useMemo(() => {
    const widths = stations.map(s => s.bounds.width).sort((a, b) => a - b)
    return widths[Math.floor(widths.length / 2)] || 28
  }, [stations])

  const scale = width ? (width * zoom) / PORTRAIT_FLOOR.width : 0
  const level = levelFor(scale || 1, typicalWidth)
  const unit = ROOT_UNIT()
  const maxName = level === 'overview' ? Math.min(unit * 0.5, 8) : unit * 0.875

  const labels = useMemo(() => {
    if (!scale) return []
    const out = []
    for (const st of stations) {
      const show = st.visible && (st.type === 'label' || st.type === 'on-demand' || st.state === 'selected' || (st.state === 'match' && level !== 'overview'))
      if (!show) continue
      const b = st.bounds
      const w = b.width * scale, h = b.height * scale
      const full = String(st.item.label || '')
      const short = stationLines(st.item.id)
      const fullFits = level !== 'overview' && units(full) * maxName <= w - 4 && h >= maxName * 1.5
      const lines = fullFits ? [full] : short.length ? short : [full]
      const name = nameTypography(w, h, lines.map(units), maxName)
      out.push({
        id: st.item.id,
        state: st.state,
        lines,
        size: name / scale,
        cx: b.x + b.width / 2,
        cy: b.y + b.height / 2,
      })
    }
    return out
  }, [stations, scale, level, maxName])

  const labelIds = useMemo(() => new Set(labels.map(l => l.id)), [labels])

  // 「定位」时把那一台滚到视野中间（只动这个滚动容器，不动整页）。
  useEffect(() => {
    if (!focusKey) return
    const el = host.current
    const st = stations.find(s => s.item.id === focusId)
    if (!el || !st) return
    const pxPerUnit = (el.clientWidth * zoom) / PORTRAIT_FLOOR.width
    el.scrollTop = Math.max(0, (st.bounds.y + st.bounds.height / 2) * pxPerUnit - el.clientHeight / 2)
    el.scrollLeft = Math.max(0, (st.bounds.x + st.bounds.width / 2) * pxPerUnit - el.clientWidth / 2)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusKey])

  const pick = event => {
    const svg = svgRef.current
    if (!svg || !scale) return
    const r = svg.getBoundingClientRect()
    const point = {
      x: ((event.clientX - r.left) / r.width) * PORTRAIT_FLOOR.width,
      y: ((event.clientY - r.top) / r.height) * PORTRAIT_FLOOR.height,
    }
    const hit = hitStation(stations.filter(s => s.visible), point, scale)
    if (hit) onSelect?.(hit.item)
  }

  return (
    <div className="ep-gmap-scroll" ref={host}>
      <svg
        ref={svgRef}
        className="ep-gmap-svg"
        style={{ width: `${zoom * 100}%` }}
        viewBox={`0 0 ${PORTRAIT_FLOOR.width} ${PORTRAIT_FLOOR.height}`}
        role="group"
        aria-label="器械地图"
        onClick={pick}
      >
        <rect className="ep-gmap-floor" x="0" y="0" width={PORTRAIT_FLOOR.width} height={PORTRAIT_FLOOR.height} />
        <g className="ep-gmap-stairs" aria-hidden="true">
          {PORTRAIT_STAIRS.map(b => (
            <g key={`${b.x}-${b.y}`}>
              <rect x={b.x} y={b.y} width={b.width} height={b.height} rx="4" />
              {Array.from({ length: Math.max(0, Math.floor((b.height - 14) / 16) + 1) }, (_, i) => b.y + 10 + i * 16)
                .filter(y => y < b.y + b.height - 4)
                .map(y => <path key={y} d={`M${b.x + 5} ${y} H${b.x + b.width - 5}`} strokeWidth="0.7" />)}
            </g>
          ))}
        </g>
        {stations.map(st => (
          <g
            key={st.item.id}
            className="ep-gmap-station"
            data-state={st.state}
            data-type={st.type}
            data-label={labelIds.has(st.item.id) ? 'true' : undefined}
            data-off={st.item.off || undefined}
            style={st.visible ? undefined : { display: 'none' }}
            aria-hidden={st.visible ? undefined : true}
            role="button"
            tabIndex={st.visible ? 0 : -1}
            aria-pressed={st.state === 'selected'}
            aria-label={`${st.item.code ? st.item.code + ' ' : ''}${st.item.label}${st.item.off ? '（不可用）' : ''}`}
            onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect?.(st.item) } }}
          >
            <rect className="ep-gmap-foot" x={st.bounds.x} y={st.bounds.y} width={st.bounds.width} height={st.bounds.height} rx="3" />
            {st.type !== 'label' && st.type !== 'on-demand' && (
              <path className="ep-gmap-symbol" d={symbolPath(st.type, st.bounds) || undefined} />
            )}
          </g>
        ))}
        <g className="ep-gmap-labels" aria-hidden="true">
          {labels.map(l => {
            const lineHeight = l.size * 1.25
            const total = l.lines.length * lineHeight
            return (
              <text key={l.id} className="ep-gmap-label" data-state={l.state} fontSize={l.size} textAnchor="middle" dominantBaseline="central">
                {l.lines.map((line, i) => (
                  <tspan key={i} x={l.cx} y={l.cy - total / 2 + lineHeight * (i + 0.5)}>{line}</tspan>
                ))}
              </text>
            )
          })}
        </g>
      </svg>
    </div>
  )
}
