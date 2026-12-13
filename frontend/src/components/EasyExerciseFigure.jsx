import { useEffect, useState } from 'react'
import { musclesOf } from '../lib/muscles.js'
import { SLUG_TO_EASY } from '../lib/easy-muscles.js'
import Icon from './Icon.jsx'

// 动作的图形识别：一张统一风格的人体轮廓，把这个动作主要练的肌群点亮。
//
// 几何是仓库里已有的人体矢量（lib/body-geometry.js → MuscleMap，MIT），不引入任何图片服务、
// 付费素材或新依赖；不是力量类（跑步、拉伸、瑜伽…）或读不到肌群的动作，用图标注册表里
// 同一套线条风格的器械 / 姿态图标（components/Icon.jsx 是界面图标的唯一来源）。
//
// 性能：每个视图的全部路径第一次用到时合成一条轮廓路径（body-paths 的每条 d 都以绝对 M 开头，
// 直接相连就是同一条路径的多个子路径），点亮的肌群另合成一条 —— 一个动作只画两个 <path>，
// 列表再长也不会因为几百个节点卡顿。画面再裁到点亮肌群附近，40px 的格子里也认得出练哪里。

/** 从背面才看得清的肌群：先看背面，没有再回到正面。 */
const BACK_SIDE = new Set(['upper-back', 'lower-back', 'hamstring', 'gluteal', 'trapezius', 'triceps', 'calves'])
/** 画人体轮廓的类别；其余（心肺、拉伸、瑜伽…）用图标。 */
const FIGURE_CATS = new Set(['strength', 'calisthenics', 'olympic', 'plyometrics', 'isometric', 'rehab'])

let CACHE = null
let PENDING = null
const BUILT = new WeakMap()
const FIGS = new Map()

function useGeometry() {
  const [paths, setPaths] = useState(CACHE)
  useEffect(() => {
    if (CACHE) return
    let alive = true
    PENDING = PENDING || import('../lib/body-geometry.js').then(m => (CACHE = m.default))
    PENDING.then(p => { if (alive) setPaths(p) }).catch(() => {})
    return () => { alive = false }
  }, [])
  return paths
}

/** 一个视图的轮廓与按 slug 分好的路径；合成结果按几何对象缓存。 */
function builtFor(g, body, side) {
  const view = g?.[body]?.[side] || g?.male?.[side]
  if (!view) return null
  let perBody = BUILT.get(g)
  if (!perBody) BUILT.set(g, perBody = {})
  const key = body + ':' + side
  if (!perBody[key]) {
    const bySlug = {}
    for (const [slug, paths] of Object.entries(view.p || {})) bySlug[slug] = (paths || []).join('')
    perBody[key] = { vb: view.vb, sil: Object.values(bySlug).join(''), bySlug }
  }
  return perBody[key]
}

const TOKEN = /[a-zA-Z]|-?\d*\.?\d+(?:e[-+]?\d+)?/gi
const isCmd = t => /^[a-zA-Z]$/.test(t)

/**
 * 一段路径数据的大致范围（端点与控制点）。只用来裁画面，所以弧线按端点算、标志位写成
 * 「01」这种紧凑写法时也认得出来，不需要逐字节精确。
 */
function bboxOf(d) {
  const tokens = d.match(TOKEN) || []
  let i = 0, cmd = '', x = 0, y = 0
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
  const add = (px, py) => {
    if (px < minX) minX = px
    if (px > maxX) maxX = px
    if (py < minY) minY = py
    if (py > maxY) maxY = py
  }
  const next = () => Number(tokens[i++])
  while (i < tokens.length) {
    if (isCmd(tokens[i])) {
      cmd = tokens[i++]
      if (cmd === 'z' || cmd === 'Z') continue
    }
    const rel = cmd === cmd.toLowerCase()
    const ox = rel ? x : 0, oy = rel ? y : 0
    switch (cmd.toUpperCase()) {
      case 'M': x = ox + next(); y = oy + next(); add(x, y); cmd = rel ? 'l' : 'L'; break
      case 'L': x = ox + next(); y = oy + next(); add(x, y); break
      case 'H': x = ox + next(); add(x, y); break
      case 'V': y = oy + next(); add(x, y); break
      case 'C': { add(ox + next(), oy + next()); add(ox + next(), oy + next()); x = ox + next(); y = oy + next(); add(x, y); break }
      case 'S': { add(ox + next(), oy + next()); x = ox + next(); y = oy + next(); add(x, y); break }
      case 'Q': { add(ox + next(), oy + next()); x = ox + next(); y = oy + next(); add(x, y); break }
      case 'T': x = ox + next(); y = oy + next(); add(x, y); break
      case 'A': {
        const nums = []
        while (i < tokens.length && !isCmd(tokens[i])) nums.push(Number(tokens[i++]))
        if (nums.length >= 2) { x = ox + nums[nums.length - 2]; y = oy + nums[nums.length - 1]; add(x, y) }
        break
      }
      default: i++
    }
  }
  return Number.isFinite(minX) ? { x: minX, y: minY, w: maxX - minX, h: maxY - minY } : null
}

