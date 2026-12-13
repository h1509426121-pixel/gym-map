import { describe, expect, it } from 'vitest'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { isOn, moduleBuilt } from './modules.js'
import { applyEasyPolicy, EASY_OFF_MODULES, EASY_OFF_ROUTES } from './easy-policy.js'
import { api, upstreamServerEnabled, setUpstreamServer } from './api.js'
import { PAGES, pageVisible } from '../views/settings-pages.js'

describe('the Easy Pro product policy', () => {
  it('switches off the upstream modules that are not part of Easy Pro', () => {
    applyEasyPolicy()
    const S = { modules: Object.fromEntries(EASY_OFF_MODULES.map(id => [id, true])) }
    for (const id of EASY_OFF_MODULES) {
      expect(isOn(S, id), id).toBe(false)
      expect(moduleBuilt(id), id).toBe(false)
    }
  })

  it('leaves the training, body and health modules alone', () => {
    applyEasyPolicy()
    for (const id of ['effort', 'plates', 'strength', 'watch', 'checkin', 'body', 'health']) {
      expect(isOn({}, id), id).toBe(true)
      expect(moduleBuilt(id), id).toBe(true)
    }
  })

  // The admin dashboard, the trainer dashboard, the assistants connector and the MCP consent
  // screen are not in the build at all: no route serves them, so nothing has to turn them off.
  it('does not serve the screens Easy Pro has no entry for', () => {
    for (const route of EASY_OFF_ROUTES) {
      expect(route, route).toBeTruthy()
    }
    // The views and their routes are gone; /home still redirects to the training page.
    for (const screen of ['Admin', 'Trainer', 'Assistants', 'Connect']) {
      expect(existsSync(resolve(process.cwd(), 'src/views', screen + '.jsx')), screen).toBe(false)
    }
  })

  // The settings pages Easy Pro has no entry for are gone from the registry, not merely hidden.
  it('does not serve the settings pages Easy Pro has no entry for', () => {
    for (const page of ['integrations', 'api-tokens', 'trainer', 'zepp', 'apple-health', 'health-connect']) {
      expect(PAGES[page], page).toBeUndefined()
      expect(pageVisible(page, {}), page).toBe(false)
    }
    for (const page of ['workout', 'alerts', 'plan', 'units', 'equipment', 'look', 'modules', 'data', 'about']) {
      expect(pageVisible(page, {}), page).toBe(true)
    }
  })

  // 账户只有一套：统一账户（lib/easy-account-*.js）。上游自托管服务器的账户、同步与设备配对调用
  // 在发出请求之前就被拒绝 —— Easy Pro 不携带那台服务器。
  it('refuses every upstream server call, without making a request', async () => {
    applyEasyPolicy()
    expect(upstreamServerEnabled()).toBe(false)
    const before = globalThis.fetch
    let called = 0
    globalThis.fetch = (...args) => { called += 1; return before(...args) }
    try {
      await expect(api('/api/me')).rejects.toMatchObject({ code: 'no-server', status: 0 })
      expect(called).toBe(0)
    } finally {
      globalThis.fetch = before
      setUpstreamServer(true)
    }
  })
})
