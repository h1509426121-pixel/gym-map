import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chromium } from 'playwright';

const port = 8793;
const origin = `http://127.0.0.1:${port}`;
const ownerA = 'aaaaaaaa-0000-4000-8000-00000000000a';
const ownerB = 'bbbbbbbb-0000-4000-8000-00000000000b';
const cacheKey = 'easypro_health_cloud_cache_v1';
const server = spawn('python3', ['-m', 'http.server', String(port), '--bind', '127.0.0.1', '--directory', 'dist'], { stdio: 'ignore' });
let browser;

try {
  for (let i = 0; i < 25; i++) {
    try { if ((await fetch(origin)).ok) break; } catch {}
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  const legacy = [];
  await context.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin === origin) return route.continue();
    if (url.pathname.endsWith('/rpc/health_read')) legacy.push(url.pathname);
    return route.abort();
  });
  await context.addInitScript(({ cache }) => {
    let owner = sessionStorage.getItem('fixture-owner'), epoch = 0;
    let online = sessionStorage.getItem('fixture-offline') !== '1';
    const scopes = new Set(), listeners = new Set(), readings = [];
    Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => online });
    const scope = { enabled: true, get owner() { return owner; }, key: key => key, onChange: cb => scopes.add(cb) };
    Object.defineProperty(window, 'EasyAccountScope', { configurable: true, value: scope });
    if (!localStorage.getItem('gym-map-training-v1')) {
      localStorage.setItem('gym-map-training-v1', JSON.stringify({
        profiles: [{ id: 'self', name: '测试账户' }, { id: 'health-fixture', name: '测试训练人' }],
        movements: [], sets: [], activities: [], sports: [], bodyStats: [], plans: [], correctionBackups: [],
      }));
      localStorage.setItem('gym-map-selected-trainee', 'health-fixture');
      localStorage.setItem('gym-map-measurements-migrated-v1', '1');
    }
    const access = {
      current: () => ({ owner, epoch, state: owner ? 'authenticated' : 'anonymous' }),
      onChange: cb => listeners.add(cb),
      readHealth: params => new Promise(resolve => readings.push({ owner, params, resolve })),
    };
    if (owner) window.EasyAccountAccess = access;
    localStorage.setItem('easypro_health_owner_v1', 'self');
    localStorage.setItem('easypro_health_sync_code_v1', 'obsolete-fixture-password-no-real-data');
    localStorage.setItem(cache, JSON.stringify({ owner: 'self', body: [{ weight: 91 }], daily: [] }));
    window.fixtureHealth = {
      readings,
      setOwner(next) {
        window.EasyAccountAccess = access;
        owner = next;
        epoch++;
        if (next) sessionStorage.setItem('fixture-owner', next);
        else sessionStorage.removeItem('fixture-owner');
        for (const callback of scopes) callback(next, epoch);
        for (const callback of listeners) callback(access.current());
      },
      setOnline(value) {
        online = value;
        sessionStorage.setItem('fixture-offline', value ? '0' : '1');
        window.dispatchEvent(new Event(value ? 'online' : 'offline'));
      },
      reply(index, weight, responseOwner = readings[index].owner) {
        readings[index].resolve({
          ok: true, owner_id: responseOwner,
          body_measurements: [{ measured_at: new Date().toISOString(), weight_kg: weight, fat_mass_kg: 11.5 }],
          daily_summaries: [],
        });
      },
    };
  }, { cache: cacheKey });
  const page = await context.newPage();
  const failures = [];
  page.on('pageerror', error => failures.push(error.message));
  const el = id => page.locator('#' + id);
  const waitForReads = count => page.waitForFunction(n => window.fixtureHealth.readings.length === n, count);
  const switchAccount = owner => page.evaluate(id => window.fixtureHealth.setOwner(id), owner);
  const setOnline = online => page.evaluate(value => window.fixtureHealth.setOnline(value), online);
  const reply = (index, weight, owner) => page.evaluate(([i, w, id]) => window.fixtureHealth.reply(i, w, id), [index, weight, owner]);
  await page.goto(origin);
  await el('view-data').click();
  await el('ep-body-summary').waitFor({ state: 'visible' });
  assert.equal(await el('measure-device-bind-form').count(), 0);
  assert.equal(await el('measure-device-unbind').count(), 0);
  assert.doesNotMatch(await el('ep-body-metrics').textContent(), /\b91\b/);
  await waitForReads(0);

  await switchAccount(ownerA);
  await waitForReads(1);
  assert.deepEqual(await page.evaluate(() => Object.keys(window.fixtureHealth.readings[0].params).sort()), ['p_from', 'p_limit', 'p_to']);
  await reply(0, 64);
  await el('ep-body-metrics').getByText('64 kg').waitFor();
  assert.equal(await el('measure-device-muscle').textContent(), '11.5');
  await setOnline(false);
  assert.equal(await el('measure-device-badge').textContent(), '离线缓存');
  await page.reload();
  await el('view-data').click();
  await el('ep-body-metrics').getByText('64 kg').waitFor();
  await waitForReads(0);

  await setOnline(true);
  await waitForReads(1);
  await switchAccount(ownerB);
  await waitForReads(2);
  await reply(0, 99);
  assert.doesNotMatch(await el('ep-body-metrics').textContent(), /\b(?:64|99)\b/);
  assert.equal(await el('measure-device-refresh').isDisabled(), true, 'old request cannot finish the new refresh');
  await reply(1, 79);
  await el('ep-body-metrics').getByText('79 kg').waitFor();
  assert.equal(await page.evaluate(key => JSON.parse(localStorage.getItem(key)).body[0].weight, `${cacheKey}:${ownerA}`), 64);

  await el('ep-body-open').click();
  await el('measure-mode-manual').click();
  await el('measure-weight').fill('83');
  await el('measure-form').getByRole('button', { name: '保存', exact: true }).click();
  await el('measure-list').getByText('体重 83 kg').waitFor({ state: 'attached' });
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('gym-map-training-v1')).bodyStats.some(row => row.weight === 83)), true);

  await page.clock.install();
  await setOnline(true);
  await waitForReads(3);
  await page.clock.fastForward(15100);
  await page.waitForFunction(() => /刷新失败/.test(document.getElementById('measure-device-feedback').textContent));
  assert.equal(await el('measure-device-weight').textContent(), '79');
  assert.equal(await el('measure-device-refresh').isDisabled(), false);
  await reply(2, 88);
  assert.equal(await el('measure-device-weight').textContent(), '79');

  await setOnline(true);
  await waitForReads(4);
  await reply(3, 88, ownerA);
  assert.equal(await el('measure-device-weight').textContent(), '79');
  await switchAccount(null);
  assert.equal(await el('measure-device-weight').textContent(), '—');
  assert.equal(await page.evaluate(key => localStorage.getItem(key), `${cacheKey}:${ownerB}`), null);
  assert.deepEqual(legacy, []);
  assert.deepEqual(failures, []);
  console.log('Account health: login, UUID cache restore, switch, stale/foreign/timeout responses, logout and manual records passed.');
} finally {
  await browser?.close();
  server.kill();
}
