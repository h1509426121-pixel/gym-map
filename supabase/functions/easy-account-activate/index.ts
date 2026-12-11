// Easy Pro — first-password activation (easy-account-activate).
//
// Deploy with:  supabase functions deploy easy-account-activate
// The gateway verifies the caller's JWT and the function re-verifies it; identity always comes
// from that session, never from the body. The activation gate (easy_v2_activation_begin /
// easy_v2_activation_finish) is granted to service_role only, so this function reads
// SUPABASE_SERVICE_ROLE_KEY from the function environment — never from this repository.
//
// activate.mjs is a copy of src/account/activate.mjs, the same pure handler the app's tests
// use. scripts/sync-activation-function.mjs refreshes the copy and fails when the two drift.
//
// No password, token or credential is logged or returned.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1'
import { createActivationHandler } from './activate.mjs'

const ALLOWED_ORIGIN = Deno.env.get('EASY_ALLOWED_ORIGIN') ?? 'https://h1509426121-pixel.github.io'
const CORS = {
  'Access-Control-Allow-Origin': ALLOWED_ORIGIN,
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Vary': 'Origin',
}

function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...CORS } })
}

// The gate needs the session the caller's token belongs to; it is a claim of the verified JWT.
function sessionIdOf(token: string): string {
  const parts = token.split('.')
  if (parts.length < 2) return ''
  try {
    const claims = JSON.parse(atob(parts[1].replace(/-/g, '+').replace(/_/g, '/')))
    return typeof claims?.session_id === 'string' ? claims.session_id : ''
  } catch {
    return ''
  }
}

Deno.serve(async (request: Request): Promise<Response> => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (request.method !== 'POST') return json({ ok: false, code: 'METHOD_NOT_ALLOWED' }, 405)

  const url = Deno.env.get('SUPABASE_URL') ?? ''
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
  if (url === '' || serviceKey === '') return json({ ok: false, code: 'NOT_CONFIGURED' }, 500)

  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } })
  const handler = createActivationHandler({
    admin: {
      begin: async ({ userId, sessionId }) => {
        const { data, error } = await admin.rpc('easy_v2_activation_begin', { p_user: userId, p_session: sessionId })
        if (error) throw error
        return data
      },
      finish: async ({ userId, jobId }) => {
        const { error } = await admin.rpc('easy_v2_activation_finish', { p_user: userId, p_job: jobId })
        if (error) throw error
      },
      setPassword: async ({ userId, password }) => {
        const { error } = await admin.auth.admin.updateUserById(userId, { password })
        if (error) throw error
      },
    },
    authenticate: async (req) => {
      const token = (req?.headers?.get?.('Authorization') ?? '').replace(/^Bearer\s+/i, '')
      if (token === '') throw new Error('UNAUTHENTICATED')
      const { data, error } = await admin.auth.getUser(token)
      if (error || !data?.user) throw new Error('UNAUTHENTICATED')
      const sessionId = sessionIdOf(token)
      if (sessionId === '') throw new Error('UNAUTHENTICATED')
      return { userId: data.user.id, sessionId }
    },
  })

  let body: unknown = {}
  try { body = await request.json() } catch { /* an empty body is answered by the handler */ }
  const result = await handler({ body, headers: request.headers })
  return json(result, result.status ?? 200)
})
