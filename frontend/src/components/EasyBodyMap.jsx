import { useEffect, useState } from 'react'
import { INERT } from '../lib/muscles.js'
import { EASY_BY_ID, SLUG_TO_EASY, EASY_STATE_LABEL } from '../lib/easy-muscles.js'

// Easy Pro's front-and-back muscle map.
//
// The geometry is openGym's (lib/body-geometry.js → MuscleMap, MIT): four views, each with its own
// viewBox, split into the shoulder heads and the lats. Easy Pro draws it differently from
// openGym's BodyMap:
//
//   - one <g data-muscle> per Easy Pro muscle (16 ids), so a whole muscle is one tap target and
//     one keyboard stop, instead of one button per painted path
//   - both views are always rendered, because no single view shows every muscle
//   - a muscle's state is Easy Pro's 需要休息 / 恢复中 / 状态平稳 / 暂无记录
//   - muscles Easy Pro never estimated (serratus, tibialis) are drawn as plain anatomy and are
//     never given a state

let CACHE = null
let PENDING = null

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

function View({ view, states, selected, onSelect, label }) {
  const groups = new Map()
  const inert = []
  for (const [slug, list] of Object.entries(view.p || {})) {
    const id = SLUG_TO_EASY[slug]
    if (id) {
      if (!groups.has(id)) groups.set(id, [])
      groups.get(id).push(...list)
    } else {
      inert.push(...list.map(d => ({ slug, d })))
    }
  }
  const activate = (event, id) => {
    if (event.key !== 'Enter' && event.key !== ' ') return
    event.preventDefault()
    onSelect(id)
  }
  return (
    <svg className="ep-bm-v" viewBox={view.vb} role="group" aria-label={label}>
      {inert.map((p, i) => (
        <path key={'a' + p.slug + i} className={INERT.includes(p.slug) ? 'ep-bm-sil' : 'ep-bm-untracked'} d={p.d} />
      ))}
      {[...groups.entries()].map(([id, paths]) => {
        const state = states[id]?.state || 'unknown'
        const name = EASY_BY_ID[id]?.name || id
        return (
          <g
            key={id}
            className="ep-bm-muscle"
            data-muscle={id}
            data-state={state}
            data-selected={String(selected === id)}
            role="button"
            tabIndex={0}
            aria-pressed={selected === id}
            aria-label={`${name}，${EASY_STATE_LABEL[state]}`}
            onClick={() => onSelect(id)}
            onKeyDown={event => activate(event, id)}
          >
            {paths.map((d, i) => <path key={i} d={d} />)}
          </g>
        )
      })}
    </svg>
  )
}

/**
 * <EasyBodyMap states={easyFatigue(fatigue, trained)} selected="chest" onSelect={id => …} />
 *
 * @param {{body?: 'male'|'female', states: Record<string, {state: string}>, selected?: string, onSelect: (id: string) => void}} props
 */
export default function EasyBodyMap({ body = 'male', states = {}, selected, onSelect }) {
  const paths = useGeometry()
  const g = paths && (paths[body] || paths.male)
  if (!g) return <div className="ep-bm-ph" aria-hidden="true" />
  return (
    <div className="ep-bm">
      <View view={g.front} states={states} selected={selected} onSelect={onSelect} label={(body === 'female' ? '女性' : '男性') + '人体正面肌群图'} />
      <View view={g.back} states={states} selected={selected} onSelect={onSelect} label={(body === 'female' ? '女性' : '男性') + '人体背面肌群图'} />
    </div>
  )
}
