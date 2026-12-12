// What the account server can actually do, read from the public auth settings endpoint.
//
// The sign-in page must not make someone type an account number and a password only to be told
// "Email logins are disabled" after a round trip. Numeric accounts are served through the email
// provider under the hood (server-side account number → email identity mapping), so the email
// provider is the one capability sign-in depends on. The settings endpoint is public (it needs
// the publishable key only), so the app can know beforehand that it is switched off and say so,
// with the one action that fixes it, while 本机模式 stays available.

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
    // Supabase reports `disable_signup`; a false here is a finding, because account
    // registration already runs through a secure server flow.
    signupDisabled: settings?.disable_signup === true,
    phoneAutoconfirm: settings?.phone_autoconfirm === true,
  }
}

/**
 * The one thing that blocks signing in, or null when the server is ready for it.
 * @returns {{code: string, message: string}|null}
 */
export function authConfigProblem(capabilities) {
  if (!capabilities?.email) {
    return {
      code: 'EMAIL_LOGIN_DISABLED',
      message: '服务器尚未开通邮箱密码登录：请管理员在 Supabase 认证设置中启用 Email 提供方。当前可继续在本机使用。',
    }
  }
  return null
}

/**
 * The policy gap that does not block sign-in but breaks the invitation-only rule.
 * @returns {{code: string, message: string}|null}
 */
export function authPolicyWarning(capabilities) {
  if (capabilities?.email && capabilities?.signupDisabled === false) {
    return {
      code: 'PUBLIC_SIGNUP_OPEN',
      message: '服务器仍允许公开邮箱注册：数字账号注册走安全服务端流程，邮箱自助注册建议由管理员关闭。',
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
