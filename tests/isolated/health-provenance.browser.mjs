// Device-data provenance regression against the real built page and the real
// business functions. A stateful in-browser fake implements only the deployed
// health read contract; no production project is contacted.
//
// Run with Playwright installed:
//   node tests/isolated/health-provenance.browser.mjs
import {chromium} from 'playwright';
import {spawn} from 'node:child_process';
import {expand,selectValue} from '../ui-driver.mjs';

const PORT=8795;
const ORIGIN=`http://127.0.0.1:${PORT}`;
const UUID=(n)=>`${String(n).repeat(8)}-0000-4000-8000-${String(n).repeat(12)}`;
const A={id:UUID(1),phone:'13800000001',email:'p8613800000001@phone.easypro.local',password:'alpha-password-1',name:'甲',legacy:'aaaaaaaa-0000-4000-8000-00000000000a'};
const B={id:UUID(2),phone:'13800000002',email:'p8613800000002@phone.easypro.local',password:'bravo-password-2',name:'乙',legacy:'bbbbbbbb-0000-4000-8000-00000000000b'};
const ACCOUNTS=[A,B];
const DEVICE_OWNER=UUID(7);
const DEVICE_OWNER_B=UUID(8);
const SERVER_KEY='easy-pro-account-scope:';
const DEVICE_CACHE='easypro_health_device_snapshot_v1';
const REVOKED_CACHE='easypro_health_revoked_v1';

// The newest record deliberately has no fat_mass_kg, and the same measurement
// is delivered twice with different revisions, as a repeated import would be.
const BODY_ROWS=[
  {measured_at:'2026-12-11T00:30:00+08:00',source:'xiaomi_scale',source_record_id:'rec-1',device:'scale-abc',device_id:'dev-9911',
    recorded_timezone:'Asia/Shanghai',units:{weight_kg:'kg',body_fat_pct:'%'},time_precision:'exact',
    updated_at:'2026-12-11T09:00:00+00:00',weight_kg:68.6,body_fat_pct:18.3,skeletal_muscle_mass_kg:31.8,muscle_mass_kg:52.1,
    bmi:22.4,muscle_rate_pct:44.5,bone_mass_kg:3.1,visceral_fat_level:6,basal_metabolism_kcal:1520,body_score:88,whr:0.84},
  {measured_at:'2026-12-11T00:30:00+08:00',source:'xiaomi_scale',source_record_id:'rec-1',device:'scale-abc',time_precision:'exact',
    updated_at:'2026-12-11T08:00:00+00:00',weight_kg:68.0,body_fat_pct:18.0,skeletal_muscle_mass_kg:31.0},
  {measured_at:'2026-12-10T07:00:00+08:00',source:'xiaomi_scale',source_record_id:'rec-0',device:'scale-abc',time_precision:'exact',
    updated_at:'2026-12-10T09:00:00+00:00',weight_kg:69.2,body_fat_pct:18.9,fat_mass_kg:13},
  ...Array.from({length:12},(_,index)=>({measured_at:new Date(Date.parse('2026-11-20T07:00:00+08:00')-index*86400000).toISOString().replace('Z','+00:00'),
    source:'xiaomi_scale',source_record_id:'rec-old-'+index,device:'scale-abc',device_id:'dev-9911',recorded_timezone:'Asia/Shanghai',
    time_precision:'exact',updated_at:'2026-11-20T09:00:00+00:00',weight_kg:70+index*0.1})),
];
const DAILY_ROWS=[
  {summary_date:'2026-12-10',source:'xiaomi_band',steps:8123,sleep_minutes:430,sleep_deep_minutes:90,sleep_light_minutes:300,
    sleep_rem_minutes:40,sleep_awake_minutes:12,sleep_score:81,resting_hr_bpm:57},
];
// The second account owns different device rows, so a leak between accounts is visible.
const B_BODY_ROWS=[
  {measured_at:'2026-12-11T06:00:00+08:00',source:'mi_fitness_cloud',device:'band-xyz',device_id:'dev-2200',
    updated_at:'2026-12-11T09:00:00+00:00',weight_kg:61.2,body_fat_pct:21.4,skeletal_muscle_mass_kg:29.1},
];
const LAST_SYNC='2026-12-11T09:05:00+00:00';

