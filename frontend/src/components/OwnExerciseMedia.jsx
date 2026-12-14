import { useStore } from '../store/useStore.js'
import { t } from '../lib/i18n.js'
import { nameIn } from '../lib/a11y-name.js'
import { exMediaOf, clearExMedia, setExMediaShow } from '../lib/ex-media.js'
import { isCustomEx } from '../lib/exercises.js'
import { CustomThumb } from './CustomMedia.jsx'
import { Row, Segmented, Button } from './ui.jsx'
import Icon from './Icon.jsx'

// "Your photo or video" on a built-in exercise's page (#259, #534, lib/ex-media.js): what you
// already filmed on your machine shows instead of the stock animation, or beside it, one tap apart.
//
// 不再有拍摄或上传新照片、视频的入口：已有的照旧显示、切换与移除；没有就什么都不显示。
// 导出仍走「连同照片和视频导出」。

export default function OwnExerciseMedia({ ex }) {
  // The raw entry, then read: a selector that builds a new object every time would re-render forever.
  const entry = useStore(s => s.S.exMedia?.[ex?.id])
  const own = exMediaOf({ exMedia: { [ex?.id]: entry } }, ex?.id)
  const update = useStore(s => s.update)
  if (!ex || ex.missing || isCustomEx(ex)) return null
  const m = own?.m
  if (!m) return null
  return <div className="sect-b own-media">
    <Row icon="camera" iconTint="var(--indigo)" title={t('Your photo or video')}
      subtitle={t('Only you see it. It travels with your account.')}>
      <div className="cmf-act">
        <span className="cmf-thumb"><CustomThumb ex={{ custom: true, media: m }} /></span>
        <Button variant="ghost" size="sm" icon="xmark" aria-label={nameIn(t('Your photo or video'), t('Remove'))} title={t('Remove')}
          onClick={() => update(s => { clearExMedia(s, ex.id) })} />
      </div>
    </Row>
    <Row icon="image" iconTint="var(--blue)" title={t('Show first')}>
      <Segmented value={own.show} onChange={v => update(s => { setExMediaShow(s, ex.id, v) })}
        options={[{ value: 'own', label: t('Yours') }, { value: 'stock', label: t('Animation') }]} />
    </Row>
  </div>
}

/** The little switch on the picture itself: flip between yours and the animation. */
export function OwnMediaFlip({ exId, showing }) {
  const update = useStore(s => s.update)
  const toStock = showing === 'own'
  return <button type="button" className="own-flip" data-swipe-ignore
    aria-label={toStock ? t('Show the animation') : t('Show yours')}
    onClick={e => { e.stopPropagation(); update(s => { setExMediaShow(s, exId, toStock ? 'stock' : 'own') }) }}>
    <Icon name={toStock ? 'play' : 'camera'} />{toStock ? t('Animation') : t('Yours')}
  </button>
}
