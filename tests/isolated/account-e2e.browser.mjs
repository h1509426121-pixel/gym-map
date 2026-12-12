// End-to-end account isolation against the real built page and the real
// business functions. A stateful in-browser fake implements only the deployed
// easy_v2_* RPC contract; no production project is contacted.
//
// Run with Playwright installed (CI installs the pinned test tools):
//   node tests/isolated/account-e2e.browser.mjs
import {chromium} from 'playwright';
import {spawn} from 'node:child_process';
import {openLegacyNutrition,expand} from '../ui-driver.mjs';

const PORT=8792;
const ORIGIN=`http://127.0.0.1:${PORT}`;
const UUID=(n)=>`${String(n).repeat(8)}-0000-4000-8000-${String(n).repeat(12)}`;
const A={id:UUID(1),phone:'13800000001',email:'p8613800000001@phone.easypro.local',password:'alpha-password-1',name:'甲',legacy:'aaaaaaaa-0000-4000-8000-00000000000a'};
const B={id:UUID(2),phone:'13800000002',email:'p8613800000002@phone.easypro.local',password:'bravo-password-2',name:'乙',legacy:'bbbbbbbb-0000-4000-8000-00000000000b'};
const ACCOUNTS=[A,B];
const SERVER_KEY='easy-pro-account-scope:';
const TRAINING='gym-map-training-v1';
const DEVICE_OWNER=UUID(7);
const DEVICE_CACHE='easypro_health_device_snapshot_v1';
const OTHER_PROFILE='fixture-secondary';
const HEALTH_DAY='2026-12-01';
const healthId=(account,part,day)=>`manual:${part}:${account.legacy}${part==='day'?':'+day:''}`;
const healthPayload=(account,part,value,day)=>({profileId:account.legacy,part,...(part==='day'?{day}:{}),value});
const canon=v=>Array.isArray(v)?v.map(canon):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canon(v[k])])):v;
const same=(a,b)=>JSON.stringify(canon(a))===JSON.stringify(canon(b));

const rows=new Map(ACCOUNTS.map(a=>[a.id,new Map()]));
const seqs=new Map(ACCOUNTS.map(a=>[a.id,0]));
const tokens=new Map();
let tokenSerial=0;
let rejectRpc=false;
let healthReply='data',holdHealth=false,releaseHealth=null,legacyCalls=0;
const claimedProfiles=new Set();
const userOf=token=>tokens.get(token)??null;
const authOf=req=>{
  const value=req.headers()['authorization']??'';
  return userOf(value.replace(/^Bearer\s+/i,''));
};
function seed(account,kind,itemId,payload,deleted=false){
  const seq=seqs.get(account.id)+1;seqs.set(account.id,seq);
  rows.get(account.id).set(`${kind}:${itemId}`,{kind,item_id:itemId,payload,deleted,seq,updated_at:new Date().toISOString()});
}
for(const account of ACCOUNTS){
  seed(account,'profile',account.legacy,{id:account.legacy,name:account.name,updatedAt:`seed-${account.name}`});
  seed(account,'set',`history-${account.id}`,{id:`history-${account.id}`,profileId:account.legacy,day:'2026-12-01',movementId:'preset:bench-press',movementName:'平板杠铃卧推',mode:'total',weight:20,reps:10,updatedAt:`seed-${account.id}`});
}
seed(A,'profile',OTHER_PROFILE,{id:OTHER_PROFILE,name:'测试训练人',updatedAt:'fixture'});
const historyMeal={id:'fixture-meal',name:'历史餐食',meal:'早餐',unit:'portion',quantity:1,base:{energy:230,protein:null,carb:0,fat:4}};
const historyDay={values:{energy:230,carb:0,fat:4,steps:3210,water:250,sleep:7.5},target:{energy:1900},
  meals:[historyMeal],sleepDetails:{bed:'23:00',wake:'07:00',awake:30},waterRevision:'fixture-water'};
seed(A,'health',healthId(A,'day',HEALTH_DAY),healthPayload(A,'day',historyDay,HEALTH_DAY));
seed(A,'health',healthId(A,'profile'),healthPayload(A,'profile',{height:179,goal:'maintain'}));
seed(A,'health',healthId(A,'library'),healthPayload(A,'library',{favorites:[{name:'历史组合',meals:[historyMeal]}]}));