const healthRequests=[];
const tokens=new Map();
let tokenSerial=0;
const userOf=token=>tokens.get(token)??null;
const authOf=req=>userOf((req.headers()['authorization']??'').replace(/^Bearer\s+/i,''));
function json(route,status,body){
  return route.fulfill({status,contentType:'application/json',headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'*'},body:JSON.stringify(body)});
}
function session(account){
  const token=`access-${++tokenSerial}-${account.id}`;
  tokens.set(token,account);
  const now=Math.floor(Date.now()/1000);
  return {access_token:token,token_type:'bearer',expires_in:3600,expires_at:now+3600,refresh_token:`refresh-${account.id}`,user:{id:account.id,aud:'authenticated',role:'authenticated',phone:account.phone,app_metadata:{},user_metadata:{}}};
}
const claimed=new Set();
const serverRows=new Map(ACCOUNTS.map(account=>[account.id,new Map()]));
const serverSeq=new Map(ACCOUNTS.map(account=>[account.id,0]));
function seed(account,kind,itemId,payload){
  const seq=serverSeq.get(account.id)+1;serverSeq.set(account.id,seq);
  serverRows.get(account.id).set(`${kind}:${itemId}`,{kind,item_id:itemId,payload,deleted:false,seq,updated_at:new Date().toISOString()});
}
for(const account of ACCOUNTS)seed(account,'profile',account.legacy,{id:account.legacy,name:account.name,updatedAt:'seed'});

const routeFixture=async route=>{
  const req=route.request(),url=new URL(req.url());
  if(url.origin===ORIGIN)return route.continue();
  if(req.method()==='OPTIONS')return route.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'*'}});
  const path=url.pathname;
  if(path==='/functions/v1/easy-phone-auth'){
    let body={};try{body=JSON.parse(req.postData()||'{}');}catch{}
    if(body.action==='register')return json(route,200,{ok:true});
    const known=ACCOUNTS.find(account=>account.phone===body.phone);
    return json(route,200,{ok:true,email:known?known.email:'p'+String(body.phone??'').replace(/^\+/,'')+'@phone.easypro.local'});
  }
  if(path==='/auth/v1/token'||path==='/auth/v1/signup'){
    let body={};try{body=JSON.parse(req.postData()||'{}');}catch{}
    const account=ACCOUNTS.find(item=>item.email===body.email&&item.password===body.password)??null;
    if(!account)return json(route,400,{error:'invalid_grant',error_description:'Invalid login credentials'});
    return json(route,200,session(account));
  }
  if(path==='/auth/v1/user'){
    const account=authOf(req);
    if(!account)return json(route,401,{message:'invalid token'});
    return json(route,200,{id:account.id,aud:'authenticated',role:'authenticated',phone:account.phone,app_metadata:{},user_metadata:{}});
  }
  if(path==='/auth/v1/logout')return route.fulfill({status:204,headers:{'access-control-allow-origin':'*'}});
  if(path.startsWith('/rest/v1/rpc/')){
    const account=authOf(req);
    if(!account)return json(route,401,{code:'42501',message:'invalid token'});
    const method=path.slice('/rest/v1/rpc/'.length);
    let body={};try{body=JSON.parse(req.postData()||'{}');}catch{}
    if(method==='easy_v2_me')return json(route,200,{user_id:account.id,name:account.name,role:'member',legacy_profile_id:account.legacy,must_change_password:false,activation_expired:false});
    if(method==='easy_v2_partners')return json(route,200,[]);
    if(method==='easy_v2_legacy_upgrade'){
      if(body.p_apply)claimed.add(account.id);
      return json(route,200,{owner_id:account.id,...(claimed.has(account.id)?{state:'claimed',count:1}:{state:'ready',label:account.name})});
    }
    if(method==='easy_v2_pull'){
      const since=Number(body.p_since)||0,limit=Number(body.p_limit)||100;
      const items=[...serverRows.get(account.id).values()].filter(row=>row.seq>since).sort((a,b)=>a.seq-b.seq);
      return json(route,200,{owner_id:account.id,server_seq:serverSeq.get(account.id),has_more:items.length>limit,items:items.slice(0,limit)});
    }
    if(method==='easy_v2_push'){
      const applied=[];
      for(const op of Array.isArray(body.p_ops)?body.p_ops:[]){
        const seq=serverSeq.get(account.id)+1;serverSeq.set(account.id,seq);
        serverRows.get(account.id).set(`${op.kind}:${op.item_id}`,{kind:op.kind,item_id:op.item_id,payload:op.deleted?{}:op.payload,deleted:!!op.deleted,seq,updated_at:new Date().toISOString()});
        applied.push({kind:op.kind,item_id:op.item_id,seq});
      }
      return json(route,200,{owner_id:account.id,applied});
    }
    if(method==='easy_v2_health_read'){
      healthRequests.push({account:account.id,from:body.p_from,to:body.p_to,limit:body.p_limit});
      if(account.id===B.id)return json(route,200,{ok:true,owner_id:account.id,binding:'bound',health_owner_id:DEVICE_OWNER_B,body_measurements:B_BODY_ROWS,daily_summaries:[],last_sync_at:LAST_SYNC});
      return json(route,200,{ok:true,owner_id:account.id,binding:'bound',health_owner_id:DEVICE_OWNER,body_measurements:BODY_ROWS,daily_summaries:DAILY_ROWS,last_sync_at:LAST_SYNC});
    }
    return json(route,404,{message:'unknown rpc'});
  }
  return route.fulfill({status:404,body:'not found'});
};

