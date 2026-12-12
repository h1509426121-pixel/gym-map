import { describe, expect, it } from 'vitest'
import { isOn, moduleBuilt } from './modules.js'
import { applyEasyPolicy, easyRouteOff, EASY_OFF_MODULES, EASY_OFF_ROUTES } from './easy-policy.js'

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

  it('does not serve the screens Easy Pro has no entry for', () => {
    for (const route of EASY_OFF_ROUTES) {
      expect(easyRouteOff(route), route).toBe(true)
      expect(easyRouteOff(route + '/x'), route).toBe(true)
    }
    for (const route of ['/home', '/plan', '/stats', '/settings', '/workout', '/history', '/admin-tools']) {
      expect(easyRouteOff(route), route).toBe(false)
    }
  })
})
