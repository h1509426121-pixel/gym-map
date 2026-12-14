// Your own form video of one set (lib/set-videos.js): playing it beside the set, and "Your form
// videos" of an exercise with two dates side by side.
//
// 不再有拍摄或上传新视频的入口：已有的组视频照旧播放、对比与移除（导出走「连同照片和视频导出」）。
//
// Playback follows a form check: muted, looping, inline, with the browser's controls, a 0.5x
// switch to see the bottom of a squat, and full screen on a tap. Files show from the local store
// only, fetched there first when signed in (useMediaUrl); a video kept on the phone that filmed
// it is never asked for anywhere else.
import { useEffect, useMemo, useRef, useState } from 'react'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { t } from '../lib/i18n.js'
import { fmtClip } from '../lib/media-refs.js'
import { setLabel } from '../lib/history.js'
import { speedUnitOf } from '../lib/speed.js'
import { exOr } from '../lib/exercises.js'
import { fmtDate, exerciseNameText } from '../lib/format.js'
import {
  detachSetVideo, removeSavedSetVideo, formVideosFor,
  defaultComparePair, toggleCompare,
} from '../lib/set-videos.js'
import { useMediaUrl, CustomThumb } from './CustomMedia.jsx'
import { Button } from './ui.jsx'
import Icon from './Icon.jsx'
import { isOn } from '../lib/modules.js'

const openSheet = (render, opts) => useUI.getState().openSheet(render, opts)

// iOS plays a video inline and unasked only when it is muted from the start, and React writes
// `muted` too late for that check (see CustomMedia.jsx), so the attribute goes on by hand.
const mute = el => {
  if (!el) return
  el.muted = true
  el.defaultMuted = true
  el.setAttribute('muted', '')
}

/* ------------------------------------------------------------------ playback ------------ */

// The stage takes the video's own shape (a phone films upright), between square-ish and 9:16, so
// it neither letterboxes an upright clip nor towers over the set rows for a landscape one.
const stageShape = m => {
  const r = m && m.width > 0 && m.height > 0 ? m.width / m.height : 3 / 4
  const k = Math.min(16 / 9, Math.max(9 / 16, r))
  return { aspectRatio: String(k), '--fv-r': k }
}

/**
 * One form video, playing: muted, looping, inline, with controls, 0.5x and full screen. `onRemove`
 * adds a Remove (asked once more). A video kept on another phone says so.
 */
export function FormVideoPlayer({ m, label = '', onRemove, compact = false }) {
  const elsewhere = m.local === true
  const main = useMediaUrl(m, { auto: !elsewhere })
  const poster = useMediaUrl(m.poster || null, { auto: !elsewhere })
  const ref = useRef(null)
  const [rate, setRate] = useState(1)
  const [asking, setAsking] = useState(false)
  useEffect(() => { if (ref.current) ref.current.playbackRate = rate }, [rate, main.url])
  const full = () => {
    const v = ref.current
    if (!v) return
    // iOS has no Fullscreen API on a video element, only its own player.
    if (typeof v.requestFullscreen === 'function') v.requestFullscreen().catch(() => {})
    else if (typeof v.webkitEnterFullscreen === 'function') v.webkitEnterFullscreen()
  }
  const missing = !main.url && main.status !== 'loading'
  return <div className={'fv-player' + (compact ? ' compact' : '')}>
    <div className="fv-stage" style={stageShape(m)}>
      {main.url
        ? <video ref={el => { ref.current = el; mute(el); if (el) el.playbackRate = rate }} src={main.url} poster={poster.url || undefined}
            playsInline autoPlay loop controls muted preload="auto" aria-label={label || t('Form video')} />
        : poster.url ? <img src={poster.url} alt="" draggable={false} /> : <div className="fv-x"><Icon name="play" /></div>}
      {!main.url && <div className="fv-msg" onClick={() => { if (!elsewhere) main.load() }}>
        {elsewhere && missing ? t('On the phone that filmed it') : main.status === 'loading' ? t('Loading…') : main.status === 'offline' ? t('You’re offline. Try again once you’re back online.') : missing ? t('This video isn’t on this device') : null}
      </div>}
    </div>
    <div className="fv-bar">
      <div className="fv-speed" role="group" aria-label={t('Playback speed')}>
        {[0.5, 1].map(r => <button key={r} type="button" className={'chip' + (rate === r ? ' on' : '')} aria-pressed={rate === r} onClick={() => setRate(r)} dir="ltr">{r === 0.5 ? '0.5×' : '1×'}</button>)}
      </div>
      {m.dur != null && <span className="small dim" dir="ltr">{fmtClip(m.dur)}</span>}
      <span style={{ flex: 1 }} />
      {onRemove && <button type="button" className="iconbtn" aria-label={t('Remove video')} title={t('Remove video')} onClick={() => setAsking(a => !a)}><Icon name="trash" /></button>}
      <button type="button" className="iconbtn" aria-label={t('Full screen')} title={t('Full screen')} disabled={!main.url} onClick={full}><Icon name="expand" /></button>
    </div>
    {asking && <div className="fv-ask">
      <span>{t('Remove this video?')}</span>
      <Button variant="ghost" size="sm" onClick={() => setAsking(false)}>{t('Cancel')}</Button>
      <Button variant="danger" size="sm" onClick={() => { setAsking(false); onRemove() }}>{t('Remove')}</Button>
    </div>}
  </div>
}

