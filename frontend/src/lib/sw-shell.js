// The page's side of "which shell does this worker serve?" (public/sw.js answers; main.jsx asks
// when a new worker takes over an open page).
//
// A start right after a deploy usually loaded the new build already: the shell is network-first,
// so the page came from the network while the previous worker was still in charge. Reloading it
// then drew the app twice for nothing — the flash at the moment of opening. A worker that serves
// another entry (this page came from the old cache) has something newer to give, and so the
// reload stays; one from before this question existed never answers, and the reload stays too.

export const SHELL_QUESTION = 'opengym-shell'
export const SHELL_ANSWER = 'opengym-shell'

/**
 * Whether the worker's shell runs the entry script `ownEntry` (an absolute URL). Resolves false
 * when there is no worker or no entry to compare, when the answer names another entry, or when
 * nothing answers within `timeoutMs`.
 */
export function askShell(worker, ownEntry, { timeoutMs = 1000, base = globalThis.location?.href } = {}) {
  return new Promise(resolve => {
    const c = worker?.controller
    if (!c || !ownEntry) return resolve(false)
    let settled = false
    const done = same => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      worker.removeEventListener('message', onMessage)
      resolve(same)
    }
    const onMessage = e => {
      if (e.data?.type !== SHELL_ANSWER || e.source !== c || !e.data.entry) return
      try { done(new URL(e.data.entry, base).href === ownEntry) } catch { done(false) }
    }
    const timer = setTimeout(() => done(false), timeoutMs)
    worker.addEventListener('message', onMessage)
    c.postMessage(SHELL_QUESTION)
  })
}
