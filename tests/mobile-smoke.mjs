import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdir,mkdtemp,cp,readFile,writeFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {openSettings,openSettingsPage,choosePerson,leaveEntry,expand,selectValue,confirmQuestion,openLegacyNutrition} from './ui-driver.mjs';
import {checkBodyMetrics} from './body-quick-entry.mjs';

import {spawn} from 'node:child_process';
import {createServer} from 'node:http';
const server=spawn('python3',['-m','http.server','8764','--bind','127.0.0.1','--directory','dist'],{stdio:'ignore'});
let browser;
try{
 for(let i=0;i<30;i++){try{if((await fetch('http://127.0.0.1:8764/')).ok)break;}catch{}await new Promise(r=>setTimeout(r,200));}
 const releaseHtml=await (await fetch('http://127.0.0.1:8764/index.html')).text();
 const currentVersion=releaseHtml.match(/<meta name="easy-pro-version" content="([^"]+)"/)?.[1];
 assert.match(currentVersion??'',/^\d+\.\d+\.\d+$/);
 const [major,minor,patch]=currentVersion.split('.').map(Number),nextVersion=`${major}.${minor}.${patch+1}`;
 browser=await chromium.launch({headless:true});
 const context=await browser.newContext({viewport:{width:360,height:800},isMobile:true,deviceScaleFactor:2,hasTouch:true,serviceWorkers:'block'});
 // Never access the live data service. All network requests outside the fixture origin are blocked.
 await context.route('**/*',route=>{
  const url=new URL(route.request().url());
  if(url.origin==='http://127.0.0.1:8764')return route.continue();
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
  // This device already chose local mode, so the first-launch login page stays out of the way.
  localStorage.setItem('easy-pro-account-local-mode','1');
 });
 const page=await context.newPage();
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('http://127.0.0.1:8764/');
 const el=id=>page.locator('#'+id);
 await el('view-journal').waitFor({state:'visible'});
 await el('easy-person-avatar').waitFor({state:'visible'});
 assert.equal(await el('view-journal').getAttribute('aria-pressed'),'true',JSON.stringify({pressed:await el('view-journal').getAttribute('aria-pressed'),errors,body:(await page.locator('body').innerText()).slice(0,1200)}));
 assert.equal(await page.locator('h1').textContent(),'训练');
 assert.equal(await page.locator('html').getAttribute('data-theme'),'light');
 assert.equal(await page.locator('.view-switch button').count(),3);
 assert.equal(await el('easy-open-settings').isVisible(),true);
 assert.equal(await page.locator('#easy-person-menu').count(),0);
 assert.equal(await el('easy-page-subtitle').textContent(),await page.evaluate(()=>{const plans=window.GymPlans,d=plans.localDate();return plans.shortDate(d)+' · '+plans.dayNames[plans.weekdayNumber(d)];}));
 // 3.9: settings is one grouped list; every panel lives on exactly one secondary page.
 await openSettings(page);
 await el('easy-settings-dialog').waitFor({state:'visible'});
 const settingsOverlap=()=>el('easy-settings-scroll').evaluate(s=>{const rows=[...s.querySelectorAll('.ep-row,.ep-info-row,.easy-pref-row,.ep-field-row')].filter(n=>n.getClientRects().length);return rows.some((n,i)=>i&&n.getBoundingClientRect().top<rows[i-1].getBoundingClientRect().bottom-1)});
 assert.equal(await settingsOverlap(),false);
 assert.equal(await el('easy-settings-device-row').isHidden(),true,'no device settings for an unbound profile');
 for(const section of ['account','people','venue','prefs','sync','backup','appearance','about']){
  await el('easy-settings-scroll').locator('[data-settings-open="'+section+'"]').click();
  assert.equal(await page.locator('#easy-settings-dialog [data-settings-page="'+section+'"]').isVisible(),true,section);
  assert.equal(await el('easy-settings-back').isVisible(),true,section);
  assert.equal(await settingsOverlap(),false,section);
  await el('easy-settings-back').click();
  assert.equal(await page.locator('#easy-settings-home').isVisible(),true,section);
 }
 assert.equal(await page.locator('#easy-settings-scroll [data-settings-open="feedback"]').count(),0,'the separate feedback page stays merged');
 assert.equal(await page.locator('#easy-settings-scroll [data-settings-open="privacy"]').count(),0,'the separate privacy page stays merged');
 // 本机模式没有云端：同步页只留本机说明与回收站，不出现云端标题、冲突分组和云端回收站。
 await el('easy-settings-scroll').locator('[data-settings-open="sync"]').click();
 assert.equal(await el('easy-settings-conflict-group').isHidden(),true,'local mode has no conflicts to show');
 assert.equal(await el('easy-cloud-trash-block').isHidden(),true,'local mode has no cloud tombstones');
 assert.equal(await page.locator('#journal-sync h3').isHidden(),true,'local mode must not title the block 云端同步');
 assert.equal(await el('journal-sync-now').isHidden(),true,'local mode has nothing to sync now');
 assert.match(await el('journal-sync-status').textContent(),/本机模式/);
 await el('easy-settings-back').click();
 for(const [section,ids] of [['sync',['easy-trash-panel']],['backup',['easy-snapshot-panel','easy-restore-panel']],['about',['easy-diagnostic-panel']]]){
  await el('easy-settings-scroll').locator('[data-settings-open="'+section+'"]').click();
  for(const id of ids){const detail=el(id);if(await detail.getAttribute('open')===null)await detail.locator('summary').click();}
  assert.equal(await settingsOverlap(),false,section);
  await el('easy-settings-back').click();
 }
 // 我的资料：头像与名字可以改，并且只保存在这台设备。
 await el('easy-profile-open').click();
 await el('easy-settings-page-profile').waitFor({state:'visible'});
 assert.equal(await el('easy-profile-name-input').inputValue(),'测试甲','the card starts from the current person name');
 await el('easy-profile-name-input').fill('   ');
 await el('easy-profile-save').click();
 assert.equal(await el('easy-profile-error').isVisible(),true,'an empty name is refused');
 assert.equal(await el('easy-settings-page-profile').isVisible(),true,'a refused save stays on the page');
 await el('easy-profile-name-input').fill('阿腾阿');
 await el('easy-profile-file').setInputFiles({name:'avatar.png',mimeType:'image/png',buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==','base64')});
 await page.waitForFunction(()=>Boolean(document.querySelector('#easy-profile-preview img')));
 await el('easy-profile-save').click();
 await el('easy-settings-home').waitFor({state:'visible'});
 assert.equal(await el('easy-profile-name').textContent(),'阿腾阿');
 assert.equal(await el('easy-profile-avatar').locator('img').count(),1,'the saved avatar is shown on the card');
 await page.reload();
 await openSettings(page);
 assert.equal(await el('easy-profile-name').textContent(),'阿腾阿','the name survives a reload');
 assert.equal(await el('easy-profile-avatar').locator('img').count(),1,'the avatar survives a reload');
 await el('easy-profile-open').click();
 await el('easy-profile-avatar-reset').click();
 await el('easy-profile-save').click();
 await el('easy-settings-home').waitFor({state:'visible'});
 assert.equal(await el('easy-profile-avatar').locator('img').count(),0,'the default avatar is restored');
 assert.equal(await el('easy-profile-avatar').textContent(),'阿');
 await el('easy-close-settings').click();
 assert.equal(await el('journal-sync').count(),1);
 assert.equal(await el('easy-sync-summary').isVisible(),(await el('easy-sync-summary').getAttribute('data-quiet'))!=='true');

 // An explicitly typed dumbbell movement should not require a weighing-method choice.
 await el('journal-open-picker').click();
 await el('journal-movement-search').fill('哑铃锤式弯举');
 await page.locator('#journal-picker-list button[data-movement-id]').first().click();
 assert.equal(await el('journal-mode').inputValue(),'dumbbell');
 assert.equal(await el('journal-mode-options').isVisible(),false);
 assert.equal(await el('journal-weight-label').textContent(),'每只（kg）');
 await leaveEntry(page);
 await el('journal-open-picker').click();
 await el('journal-movement-search').fill('器械提踵');
 await page.locator('#journal-picker-list button[data-movement-id]').first().click();
 assert.equal(await el('journal-mode').inputValue(),'plates');
 assert.equal(await el('journal-mode-options').isVisible(),false);
 assert.equal(await el('journal-weight-label').textContent(),'每侧（kg）');
 await leaveEntry(page);
 await el('journal-open-picker').click();
 await el('journal-movement-search').fill('平板杠铃卧推');
 await page.locator('#journal-picker-list button[data-movement-id]').first().click();
 await el('journal-set-form').waitFor({state:'visible'});
 assert.equal(await el('journal-reps').inputValue(),'12');
 assert.equal(await el('journal-mode-options').getAttribute('open'),null);
 if(await el('journal-weight').isEnabled())await el('journal-weight').fill('25');
 await el('journal-save-set').click();
 await page.waitForFunction(()=>JSON.parse(localStorage.getItem('gym-map-training-v1')).sets.length===1,{}, {timeout:8000}).catch(async error=>{throw Error('first save failed: '+JSON.stringify({feedback:await el('journal-feedback').textContent(),input:await el('journal-weight').inputValue(),reps:await el('journal-reps').inputValue(),errors})+' '+error.message);});
 assert.match(await el('journal-active-count').textContent(),/^(?:已记录 1 组|1\/\d+ 组)$/,'after saving one set, the active movement count must remain visible');
 assert.equal(await el('journal-active-count').isVisible(),true,'the saved movement count must not be hidden');
 assert.equal(await el('journal-rest').count(),0);
 assert.equal(await el('journal-rir').count(),0);
 await leaveEntry(page);
 assert.deepEqual(await page.locator('.view-switch > button').evaluateAll(rows=>rows.map(b=>b.id)),['view-recovery','view-journal','view-data']);
 await el('view-data').click();
 await el('journal-data-panel').waitFor({state:'visible'});
 assert.equal(await el('journal-history-panel').isVisible(),false,'data overview and dated history are separate pages');
 await el('journal-open-history').click();
 await el('journal-history-panel').waitFor({state:'visible'});
 await el('journal-back-data').click();
 await el('journal-data-panel').waitFor({state:'visible'});
 await el('ep-body-summary').waitFor({state:'visible'});
 await mkdir('test-artifacts/pr85-review',{recursive:true});
 await page.screenshot({path:'test-artifacts/pr85-review/data-360.png'});
 assert.equal(await page.locator('#easy-settings-dialog #measure-device-bind-form').count(),0);
 assert.equal(await page.locator('#journal-measurements #measure-device-bind-form').count(),0);
 assert.equal(await page.locator('#ep-recovery-summary').count(),0,'recovery is a top-level page; no duplicate entry on the data page');
 assert.equal(await page.locator('#journal-open-recovery').count(),0,'training page has no duplicate recovery entry');
 assert.equal(await el('journal-open-recovery-data').count(),0,'recovery is reached from the bottom tab, not a data-page entry');
 // Device data is read through the signed-in account only: a device that never
 // signed in is told why instead of being offered a password.
 await el('ep-body-open').click();
 await el('measure-form').waitFor({state:'visible'});
 await page.screenshot({path:'test-artifacts/pr85-review/body-360.png'});
 assert.equal(await el('measure-device-gate-note').isVisible(),true);
 assert.equal((await el('measure-device-gate-note').textContent()).includes('需要登录账户'),true);
 assert.equal(await el('measure-mode-manual').isHidden(),true);
 assert.equal(await el('measure-device-bind-form').count(),0);
 await openSettings(page);
 assert.equal(await el('easy-settings-device-row').isHidden(),true);
 assert.equal((await el('easy-settings-device-state').textContent()).includes('需要登录账户'),true);
 await el('easy-close-settings').click();
 await el('measure-back-data').click();
 await el('view-data').click();

 await el('view-recovery').click();
 await el('easy-recovery-dialog').waitFor({state:'visible'});
  assert.equal(await el('view-recovery').getAttribute('aria-pressed'),'true');
 assert.equal(await el('easy-recovery-dialog').getAttribute('data-profile-id'),'fixture-a');
 const chestRow=page.locator('#easy-recovery-dialog button[data-muscle="chest"]');
 assert.equal(await chestRow.count(),1);
 assert.match(await chestRow.textContent(),/需要休息|恢复中|状态平稳/,'one recorded set must produce a known estimate, even if already ready');
 const chestStatus=await chestRow.locator('small').textContent();
 assert.equal(await page.locator('#easy-recovery-list button[data-muscle="chest"]').count(),chestStatus==='状态平稳'?0:1,'only outstanding muscles belong in the priority list');
 const chestShape=page.locator('#easy-recovery-map g[data-muscle="chest"]');
 assert.equal(await chestShape.count(),1,'front view must render a selectable chest region');
 await chestShape.focus();
 await chestShape.press('Enter');
 assert.equal(await page.evaluate(()=>document.activeElement?.dataset?.muscle),'chest','keyboard selection must preserve focus');
 assert.equal(await page.locator('#easy-recovery-back-map g[data-muscle="upper-back"]').count(),1,'back view must render simultaneously');
 assert.match(await page.locator('.easy-recovery-stimuli').textContent(),/平板杠铃卧推.*主要刺激.*1 组/);
 await el('journal-scroll').evaluate(d=>{d.scrollTop=0;});
 await page.screenshot({path:'test-artifacts/pr85-review/recovery-360.png'});
 // The estimate is part of the page again: it stays in the selected muscle detail and is labelled as an estimate.
 const detailStatus=(await el('easy-recovery-detail-status').textContent())??'';
 if(chestStatus==='状态平稳')assert.doesNotMatch(detailStatus,/预计约/,'a recovered muscle shows no countdown');
 else assert.match(detailStatus,/预计约 \d+ 小时后恢复（估算）/,'an outstanding muscle shows the engine estimate, labelled as an estimate');
 assert.equal(await page.locator('#easy-recovery-dialog .easy-recovery-row').getByText(/预计约/).count(),0,'list rows keep the status only');
 await el('view-data').click();
 await openSettingsPage(page,'prefs');
 await selectValue(page,'easy-recovery-model','female');
 await el('easy-close-settings').click();
 await el('view-recovery').click();
 assert.match(await el('easy-recovery-back-map').getAttribute('aria-label'),/女性.*背面/);
 assert.match(await el('easy-recovery-map').getAttribute('aria-label'),/女性.*正面/);
 // Tapping the selected muscle again clears the selection; tapping it once more reveals the detail.
 await page.locator('#easy-recovery-map g[data-muscle="chest"] path').first().click();
 assert.equal(await el('easy-recovery-detail').isVisible(),false,'tapping the selected muscle again clears the selection');
 await page.locator('#easy-recovery-map g[data-muscle="chest"] path').first().click();
 assert.equal(await el('easy-recovery-detail').isVisible(),true,'touching a painted muscle reveals its details');
 await el('easy-recovery-sore').click();
 const calibrationSaved=await page.evaluate(()=>{
   const values=JSON.parse(localStorage.getItem('easy-pro-convenience-v1')||'{}');
   const key=JSON.stringify(['muscle-recovery-v1','fixture-a']);
   return Array.isArray(values[key])&&values[key].length===1;
 });
 assert.equal(calibrationSaved,true,'recovery calibration must be saved only for the active profile');
 await el('view-data').click();
 await choosePerson(page,'fixture-b');
 await el('view-recovery').click();
 await el('easy-recovery-dialog').waitFor({state:'visible'});
 assert.equal(await el('easy-recovery-dialog').getAttribute('data-profile-id'),'fixture-b');
 assert.equal(await page.locator('#easy-recovery-list button[data-muscle="chest"]').count(),0,'another profile must not inherit outstanding recovery');
 assert.match(await page.locator('#easy-recovery-other-list button[data-muscle="chest"] small').textContent(),/暂无记录/,'another profile has no estimate');
 assert.match(await el('easy-recovery-map').getAttribute('aria-label'),/男性/,'model preference must be scoped to profile');
 await el('view-data').click();
 await el('view-journal').click();
 assert.equal(await el('journal-reps').inputValue(),'12');
 assert.equal(await el('journal-rest').count(),0);
 assert.match(await el('journal-active-count').textContent(),/^(?:|0\/\d+ 组)$/);
 await choosePerson(page,'fixture-a');
 // Re-enter the saved movement after deliberately leaving the recording screen to inspect recovery.
 await el('journal-open-picker').click();
 await el('journal-movement-search').fill('平板杠铃卧推');
 await page.locator('#journal-picker-list button[data-movement-id]').first().click();
 await el('journal-set-form').waitFor({state:'visible'});
 assert.match(await el('journal-active-count').textContent(),/^(?:已记录 1 组|1\/\d+ 组)$/);
 assert.equal(await el('journal-repeat-set').isVisible(),false);
 assert.equal(await el('journal-value-origin').isVisible(),false);
 await el('journal-reps').fill('9');
 assert.equal(await el('journal-repeat-set').isVisible(),true);
 await el('journal-repeat-set').click();
 assert.equal(await el('journal-reps').inputValue(),'12');
 assert.equal(await el('journal-repeat-set').isVisible(),false);
 await el('journal-reps').fill('9');
 await page.reload();
 await el('journal-set-form').waitFor({state:'visible'});
 assert.equal(await el('journal-reps').inputValue(),'9');
 await el('journal-undo').waitFor({state:'visible'});
 await choosePerson(page,'fixture-b');
 await leaveEntry(page);
 await el('journal-open-picker').click();
 await el('journal-movement-search').fill('高位下拉');
 await page.locator('#journal-picker-list button[data-movement-id]').first().click();
 assert.match(await el('journal-entry-heading').textContent(),/下拉/);
 await choosePerson(page,'fixture-a');
 assert.match(await el('journal-entry-heading').textContent(),/下拉/);
 await leaveEntry(page);
 await el('journal-open-picker').click();await el('journal-movement-search').fill('平板杠铃卧推');await page.locator('#journal-picker-list button[data-movement-id]').first().click();
 assert.equal(await el('journal-reps').inputValue(),'9');
 await el('journal-undo').waitFor({state:'visible'});
 await leaveEntry(page);await el('view-data').click();
 if(await el('journal-week-report').getAttribute('open')===null)await el('journal-week-report').locator('summary').click();
 await el('journal-week-report-content').waitFor({state:'visible'});
 assert.match(await el('journal-week-report-content').textContent(),/1 组/);
 assert.match(await el('journal-week-report-content').textContent(),/总次数\d+ 次/);
 await selectValue(page,'journal-report-range','previous');
 assert.match(await el('journal-week-report-content').textContent(),/0 组/);
 await selectValue(page,'journal-report-range','custom');
 await el('journal-report-start').fill('2000-01-01');
 await el('journal-report-end').fill('2000-01-02');
 assert.match(await el('journal-week-report-content').textContent(),/0 组/);
 await selectValue(page,'journal-report-range','all');
 assert.match(await el('journal-week-report-content').textContent(),/1 组/);
 await el('ep-body-open').click();
 await el('journal-measurements').waitFor({state:'visible'});
 await el('measure-weight').fill('71.2');
 await choosePerson(page,'fixture-b');
 assert.equal(await el('measure-weight').inputValue(),'');
 await choosePerson(page,'fixture-a');
 assert.equal(await el('measure-weight').inputValue(),'71.2');
 await page.reload();
 await leaveEntry(page);await el('view-data').click();await el('ep-body-open').click();
 assert.equal(await el('measure-weight').inputValue(),'71.2');
 await el('measure-save').click();
 await page.waitForFunction(()=>JSON.parse(localStorage.getItem('gym-map-training-v1')).bodyStats.some(x=>x.profileId==='fixture-a'&&x.weight===71.2));
 assert.match(await el('measure-feedback').textContent(),/已保存/);
 await el('view-data').click();
 await el('ep-body-record').click();
 const quick=el('measure-quick');
 await quick.waitFor({state:'visible'});
 assert.match(await el('measure-quick-person').textContent(),/测试甲/);
 assert.equal(await el('measure-weight').getAttribute('inputmode'),'decimal');
 await el('measure-bodyFat').fill('24.5');
 await el('measure-weight').fill('');
 await el('measure-quick-close').click();
 await choosePerson(page,'fixture-b');
 await el('ep-body-record').click();
 assert.equal(await el('measure-bodyFat').inputValue(),'');
 await context.setOffline(true);
 await el('measure-weight').fill('65.4');
 await el('measure-save').click();
 await quick.waitFor({state:'hidden'});
 await el('ep-body-metrics').getByText('65.4 kg').waitFor();
 await context.setOffline(false);
 await choosePerson(page,'fixture-a');
 await el('ep-body-record').click();
 assert.equal(await el('measure-bodyFat').inputValue(),'24.5');
 await el('measure-save').click();
 await quick.waitFor({state:'hidden'});
 await el('ep-body-metrics').getByText('24.5 %').waitFor();
 assert.match(await el('ep-body-metrics').textContent(),/71\.2 kg/);
 await el('ep-body-record').click();
 const previous=await el('measure-date').evaluate(input=>new Date(Date.parse(input.value)-86400000).toISOString().slice(0,10));
 await el('measure-date').fill(previous);
 await el('measure-weight').fill('71.8');
 await page.setViewportSize({width:360,height:400});
 await el('measure-save').click();
 await quick.waitFor({state:'hidden'});
 await page.setViewportSize({width:360,height:800});
 await el('ep-body-trend').waitFor({state:'visible'});
 await checkBodyMetrics(page,context,previous);
 await leaveEntry(page);await el('view-journal').click();await el('view-plan').click();
 await el('journal-plan-panel').waitFor({state:'visible'});
 await openLegacyNutrition(page);
 await el('journal-health').waitFor({state:'visible'});
 assert.equal(await el('health-settings').getAttribute('open'),null);
 assert.equal(await el('health-birth-year').inputValue(),'');
 assert.equal(await el('health-sex').inputValue(),'');
 const nutritionSettings=el('health-nutrition-settings');
 if(await nutritionSettings.getAttribute('open')===null)await nutritionSettings.locator(':scope > summary').click();
 await el('health-settings').locator(':scope > summary').click();
 await el('health-height').waitFor({state:'visible'});
 await el('health-height').fill('180');await el('health-birth-year').fill(String(new Date().getFullYear()-40));await selectValue(page,'health-sex','m');await el('health-adult').check();
 await el('health-profile').locator('button[type="submit"]').click();
 await page.waitForFunction(()=>document.querySelector('#health-basis').textContent.includes('40 岁'));
 assert.match(await el('health-basis').textContent(),/基础代谢约 1642 kcal/);
 await leaveEntry(page);await el('view-journal').click();await el('view-map').click();
 await el('map-panel').waitFor({state:'visible'});
 await leaveEntry(page);await el('view-journal').click();
 await el('journal-log').waitFor({state:'visible'});
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true);
 await openSettings(page);
 await el('easy-settings-dialog').waitFor({state:'visible'});
 await openSettingsPage(page,'appearance');
 await selectValue(page,'easy-theme','dark');
 assert.equal(await page.locator('html').getAttribute('data-theme'),'dark');
 await selectValue(page,'easy-theme','light');
 assert.equal(await el('easy-rest-duration').count(),0);
 await openSettingsPage(page,'update');
 await el('easy-check-update').click();
 await page.waitForFunction(()=>document.querySelector('#easy-version-status').textContent.includes('已是最新版本'));
 // Non-overwrite recovery, including legacy health and modern tombstone precedence.
 await openSettingsPage(page,'backup');
 await el('easy-restore-panel').locator('summary').click();
 const bk='gym-map-health-local-v1';
 const healthDay=bk+':day:fixture-a:2020-01-01';
 await page.evaluate(k=>localStorage.setItem(k,JSON.stringify({values:{water:100}})),healthDay);
 const backup={format:'easy-pro-device-backup',version:1,values:{[bk]:JSON.stringify({'fixture-a':{records:{'2020-01-01':{values:{water:999}},'2020-01-02':{values:{water:200}},'2020-01-03':{values:{water:300}}}}}),[bk+':day:fixture-a:2020-01-03']:'null','gym-map-training-v1':JSON.stringify({sets:[{id:'must-not-restore'}],_syncOutbox:{x:{deleted:true}}})}};
 await el('easy-restore-input').fill(JSON.stringify(backup));
 await el('easy-restore-preview').click();
 assert.match(await el('easy-restore-status').textContent(),/健康 1 项/);
 await el('easy-restore-apply').click();
 await confirmQuestion(page);
 await page.waitForFunction(()=>document.querySelector('#easy-restore-status').textContent.includes('已补充'));
 assert.equal(await page.evaluate(k=>JSON.parse(localStorage.getItem(k)).values.water,healthDay),100);
 assert.equal(await page.evaluate(k=>JSON.parse(localStorage.getItem(k)).values.water,bk+':day:fixture-a:2020-01-02'),200);
 assert.equal(await page.evaluate(k=>localStorage.getItem(k),bk+':day:fixture-a:2020-01-03'),null);
 assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('gym-map-training-v1')).sets.some(s=>s.id==='must-not-restore')),false);
 await el('easy-snapshot-panel').locator('summary').click();
 await el('easy-snapshot-create').click();
 await page.waitForFunction(()=>document.querySelector('#easy-snapshot-list').options.length>0);
 await el('easy-snapshot-restore').click();
 await page.waitForFunction(()=>document.querySelector('#easy-restore-status').textContent.includes('完整性校验通过'));
 const snapshotText=await el('easy-restore-input').inputValue();
 const corrupt=JSON.parse(snapshotText);corrupt.values['easy-pro-theme']='dark';
 await el('easy-restore-input').fill(JSON.stringify(corrupt));await el('easy-restore-preview').click();
 await page.waitForFunction(()=>document.querySelector('#easy-restore-status').textContent.includes('完整性校验失败'));
 // Device restore preserves sport drafts, cup capacity, weight step and preference keys without overwriting existing keys.
 const prefBackup={format:'easy-pro-device-backup',version:1,values:{
  'easy-pro-convenience-v1':JSON.stringify({[JSON.stringify(['water-capacity','fixture-b'])]:350,[JSON.stringify(['weight-step','eq-29','total'])]:1.25}),
  'easy-pro-training-drafts-v1':JSON.stringify([[JSON.stringify(['fixture-b','2026-12-08','sport-v1','badminton',null,null]),{'sport-name':'羽毛球','sport-duration':'45','sport-intensity':'high','sport-note':'双打'}],[JSON.stringify(['fixture-b','2026-12-08','preset:bench-press','eq-29',null]),{mode:'total',weight:'60',reps:'10',rir:'2'}]]),
  'easy-pro-measure-metric-v1':JSON.stringify({'fixture-b':'bodyFat'}),
  'easy-pro-haptic':'off',
  'easy-pro-delight':'on',
  'easy-pro-theme':'dark',
 }};
 await el('easy-restore-input').fill(JSON.stringify(prefBackup));
 await el('easy-restore-preview').click();
 assert.match(await el('easy-restore-status').textContent(),/器械\/偏好 5 项.*训练草稿 2 项/);
 await el('easy-restore-apply').click();
 await confirmQuestion(page);
 await page.waitForFunction(()=>document.querySelector('#easy-restore-status').textContent.includes('已补充'));
 assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('easy-pro-convenience-v1'))[JSON.stringify(['water-capacity','fixture-b'])]),350);
 assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('easy-pro-convenience-v1'))[JSON.stringify(['weight-step','eq-29','total'])]),1.25);
 assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('easy-pro-training-drafts-v1')).find(r=>r[0].includes('sport-v1'))[1]),{'sport-name':'羽毛球','sport-duration':'45','sport-intensity':'high','sport-note':'双打'});
 assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('easy-pro-training-drafts-v1')).find(r=>r[0].includes('fixture-b')&&r[0].includes('preset:bench-press'))[1]),{mode:'total',weight:'60',reps:'10'});
 assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('easy-pro-measure-metric-v1'))['fixture-b']),'bodyFat');
 assert.equal(await page.evaluate(()=>localStorage.getItem('easy-pro-haptic')),'off');
 assert.equal(await page.evaluate(()=>localStorage.getItem('easy-pro-theme')),'light');
 await openSettingsPage(page,'about');
 await el('easy-diagnostic-panel').locator('summary').click();
 await page.waitForFunction(()=>document.querySelector('#easy-diagnostic-report').textContent.includes('数据结构'));
 assert.match(await el('easy-diagnostic-report').textContent(),/待同步操作/);
 assert.ok(!(await el('easy-diagnostic-report').textContent()).includes('fixture-a'));
 await el('easy-close-settings').click();
 await el('journal-open-picker').click();await el('journal-movement-search').fill('平板杠铃卧推');await page.locator('#journal-picker-list button[data-movement-id]').first().click();
 assert.equal(await el('journal-rest').count(),0);
 // An available update must not reload an unsaved training draft.
 let versionRequests=0;
 const nextHtml=releaseHtml.replace(`name="easy-pro-version" content="${currentVersion}"`,`name="easy-pro-version" content="${nextVersion}"`);
 const nextHash=createHash('sha256').update(nextHtml,'utf8').digest('hex');
 await page.route('**/version.json?*',route=>{versionRequests++;return route.fulfill({json:{version:nextVersion,schema:1,sha256:nextHash}});});
 await page.waitForTimeout(1100);
 await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
 // Normal updates use a discreet settings indicator rather than an interrupting banner.
 await page.waitForFunction(v=>document.querySelector('#easy-open-settings')?.dataset.update==='true'&&document.querySelector('#easy-version-status')?.textContent.includes(v),nextVersion);
 assert.equal(await el('easy-update-notice').isVisible(),false);
 assert.equal(await el('journal-reps').inputValue(),'9');
 assert.equal(await page.locator('meta[name="easy-pro-version"]').getAttribute('content'),currentVersion);
 assert.ok(versionRequests>0);
 // Present both matching version.json and matching HTML in the simulated rollout.
 await page.route('**/index.html?_ep=*',route=>route.fulfill({contentType:'text/html',body:nextHtml}));
 await page.route(`**/?epv=${nextVersion}`,route=>route.fulfill({contentType:'text/html',body:nextHtml}));
 await el('journal-save-set').click();
 await page.waitForFunction(()=>JSON.parse(localStorage.getItem('gym-map-training-v1')).sets.length===2);
 assert.equal(await page.locator('meta[name="easy-pro-version"]').getAttribute('content'),currentVersion);await leaveEntry(page);
 await page.waitForFunction(v=>document.querySelector('meta[name="easy-pro-version"]').content===v,nextVersion,{timeout:20000});
 await el('journal-open-picker').click();await el('journal-movement-search').fill('平板杠铃卧推');await page.locator('#journal-picker-list button[data-movement-id]').first().click();
 assert.match(await el('journal-active-count').textContent(),/^(?:已记录 2 组|2\/\d+ 组)$/);
 assert.match(await el('journal-entry-heading').textContent(),/卧推/);
 assert.equal(await page.locator('#journal-profile button[data-profile-id="fixture-a"]').getAttribute('aria-pressed'),'true');
 // Undo belongs to the movement on screen: it names that movement and set, and it never reaches another movement.
 const undoState=()=>page.evaluate(()=>{const today=window.GymPlans.localDate(),d=JSON.parse(localStorage.getItem('gym-map-training-v1')),c=JSON.parse(localStorage.getItem('easy-pro-convenience-v1')||'{}');return JSON.stringify({version:document.querySelector('meta[name="easy-pro-version"]').content,undo:c[JSON.stringify(['undo','fixture-a',today])]??null,sets:d.sets.map(s=>[s.id.slice(-6),s.profileId,s.movementId,s.day,s.updatedAt.slice(-6)])});});
 assert.equal(await el('journal-undo').textContent(),'撤销「平板杠铃卧推」第 2 组',await undoState());
 await leaveEntry(page);
 await el('journal-open-picker').click();await el('journal-movement-search').fill('高位下拉');await page.locator('#journal-picker-list button[data-movement-id]').first().click();
 assert.equal(await el('journal-undo').isVisible(),false,'undo must not target another movement');
 await leaveEntry(page);
 await el('journal-open-picker').click();await el('journal-movement-search').fill('平板杠铃卧推');await page.locator('#journal-picker-list button[data-movement-id]').first().click();
 assert.equal(await el('journal-undo').textContent(),'撤销「平板杠铃卧推」第 2 组');
 // Individual undo is reversible via the local 30-day trash.
 await el('journal-undo').waitFor({state:'visible'});await el('journal-undo').click();
 await page.waitForFunction(()=>JSON.parse(localStorage.getItem('gym-map-training-v1')).sets.length===1);
 await leaveEntry(page);await openSettingsPage(page,'sync');await el('easy-trash-panel').locator('summary').click();
 await el('easy-trash-list').getByRole('button',{name:'恢复'}).waitFor();
 await el('easy-trash-list').getByRole('button',{name:'恢复'}).click();
 await confirmQuestion(page);
 await page.waitForFunction(()=>JSON.parse(localStorage.getItem('gym-map-training-v1')).sets.length===2);
 assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('gym-map-training-v1'))._localTrash.length),0);
 await el('easy-close-settings').click();
 // Storage write failure surfaces visible top-bar backup banner without disturbing update notice.
 await leaveEntry(page);
 await page.evaluate(()=>{window.__origSetItem=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(k==='easy-pro-training-drafts-v1')throw new DOMException('QuotaExceededError','QuotaExceededError');return window.__origSetItem.call(this,k,v);};});
 await el('journal-open-picker').click();
 await el('journal-open-sport').click();
 await el('journal-sport-name').fill('网球');
 await el('easy-storage-notice').waitFor({state:'visible'});
 assert.equal(await el('easy-update-notice').isVisible(),false);
 await page.evaluate(()=>{Storage.prototype.setItem=window.__origSetItem;delete window.__origSetItem;});
 await el('easy-storage-action').click();
 await el('easy-settings-dialog').waitFor({state:'visible'});
 await el('easy-backup-download').waitFor({state:'visible'});
 await el('easy-backup-download').click();
 await el('easy-storage-notice').waitFor({state:'hidden'});
 await el('easy-close-settings').click();
 await el('journal-close-sport').click();
 // Unified 30-day trash restores a deleted sport and body record, not only sets.
 await page.evaluate(()=>{
  const key='gym-map-training-v1',d=JSON.parse(localStorage.getItem(key));
  const sport={id:'sport:trash-fixture',profileId:'fixture-a',day:'2026-12-09',sportName:'游泳',durationMinutes:30,intensity:'medium',updatedAt:'sport-u1',entryType:'sport'};
  const body={id:'body:fixture-a:2026-12-08',profileId:'fixture-a',day:'2026-12-08',weight:71,updatedAt:'body-u1',entryType:'body'};
  d.sports=d.sports.filter(x=>x.id!==sport.id);d.bodyStats=d.bodyStats.filter(x=>x.id!==body.id);
  d._localTrash=[...(d._localTrash||[]),{id:'trash-sport-fixture',deletedAt:Date.now(),sport},{id:'trash-body-fixture',deletedAt:Date.now(),body}];
  localStorage.setItem(key,JSON.stringify(d));
 });
 await page.reload();
 await el('view-journal').waitFor({state:'visible'});
 await openSettingsPage(page,'sync');
 await el('easy-trash-panel').locator('summary').click();
 await el('easy-trash-list').locator('.easy-trash-row').filter({hasText:'游泳'}).getByRole('button',{name:'恢复'}).click();
 await confirmQuestion(page);
 await page.waitForFunction(()=>JSON.parse(localStorage.getItem('gym-map-training-v1')).sports.some(x=>x.sportName==='游泳'&&x.id!=='sport:trash-fixture'));
 await el('easy-trash-list').locator('.easy-trash-row').filter({hasText:'身体记录'}).getByRole('button',{name:'恢复'}).click();
 await confirmQuestion(page);
 await page.waitForFunction(()=>JSON.parse(localStorage.getItem('gym-map-training-v1')).bodyStats.some(x=>x.day==='2026-12-08'&&x.weight===71));
 assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('gym-map-training-v1'))._localTrash.length),0);
 await el('easy-close-settings').click();
 // The remaining checks run on the current release; the simulated rollout above must not reload the page again.
 await page.unroute('**/version.json?*');await page.unroute('**/index.html?_ep=*');await page.unroute(`**/?epv=${nextVersion}`);
 // Editing a saved set reuses the creation rules: an emptied required value is refused and the record stays intact.
 await el('journal-open-picker').click();await el('journal-movement-search').fill('哑铃锤式弯举');await page.locator('#journal-picker-list button[data-movement-id]').first().click();
 await el('journal-weight').fill('10');await el('journal-reps').fill('12');await el('journal-save-set').click();
 await page.waitForFunction(()=>JSON.parse(localStorage.getItem('gym-map-training-v1')).sets.some(s=>s.movementId==='preset:hammer-curl'));
 const editId=await page.evaluate(()=>JSON.parse(localStorage.getItem('gym-map-training-v1')).sets.find(s=>s.movementId==='preset:hammer-curl').id);
 await page.locator('#journal-completed [data-edit="'+editId+'"]').click();
 await el('journal-reps').fill('');await el('journal-save-set').click();
 assert.equal(await el('journal-feedback').textContent(),'请填写实际次数。');
 await el('journal-weight').fill('');await el('journal-reps').fill('12');await el('journal-save-set').click();
 assert.equal(await el('journal-feedback').textContent(),'请填写本组实际重量；空杆或自重请选择对应计重方式。');
 assert.deepEqual(await page.evaluate(id=>{const s=JSON.parse(localStorage.getItem('gym-map-training-v1')).sets.find(x=>x.id===id);return [s.reps,s.weight];},editId),[12,10]);
 await el('journal-cancel-edit').click();await leaveEntry(page);
 // A bodyweight movement without weights shows its reps trend instead of an empty weight trend.
 await page.evaluate(()=>{
  const key='gym-map-training-v1',d=JSON.parse(localStorage.getItem(key)),today=window.GymPlans.localDate(),yesterday=window.GymPlans.localDate(new Date(Date.now()-86400000));
  const row=(id,day,reps)=>({id,profileId:'fixture-a',day,movementId:'preset:core-training',movementName:'核心训练',mode:'body',weight:null,reps,equipmentId:'',perSide:false,setType:'unknown',updatedAt:id});
  d.sets.push(row('reps-trend-old',yesterday,12),row('reps-trend-new',today,15));
  localStorage.setItem(key,JSON.stringify(d));
 });
 await page.reload();await page.waitForFunction(()=>window.EasyBoot?.readyState===true);
 await el('view-data').click();await el('journal-open-history').click();await el('journal-history-panel').waitFor({state:'visible'});
 const repsGroup=page.locator('details[data-history-group="preset:core-training"]');
 if(await repsGroup.getAttribute('open')===null)await repsGroup.locator(':scope > summary').click();
 await repsGroup.locator('[data-show-trend]').click();await el('journal-trend').waitFor({state:'visible'});
 assert.equal(await el('journal-trend-title').textContent(),'核心训练 · 次数趋势');
 assert.match(await el('journal-trend-content').textContent(),/最近 15 次 · 仅查看记录，无可比重量依据，暂不比较进步/);
 assert.match(await el('journal-trend-content').textContent(),/记录中最多 · 15 次/);
 await el('journal-close-trend').click();await el('journal-back-data').click();
 // A marked apparatus names the best set under that condition, which is not necessarily the latest one.
 const stationId=await page.evaluate(()=>JSON.parse(document.getElementById('equipment-data').textContent).equipment.find(item=>item.category!=='收纳').id);
 await page.evaluate(station=>{
  const key='gym-map-training-v1',d=JSON.parse(localStorage.getItem(key)),today=window.GymPlans.localDate(),yesterday=window.GymPlans.localDate(new Date(Date.now()-86400000));
  const row=(id,day,weight)=>({id,profileId:'fixture-a',day,movementId:'preset:leg-press',movementName:'倒蹬',mode:'total',weight,reps:10,equipmentId:station,perSide:false,setType:'work',updatedAt:id});
  d.sets.push(row('best-trend-old',yesterday,120),row('best-trend-new',today,100));
  localStorage.setItem(key,JSON.stringify(d));
 },stationId);
 await page.reload();await page.waitForFunction(()=>window.EasyBoot?.readyState===true);
 await el('view-data').click();await el('journal-open-history').click();await el('journal-history-panel').waitFor({state:'visible'});
 const bestGroup=page.locator('details[data-history-group="preset:leg-press"]');
 if(await bestGroup.getAttribute('open')===null)await bestGroup.locator(':scope > summary').click();
 await bestGroup.locator('[data-show-trend]').click();await el('journal-trend').waitFor({state:'visible'});
 assert.equal(await el('journal-trend-title').textContent(),'倒蹬 · 重量趋势');
 assert.match(await el('journal-trend-content').textContent(),/个人最佳 · 120 kg/);
 await el('journal-close-trend').click();await el('journal-back-data').click();
 // The plan editor lists training movements only, and a new timed movement is planned in seconds.
 await el('view-journal').click();await el('view-plan').click();await el('journal-plan-panel').waitFor({state:'visible'});
 await page.locator('#plan-week-strip [data-weekday="2"]').click();
 await el('plan-edit-day').click();await el('plan-editor').waitFor({state:'visible'});
 const planOptions=await el('plan-edit-add-move').locator('option').evaluateAll(options=>options.map(option=>({id:option.value,name:option.textContent.trim()})));
 const planEquipment=JSON.parse(await readFile('equipment.json','utf8')).equipment;
 const stationIds=planEquipment.filter(item=>item.suggestedMoves?.length).map(item=>'equipment:'+item.id);
 for(const id of stationIds)assert.equal(planOptions.some(option=>option.id===id),false,'equipment station in the plan catalogue: '+id);
 assert.equal(new Set(planOptions.map(option=>option.name)).size,planOptions.length,'the plan catalogue has duplicate names');
 for(const name of ['平板支撑','坐姿腿弯举','器械臀桥','哈克深蹲'])assert.equal(planOptions.some(option=>option.name===name),true,'missing plan movement: '+name);
 // The add control resets itself after each pick, so the added row is the assertion source.
 const addPlanMove=async(id,name)=>{
  assert.equal(planOptions.some(option=>option.id===id),true,'plan movement not offered: '+id);
  const trigger=page.locator('#plan-edit-add-move + .ep-select-trigger');
  if(await trigger.count()){
   await trigger.click();
   const sheet=page.locator('.ep-choice-dialog[open]');await sheet.waitFor({state:'visible'});
   await sheet.locator('.ep-choice-option').getByText(name,{exact:true}).click();
   await sheet.waitFor({state:'hidden'});
  }else await el('plan-edit-add-move').selectOption(id);
  const row=el('plan-edit-moves').locator('.plan-edit-move-row').last();
  assert.equal(await row.locator('strong').textContent(),name,'plan movement was not added: '+id);
  return row;
 };
 const plankRow=await addPlanMove('preset:plank','平板支撑');
 assert.equal(await plankRow.locator('input[data-edit-move-idx]').inputValue(),'30–45 秒');
 assert.equal(await plankRow.locator('input[data-edit-sets-idx]').inputValue(),'3');
 const birdDogRow=await addPlanMove('preset:bird-dog','鸟狗式');
 assert.equal(await birdDogRow.locator('input[data-edit-move-idx]').inputValue(),'每侧 10 次');
 const legPressRow=await addPlanMove('preset:leg-press','倒蹬');
 assert.equal(await legPressRow.locator('input[data-edit-move-idx]').inputValue(),'12 次');
 await el('plan-close-editor').click();await confirmQuestion(page);await el('plan-editor').waitFor({state:'hidden'});
 // A plan without a target for a movement shows what was recorded, never an invented "1/3".
 await page.evaluate(()=>{
  const key='gym-map-training-v1',d=JSON.parse(localStorage.getItem(key)),weekday=window.GymPlans.weekdayNumber(window.GymPlans.localDate());
  d.plans.push({entryType:'planDay',id:'plan:fixture-a:'+weekday,profileId:'fixture-a',weekday,dayPlan:{title:'无目标日',category:'胸',note:'',isFreeDay:false,moves:[{id:'preset:bench-press',name:'平板杠铃卧推',target:''}]},updatedAt:'plan-no-target'});
  localStorage.setItem(key,JSON.stringify(d));
 });
 await page.reload();await page.waitForFunction(()=>window.EasyBoot?.readyState===true);
 await el('journal-open-picker').click();await el('journal-movement-search').fill('平板杠铃卧推');await page.locator('#journal-picker-list button[data-movement-id]').first().click();
 assert.equal(await el('journal-active-count').textContent(),'已记录 2 组');
 assert.equal(await el('journal-add-one').isVisible(),false);
 await leaveEntry(page);
 assert.deepEqual(errors,[]);
 console.log('Mobile flow passed: boot, recording, default reps, per-user records, removed timer controls, week report, body, plan, health, map, navigation and overflow.');
 // Separate no-data context for offline shell verification. External requests are never allowed.
 const offline=await browser.newContext({viewport:{width:360,height:800},serviceWorkers:'allow'});
 await offline.addInitScript(()=>{try{localStorage.setItem('easy-pro-account-opt-in','0');}catch{}});
 // This device already chose local mode, so the first-launch login page stays out of the way.
 await offline.addInitScript(()=>{try{if(!localStorage.getItem('easy-pro-account-local-mode'))localStorage.setItem('easy-pro-account-local-mode','1');}catch{}});
 await offline.route('**/*',route=>{const u=new URL(route.request().url());if(u.origin==='http://127.0.0.1:8764')return route.continue();if(u.pathname.endsWith('/rpc/gym_pull'))return route.fulfill({json:{items:[],server_seq:0}});return route.abort();});
 const p=await offline.newPage();await p.goto('http://127.0.0.1:8764/');
 await p.waitForFunction(()=>!!navigator.serviceWorker.controller,{},{timeout:30000});
 // Prove cache-first while online by inserting a distinct cached shell and reloading.
 await p.waitForFunction(async v=>{try{const c=await caches.open('easy-pro-recovery-v1');const r=await c.match(new URL('_ep-state',location.href).href);return (await r?.json())?.good===v;}catch{return false;}},currentVersion);
 const original=await p.evaluate(async v=>{
   const c=await caches.open('easy-pro-shell-'+v),url=new URL('index.html',location.href).href;
   const response=await c.match(url),html=await response.text();
   await c.put(url,new Response(html.replace('<title>Easy Pro</title>','<title>Easy Pro cached startup</title>'),{headers:{'Content-Type':'text/html'}}));
   return html;
 },currentVersion);
 await p.reload();
 assert.equal(await p.title(),'Easy Pro cached startup');
 // Explicit update with matching version must use network, not the marked cache.
 await p.goto(`http://127.0.0.1:8764/?epv=${currentVersion}`);
 assert.equal(await p.title(),'Easy Pro');
 assert.equal(new URL(p.url()).searchParams.has('epv'),false);
 // Mismatching rollout must keep a working old page.
 await p.goto('http://127.0.0.1:8764/?epv=9.9.9');
 assert.equal(await p.locator('meta[name="easy-pro-version"]').getAttribute('content'),currentVersion);
 await p.goto('http://127.0.0.1:8764/');
 // Simulate a previous stable cache and prove explicit recovery does not clear data.
 await p.evaluate(async v=>{const c=await caches.open('easy-pro-shell-3.0.0'),current=await caches.open('easy-pro-shell-'+v),url=new URL('index.html',location.href).href,html=await (await current.match(url)).text();await c.put(url,new Response(html.replace(`name="easy-pro-version" content="${v}"`,'name="easy-pro-version" content="3.0.0"'),{headers:{'Content-Type':'text/html'}}));const m=await caches.open('easy-pro-recovery-v1');await m.put(new URL('_ep-state',location.href).href,new Response(JSON.stringify({good:v,previous:'3.0.0',pending:null})));localStorage.setItem('ep-test-sentinel','keep');},currentVersion);
 await p.goto('http://127.0.0.1:8764/?eprecover=1',{waitUntil:'domcontentloaded'});
 assert.equal(await p.locator('meta[name="easy-pro-version"]').getAttribute('content'),'3.0.0');
 assert.equal(await p.evaluate(()=>localStorage.getItem('ep-test-sentinel')),'keep');
 // A second recovery without any usable previous shell enters independent safe mode.
 await p.goto('http://127.0.0.1:8764/?eprecover=3.0.0');
 assert.equal(await p.title(),'Easy Pro 安全模式');
 await p.locator('#backup').click();assert.match(await p.locator('#out').inputValue(),/easy-pro-device-backup/);
 // Repair through explicitly retried verified network release.
 await p.locator('#retry').click();await p.waitForFunction(v=>document.querySelector('meta[name="easy-pro-version"]')?.content===v,currentVersion);
 await p.waitForFunction(async v=>{try{const c=await caches.open('easy-pro-recovery-v1');return (await (await c.match(new URL('_ep-state',location.href).href)).json()).good===v;}catch{return false;}},currentVersion);
 // A client stuck on an older acknowledged shell must advance on a plain start, even when its own
 // page can no longer run the current update logic. The stale shell here has no update logic at all.
 const staleShell='<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="easy-pro-version" content="3.0.0"><title>Easy Pro stale shell</title></head><body><p>stale</p></body></html>';
 await p.evaluate(async ({v,html})=>{const url=new URL('index.html',location.href).href,c=await caches.open('easy-pro-shell-3.0.0');await c.put(url,new Response(html,{headers:{'Content-Type':'text/html'}}));const m=await caches.open('easy-pro-recovery-v1');await m.put(new URL('_ep-state',location.href).href,new Response(JSON.stringify({good:'3.0.0',previous:null,blocked:null,pending:null})));},{v:currentVersion,html:staleShell});
 await p.goto('http://127.0.0.1:8764/');
 await p.waitForFunction(v=>document.querySelector('meta[name="easy-pro-version"]')?.content===v,currentVersion);
 // A version that already failed recovery is never retried on a plain start.
 await p.evaluate(async ({v,html})=>{const url=new URL('index.html',location.href).href,c=await caches.open('easy-pro-shell-3.0.0');await c.put(url,new Response(html,{headers:{'Content-Type':'text/html'}}));const m=await caches.open('easy-pro-recovery-v1');await m.put(new URL('_ep-state',location.href).href,new Response(JSON.stringify({good:'3.0.0',previous:null,blocked:v,pending:null})));},{v:currentVersion,html:staleShell});
 await p.goto('http://127.0.0.1:8764/');
 assert.equal(await p.title(),'Easy Pro stale shell');
 await p.evaluate(async v=>{const m=await caches.open('easy-pro-recovery-v1');await m.put(new URL('_ep-state',location.href).href,new Response(JSON.stringify({good:v,previous:null,blocked:null,pending:null})));},currentVersion);
 await p.goto('http://127.0.0.1:8764/');
 await p.waitForFunction(v=>document.querySelector('meta[name="easy-pro-version"]')?.content===v,currentVersion);
 await offline.setOffline(true);await p.reload();
 assert.equal(await p.locator('#view-journal').getAttribute('aria-pressed'),'true');
 await openSettings(p);
 assert.match(await p.locator('#easy-offline-label').textContent(),/网络离线/);
 console.log('Offline cached shell reload passed.');
 // Worker diagnostic protocol: the page must receive the worker version and the recovery state,
 // and the probe must never change what is served, cached or rolled back.
 await p.evaluate(async v=>{const c=await caches.open('easy-pro-recovery-v1');await c.put(new URL('_ep-state',location.href).href,new Response(JSON.stringify({good:v,previous:'3.9.8',blocked:'3.9.7',pending:null})));},currentVersion);
 const stateProbe=await p.evaluate(()=>new Promise(resolve=>{
  const timer=setTimeout(()=>resolve(null),5000);
  navigator.serviceWorker.addEventListener('message',e=>{if(e.data&&e.data.type==='ep-update-state'){clearTimeout(timer);resolve(e.data);}},{once:true});
  navigator.serviceWorker.controller.postMessage({type:'ep-update-request'});
 }));
 assert.equal(stateProbe?.type,'ep-update-state');
 assert.equal(stateProbe.worker,currentVersion);
 assert.equal(stateProbe.state.good,currentVersion);
 assert.equal(stateProbe.state.previous,'3.9.8');
 assert.equal(stateProbe.state.blocked,'3.9.7');
 // The probe is read-only.
 const afterProbe=await p.evaluate(async()=>{const c=await caches.open('easy-pro-recovery-v1');return (await (await c.match(new URL('_ep-state',location.href).href)).json());});
 assert.deepEqual(afterProbe,{good:currentVersion,previous:'3.9.8',blocked:'3.9.7',pending:null});
 // The diagnostic panel renders those values instead of placeholders.
 await openSettingsPage(p,'about');
 await p.locator('#easy-diagnostic-panel').locator('summary').click();
 await p.waitForFunction(v=>document.querySelector('#easy-diagnostic-report').textContent.includes(v),currentVersion,{timeout:10000});
 const report=JSON.parse(await p.locator('#easy-diagnostic-report').textContent());
 assert.equal(report.软件更新.服务进程版本,currentVersion);
 assert.equal(report.软件更新.最近稳定版本,currentVersion);
 assert.equal(report.软件更新.被阻止版本,'3.9.7');
 await p.locator('#easy-close-settings').click();
 console.log('Worker diagnostic protocol answered and rendered.');
 // A page without any service worker must degrade instead of throwing.
 const noWorker=await browser.newContext({viewport:{width:360,height:800},serviceWorkers:'block'});
 await noWorker.addInitScript(()=>{try{localStorage.setItem('easy-pro-account-opt-in','0');}catch{}});
 await noWorker.route('**/*',route=>{const u=new URL(route.request().url());if(u.origin==='http://127.0.0.1:8764')return route.continue();if(u.pathname.endsWith('/rpc/gym_pull'))return route.fulfill({json:{items:[],server_seq:0}});return route.abort();});
 const nw=await noWorker.newPage();
 const nwErrors=[];nw.on('pageerror',e=>nwErrors.push(e.message));
 await nw.goto('http://127.0.0.1:8764/');
 await nw.locator('#view-journal').waitFor({state:'visible',timeout:20000});
 await openSettings(nw);
 await openSettingsPage(nw,'about');
 await nw.locator('#easy-diagnostic-panel').locator('summary').click();
 await nw.waitForFunction(()=>document.querySelector('#easy-diagnostic-report').textContent.includes('数据结构'),{},{timeout:10000});
 const nwReport=JSON.parse(await nw.locator('#easy-diagnostic-report').textContent());
 assert.equal(nwReport.软件更新.服务进程版本,'未确认');
 assert.equal(nwReport.软件更新.最近稳定版本,null);
 assert.deepEqual(nwErrors,[]);
 await noWorker.close();
 console.log('Diagnostic degrades without a service worker.');

 // Legacy WebView compatibility inside a real Service Worker scope. The served worker deletes
 // AbortSignal.timeout before the shipped code runs, so the AbortController fallback is the only
 // path available; every assertion below therefore runs without that API.
 const legacyDir=await mkdtemp(join(tmpdir(),'ep-legacy-'));
 await cp('dist',legacyDir,{recursive:true});
 const swSource=await readFile(join(legacyDir,'sw.js'),'utf8');
 const shim="try{Object.defineProperty(AbortSignal,'timeout',{value:undefined,configurable:true,writable:true});}catch{}\nself.addEventListener('message',e=>{if(e.data&&e.data.type==='ep-probe'&&e.source)e.source.postMessage({type:'ep-probe-result',timeout:typeof AbortSignal.timeout,controller:typeof AbortController});});\n";
 await writeFile(join(legacyDir,'sw.js'),shim+swSource);
 const control={fail:new Set(),hang:new Set(),hits:[],tamper:false};
 const legacyServer=createServer(async (req,res)=>{
  const url=new URL(req.url,'http://127.0.0.1');
  const path=url.pathname==='/'?'/index.html':url.pathname;
  control.hits.push(path);
  if(control.hang.has(path))return;
  if(control.fail.has(path)){res.writeHead(503,{'content-type':'text/plain'});res.end('fail');return;}
  try{
   const body=await readFile(join(legacyDir,path.replace(/^\//,'')));
   const type=path.endsWith('.js')?'application/javascript':path.endsWith('.json')?'application/json':path.endsWith('.svg')?'image/svg+xml':path.endsWith('.webmanifest')?'application/manifest+json':'text/html; charset=utf-8';
   res.writeHead(200,{'content-type':type,'cache-control':'no-store'});
   res.end(control.tamper&&path==='/index.html'?Buffer.concat([body,Buffer.from('<!--tamper-->')]):body);
  }catch{res.writeHead(404,{'content-type':'text/plain'});res.end('not found');}
 });
 await new Promise(r=>legacyServer.listen(0,'127.0.0.1',r));
 // An ephemeral port keeps this suite independent of the parallel visual suite.
 const LEGACY=`http://127.0.0.1:${legacyServer.address().port}`;
 const legacy=await browser.newContext({viewport:{width:360,height:800},serviceWorkers:'allow'});
 await legacy.addInitScript(()=>{try{localStorage.setItem('easy-pro-account-opt-in','0');}catch{}});
 await legacy.route('**/*',route=>{const url=new URL(route.request().url());if(url.origin===LEGACY)return route.continue();if(url.pathname.endsWith('/rpc/gym_pull'))return route.fulfill({json:{items:[],server_seq:0}});return route.abort();});
 const lp=await legacy.newPage();
 const state=()=>lp.evaluate(async()=>{try{const c=await caches.open('easy-pro-recovery-v1');return await (await c.match(new URL('_ep-state',location.href).href)).json();}catch{return null;}});
 const seedStale=(blocked)=>lp.evaluate(async ({v,html,blocked})=>{const url=new URL('index.html',location.href).href,c=await caches.open('easy-pro-shell-3.0.0');await c.put(url,new Response(html,{headers:{'Content-Type':'text/html'}}));await caches.delete('easy-pro-shell-'+v);const m=await caches.open('easy-pro-recovery-v1');await m.put(new URL('_ep-state',location.href).href,new Response(JSON.stringify({good:'3.0.0',previous:null,blocked,pending:null})));},{v:currentVersion,html:staleShell,blocked});
 // Personal data must survive every transition below.
 await lp.goto(LEGACY+'/');
 await lp.evaluate(async()=>{
  localStorage.setItem('gym-map-training-v1',JSON.stringify({profiles:[{id:'self',name:'我'}],movements:[],sets:[{id:'legacy-set',profileId:'self',day:'2026-12-01',weight:60,reps:10}],activities:[],sports:[],bodyStats:[],plans:[],correctionBackups:[]}));
  localStorage.setItem('gym-map-sync-queue-v1',JSON.stringify([{id:'legacy-op',op:'push'}]));
  localStorage.setItem('gym-map-health-local-v1',JSON.stringify({self:{records:{'2026-12-01':{values:{water:500}}}}}));
  localStorage.setItem('easy-pro-theme','dark');
  await new Promise((resolve,reject)=>{const req=indexedDB.open('ep-legacy-db',1);req.onupgradeneeded=()=>req.result.createObjectStore('s');req.onsuccess=()=>{const db=req.result,tx=db.transaction('s','readwrite');tx.objectStore('s').put('legacy-idb','k');tx.oncomplete=()=>{db.close();resolve();};tx.onerror=()=>reject(tx.error);};req.onerror=()=>reject(req.error);});
 });
 // 1. The worker really runs without AbortSignal.timeout, and still installs and downloads.
 await lp.reload();
 await lp.waitForFunction(()=>!!navigator.serviceWorker.controller,{},{timeout:30000});
 const probe=await lp.evaluate(()=>new Promise(resolve=>{navigator.serviceWorker.addEventListener('message',e=>{if(e.data&&e.data.type==='ep-probe-result')resolve(e.data);},{once:true});navigator.serviceWorker.controller.postMessage({type:'ep-probe'});}));
 assert.equal(probe.timeout,'undefined');
 assert.equal(probe.controller,'function');
 assert.equal(await lp.evaluate(async v=>!!(await caches.has('easy-pro-shell-'+v)),currentVersion),true);
 assert.equal((await state()).good,currentVersion);
 console.log('Legacy worker without AbortSignal.timeout installed and downloaded.');
 // 2. A failed download keeps the previous shell usable.
 await seedStale(null);
 control.fail.add('/version.json');control.fail.add('/index.html');
 await lp.goto(LEGACY+'/');
 assert.equal(await lp.title(),'Easy Pro stale shell');
 control.fail.clear();
 console.log('Failed download kept the previous shell.');
 // 3. A slow download keeps the previous shell instead of hanging the start.
 await seedStale(null);
 control.hang.add('/version.json');
 await lp.goto(LEGACY+'/');
 assert.equal(await lp.title(),'Easy Pro stale shell');
 control.hang.clear();
 console.log('Slow download kept the previous shell.');
 // 4. SHA-256 verification still rejects a tampered release.
 await seedStale(null);
 control.tamper=true;
 await lp.goto(LEGACY+'/');
 assert.equal(await lp.title(),'Easy Pro stale shell');
 assert.equal(await lp.evaluate(async v=>!!(await caches.has('easy-pro-shell-'+v)),currentVersion),false);
 control.tamper=false;
 console.log('Tampered release rejected by integrity check.');
 // 5. A blocked version is never retried automatically.
 await seedStale(currentVersion);
 control.hits.length=0;
 await lp.goto(LEGACY+'/');
 assert.equal(await lp.title(),'Easy Pro stale shell');
 assert.equal(control.hits.includes('/version.json'),false);
 console.log('Blocked version not retried.');
 // 6. A new shell that fails to boot still rolls back through ?eprecover.
 const realHtml=await readFile(join(legacyDir,'index.html'),'utf8');
 const brokenHtml=realHtml.replace('window.EasyBoot?.ready()','void 0');
 await writeFile(join(legacyDir,'index.html'),brokenHtml);
 await writeFile(join(legacyDir,'version.json'),JSON.stringify({version:currentVersion,channel:'stable',schema:1,sha256:createHash('sha256').update(brokenHtml,'utf8').digest('hex')},null,2)+'\n');
 await seedStale(null);
 await lp.goto(LEGACY+'/');
 await lp.waitForFunction(()=>document.title==='Easy Pro stale shell',{},{timeout:30000});
 assert.equal((await state()).blocked,currentVersion);
 console.log('Failed boot rolled back and blocked the version.');
 // 7. Personal data is untouched by every transition above.
 const data=await lp.evaluate(async()=>{
  const training=JSON.parse(localStorage.getItem('gym-map-training-v1'));
  const idb=await new Promise((resolve,reject)=>{const req=indexedDB.open('ep-legacy-db',1);req.onsuccess=()=>{const db=req.result,tx=db.transaction('s','readonly'),g=tx.objectStore('s').get('k');g.onsuccess=()=>{db.close();resolve(g.result);};g.onerror=()=>reject(g.error);};req.onerror=()=>reject(req.error);});
  return {set:training.sets[0].id,queue:JSON.parse(localStorage.getItem('gym-map-sync-queue-v1'))[0].id,water:JSON.parse(localStorage.getItem('gym-map-health-local-v1')).self.records['2026-12-01'].values.water,theme:localStorage.getItem('easy-pro-theme'),idb};
 });
 assert.deepEqual(data,{set:'legacy-set',queue:'legacy-op',water:500,theme:'dark',idb:'legacy-idb'});
 console.log('Legacy worker regression passed: no AbortSignal.timeout, failed and slow downloads, integrity, blocked, rollback and data safety.');
 // G. Rollback from the candidate back to the immediately previous shell, with data intact.
 await writeFile(join(legacyDir,'index.html'),realHtml);
 const previousHtml=realHtml.replace('content="'+currentVersion+'"','content="3.9.8"');
 await lp.evaluate(async ({html,v})=>{const url=new URL('index.html',location.href).href,c=await caches.open('easy-pro-shell-3.9.8');await c.put(url,new Response(html,{headers:{'Content-Type':'text/html'}}));await caches.delete('easy-pro-shell-'+v);const m=await caches.open('easy-pro-recovery-v1');await m.put(new URL('_ep-state',location.href).href,new Response(JSON.stringify({good:'3.9.8',previous:null,blocked:null,pending:null})));},{html:previousHtml,v:currentVersion});
 await writeFile(join(legacyDir,'index.html'),brokenHtml);
 await writeFile(join(legacyDir,'version.json'),JSON.stringify({version:currentVersion,channel:'stable',schema:1,sha256:createHash('sha256').update(brokenHtml,'utf8').digest('hex')},null,2)+'\n');
 await lp.evaluate(()=>sessionStorage.clear());
 await lp.goto(LEGACY+'/');
 await lp.waitForFunction(()=>document.querySelector('meta[name="easy-pro-version"]')?.content==='3.9.8',{},{timeout:30000});
 const rollbackState=await lp.evaluate(async()=>{const c=await caches.open('easy-pro-recovery-v1');return (await (await c.match(new URL('_ep-state',location.href).href)).json());});
 assert.equal(rollbackState.good,'3.9.8');
 assert.equal(rollbackState.blocked,currentVersion);
 const rollbackData=await lp.evaluate(()=>({set:JSON.parse(localStorage.getItem('gym-map-training-v1')).sets[0].id,queue:JSON.parse(localStorage.getItem('gym-map-sync-queue-v1'))[0].id}));
 assert.deepEqual(rollbackData,{set:'legacy-set',queue:'legacy-op'});
 console.log('Rolled back from '+currentVersion+' to 3.9.8 with data intact.');
 await legacy.close();legacyServer.close();await rm(legacyDir,{recursive:true,force:true});
}finally{await browser?.close();server.kill();}
