// End-to-end account isolation against the real built page and the real
// business functions. A stateful in-browser fake implements only the deployed
// easy_v2_* RPC contract; no production project is contacted.
//
// Run with Playwright installed (CI installs the pinned test tools):
//   node tests/isolated/account-e2e.browser.mjs
import {chromium} from 'playwright';
import {spawn} from 'node:child_process';
import {mkdirSync} from 'node:fs';

const PORT=8792;
const ORIGIN=`http://127.0.0.1:${PORT}`;
const UUID=(n)=>`${String(n).repeat(8)}-0000-4000-8000-${String(n).repeat(12)}`;
const A={id:UUID(1),phone:'+8613800000001',password:'alpha-password-1',name:'甲',legacy:'aaaaaaaa-0000-4000-8000-00000000000a'};
const B={id:UUID(2),phone:'+8613800000002',password:'bravo-password-2',name:'乙',legacy:'bbbbbbbb-0000-4000-8000-00000000000b'};
const ACCOUNTS=[A,B];
const SERVER_KEY='easy-pro-account-scope:';
const TRAINING='gym-map-training-v1';
const canon=v=>Array.isArray(v)?v.map(canon):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canon(v[k])])):v;
const same=(a,b)=>JSON.stringify(canon(a))===JSON.stringify(canon(b));

const rows=new Map(ACCOUNTS.map(a=>[a.id,new Map()]));
const seqs=new Map(ACCOUNTS.map(a=>[a.id,0]));
const tokens=new Map();
let tokenSerial=0;
let rejectRpc=false;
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
  const userRows=rows.get(account.id);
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
  return {applied};
}

const server=spawn('python3',['-m','http.server',String(PORT),'--bind','127.0.0.1','--directory','dist'],{stdio:'ignore'});
const browser=await chromium.launch({headless:true});
let failed=0;
const check=(name,ok,detail='')=>{console.log((ok?'PASS  ':'FAIL  ')+name+(ok?'':' :: '+detail));if(!ok)failed++;};
const waitFor=async(fn,timeout=10000)=>{const end=Date.now()+timeout;while(Date.now()<end){if(await fn())return true;await new Promise(r=>setTimeout(r,100));}return false;};