const server=spawn('python3',['-m','http.server',String(PORT),'--bind','127.0.0.1','--directory','dist'],{stdio:'ignore'});
const browser=await chromium.launch({headless:true});
let failed=0;
const check=(name,ok,detail='')=>{console.log((ok?'PASS  ':'FAIL  ')+name+(ok?'':' :: '+detail));if(!ok)failed++;};
const waitFor=async(fn,timeout=15000)=>{const end=Date.now()+timeout;while(Date.now()<end){if(await fn())return true;await new Promise(r=>setTimeout(r,150));}return false;};

const text=async(page,id)=>(await page.locator('#'+id).textContent()).trim();
const deviceState=page=>page.evaluate(()=>window.GymJournal.deviceHealthStatus());
const waitDevice=async(page,state)=>waitFor(async()=>(await deviceState(page))?.state===state,20000);
const openDevicePanel=async page=>{
  await waitDevice(page,'connected');
  await waitFor(async()=>page.evaluate(()=>{
    const opened=window.GymJournal.openDeviceMeasurements();
    const panel=document.getElementById('measure-device-panel');
    return Boolean(opened&&panel&&!panel.hidden);
  }),10000);
  await page.locator('#measure-device-panel').waitFor({state:'visible',timeout:10000});
};
async function openAccountDevice(timezoneId='Asia/Shanghai'){
  const context=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block',timezoneId});
  await context.route('**/*',routeFixture);
  const page=await context.newPage();
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(ORIGIN+'/?epaccount=1&epupgrade=1');
  await page.locator('#view-journal').waitFor({state:'visible',timeout:15000});
  const dialog=page.locator('#easy-login-dialog');
  await page.waitForFunction(()=>{const d=document.getElementById('easy-login-dialog'),local=document.getElementById('easy-login-local');return !d?.open||Boolean(local&&!local.disabled);},{timeout:15000});
  if(!await dialog.evaluate(d=>d.open)){
    await page.locator('#easy-open-settings').click();
    await page.locator('#easy-settings-dialog').waitFor({state:'visible',timeout:15000});
    const row=page.locator('#easy-settings-scroll [data-settings-open="account"]');
    if(await row.isVisible())await row.click();
    await page.locator('#easy-settings-page-account').waitFor({state:'visible',timeout:15000});
    await page.locator('#easy-account-card [data-account-action="login"]').click();
    await dialog.waitFor({state:'visible',timeout:15000});
  }
  await page.locator('#easy-login-phone').fill(A.phone.replace('+86',''));
  await page.locator('#easy-login-password').fill(A.password);
  await page.locator('#easy-login-submit').click();
  if(!claimed.has(A.id)){
    const claim=page.locator('#easy-login-claim');
    await claim.waitFor({state:'visible',timeout:15000});
    await claim.click();
  }
  const ok=await waitFor(async()=>Boolean(await page.evaluate(()=>window.EasyAccountScope?.owner??null).catch(()=>null)),15000);
  await page.evaluate(()=>{const d=document.getElementById('easy-login-dialog');if(d.open)d.close();});
  await page.locator('#easy-close-settings').click({timeout:2000}).catch(()=>{});
  return {context,page,errors,ok};
}
// The same browser storage switches to another verified account through the
// real settings page, so an account-scoped state can be observed on both sides.
async function switchAccount(page,account){
  await page.evaluate(()=>{const d=document.getElementById('easy-login-dialog');if(d?.open)d.close();});
  await page.locator('#easy-open-settings').click();
  await page.locator('#easy-settings-dialog').waitFor({state:'visible',timeout:15000});
  const row=page.locator('#easy-settings-scroll [data-settings-open="account"]');
  if(await row.isVisible())await row.click();
  await page.locator('#easy-settings-page-account').waitFor({state:'visible',timeout:15000});
  await page.getByRole('button',{name:'切换账户',exact:true}).click();
  const dialog=page.locator('#easy-login-dialog');
  await dialog.waitFor({state:'visible',timeout:15000});
  await page.locator('#easy-login-phone').fill(account.phone.replace('+86',''));
  await page.locator('#easy-login-password').fill(account.password);
  await page.locator('#easy-login-submit').click();
  if(!claimed.has(account.id)){
    const claim=page.locator('#easy-login-claim');
    await claim.waitFor({state:'visible',timeout:15000});
    await claim.click();
  }
  const ok=await waitFor(async()=>String(await page.evaluate(()=>window.EasyAccountScope?.owner??'')).toLowerCase()===account.id.toLowerCase(),20000);
  await page.evaluate(()=>{const d=document.getElementById('easy-login-dialog');if(d?.open)d.close();});
  await page.locator('#easy-close-settings').click({timeout:2000}).catch(()=>{});
  return ok;
}