/** The small badge under a set row with a video: its length, and a tap that opens or closes the
 *  player right there. */
export function SetVideoBadge({ m, open, onToggle }) {
  return <button type="button" className={'fv-badge' + (open ? ' on' : '')} aria-expanded={open} onClick={onToggle}>
    <Icon name="camera" />
    <span>{t('Form video')}</span>
    {m.dur != null && <span className="dim" dir="ltr">{fmtClip(m.dur)}</span>}
    <Icon name={open ? 'chevronUp' : 'chevronDown'} />
  </button>
}

/** The player under a set of the session in progress, with Remove. Nothing here films a new
 *  video: a set's own video is kept and watched, not shot again from the workout screen. */
export function ActiveSetVideo({ m, at, label }) {
  const update = useStore(s => s.update)
  return <div className="fv-inline">
    <FormVideoPlayer m={m} label={label} compact
      onRemove={() => update(s => { detachSetVideo(s, at, m.hash) })} />
  </div>
}

/* ------------------------------------------------------------------ an exercise's videos */

const itemLabel = (it, exId, st) => setLabel(exId, it.row, it.w?.entries?.[it.entry]?.target, speedUnitOf(st))

/** Opens the set video `v` (workoutSetVideos) of the saved workout `w`, from its photos and videos. */
export function openWorkoutSetVideo(w, v) {
  const row = w?.entries?.[v.entry]?.sets?.[v.set]
  if (!row) return
  openSavedVideo({ key: v.entry + ':' + v.set, wid: w.id ?? null, w, d: w.d || '', start: w.start || 0, entry: v.entry, set: v.set, row, m: v.m }, v.exId)
}

/** One saved set video in a sheet of its own, with Remove. */
function openSavedVideo(it, exId) {
  openSheet(close => <SavedVideo it={it} exId={exId} close={close} />)
}
function SavedVideo({ it, exId, close }) {
  const S = useStore(s => s.S)
  const update = useStore(s => s.update)
  return <>
    <h3 style={{ marginBottom: 2 }}>{fmtDate(it.d, true, true)}</h3>
    <div className="muted small" style={{ marginBottom: 10 }}>{exerciseNameText(exOr(exId))} · {itemLabel(it, exId, S)}</div>
    <FormVideoPlayer m={it.m} label={fmtDate(it.d, true, true)}
      onRemove={() => { update(s => { removeSavedSetVideo(s, it.w, it.m.hash) }); close() }} />
  </>
}

/**
 * "Your form videos" of one exercise, newest first, in its history and its details: a tap plays
 * one, Compare puts two dates side by side (the newest and the oldest to start with). Nothing
 * while the exercise has none.
 */
// Form videos are a module (Settings → Modules): off, the section is gone; the videos stay.
export function FormVideosSection({ exId }) {
  const on = useStore(s => isOn(s.S, 'videos'))
  return on ? <FormVideosList exId={exId} /> : null
}

