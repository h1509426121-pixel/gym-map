// Lets non-component modules (sheet flows) navigate. App registers the router's navigate.
let _nav = () => {}
export const setNav = fn => { _nav = fn }
// `opts` goes to the router as is ({ replace: true }).
export const nav = (to, opts) => (opts ? _nav(to, opts) : _nav(to))

// Every open sheet sits on a history entry of its own (Modals.jsx), and closing it walks back
// only while the page is still where the sheet opened. A sheet that closes and moves to another
// page at once left that entry behind: back from the new page landed on it, the same page with
// no sheet, and the next back seemed to do nothing. The new page takes the sheet's entry instead.
export const onSheetEntry = () => {
  try { return !!globalThis.history?.state?.openGymSheet } catch { return false }
}

// What each history entry showed, by the router's index for it. App.jsx notes every page it
// draws (notePath), Modals.jsx the entry a sheet pushes onto the page (noteSheet). A back button
// reads it to say where it goes: the edge swipe back shows that page underneath while the finger
// moves (lib/edge-swipe-back.js), and the button's label is that page's name.
const pathAt = new Map()
let arrivedAt = 0
const idxNow = () => { try { return Number(globalThis.history?.state?.idx) || 0 } catch { return 0 } }
const routeNow = () => {
  const hash = String(globalThis.location?.hash || '')
  const q = hash.indexOf('?')
  return { path: (q < 0 ? hash : hash.slice(0, q)).replace(/^#/, '') || '/', search: q < 0 ? '' : hash.slice(q) }
}
/** The path on screen right now (the app routes by hash). */
export const pathNow = () => routeNow().path
export const notePath = (path, key, search = '') => {
  arrivedAt = Date.now()
  pathAt.set(idxNow(), { path, search, key: key || null, sheet: false })
}
export const noteSheet = () => {
  const idx = globalThis.history?.state?.idx
  if (Number.isInteger(idx)) pathAt.set(idx, { ...routeNow(), key: null, sheet: true })
}

/** Whether the page on screen arrived a moment ago: it is still on its way in, and a tap on its
 *  back button now would be a second tap on the spot the last page's back button was at. */
export const settling = (ms = 350) => Date.now() - arrivedAt < ms

/**
 * How many history entries back the page to return to is; 0 when this is the first entry (there
 * is nothing behind it, and back goes up in the navigation model instead).
 *
 * One step, unless what sits right behind this entry would show the page that is already on
 * screen: an entry a sheet left behind when it closed and pushed a page instead of handing its
 * entry over, or the same route pushed twice (a double tap on a row). Going back to either looks
 * like nothing happened, so back goes past them. An entry nothing is known about (it is from
 * before a reload) counts as a page.
 */
export const backSteps = () => {
  const here = idxNow()
  if (here <= 0) return 0
  // A sheet is open on this very entry: the page's own entry is the one right under it.
  if (onSheetEntry()) return 1
  const now = routeNow()
  let steps = 1
  while (steps < here) {
    const e = pathAt.get(here - steps)
    if (!e) break
    if (e.sheet || (e.path === now.path && e.search === now.search)) steps++
    else break
  }
  return steps
}

/** The path back lands on, when it is known: the page this one was opened from. */
export const pathBefore = () => {
  const here = idxNow(), steps = backSteps()
  return steps > 0 ? pathAt.get(here - steps)?.path || null : null
}
/** The router key of the entry back lands on, when it showed `path`: the page underneath an
 *  edge swipe back is that entry's page, and a view keyed on its entry (Settings' search) reads it. */
export const keyBefore = path => {
  const here = idxNow(), steps = backSteps()
  for (let i = here - 1; i >= 0 && i >= here - steps; i--) {
    const e = pathAt.get(i)
    if (e && !e.sheet && e.path === path) return e.key
  }
  return null
}

// A back press on its way: from the tap until the page it goes to has arrived. A second tap in
// that window is dropped, so two quick taps never leave two levels at once. And a press that
// lands on the route it left (the entry a double tap on a row pushed before the first one was
// drawn, so nothing noted it) goes on to the entry before it: one press always changes the page.
let backPending = false, backTimer = 0, routeLeft = null
const backDone = () => {
  backPending = false
  clearTimeout(backTimer)
  globalThis.removeEventListener?.('popstate', backLanded)
}
function backLanded() {
  const now = routeNow()
  if (now.path === routeLeft.path && now.search === routeLeft.search && idxNow() > 0) { globalThis.history.go(-1); return }
  backDone()
}
/** Whether this back press may go: false while the one before it has not landed yet. */
export const beginBack = () => {
  if (backPending) return false
  backPending = true
  routeLeft = routeNow()
  globalThis.addEventListener?.('popstate', backLanded)
  backTimer = setTimeout(backDone, 600)
  return true
}

export function closeThenNav(close, to) {
  const replace = onSheetEntry()
  close()
  nav(to, replace ? { replace: true } : undefined)
}

// Into the workout screen: from the routine chooser (already #/workout) or from a sheet's entry,
// the session takes that entry, so one back leaves it rather than landing on itself.
export function navToWorkout() {
  const here = String(globalThis.location?.hash || '').startsWith('#/workout')
  nav('/workout', here || onSheetEntry() ? { replace: true } : undefined)
}
