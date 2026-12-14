/* A worker that takes over an open page is asked which shell it serves (main.jsx). The page
   reloads only when that is another build: a start right after a deploy has usually loaded the
   new one from the network already, and reloading it drew the app twice for nothing. */
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { askShell, SHELL_QUESTION, SHELL_ANSWER } from './sw-shell.js'

const BASE = 'https://gym.test/app/'
const OWN = BASE + 'assets/index-a.js'

function worker() {
  const listeners = []
  const controller = { asked: null, postMessage: data => { controller.asked = data } }
  return {
    controller,
    addEventListener: (type, fn) => { if (type === 'message') listeners.push(fn) },
    removeEventListener: (type, fn) => { const i = listeners.indexOf(fn); if (i >= 0) listeners.splice(i, 1) },
    answer: (msg, source = controller) => listeners.slice().forEach(fn => fn({ data: msg, source })),
    get asked() { return controller.asked },
    get listening() { return listeners.length },
  }
}
// The worker answers through the client that asked, so a page with two workers around hears
// only its own.
const answering = (w, entry, source) => {
  w.controller.postMessage = data => { w.controller.asked = data; queueMicrotask(() => w.answer({ type: SHELL_ANSWER, entry }, source)) }
}

describe('askShell', () => {
  it('says yes when the worker serves the entry this page is running', async () => {
    const w = worker()
    answering(w, './assets/index-a.js')
    await expect(askShell(w, OWN, { base: BASE })).resolves.toBe(true)
    expect(w.asked).toBe(SHELL_QUESTION)
    expect(w.listening).toBe(0)   // the listener is gone once the question is settled
  })

  it('says no when the worker serves another build', async () => {
    const w = worker()
    answering(w, './assets/index-b.js')
    await expect(askShell(w, OWN, { base: BASE })).resolves.toBe(false)
  })

  it('says no when nothing answers, as a worker from before this question does', async () => {
    const w = worker()
    await expect(askShell(w, OWN, { base: BASE, timeoutMs: 5 })).resolves.toBe(false)
    expect(w.listening).toBe(0)
  })

  it('does not take another worker\'s answer, or an answer to something else', async () => {
    const w = worker()
    const other = {}
    w.controller.postMessage = data => {
      w.controller.asked = data
      queueMicrotask(() => {
        w.answer({ type: SHELL_ANSWER, entry: './assets/index-a.js' }, other)
        w.answer({ type: 'something-else', entry: './assets/index-a.js' })
        w.answer({ type: SHELL_ANSWER, entry: null })
      })
    }
    await expect(askShell(w, OWN, { base: BASE, timeoutMs: 5 })).resolves.toBe(false)
  })

  it('asks nothing without a worker or without an entry to compare', async () => {
    const w = worker()
    await expect(askShell(null, OWN, { base: BASE })).resolves.toBe(false)
    await expect(askShell(w, null, { base: BASE })).resolves.toBe(false)
    expect(w.asked).toBe(null)
  })

  it('asks the worker in the words public/sw.js listens for', () => {
    const sw = readFileSync(new URL('../../public/sw.js', import.meta.url), 'utf8')
    expect(sw).toContain(`e.data !== '${SHELL_QUESTION}'`)
    expect(sw).toContain(`type: '${SHELL_ANSWER}'`)
  })
})
