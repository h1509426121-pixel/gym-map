// 独立验收测试（Qoder 审计）：账户模式下选择"在本机使用"后，应用必须仍然可用。
// 需求：本机模式是用户明确选择的产品路径，选择后本机既有记录必须可见，且必须能继续记录。
// 运行：node tests/audit/local-mode-usable.browser.mjs
//
// 该用例不在 ops/preflight.sh 与 CI 收集范围内；缺陷修复前预期失败。
import {chromium} from 'playwright';
import {spawn} from 'node:child_process';

const PORT = 8796;
const ORIGIN = `http://127.0.0.1:${PORT}`;
const server = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1', '--directory', 'dist'], {stdio: 'ignore'});
const browser = await chromium.launch({headless: true}).catch(error => { server.kill(); throw error; });
let failed = 0;
const check = (name, ok, detail = '') => { console.log((ok ? 'PASS  ' : 'FAIL  ') + name + (ok ? '' : ' :: ' + detail)); if (!ok) failed++; };

const seed = () => {
  if (localStorage.getItem('gym-map-training-v1')) return;
  localStorage.setItem('gym-map-training-v1', JSON.stringify({
    profiles: [{id: 'self', name: '我'}, {id: 'fixture-a', name: '测试甲', planTemplate: 'he'}],
    movements: [], sets: [], activities: [], sports: [], bodyStats: [], plans: [], correctionBackups: [],
  }));
  localStorage.setItem('gym-map-selected-trainee', 'fixture-a');
};

async function scenario(query, chooseLocal) {
  const context = await browser.newContext({viewport: {width: 390, height: 844}});
  await context.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin === ORIGIN) return route.continue();
    if (url.pathname.includes('/auth/v1/token')) return route.fulfill({status: 400, json: {error: 'invalid_grant'}});
    if (url.pathname.includes('/rest/v1/rpc/')) return route.fulfill({status: 401, json: {message: 'no session'}});
    return route.abort();
  });
  await context.addInitScript(seed);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(`${ORIGIN}/${query}`);
  await page.locator('#view-journal').waitFor({state: 'visible', timeout: 15000});
  if (chooseLocal) {
    await page.locator('#easy-login-dialog').waitFor({state: 'visible', timeout: 15000});
    await page.locator('#easy-login-local').click();
    await page.waitForTimeout(600);
  }
  const label = chooseLocal ? '账户模式·本机使用' : '旧版本机模式';
  const state = await page.evaluate(() => ({
    owner: window.EasyAccountScope?.owner ?? null,
    enabled: Boolean(window.EasyAccountScope?.enabled),
    pickerDisabled: document.getElementById('journal-open-picker')?.disabled === true,
    trainee: document.getElementById('easy-person-avatar')?.textContent.trim() || '',
    lockedHint: [...document.querySelectorAll('#journal *')]
      .filter(node => node.children.length === 0 && node.getBoundingClientRect().height > 0)
      .map(node => node.textContent.trim())
      .find(text => /请先添加训练人|请先登录/.test(text)) || '',
  }));
  check(`${label}：本机既有训练人仍然可见`, state.trainee.length > 0 && !state.lockedHint, JSON.stringify(state));
  check(`${label}：可以打开动作选择`, !state.pickerDisabled, JSON.stringify(state));

  let feedback = '';
  let sets = 0;
  if (!state.pickerDisabled) {
    await page.locator('#journal-open-picker').click();
    await page.locator('#journal-movement-search').fill('平板杠铃卧推');
    await page.locator('#journal-picker-list button[data-movement-id]').first().click();
    await page.locator('#journal-set-form').waitFor({state: 'visible', timeout: 8000});
    if (await page.locator('#journal-weight').isEnabled()) await page.locator('#journal-weight').fill('25');
    await page.locator('#journal-save-set').click();
    await page.waitForTimeout(1500);
    feedback = await page.locator('#journal-feedback').textContent();
    sets = await page.evaluate(() => {
      const scoped = Object.keys(localStorage).find(key => key.endsWith('gym-map-training-v1'));
      try { return JSON.parse(localStorage.getItem(scoped)).sets.length; } catch { return -1; }
    });
  }
  check(`${label}：可以新增一条训练记录`, sets === 1 && /已记录/.test(feedback || ''), `sets=${sets} feedback=${feedback}`);
  check(`${label}：没有未捕获的页面错误`, errors.length === 0, errors.join(' | '));
  await context.close();
}

try {
  for (let i = 0; i < 40; i++) {
    try { if ((await fetch(`${ORIGIN}/`)).ok) break; } catch {}
    await new Promise(resolve => setTimeout(resolve, 200));
  }
  await scenario('?epaccount=0', false);
  await scenario('?epaccount=1', true);
} finally {
  await browser.close();
  server.kill();
}
console.log(failed ? `\n${failed} check(s) failed` : '\nall local-mode checks passed');
if (failed) process.exitCode = 1;
