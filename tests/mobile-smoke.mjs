import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
const server=spawn('python3',['-m','http.server','8765','--bind','127.0.0.1','--directory','dist'],{stdio:'ignore'});
let browser;
try{
 for(let i=0;i<30;i++){try{if((await fetch('http://127.0.0.1:8765/')).ok)break;}catch{}await new Promise(r=>setTimeout(r,200));}
 browser=await chromium.launch({headless:true});
 const context=await browser.newContext({viewport:{width:360,height:800},isMobile:true,deviceScaleFactor:2,hasTouch:true});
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
 await el('view-data').click();
 await el('journal-week-report-content').waitFor({state:'visible'});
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
 assert.deepEqual(errors,[]);
 console.log('Mobile flow passed: boot, recording, default reps, per-user timer and records, week report, body, plan, health, map, navigation and overflow.');
}finally{await browser?.close();server.kill();}
