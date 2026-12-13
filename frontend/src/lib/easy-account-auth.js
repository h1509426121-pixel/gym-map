// Easy Pro 统一账户：数字账号 + 密码登录（不引入短信验证码）。
//
// 底层是现有 Supabase 项目的 Auth（邮箱 + 密码提供方）和已部署的 easy-phone-auth Edge Function：
// 用户输入的 11 位数字账号在**服务端**映射成内部登录邮箱（HMAC，密钥不到客户端），
// 客户端只拿到映射后的地址再去登录；账户身份一律以服务端 auth.uid() 为准，
// 客户端提交的 owner / user id 不被信任。
//
// 这个模块只做身份：登录、注册、恢复会话、退出、改密码，以及带令牌调用已部署的 RPC。
// 训练数据怎么读、怎么写，在 easy-account-items.js / easy-account-doc.js。

import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, ACCOUNT_SESSION_KEY } from './easy-account-config.js'

export const MIN_PASSWORD_LENGTH = 8

/**
 * 结果里的 `owner_id` 指向**别人**的接口：只有「搭子代记投递」这一个。
 * 它返回的是记录所属的主人（调用者正是因此才不是本人），按「owner_id 必须是调用者本人」去核对会把每一次
 * 成功的投递都判成串号。代记以外的接口照旧核对。
 */
const DELEGATED_OWNER_RPC = new Set(['easy_v2_partner_record_push'])

/** 数字账号：11 位数字，空格与连字符忽略。它是账号标识，不是手机号，不做任何真实号码校验。 */
export function normalizeAccountNumber(value) {
  const account = String(value ?? '').trim().replace(/[\s-]/g, '')
  if (!/^\d{11}$/.test(account)) throw new Error('请输入 11 位数字账号')
  return account
}

/** 新密码（注册、改密）至少 8 个字符；登录不做这个校验，旧账号的短密码照常能登录。 */
export function validateNewPassword(value) {
  if (typeof value !== 'string' || value.length === 0) throw new Error('请输入密码')
  if (Array.from(value).length < MIN_PASSWORD_LENGTH) throw new Error('密码至少 ' + MIN_PASSWORD_LENGTH + ' 个字符')
  return value
}

/** 把认证或账户服务的失败翻译成一句可执行的中文；不认识的服务端英文不会直接给用户看。 */
export function loginMessage(error) {
  const code = String(error?.code ?? error?.error_code ?? '')
  const message = String(error?.message ?? '')
  const text = code + ' ' + message
  const status = Number(error?.status ?? 0)
  if (code === 'LOGIN_TIMEOUT' || /timeout|timed out/i.test(text)) return '网络较慢，登录超时，请重试。'
  if (/email_provider_disabled|email logins are disabled|email signups are disabled/i.test(text)) return '邮箱登录尚未开通，请联系管理员。'
  if (/over_request_rate_limit|too many requests|rate limit/i.test(text)) return '登录尝试过于频繁，请稍后再试。'
  if (/email_not_confirmed/i.test(text)) return '该邮箱尚未完成验证，请联系管理员。'
  if (/invalid_credentials|invalid login credentials|user_not_found/i.test(text)) return '账号或密码不正确。'
  if (/session_expired|refresh_token_not_found|bad_jwt|jwt expired/i.test(text)) return '登录状态已过期，请重新登录。'
  if (code === 'NOT_CONFIGURED' || /account service not configured/i.test(text)) return '账户服务未配置，请联系管理员。'
  if (code === 'FINALIZE_FAILED') return '注册暂时未完成，请稍后重试。'
  if (code === 'WEAK_PASSWORD') return '密码至少 8 个字符，请更换后重试。'
  if (code === 'RPC_UNAVAILABLE' || status === 404 || /could not find the function|requested function was not found/i.test(text)) return '账户服务未部署（接口缺失），请联系管理员。'
  if (code === 'SYNC_CONFLICT') return '云端这条记录已被另一台设备修改，请先同步再试。'
  // 搭子关系、邀请与代记：服务端用固定的英文代号报错，这里翻成一句可执行的话。
  if (/\bACCOUNT_REQUIRED\b/.test(text)) return '请先登录。'
  if (/\bACCOUNT_NOT_FOUND\b/.test(text)) return '没有这个账号。'
  if (/\bALREADY_LINKED\b/.test(text)) return '你们已经是搭子了。'
  if (/\bTOO_MANY_REQUESTS\b/.test(text)) return '待确认的邀请太多了，先撤回几条或等对方确认。'
  if (/\bINVALID_REQUEST\b/.test(text)) return '这条邀请已经处理过或已过期。'
  if (/\bINVALID_TARGET\b/.test(text)) return '不能邀请自己。'
  if (/\bINVALID_PARTNER\b/.test(text)) return '不能和自己解除绑定。'
  if (/\bPARTNER_NOT_AUTHORIZED\b/.test(text)) return '对方还没有授权你代记。'
  if (/use partner invite/i.test(text)) return '授权要由对方确认邀请后才能生效。'
  if (/invalid invitation/i.test(text)) return '邀请码无效或已过期。'
  if (/not authorized/i.test(text)) return '没有权限，或登录已经失效，请重新登录。'
  if (/edge function|non-2xx/i.test(text)) return '账户服务暂时不可用，请稍后重试或联系管理员。'
  if (/fetch|network|abort|failed to fetch/i.test(text)) return '网络连接失败，本机数据未受影响，请稍后重试。'
  if (/[\u4e00-\u9fff]/.test(message)) return message
  return '这次没成功，稍后再试或联系管理员。'
}

