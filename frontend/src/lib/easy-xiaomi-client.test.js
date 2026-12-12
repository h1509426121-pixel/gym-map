import { describe, expect, it, vi } from 'vitest'
import {
  XIAOMI_ENDPOINT, MIN_PASSWORD, healthDate, healthReadRequest, parseHealthRead, parseHealthFile, readHealth,
} from './easy-xiaomi-client.js'

const NOW = Date.parse('2026-12-10T20:00:00Z')   // 东八区 12 月 11 日 04:00
const ok = (over = {}) => ({ ok: true, body_measurements: [], daily_summaries: [], last_sync_at: null, ...over })
const reply = (status, data) => ({ status, json: async () => data })

describe('healthReadRequest', () => {
  it('posts to the read-only RPC with the East-8 calendar range', () => {
    const req = healthReadRequest({ password: 'p'.repeat(24), days: 89, limit: 200, now: NOW })
    expect(req.endpoint).toBe(`${XIAOMI_ENDPOINT.url}/rest/v1/rpc/health_read`)
    expect(req.headers).toEqual({ apikey: XIAOMI_ENDPOINT.key, 'Content-Type': 'application/json' })
    expect(req.body).toEqual({ p_health_password: 'p'.repeat(24), p_from: '2026-09-13', p_to: '2026-12-11', p_limit: 200 })
    expect(healthDate(0, NOW)).toBe('2026-12-11')
    expect(healthReadRequest({ url: 'https://x.test///', key: 'k', password: 'p', now: NOW }).endpoint).toBe('https://x.test/rest/v1/rpc/health_read')
  })
})

describe('parseHealthRead', () => {
  it('takes a successful answer, array-wrapped or not', () => {
    expect(parseHealthRead(200, ok({ last_sync_at: 'x' }))).toEqual({ ok: true, payload: ok({ last_sync_at: 'x' }) })
    expect(parseHealthRead(200, [ok()]).ok).toBe(true)
  })

  it('says what went wrong, in words the user can act on', () => {
    expect(parseHealthRead(401, { message: 'JWT expired' })).toEqual({ ok: false, code: 'HTTP', error: 'JWT expired' })
    expect(parseHealthRead(500, null).error).toBe('请求失败（HTTP 500）')
    expect(parseHealthRead(200, { ok: false, error: 'HEALTH_AUTH_FAILED' }).code).toBe('HEALTH_AUTH_FAILED')
    expect(parseHealthRead(200, { ok: false, error: 'HEALTH_ACCESS_NOT_CONFIGURED' }).error).toContain('授权已失效')
    expect(parseHealthRead(200, { ok: false, error: 'INVALID_ARGUMENTS' }).error).toContain(String(MIN_PASSWORD))
    expect(parseHealthRead(200, { ok: false }).error).toBe('健康数据读取失败。')
  })
})

describe('parseHealthFile', () => {
  it('accepts a health_read answer with or without ok, and refuses anything else', () => {
    expect(parseHealthFile(JSON.stringify(ok({ body_measurements: [{ measured_at: 'x' }] }))).ok).toBe(true)
    expect(parseHealthFile(JSON.stringify({ body: [], daily: [] })).ok).toBe(true)
    expect(parseHealthFile('not json').error).toBe('这不是 JSON 文件。')
    expect(parseHealthFile('{"hello":1}').error).toBe('这个文件里没有小米健康读数。')
    expect(parseHealthFile('[]').error).toBe('这个文件里没有小米健康读数。')
    expect(parseHealthFile(JSON.stringify({ ok: false, error: 'HEALTH_AUTH_FAILED' })).code).toBe('HEALTH_AUTH_FAILED')
  })
})

describe('readHealth', () => {
  const password = 'p'.repeat(24)

  it('refuses a short password without touching the network', async () => {
    const fetchImpl = vi.fn()
    const out = await readHealth({ password: 'short', fetchImpl, now: NOW })
    expect(out).toEqual({ ok: false, code: 'PASSWORD', error: `健康口令至少需要 ${MIN_PASSWORD} 位。` })
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('sends one request and hands the payload over', async () => {
    const fetchImpl = vi.fn(async () => reply(200, ok({ body_measurements: [{ measured_at: 'x' }] })))
    const out = await readHealth({ password, fetchImpl, now: NOW })
    expect(out.ok).toBe(true)
    expect(out.payload.body_measurements).toHaveLength(1)
    expect(fetchImpl).toHaveBeenCalledTimes(1)
    const [url, init] = fetchImpl.mock.calls[0]
    expect(url).toBe(`${XIAOMI_ENDPOINT.url}/rest/v1/rpc/health_read`)
    expect(JSON.parse(init.body).p_health_password).toBe(password)
  })

  it('narrows the window once when the older endpoint refuses the wide one', async () => {
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(reply(200, { ok: false, error: 'INVALID_ARGUMENTS' }))
      .mockResolvedValueOnce(reply(200, ok()))
    const out = await readHealth({ password, fetchImpl, now: NOW })
    expect(out.ok).toBe(true)
    expect(fetchImpl).toHaveBeenCalledTimes(2)
    const second = JSON.parse(fetchImpl.mock.calls[1][1].body)
    expect(second.p_limit).toBe(60)
    expect(second.p_from).toBe('2026-11-11')
  })

  it('reports a network failure as such, and never retries it', async () => {
    const fetchImpl = vi.fn(async () => { throw new TypeError('Failed to fetch') })
    const out = await readHealth({ password, fetchImpl, now: NOW })
    expect(out).toEqual({ ok: false, code: 'NETWORK', error: '网络不可用或服务没有响应，请检查网络后重试。' })
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })
})