function json(route,status,body){
  return route.fulfill({status,contentType:'application/json',headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'*'},body:JSON.stringify(body)});
}
function session(account){
  const token=`access-${++tokenSerial}-${account.id}`;
  tokens.set(token,account);
  const now=Math.floor(Date.now()/1000);
  return {access_token:token,token_type:'bearer',expires_in:3600,expires_at:now+3600,refresh_token:`refresh-${account.id}`,user:{id:account.id,aud:'authenticated',role:'authenticated',phone:account.phone,app_metadata:{},user_metadata:{}}};
}
function push(account,ops){
  const userRows=new Map(rows.get(account.id));
  let seq=seqs.get(account.id);
  const applied=[];
  for(const op of ops){
    if(!op||typeof op.kind!=='string'||typeof op.item_id!=='string'||typeof op.deleted!=='boolean'||!Number.isSafeInteger(op.expected_seq))
      return {error:{code:'22023',message:'INVALID_OPERATION'}};
    if(op.payload&&(Object.hasOwn(op.payload,'owner_id')||Object.hasOwn(op.payload,'user_id')))
      return {error:{code:'42501',message:'OWNER_FIELD_FORBIDDEN'}};
    if(!op.deleted&&op.payload?.profileId&&op.payload.profileId!==account.id&&op.payload.profileId!==account.legacy)
      return {error:{code:'42501',message:'PROFILE_MISMATCH'}};
    const key=`${op.kind}:${op.item_id}`;
    const existing=userRows.get(key);
    if(existing&&same(existing.payload,op.payload??{})&&existing.deleted===op.deleted){applied.push({kind:op.kind,item_id:op.item_id,seq:existing.seq});continue;}
    if(op.deleted&&!existing)return {error:{code:'P0002',message:'UNKNOWN_DELETE'}};
    if(op.expected_seq!==(existing?.seq??0))return {error:{code:'40001',message:'SYNC_CONFLICT'}};
    seq+=1;
    userRows.set(key,{kind:op.kind,item_id:op.item_id,payload:op.deleted?{}:op.payload,deleted:op.deleted,seq,updated_at:new Date().toISOString()});
    applied.push({kind:op.kind,item_id:op.item_id,seq});
  }
  seqs.set(account.id,seq);
  rows.set(account.id,userRows);
  return {applied};
}

const server=spawn('python3',['-m','http.server',String(PORT),'--bind','127.0.0.1','--directory','dist'],{stdio:'ignore'});
const browser=await chromium.launch({headless:true});
let failed=0;
const check=(name,ok,detail='')=>{console.log((ok?'PASS  ':'FAIL  ')+name+(ok?'':' :: '+detail));if(!ok)failed++;};
const waitFor=async(fn,timeout=10000)=>{const end=Date.now()+timeout;while(Date.now()<end){if(await fn())return true;await new Promise(r=>setTimeout(r,100));}return false;};