try{
  for(let i=0;i<40;i++){try{if((await fetch(ORIGIN+'/')).ok)break;}catch{}await new Promise(r=>setTimeout(r,200));}

  // ---- account authorization, viewer in the recording timezone
  const shanghai=await openAccountDevice('Asia/Shanghai');
  await openDevicePanel(shanghai.page);
  const provenance=await text(shanghai.page,'measure-device-provenance-detail');
  check('provenance keeps source, device, original record id and time precision',
    provenance.includes('小米体脂秤')&&provenance.includes('xiaomi_scale')&&provenance.includes('scale-abc')&&provenance.includes('rec-1')&&provenance.includes('exact'),provenance);
  const provenanceLine=await text(shanghai.page,'measure-device-provenance');
  check('the card states the source in one short line and keeps raw identifiers collapsed',
    provenanceLine==='来源：小米体脂秤'&&await shanghai.page.locator('#measure-device-provenance-more').evaluate(d=>!d.open),provenanceLine);
  check('a metric the device did not provide is shown as unknown, not derived',
    await text(shanghai.page,'measure-device-muscle')==='—'&&(await text(shanghai.page,'measure-device-missing-note')).includes('脂肪量'),
    JSON.stringify({fat:await text(shanghai.page,'measure-device-muscle'),note:await text(shanghai.page,'measure-device-missing-note')}));
  check('the newest revision of a repeated import is the one displayed',
    await text(shanghai.page,'measure-device-weight')==='68.6',await text(shanghai.page,'measure-device-weight'));
  await shanghai.page.locator('#measure-device-more > summary').click();
  check('further device metrics are shown with their own units',
    await text(shanghai.page,'measure-device-bmi')==='22.4'&&await text(shanghai.page,'measure-device-bone')==='3.1'&&
    await text(shanghai.page,'measure-device-visceral')==='6'&&await text(shanghai.page,'measure-device-basal')==='1520'&&
    await text(shanghai.page,'measure-device-muscle-mass')==='52.1'&&await text(shanghai.page,'measure-device-steps')==='8123',
    JSON.stringify({bmi:await text(shanghai.page,'measure-device-bmi'),bone:await text(shanghai.page,'measure-device-bone'),steps:await text(shanghai.page,'measure-device-steps')}));
  const bodyDate=await text(shanghai.page,'measure-device-body-date');
  check('the measurement time is shown in its recorded offset',bodyDate.includes('12月11日')&&bodyDate.includes('UTC+08:00')&&!bodyDate.includes('本机时区显示为'),bodyDate);
  const history=await shanghai.page.locator('#measure-device-history-list').textContent();
  check('history rows keep their source and device',history.includes('小米体脂秤')&&history.includes('设备 scale-abc')&&history.includes('脂肪量 13 kg'),history.slice(0,200));
  check('a repeated import is listed once',(history.match(/00:30/g)??[]).length===1,history.slice(0,200));
  check('the sleep breakdown sits under the cards instead of stretching them',
    await shanghai.page.evaluate(()=>!document.querySelector('.measure-device-metric #measure-device-sleep-detail'))&&
    (await text(shanghai.page,'measure-device-sleep-detail')).includes('深睡'),
    await text(shanghai.page,'measure-device-sleep-detail'));
  check('the weight trend states its range in text instead of drawing it over the plot',
    /^最低 \d+\.\d kg · 最高 \d+\.\d kg$/.test(await text(shanghai.page,'measure-device-chart-note')),
    await text(shanghai.page,'measure-device-chart-note'));

  // ---- same data, viewer in another timezone
  const utc=await openAccountDevice('UTC');
  await openDevicePanel(utc.page);
  const utcDate=await text(utc.page,'measure-device-body-date');
  check('the recorded day does not move with the viewer timezone',
    utcDate.includes('12月11日')&&utcDate.includes('UTC+08:00')&&utcDate.includes('本机时区显示为 12月10日'),utcDate);
  check('provenance is identical across viewer timezones',
    (await text(utc.page,'measure-device-provenance-detail'))===provenance,await text(utc.page,'measure-device-provenance-detail'));

  // ---- the first account device, used for the cache and lifecycle checks
  const first=shanghai;
  check('device one signs in to the verified account',first.ok);
  check('the account path shows the same provenance',(await text(first.page,'measure-device-provenance-detail'))===provenance,await text(first.page,'measure-device-provenance-detail'));
  const snapshotKey=SERVER_KEY+A.id.toLowerCase()+':'+DEVICE_CACHE;
  const snapshot=await first.page.evaluate(key=>JSON.parse(localStorage.getItem(key)||'null'),snapshotKey);
  const range=healthRequests.at(-1);
  const rangeDays=range?Math.round((Date.parse(range.to)-Date.parse(range.from))/86400000):-1;
  check('the account read asks for the imported 90 days',rangeDays===89&&Number(range?.limit)>0&&Number(range?.limit)<=500,JSON.stringify(range));
  const moreDetails=first.page.locator('#measure-device-more');
  if(!(await moreDetails.evaluate(d=>d.open)))await moreDetails.locator('> summary').click();
  await first.page.locator('#measure-device-history-list').waitFor({state:'attached',timeout:10000});
  const accountHistory=(await first.page.locator('#measure-device-history-list').textContent())??'';
  check('the account history keeps the device identity and the recorded zone',
    accountHistory.includes('dev-9911')&&accountHistory.includes('Asia/Shanghai'),accountHistory.slice(0,240));
  const toggle=first.page.locator('#measure-device-history-list button');
  check('a long history is collapsed and can be expanded',await toggle.count()===1&&/显示全部/.test(await toggle.first().textContent()));
  // The panel is not on screen in this fixture page, so the control is activated through the DOM.
  await first.page.evaluate(()=>document.querySelector('#measure-device-history-list button')?.click());
  const expanded=await first.page.locator('#measure-device-history-list .measure-device-row').count();
  check('expanding shows every imported record',expanded>=14,'rows='+expanded);
  check('the account snapshot keeps the raw device payload',
    snapshot?.payload?.body_measurements?.[0]?.source==='xiaomi_scale'&&snapshot?.payload?.body_measurements?.[0]?.device==='scale-abc',
    JSON.stringify(snapshot?.payload?.body_measurements?.[0]??null));
  const second=await openAccountDevice();
  check('device two signs in to the same account',second.ok);
  await openDevicePanel(second.page);
  check('a second device receives the same provenance from the cloud',
    (await text(second.page,'measure-device-provenance-detail'))===provenance&&await text(second.page,'measure-device-weight')==='68.6',
    JSON.stringify({provenance:await text(second.page,'measure-device-provenance-detail'),weight:await text(second.page,'measure-device-weight')}));

  // ---- the data-page overview: one batch line per measurement, nothing leaving its column
  await second.page.locator('#view-data').click();
  await second.page.locator('#ep-body-metrics .ep-data-batch').first().waitFor({state:'visible',timeout:10000});
  const overview=await second.page.evaluate(()=>{
    const box=document.getElementById('ep-body-metrics');
    const limit=box.getBoundingClientRect();
    const parts=[...box.querySelectorAll('.ep-data-metric,.ep-data-batch-meta > span')].filter(n=>n.getClientRects().length);
    return {
      batches:box.querySelectorAll('.ep-data-batch').length,
      outside:parts.filter(n=>{const r=n.getBoundingClientRect();return r.left<limit.left-1||r.right>limit.right+1;}).length,
      meta:[...box.querySelectorAll('.ep-data-batch-meta')].map(n=>n.textContent),
      text:box.textContent,
    };
  });
  check('the overview states each measurement once and keeps every line inside the section',
    overview.batches>=1&&overview.outside===0&&/68\.6 kg/.test(overview.text)&&
    overview.meta.some(m=>m.includes('UTC+08:00')&&m.includes('小米体脂秤')),
    JSON.stringify(overview));

  // ---- one read-only view per day: the manual value and the device value stay side by side
  await second.page.locator('#ep-body-record').click();
  await second.page.locator('#measure-quick').waitFor({state:'visible',timeout:10000});
  await second.page.locator('#measure-date').fill('2026-12-11');
  await second.page.locator('#measure-weight').fill('70.5');
  await second.page.locator('#measure-save').click();
  await second.page.locator('#measure-quick').waitFor({state:'hidden',timeout:10000});
  const trendNote=(await second.page.locator('#ep-body-trend-note').textContent())??'';
  check('the overview trend states both sources for the same day',
    /手动 1 次/.test(trendNote)&&/设备 \d+ 次/.test(trendNote)&&await second.page.locator('#ep-body-trend').isVisible(),trendNote);
  await second.page.locator('#ep-body-open').click();
  await second.page.locator('#measure-mode-manual').click();
  await second.page.locator('#measure-chart').waitFor({state:'visible',timeout:10000});
  const chartText=(await second.page.locator('#measure-chart').textContent())??'';
  check('the body page lists the manual and the device value of one day without choosing between them',
    chartText.includes('来源对照')&&/手动 70\.5 kg/.test(chartText)&&/设备 68\.6 kg（小米体脂秤）/.test(chartText)&&chartText.includes('线：手动记录'),chartText.slice(0,300));
  check('the body page chart draws the device series as its own points',await second.page.locator('#measure-chart canvas').count()===1);
  await second.page.locator('#measure-back-data').click();
  await second.page.locator('#journal-open-health').click();
  await second.page.locator('#journal-health').waitFor({state:'visible',timeout:15000});
  const healthTrend=(await second.page.locator('#health-trend').textContent())??'';
  check('the nutrition trend shows device weight as its own points and keeps it out of the average',
    healthTrend.includes('空心点：设备')&&healthTrend.includes('设备值只作对照，不参与目标计算。'),healthTrend.slice(0,300));
  const manualCopy=(await second.page.locator('#health-manual-details').textContent())??'';
  check('the manual nutrition form states the whole-day total and what meals do not cover',
    manualCopy.includes('这里填写的是当天总量（已包含上面记录的餐食），不是额外补充量')&&manualCopy.includes('餐食只累计热量、蛋白质、碳水、脂肪'),manualCopy.slice(0,200));
  check('the meal part of the day is stated above the form',(await text(second.page,'health-manual-meals'))==='还没有记录餐食。',await text(second.page,'health-manual-meals'));
  // A saved personal goal takes its reference weight from the manual record
  // only; the device readings on the same day never enter the calculation.
  await expand(second.page,'#health-nutrition-settings');
  await expand(second.page,'#health-settings');
  await second.page.locator('#health-height').fill('178');
  await second.page.locator('#health-birth-year').fill(String(new Date().getFullYear()-30));
  await selectValue(second.page,'health-sex','m');
  await second.page.locator('#health-adult').check();
  await second.page.locator('#health-profile button[type="submit"]').click();
  const manualReference=await waitFor(async()=>(await text(second.page,'health-weight-source')).includes('身体记录 · 2026-12-11'),15000);
  check('the reference weight for a goal still comes from the manual record',manualReference,await text(second.page,'health-weight-source'));

  // ---- authorization lifecycle: cancel keeps history, a later read re-authorizes
  const manualBefore=await first.page.evaluate(()=>JSON.parse(localStorage.getItem('gym-map-measurements-v1')||'[]').length);
  check('an authorized device offers the cancel action',await first.page.locator('#measure-device-revoke').isVisible());
  await first.page.evaluate(()=>{window.EasyInteraction.confirm=async()=>true;});
  await first.page.locator('#measure-device-revoke').click();
  const revokedState=await first.page.evaluate(()=>({
    badge:document.getElementById('measure-device-badge')?.textContent??'',
    note:document.getElementById('measure-device-auth-note')?.textContent??'',
    weight:document.getElementById('measure-device-weight')?.textContent??'',
    snapshot:localStorage.getItem('easy-pro-account-scope:'+window.EasyAccountScope.owner.toLowerCase()+':easypro_health_device_snapshot_v1'),
  }));
  check('cancelling the local authorization clears device data and explains the state',
    revokedState.badge.includes('已取消')&&revokedState.note.includes('取消')&&revokedState.weight==='—'&&revokedState.snapshot===null,
    JSON.stringify(revokedState));
  const manualAfter=await first.page.evaluate(()=>JSON.parse(localStorage.getItem('gym-map-measurements-v1')||'[]').length);
  check('cancelling never removes manual history',manualAfter===manualBefore,JSON.stringify({manualBefore,manualAfter}));

  // ---- the cancellation is remembered for this account until an explicit read
  const readsBefore=healthRequests.length;
  const revokedMarker=await first.page.evaluate(key=>localStorage.getItem(key),SERVER_KEY+A.id.toLowerCase()+':'+REVOKED_CACHE);
  check('the cancellation is stored for this account',revokedMarker==='1',String(revokedMarker));
  await first.page.locator('#view-data').click();
  await first.page.waitForTimeout(300);
  await first.page.locator('#ep-body-open').click();
  await first.page.waitForTimeout(300);
  await first.page.evaluate(()=>{window.dispatchEvent(new Event('online'));document.dispatchEvent(new Event('visibilitychange'));});
  await first.page.waitForTimeout(600);
  await first.page.reload();
  await first.page.locator('#view-journal').waitFor({state:'visible',timeout:15000});
  await waitDevice(first.page,'revoked');
  const afterReload=await first.page.evaluate(()=>({state:window.GymJournal.deviceHealthStatus()?.state??null,weight:document.getElementById('measure-device-weight')?.textContent??''}));
  check('a page switch, a reconnect and a reload do not bring the device data back',
    afterReload.state==='revoked'&&afterReload.weight==='—'&&healthRequests.length===readsBefore,
    JSON.stringify({afterReload,newReads:healthRequests.length-readsBefore}));
  await first.context.setOffline(true);
  await first.page.waitForTimeout(500);
  const offlineState=await deviceState(first.page);
  await first.context.setOffline(false);
  await first.page.waitForTimeout(700);
  const onlineState=await deviceState(first.page);
  check('going offline and back keeps the cancellation',
    offlineState?.state==='revoked'&&onlineState?.state==='revoked'&&healthRequests.length===readsBefore,
    JSON.stringify({offlineState,onlineState,newReads:healthRequests.length-readsBefore}));

  // ---- another account on the same device is unaffected, and the first one stays cancelled
  const switched=await switchAccount(first.page,B);
  check('the device switches to another verified account',switched);
  await waitDevice(first.page,'connected');
  const otherWeight=await waitFor(async()=>(await text(first.page,'measure-device-weight'))==='61.2',15000);
  check('the other account reads its own device data',
    otherWeight&&(await text(first.page,'measure-device-provenance-detail')).includes('mi_fitness_cloud'),
    JSON.stringify({weight:await text(first.page,'measure-device-weight'),provenance:await text(first.page,'measure-device-provenance-detail')}));
  const backToA=await switchAccount(first.page,A);
  await waitDevice(first.page,'revoked');
  const readsForA=healthRequests.filter(request=>request.account===A.id).length;
  check('switching back leaves the first account cancelled and unread',backToA&&readsForA===readsBefore,JSON.stringify({backToA,readsForA,readsBefore}));

  // ---- an explicit read is the only way back
  await first.page.evaluate(()=>window.GymJournal.openDeviceMeasurements());
  await first.page.locator('#measure-device-panel').waitFor({state:'visible',timeout:10000});
  await first.page.locator('#measure-device-refresh').click();
  const reauthorized=await first.page.waitForFunction(()=>document.getElementById('measure-device-weight')?.textContent==='68.6',{timeout:15000}).then(()=>true,()=>false);
  check('an explicit read re-authorizes the device',reauthorized,await text(first.page,'measure-device-weight'));
  const markerAfter=await first.page.evaluate(key=>localStorage.getItem(key),SERVER_KEY+A.id.toLowerCase()+':'+REVOKED_CACHE);
  check('the explicit read lifts the cancellation',markerAfter===null,String(markerAfter));

  check('no uncaught page errors',[...shanghai.errors,...utc.errors,...first.errors,...second.errors].length===0,
    [...shanghai.errors,...utc.errors,...first.errors,...second.errors].join(' | '));
}catch(error){
  failed++;
  console.log('FAIL  suite aborted :: '+(error?.stack||error));
}finally{
  await browser.close();
  server.kill();
}
console.log(failed?`${failed} health provenance check(s) failed`:'all health provenance checks passed');
process.exit(failed?1:0);
