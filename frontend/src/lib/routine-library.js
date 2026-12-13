// The routines library's community index in the app (api/coach/core/routine-library.js,
// docs/ROUTINES_LIBRARY.md): the routines people published, at an address the instance can set
// (its `coach.routinesUrl`, else opengym.ch), fetched by the app, cached for a day, and simply
// absent when it cannot be read. A library link (components/LibraryLink.jsx) reads it for the
// routine's author.
import { normalizeIndex, DEFAULT_INDEX_URL } from '../../../api/coach/core/routine-library.js'
import { nativeFetch } from './capacitor-fetch.js'
import { useStore } from '../store/useStore.js'

const CACHE = 'og_routines_index_v1'
const TTL_MS = 24 * 3600000
let memo = null

/** The index address in force: the server's, '' or 'off' for none, else the default. */
export function indexUrl(config = useStore.getState().config) {
  const set = config?.coach?.routinesUrl
  if (set === 'off' || set === '') return null
  return typeof set === 'string' && /^https:\/\//.test(set) ? set : DEFAULT_INDEX_URL
}

const store = () => { try { return globalThis.localStorage || null } catch { return null } }

/** The community entries (normalised), [] when there is no index or it cannot be read. */
export async function communityEntries({ url = indexUrl(), fetchImpl = nativeFetch, now = Date.now() } = {}) {
  if (!url) return []
  if (memo && memo.url === url && now - memo.at < TTL_MS) return memo.entries
  try {
    const c = JSON.parse(store()?.getItem(CACHE) || 'null')
    if (c && c.url === url && now - c.at < TTL_MS && Array.isArray(c.raw?.routines)) {
      memo = { url, at: c.at, entries: normalizeIndex(c.raw).entries }
      return memo.entries
    }
  } catch { /* no cache */ }
  try {
    const res = await fetchImpl(url, { method: 'GET', headers: { accept: 'application/json' } })
    if (!res.ok) throw new Error(String(res.status))
    const raw = JSON.parse(await res.text())
    const { entries } = normalizeIndex(raw)
    memo = { url, at: now, entries }
    try { store()?.setItem(CACHE, JSON.stringify({ url, at: now, raw })) } catch { /* full */ }
    return entries
  } catch {
    // No index there (yet), offline, or not one: there is no library then. Asked
    // again in an hour rather than on every tap.
    memo = { url, at: now - TTL_MS + 3600000, entries: [] }
    return []
  }
}

export function _resetLibrary() { memo = null }
