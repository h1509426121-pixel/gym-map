// 独立验收测试（Qoder 审计）：只覆盖当前仓库没有任何测试的重要功能。
// 运行：node --test tests/audit/final-requirements.test.mjs（目录形式在 Node 下会报 MODULE_NOT_FOUND）
//
// 这些用例按"最终需求"编写，不是按当前实现编写。因此在缺陷修复前它们会失败，
// 失败即证据。它们位于 tests/audit/，不在 ops/preflight.sh 的 tests/*.test.mjs 范围内，
// 不会改变其他 AI 的迭代门禁，也不会被 CI 收集。
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath, pathToFileURL} from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const read = relative => readFileSync(root + relative, 'utf8');

test('底部导航最终方案：三个入口，顺序与文案为 恢复 → 训练 → 数据', () => {
  for (const file of ['src/index.html', 'dist/index.html']) {
    const html = read(file);
    const nav = /<nav class="view-switch"[\s\S]*?<\/nav>/.exec(html);
    assert.ok(nav, `${file} 缺少底部导航`);
    const ids = [...nav[0].matchAll(/<button id="([^"]+)"/g)].map(m => m[1]);
    const labels = [...nav[0].matchAll(/<span>([^<]+)<\/span>/g)].map(m => m[1]);
    assert.deepEqual(ids, ['view-recovery', 'view-journal', 'view-data'], `${file} 入口顺序`);
    assert.deepEqual(labels, ['恢复', '训练', '数据'], `${file} 入口文案`);
  }
});

test('账户切换失败后不得保留旧账户的可恢复会话', async () => {
  const {createAccountSession} = await import(pathToFileURL(root + 'src/account/boot.mjs').href);
  const A = 'aaaaaaaa-0000-4000-8000-000000000001';
  const B = 'bbbbbbbb-0000-4000-8000-000000000002';
  let persisted = null;
  let logoutCalls = 0;
  const service = {
    async restore() { return persisted; },
    async login(phone, password) {
      if (phone === 'A' && password === 'ok') { persisted = {user_id: A}; return persisted; }
      if (phone === 'B' && password === 'ok') { persisted = {user_id: B}; return persisted; }
      throw new Error('手机号或密码不正确');
    },
    async logout() { logoutCalls++; persisted = null; },
  };
  const storage = {getItem() { return null; }, setItem() {}, removeItem() {}};
  const session = createAccountSession({service, storage, registry: {}, createScope: ({owner}) => ({owner, freeze() {}}), prefix: 'audit:'});

  await session.login('A', 'ok');
  await assert.rejects(session.switchTo({phone: 'B', password: 'wrong'}), /手机号或密码不正确/);
  assert.equal(session.state, 'anonymous', '失败的切换必须关闭私有视图');

  const restored = await session.restore();
  assert.ok(
    logoutCalls > 0 || restored.account?.user_id !== A,
    '切换失败后设备仍保留旧账户会话：刷新会静默回到旧账户（账户串号）。必须清除持久会话或使 restore 不再返回旧账户。',
  );
});

test('选择"在本机使用"后账户作用域必须关闭，应用不得进入锁定空态', () => {
  const scopeSource = read('src/account-scope.js');
  const entrySource = read('src/account-entry.js');
  const store = new Map([['easy-pro-account-opt-in', '1'], ['easy-pro-account-local-mode', '1']]);
  const localStorage = {
    getItem: key => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: key => store.delete(key),
  };
  const window = {};
  new Function('window', 'localStorage', 'location', scopeSource)(window, localStorage, {search: ''});

  assert.ok(entrySource.includes('easy-pro-account-local-mode'), '本机模式入口必须写入本机模式标志');
  assert.ok(
    scopeSource.includes('easy-pro-account-local-mode'),
    'account-scope.js 不读取本机模式标志：选择"在本机使用"后作用域仍为启用且无 owner，应用锁定为空白。',
  );
  assert.equal(window.EasyAccountScope.enabled, false, '本机模式下账户作用域必须关闭');
});

test('恢复页必须提供 recovery-ui.js 所绑定的性别与正/背面控件', () => {
  const html = read('src/index.html');
  const ui = read('src/recovery-ui.js');
  for (const attribute of ['data-recovery-gender', 'data-recovery-side']) {
    assert.ok(ui.includes(`[${attribute}]`), `recovery-ui.js 未使用 ${attribute}`);
    assert.ok(html.includes(attribute), `src/index.html 缺少 ${attribute} 控件：用户无法切换`);
  }
});

test('登录页必须跟随视口变量，键盘弹起时不被遮挡', () => {
  const rule = /dialog\.easy-login\{[^}]*\}/.exec(read('src/styles/account.css'));
  assert.ok(rule, '未找到登录页容器样式');
  assert.ok(
    /height:\s*var\(--ep-viewport-height/.test(rule[0]),
    '登录页使用固定 100dvh，未使用视口变量：键盘弹起时登录页不会被收缩',
  );
});

test('健康写入隔离测试必须验证与生产提案一致的契约，并且不依赖仓库外文件', () => {
  const isolated = read('tests/isolated/health-write.db.mjs');
  const sql = read('scripts/sql/easy_v2_health.sql');
  const ingest = /create or replace function (public\.[a-z0-9_]+)\(p_body jsonb/.exec(sql);
  assert.ok(ingest, 'SQL 提案中未找到健康写入函数');
  assert.ok(isolated.includes(ingest[1]), `隔离测试未覆盖 ${ingest[1]}，验证的是另一套契约`);
  const conflict = /on conflict\(([^)]*)\) do update/.exec(sql);
  assert.ok(conflict, 'SQL 提案中未找到冲突键');
  assert.ok(
    isolated.includes(`on conflict(${conflict[1]})`),
    `隔离测试的冲突键与提案不一致（提案：${conflict[1]}）`,
  );
  assert.ok(
    !/process\.env\.HEALTH_JSON/.test(isolated),
    '隔离测试依赖仓库外的 HEALTH_JSON 数据文件，当前无法运行',
  );
});

test('账户缓存损坏必须可恢复，登出必须清理该账户缓存', () => {
  const production = ['src/journal.js', 'src/account-entry.js', 'src/account/boot.mjs', 'src/app-settings.js']
    .map(read)
    .join('\n');
  assert.ok(
    production.includes('clearForLogout'),
    '生产代码从未调用 clearForLogout：登出后账户缓存仍留在本机',
  );
  assert.ok(
    production.includes('CACHE_UNREADABLE'),
    '生产代码没有处理 CACHE_UNREADABLE：缓存损坏后该账户在本机无法再同步',
  );
});

test('账户同步必须迁移旧身体记录', () => {
  const journal = read('src/journal.js');
  const start = journal.indexOf('async function performAccountSync()');
  assert.ok(start > 0, '未找到账户同步函数');
  const rest = journal.slice(start + 1);
  const end = rest.search(/\n    (async )?function /);
  const body = rest.slice(0, end < 0 ? rest.length : end);
  assert.ok(
    /backfillLegacyMeasurements|measurementsMigratedKey/.test(body),
    '账户同步路径不迁移旧身体记录：旧设备记录不会进入账户，历史数据迁移不完整',
  );
});
