import { describe, it, expect } from 'vitest'
import { createAccountClient, normalizeAccountNumber, validateNewPassword, loginMessage } from './easy-account-auth.js'
import { ACCOUNT_SESSION_KEY } from './easy-account-config.js'

const memoryStorage = () => {
  const m = new Map()
  return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)) }, removeItem: k => { m.delete(k) }, get length() { return m.size }, key: i => [...m.keys()][i] ?? null }
}
const reply = (status, body) => ({ ok: status >= 200 && status < 300, status, text: async () => JSON.stringify(body) })

/** 按「方法 + 路径」给答案；没登记的路径按「函数不存在」回答。 */
function routes(table) {
  return async (url, init) => {
    const u = new URL(url)
    const grant = u.searchParams.get('grant_type')
    const key = (init?.method || 'GET') + ' ' + u.pathname + (grant ? '?grant_type=' + grant : '')
    const hit = table[key]
    if (!hit) return reply(404, { code: 'PGRST202', message: 'Could not find the function ' + u.pathname })
    return typeof hit === 'function' ? hit(init) : reply(200, hit)
  }
}

const GRANT = { access_token: 'tok-1', refresh_token: 'ref-1', expires_in: 3600, user: { id: 'user-1', email: 'p1@phone.easypro.local' } }
const ME = { user_id: 'user-1', legacy_profile_id: 'prof-1', display_name: '何' }
const base = {
  'POST /functions/v1/easy-phone-auth': init => {
    const body = JSON.parse(init.body)
    return reply(200, body.action === 'register' ? { ok: true, status: 200 } : { ok: true, status: 200, email: 'p1@phone.easypro.local' })
  },
  'POST /auth/v1/token?grant_type=password': GRANT,
  'GET /auth/v1/user': { id: 'user-1', email: 'p1@phone.easypro.local' },
  'POST /rest/v1/rpc/easy_v2_me': ME,
}

describe('数字账号与密码', () => {
  it('数字账号是 11 位数字，空格与连字符忽略；不是号码，不做其它校验', () => {
    expect(normalizeAccountNumber('138 0013-8000')).toBe('13800138000')
    expect(() => normalizeAccountNumber('123')).toThrow('请输入 11 位数字账号')
    expect(() => normalizeAccountNumber('1380013800a')).toThrow('请输入 11 位数字账号')
  })
  it('新密码至少 8 个字符', () => {
    expect(validateNewPassword('12345678')).toBe('12345678')
    expect(() => validateNewPassword('1234567')).toThrow('密码至少 8 个字符')
    expect(() => validateNewPassword('')).toThrow('请输入密码')
  })
  it('服务端英文错误不会直接给用户看', () => {
    expect(loginMessage({ code: 'invalid_credentials', message: 'Invalid login credentials' })).toBe('账号或密码不正确。')
    expect(loginMessage({ code: 'RPC_UNAVAILABLE', status: 404 })).toBe('账户服务未部署（接口缺失），请联系管理员。')
    expect(loginMessage({ code: 'NETWORK', message: 'Failed to fetch' })).toBe('网络连接失败，本机数据未受影响，请稍后重试。')
  })
})

