// The photos and videos of a logged workout — a progress photo, a form-check clip — in the
// workout's detail sheet, and the full-screen viewer they open in.
//
// 不再有拍摄或上传新照片、视频的入口：已有的照旧显示、打开与移除（导出走「连同照片和视频导出」）。
// The list lives on the saved workout (lib/workout-media.js, stamped so the sync keeps the
// version edited last), thumbnails and the viewer show from the local store exactly as
// CustomMedia does — posters only in the grid, a main file only once it is opened (or made
// local by the sync), nothing ever loaded from a server URL. They are the owner's own: no Coach
// payload, MCP tool, plan file or "Copy as text" reads `media`; only the zip backup carries the
// files.
import { useEffect, useRef, useState } from 'react'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { t } from '../lib/i18n.js'
import { workoutMediaOf } from '../lib/media-refs.js'
import { removeWorkoutMedia } from '../lib/workout-media.js'
import { sameWorkout } from '../lib/workout-date.js'
import { CustomThumb, MediaView } from './CustomMedia.jsx'
import { workoutSetVideos } from '../lib/set-videos.js'
import { openWorkoutSetVideo } from './SetVideo.jsx'
import { Button } from './ui.jsx'
import Icon from './Icon.jsx'
import { exOr } from '../lib/exercises.js'
import { exerciseNameText } from '../lib/format.js'

// The saved record `w` stands for, as the store holds it now: another device, the date row or
// this very sheet may have written it since the caller got its copy.
const useRecord = w => useStore(s => (s.S.workouts || []).find(x => x && sameWorkout(x, w)) || null)

/** The number of photos and videos a workout shows, its sets' form videos included — for the
 *  history row's small badge. */
export const workoutMediaCount = w => workoutMediaOf(w).length + workoutSetVideos(w).length

/**
 * The grid of a workout's photos and videos. Nothing at all while there is nothing to show.
 */
export default function WorkoutMediaSection({ w }) {
  const rec = useRecord(w)
  if (!rec) return null
  const list = workoutMediaOf(rec)
  // The form videos filmed for its sets (lib/set-videos.js), after its own photos and videos:
  // they live on their sets and have their own cap.
  const setVideos = workoutSetVideos(rec)
  if (!list.length && !setVideos.length) return null

  return <div className="wmedia">
    <div className="small muted wmedia-h">{t('Photos & videos')}</div>
    <div className="wmedia-grid">
      {list.map((m, i) => (
        <button key={m.hash} type="button" className="wmedia-item" data-swipe-ignore
          aria-label={t('Photo or video {0} of {1}', i + 1, list.length)}
          onClick={() => openWorkoutMediaViewer(w, i)}>
          <CustomThumb ex={{ custom: true, media: m }} />
          {m.kind !== 'image' && <span className="wmedia-kind"><Icon name="play" /></span>}
        </button>
      ))}
      {setVideos.map(v => (
        <button key={'s' + v.m.hash} type="button" className="wmedia-item" data-swipe-ignore
          aria-label={t('Form video: {0}', exerciseNameText(exOr(v.exId)))}
          onClick={() => openWorkoutSetVideo(rec, v)}>
          <CustomThumb ex={{ custom: true, media: v.m }} />
          <span className="wmedia-kind"><Icon name="camera" /></span>
        </button>
      ))}
    </div>
  </div>
}

/** Opens the full-screen viewer on the `index`-th photo or video of the saved workout `w`. */
export function openWorkoutMediaViewer(w, index = 0) {
  useUI.getState().openSheet(close => <WorkoutMediaViewer w={w} index={index} close={close} />, { kind: 'viewer' })
}

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select, textarea, video[controls], [tabindex]:not([tabindex="-1"])'

export function WorkoutMediaViewer({ w, index = 0, close }) {
  const rec = useRecord(w)
  const update = useStore(s => s.update)
  const list = workoutMediaOf(rec)
  const [i, setI] = useState(index)
  const [asking, setAsking] = useState(false)
  const box = useRef(null)
  const at = Math.min(i, list.length - 1)
  const m = at >= 0 ? list[at] : null
  // The last one removed here, or the workout deleted on another device: nothing left to show.
  useEffect(() => { if (!m) close() }, [!m])
  // Focus moves in on open (onto Close) and back to what opened it on the way out.
  useEffect(() => {
    const before = document.activeElement
    box.current?.querySelector('button')?.focus()
    return () => { if (before && typeof before.focus === 'function' && before.isConnected) before.focus() }
  }, [])
  if (!m) return null
  const go = d => { setAsking(false); setI((at + d + list.length) % list.length) }
  const remove = () => {
    let removed = false
    update(s => { removed = removeWorkoutMedia(s, w, m.hash) })
    setAsking(false)
    if (removed && at >= list.length - 1) setI(Math.max(0, at - 1))
  }
  // Tab stays inside the viewer (it covers the whole screen, and the page behind is not there to
  // reach); left and right step through the list — mirrored where the language reads right to
  // left, as the arrows on screen are. A video's own controls keep the arrows while focused.
  const onKeyDown = e => {
    if (e.key === 'Tab') {
      const items = [...(box.current?.querySelectorAll(FOCUSABLE) || [])]
      if (!items.length) return
      const first = items[0], last = items.at(-1)
      const inside = box.current.contains(document.activeElement)
      if (e.shiftKey && (!inside || document.activeElement === first || document.activeElement === box.current)) { e.preventDefault(); last.focus() }
      else if (!e.shiftKey && (!inside || document.activeElement === last)) { e.preventDefault(); first.focus() }
      return
    }
    if ((e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') || list.length < 2 || asking) return
    if (e.target?.tagName === 'VIDEO' || e.target?.tagName === 'INPUT') return
    const rtl = document.documentElement.dir === 'rtl'
    e.preventDefault()
    go((e.key === 'ArrowRight') !== rtl ? 1 : -1)
  }
  return <div className="mviewer" role="dialog" aria-modal="true" aria-label={t('Photos & videos')} ref={box} tabIndex={-1} onKeyDown={onKeyDown}>
    <div className="mviewer-bar">
      <button type="button" className="iconbtn" aria-label={t('Close')} onClick={close}><Icon name="xmark" /></button>
      <span className="mviewer-count" dir="ltr">{at + 1} / {list.length}</span>
      <button type="button" className="iconbtn" aria-label={t('Remove')} onClick={() => setAsking(a => !a)}><Icon name="trash" /></button>
    </div>
    <div className="mviewer-stage">
      <MediaView key={m.hash} m={m} cls="exmedia viewer" name={rec?.name || ''} />
    </div>
    {asking && <div className="mviewer-ask">
      <div className="mviewer-ask-t">{t('Remove this photo or video?')}</div>
      <div className="mviewer-ask-b">
        <Button variant="ghost" size="sm" onClick={() => setAsking(false)}>{t('Cancel')}</Button>
        <Button variant="danger" size="sm" onClick={remove}>{t('Remove')}</Button>
      </div>
    </div>}
    {list.length > 1 && !asking && <div className="mviewer-nav">
      <button type="button" className="iconbtn" aria-label={t('Previous')} onClick={() => go(-1)}><Icon name="chevronLeft" /></button>
      <button type="button" className="iconbtn" aria-label={t('Next')} onClick={() => go(1)}><Icon name="chevronRight" /></button>
    </div>}
  </div>
}
