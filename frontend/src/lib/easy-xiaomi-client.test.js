import { describe, expect, it } from 'vitest'
import { parseHealthFile } from './easy-xiaomi-client.js'

const ok = (over = {}) => ({ ok: true, body_measurements: [], daily_summaries: [], last_sync_at: null, ...over })

describe('parseHealthFile', () => {
  it('accepts a health payload with or without ok, and refuses anything else', () => {
    expect(parseHealthFile(JSON.stringify(ok({ body_measurements: [{ measured_at: 'x' }] }))).ok).toBe(true)
    expect(parseHealthFile(JSON.stringify({ body: [], daily: [] })).ok).toBe(true)
    expect(parseHealthFile('not json').error).toBe('这不是 JSON 文件。')
    expect(parseHealthFile(JSON.stringify({ hello: 1 })).error).toBe('这个文件里没有小米健康读数。')
    expect(parseHealthFile('[]').error).toBe('这个文件里没有小米健康读数。')
  })

  it('reports a failed payload with its own reason', () => {
    expect(parseHealthFile(JSON.stringify({ ok: false, error: 'HEALTH_AUTH_FAILED' })).error).toBe('HEALTH_AUTH_FAILED')
    expect(parseHealthFile(JSON.stringify({ ok: false })).error).toBe('这份数据读取失败。')
  })
})