const fail = (code, status = 0) => Object.assign(new Error(code), { code, status })
const isMap = v => !!v && typeof v === 'object' && !Array.isArray(v)

/**
 * 账户客户端。所有网络与存储都从参数注入，测试里不碰真实服务。
 * @param {{url?: string, key?: string, fetch?: Function, storage?: Storage, now?: () => number}} [options]
 */
export function createAccountClient({ url = SUPABASE_URL, key = SUPABASE_PUBLISHABLE_KEY, fetch: fetchImpl, storage, now = () => Date.now() } = {}) {
  const base = String(url).replace(/\/$/, '')
  const doFetch = fetchImpl || globalThis.fetch?.bind(globalThis)
  const store = storage || globalThis.localStorage
  if (typeof doFetch !== 'function') throw fail('NO_FETCH')
  if (!store || typeof store.getItem !== 'function') throw fail('SAFE_STORAGE_UNAVAILABLE')
  if (!/^https:\/\//.test(base)) throw fail('INVALID_API_ORIGIN')

  async function raw(path, { method = 'GET', body, token, query } = {}) {
    const target = new URL(base + path)
    if (query) for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== null) target.searchParams.set(k, String(v))
    const headers = { apikey: key, 'Content-Type': 'application/json', Authorization: 'Bearer ' + (token || key) }
    let res
    try {
      res = await doFetch(target, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), cache: 'no-store' })
    } catch (e) {
      throw Object.assign(new Error(String(e?.message || 'network')), { code: 'NETWORK', status: 0 })
    }
    const text = typeof res.text === 'function' ? await res.text() : ''
    let data = null
    try { data = text ? JSON.parse(text) : null } catch { data = null }
    if (!res.ok) {
      const code = String(data?.error_code || data?.code || data?.error || ('HTTP_' + res.status))
      const err = fail(code, res.status)
      err.body = data
      err.message = String(data?.error_description || data?.msg || data?.message || data?.error || ('HTTP ' + res.status))
      // PostgREST：函数不存在（尚未部署）。
      if (res.status === 404 || code === 'PGRST202') err.code = 'RPC_UNAVAILABLE'
      // 服务端声明的冲突（expected_seq 不匹配）。
      if (code === '40001' || data?.code === '40001') err.code = 'SYNC_CONFLICT'
      if (res.status === 401 || res.status === 403) err.code = err.code === 'SYNC_CONFLICT' ? err.code : 'SESSION_REQUIRED'
      throw err
    }
    return data
  }

  function readSession() {
    let rawText = null
    try { rawText = store.getItem(ACCOUNT_SESSION_KEY) } catch { return null }
    if (!rawText) return null
    let s = null
    try { s = JSON.parse(rawText) } catch { return null }
    if (!isMap(s) || typeof s.access_token !== 'string' || !isMap(s.user) || typeof s.user.id !== 'string') return null
    return s
  }
  function writeSession(s) { try { store.setItem(ACCOUNT_SESSION_KEY, JSON.stringify(s)) } catch { /* 存不下：本次会话仍然有效，只是重开要重新登录 */ } }
  function clearSession() { try { store.removeItem(ACCOUNT_SESSION_KEY) } catch { /* nothing to clear */ } }
  function saveGrant(data) {
    const s = {
      access_token: String(data.access_token),
      refresh_token: typeof data.refresh_token === 'string' ? data.refresh_token : '',
      expires_at: Number.isFinite(data.expires_at) ? Math.floor(data.expires_at) : Math.floor(now() / 1000) + (Number(data.expires_in) || 3600),
      user: { id: String(data.user?.id ?? ''), email: String(data.user?.email ?? '') },
    }
    if (!s.user.id) throw fail('BAD_GRANT')
    writeSession(s)
    return s
  }

  /** 令牌过期前 60 秒就换新；换不了就算会话结束。 */
  async function accessToken() {
    const s = readSession()
    if (!s) throw fail('SESSION_REQUIRED', 401)
    if (s.expires_at * 1000 - now() > 60000) return s.access_token
    if (!s.refresh_token) { clearSession(); throw fail('SESSION_REQUIRED', 401) }
    let data
    try { data = await raw('/auth/v1/token', { method: 'POST', query: { grant_type: 'refresh_token' }, body: { refresh_token: s.refresh_token } }) }
    catch (e) {
      // 断网、限流或服务暂时不可用都不能证明令牌失效。
      if ([400, 401, 403].includes(e?.status) && readSession()?.refresh_token === s.refresh_token) {
        clearSession()
        throw fail('SESSION_REQUIRED', 401)
      }
      throw e
    }
    if (readSession()?.refresh_token !== s.refresh_token || data?.user?.id !== s.user.id) throw fail('SESSION_CHANGED', 401)
    return saveGrant(data).access_token
  }

  /** 带令牌调用一个已部署的 RPC；令牌在请求前再核一次身份，避免会话换了还发旧请求。 */
  async function rpc(name, params = {}) {
    const token = await accessToken()
    const session = readSession()
    const who = await raw('/auth/v1/user', { token })
    if (!who?.id || who.id !== session?.user?.id || who.id !== readSession()?.user?.id) throw fail('SESSION_CHANGED', 401)
    const result = await raw('/rest/v1/rpc/' + name, { method: 'POST', token, body: params })
    if (isMap(result) && result.owner_id !== undefined) {
      const expected = DELEGATED_OWNER_RPC.has(name) ? params?.p_owner : session.user.id
      if (String(result.owner_id).toLowerCase() !== String(expected ?? '').toLowerCase()) throw fail('OWNER_MISMATCH')
    }
    return result
  }

  async function invokeFunction(name, body) {
    const s = readSession()
    const data = await raw('/functions/v1/' + name, { method: 'POST', token: s?.access_token, body })
    return data
  }

  /** 账户身份（服务端 easy_v2_me）。返回 { user_id, legacy_profile_id, display_name }。 */
  async function me() {
    const token = await accessToken()
    const owner = readSession()?.user?.id
    const who = await raw('/auth/v1/user', { token })
    if (!owner || who?.id !== owner || readSession()?.user?.id !== owner) throw fail('SESSION_CHANGED', 401)
    // This is already the verified token; routing through rpc() repeats /auth/v1/user.
    const account = await raw('/rest/v1/rpc/easy_v2_me', { method: 'POST', token, body: {} })
    if (readSession()?.user?.id !== owner) throw fail('SESSION_CHANGED', 401)
    if (!isMap(account) || String(account.user_id) !== String(who.id)) throw new Error('账户未激活或已停用')
    return {
      user_id: String(account.user_id),
      legacy_profile_id: account.legacy_profile_id == null ? null : String(account.legacy_profile_id),
      display_name: String(account.display_name ?? account.name ?? ''),
      active: account.active !== false,
    }
  }

  async function signInWithPassword(email, password) {
    const data = await raw('/auth/v1/token', { method: 'POST', query: { grant_type: 'password' }, body: { email, password } })
    return saveGrant(data)
  }

  return Object.freeze({
    /** 这台设备上保存的会话（不发任何请求）。它不是验证，只用于离线启动时知道「这台设备登录过谁」。 */
    localIdentity: () => readSession()?.user?.id ?? null,
    session: () => readSession(),
    rpc,
    me,
    /** 恢复会话：没有会话返回 null；会话失效（401）清掉并返回 null；网络失败照实抛出。 */
    async restore() {
      const session = readSession()
      if (!session) return null
      try { return await me() }
      catch (e) {
        if (e?.code === 'SESSION_REQUIRED' || e?.status === 401 || e?.code === 'SESSION_CHANGED') {
          if (readSession()?.access_token === session.access_token) clearSession()
          return null
        }
        throw e
      }
    },
    async login(accountNumber, password) {
      if (typeof password !== 'string' || !password) throw new Error('请输入密码')
      const value = String(accountNumber ?? '').trim()
      let email
      if (value.includes('@')) email = value.toLowerCase()
      else {
        const resolved = await invokeFunction('easy-phone-auth', { action: 'resolve', phone: normalizeAccountNumber(value) })
        email = typeof resolved?.email === 'string' && resolved.email ? resolved.email : ''
        if (!email) throw Object.assign(new Error('账户服务未配置，请联系管理员。'), { code: 'NOT_CONFIGURED' })
      }
      await signInWithPassword(email, password)
      return me()
    },
    /** 注册是服务端流程：账号在服务端映射并创建，客户端不提交角色、id 或任何元数据。注册后直接登录。 */
    async register(accountNumber, password) {
      validateNewPassword(password)
      const phone = normalizeAccountNumber(accountNumber)
      const result = await invokeFunction('easy-phone-auth', { action: 'register', phone, password })
      if (!result?.ok) {
        const code = String(result?.code ?? '')
        if (code === 'FINALIZE_FAILED') throw Object.assign(new Error('注册暂时未完成，请稍后重试。'), { code })
        if (code === 'WEAK_PASSWORD') throw Object.assign(new Error('密码不符合认证服务要求，请更换后重试。'), { code })
        if (code === 'NOT_CONFIGURED') throw Object.assign(new Error('账户服务未配置，请联系管理员。'), { code })
        throw new Error('注册没成功，稍后再试或联系管理员。')
      }
      // 注册成功后直接用同一组账号密码登录，省得用户再输一遍。
      const resolved = await invokeFunction('easy-phone-auth', { action: 'resolve', phone })
      const email = typeof resolved?.email === 'string' ? resolved.email : ''
      if (!email) throw Object.assign(new Error('账户服务未配置，请联系管理员。'), { code: 'NOT_CONFIGURED' })
      await signInWithPassword(email, password)
      return me()
    },
    async changePassword(password) {
      validateNewPassword(password)
      const token = await accessToken()
      await raw('/auth/v1/user', { method: 'PUT', token, body: { password } })
    },
    /**
     * 把数字账号解析成对方的登录邮箱（已部署的 easy-phone-auth Edge Function，HMAC 映射）。
     * 只用于「按数字账号邀请搭子」：邮箱不展示给用户，只作为服务端查找对方的依据。
     */
    async resolveAccountEmail(accountNumber) {
      const resolved = await invokeFunction('easy-phone-auth', { action: 'resolve', phone: normalizeAccountNumber(accountNumber) })
      const email = typeof resolved?.email === 'string' ? resolved.email : ''
      if (!email) throw Object.assign(new Error('没有这个账号。'), { code: 'ACCOUNT_NOT_FOUND' })
      return email
    },
    async logout() {
      const s = readSession()
      if (s) { try { await raw('/auth/v1/logout', { method: 'POST', token: s.access_token, query: { scope: 'local' } }) } catch { /* 本地退出照常生效 */ } }
      clearSession()
    },
  })
}
