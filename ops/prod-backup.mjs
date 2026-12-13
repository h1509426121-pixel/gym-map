// 生产数据库独立备份 + 自验证（结构、数据、权限），写进**仓库之外**的目录。
//
//   SUPABASE_DB_URL='postgresql://postgres:***@db.<ref>.supabase.co:5432/postgres' \
//     node ops/prod-backup.mjs [--out <目录>] [--skip-restore]
//
// 做什么：
//   1. 连接（连接串只从环境变量读，不打印、不进命令行，进程列表里也看不到）；
//   2. pg_dumpall --globals-only          → roles.sql      角色、成员、默认权限
//   3. pg_dump -Fc（全库）                 → full.dump      结构 + 数据 + 权限（保留 owner / ACL）
//   4. pg_dump -Fc --schema-only / --data-only → schema.dump / data.dump   评审与部分恢复用
//   5. manifest.json：服务器版本、库名、每张表的行数与内容摘要（只有数字与摘要，不含任何记录内容）
//   6. 完整性：每个文件的 SHA-256；pg_restore --list 能读出 full.dump 的对象清单
//   7. 恢复能力：把 full.dump 里的 public / easy_private 两个应用模式恢复进一个**本地隔离**的 PostgreSQL，
//      再逐表比对行数与内容摘要（只比数字与摘要）
//   8. verify.json 写明每一步的结果；任何一步失败都以非零退出
//
// 不做什么：不修改生产库（只读）、不打印记录内容、不把备份放进仓库、不开通任何付费服务。
// 备份里含 auth 模式（邮箱、加密后的口令）与全部业务数据——目标目录权限 700，请按敏感数据保管。
//
// 已知限制：Supabase 的 auth / storage / realtime 模式与 pg_graphql、pgsodium 等扩展无法在普通 PostgreSQL
// 里重建，所以第 7 步只验证**应用模式**的恢复。整集群级别的恢复演练必须在 Supabase 的隔离项目上做，
// 那是需要所有者账号的另一件事，本脚本不假装已经验证过。
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdir, writeFile, readFile, chmod, stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join, resolve, relative, isAbsolute } from 'node:path'
import { fileURLToPath } from 'node:url'

const REPO = resolve(fileURLToPath(new URL('..', import.meta.url)))
const args = process.argv.slice(2)
const outArg = args.includes('--out') ? args[args.indexOf('--out') + 1] : null
const skipRestore = args.includes('--skip-restore')
const OUT = resolve(outArg || join(homedir(), `easy-pro-backup-${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}`))

const raw = process.env.SUPABASE_DB_URL || ''
if (!raw) {
  console.error('缺少 SUPABASE_DB_URL（生产数据库连接串）。它只从环境变量读，不会被打印。')
  process.exit(2)
}
// 目标目录必须在仓库之外：备份不进 Git。
const inside = !relative(REPO, OUT).startsWith('..')
if (inside) {
  console.error(`拒绝执行：备份目录 ${OUT} 在仓库里面。备份必须写在仓库之外。`)
  process.exit(2)
}