describe('登录、注册与会话', () => {
  it('登录：服务端把数字账号映射成登录邮箱，身份以服务端为准', async () => {
    const storage = memoryStorage()
    const client = createAccountClient({ url: 'https://example.supabase.co', key: 'sb_publishable_test', fetch: routes(base), storage })
    const account = await client.login('13800138000', 'secret123')
    expect(account).toEqual({ user_id: 'user-1', legacy_profile_id: 'prof-1', display_name: '何', active: true })
    expect(client.localIdentity()).toBe('user-1')
    expect(JSON.parse(storage.getItem(ACCOUNT_SESSION_KEY)).access_token).toBe('tok-1')
  })

  it('密码不对时不留会话，并给出中文原因', async () => {
    const storage = memoryStorage()
    const table = { ...base, 'POST /auth/v1/token?grant_type=password': () => reply(400, { error_code: 'invalid_credentials', error_description: 'Invalid login credentials' }) }
    const client = createAccountClient({ url: 'https://example.supabase.co', key: 'k', fetch: routes(table), storage })
    await expect(client.login('13800138000', 'wrong')).rejects.toMatchObject({ code: 'invalid_credentials' })
    expect(client.localIdentity()).toBe(null)
    expect(storage.getItem(ACCOUNT_SESSION_KEY)).toBe(null)
  })

  it('注册后直接登录', async () => {
    const seen = []
    const table = { ...base, 'POST /functions/v1/easy-phone-auth': init => { const b = JSON.parse(init.body); seen.push(b.action); return reply(200, b.action === 'register' ? { ok: true } : { ok: true, email: 'p1@phone.easypro.local' }) } }
    const client = createAccountClient({ url: 'https://example.supabase.co', key: 'k', fetch: routes(table), storage: memoryStorage() })
    const account = await client.register('13800138000', 'secret123')
    expect(seen).toEqual(['register', 'resolve'])
    expect(account.user_id).toBe('user-1')
  })

  it('RPC 前再核一次身份：会话换了就拒绝，不发请求', async () => {
    const storage = memoryStorage()
    let rpcCalls = 0
    const table = { ...base, 'POST /rest/v1/rpc/easy_v2_pull': () => { rpcCalls++; return reply(200, { owner_id: 'user-1', server_seq: 0, has_more: false, items: [] }) } }
    const client = createAccountClient({ url: 'https://example.supabase.co', key: 'k', fetch: routes(table), storage })
    await client.login('13800138000', 'secret123')
    table['GET /auth/v1/user'] = { id: 'user-2' }
    await expect(client.rpc('easy_v2_pull', { p_since: 0, p_limit: 100 })).rejects.toMatchObject({ code: 'SESSION_CHANGED' })
    expect(rpcCalls).toBe(0)
  })

  it('服务端返回的 owner 不是自己时拒绝', async () => {
    const table = { ...base, 'POST /rest/v1/rpc/easy_v2_pull': { owner_id: 'someone-else', server_seq: 0, has_more: false, items: [] } }
    const client = createAccountClient({ url: 'https://example.supabase.co', key: 'k', fetch: routes(table), storage: memoryStorage() })
    await client.login('13800138000', 'secret123')
    await expect(client.rpc('easy_v2_pull', {})).rejects.toMatchObject({ code: 'OWNER_MISMATCH' })
  })

  it('搭子代记投递：返回的 owner 是记录的主人（不是调用者），照常接受', async () => {
    const table = { ...base, 'POST /rest/v1/rpc/easy_v2_partner_record_push': { owner_id: 'user-2', accepted: ['pr-1'], rejected: [] } }
    const client = createAccountClient({ url: 'https://example.supabase.co', key: 'k', fetch: routes(table), storage: memoryStorage() })
    await client.login('13800138000', 'secret123')
    const out = await client.rpc('easy_v2_partner_record_push', { p_owner: 'user-2', p_records: [{ id: 'pr-1', payload: { kind: 'set' } }] })
    expect(out.accepted).toEqual(['pr-1'])
  })

  it('搭子代记投递：返回的 owner 不是请求里的那个主人时拒绝', async () => {
    const table = { ...base, 'POST /rest/v1/rpc/easy_v2_partner_record_push': { owner_id: 'user-3', accepted: [], rejected: [] } }
    const client = createAccountClient({ url: 'https://example.supabase.co', key: 'k', fetch: routes(table), storage: memoryStorage() })
    await client.login('13800138000', 'secret123')
    await expect(client.rpc('easy_v2_partner_record_push', { p_owner: 'user-2', p_records: [] })).rejects.toMatchObject({ code: 'OWNER_MISMATCH' })
  })

  it('没部署的 RPC 如实报告 RPC_UNAVAILABLE', async () => {
    const client = createAccountClient({ url: 'https://example.supabase.co', key: 'k', fetch: routes(base), storage: memoryStorage() })
    await client.login('13800138000', 'secret123')
    await expect(client.rpc('easy_v2_doc_pull', {})).rejects.toMatchObject({ code: 'RPC_UNAVAILABLE', status: 404 })
  })

  it('恢复会话：没有会话返回 null；会话失效清掉并返回 null', async () => {
    const storage = memoryStorage()
    const client = createAccountClient({ url: 'https://example.supabase.co', key: 'k', fetch: routes(base), storage })
    expect(await client.restore()).toBe(null)
    await client.login('13800138000', 'secret123')
    expect((await client.restore()).user_id).toBe('user-1')
    const expired = { ...base, 'GET /auth/v1/user': () => reply(401, { message: 'invalid JWT' }) }
    const stale = createAccountClient({ url: 'https://example.supabase.co', key: 'k', fetch: routes(expired), storage })
    expect(await stale.restore()).toBe(null)
    expect(storage.getItem(ACCOUNT_SESSION_KEY)).toBe(null)
  })

  it('退出登录后本机不再留着令牌', async () => {
    const storage = memoryStorage()
    const client = createAccountClient({ url: 'https://example.supabase.co', key: 'k', fetch: routes({ ...base, 'POST /auth/v1/logout': {} }), storage })
    await client.login('13800138000', 'secret123')
    await client.logout()
    expect(storage.getItem(ACCOUNT_SESSION_KEY)).toBe(null)
  })

  it('令牌快过期时先换新再发请求', async () => {
    const storage = memoryStorage()
    let refreshed = 0
    const table = {
      ...base,
      'POST /auth/v1/token?grant_type=password': { ...GRANT, expires_in: 10 },
      'POST /auth/v1/token?grant_type=refresh_token': () => { refreshed++; return reply(200, { ...GRANT, access_token: 'tok-2', expires_in: 3600 }) },
    }
    const client = createAccountClient({ url: 'https://example.supabase.co', key: 'k', fetch: routes(table), storage })
    await client.login('13800138000', 'secret123')
    const account = await client.me()
    expect(refreshed).toBeGreaterThan(0)
    expect(account.user_id).toBe('user-1')
  })
})

it('刷新令牌时断网不会清除会话，网络恢复后再次刷新', async () => {
  const storage = memoryStorage()
  storage.setItem(ACCOUNT_SESSION_KEY, JSON.stringify({ ...GRANT, expires_at: 1 }))
  let offline = true
  const client = createAccountClient({ url: 'https://example.supabase.co', key: 'k', storage, fetch: routes({
    ...base,
    'POST /auth/v1/token?grant_type=refresh_token': () => {
      if (offline) throw new Error('offline')
      return reply(200, { ...GRANT, access_token: 'new-token' })
    },
  }) })
  await expect(client.restore()).rejects.toMatchObject({ code: 'NETWORK' })
  expect(client.localIdentity()).toBe('user-1')
  offline = false
  expect((await client.restore()).user_id).toBe('user-1')
})
