// Every progress photo in one place, newest first: removing one, changing the day a photo is filed
// under, and a before/after comparison between any two.
//
// 不再有拍摄或上传新照片的入口：已有的进度照照旧浏览、对比、改日期与移除（导出走「连同照片和视频
// 导出」）。照片仍分两种存放方式：当天有训练记录的放在那条训练上（addWorkoutMedia 写入的
// `media` 列表，WorkoutMedia.jsx 读的就是它），没有训练记录的那天或超出训练上限的记在当天名下
// （#557，lib/day-photos.js `dayPhotos`）。
//
// Both kinds are private to the account like every other photo (DATA_DIR/uploads/<uid>/,
// api/media.js). Nothing here shares them anywhere: a trainer sees them only through the member's
// own "photos" grant (api/permissions.js), the community library only when the person shares one
// themselves on a server that allows personal media (api/library/config.js), and the comparison
// picture only goes where the person sends it from the share sheet.
import { CheckinReminderRow } from '../components/CheckinReminder.jsx'
import { useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { t, tn } from '../lib/i18n.js'
import { fmtDate, todayISO } from '../lib/format.js'
import { workoutMediaOf } from '../lib/media-refs.js'
import { removeWorkoutMedia, restoreWorkoutMedia } from '../lib/workout-media.js'
import { dayPhotosOf, removeDayPhoto, restoreDayPhoto, serverTakesDayPhotos, moveProgressPhoto } from '../lib/day-photos.js'
import { monthGroups, photoCounts } from '../lib/photo-gallery.js'
import { byDate, COMPARE_MAX } from '../lib/photo-compare.js'
import { dateLocale } from '../lib/i18n-core.js'
import { sameWorkout } from '../lib/workout-date.js'
import { CustomThumb, MediaView } from '../components/CustomMedia.jsx'
import { Button } from '../components/ui.jsx'
import { datePickerSheet } from '../components/DateField.jsx'
import Icon from '../components/Icon.jsx'
import Heatmap from '../components/Heatmap.jsx'
import PhotoCompare from '../components/PhotoCompare.jsx'

const toast = m => useUI.getState().toast(m)

/**
 * Every still photo (no video — the comparison wants two stills, not two clips) across every
 * logged workout, newest first. Each entry carries the date and the workout it came from, so the
 * grid and the comparator can both say when a photo was taken without re-deriving it.
 */
export function progressPhotosOf(S) {
  const out = []
  for (const w of (S && S.workouts) || []) {
    for (const m of workoutMediaOf(w)) {
      if (m.kind === 'video') continue
      // `key`: the same file can sit on two workouts (one hash), and each is its own photo here.
      out.push({ key: (w.id || w.start || w.d) + ':' + m.hash, d: w.d, start: w.start || 0, w, m })
    }
  }
  // And the ones filed under a day (#557), after a day's workout photos.
  for (const p of dayPhotosOf(S)) out.push({ key: 'day:' + p.hash, d: p.d, start: 0, w: null, day: true, m: p.m })
  out.sort((a, b) => (a.d < b.d ? 1 : a.d > b.d ? -1 : b.start - a.start))
  return out
}

/** Runs an already-sorted progressPhotosOf() list into { d, items }[] groups of the same date. */
export function groupByDate(photos) {
  const out = []
  for (const p of photos) {
    const last = out[out.length - 1]
    if (last && last.d === p.d) last.items.push(p)
    else out.push({ d: p.d, items: [p] })
  }
  return out
}

/** Whole days between two ISO dates, always ≥ 0 regardless of which comes first. */
export function daysBetween(a, b) {
  const ms = new Date(b + 'T00:00:00') - new Date(a + 'T00:00:00')
  return Math.abs(Math.round(ms / 86400000))
}

// A photo full size, with a way to remove it (#558): it comes off the workout it belongs to,
// exactly as the workout's own photo viewer takes it off (lib/workout-media.js), and the file is
// left to the media clean-up like there. An Undo puts it back where it was. Its day can be
// changed too (#940): it moves by the rule a new photo goes by (lib/day-photos.js
// moveProgressPhoto), and the viewer closes, since the photo may now be another entry.
export function PhotoView({ p, close }) {
  const [asking, setAsking] = useState(false)
  const remove = () => {
    const st = useStore.getState()
    if (p.day) {
      const entry = st.S.dayPhotos?.[p.m.hash]
      let removed = false
      st.update(s => { removed = removeDayPhoto(s, p.m.hash) })
      close()
      if (removed) useUI.getState().toast(t('Photo removed'), {
        action: t('Undo'),
        onAction: () => useStore.getState().update(s => { restoreDayPhoto(s, p.m.hash, entry) }),
      })
      return
    }
    const rec = (st.S.workouts || []).find(w => w && sameWorkout(w, p.w)) || p.w
    const at = Array.isArray(rec?.media) ? rec.media.findIndex(x => x && x.hash === p.m.hash) : -1
    const ref = at >= 0 ? rec.media[at] : p.m
    let removed = false
    st.update(s => { removed = removeWorkoutMedia(s, p.w, p.m.hash) })
    close()
    if (!removed) return
    useUI.getState().toast(t('Photo removed'), {
      action: t('Undo'),
      onAction: () => useStore.getState().update(s => { restoreWorkoutMedia(s, p.w, ref, at) }),
    })
  }
  const redate = () => datePickerSheet({
    value: p.d, max: todayISO(), label: t('Which day is this photo from?'),
    onPick: d => {
      const st = useStore.getState()
      const canDay = serverTakesDayPhotos(st.user, st.config)
      let res
      st.update(s => { res = moveProgressPhoto(s, p, d, { canDay }) })
      if (res === 'workout' || res === 'day') { close(); toast(t('Moved to {0}', fmtDate(d, true, true))) }
      else if (res === 'no-room') toast(t('Your server keeps photos only on days with a workout. An update lets it keep them for any day.'))
    },
  })
  return <div className="mviewer" role="dialog" aria-modal="true" aria-label={t('Photo')}>
    <div className="mviewer-bar">
      <button type="button" className="iconbtn" aria-label={t('Close')} onClick={close}><Icon name="xmark" /></button>
      <button type="button" className="mviewer-count pp-redate" aria-label={t('Change the day')} onClick={redate}>
        {fmtDate(p.d, true, true)} <Icon name="pencil" />
      </button>
      <button type="button" className="iconbtn" aria-label={t('Remove')} onClick={() => setAsking(a => !a)}><Icon name="trash" /></button>
    </div>
    <div className="mviewer-stage"><MediaView m={p.m} cls="exmedia viewer" /></div>
    {asking && <div className="mviewer-ask">
      <div className="mviewer-ask-t">{t('Remove this photo or video?')}</div>
      <div className="mviewer-ask-b">
        <Button variant="ghost" size="sm" onClick={() => setAsking(false)}>{t('Cancel')}</Button>
        <Button variant="danger" size="sm" onClick={remove}>{t('Remove')}</Button>
      </div>
    </div>}
  </div>
}

function openPhotoView(p) {
  useUI.getState().openSheet(close => <PhotoView p={p} close={close} />, { kind: 'viewer' })
}

/** Opens the comparison of two to nine progressPhotosOf() entries, oldest first whatever the order given. */
export function openProgressCompare(...list) {
  const photos = byDate(list.flat().filter(Boolean)).slice(0, COMPARE_MAX)
  if (photos.length < 2) return
  useUI.getState().openSheet(close => <PhotoCompare photos={photos} close={close} toast={toast} />, { kind: 'viewer' })
}

const monthTitle = month => {
  const d = new Date(month + '-15T12:00:00')
  if (Number.isNaN(d.getTime())) return month
  try { return new Intl.DateTimeFormat(dateLocale(), { month: 'long', year: 'numeric' }).format(d) } catch { return month }
}

export default function ProgressPhotos() {
  const nav = useNavigate()
  const S = useStore(s => s.S)
  const photos = useMemo(() => progressPhotosOf(S), [S.workouts, S.dayPhotos])
  const months = useMemo(() => monthGroups(photos), [photos])
  const counts = useMemo(() => photoCounts(photos), [photos])
  const [comparing, setComparing] = useState(false)
  const [picked, setPicked] = useState([])   // up to COMPARE_MAX photo keys, in tap order
  const listRef = useRef(null)

  const toggle = p => setPicked(cur => {
    if (cur.includes(p.key)) return cur.filter(k => k !== p.key)
    if (cur.length >= COMPARE_MAX) { toast(t('Up to {0} photos at once.', COMPARE_MAX)); return cur }
    return [...cur, p.key]
  })
  const cancelCompare = () => { setComparing(false); setPicked([]) }
  const runCompare = () => {
    const list = picked.map(k => photos.find(p => p.key === k)).filter(Boolean)
    if (list.length < 2) return
    cancelCompare()
    openProgressCompare(list)
  }
  const jumpTo = iso => {
    const el = listRef.current?.querySelector(`[data-day="${iso}"]`)
    if (!el) return
    el.scrollIntoView?.({ behavior: 'smooth', block: 'center' })
    el.classList.add('pp-flash')
    setTimeout(() => el.classList.remove('pp-flash'), 900)
  }

  const firstOfDay = new Set()
  return <>
    <div className="hdr"><button className="iconbtn" data-back="/data/body" onClick={() => nav('/data/body')} aria-label={t('Body')}><Icon name="chevronLeft" /></button>
      <div style={{ flex: 1, marginInlineStart: 12 }}><h1>{t('Progress photos')}</h1>
        <div className="sub">{tn('{0} photo', '{0} photos', photos.length)}</div></div>
    </div>

    {/* Compare is the only action here now. While picking, its row stays pinned under the top edge,
        so the button that starts the comparison is in reach however far down the grid you are. */}
    {!comparing && photos.length >= 2 && <div className="pp-actions">
      <Button variant="tinted" icon="sides" className="pp-wide" onClick={() => setComparing(true)}>{t('Compare')}</Button>
    </div>}
    {comparing && <div className="pp-actions pp-stick">
      <Button variant="primary" disabled={picked.length < 2} onClick={runCompare}>
        {picked.length >= 2 ? tn('Compare {0} photo', 'Compare {0} photos', picked.length) : t('Compare')}
      </Button>
      <Button variant="tinted" onClick={cancelCompare}>{t('Cancel')}</Button>
    </div>}

    {/* A reminder for the next one (components/CheckinReminder.jsx), bundled with the measurements. */}
    {!comparing && S.checkinShortcut !== false && <div className="sect-b" style={{ marginBottom: 14 }}><CheckinReminderRow page /></div>}
    {comparing && <div className="small dim" style={{ margin: '0 0 12px' }}>
      {picked.length < 2 ? t('Pick two or more photos, up to {0}.', COMPARE_MAX) : tn('{0} photo picked.', '{0} photos picked.', picked.length)}
    </div>}

    {!comparing && photos.length > 0 && <div className="card pp-activity">
      <h2>{t('Photo days (last 12 months)')}</h2>
      <Heatmap S={S} counts={counts} onDay={jumpTo}
        legend={[t('Fewer'), t('More')]} countLabel={c => tn('{0} photo', '{0} photos', c)} />
    </div>}

    {!photos.length
      ? <div className="empty"><div className="ico"><Icon name="image" /></div>
          {t('No progress photos yet.')}
        </div>
      : <div ref={listRef}>{months.map(g => (
        <section key={g.month} className="pp-month">
          <h4 className="sec">{monthTitle(g.month)}</h4>
          <div className="pp-grid">
            {g.items.map(p => {
              const at = picked.indexOf(p.key)
              const first = !firstOfDay.has(p.d)
              if (first) firstOfDay.add(p.d)
              return (
                <button key={p.key} type="button" data-swipe-ignore data-day={first ? p.d : undefined}
                  className={'wmedia-item pp-tile' + (at >= 0 ? ' pp-selected' : '')}
                  aria-label={fmtDate(p.d, true, true)} aria-pressed={comparing ? at >= 0 : undefined}
                  onClick={() => (comparing ? toggle(p) : openPhotoView(p))}>
                  <CustomThumb ex={{ custom: true, media: p.m }} />
                  <span className="pp-pill pp-tile-date">{fmtDate(p.d)}</span>
                  {at >= 0 && <span className="pp-check">{at + 1}</span>}
                </button>
              )
            })}
          </div>
        </section>
      ))}</div>}

  </>
}