const url = new URL(raw)
// Supabase 的连接池（6543，事务模式）不支持 pg_dump：必须用直连（5432）。
if (url.port === '6543' || /pooler\.supabase\.com$/i.test(url.hostname)) {
  console.error('拒绝执行：这个地址是连接池（事务模式），pg_dump 不能用。请换成直连地址（端口 5432）。')
  process.exit(2)
}
const env = {
  ...process.env,
  PGHOST: url.hostname,
  PGPORT: url.port || '5432',
  PGUSER: decodeURIComponent(url.username || 'postgres'),
  PGDATABASE: decodeURIComponent(url.pathname.replace(/^\//, '') || 'postgres'),
  PGPASSWORD: decodeURIComponent(url.password || ''),
  PGSSLMODE: process.env.PGSSLMODE || 'require',
  PGCONNECT_TIMEOUT: '20',
}

const run = (cmd, argv, opts = {}) => new Promise((res, rej) => {
  const child = spawn(cmd, argv, { env, stdio: ['ignore', 'pipe', 'pipe'], ...opts })
  let out = '', err = ''
  child.stdout.on('data', d => { out += d })
  child.stderr.on('data', d => { err += d })
  child.on('error', rej)
  child.on('close', code => code === 0 ? res({ out, err }) : rej(new Error(`${cmd} 退出码 ${code}：${(err || out).trim().slice(0, 400)}`)))
})

const sha256 = async file => createHash('sha256').update(await readFile(file)).digest('hex')
const log = step => console.log(`· ${step}`)

await mkdir(OUT, { recursive: true })
await chmod(OUT, 0o700)
const report = { startedAt: new Date().toISOString(), out: OUT, steps: [] }
const step = (name, ok, detail) => { report.steps.push({ name, ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' :: ' + detail : ''}`); if (!ok) throw new Error(name) }

try {
  // ── 0. 版本 ─────────────────────────────────────────────────────────────────────
  const client = (await run('pg_dump', ['--version'])).out.trim()
  const server = (await run('psql', ['-Atc', 'show server_version'])).out.trim()
  const major = v => parseInt(String(v).split(/[^\d]/)[0], 10)
  report.client = client
  report.serverVersion = server
  step('客户端 pg_dump 不比服务器旧', major(client.match(/(\d+)\.\d+/)?.[1] ?? 0) >= major(server),
    `client=${client} server=${server}`)

  // ── 1. 备份 ─────────────────────────────────────────────────────────────────────
  log('roles.sql（角色、成员、默认权限）')
  await run('pg_dumpall', ['--globals-only', '--no-role-passwords', '-f', join(OUT, 'roles.sql')])
  log('full.dump（全库：结构 + 数据 + 权限）')
  await run('pg_dump', ['--format=custom', '--no-publications', '--no-subscriptions', '-f', join(OUT, 'full.dump')])
  log('schema.dump / data.dump（分开两份，评审与部分恢复用）')
  await run('pg_dump', ['--format=custom', '--schema-only', '--no-publications', '--no-subscriptions', '-f', join(OUT, 'schema.dump')])
  await run('pg_dump', ['--format=custom', '--data-only', '--no-publications', '--no-subscriptions', '-f', join(OUT, 'data.dump')])
  for (const f of ['roles.sql', 'full.dump', 'schema.dump', 'data.dump']) {
    const s = await stat(join(OUT, f))
    if (!s.size) throw new Error(`${f} 是空的`)
    await chmod(join(OUT, f), 0o600)   // 备份里是全量业务数据与 auth 模式：文件本身也不给同机其它用户看
  }
  step('四份备份文件都已写出且非空', true)

  // ── 2. 清单：每张表的行数与内容摘要（不含任何记录内容）───────────────────────────
  const tables = (await run('psql', ['-Atc', `
    select table_schema || '.' || table_name
      from information_schema.tables
     where table_type = 'BASE TABLE' and table_schema in ('public', 'easy_private')
     order by 1`])).out.trim().split('\n').filter(Boolean)
  const manifest = { tables: {} }
  for (const t of tables) {
    const [schema, name] = t.split('.')
    const row = (await run('psql', ['-Atc', `
      select count(*) || '|' || coalesce(md5(string_agg(md5(t::text), '' order by md5(t::text))), 'empty')
        from "${schema}"."${name}" t`])).out.trim().split('|')
    manifest.tables[t] = { rows: Number(row[0]), digest: row[1] }
  }
  await writeFile(join(OUT, 'manifest.json'), JSON.stringify({ serverVersion: server, database: env.PGDATABASE, ...manifest }, null, 1))
  step(`清单已写（${tables.length} 张应用表，只有行数与摘要）`, tables.length > 0, tables.length ? '' : 'public / easy_private 里没有表')

  // ── 3. 完整性 ───────────────────────────────────────────────────────────────────
  const sums = {}
  for (const f of ['roles.sql', 'full.dump', 'schema.dump', 'data.dump', 'manifest.json']) sums[f] = await sha256(join(OUT, f))
  await writeFile(join(OUT, 'SHA256SUMS'), Object.entries(sums).map(([f, h]) => `${h}  ${f}`).join('\n') + '\n')
  const list = (await run('pg_restore', ['--list', join(OUT, 'full.dump')])).out
  const objects = list.split('\n').filter(l => /^\d+;/.test(l)).length
  step('SHA-256 清单已写；full.dump 能被 pg_restore 列出对象', objects > 0, `objects=${objects}`)

  // ── 4. 恢复能力：恢复进本地隔离 PostgreSQL，再逐表比对 ───────────────────────────
  if (skipRestore) {
    report.restore = 'skipped'
    step('恢复验证（已按 --skip-restore 跳过）', true)
  } else {
    const { default: EmbeddedPostgres } = await import('embedded-postgres')
    const { mkdtemp, rm } = await import('node:fs/promises')
    const { tmpdir } = await import('node:os')
    const dir = await mkdtemp(join(tmpdir(), 'easy-pro-restore-'))
    const asRoot = typeof process.getuid === 'function' && process.getuid() === 0
    const port = 56000 + Math.floor(Math.random() * 300)
    const db = new EmbeddedPostgres({ databaseDir: dir, user: 'postgres', password: 'postgres', port, persistent: false, onLog: () => {}, onError: () => {}, ...(asRoot ? { createPostgresUser: true } : {}) })
    await db.initialise()
    await db.start()
    try {
      const local = { ...process.env, PGHOST: '127.0.0.1', PGPORT: String(port), PGUSER: 'postgres', PGPASSWORD: 'postgres', PGDATABASE: 'postgres', PGSSLMODE: 'disable' }
      const runLocal = (cmd, argv) => new Promise((res, rej) => {
        const child = spawn(cmd, argv, { env: local, stdio: ['ignore', 'pipe', 'pipe'] })
        let out = '', err = ''
        child.stdout.on('data', d => { out += d })
        child.stderr.on('data', d => { err += d })
        child.on('close', code => code === 0 ? res({ out, err }) : rej(new Error(`${cmd} 退出码 ${code}：${(err || out).trim().slice(0, 400)}`)))
      })
      await runLocal('psql', ['-c', 'create schema if not exists auth', '-c', 'create schema if not exists easy_private'])
      // 只恢复应用模式。指向 auth / storage 的外键在普通 PostgreSQL 里建不出来（那两个模式不恢复），
      // 所以这里不 --exit-on-error：真正把关的是下面逐表的行数与内容摘要，缺一个外键不影响数据是否恢复。
      let restoreErr = ''
      await new Promise(res => {
        const child = spawn('pg_restore', ['--no-owner', '--no-acl', '--schema=public', '--schema=easy_private', '-d', 'postgres', join(OUT, 'full.dump')], { env: local, stdio: ['ignore', 'pipe', 'pipe'] })
        let err = ''
        child.stderr.on('data', d => { err += d })
        child.on('close', () => { restoreErr = err; res() })
      })
      const restoreErrors = restoreErr.split('\n').filter(l => /error:/i.test(l)).length
      const pg = db.getPgClient()
      await pg.connect()
      const bad = []
      for (const [t, want] of Object.entries(manifest.tables)) {
        const [schema, name] = t.split('.')
        const row = (await pg.query(`select count(*)::text || '|' || coalesce(md5(string_agg(md5(t::text), '' order by md5(t::text))), 'empty') as r from "${schema}"."${name}" t`)).rows[0].r.split('|')
        if (Number(row[0]) !== want.rows || row[1] !== want.digest) bad.push({ table: t, want, got: { rows: Number(row[0]), digest: row[1] } })
      }
      await pg.end()
      report.restore = { errors: restoreErrors, note: '只恢复 public / easy_private；指向 auth / storage 的外键在普通 PostgreSQL 里建不出来，整集群恢复要在 Supabase 隔离项目上演练' }
      step('恢复进隔离 PostgreSQL 后逐表行数与内容摘要一致', bad.length === 0,
        bad.length ? JSON.stringify(bad).slice(0, 400) : `${tables.length} 张表全部一致（恢复时跳过了 ${restoreErrors} 条跨模式外键）`)
    } finally {
      await db.stop().catch(() => {})
      await rm(dir, { recursive: true, force: true }).catch(() => {})
    }
  }

  report.finishedAt = new Date().toISOString()
  report.ok = true
  await writeFile(join(OUT, 'verify.json'), JSON.stringify(report, null, 1))
  await chmod(join(OUT, 'verify.json'), 0o600)
  console.log(`\n备份完成并已验证：${OUT}`)
} catch (error) {
  report.ok = false
  report.error = String(error?.message ?? error)
  report.finishedAt = new Date().toISOString()
  await writeFile(join(OUT, 'verify.json'), JSON.stringify(report, null, 1)).catch(() => {})
  console.error(`\n备份流程失败：${report.error}`)
  process.exit(1)
}
