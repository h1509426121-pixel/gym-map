import { favRoutinesFirst, isFavRoutine } from '../lib/routine-favs.js'
import Icon from './Icon.jsx'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { startFlow } from '../sheets.jsx'
import { t } from '../lib/i18n.js'
import { exCount, todayISO, DAYN } from '../lib/format.js'
import { deriveSessionName } from '../lib/session-merge.js'
import { daySessionsStatus } from '../lib/day-sessions.js'
import { glyphOf } from '../lib/glyphs.js'
import { Button, Row } from './ui.jsx'

const ui = () => useUI.getState()

// 开始训练没有前置步骤：不预览、不问「上次没练完的动作」，直接开始并留在训练首页。
export function startOrPreview(routineIds) {
  startFlow([].concat(routineIds || []))
}

/* ---------- the start picker (#930) ---------- */
// Which workout to start, only from an explicit "choose a different workout" entry: today's plan
// on top, every other routine below it (scheduled on another day or on none), and a freestyle
// session last. One tap starts it.
function StartPicker({ close }) {
  const st = useStore(s => s.S)
  const today = todayISO()
  const sessions = daySessionsStatus(st, today).filter(x => x.routines.length)
  const planned = new Set(sessions.flatMap(x => x.ids))
  // Starred routines first (lib/routine-favs.js, #327), each half in Plan's order.
  const others = favRoutinesFirst((st.routines || []).filter(r => !planned.has(r.id)))
  const go = ids => { close(); startOrPreview(ids) }
  const nameOf = s => deriveSessionName(s.routines.map(r => r.name))
  return <>
    <h3 style={{ marginBottom: 2 }}>{t('What are we training?')}</h3>
    <div className="muted small" style={{ marginBottom: 12 }}>
      {sessions.length ? t('Today is {0}. Or pick anything else.', sessions.map(nameOf).join(', ')) : t('Rest day, but no one’s stopping you.')}
    </div>
    {sessions.length > 0 && <>
      <h4 className="sec">{t('Today')} · {t(DAYN[new Date(today + 'T12:00:00').getDay()])}</h4>
      <div className="list menu-list start-today" style={{ marginBottom: 14 }}>
        {sessions.map((s, i) => <Row key={s.ids.join('+')} icon={s.done ? 'checkCircle' : glyphOf(s.routines[0].emoji)}
          iconTint={s.done ? 'var(--green)' : 'var(--acc)'} title={nameOf(s)}
          subtitle={s.done ? t('Done today. Again?') : exCount(s.routines.reduce((n, r) => n + (r.ex || []).length, 0))}
          accessory="chevron" className={!s.done && i === sessions.findIndex(x => !x.done) ? 'start-first' : ''}
          onClick={() => go(s.ids)} />)}
      </div>
    </>}
    {others.length > 0 && <>
      <h4 className="sec">{sessions.length ? t('Other routines') : t('Your routines')}</h4>
      <div className="list menu-list" style={{ marginBottom: 14 }}>
        {others.map(r => <Row key={r.id} icon={glyphOf(r.emoji)} title={isFavRoutine(r) ? <><Icon name="starFill" className="fav-star" />{r.name}</> : r.name} subtitle={exCount((r.ex || []).length)}
          accessory="chevron" onClick={() => go([r.id])} />)}
      </div>
    </>}
    <div className="list menu-list" style={{ marginBottom: 14 }}>
      <Row icon="shuffle" title={t('Freestyle workout (pick as you go)')} accessory="chevron" onClick={() => { close(); startFlow([]) }} />
    </div>
    <Button variant="ghost" className="dim" onClick={close}>{t('Cancel')}</Button>
  </>
}
export const startPickerSheet = () => ui().openSheet(close => <StartPicker close={close} />)