function FormVideosList({ exId }) {
  const S = useStore(s => s.S)
  const items = useMemo(() => formVideosFor(S, exId), [S.workouts, exId])
  const [picking, setPicking] = useState(false)
  const [sel, setSel] = useState([])
  if (!items.length) return null
  const tap = it => (picking ? setSel(toggleCompare(sel, it.key, items)) : openSavedVideo(it, exId))
  return <div className="fv-section">
    <h4 className="sec">{t('Your form videos')}</h4>
    <div className="fv-strip">
      {items.map(it => <button key={it.key} type="button" data-swipe-ignore
        className={'fv-tile' + (picking && sel.includes(it.key) ? ' pp-selected' : '')}
        aria-pressed={picking ? sel.includes(it.key) : undefined}
        aria-label={fmtDate(it.d, true, true) + ', ' + itemLabel(it, exId, S)} onClick={() => tap(it)}>
        <span className="fv-thumb"><CustomThumb ex={{ custom: true, media: it.m }} /><span className="wmedia-kind"><Icon name="play" /></span></span>
        <span className="fv-date">{fmtDate(it.d)}</span>
        <span className="fv-set">{itemLabel(it, exId, S)}</span>
      </button>)}
    </div>
    {items.length >= 2 && (picking
      ? <div className="row fv-pick">
          <Button size="sm" variant="primary" icon="sides" disabled={sel.length !== 2}
            onClick={() => openCompare(sel.map(k => items.find(x => x.key === k)), exId)}>{t('Compare')}</Button>
          <Button size="sm" variant="ghost" onClick={() => setPicking(false)}>{t('Cancel')}</Button>
          <span className="small dim">{t('Pick two dates')}</span>
        </div>
      : <Button size="sm" variant="tinted" icon="sides" style={{ marginTop: 8 }}
          onClick={() => { setPicking(true); setSel(defaultComparePair(items)) }}>{t('Compare two dates')}</Button>)}
  </div>
}

function openCompare(pair, exId) {
  if (pair.length !== 2 || pair.some(x => !x)) return
  openSheet(close => <CompareVideos pair={pair} exId={exId} close={close} />)
}

/**
 * Two dates side by side, newer first: both muted and looping, one set of controls for both —
 * restart together, 0.5x together, play and pause together — so the same moment of the lift
 * lines up.
 */
export function CompareVideos({ pair, exId }) {
  const S = useStore(s => s.S)
  const refs = [useRef(null), useRef(null)]
  const [rate, setRate] = useState(1)
  const [paused, setPaused] = useState(false)
  const each = fn => refs.forEach(r => { if (r.current) fn(r.current) })
  useEffect(() => { each(v => { v.playbackRate = rate }) }, [rate])
  const restart = () => each(v => { v.currentTime = 0; v.play()?.catch?.(() => {}) })
  const toggle = () => { const p = !paused; setPaused(p); each(v => { if (p) v.pause(); else v.play()?.catch?.(() => {}) }) }
  return <>
    <h3 style={{ marginBottom: 10 }}>{t('Compare two dates')}</h3>
    <div className="fv-compare">
      {pair.map((it, i) => <CompareSide key={it.key} it={it} vref={refs[i]} rate={rate} label={itemLabel(it, exId, S)} />)}
    </div>
    <div className="fv-bar" style={{ justifyContent: 'center' }}>
      <button type="button" className="iconbtn" aria-label={t('Restart both')} title={t('Restart both')} onClick={restart}><Icon name="reset" /></button>
      <button type="button" className="iconbtn" aria-label={paused ? t('Play both') : t('Pause both')} onClick={toggle}><Icon name={paused ? 'play' : 'pause'} /></button>
      <div className="fv-speed" role="group" aria-label={t('Playback speed')}>
        {[0.5, 1].map(r => <button key={r} type="button" className={'chip' + (rate === r ? ' on' : '')} aria-pressed={rate === r} onClick={() => setRate(r)} dir="ltr">{r === 0.5 ? '0.5×' : '1×'}</button>)}
      </div>
    </div>
  </>
}

function CompareSide({ it, vref, rate, label }) {
  const elsewhere = it.m.local === true
  const main = useMediaUrl(it.m, { auto: !elsewhere })
  const poster = useMediaUrl(it.m.poster || null, { auto: !elsewhere })
  return <figure className="fv-side">
    <div className="fv-stage" style={stageShape(it.m)}>
      {main.url
        ? <video ref={el => { vref.current = el; mute(el); if (el) el.playbackRate = rate }} src={main.url} poster={poster.url || undefined}
            playsInline autoPlay loop muted preload="auto" aria-label={label} />
        : poster.url ? <img src={poster.url} alt="" draggable={false} /> : <div className="fv-x"><Icon name="play" /></div>}
      {!main.url && <div className="fv-msg">{elsewhere ? t('On the phone that filmed it') : main.status === 'loading' ? t('Loading…') : t('This video isn’t on this device')}</div>}
    </div>
    <figcaption><b>{fmtDate(it.d, true, true)}</b><span className="dim">{label}</span></figcaption>
  </figure>
}
