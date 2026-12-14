// The small "About you" sheet (Settings → Units & language): sex and year of birth, kept on this
// device. It used to feed the strength levels in an exercise's details; those are gone, the year
// of birth is still what the watch reads for its heart-rate zones.
import { useRef } from 'react'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { t } from '../lib/i18n.js'
import { useSheetKeyboard } from '../lib/use-sheet-keyboard.js'
import Icon from './Icon.jsx'
import { Button, Segmented, Stepper } from './ui.jsx'

const sexOf = S => (S?.sex === 'female' || S?.sex === 'male' ? S.sex : null)

function AboutYou() {
  const fieldsRef = useRef(null)
  const syncKeyboard = useSheetKeyboard(fieldsRef, true, { reveal: true })
  const S = useStore(s => s.S)
  const update = useStore(s => s.update)
  const year = new Date().getFullYear()
  const born = Number(S.birthYear) > 0 ? Number(S.birthYear) : null
  return <>
    <h3>{t('About you')}</h3>
    <div className="muted small" style={{ marginBottom: 14 }}>只保存在这台设备上，不想填可以留空。</div>
    <div className="about-lbl" id="about-sex">{t('Sex')}</div>
    <Segmented ariaLabelledby="about-sex" options={[{ value: '', label: t('Not set') }, { value: 'female', label: t('Female') }, { value: 'male', label: t('Male') }]}
      value={sexOf(S) || ''} onChange={v => update(s => { if (v) s.sex = v; else delete s.sex })} />
    <div style={{ height: 16 }} />
    <div className="about-lbl">{t('Year of birth')}</div>
    <div ref={fieldsRef} className="row kb-lift" style={{ gap: 8 }} onFocus={syncKeyboard}>
      {/* Unset, the stepper offers a starting year in its placeholder grey, so it does not read
          as a saved 1996 above the words "Not set". */}
      <Stepper ariaLabel={t('Year of birth')} className={born ? '' : 'unset'} value={born ?? year - 30} step={1} min={1920} max={year - 10} decimal={false}
        onChange={v => update(s => { s.birthYear = Math.round(v) })} />
      {born && <Button size="sm" variant="ghost" icon="xmark" onClick={() => update(s => { delete s.birthYear })}>{t('Clear')}</Button>}
    </div>
    {!born && <div className="small dim about-hint"><Icon name="info" /><span>{t('Not set')}</span></div>}
  </>
}
export const aboutYouSheet = () => useUI.getState().openSheet(() => <AboutYou />)
