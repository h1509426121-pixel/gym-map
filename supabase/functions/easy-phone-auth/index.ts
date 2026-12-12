// Easy Pro — numeric-account sign-up and sign-in without any SMS provider (easy-phone-auth).
//
// Deploy with:  supabase functions deploy easy-phone-auth
// Secrets (set in the Supabase dashboard, never committed):
//   supabase secrets set PHONE_AUTH_HMAC_KEY=<random 32+ bytes>
//   supabase secrets set PHONE_EMAIL_DOMAIN=phone.easypro.local   (optional override)
//
// The account number ("数字账号") is a memorable 11-digit identifier, not a phone line:
// no SMS, no ownership or carrier checks, no contact/recovery usage. The Auth provider
// underneath is the already-enabled email+password provider. This function is the only
// place that maps an account number to its internal email identity; the HMAC key and the
// service role key never reach the client. resolve answers the same derived address
// whether or not an account exists, and register answers the same ok for a new and an
// already-registered number, so the response leaks no existence. Registration creates a
// confirmed identity (email_confirm: true — global email confirmation stays on) and then
// calls the server-only finalize RPC, which creates the account row and the default
// training profile "我". Retrying register after a partial failure re-runs finalize; it
// never changes an existing password.
//
// phone-auth.mjs is a copy of src/account/phone-auth.mjs, the same pure handler the
// app's tests use. scripts/sync-phone-auth-function.mjs refreshes the copy and fails
// when the two drift. No password, token or credential is logged or returned.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1'
import { createPhoneAuthHandler, derivePhoneEmail } from './phone-auth.mjs'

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

Deno.serve(async (request: Request): Promise<Response> => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (request.method !== 'POST') return json({ ok: false, code: 'METHOD_NOT_ALLOWED' }, 405)

  const url = Deno.env.get('SUPABASE_URL') ?? ''
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
  const hmacKey = Deno.env.get('PHONE_AUTH_HMAC_KEY') ?? ''
  if (url === '' || serviceKey === '' || hmacKey === '')
    return json({ ok: false, code: 'NOT_CONFIGURED' }, 500)

  const domain = Deno.env.get('PHONE_EMAIL_DOMAIN') || 'phone.easypro.local'
  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } })
  const handler = createPhoneAuthHandler({
    deriveEmail: (phone) => derivePhoneEmail(hmacKey, phone, domain),
    createUser: async ({ email, phone, password }) => {
      // Identity fields come only from the derived address and the provided password.
      // No role, user id, app_metadata or admin claim is accepted from the caller.
      const { error } = await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { phone, phone_auth: 'true' },
      })
      if (error) throw error
    },
    finalize: async ({ email, phone }) => {
      const { error } = await admin.rpc('easy_v2_phone_signup_finalize', { p_email: email, p_phone: phone })
      if (error) throw error
    },
  })

  let body: unknown = {}
  try { body = await request.json() } catch { /* an empty body is answered by the handler */ }
  const result = await handler({ body })
  return json(result, result.status ?? 200)
})