try{
  for(let i=0;i<40;i++){try{if((await fetch(ORIGIN+'/')).ok)break;}catch{}await new Promise(r=>setTimeout(r,200));}
  const context=await browser.newContext({viewport:{width:390,height:844}});
  await context.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url());
    if(url.origin===ORIGIN)return route.continue();
    if(req.method()==='OPTIONS')return route.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'*'}});
    const path=url.pathname;
    if(path==='/auth/v1/token'||path==='/auth/v1/signup'){
      let body={};try{body=JSON.parse(req.postData()||'{}');}catch{}
      const account=ACCOUNTS.find(a=>a.phone===body.phone&&a.password===body.password);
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
        return json(route,200,{ok:true,owner_id:account.id,
          body_measurements:[{measured_at:new Date().toISOString(),weight_kg:account===A?70:80}],daily_summaries:[]});
      }
      return json(route,404,{message:'unknown rpc'});
    }
    return route.abort();
  });
  const page=await context.newPage();
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')console.log('PAGE CONSOLE',m.text());});
  await page.goto(ORIGIN+'/?epaccount=1');
  await page.locator('#easy-account-launch input[type=tel]').waitFor({state:'visible',timeout:15000});

  const openSettings=async()=>{
    if(!await page.locator('#easy-settings-dialog').isVisible())await page.evaluate(()=>document.getElementById('easy-person-menu').click());
    await page.locator('#easy-settings-dialog').waitFor({state:'visible',timeout:15000});
  };
  const login=async(account)=>{
    await page.locator('#easy-account-launch input[type=tel]').fill(account.phone.replace('+86',''));
    await page.locator('#easy-account-launch input[type=password]').fill(account.password);
    await page.getByRole('button',{name:'登录',exact:true}).click();
    const ok=await waitFor(async()=>page.locator('#view-journal').isVisible(),15000);
    check(`login ${account.name}`,ok);
    return ok;
  };
  const scopedKey=account=>SERVER_KEY+account.id.toLowerCase()+':'+TRAINING;
  const localData=account=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)||'null'),scopedKey(account));
  const recordSet=async(weight,reps)=>{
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
  const serverSets=account=>[...rows.get(account.id).values()].filter(r=>r.kind==='set'&&!r.deleted);

  if(!await login(A))throw new Error('login A failed');
  const histLoaded=await waitFor(async()=>{const d=await localData(A);return d?.sets?.some(s=>s.id===`history-${A.id}`);},15000);
  check('A loads its own history after login',histLoaded);
  const profile=await page.evaluate(()=>window.GymJournal.navigationState().profileId);
  check('A records under its preserved profile, not the shared self row',profile===A.legacy,profile);
  const accessOwner=await page.evaluate(()=>window.EasyAccountAccess.current().owner);
  check('the shared account interface exposes the verified owner',accessOwner===A.id.toLowerCase(),String(accessOwner));
  const healthRead=await page.evaluate(()=>window.EasyAccountAccess.readHealth({p_from:'2026-12-01',p_to:'2026-12-02',p_limit:10}).then(r=>r,null));
  check('health read reuses the verified session without extra credentials',healthRead?.body_measurements?.[0]?.weight_kg===70,JSON.stringify(healthRead));
  check('the built app automatically shows the signed-in account health data',await waitFor(async()=>await page.locator('#measure-device-weight').textContent()==='70'));
  check('formal account mode removes the legacy binding controls',await page.locator('#measure-device-bind-form,#measure-device-unbind').count()===0);
  check('health read rejects a malformed range',await page.evaluate(()=>window.EasyAccountAccess.readHealth({p_from:'x',p_to:'y',p_limit:10}).then(()=>false,()=>true)));
  const screenshots='test-artifacts/v14-core';
  mkdirSync(screenshots,{recursive:true});
  await page.screenshot({path:`${screenshots}/02-today.png`});
  await page.locator('#view-data').click();
  await page.locator('#ep-body-metrics').getByText('70 kg').waitFor();
  await page.screenshot({path:`${screenshots}/03-data.png`});
  await page.locator('#view-journal').click();

  await recordSet(42.5,8);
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
  await recordSet(50,5);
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
    const both=await waitFor(()=>{
      const sets=serverSets(A);
      return sets.some(r=>r.item_id===target.item_id&&r.payload.weight===35)&&sets.some(r=>r.item_id!==target.item_id&&r.payload.weight===32);
    },20000);
    const conflictDebug=both?'':JSON.stringify(await page.evaluate(owner=>{
      const c=JSON.parse(localStorage.getItem('easy-pro-account-v2:'+owner)||'null');
      const d=JSON.parse(localStorage.getItem('easy-pro-account-scope:'+owner+':gym-map-training-v1')||'null');
      return {
        pending:Object.values(c?.pending??{}).map(o=>({id:o.item_id,weight:o.payload?.weight,expected:o.expected_seq,attempted:o.attempted})),
        rows:Object.values(c?.rows??{}).filter(r=>r.kind==='set').map(r=>[r.item_id,r.payload?.weight,r.seq]),
        outbox:Object.keys(d?._syncOutbox??{}),
        local:d?.sets?.filter(s=>s.weight===32||s.weight===35).map(s=>[s.id,s.weight]),
        syncError:window.__easyAccountSyncError??null
      };
    },A.id.toLowerCase()));
    check('conflict keeps both server and local versions',both,conflictDebug);
    const localBoth=await page.evaluate(key=>{const d=JSON.parse(localStorage.getItem(key));return d.sets.filter(s=>s.weight===35||s.weight===32).map(s=>s.weight).sort();},scopedKey(A));
    check('conflict copies are both present locally',same(localBoth,[32,35]),JSON.stringify(localBoth));
  }else check('conflict keeps both server and local versions',false,'target set missing');

  const backup=await page.evaluate(({owner,version})=>{
    const text=window.GymRecordCore.collectDeviceBackup(localStorage,version,owner);
    let rejected=false;
    try{window.GymRecordCore.planDeviceRestore(text,k=>localStorage.getItem(k),null);}catch{rejected=true;}
    return {text,rejected};
  },{owner:A.id,version:'3.8.49'});
  check('an account backup cannot be restored without the verified owner',backup.rejected);
  await waitFor(async()=>!Object.keys((await localData(A))?._syncOutbox??{}).length,15000);
  const finish=page.locator('#easy-finish-recording');
  if(await finish.isVisible())await finish.click();
  await page.locator('#view-data').click();
  const oldView=await page.evaluate(()=>window.EasyProUpdateView.capture());

  await page.evaluate(()=>{window.__accessChanges=[];window.EasyAccountAccess.onChange(s=>window.__accessChanges.push(s.owner));});
  await openSettings();
  await page.getByRole('button',{name:'切换账户',exact:true}).click();
  await page.locator('#easy-account-card input[type=tel]').fill(B.phone.replace('+86',''));
  await page.locator('#easy-account-card input[type=password]').fill(B.password);
  await page.getByRole('button',{name:'验证并切换',exact:true}).click();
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
  check('the built app switches to the target account health data',await waitFor(async()=>await page.locator('#measure-device-weight').textContent()==='80'));
  check('the shared interface notifies the account switch',await page.evaluate(id=>(window.__accessChanges||[]).includes(id),B.id.toLowerCase()),JSON.stringify(await page.evaluate(()=>({changes:window.__accessChanges,now:window.EasyAccountAccess.current()}))));
  check('switch closes the previous account settings and navigates to today',!await page.locator('#easy-settings-dialog').isVisible()&&await page.evaluate(()=>window.GymJournal.navigationState().pane==='log'));
  check('an update snapshot cannot reopen the previous account’s history',await page.evaluate(snapshot=>{
    window.EasyProUpdateView.restore(snapshot);
    return window.GymJournal.navigationState().pane==='log';
  },oldView));
  const bHistory=await waitFor(async()=>{const d=await localData(B);return d?.sets?.some(s=>s.id===`history-${B.id}`);},15000);
  check('B loads only its own history',bHistory);
  const bLeak=await page.evaluate(key=>{const d=JSON.parse(localStorage.getItem(key)||'null');return Boolean(d?.sets?.some(s=>s.weight===42.5||s.weight===50));},scopedKey(B));
  check('B view contains no A records',!bLeak);
  const aIntact=await localData(A);
  check('A local data remains intact after switching away',Boolean(aIntact?.sets?.some(s=>s.id===`history-${A.id}`))&&aIntact.sets.length>=3,JSON.stringify(aIntact?.sets?.map(s=>[s.id,s.weight])));
  await page.locator('#view-data').click();
  await page.locator('#ep-body-open').click();
  await page.locator('#measure-mode-manual').click();
  await page.locator('#measure-weight').fill('83');
  await page.locator('#measure-form').getByRole('button',{name:'保存',exact:true}).click();
  check('a manual body measurement saves in the signed-in scope',await waitFor(async()=>(await localData(B))?.bodyStats?.some(row=>row.weight===83)));
  check('the previous account does not receive the manual record',!(await localData(A))?.bodyStats?.some(row=>row.weight===83));
  await page.locator('#view-journal').click();

  // The transition has two queues: the account cache and the journal outbox.
  // Logout must be blocked by either one, not just the cache.
  await context.setOffline(true);
  await recordSet(60,3);
  const bOutbox=await waitFor(async()=>{const d=await localData(B);return Object.keys(d?._syncOutbox??{}).length>0;},10000);
  check('offline B record stays in the journal outbox',bOutbox);
  await openSettings();
  await page.getByRole('button',{name:'切换账户',exact:true}).click();
  await page.locator('#easy-account-card input[type=tel]').fill(A.phone.replace('+86',''));
  await page.locator('#easy-account-card input[type=password]').fill(A.password);
  await page.getByRole('button',{name:'验证并切换',exact:true}).click();
  check('switch is blocked while the old account has pending records',await waitFor(async()=>/待同步/.test(await page.locator('#easy-account-card p[role=status]').textContent())));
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
  check('the login form returns after the session expires',await page.locator('#easy-account-launch input[type=tel]').isVisible());
  check('no uncaught page errors',errors.length===0,errors.join(' | '));
}finally{
  await browser.close();
  server.kill();
}
console.log(failed?`\n${failed} account end-to-end check(s) failed`:'\nall account end-to-end checks passed');
if(failed)process.exitCode=1;
