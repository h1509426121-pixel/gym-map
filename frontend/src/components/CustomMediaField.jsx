// A custom exercise's own photo, GIF or video, and its link (CustomExForm in sheets.jsx).
//
// 不再有拍摄或上传新照片、视频的入口：已有的媒体照旧显示与移除（查看走 components/CustomMedia.jsx，
// 导出走「连同照片和视频导出」），视频或教程链接照旧可改。
import { t } from '../lib/i18n.js'
import { nameIn } from '../lib/a11y-name.js'
import { mediaOf, fmtClip } from '../lib/media-refs.js'
import { fmtMB, MB } from '../lib/media-limits.js'
import { CustomThumb } from './CustomMedia.jsx'
import { Row, Button } from './ui.jsx'
import Icon from './Icon.jsx'

// A write the local store refused for room — IndexedDB's quota (Firefox names it its own way), or
// a full phone under the file store. The file itself was fine; saying the browser cannot read it
// would send someone looking for a different file.
const noRoom = e => e?.name === 'QuotaExceededError' || e?.name === 'NS_ERROR_DOM_QUOTA_REACHED' || /ENOSPC|no space left/i.test(String(e?.message || ''))

/** The sentence for a refused file (MediaError codes from lib/media-ingest.js), or for a device
 *  that had no room to keep it. */
export function mediaErrorText(e) {
  if (noRoom(e)) return t('There is no room left on this device for that file.')
  switch (e?.code) {
    case 'type': return t('That file type isn’t supported. Use a photo, a GIF, or an MP4, MOV or WebM video.')
    case 'too-large': return e.shrunk
      ? t('That video is still too big after squeezing it. Max {0} MB, so a shorter clip will fit.', fmtMB(e.mb))
      : t('That file is too big. Max {0} MB.', fmtMB(e.mb))
    case 'too-long': return t('That video is too long. Max {0} seconds.', e.sec)
    case 'photo-too-big': return t('That photo is too large to process on this device.')
    case 'offline': return t('You’re offline. Try again once you’re back online.')
    default: return t('This browser cannot read that file.')
  }
}

const KIND_ICON = { image: 'image', gif: 'play', video: 'play' }

export default function CustomMediaField({ media, url, onChange }) {
  const m = mediaOf({ media })
  // "0:07 · 2.4 MB": the length of a clip or an animation, and the size of the file itself (the
  // unit through the packs' own "{0} MB", so it reads Mo, МБ, م.ب where it should, and the
  // number with the language's own decimal mark).
  const sizeLine = m ? [m.dur != null && m.kind !== 'image' ? fmtClip(m.dur) : null, t('{0} MB', fmtMB(Math.max(0.1, m.size / MB), { fixed: true }))].filter(Boolean).join(' · ') : null
  return <div className="cmf">
    {m && <Row icon="image" iconTint="var(--blue)" title={t('Photo, GIF or video')}
      subtitle={<span className="cmf-sub"><Icon name={KIND_ICON[m.kind]} />{sizeLine}</span>}>
      <div className="cmf-act">
        <span className="cmf-thumb"><CustomThumb ex={{ custom: true, media: m }} /></span>
        <Button variant="ghost" size="sm" icon="xmark" aria-label={nameIn(t('Photo, GIF or video'), t('Remove'))} title={t('Remove')} onClick={() => onChange({ media: null })} />
      </div>
    </Row>}
    <input className="input cmf-link" type="url" inputMode="url" autoCapitalize="off" autoCorrect="off" spellCheck={false}
      dir={url ? 'ltr' : undefined} placeholder={t('Video or guide link (optional)')}
      value={url || ''} onChange={e => onChange({ url: e.target.value })} />
  </div>
}
