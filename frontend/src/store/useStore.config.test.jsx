// @vitest-environment happy-dom

// /api/config is what tells a client what the server offers (and guest mode). loadConfig() caches
// it for a boot; refreshConfig() always asks — a paired phone relies on that, because the admin
// may have changed what the server offers since boot. The bug this pins: the phone never fetched
// it at all.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../lib/api.js', () => ({ api: vi.fn() }))

import { api } from '../lib/api.js'
import { useStore } from './useStore.js'

beforeEach(() => { api.mockReset(); useStore.setState({ config: null }) })
afterEach(() => { useStore.setState({ config: null }) })

describe('server config', () => {
  it('loadConfig fetches once and then answers from the cache', async () => {
    api.mockResolvedValue({ invite_only: true, allow_guest: false, trainers: { on: true } })
    expect(await useStore.getState().loadConfig()).toEqual({ invite_only: true, allow_guest: false, trainers: { on: true } })
    expect(await useStore.getState().loadConfig()).toMatchObject({ trainers: { on: true } })
    expect(api).toHaveBeenCalledTimes(1)
    expect(api).toHaveBeenCalledWith('/api/config')
  })

  it('refreshConfig always asks the server, so a change made after boot is seen', async () => {
    api.mockResolvedValueOnce({ invite_only: true, allow_guest: false })
    await useStore.getState().loadConfig()
    expect(useStore.getState().config.trainers).toBeUndefined()

    api.mockResolvedValueOnce({ invite_only: true, allow_guest: false, trainers: { on: true } })
    await useStore.getState().refreshConfig()
    expect(useStore.getState().config.trainers.on).toBe(true)
    expect(api).toHaveBeenCalledTimes(2)
  })

  it('two callers asking at once make one request', async () => {
    api.mockResolvedValue({ invite_only: false, allow_guest: true })
    const [a, b] = await Promise.all([useStore.getState().refreshConfig(), useStore.getState().refreshConfig()])
    expect(api).toHaveBeenCalledTimes(1)
    expect(a).toEqual(b)

    // Not a cache, though: the next caller gets a fresh answer, which is the whole point of
    // refreshConfig — the admin can change what the server offers while a phone sits on its
    // setup screen.
    await useStore.getState().refreshConfig()
    expect(api).toHaveBeenCalledTimes(2)
  })

  it('an unreachable server leaves the cached config alone', async () => {
    useStore.setState({ config: { trainers: { on: true } } })
    api.mockRejectedValueOnce(new Error('offline'))
    expect(await useStore.getState().refreshConfig()).toBeNull()
    expect(useStore.getState().config.trainers.on).toBe(true)
  })
})
