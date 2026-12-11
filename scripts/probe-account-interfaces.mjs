// Read-only probe of the account interfaces the app depends on.
//
// Answers one question before and after a deployment: which of the RPCs the client and the
// Edge Functions call actually exist on the project, and which are still missing. It uses the
// publishable key only, sends no session and changes nothing: an existing function answers
// "permission denied", a missing one answers PGRST202.
//
//   node scripts/probe-account-interfaces.mjs            # the production project
//   node scripts/probe-account-interfaces.mjs --json     # machine-readable
//
// The parameter names matter: PostgREST resolves a function by name and argument names, so a
// probe without them reports a false "missing".
import { readFileSync } from 'node:fs'

const SOURCE = 'src/account-entry.js'
const key = /sb_publishable_[A-Za-z0-9_-]+/.exec(readFileSync(SOURCE, 'utf8'))?.[0]
const url = /https:\/\/[a-z0-9]+\.supabase\.co/.exec(readFileSync(SOURCE, 'utf8'))?.[0]
if (!key || !url) { console.error(`Cannot read the project url and publishable key from ${SOURCE}`); process.exit(2) }

const U = '00000000-0000-4000-8000-000000000001'
// [name, body, what depends on it]
const INTERFACES = [
  ['easy_v2_me', {}, '账户身份与激活状态'],
  ['easy_v2_push', { p_ops: [] }, '云同步写入（断网记录联网补传）'],
  ['easy_v2_pull', { p_since: 0, p_limit: 1 }, '云同步读取（多设备同步、换机恢复）'],
  ['easy_v2_purge', { p_kind: 'set', p_item_id: 'probe' }, '回收站永久删除'],
  ['easy_v2_partners', {}, '训练搭子列表'],
  ['easy_v2_partner_invite', {}, '搭子邀请'],
  ['easy_v2_partner_cancel', {}, '搭子邀请撤销'],
  ['easy_v2_partner_accept', { p_token: 'probe' }, '搭子邀请接受'],
  ['easy_v2_partner_set', { p_partner: U, p_allow: false }, '搭子代记授权'],
  ['easy_v2_admin_users', {}, '管理员账户列表'],
  ['easy_v2_admin_health', {}, '管理员容量与计数'],
  ['easy_v2_admin_set_active', { p_user: U, p_active: false }, '停用账户'],
  ['easy_v2_activation_begin', { p_user: U, p_session: U }, '首次设密码（激活）开始'],
  ['easy_v2_activation_finish', { p_user: U, p_job: U }, '首次设密码（激活）完成'],
  ['easy_v2_legacy_upgrade', { p_apply: false }, '历史数据迁移（默认演练）'],
  ['easy_v2_health_ingest', { p_body: {}, p_daily: {}, p_run_id: U }, '小米健康写入'],
  ['easy_v2_health_read', { p_limit: 1 }, '小米健康读取'],
  ['easy_v2_health_sync_state', {}, '小米同步状态'],
  ['easy_v2_health_sync_credential_read', {}, '小米凭据读取'],
  ['easy_v2_health_sync_credential_write', { p_session: {} }, '小米凭据写回'],
  ['easy_v2_health_sync_cursor_advance', { p_source: 'xiaomi_scale', p_to: '2026-01-01', p_run_id: U, p_status: 'ok' }, '小米游标推进'],
  ['easy_v2_health_provenance_upsert', { p_rows: [] }, '小米来源标记'],
  ['easy_v2_health_derived_upsert', { p_rows: [] }, '小米推导值'],
]

const rows = []
for (const [name, body, purpose] of INTERFACES) {
  let status = 0, text = ''
  try {
    const response = await fetch(`${url}/rest/v1/rpc/${name}`, {
      method: 'POST',
      headers: { apikey: key, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    status = response.status
    text = await response.text()
  } catch (error) { text = String(error?.message ?? error) }
  const missing = /Could not find the function/.test(text)
  rows.push({ name, purpose, status, state: missing ? 'MISSING' : /permission denied|Unauthorized|JWT/i.test(text) ? 'deployed' : 'deployed?' })
}

const missing = rows.filter(r => r.state === 'MISSING')
if (process.argv.includes('--json')) {
  console.log(JSON.stringify({ url, rows, missing: missing.map(r => r.name) }, null, 2))
} else {
  for (const row of rows) console.log(`${row.state === 'MISSING' ? 'MISSING ' : 'ok      '} ${row.name.padEnd(36)} ${row.purpose}`)
  console.log(`\n${rows.length - missing.length} deployed, ${missing.length} missing`)
  if (missing.length) console.log('Missing: ' + missing.map(r => r.name).join(', '))
}
process.exit(missing.length ? 1 : 0)
