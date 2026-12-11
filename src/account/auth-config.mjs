// What the account server can actually do, read from the public auth settings endpoint.
//
// The sign-in page must not make someone type a phone number and a password only to be told
// "Phone logins are disabled" after a round trip. The settings endpoint is public (it needs the
// publishable key only), so the app can know beforehand that phone sign-in is switched off and
// say so, with the one action that fixes it, while 本机模式 stays available.

export const AUTH_SETTINGS_PATH = '/auth/v1/settings'

/**
 * @param {object} settings body of GET /auth/v1/settings
 * @returns {{phone: boolean, email: boolean, signupDisabled: boolean, phoneAutoconfirm: boolean}}
 */
export function readAuthCapabilities(settings) {
  const external = settings && typeof settings === 'object' ? settings.external : null
  return {
    phone: external?.phone === true,
    email: external?.email === true,
    // Supabase reports `disable_signup`; Easy Pro is invite-only, so a false here is a finding.
    signupDisabled: settings?.disable_signup === true,
    phoneAutoconfirm: settings?.phone_autoconfirm === true,
  }
}

/**
 * The one thing that blocks signing in, or null when the server is ready for it.
 * @returns {{code: string, message: string}|null}
 */
export function authConfigProblem(capabilities) {
  if (!capabilities?.phone) {
    return {
      code: 'PHONE_LOGIN_DISABLED',
      message: '服务器尚未开通手机号登录：请管理员在 Supabase 认证设置中启用 Phone 提供方。当前可继续在本机使用。',
    }
  }
  return null
}

/**
 * The policy gap that does not block sign-in but breaks the invite-only rule.
 * @returns {{code: string, message: string}|null}
 */
export function authPolicyWarning(capabilities) {
  if (capabilities?.phone && capabilities?.signupDisabled === false) {
    return {
      code: 'PUBLIC_SIGNUP_OPEN',
      message: '服务器仍允许公开注册：账户应为邀请制，请管理员在 Supabase 认证设置中关闭自助注册。',
    }
  }
  return null
}

/**
 * Read the capabilities once. A network failure is not a configuration verdict: the caller keeps
 * the form usable and lets the sign-in itself report the real error.
 *
 * @param {{fetch: typeof fetch, url: string, apiKey: string, timeoutMs?: number}} options
 */
export async function fetchAuthCapabilities({ fetch: fetchImpl, url, apiKey, timeoutMs = 8000 }) {
  if (typeof fetchImpl !== 'function' || !url || !apiKey) return null
  const controller = typeof AbortController === 'function' ? new AbortController() : null
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null
  try {
    const response = await fetchImpl(String(url).replace(/\/$/, '') + AUTH_SETTINGS_PATH, {
      headers: { apikey: apiKey },
      signal: controller?.signal,
    })
    if (!response?.ok) return null
    return readAuthCapabilities(await response.json())
  } catch {
    return null
  } finally {
    if (timer) clearTimeout(timer)
  }
}
