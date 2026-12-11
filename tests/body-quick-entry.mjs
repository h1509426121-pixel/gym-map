// Body data reliability: per-metric overview, partial saves, drafts, offline persistence, the existing
// sync queue and trainee isolation, driven through the real manual entry form. Only the fixture origin is served.
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdir} from 'node:fs/promises';

const PORT=8768, ORIGIN=`http://127.0.0.1:${PORT}`;
const server=spawn('python3',['-m','http.server',String(PORT),'--bind','127.0.0.1','--directory','dist'],{stdio:'ignore'});
let browser;
try{
  for(let i=0;i<40;i++){try{if((await fetch(ORIGIN+'/')).ok)break;}catch{}await new Promise(r=>setTimeout(r,200));}
  browser=await chromium.launch({headless:true});
  const context=await browser.newContext({viewport:{width:390,height:800},isMobile:true,deviceScaleFactor:2,hasTouch:true,serviceWorkers:'block'});
  let pushes=0;const pushed=[];
  await context.route('**/*',route=>{
    const url=new URL(route.request().url());
    if(url.origin===ORIGIN)return route.continue();
    if(url.pathname.endsWith('/rpc/gym_pull'))return route.fulfill({json:{items:[],server_seq:0}});
    if(url.pathname.endsWith('/rpc/gym_push')){pushes++;pushed.push(route.request().postData()||'');return route.fulfill({json:{ok:true}});}
    return route.abort();
  });
  await context.addInitScript(()=>{
    if(localStorage.getItem('gym-map-training-v1'))return;
    const pad=n=>String(n).padStart(2,'0');
    const iso=offset=>{const d=new Date();d.setDate(d.getDate()-offset);return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());};
    const yesterday=iso(1);
    localStorage.setItem('gym-map-training-v1',JSON.stringify({profiles:[{id:'self',name:'我'},{id:'fixture-a',name:'何',planTemplate:'he'},{id:'fixture-b',name:'玉',planTemplate:'yu'}],movements:[],sets:[],activities:[],sports:[],bodyStats:[{id:'body:fixture-a:'+yesterday,profileId:'fixture-a',day:yesterday,bodyFat:18,skeletalMuscle:30,entryType:'body',updatedAt:'b1'}],plans:[],correctionBackups:[]}));
    localStorage.setItem('gym-map-selected-trainee','fixture-a');
    localStorage.setItem('gym-map-sync-connected-v1','1');
    localStorage.setItem('gym-map-measurements-migrated-v1','1');
  });
  const page=await context.newPage();
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(ORIGIN+'/');
  await page.locator('#view-data').click();
  await page.locator('#ep-body-open').waitFor({state:'visible'});

  const metrics=()=>page.locator('#ep-body-metrics').innerText();
  const entry=async()=>{await page.locator('#ep-body-open').click();await page.locator('#measure-form').waitFor({state:'visible'});};
  const field=key=>page.locator('#measure-'+key);
  const save=async()=>{await page.locator('#measure-save').click();await page.waitForFunction(()=>document.querySelector('#measure-feedback')?.textContent==='已保存',null,{timeout:10000});};
  const overview=async()=>{await page.locator('#view-data').click();await page.locator('#ep-body-open').waitFor({state:'visible'});};
  // 骨骼肌量与围度位于“更多指标”折叠区内，先展开再填写。
  const more=async()=>{const box=page.locator('#measure-more');if(await box.getAttribute('open')===null)await box.locator('summary').click();};
  const today=await page.evaluate(()=>{const d=new Date(),p=n=>String(n).padStart(2,'0');return d.getFullYear()+'-'+p(d.getMonth()+1)+'-'+p(d.getDate());});

  // Each metric already reads its own latest record; an unrecorded metric stays empty.
  let text=await metrics();
  assert.match(text,/体脂率/);assert.match(text,/18 %/);assert.match(text,/骨骼肌量/);assert.match(text,/30 kg/);assert.match(text,/体重[\s\S]*未记录/);
  // Weight only: the older body-fat and muscle readings must stay visible.
  await entry();assert.equal(await field('date').inputValue(),today);
  await field('weight').fill('70.5');await save();await overview();
  text=await metrics();
  assert.match(text,/70\.5 kg/);assert.match(text,/18 %/);assert.match(text,/30 kg/);
  // Same-day follow-ups keep earlier values of the same day.
  await entry();assert.equal(await field('weight').inputValue(),'70.5');
  await field('bodyFat').fill('17.5');await save();await overview();
  text=await metrics();
  assert.match(text,/70\.5 kg/);assert.match(text,/17\.5 %/);assert.match(text,/30 kg/);
  await entry();await more();await field('skeletalMuscle').fill('31');await save();await overview();
  text=await metrics();
  assert.match(text,/70\.5 kg/);assert.match(text,/17\.5 %/);assert.match(text,/31 kg/);
  // An explicit clear removes only that metric.
  await entry();await field('weight').fill('');await save();await overview();
  text=await metrics();
  assert.match(text,/体重[\s\S]*未记录/);assert.match(text,/17\.5 %/);assert.match(text,/31 kg/);
  // A history date can be backfilled and keeps its own date.
  const past=await page.evaluate(()=>{const d=new Date();d.setDate(d.getDate()-3);const p=n=>String(n).padStart(2,'0');return d.getFullYear()+'-'+p(d.getMonth()+1)+'-'+p(d.getDate());});
  await entry();
  await field('date').fill(past);
  await more();
  await field('waist').fill('80');await save();await overview();
  assert.match(await metrics(),/腰围[\s\S]*80 cm/);
  // A draft survives leaving the page and reopening the app.
  await entry();await field('date').fill(today);await more();await field('chest').fill('100');
  await page.reload();
  await page.locator('#view-data').click();
  await entry();
  assert.equal(await field('chest').inputValue(),'100','the unsaved draft must be restored');
  // Offline save writes locally, queues the existing sync operation and survives a restart.
  await context.setOffline(true);
  await more();await field('hips').fill('95');await save();
  const queued=await page.evaluate(()=>Object.keys(JSON.parse(localStorage.getItem('gym-map-training-v1'))._syncOutbox||{}).filter(k=>k.startsWith('activity:body:fixture-a:')));
  assert.ok(queued.length>=1,'an offline body record must wait in the existing sync queue');
  await context.setOffline(false);
  await overview();
  assert.match(await metrics(),/95 cm/);
  await page.reload();
  await page.locator('#view-data').click();
  await page.locator('#ep-body-open').waitFor({state:'visible'});
  text=await metrics();
  assert.match(text,/17\.5 %/);assert.match(text,/31 kg/);assert.match(text,/80 cm/);assert.match(text,/95 cm/);
  // Reconnecting uploads the queued body records through the existing push path.
  await page.waitForTimeout(2000);
  assert.ok(pushes>0,'body records must be uploaded through the existing push path');
  assert.ok(pushed.some(body=>body.includes('body:fixture-a:')),'the upload must carry the body records');
  // Switching trainee never shows another trainee's body data.
  await page.locator('#easy-person-avatar').click();
  await page.locator('#journal-person-switcher [data-choose-person="fixture-b"]').click();
  await page.waitForFunction(()=>window.GymJournal.navigationState().profileId==='fixture-b');
  await overview();
  text=await metrics();
  assert.match(text,/体重[\s\S]*未记录/);assert.match(text,/体脂率[\s\S]*未记录/);assert.match(text,/骨骼肌量[\s\S]*未记录/);
  assert.ok(!/17\.5|31 kg|80 cm/.test(text),'another trainee must never appear');
  // Dark mode and a narrow screen keep the overview readable.
  await page.evaluate(()=>{document.documentElement.dataset.theme='dark';});
  await page.setViewportSize({width:320,height:800});
  await mkdir('test-artifacts/body',{recursive:true});
  await page.screenshot({path:'test-artifacts/body/overview-dark-320.png'});
  assert.deepEqual(errors,[],'no script error during the body flow');
  console.log('Body data regression passed: per-metric overview, partial saves, drafts, offline, sync queue and trainee isolation.');
}finally{
  await browser?.close();
  server.kill();
}
