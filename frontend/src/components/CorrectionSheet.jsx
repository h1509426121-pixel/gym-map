import { useState } from 'react'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { t } from '../lib/i18n.js'
import { fmtDate, fmtVol } from '../lib/format.js'
import { correctionsOf } from '../lib/easy-corrections.js'
import { workoutKey } from '../lib/session-edit.js'
import { Button } from './ui.jsx'

// 更正前的版本（原始记录保护）。
//
// 每次更正一条已保存的训练，lib/easy-corrections.js 把改动前的那一版留在这台设备上；这里把它们列出来，
// 可以把其中一版换回去。被换下的那一版同样会留下，所以两边都还能再换。记录只在这台设备上，不进同步文档。
export const correctionSheet = ({ w }) =>
  useUI.getState().openSheet(close => <Corrections w={w} close={close} />)

function Corrections({ w }) {
  const key = workoutKey(w)
  const unit = useStore(s => s.S?.unit)
  const restore = useStore(s => s.restoreCorrection)
  const toast = useUI(s => s.toast)
  const [list, setList] = useState(() => correctionsOf(key))
  const [error, setError] = useState('')
  const onRestore = id => {
    try {
      restore(key, id)
      setList(correctionsOf(key))
      setError('')
      toast(t('Earlier version restored'))
    } catch (failure) { setError(t(failure?.message || 'No earlier version of this workout is kept yet.')) }
  }
  return (
    <>
      <h3>{t('Earlier versions of this workout')}</h3>
      <p className="small muted">{t('Kept on this device only. Restoring one puts it back as this workout, and the version it replaces is kept too.')}</p>
      {list.length ? (
        <div className="list">
          {list.map(c => (
            <div key={c.id} className="item" title={new Date(c.at).toLocaleString()}>
              <div className="grow">
                <div className="tt">{fmtDate(c.before?.d || w.d, true)}</div>
                <div className="ss">{t('Sets')} {c.summary?.sets ?? 0} · {fmtVol(c.summary?.volume ?? 0, unit)}</div>
              </div>
              <Button size="sm" variant="tinted" onClick={() => onRestore(c.id)}>{t('Restore this version')}</Button>
            </div>
          ))}
        </div>
      ) : (
        <p className="small muted">{t('No earlier version of this workout is kept yet.')}</p>
      )}
      {error ? <p className="small" role="alert">{error}</p> : null}
    </>
  )
}
