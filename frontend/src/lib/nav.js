// Lets non-component modules (sheet flows) navigate. App registers the router's navigate.
import { useStore } from '../store/useStore.js'

let _nav = () => {}
export const setNav = fn => { _nav = fn }
// `opts` goes to the router as is ({ replace: true }).
export const nav = (to, opts) => (opts ? _nav(to, opts) : _nav(to))

// The route each history entry showed, by the router's index for it (App.jsx notes every one), so a
// back button that walks history (Settings) can say where it goes: the edge swipe back shows that
// page underneath while the finger moves (lib/edge-swipe-back.js).
const pathAt = new Map()
const idxNow = () => { try { return Number(globalThis.history?.state?.idx) || 0 } catch { return 0 } }
export const notePath = (path, key) => { pathAt.set(idxNow(), { path, key: key || null }) }
export const pathBefore = () => (idxNow() > 0 ? pathAt.get(idxNow() - 1)?.path || null : null)
/** The router key of the entry before this one, when it showed `path`: the page underneath an
 *  edge swipe back is that entry's page, and a view keyed on its entry (Settings' search) reads it. */
export const keyBefore = path => { const e = idxNow() > 0 ? pathAt.get(idxNow() - 1) : null; return e && e.path === path ? e.key : null }

// Every open sheet sits on a history entry of its own (Modals.jsx), and closing it walks back
// only while the page is still where the sheet opened. A sheet that closes and moves to another
// page at once left that entry behind: back from the new page landed on it, the same page with
// no sheet, and the next back seemed to do nothing. The new page takes the sheet's entry instead.
export const onSheetEntry = () => {
  try { return !!globalThis.history?.state?.openGymSheet } catch { return false }
}

export function closeThenNav(close, to) {
  const replace = onSheetEntry()
  close()
  nav(to, replace ? { replace: true } : undefined)
}

/**
 * Where a session's screen is. A running session is recorded on the training home (今日训练):
 * Easy Pro has no separate free-training page in normal use, and nothing jumps into one.
 * Editing a saved workout or logging a past one still needs the full editor.
 */
export const sessionPath = () => {
  const A = useStore.getState().S?.active
  return A && (A.editingWorkoutId || A.backfill) ? '/workout' : '/training'
}

// Into the session's screen: from a page that already shows it or from a sheet's entry, the
// session takes that entry, so one back leaves it rather than landing on itself.
export function navToWorkout() {
  const to = sessionPath()
  const here = String(globalThis.location?.hash || '').startsWith('#' + to)
  nav(to, here || onSheetEntry() ? { replace: true } : undefined)
}

/** Close a sheet and go to the session's screen in one step. */
export function closeThenNavToWorkout(close) {
  close?.()
  navToWorkout()
}