/** 把画面裁到点亮的肌群附近：正方形、四周留出轮廓，不超出整个视图太多。 */
function cropTo(vb, on) {
  const box = bboxOf(on)
  const [vx, vy, vw, vh] = String(vb).split(' ').map(Number)
  if (!box || !Number.isFinite(vw) || !Number.isFinite(vh)) return vb
  const side = Math.min(Math.max(box.w, box.h) * 1.9, Math.max(vw, vh))
  const cx = box.x + box.w / 2, cy = box.y + box.h / 2
  const x = Math.min(Math.max(cx - side / 2, vx), vx + vw - side)
  const y = Math.min(Math.max(cy - side / 2, vy), vy + vh - side)
  return `${x} ${y} ${side} ${side}`
}

/** 这个动作点亮哪些肌群、画哪一面；读不到肌群时返回 null。 */
export function figureOf(ex, g, body = 'male') {
  const weights = musclesOf(ex) || {}
  const ranked = Object.entries(weights).filter(([, w]) => w > 0).sort((a, b) => b[1] - a[1])
  if (!ranked.length) return null
  const top = ranked[0][0]
  const easyTop = SLUG_TO_EASY[top]
  const sides = easyTop && BACK_SIDE.has(easyTop) ? ['back', 'front'] : ['front', 'back']
  const side = sides.find(s => builtFor(g, body, s)?.bySlug[top]) || sides[0]
  const built = builtFor(g, body, side)
  if (!built) return null
  // 主要肌群（不弱于主肌群一半的）都点亮，这样复合动作不会只亮一小块。
  const floor = ranked[0][1] * 0.5
  const slugs = ranked.filter(([slug, w]) => w >= floor && built.bySlug[slug]).map(([slug]) => slug)
  if (!slugs.length) return null
  const key = body + ':' + side + ':' + slugs.join(',')
  let fig = FIGS.get(key)
  if (!fig) {
    const on = slugs.map(slug => built.bySlug[slug]).join('')
    FIGS.set(key, fig = { side, vb: cropTo(built.vb, on), sil: built.sil, on })
  }
  return fig
}

/** 不画人体时用哪个图标：按类别与器械选，不让所有动作都落到同一个哑铃上。 */
export function figureIconOf(ex) {
  const cat = ex?.cat || ''
  const eq = String(ex?.eq || '').toLowerCase()
  if (/swim/.test(eq)) return 'swim'
  if (/bike|cycl|spin/.test(eq)) return 'bike'
  if (cat === 'cardio') return 'figureRun'
  if (cat === 'combat') return 'boxing'
  if (cat === 'stretching' || cat === 'mobility' || cat === 'yoga' || cat === 'pilates') return 'stretch'
  if (/kettlebell/.test(eq)) return 'kettlebell'
  if (/barbell/.test(eq)) return 'barbell'
  if (/pull-up|pull up|chin/.test(eq)) return 'pullup'
  if (/machine|cable|leverage|sled/.test(eq)) return 'machine'
  if (/bench/.test(eq)) return 'bench'
  if (/dumbbell/.test(eq)) return 'dumbbell'
  return 'figureStrength'
}

/** <EasyExerciseFigure ex={ex} /> —— 纯装饰，旁边的文字已经写清这是什么动作。 */
export default function EasyExerciseFigure({ ex, body = 'male' }) {
  const g = useGeometry()
  const fig = g && (!ex?.cat || FIGURE_CATS.has(ex.cat)) ? figureOf(ex, g, body) : null
  return (
    <span className="ep-ex-fig" aria-hidden="true">
      {fig ? (
        <svg viewBox={fig.vb} focusable="false" data-side={fig.side}>
          <path className="ep-ex-fig-sil" d={fig.sil} />
          <path className="ep-ex-fig-on" d={fig.on} />
        </svg>
      ) : <Icon name={figureIconOf(ex)} />}
    </span>
  )
}
