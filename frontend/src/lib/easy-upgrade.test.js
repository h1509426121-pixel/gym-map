import { expect, it, vi } from 'vitest'
import { retireLegacyWorker } from './easy-upgrade.js'
import shell from '../../capacitor.config.json'

const origin = 'https://h1509426121-pixel.github.io'
const scope = origin + '/gym-map/'
const active = { scriptURL: scope + 'sw.js' }

it('keeps the legacy Android application and storage origin with bundled assets', () => {
  expect(shell.appId).toBe('io.github.h1509426121pixel.easypro')
  expect(shell.server.androidScheme + '://' + shell.server.hostname).toBe(origin)
  expect(shell.server.url).toBeUndefined()
})

it('retires only the old shell and is safe on later launches', async () => {
  const unregister = vi.fn().mockResolvedValue(true)
  const getRegistration = vi.fn().mockResolvedValueOnce({ scope, active, unregister })
  expect(await retireLegacyWorker(origin, { getRegistration })).toBe(true)
  expect(getRegistration).toHaveBeenCalledWith(scope)
  expect(await retireLegacyWorker(origin, { getRegistration })).toBe(false)
  expect(unregister).toHaveBeenCalledTimes(1)
})

it('leaves unrelated workers, hosts and replacement scripts untouched', async () => {
  const unregister = vi.fn()
  for (const registration of [
    { scope: origin + '/', active },
    { scope, active, waiting: { scriptURL: scope + 'replacement.js' } },
    { scope },
  ]) {
    const getRegistration = vi.fn().mockResolvedValue({ ...registration, unregister })
    expect(await retireLegacyWorker('https://localhost', { getRegistration })).toBe(false)
    expect(getRegistration).not.toHaveBeenCalled()
    expect(await retireLegacyWorker(origin, { getRegistration })).toBe(false)
  }
  expect(unregister).not.toHaveBeenCalled()
})
