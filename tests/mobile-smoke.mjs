import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
const server=spawn('python3',['-m','http.server','8765','--bind','127.0.0.1','--directory','dist'],{stdio:'ignore'});
let browser;
try{
 for(let i=0;i<30;i++){try{if((await fetch('http://127.0.0.1:8765/')).ok)break;}catch{}await new Promise(r=>setTimeout(r,200));}
 browser=await chromium.launch({headless:true});
 const context=await browser.newContext({viewport:{width:360,height:800},isMobile:true,deviceScaleFactor:2,hasTouch:true,serviceWorkers:'block'});
 // Never access the live data service. All network requests outside the fixture origin are blocked.
 await context.route('**/*',route=>{
  const url=new URL(route.request().url());
  if(url.origin==='http://127.0.0.1:8765')return route.continue();
  if(url.pathname.endsWith('/rpc/gym_pull'))return route.fulfill({json:{items:[],server_seq:0}});
  if(url.pathname.endsWith('/rpc/gym_push'))return route.fulfill({json:{ok:true}});
  return route.abort();
 });
 await context.addInitScript(()=>{
  if(localStorage.getItem('gym-map-training-v1'))return;
  localStorage.setItem('gym-map-training-v1',JSON.stringify({profiles:[{id:'self',name:'我'},{id:'fixture-a',name:'测试甲',planTemplate:'he'},{id:'fixture-b',name:'测试乙',planTemplate:'yu'}],movements:[],sets:[],activities:[],sports:[],bodyStats:[],plans:[],correctionBackups:[]}));
  localStorage.setItem('gym-map-selected-trainee','fixture-a');
  localStorage.setItem('gym-map-sync-connected-v1','1');
  localStorage.setItem('gym-map-measurements-migrated-v1','1');
 });
 const page=await context.newPage();
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('http://127.0.0.1:8765/');
 const el=id=>page.locator('#'+id);
 await el('view-journal').waitFor({state:'visible'});
 await page.locator('#journal-profile button[data-profile-id="fixture-a"]').waitFor({state:'visible'});
 assert.equal(await el('view-journal').getAttribute('aria-pressed'),'true');
 assert.equal(await page.locator('h1').textContent(),'Easy Pro');
 assert.equal(await page.locator('html').getAttribute('data-theme'),'light');
 assert.equal(await page.locator('.view-switch button').count(),5);
 await el('journal-open-picker').click();
 await el('journal-movement-search').fill('平板杠铃卧推');
 await page.locator('#journal-picker-list button[data-movement-id]').first().click();
 await el('journal-set-form').waitFor({state:'visible'});
 assert.equal(await el('journal-reps').inputValue(),'12');
 if(await el('journal-weight').isEnabled())await el('journal-weight').fill('25');
 await el('journal-save-set').click();
 await page.waitForFunction(()=>JSON.parse(localStorage.getItem('gym-map-training-v1')).sets.length===1);
 await el('journal-rest').waitFor({state:'visible'});
 await page.locator('#journal-profile button[data-profile-id="fixture-b"]').click();
 assert.equal(await el('journal-reps').inputValue(),'12');
 assert.equal(await el('journal-rest').isVisible(),false);
 assert.equal(await el('journal-active-count').textContent(),'已记录 0 组');
 await page.locator('#journal-profile button[data-profile-id="fixture-a"]').click();
 assert.equal(await el('journal-active-count').textContent(),'已记录 1 组');
 await el('journal-reps').fill('9');
 await page.reload();
 await el('journal-set-form').waitFor({state:'visible'});
 assert.equal(await el('journal-reps').inputValue(),'9');
 await el('journal-undo').waitFor({state:'visible'});
 await page.locator('#journal-profile button[data-profile-id="fixture-b"]').click();
 await el('journal-open-picker').click();
 await el('journal-movement-search').fill('高位下拉');
 await page.locator('#journal-picker-list button[data-movement-id]').first().click();
 assert.match(await el('journal-entry-heading').textContent(),/下拉/);
 await page.locator('#journal-profile button[data-profile-id="fixture-a"]').click();
 assert.match(await el('journal-entry-heading').textContent(),/卧推/);
 assert.equal(await el('journal-reps').inputValue(),'9');
 await el('journal-undo').waitFor({state:'visible'});
 await el('view-data').click();
 await el('journal-week-report-content').waitFor({state:'visible'});
 assert.match(await el('journal-week-report-content').textContent(),/1 组/);
 await el('journal-report-range').selectOption('previous');
 assert.match(await el('journal-week-report-content').textContent(),/0 组/);
 await el('journal-report-range').selectOption('custom');
 await el('journal-report-start').fill('2000-01-01');
 await el('journal-report-end').fill('2000-01-02');
 assert.match(await el('journal-week-report-content').textContent(),/0 组/);
 await el('journal-report-range').selectOption('all');
 assert.match(await el('journal-week-report-content').textContent(),/1 组/);
 await el('journal-show-measurements').click();
 await el('journal-measurements').waitFor({state:'visible'});
 await el('view-plan').click();
 await el('journal-plan-panel').waitFor({state:'visible'});
 await el('view-health').click();
 await el('journal-health').waitFor({state:'visible'});
 await el('view-map').click();
 await el('map-panel').waitFor({state:'visible'});
 await el('view-journal').click();
 await el('journal-log').waitFor({state:'visible'});
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true);
 await el('easy-open-settings').click();
 await el('easy-settings-dialog').waitFor({state:'visible'});
 await el('easy-theme').selectOption('dark');
 assert.equal(await page.locator('html').getAttribute('data-theme'),'dark');
 await el('easy-theme').selectOption('light');
 await el('easy-rest-duration').selectOption('0');
 assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('easy-pro-convenience-v1')).restSeconds),0);
 await el('easy-check-update').click();
 await page.waitForFunction(()=>document.querySelector('#easy-version-status').textContent.includes('当前在线版本'));
 // Non-overwrite recovery, including legacy health and modern tombstone precedence.
 await el('easy-restore-panel').locator('summary').click();
 const bk='gym-map-health-local-v1';
 const healthDay=bk+':day:fixture-a:2020-01-01';
 await page.evaluate(k=>localStorage.setItem(k,JSON.stringify({values:{water:100}})),healthDay);
 const backup={format:'easy-pro-device-backup',version:1,values:{[bk]:JSON.stringify({'fixture-a':{records:{'2020-01-01':{values:{water:999}},'2020-01-02':{values:{water:200}},'2020-01-03':{values:{water:300}}}}}),[bk+':day:fixture-a:2020-01-03']:'null','gym-map-training-v1':JSON.stringify({sets:[{id:'must-not-restore'}],_syncOutbox:{x:{deleted:true}}})}};
 await el('easy-restore-input').fill(JSON.stringify(backup));
 await el('easy-restore-preview').click();
 assert.match(await el('easy-restore-status').textContent(),/健康 1 项/);
 page.once('dialog',d=>d.accept());
 await el('easy-restore-apply').click();
 assert.equal(await page.evaluate(k=>JSON.parse(localStorage.getItem(k)).values.water,healthDay),100);
 assert.equal(await page.evaluate(k=>JSON.parse(localStorage.getItem(k)).values.water,bk+':day:fixture-a:2020-01-02'),200);
 assert.equal(await page.evaluate(k=>localStorage.getItem(k),bk+':day:fixture-a:2020-01-03'),null);
 assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('gym-map-training-v1')).sets.some(s=>s.id==='must-not-restore')),false);
 await el('easy-diagnostic-panel').locator('summary').click();
 await page.waitForFunction(()=>document.querySelector('#easy-diagnostic-report').textContent.includes('数据结构'));
 assert.match(await el('easy-diagnostic-report').textContent(),/待同步操作/);
 assert.ok(!(await el('easy-diagnostic-report').textContent()).includes('fixture-a'));
 await el('easy-close-settings').click();
 await el('journal-rest').waitFor({state:'hidden'});
 // An available update must not reload an unsaved training draft.
 let versionRequests=0;
 await page.route('**/version.json?*',route=>{versionRequests++;return route.fulfill({json:{version:'3.1.1'}});});
 await page.waitForTimeout(1100);
 await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
 await el('easy-update-notice').waitFor({state:'visible'});
 assert.equal(await el('journal-reps').inputValue(),'9');
 assert.equal(await page.locator('meta[name="easy-pro-version"]').getAttribute('content'),'3.1.0');
 assert.ok(versionRequests>0);
 // Present both matching version.json and matching HTML in the simulated rollout.
 const nextHtml=(await (await fetch('http://127.0.0.1:8765/index.html')).text()).replace('name="easy-pro-version" content="3.1.0"','name="easy-pro-version" content="3.1.1"');
 await page.route('**/index.html?_ep=*',route=>route.fulfill({contentType:'text/html',body:nextHtml}));
 await page.route('**/?epv=3.1.1',route=>route.fulfill({contentType:'text/html',body:nextHtml}));
 await el('journal-save-set').click();
 await page.waitForFunction(()=>JSON.parse(localStorage.getItem('gym-map-training-v1')).sets.length===2);
 await page.waitForFunction(()=>document.querySelector('meta[name="easy-pro-version"]').content==='3.1.1',{},{timeout:20000});
 assert.equal(await el('journal-active-count').textContent(),'已记录 2 组');
 assert.match(await el('journal-entry-heading').textContent(),/卧推/);
 assert.equal(await page.locator('#journal-profile button[data-profile-id="fixture-a"]').getAttribute('aria-pressed'),'true');
 assert.deepEqual(errors,[]);
 console.log('Mobile flow passed: boot, recording, default reps, per-user timer and records, week report, body, plan, health, map, navigation and overflow.');
 // Separate no-data context for offline shell verification. External requests are never allowed.
 const offline=await browser.newContext({viewport:{width:360,height:800},serviceWorkers:'allow'});
 await offline.route('**/*',route=>{const u=new URL(route.request().url());if(u.origin==='http://127.0.0.1:8765')return route.continue();if(u.pathname.endsWith('/rpc/gym_pull'))return route.fulfill({json:{items:[],server_seq:0}});return route.abort();});
 const p=await offline.newPage();await p.goto('http://127.0.0.1:8765/');
 await p.waitForFunction(()=>!!navigator.serviceWorker.controller,{},{timeout:30000});
 // Prove cache-first while online by inserting a distinct cached shell and reloading.
 await p.waitForFunction(async()=>{try{const c=await caches.open('easy-pro-recovery-v1');const r=await c.match(new URL('_ep-state',location.href).href);return (await r?.json())?.good==='3.1.0';}catch{return false;}});
 const original=await p.evaluate(async()=>{
   const c=await caches.open('easy-pro-shell-3.1.0'),url=new URL('index.html',location.href).href;
   const response=await c.match(url),html=await response.text();
   await c.put(url,new Response(html.replace('<title>Easy Pro</title>','<title>Easy Pro cached startup</title>'),{headers:{'Content-Type':'text/html'}}));
   return html;
 });
 await p.reload();
 assert.equal(await p.title(),'Easy Pro cached startup');
 // Explicit update with matching version must use network, not the marked cache.
 await p.goto('http://127.0.0.1:8765/?epv=3.1.0');
 assert.equal(await p.title(),'Easy Pro');
 assert.equal(new URL(p.url()).searchParams.has('epv'),false);
 // Mismatching rollout must keep a working old page.
 await p.goto('http://127.0.0.1:8765/?epv=9.9.9');
 assert.equal(await p.locator('meta[name="easy-pro-version"]').getAttribute('content'),'3.1.0');
 await p.goto('http://127.0.0.1:8765/');
 // Simulate a previous stable cache and prove explicit recovery does not clear data.
 await p.evaluate(async()=>{const c=await caches.open('easy-pro-shell-3.0.0'),current=await caches.open('easy-pro-shell-3.1.0'),url=new URL('index.html',location.href).href,html=await (await current.match(url)).text();await c.put(url,new Response(html.replace('name="easy-pro-version" content="3.1.0"','name="easy-pro-version" content="3.0.0"'),{headers:{'Content-Type':'text/html'}}));const m=await caches.open('easy-pro-recovery-v1');await m.put(new URL('_ep-state',location.href).href,new Response(JSON.stringify({good:'3.1.0',previous:'3.0.0',pending:null})));localStorage.setItem('ep-test-sentinel','keep');});
 await p.goto('http://127.0.0.1:8765/?eprecover=1',{waitUntil:'domcontentloaded'});
 assert.equal(await p.locator('meta[name="easy-pro-version"]').getAttribute('content'),'3.0.0');
 assert.equal(await p.evaluate(()=>localStorage.getItem('ep-test-sentinel')),'keep');
 // A second recovery without any usable previous shell enters independent safe mode.
 await p.goto('http://127.0.0.1:8765/?eprecover=3.0.0');
 assert.equal(await p.title(),'Easy Pro 安全模式');
 await p.locator('#backup').click();assert.match(await p.locator('#out').inputValue(),/easy-pro-device-backup/);
 // Repair through explicitly retried verified network release.
 await p.locator('#retry').click();await p.waitForFunction(()=>document.querySelector('meta[name="easy-pro-version"]')?.content==='3.1.0');
 await p.waitForFunction(async()=>{try{const c=await caches.open('easy-pro-recovery-v1');return (await (await c.match(new URL('_ep-state',location.href).href)).json()).good==='3.1.0';}catch{return false;}});
 await offline.setOffline(true);await p.reload();
 assert.equal(await p.locator('#view-journal').getAttribute('aria-pressed'),'true');
 await p.locator('#easy-open-settings').click();
 assert.match(await p.locator('#easy-offline-label').textContent(),/网络离线/);
 console.log('Offline cached shell reload passed.');
}finally{await browser?.close();server.kill();}
