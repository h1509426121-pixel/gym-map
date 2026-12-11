// Mobile visual acceptance capture. Not a gate: it records the screens named in the product
// specification so a human can review layout, hierarchy and dark mode after a candidate build.
// Usage: node tests/visual-acceptance.mjs   (writes test-artifacts/visual-acceptance)
import {chromium} from 'playwright';
import {spawn} from 'node:child_process';
import {mkdir} from 'node:fs/promises';

const PORT=8770, ORIGIN=`http://127.0.0.1:${PORT}`, OUT='test-artifacts/visual-acceptance';
const server=spawn('python3',['-m','http.server',String(PORT),'--bind','127.0.0.1','--directory','dist'],{stdio:'ignore'});
const today=new Date().toISOString().slice(0,10);
const fixture={
  profiles:[{id:'self',name:'我'},{id:'fixture-a',name:'何',planTemplate:'he'},{id:'fixture-b',name:'玉',planTemplate:'yu'}],
  movements:[],
  sets:[
    {id:'set-today-1',profileId:'fixture-a',day:today,movementId:'preset:bench-press',movementName:'平板杠铃卧推',mode:'total',weight:60,reps:12,equipmentId:'eq-10',setType:'work',updatedAt:'u1'},
    {id:'set-today-2',profileId:'fixture-a',day:today,movementId:'preset:bench-press',movementName:'平板杠铃卧推',mode:'total',weight:65,reps:10,equipmentId:'eq-10',setType:'work',updatedAt:'u2'},
    {id:'set-old-1',profileId:'fixture-a',day:'2026-12-09',movementId:'preset:leg-press',movementName:'倒蹬',mode:'plates',weight:80,reps:12,equipmentId:'eq-20',setType:'work',updatedAt:'u3'},
  ],
  activities:[],
  sports:[{id:'sport-1',profileId:'fixture-a',day:today,sportName:'快走',durationMinutes:30,intensity:'medium',updatedAt:'u4'}],
  bodyStats:[
    {id:`body:fixture-a:${today}`,profileId:'fixture-a',day:today,weight:67.6,bodyFat:18.3,skeletalMuscle:31.8,chest:98,waist:80,hips:96,updatedAt:'b1'},
    {id:'body:fixture-a:2026-12-09',profileId:'fixture-a',day:'2026-12-09',weight:68.1,bodyFat:18.6,skeletalMuscle:31.6,updatedAt:'b2'},
  ],
  plans:[],
  correctionBackups:[],
  _localTrash:[{id:'trash-1',deletedAt:Date.now()-3600000,set:{id:'set-trash',profileId:'fixture-a',day:'2026-12-08',movementId:'preset:bench-press',movementName:'平板杠铃卧推',mode:'total',weight:55,reps:12,equipmentId:'eq-10',setType:'work',updatedAt:'u9'}}],
};
const shots=[];
let browser;
async function context(width,height,{localMode=true}={}){
  const ctx=await browser.newContext({viewport:{width,height},isMobile:true,deviceScaleFactor:2,hasTouch:true,serviceWorkers:'block'});
  await ctx.route('**/*',route=>{
    const u=new URL(route.request().url());
    if(u.origin===ORIGIN)return route.continue();
    if(u.pathname.endsWith('/rpc/gym_pull'))return route.fulfill({json:{items:[],server_seq:0}});
    if(u.pathname.endsWith('/rpc/gym_push'))return route.fulfill({json:{ok:true}});
    if(u.pathname.endsWith('/rpc/health_read'))return route.fulfill({json:{ok:true,body_measurements:[{measured_at:new Date(Date.now()-7200000).toISOString(),weight_kg:67.6,body_fat_pct:18.3,skeletal_muscle_mass_kg:31.8,muscle_mass_kg:48.2,fat_mass_kg:12.4}],daily_summaries:[{summary_date:today,sleep_minutes:430,sleep_deep_minutes:95,sleep_light_minutes:300,sleep_score:82,resting_hr_bpm:57}],last_sync_at:new Date(Date.now()-3600000).toISOString()}});
    return route.abort();
  });
  await ctx.addInitScript(({data,localMode})=>{
    if(localStorage.getItem('gym-map-training-v1'))return;
    localStorage.setItem('gym-map-training-v1',JSON.stringify(data));
    localStorage.setItem('gym-map-selected-trainee','fixture-a');
    localStorage.setItem('gym-map-sync-connected-v1','1');
    localStorage.setItem('gym-map-measurements-migrated-v1','1');
    if(localMode)localStorage.setItem('easy-pro-account-local-mode','1');
  },{data:fixture,localMode});
  return ctx;
}
async function ready(page,url=ORIGIN+'/?epaccount=0'){
  await page.goto(url);
  await page.waitForFunction(()=>window.EasyBoot?.readyState===true,null,{timeout:20000});
}
async function shot(page,dir,name){
  await page.waitForTimeout(250);
  const path=`${OUT}/${dir}/${name}.png`;
  await page.screenshot({path});
  shots.push(path);
  console.log('shot',path);
}
async function setTheme(page,theme){await page.evaluate(t=>{document.documentElement.dataset.theme=t;localStorage.setItem('easy-pro-theme',t);},theme);}
async function deviceFixture(page){
  await page.evaluate(()=>{
    const key='easypro_health_owner_v1';
    localStorage.setItem(key,'fixture-a');
    localStorage.setItem('easypro_health_sync_code_v1','x'.repeat(24));
    window.dispatchEvent(new StorageEvent('storage',{key}));
  });
}
async function openSettingsPage(page,section){
  if(!await page.locator('#easy-settings-dialog').evaluate(d=>d.open))await page.locator('#easy-open-settings').click();
  const back=page.locator('#easy-settings-back');
  if(await back.isVisible())await back.click();
  await page.locator('#easy-settings-scroll [data-settings-open="'+section+'"]').click();
  await page.locator('#easy-settings-dialog [data-settings-page="'+section+'"]').waitFor({state:'visible'});
}
async function leaveEntry(page){const finish=page.locator('#easy-finish-recording');if(await finish.isVisible())await finish.click();}

