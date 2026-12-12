// 独立验收测试：登录页在输入密码之前先问服务器能不能登录。
// 需求：服务器未开通邮箱密码登录（手机号账户走邮箱通道）时，页面必须直接说明并保留"在本机使用"，
// 不得让人填完密码才看到英文报错。
// 运行：node tests/audit/account-config.browser.mjs（由 ops/test-e2e.sh 调用）
import {chromium} from 'playwright';
import {spawn} from 'node:child_process';

const PORT = 8797;
const ORIGIN = `http://127.0.0.1:${PORT}`;
const server = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1', '--directory', 'dist'], {stdio: 'ignore'});
for (let i = 0; i < 60; i++) { try { if ((await fetch(ORIGIN + '/')).ok) break; } catch {} await new Promise(r => setTimeout(r, 200)); }
const browser = await chromium.launch({headless: true}).catch(error => { server.kill(); throw error; });
let failed = 0;
const check = (name, ok, detail = '') => { console.log((ok ? 'PASS  ' : 'FAIL  ') + name + (ok ? '' : ' :: ' + detail)); if (!ok) failed++; };

const seed = () => {
  if (localStorage.getItem('gym-map-training-v1')) return;
  localStorage.setItem('gym-map-training-v1', JSON.stringify({
    profiles: [{id: 'self', name: '我'}], movements: [], sets: [], activities: [], sports: [], bodyStats: [], plans: [], correctionBackups: [],
  }));
  localStorage.setItem('gym-map-selected-trainee', 'self');
};

async function open(settings) {
  const context = await browser.newContext({viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true, serviceWorkers: 'block'});
  // Never reach the live service: the settings answer is the only thing this test controls.
  await context.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin === ORIGIN) return route.continue();
    if (url.pathname.endsWith('/auth/v1/settings')) return route.fulfill({json: settings});
    if (url.pathname.endsWith('/rpc/gym_pull')) return route.fulfill({json: {items: [], server_seq: 0}});
    if (url.pathname.endsWith('/rpc/gym_push')) return route.fulfill({json: {ok: true}});
    return route.abort();
  });
  await context.addInitScript(seed);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(ORIGIN + '/');
  await page.locator('#easy-login-dialog').waitFor({state: 'visible', timeout: 20000});
  await page.waitForFunction(() => !!window.EasyAccountConfig, {}, {timeout: 15000}).catch(() => {});
  return {context, page, errors};
}

try {
  // 1. The live configuration: the email provider (the channel phone accounts need) switched off.
  {
    const {context, page, errors} = await open({external: {phone: false, email: false}, disable_signup: false, phone_autoconfirm: false});
    const status = (await page.locator('#easy-login-status').textContent()) ?? '';
    check('未开通邮箱密码登录时，登录页直接说明原因', /启用 Email 提供方/.test(status), status);
    check('未开通时登录按钮不可用（不再让人白填密码）', await page.locator('#easy-login-submit').isDisabled());
    check('本机模式入口仍然可用', await page.locator('#easy-login-local').isEnabled());
    const config = await page.evaluate(() => ({problem: window.EasyAccountConfig?.problem?.code ?? null, warning: window.EasyAccountConfig?.warning?.code ?? null}));
    check('配置结论可被诊断读取', config.problem === 'EMAIL_LOGIN_DISABLED' && config.warning === null, JSON.stringify(config));
    await page.locator('#easy-login-local').click();
    await page.locator('#view-journal').waitFor({state: 'visible', timeout: 15000});
    check('选择本机使用后应用可用', await page.locator('#easy-login-dialog').isHidden());
    check('没有未捕获的页面错误', errors.length === 0, errors.join(' | '));
    await context.close();
  }
  // 2. A ready server: the form stays usable and says nothing. The phone provider is irrelevant now.
  {
    const {context, page, errors} = await open({external: {phone: false, email: true}, disable_signup: true, phone_autoconfirm: false});
    const status = (await page.locator('#easy-login-status').textContent()) ?? '';
    check('服务器就绪时登录按钮可用', await page.locator('#easy-login-submit').isEnabled());
    check('服务器就绪时不显示配置提示', status.trim() === '', status);
    const config = await page.evaluate(() => ({problem: window.EasyAccountConfig?.problem?.code ?? null, warning: window.EasyAccountConfig?.warning?.code ?? null}));
    check('就绪服务器没有配置问题与策略告警', config.problem === null && config.warning === null, JSON.stringify(config));
    check('没有未捕获的页面错误', errors.length === 0, errors.join(' | '));
    await context.close();
  }
  // 3. Email sign-in on, but public sign-up still open: a policy warning, never a block.
  {
    const {context, page} = await open({external: {phone: false, email: true}, disable_signup: false, phone_autoconfirm: false});
    check('公开注册只告警，不阻断登录', await page.locator('#easy-login-submit').isEnabled());
    const warning = await page.evaluate(() => window.EasyAccountConfig?.warning?.code ?? null);
    check('公开注册被记录为策略告警', warning === 'PUBLIC_SIGNUP_OPEN', String(warning));
    await context.close();
  }
} finally {
  await browser.close();
  server.kill();
}

if (failed) { console.error(`${failed} account configuration check(s) failed`); process.exit(1); }
console.log('all account configuration checks passed');