try{
  for(let i=0;i<40;i++){try{if((await fetch(ORIGIN+'/')).ok)break;}catch{}await new Promise(r=>setTimeout(r,200));}
  const context=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'});
  const routeFixture=async route=>{
    const req=route.request(),url=new URL(req.url());
    if(url.origin===ORIGIN)return route.continue();
    if(req.method()==='OPTIONS')return route.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'*'}});
    const path=url.pathname;
    if(path==='/rest/v1/rpc/health_read')legacyCalls++;
    if(path==='/functions/v1/easy-phone-auth'){
      let body={};try{body=JSON.parse(req.postData()||'{}');}catch{}
      if(body.action==='register')return json(route,200,{ok:true});
      // resolve never leaks existence: every phone maps to its derived address.
      const account=ACCOUNTS.find(a=>a.phone===body.phone);
      return json(route,200,{ok:true,email:account?account.email:'p'+String(body.phone??'').replace(/^\+/,'')+'@phone.easypro.local'});
    }
    if(path==='/auth/v1/token'||path==='/auth/v1/signup'){
      let body={};try{body=JSON.parse(req.postData()||'{}');}catch{}
      const account=ACCOUNTS.find(a=>a.email===body.email&&a.password===body.password);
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
      if(!account||rejectRpc)return json(route,401,{code:'42501',message:'invalid token'});
      const method=path.slice('/rest/v1/rpc/'.length);
      let body={};try{body=JSON.parse(req.postData()||'{}');}catch{}
      if(method==='easy_v2_me')return json(route,200,{user_id:account.id,name:account.name,role:'member',legacy_profile_id:account.legacy,must_change_password:false,activation_expired:false});
      if(method==='easy_v2_partners')return json(route,200,[]);
      if(method==='easy_v2_legacy_upgrade'){
        if(Object.keys(body).some(key=>key!=='p_apply'))return json(route,400,{code:'22023',message:'INVALID_UPGRADE'});
        if(body.p_apply)claimedProfiles.add(account.id);
        const result=claimedProfiles.has(account.id)?{state:'claimed',count:2}:{state:'ready',label:account.name};
        return json(route,200,{owner_id:account.id,...result});
      }
      if(method==='easy_v2_pull'){
        const since=Number(body.p_since)||0,limit=Number(body.p_limit)||100;
        const max=seqs.get(account.id);
        if(since>max)return json(route,400,{code:'22023',message:'CURSOR_RESET_REQUIRED'});
        const items=[...rows.get(account.id).values()].filter(r=>r.seq>since).sort((a,b)=>a.seq-b.seq);
        return json(route,200,{owner_id:account.id,server_seq:max,has_more:items.length>limit,items:items.slice(0,limit)});
      }
      if(method==='easy_v2_push'){
        const result=push(account,Array.isArray(body.p_ops)?body.p_ops:[]);
        if(result.error)return json(route,400,result.error);
        return json(route,200,{owner_id:account.id,applied:result.applied});
      }
      if(method==='easy_v2_health_read'){
        if(Object.keys(body).some(key=>!['p_from','p_to','p_limit'].includes(key)))return json(route,400,{code:'22023',message:'INVALID_ARGUMENT'});
        if(account===B)return json(route,200,{ok:true,owner_id:B.id,binding:'unbound'});
        const variant=healthReply;
        const delayed=holdHealth;
        if(delayed){
          holdHealth=false;
          await new Promise(resolve=>{releaseHealth=resolve;});
        }
        if(variant==='expired')return json(route,403,{code:'42501',message:'ACCOUNT_REQUIRED'});
        if(variant==='failed')return json(route,503,{message:'fixture unavailable'});
        const recent=offset=>new Date(Date.now()-offset*86400000).toISOString();
        const payload={
          ok:true,owner_id:variant==='foreign'?B.id:A.id,binding:'bound',health_owner_id:DEVICE_OWNER,
          body_measurements:variant==='empty'?[]:[1,2].map(offset=>({
            measured_at:recent(offset),weight_kg:delayed?99.7:68.6-offset,body_fat_pct:18.3,skeletal_muscle_mass_kg:31.8,fat_mass_kg:12.5,
          })),
          daily_summaries:variant==='empty'?[]:[{summary_date:recent(1).slice(0,10),sleep_minutes:430,resting_hr_bpm:57}],
          last_sync_at:recent(0),
        };
        await json(route,200,payload).catch(error=>{if(!delayed)throw error;});
        return;
      }
      return json(route,404,{message:'unknown rpc'});
    }
    return route.abort();
  };
  await context.route('**/*',routeFixture);
  const page=await context.newPage();
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')console.log('PAGE CONSOLE',m.text());});
  await page.goto(ORIGIN+'/?epaccount=1&epupgrade=1');
  await page.locator('#view-journal').waitFor({state:'visible',timeout:15000});

  const openSettings=async()=>{
    // A successful sign-in closes its own page; a first anonymous launch offers the local entry.
    await page.waitForFunction(()=>{const page=document.getElementById('easy-login-dialog'),local=document.getElementById('easy-login-local');return !page?.open||Boolean(local&&!local.disabled);},{timeout:15000});
    if(await page.locator('#easy-login-dialog').evaluate(d=>d.open))await page.locator('#easy-login-local').click();
    // Recording keeps the header quiet; settings is one tap away after it ends.
    const finishing=page.locator('#easy-finish-recording');
    if(await finishing.isVisible())await finishing.click();
    await page.locator('#easy-open-settings').click();
    await page.locator('#easy-settings-dialog').waitFor({state:'visible',timeout:15000});
    // The account card lives on the settings "Easy Pro 账户" page.
    const row=page.locator('#easy-settings-scroll [data-settings-open="account"]');
    if(await row.isVisible())await row.click();
    await page.locator('#easy-settings-page-account').waitFor({state:'visible',timeout:15000});
  };
  const login=async(account)=>{
    await openSettings();
    await page.locator('#easy-account-card [data-account-action="login"]').click();
    await page.locator('#easy-login-dialog').waitFor({state:'visible',timeout:15000});
    await page.locator('#easy-login-phone').fill(account.phone.replace('+86',''));
    await page.locator('#easy-login-password').fill(account.password);
    await page.locator('#easy-login-submit').click();
    if(!claimedProfiles.has(account.id)){
      const claim=page.locator('#easy-login-claim');
      await claim.waitFor({state:'visible'});
      check('unclaimed account shows only the verified eligible profile',await page.locator('#easy-login-upgrade-profile').textContent()===account.name&&
        await page.evaluate(()=>window.EasyAccountScope.owner===null));
      await claim.click();
    }
    const loggedIn=await waitFor(async()=>await page.evaluate(()=>Boolean(window.EasyAccountScope?.owner)).catch(()=>false),15000);
    // The standalone page closes on success; reopen settings to read the account card.
    if(loggedIn)await openSettings();
    const ok=loggedIn&&await page.getByRole('button',{name:'退出登录',exact:true}).isVisible().catch(()=>false);
    check(`login ${account.name}`,ok,await page.locator('#easy-account-card p[role=status]').textContent().catch(()=>''));
    await page.evaluate(()=>{const d=document.getElementById('easy-login-dialog');if(d.open)d.close();});
    await page.locator('#easy-close-settings').click({timeout:2000}).catch(()=>{});
    return ok;
  };
  const scopedKey=account=>SERVER_KEY+account.id.toLowerCase()+':'+TRAINING;
  const localData=account=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)||'null'),scopedKey(account));
  const deviceKey=account=>SERVER_KEY+account.id.toLowerCase()+':'+DEVICE_CACHE;
  const deviceState=()=>page.evaluate(()=>window.GymJournal.deviceHealthStatus());
  const waitDevice=state=>page.waitForFunction(expected=>window.GymJournal.deviceHealthStatus()?.state===expected,state);
  const refreshDevice=()=>page.evaluate(()=>window.dispatchEvent(new Event('online')));
  const bodyWeight=()=>page.locator('#measure-device-weight').textContent();
  const recordSet=async(weight,reps,account)=>{
    // open() is a no-op while the account scope is still restoring, and the entry form then stays
    // hidden. The verified scope with its own profile is the observable precondition for recording.
    await page.waitForFunction(expected=>{
      const owner=window.EasyAccountScope?.owner;
      return Boolean(owner)&&owner.toLowerCase()===expected.id&&window.GymJournal.navigationState().profileId===expected.profile;
    },{id:account.id.toLowerCase(),profile:account.legacy},{timeout:15000});
    await page.evaluate(()=>{
      const parsed=JSON.parse(document.getElementById('equipment-data').textContent);
      const equipment=Array.isArray(parsed)?parsed:parsed.equipment;
      const record=equipment.find(x=>x.suggestedMoves?.includes('bench-press'))||equipment.find(x=>x.actionName==='平板杠铃卧推')||equipment.find(x=>x.suggestedMoves?.length);
      window.GymJournal.open(record,'preset:bench-press');
    });
    await page.locator('#journal-weight').waitFor({state:'visible',timeout:10000});
    await page.locator('#journal-weight').fill(String(weight));
    await page.locator('#journal-reps').fill(String(reps));
    await page.locator('#journal-save-set').click();
  };
  // Records that would block an account transition, read from the same stores the transition checks.
  const unsynced=account=>page.evaluate(owner=>{
    const read=key=>{try{return JSON.parse(localStorage.getItem(key)||'null');}catch{return null;}};
    const cache=read('easy-pro-account-v2:'+owner);
    const training=read(window.EasyAccountScope.keyFor(owner,'gym-map-training-v1'));
    const queue=read(window.EasyAccountScope.keyFor(owner,'gym-map-sync-queue-v1'));
    return Object.keys(cache?.pending??{}).length+Object.keys(training?._syncOutbox??{}).length+Object.keys(queue??{}).length;
  },account.id.toLowerCase());
  const serverSets=account=>[...rows.get(account.id).values()].filter(r=>r.kind==='set'&&!r.deleted);

  if(!await login(A))throw new Error('login A failed');
  const histLoaded=await waitFor(async()=>{const d=await localData(A);return d?.sets?.some(s=>s.id===`history-${A.id}`);},15000);
  check('A loads its own history after login',histLoaded);
  const profile=await page.evaluate(()=>window.GymJournal.navigationState().profileId);
  check('A records under its preserved profile, not the shared self row',profile===A.legacy,profile);
  const accessOwner=await page.evaluate(()=>window.EasyAccountAccess.current().owner);
  check('the shared account interface exposes the verified owner',accessOwner===A.id.toLowerCase(),String(accessOwner));
  const healthRead=await page.evaluate(()=>window.EasyAccountAccess.readHealth({p_from:'2026-12-01',p_to:'2026-12-02',p_limit:10}).then(r=>r,null));
  check('health read reuses the verified session without extra credentials',healthRead?.binding==='bound'&&healthRead?.health_owner_id===DEVICE_OWNER);
  check('health read rejects a malformed range',await page.evaluate(()=>window.EasyAccountAccess.readHealth({p_from:'x',p_to:'y',p_limit:10}).then(()=>false,()=>true)));
  await waitDevice('connected');
  await page.locator('#view-data').click();
  const body=page.locator('#ep-body-metrics');
  const sleep=page.locator('#ep-body-health-metrics');
  await sleep.getByText('57 bpm').waitFor();
  check('authorized A automatically sees device metrics with a different training profile and health owner',
    /67.6 kg/.test(await body.textContent())&&/18.3 %/.test(await body.textContent())&&
    /31.8 kg/.test(await body.textContent())&&/12.5 kg/.test(await body.textContent())&&
    /7小时10分/.test(await sleep.textContent()));
  check('the regular flow contains no independent health password form',await page.locator('#measure-device-bind-form,#measure-device-code').count()===0);
  const ownSnapshot=await page.evaluate(key=>localStorage.getItem(key),deviceKey(A));
  await context.setOffline(true);
  await waitDevice('offline-cache');
  check('offline A displays only the verified snapshot and its time',
    await bodyWeight()==='67.6'&&Boolean((await deviceState()).syncText));
  // One account is one person: another profile may exist in the namespace but is never reachable.
  check('account mode exposes no training-person switcher or profile management',
    await page.locator('#easy-person-avatar').isHidden()&&
    await page.evaluate(()=>document.getElementById('journal-manage-profiles')?.hidden===true&&
      document.querySelector('#easy-settings-scroll [data-settings-open="people"]')?.hidden===true));
  check('the mapped training person keeps only that verified offline snapshot',await bodyWeight()==='67.6');
  await context.setOffline(false);
  await waitDevice('connected');
  await page.evaluate(key=>localStorage.setItem(key,'broken JSON'),deviceKey(A));
  await context.setOffline(true);
  await waitDevice('failed');
  check('damaged local health snapshot fails closed',await bodyWeight()==='—');
  await context.setOffline(false);
  await waitDevice('connected');
  healthReply='failed';
  await refreshDevice();
  await waitDevice('failed');
  check('request failure is not a connected state and can retain verified last data',await bodyWeight()==='67.6');
  healthReply='foreign';
  await refreshDevice();
  await waitDevice('failed');
  check('a mismatched response owner clears the live display instead of replacing the snapshot',
    await bodyWeight()==='—'&&await page.evaluate(key=>JSON.parse(localStorage.getItem(key)).payload.owner_id,deviceKey(A))===A.id);
  healthReply='empty';
  await refreshDevice();
  await waitDevice('empty');
  check('a bound device without rows shows an empty state, never unbound',Boolean((await deviceState()).visible)&&await bodyWeight()==='—');
  healthReply='expired';
  await refreshDevice();
  await waitDevice('expired');
  check('expired authorization clears device data and blocks offline cache reuse',await bodyWeight()==='—');
  await context.setOffline(true);
  await waitDevice('expired');
  check('the expired grant grants no offline access',await bodyWeight()==='—');
  healthReply='data';
  await context.setOffline(false);
  await waitDevice('connected');
  check('the account flow never calls the password interface and stores no health password',
    Boolean(ownSnapshot)&&legacyCalls===0&&await page.evaluate(()=>localStorage.getItem('easypro_health_sync_code_v1')===null));

  await recordSet(42.5,8,A);
  const recorded=await waitFor(()=>serverSets(A).some(r=>r.payload.weight===42.5&&r.payload.reps===8),15000);
  check('new set reaches the account RPC and is acknowledged',recorded,JSON.stringify(serverSets(A).map(r=>r.payload.weight)));
  const outboxEmpty=await waitFor(async()=>{const d=await localData(A);return !d?._syncOutbox||Object.keys(d._syncOutbox).length===0;},10000);
  const outboxDebug=outboxEmpty?'':JSON.stringify((await localData(A))?._syncOutbox);
  const cacheDebug=outboxEmpty?'':JSON.stringify(await page.evaluate(owner=>{const s=JSON.parse(localStorage.getItem('easy-pro-account-v2:'+owner)||'null');return {pending:Object.keys(s?.pending??{}),cursor:s?.cursor};},A.id.toLowerCase()));
  check('acknowledged set leaves no pending outbox entry',outboxEmpty,outboxDebug+' cache='+cacheDebug);

  await page.reload();
  await page.locator('#view-journal').waitFor({state:'visible',timeout:15000});
  const restored=await waitFor(async()=>{const d=await localData(A);return d?.sets?.some(s=>s.weight===42.5);},15000);
  check('refresh restores the verified session and history',restored);

  await context.setOffline(true);
  await recordSet(50,5,A);
  const pending=await waitFor(async()=>{const d=await localData(A);return Object.keys(d?._syncOutbox??{}).length>0;},10000);
  check('offline record stays in the durable local outbox',pending);
  check('offline record is not uploaded',!serverSets(A).some(r=>r.payload.weight===50));
  await context.setOffline(false);
  await page.evaluate(()=>window.dispatchEvent(new Event('online')));
  const uploaded=await waitFor(()=>serverSets(A).filter(r=>r.payload.weight===50).length===1,20000);
  check('reconnect uploads exactly once',uploaded);
  check('offline set is not duplicated',serverSets(A).filter(r=>r.payload.weight===50).length===1);

  const target=serverSets(A).find(r=>r.payload.weight===42.5);
  if(target){
    // A sync that is still running would either overwrite the staged entry with its own commit or
    // adopt the changed server row before the local edit is staged, so the app's own settled state
    // is awaited before the conflict is created.
    await page.waitForFunction(()=>{const d=window.GymJournal.diagnostic();return Boolean(d)&&d.sync!=='syncing'&&d.queue===0&&navigator.onLine!==false;},null,{timeout:15000});
    const nextSeq=seqs.get(A.id)+1;
    rows.get(A.id).set(`set:${target.item_id}`,{...target,payload:{...target.payload,weight:35,updatedAt:'other-device'},seq:nextSeq,updated_at:new Date().toISOString()});
    seqs.set(A.id,nextSeq);
    await page.evaluate(({key,id})=>{
      const data=JSON.parse(localStorage.getItem(key));
      const set=data.sets.find(s=>s.id===id);
      set.weight=32;set.updatedAt='local-conflict';
      data._syncOutbox=data._syncOutbox??{};
      data._syncOutbox[`set:${id}`]={kind:'set',item_id:id,deleted:false,payload:{...set},ver:'conflict-edit'};
      localStorage.setItem(key,JSON.stringify(data));
    },{key:scopedKey(A),id:target.item_id});
    await page.evaluate(()=>window.dispatchEvent(new Event('online')));
    // Conflicts now require explicit user confirmation. Both versions are
    // persisted in the conflict record; nothing is auto-copied or overwritten.
    const raised=await waitFor(async()=>{
      const list=await page.evaluate(()=>window.EasySyncConflicts?.list?.()??[]);
      return list.some(c=>c.item_id===target.item_id&&c.status==='open');
    },20000);
    const conflict=raised?await page.evaluate(id=>window.EasySyncConflicts.get(id),JSON.stringify(['set',target.item_id])):null;
    const conflictDebug=raised?'':JSON.stringify(await page.evaluate(()=>window.__easyAccountSyncError??null));
    check('conflict keeps both server and local versions',Boolean(conflict&&conflict.local.payload.weight===32&&conflict.server.payload.weight===35),conflictDebug);
    const paused=await page.evaluate(({id,owner})=>{
      const c=JSON.parse(localStorage.getItem('easy-pro-account-v2:'+owner)||'null');
      const op=c?.pending?.[id];
      return Boolean(op?.conflicted)&&op.payload?.weight===32;
    },{id:JSON.stringify(['set',target.item_id]),owner:A.id.toLowerCase()});
    check('conflict pauses its operation without auto-copying to server',paused);
    const resolved=await page.evaluate(async id=>{
      const first=await window.EasySyncConflicts.resolve(id,'keep_both');
      const again=await window.EasySyncConflicts.resolve(id,'keep_both');
      return {choice:first.conflict.resolution?.choice,status:again.conflict.status,
        sameId:first.conflict.resolution?.result_item_id===again.conflict.resolution?.result_item_id};
    },JSON.stringify(['set',target.item_id]));
    check('explicit keep_both resolution is idempotent',resolved.choice==='keep_both'&&resolved.status==='resolved'&&resolved.sameId,JSON.stringify(resolved));
    // The resolved copy lives in the account cache only. Retiring the journal outbox entry leaves
    // the passive poll idle, so the app's own reconnect trigger is what uploads the second version.
    await page.evaluate(()=>window.dispatchEvent(new Event('online')));
    const localCopy=await waitFor(()=>serverSets(A).some(r=>r.payload.weight===32&&r.item_id!==target.item_id),20000);
    check('user-confirmed keep_both creates the second version',localCopy);
  }else check('conflict keeps both server and local versions',false,'target set missing');

  const backup=await page.evaluate(({owner,version})=>{
    const text=window.GymRecordCore.collectDeviceBackup(localStorage,version,owner);
    let rejected=false;
    try{window.GymRecordCore.planDeviceRestore(text,k=>localStorage.getItem(k),null);}catch{rejected=true;}
    return {text,rejected};
  },{owner:A.id,version:'3.8.49'});
  check('an account backup cannot be restored without the verified owner',backup.rejected);

  await page.evaluate(()=>{window.__accessChanges=[];window.EasyAccountAccess.onChange(s=>window.__accessChanges.push(s.owner));});
  // An account transition is refused while either queue still holds records, so the drain the
  // resolution started is awaited as an observable state instead of being raced by the switch.
  if(!await waitFor(async()=>await unsynced(A)===0,20000))throw new Error('the resolved conflict left unsynced records: '+await unsynced(A));
  await openSettings();
  await page.getByRole('button',{name:'切换账户',exact:true}).click();
  await page.locator('#easy-login-dialog').waitFor({state:'visible',timeout:15000});
  await page.locator('#easy-login-phone').fill(B.phone.replace('+86',''));
  await page.locator('#easy-login-password').fill(B.password);
  holdHealth=true;
  await refreshDevice();
  if (!await waitFor(()=>Boolean(releaseHealth)))throw new Error('fixture did not hold the health response');
  await page.locator('#easy-login-submit').click();
  const claim=page.locator('#easy-login-claim');
  await claim.waitFor({state:'visible'});
  check('the second user can upgrade later without being offered the first profile',
    await page.locator('#easy-login-upgrade-profile').textContent()===B.name&&await page.evaluate(()=>window.EasyAccountScope.owner===null));
  await claim.click();
  const switchStart=Date.now();
  const seenOwners=[];
  let switched=false;
  for(let i=0;i<40&&Date.now()-switchStart<12000;i++){
    const value=await page.evaluate(()=>window.EasyAccountScope.owner);
    seenOwners.push(value);
    if(String(value).toLowerCase()===B.id.toLowerCase()){switched=true;break;}
    await new Promise(r=>setTimeout(r,250));
  }
  check('switch adopts the target account',switched,`${Date.now()-switchStart}ms owners=`+JSON.stringify([...new Set(seenOwners)]));
  check('the shared interface notifies the account switch',await page.evaluate(id=>(window.__accessChanges||[]).includes(id),B.id.toLowerCase()),JSON.stringify(await page.evaluate(()=>({changes:window.__accessChanges,now:window.EasyAccountAccess.current()}))));
  const finishHeld=releaseHealth;
  releaseHealth=null;
  finishHeld();
  check('starting a switch locks the previous device context before adopting the next account',
    await page.evaluate(()=>window.__accessChanges.includes(null))&&await bodyWeight()==='—');
  await page.locator('#easy-close-settings').click({timeout:2000}).catch(()=>{});
  const bHistory=await waitFor(async()=>{const d=await localData(B);return d?.sets?.some(s=>s.id===`history-${B.id}`);},15000);
  check('B loads only its own history',bHistory);
  const bLeak=await page.evaluate(key=>{const d=JSON.parse(localStorage.getItem(key)||'null');return Boolean(d?.sets?.some(s=>s.weight===42.5||s.weight===50));},scopedKey(B));
  check('B view contains no A records',!bLeak);
  const aIntact=await localData(A);
  check('A local data remains intact after switching away',Boolean(aIntact?.sets?.some(s=>s.id===`history-${A.id}`))&&aIntact.sets.length>=3,JSON.stringify(aIntact?.sets?.map(s=>[s.id,s.weight])));
  await waitDevice('unbound');
  check('unbound B cannot see the previous data, settings state, chart or cache',
    !(await deviceState()).visible&&await bodyWeight()==='—'&&
    !await page.locator('#easy-settings-device-row').isVisible()&&
    await page.evaluate(key=>localStorage.getItem(key),deviceKey(B))===null&&
    await page.evaluate(key=>JSON.parse(localStorage.getItem(key)).payload.body_measurements.every(row=>row.weight_kg!==99.7),deviceKey(A)));
  await page.locator('#view-data').click();
  check('B overview has no A device trend or sleep records',
    await sleep.isHidden()&&await page.locator('#ep-body-trend').isHidden()&&!(await body.textContent()).includes('67.6'));
  await page.locator('#ep-body-open').click();
  await page.locator('#measure-weight').fill('76.2');
  await page.locator('#measure-save').click();
  check('B can save a manual body record without device access',
    await waitFor(async()=>Boolean((await localData(B))?.bodyStats?.some(row=>row.profileId===B.legacy&&row.weight===76.2)),10000));
  await page.locator('#measure-back-data').click();
  await openLegacyNutrition(page);
  await expand(page,'#health-nutrition-settings');
  await expand(page,'#health-manual-details');
  const today=await page.locator('#health-day').inputValue();
  const bHealthId=healthId(B,'day',today);
  check('B cannot read A manual history, targets or favorites',
    !(await localData(B))?._manualHealth?.[healthId(A,'day',HEALTH_DAY)]);
  await context.setOffline(true);
  await page.locator('#health-log-steps').fill('4321');
  await page.locator('#health-log-water').fill('350');
  await page.locator('#health-log-sleep').fill('7.5');
  await page.locator('#health-log-carb').fill('0');
  await page.locator('#health-log button[type="submit"]').click();
  check('offline manual health is saved with its exact draft-independent outbox entry',
    await waitFor(async()=>{const local=await localData(B);
      return local?._manualHealth?.[bHealthId]?.payload?.value?.values?.steps===4321&&
        local?._syncOutbox?.[`health:${bHealthId}`]?.payload?.value?.values?.carb===0;
    })&&!rows.get(B.id).has(`health:${bHealthId}`));
  await page.locator('#health-log-steps').fill('7654');
  check('a new health draft stays in the verified owner store',
    await page.evaluate(({owner,key})=>localStorage.getItem(`easy-pro-account-scope:${owner}:${key}`)?.includes('7654')&&localStorage.getItem(key)===null,
      {owner:B.id,key:'easy-pro-health-drafts-v1'}));
  await context.setOffline(false);
  check('reconnect syncs health with zero, missing values and draft excluded',
    await waitFor(()=>same(rows.get(B.id).get(`health:${bHealthId}`)?.payload?.value?.values,{steps:4321,water:350,sleep:7.5,carb:0}),20000));
  await page.locator('#view-journal').click();

  // The transition has two queues: the account cache and the journal outbox.
  // Logout must be blocked by either one, not just the cache.
  await context.setOffline(true);
  await recordSet(60,3,B);
  const bOutbox=await waitFor(async()=>{const d=await localData(B);return Object.keys(d?._syncOutbox??{}).length>0;},10000);
  check('offline B record stays in the journal outbox',bOutbox);
  await openSettings();
  await page.getByRole('button',{name:'退出登录',exact:true}).click();
  const logoutBlocked=await waitFor(async()=>/尚未同步/.test(await page.locator('#easy-account-card p[role=status]').textContent().catch(()=>'')),8000);
  check('logout is blocked while the journal outbox is unsynced',logoutBlocked,JSON.stringify(await page.evaluate(()=>({owner:window.EasyAccountScope.owner,status:document.querySelector('#easy-account-card p[role=status]')?.textContent}))));
  check('the blocked logout keeps the session open',await page.evaluate(id=>window.EasyAccountScope.owner?.toLowerCase()===id,B.id.toLowerCase()));
  await context.setOffline(false);
  await page.evaluate(()=>window.dispatchEvent(new Event('online')));
  const bUploaded=await waitFor(()=>serverSets(B).some(r=>r.payload.weight===60),20000);
  check('B offline record uploads after reconnect',bUploaded);
  check('B offline record is not duplicated',serverSets(B).filter(r=>r.payload.weight===60).length===1);
  await page.locator('#easy-close-settings').click().catch(()=>{});

  // A revoked token must close the private view without deleting local records.
  rejectRpc=true;
  await page.evaluate(()=>window.dispatchEvent(new Event('online')));
  const signedOut=await waitFor(async()=>await page.evaluate(()=>window.EasyAccountScope.owner)===null,15000);
  check('an invalidated session closes the private view',signedOut);
  const bKept=await localData(B);
  check('B local data survives an invalidated session',Boolean(bKept?.sets?.some(s=>s.id===`history-${B.id}`))&&Boolean(bKept?.sets?.some(s=>s.weight===60)),JSON.stringify(bKept?.sets?.map(s=>s.weight)));
  await openSettings();
  await page.locator('#easy-account-card [data-account-action="login"]').click();
  check('the login form returns after the session expires',await page.locator('#easy-login-phone').isVisible());
  await page.evaluate(()=>{const d=document.getElementById('easy-login-dialog');if(d.open)d.close();});
  await page.locator('#easy-close-settings').click().catch(()=>{});
  rejectRpc=false;
  if(!await login(A))throw new Error('return to A failed');
  await waitDevice('connected');
  check('A can return and restore its own device data after B without seeing B manual data',
    await bodyWeight()==='67.6'&&!(await body.textContent()).includes('76.2'));
  await openSettings();
  await page.getByRole('button',{name:'退出登录',exact:true}).click();
  await waitDevice('unauthorized');
  check('logout clears all device surfaces without deleting the owner snapshot',
    await bodyWeight()==='—'&&!(await body.textContent()).includes('67.6')&&
    Boolean(await page.evaluate(key=>localStorage.getItem(key),deviceKey(A)))&&legacyCalls===0);

  const fresh=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'});
  try{
    await fresh.route('**/*',routeFixture);
    const newDevice=await fresh.newPage();
    newDevice.on('pageerror',error=>errors.push(error.message));
    await newDevice.goto(ORIGIN+'/?epaccount=1');
    await newDevice.locator('#easy-login-phone').fill(A.phone);
    await newDevice.locator('#easy-login-password').fill(A.password);
    await newDevice.locator('#easy-login-submit').click();
    await newDevice.locator('#easy-login-dialog').waitFor({state:'hidden'});
    const readLocal=()=>newDevice.evaluate(key=>JSON.parse(localStorage.getItem(key)||'null'),scopedKey(A));
    check('fresh device recovers reviewed manual history, meals, nutrition snapshot, profile and favorites',
      await waitFor(async()=>{const items=(await readLocal())?._manualHealth;
        return same(items?.[healthId(A,'day',HEALTH_DAY)]?.payload?.value,historyDay)&&
          items?.[healthId(A,'library')]?.payload?.value?.favorites?.[0]?.meals?.[0]?.id===historyMeal.id&&
          items?.[healthId(A,'profile')]?.payload?.value?.height===179&&!items[bHealthId];
      },20000));
    await openLegacyNutrition(newDevice);
    await newDevice.locator('#health-day').fill(HEALTH_DAY);
    await newDevice.locator('#health-day').dispatchEvent('change');
    check('recovered manual history renders dates, meals and water',
      (await newDevice.locator('#health-meals').textContent()).includes(historyMeal.name)&&
      (await newDevice.locator('#health-water-count').textContent()).includes('250'));
  }finally{await fresh.close();}
  // ---- stage one: sensitive text, switch retry, isolated outbox entry, unverified start
  await page.locator('#easy-close-settings').click().catch(()=>{});
  if(!await login(A))throw new Error('login A for the stage-one checks failed');
  await openSettings();
  await page.locator('#easy-settings-back').click();
  await page.locator('#easy-settings-scroll [data-settings-open="backup"]').click();
  await page.locator('#easy-settings-page-backup').waitFor({state:'visible',timeout:15000});
  await page.locator('#easy-backup-download').click();
  const p0Revealed=await page.locator('#easy-backup-text').inputValue();
  check('a backup can be revealed for the current account',p0Revealed.includes('easy-pro-device-backup'),p0Revealed.slice(0,60));
  await page.locator('#easy-settings-back').click();
  await page.locator('#easy-settings-scroll [data-settings-open="account"]').click();
  await page.getByRole('button',{name:'退出登录',exact:true}).click();
  const p0Wiped=await page.evaluate(()=>({value:document.getElementById('easy-backup-text').value,hidden:document.getElementById('easy-backup-text').hidden,restore:document.getElementById('easy-restore-input').value}));
  check('signing out wipes the previous account backup and restore text',p0Wiped.value===''&&p0Wiped.hidden===true&&p0Wiped.restore==='',JSON.stringify(p0Wiped));
  await page.locator('#easy-close-settings').click().catch(()=>{});

  if(!await login(A))throw new Error('re-login A failed');
  await openSettings();
  await page.locator('#easy-account-card [data-account-action="switch"]').click();
  await page.locator('#easy-login-dialog').waitFor({state:'visible',timeout:15000});
  await page.locator('#easy-login-phone').fill(B.phone.replace('+86',''));
  await page.locator('#easy-login-password').fill('wrong-password');
  await page.locator('#easy-login-submit').click();
  await page.waitForFunction(()=>/切换未完成/.test(document.getElementById('easy-login-status')?.textContent??''),null,{timeout:20000});
  const p0RejectedText=(await page.locator('#easy-login-status').textContent())??'';
  check('a rejected switch offers a retry instead of a dead end',p0RejectedText.includes('切换未完成')&&!p0RejectedText.includes('请先登录账户'),p0RejectedText.slice(0,140));
  const p0Form=await page.evaluate(()=>({label:document.getElementById('easy-login-submit').textContent,disabled:document.getElementById('easy-login-submit').disabled,phone:document.getElementById('easy-login-phone').value}));
  check('the rejected switch leaves a usable sign-in form for a retry',p0Form.label==='登录'&&!p0Form.disabled&&p0Form.phone.includes(B.phone.replace('+86','')),JSON.stringify(p0Form));
  await page.evaluate(()=>{const d=document.getElementById('easy-login-dialog');if(d.open)d.close();});
  await page.locator('#easy-close-settings').click().catch(()=>{});
  if(!await login(B))throw new Error('sign in to B after the rejected switch failed');

  await context.setOffline(true);
  await recordSet(70,5,B);
  await page.locator('#journal-undo').click();
  await recordSet(71,6,B);
  await context.setOffline(false);
  await page.evaluate(()=>window.dispatchEvent(new Event('online')));
  const p0SecondSynced=await waitFor(()=>serverSets(B).some(r=>r.payload.weight===71),20000);
  check('an offline record that was undone no longer blocks the other records',p0SecondSynced,
    JSON.stringify(serverSets(B).map(r=>r.payload.weight)));
  check('the undone record never reaches the cloud',!serverSets(B).some(r=>r.payload.weight===70));

  // Leave the page idle so the browser can close even if a sync pass is still scheduled.
  await page.goto('about:blank').catch(()=>{});
  check('no uncaught page errors',errors.length===0,errors.join(' | '));
}finally{
  await browser.close();
  server.kill();
}
console.log(failed?`\n${failed} account end-to-end check(s) failed`:'\nall account end-to-end checks passed');
if(failed)process.exitCode=1;