try{
  for(let i=0;i<40;i++){try{if((await fetch(ORIGIN+'/')).ok)break;}catch{}await new Promise(r=>setTimeout(r,200));}
  browser=await chromium.launch({headless:true});
  for(const dir of ['390-light','390-dark','320-light','430-light'])await mkdir(`${OUT}/${dir}`,{recursive:true});

  // 1-2: first launch and the account login page.
  {
    const ctx=await context(390,844,{localMode:false});const page=await ctx.newPage();
    await ready(page,ORIGIN+'/');
    await page.locator('#easy-login-dialog').waitFor({state:'visible'});
    await shot(page,'390-light','01-first-launch');
    await ctx.close();
  }
  {
    const ctx=await context(390,844,{localMode:false});const page=await ctx.newPage();
    await ready(page,ORIGIN+'/?epaccount=1');
    await page.locator('#easy-login-dialog').waitFor({state:'visible'});
    await shot(page,'390-light','02-login');
    await ctx.close();
  }

  for(const [dir,width,height,theme] of [['390-light',390,844,'light'],['390-dark',390,844,'dark'],['320-light',320,640,'light'],['430-light',430,932,'light']]){
    const ctx=await context(width,height);const page=await ctx.newPage();
    await ready(page);await setTheme(page,theme);
    const full=dir==='390-light';
    await page.locator('#view-recovery').click();
    await page.locator('#easy-recovery-dialog').waitFor({state:'visible'});
    await shot(page,dir,'03-recovery');
    await page.locator('#easy-recovery-map g[data-muscle="chest"] path').first().click();
    await page.locator('#easy-recovery-detail').waitFor({state:'visible'});
    await shot(page,dir,'04-recovery-detail');
    await page.locator('#view-journal').click();
    await page.locator('#journal-plan-banner').waitFor({state:'visible'});
    await shot(page,dir,'05-today');
    if(full){
      const plannedMove=page.locator('#journal-plan-banner [data-plan-move]').first();
      if(await plannedMove.count()){
        await plannedMove.click();
        await page.locator('#journal-set-form').waitFor({state:'visible'});
        await shot(page,dir,'06-recording');
        await leaveEntry(page);
      }
      else console.log('skip 06-recording: this fixture has no planned move today');
      await page.locator('#view-plan').click();
      await page.locator('#journal-plan-panel').waitFor({state:'visible'});
      await shot(page,dir,'07-week-plan');
      await page.locator('#view-map').click();
      await page.locator('#map-panel').waitFor({state:'visible'});
      await shot(page,dir,'08-map');
      await page.locator('#easy-map-back').click();
      await page.locator('#view-data').click();
      await page.locator('#journal-data-panel').waitFor({state:'visible'});
      await shot(page,dir,'09-data');
      await page.locator('#ep-body-open').click();
      await page.locator('#journal-measurements').waitFor({state:'visible'});
      await shot(page,dir,'10-body-detail');
      await page.locator('#measure-back-data').click();
      await page.locator('#view-data').click();
      await page.locator('#ep-body-record').click();
      await page.locator('#measure-quick').waitFor({state:'visible'});
      await shot(page,dir,'11-body-quick');
      await page.locator('#measure-quick-close').click();
      await page.locator('#journal-open-history').click();
      await page.locator('#journal-history-panel').waitFor({state:'visible'});
      await shot(page,dir,'12-history');
      await page.locator('#journal-back-data').click();
      await page.evaluate(()=>document.getElementById('view-health')?.click());
      await page.locator('#journal-health').waitFor({state:'visible'});
      await shot(page,dir,'13-nutrition');
      await leaveEntry(page);
      await page.locator('#view-journal').click();
      await deviceFixture(page);
      await page.locator('#easy-open-settings').click();
      await page.locator('#easy-settings-dialog').waitFor({state:'visible'});
      await shot(page,dir,'14-settings-home');
      await openSettingsPage(page,'account');
      await shot(page,dir,'15-settings-account');
      await page.locator('#easy-settings-back').click();
      const deviceRow=page.locator('#easy-settings-device-row');
      if(await deviceRow.isVisible()){
        await deviceRow.click();
        await page.locator('#easy-settings-dialog [data-settings-page="device"]').waitFor({state:'visible'});
        await shot(page,dir,'16-settings-device');
      }
      else console.log('skip 16-settings-device: device row hidden for this fixture');
      await openSettingsPage(page,'privacy');
      await shot(page,dir,'17-settings-privacy');
      await openSettingsPage(page,'sync');
      await shot(page,dir,'18-settings-sync');
      const trash=page.locator('#easy-trash-panel');
      if(await trash.getAttribute('open')===null)await trash.locator(':scope > summary').click();
      await shot(page,dir,'19-settings-trash');
      await openSettingsPage(page,'backup');
      await shot(page,dir,'20-settings-backup');
      await page.locator('#easy-close-settings').click();
    }else{
      await page.locator('#view-data').click();
      await page.locator('#journal-data-panel').waitFor({state:'visible'});
      await shot(page,dir,'09-data');
      await page.locator('#easy-open-settings').click();
      await page.locator('#easy-settings-dialog').waitFor({state:'visible'});
      await shot(page,dir,'14-settings-home');
      await page.locator('#easy-close-settings').click();
    }
    await ctx.close();
  }
  console.log('captured',shots.length,'screenshots');
}finally{
  await browser?.close();
  server.kill();
}
