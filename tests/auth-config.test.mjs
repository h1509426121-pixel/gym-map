// The sign-in page asks the server what it can do before anyone types a password.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readAuthCapabilities, authConfigProblem, authPolicyWarning, fetchAuthCapabilities } from '../src/account/auth-config.mjs';

const ready = { external: { phone: true, email: true }, disable_signup: true, phone_autoconfirm: false };

test('a server with phone sign-in and no public sign-up is ready', () => {
  const caps = readAuthCapabilities(ready);
  assert.deepEqual(caps, { phone: true, email: true, signupDisabled: true, phoneAutoconfirm: false });
  assert.equal(authConfigProblem(caps), null);
  assert.equal(authPolicyWarning(caps), null);
});

test('the production configuration is reported as blocked, with the one action that fixes it', () => {
  // Phone accounts are served through the email provider; without it nothing can sign in.
  const caps = readAuthCapabilities({ external: { phone: false, email: false }, disable_signup: false, phone_autoconfirm: false });
  const problem = authConfigProblem(caps);
  assert.equal(problem.code, 'EMAIL_LOGIN_DISABLED');
  assert.match(problem.message, /启用 Email 提供方/);
  assert.match(problem.message, /本机使用/);
});

test('the phone provider is irrelevant now; only the email provider gates sign-in', () => {
  const caps = readAuthCapabilities({ external: { phone: false, email: true }, disable_signup: true });
  assert.equal(authConfigProblem(caps), null);
  assert.equal(authPolicyWarning(caps), null);
});

test('public sign-up is a policy warning, never a sign-in block', () => {
  const caps = readAuthCapabilities({ external: { email: true }, disable_signup: false });
  assert.equal(authConfigProblem(caps), null);
  assert.equal(authPolicyWarning(caps).code, 'PUBLIC_SIGNUP_OPEN');
  assert.match(authPolicyWarning(caps).message, /邮箱自助注册建议由管理员关闭/);
});

test('an unreadable or failed settings answer is not a verdict', async () => {
  const caps = await fetchAuthCapabilities({ fetch: async () => ({ ok: false, json: async () => ({}) }), url: 'https://x', apiKey: 'k' });
  assert.equal(caps, null);
  const thrown = await fetchAuthCapabilities({ fetch: async () => { throw new Error('offline'); }, url: 'https://x', apiKey: 'k' });
  assert.equal(thrown, null);
  assert.equal(await fetchAuthCapabilities({ fetch: null, url: 'https://x', apiKey: 'k' }), null);
});

test('the settings request carries the publishable key and no credentials', async () => {
  let seen = null;
  const caps = await fetchAuthCapabilities({
    fetch: async (url, init) => { seen = { url, init }; return { ok: true, json: async () => ready }; },
    url: 'https://project.supabase.co/',
    apiKey: 'sb_publishable_test',
  });
  assert.equal(seen.url, 'https://project.supabase.co/auth/v1/settings');
  assert.equal(seen.init.headers.apikey, 'sb_publishable_test');
  assert.equal(caps.phone, true);
});
