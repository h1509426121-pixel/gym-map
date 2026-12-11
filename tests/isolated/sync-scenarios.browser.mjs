// Sync scenario regression against the real built page, the real business
// functions and a stateful in-browser fake of the deployed easy_v2_* contract.
// Two independent browser contexts act as two devices of one account; no
// production project is contacted.
//
// Run with Playwright installed:
//   node tests/isolated/sync-scenarios.browser.mjs
//
// Scenarios already proven by tests/isolated/account-e2e.browser.mjs (first
// upload, offline queue, reconnect upload, account isolation, revoked session)
// are not repeated here; this file covers the gaps recorded in
// docs/development/sync-scenarios.md.
import {chromium} from 'playwright';
import {spawn} from 'node:child_process';

const PORT=8794;
const ORIGIN=`http://127.0.0.1:${PORT}`;
const UUID=(n)=>`${String(n).repeat(8)}-0000-4000-8000-${String(n).repeat(12)}`;
const A={id:UUID(1),phone:'+8613800000001',password:'alpha-password-1',name:'甲',legacy:'aaaaaaaa-0000-4000-8000-00000000000a'};
const ACCOUNTS=[A];
const SERVER_KEY='easy-pro-account-scope:';
const TRAINING='gym-map-training-v1';
const CACHE_KEY='easy-pro-account-v2:'+A.id.toLowerCase();

const rows=new Map([[A.id,new Map()]]);
const seqs=new Map([[A.id,0]]);
const tokens=new Map();
let tokenSerial=0;
let pushMode='ok';      // ok | fail | lost
let rejectRpc=false;
let pushCalls=0;
const claimed=new Set();

const canon=v=>Array.isArray(v)?v.map(canon):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canon(v[k])])):v;
const same=(a,b)=>JSON.stringify(canon(a))===JSON.stringify(canon(b));
const userOf=token=>tokens.get(token)??null;
const authOf=req=>userOf((req.headers()['authorization']??'').replace(/^Bearer\s+/i,''));

function seed(kind,itemId,payload,deleted=false){
  const seq=seqs.get(A.id)+1;seqs.set(A.id,seq);
  rows.get(A.id).set(`${kind}:${itemId}`,{kind,item_id:itemId,payload,deleted,seq,updated_at:new Date().toISOString()});
}
seed('profile',A.legacy,{id:A.legacy,name:A.name,updatedAt:'seed'});

function json(route,status,body){
  return route.fulfill({status,contentType:'application/json',headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'*'},body:JSON.stringify(body)});
}
function session(account){
  const token=`access-${++tokenSerial}-${account.id}`;
  tokens.set(token,account);
  const now=Math.floor(Date.now()/1000);
  return {access_token:token,token_type:'bearer',expires_in:3600,expires_at:now+3600,refresh_token:`refresh-${account.id}`,user:{id:account.id,aud:'authenticated',role:'authenticated',phone:account.phone,app_metadata:{},user_metadata:{}}};
}
// The deployed contract: the owner comes from the session, expected_seq guards
// the revision, an identical replay is idempotent and a foreign owner is refused.
function applyPush(account,ops){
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
// A restore to an earlier point: the newest row disappears and the remaining
// sequence is renumbered, so a client cursor ahead of the server must reset.
function restoreToEarlierPoint(){
  const list=[...rows.get(A.id).values()].sort((a,b)=>a.seq-b.seq);
  const dropped=list.pop();
  if(dropped)rows.get(A.id).delete(`${dropped.kind}:${dropped.item_id}`);
  let seq=0;
  for(const row of list){seq+=1;row.seq=seq;}
  seqs.set(A.id,seq);
  return dropped;
}

const routeFixture=async route=>{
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
    if(!account||rejectRpc)return json(route,401,{message:'invalid token'});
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
      if(body.p_apply)claimed.add(account.id);
      return json(route,200,{owner_id:account.id,...(claimed.has(account.id)?{state:'claimed',count:1}:{state:'ready',label:account.name})});
    }
    if(method==='easy_v2_pull'){
      const since=Number(body.p_since)||0,limit=Number(body.p_limit)||100;
      const max=seqs.get(account.id);
      if(since>max)return json(route,400,{code:'22023',message:'CURSOR_RESET_REQUIRED'});
      const items=[...rows.get(account.id).values()].filter(r=>r.seq>since).sort((a,b)=>a.seq-b.seq);
      return json(route,200,{owner_id:account.id,server_seq:max,has_more:items.length>limit,items:items.slice(0,limit)});
    }
    if(method==='easy_v2_push'){
      pushCalls+=1;
      const ops=Array.isArray(body.p_ops)?body.p_ops:[];
      if(pushMode==='fail')return json(route,503,{message:'fixture unavailable'});
      const result=applyPush(account,ops);
      if(result.error)return json(route,400,result.error);
      if(pushMode==='lost')return route.abort('connectionfailed');
      return json(route,200,{owner_id:account.id,applied:result.applied});
    }
    if(method==='easy_v2_health_read')return json(route,200,{ok:true,owner_id:account.id,binding:'unbound'});
    return json(route,404,{message:'unknown rpc'});
  }
  return route.fulfill({status:404,body:'not found'});
};

const server=spawn('python3',['-m','http.server',String(PORT),'--bind','127.0.0.1','--directory','dist'],{stdio:'ignore'});
const browser=await chromium.launch({headless:true});
let failed=0;
const check=(name,ok,detail='')=>{console.log((ok?'PASS  ':'FAIL  ')+name+(ok?'':' :: '+detail));if(!ok)failed++;};
const waitFor=async(fn,timeout=15000)=>{const end=Date.now()+timeout;while(Date.now()<end){if(await fn())return true;await new Promise(r=>setTimeout(r,150));}return false;};
const waitForValue=async(fn,timeout=15000)=>{const end=Date.now()+timeout;while(Date.now()<end){const value=await fn();if(value)return value;await new Promise(r=>setTimeout(r,150));}return null;};

const scopedKey=SERVER_KEY+A.id.toLowerCase()+':'+TRAINING;
const localData=page=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)||'null'),scopedKey);
const cacheState=page=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)||'null'),CACHE_KEY);
const serverSets=()=>[...rows.get(A.id).values()].filter(r=>r.kind==='set');
const serverRow=id=>rows.get(A.id).get('set:'+id)??null;
const outboxKeys=async page=>Object.keys((await localData(page))?._syncOutbox??{});
const localSets=async page=>(await localData(page))?.sets??[];
const syncClick=page=>page.evaluate(()=>document.getElementById('journal-sync-now').click());
const syncError=page=>page.evaluate(()=>window.__easyAccountSyncError??null);
const clearSyncError=page=>page.evaluate(()=>{delete window.__easyAccountSyncError;});
const ownerOf=page=>page.evaluate(()=>window.EasyAccountScope?.owner??null);
const setWeight=(page,id)=>page.evaluate(({key,id})=>{const d=JSON.parse(localStorage.getItem(key)||'null');return d?.sets?.find(s=>s.id===id)?.weight??null;},{key:scopedKey,id});
const newestSetId=async page=>(await localSets(page)).at(-1)?.id??null;

async function openDevice(){
  const context=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'});
  await context.route('**/*',routeFixture);
  const page=await context.newPage();
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(ORIGIN+'/?epaccount=1&epupgrade=1');
  await page.locator('#view-journal').waitFor({state:'visible',timeout:15000});
  return {context,page,errors};
}
// The standalone login page is used whenever it is already open (first launch,
// revoked session); otherwise it is opened from the settings account page.
async function login(device){
  const {page}=device;
  const dialog=page.locator('#easy-login-dialog');
  await page.waitForFunction(()=>{const d=document.getElementById('easy-login-dialog'),local=document.getElementById('easy-login-local');return !d?.open||Boolean(local&&!local.disabled);},{timeout:15000});
  if(!await dialog.evaluate(d=>d.open)){
    const finishing=page.locator('#easy-finish-recording');
    if(await finishing.isVisible())await finishing.click();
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
  const ok=await waitFor(async()=>Boolean(await ownerOf(page).catch(()=>null)),15000);
  await page.evaluate(()=>{const d=document.getElementById('easy-login-dialog');if(d.open)d.close();});
  await page.locator('#easy-close-settings').click({timeout:2000}).catch(()=>{});
  return ok;
}
// The completed-set list belongs to the selected movement, so the exercise
// context is opened before recording or editing a set.
async function openMovement(page){
  return page.evaluate(()=>{
    const parsed=JSON.parse(document.getElementById('equipment-data').textContent);
    const equipment=Array.isArray(parsed)?parsed:parsed.equipment;
    const record=equipment.find(x=>x.suggestedMoves?.includes('bench-press'))||equipment.find(x=>x.actionName==='平板杠铃卧推')||equipment.find(x=>x.suggestedMoves?.length);
    window.GymJournal.open(record,'preset:bench-press');
    const dock=document.getElementById('journal-entry-dock');
    return {record:record?{id:record.id,moves:record.suggestedMoves}:null,dockHidden:dock?.hidden??null,
      nav:window.GymJournal.navigationState(),recording:document.querySelector('.app')?.dataset.recording,
      feedback:document.getElementById('journal-feedback')?.textContent};
  });
}
async function recordSet(page,weight,reps){
  await openMovement(page);
  await page.locator('#journal-weight').waitFor({state:'visible',timeout:10000});
  await page.locator('#journal-weight').fill(String(weight));
  await page.locator('#journal-reps').fill(String(reps));
  await page.locator('#journal-save-set').click();
}
async function editSet(page,id,weight){
  await openMovement(page);
  await page.locator(`#journal-completed button[data-edit="${id}"]`).click({timeout:10000});
  await page.locator('#journal-weight').waitFor({state:'visible',timeout:10000});
  await page.locator('#journal-weight').fill(String(weight));
  await page.locator('#journal-save-set').click();
}
async function editSetField(page,id,fields){
  await openMovement(page);
  await page.locator(`#journal-completed button[data-edit="${id}"]`).click({timeout:10000});
  await page.locator('#journal-weight').waitFor({state:'visible',timeout:10000});
  if(fields.weight!=null)await page.locator('#journal-weight').fill(String(fields.weight));
  if(fields.reps!=null)await page.locator('#journal-reps').fill(String(fields.reps));
  await page.locator('#journal-save-set').click();
}
async function undoLast(page){
  const undo=page.locator('#journal-undo');
  if(!await undo.isVisible())return false;
  await undo.click({timeout:5000});
  return true;
}
// The verified account profile must be the recording profile; the person
// dialog is only used when the app did not select it by itself.
async function ensureProfile(page){
  const current=()=>page.evaluate(()=>window.GymJournal.navigationState().profileId);
  if(await current()===A.legacy)return true;
  const avatar=page.locator('#easy-person-avatar');
  if(!await avatar.isVisible())return false;
  await avatar.click();
  const option=page.locator(`#journal-person-list button[data-choose-person="${A.legacy}"]`);
  if(await option.count())await option.click();
  return await current()===A.legacy;
}

try{
  for(let i=0;i<40;i++){try{if((await fetch(ORIGIN+'/')).ok)break;}catch{}await new Promise(r=>setTimeout(r,200));}

  const deviceA=await openDevice();
  const A1=deviceA.page;
  check('device A signs in and claims its verified profile',await login(deviceA));
  check('device A pulls the account profile',await waitFor(async()=>(await localData(A1))?.profiles?.some(p=>p.id===A.legacy),15000));
  check('device A records under the verified account profile',await ensureProfile(A1),String(await A1.evaluate(()=>window.GymJournal.navigationState().profileId)));

  // ---- S02 modify: an edit keeps the item id and advances the server revision
  await recordSet(A1,40,10);
  const editId=await waitForValue(async()=>{const id=await newestSetId(A1);return serverRow(id)?.payload?.weight===40?id:null;});
  check('S02 the new set is stored under its own item id',Boolean(editId),JSON.stringify(serverSets().map(r=>[r.item_id,r.payload?.weight,r.seq])));
  const seqBefore=serverRow(editId)?.seq??0;
  await editSet(A1,editId,42);
  const edited=await waitFor(async()=>serverRow(editId)?.payload?.weight===42,15000);
  check('S02 the edit updates the same server row with a newer revision',
    edited&&serverRow(editId).seq>seqBefore&&serverSets().filter(r=>r.item_id===editId).length===1,
    JSON.stringify({row:serverRow(editId),seqBefore}));
  check('S02 the acknowledged edit leaves no pending operation',
    await waitFor(async()=>(await outboxKeys(A1)).length===0,15000),JSON.stringify(await outboxKeys(A1)));
  const callsBefore=pushCalls;
  for(let i=0;i<3;i++)await syncClick(A1);
  await A1.waitForTimeout(800);
  check('S05 repeated syncs create no duplicate rows',
    pushCalls>=callsBefore&&serverSets().filter(r=>r.item_id===editId).length===1,
    JSON.stringify(serverSets().map(r=>[r.item_id,r.seq])));

  // ---- second device of the same account
  const deviceB=await openDevice();
  const B1=deviceB.page;
  check('device B signs in to the same account',await login(deviceB));
  check('S12 device B receives the record created on device A',
    await waitFor(async()=>(await localSets(B1)).some(s=>s.id===editId&&s.weight===42),20000),
    JSON.stringify((await localSets(B1)).map(s=>[s.id,s.weight])));
  check('device B records under the verified account profile',await ensureProfile(B1),String(await B1.evaluate(()=>window.GymJournal.navigationState().profileId)));

  // ---- S03 delete: a tombstone reaches the server and removes the row on the other device
  await recordSet(A1,45,10);
  const deleteId=await waitForValue(async()=>{const id=await newestSetId(A1);return serverRow(id)?.payload?.weight===45?id:null;});
  check('S03 the delete target exists on the server',Boolean(deleteId));
  await waitFor(async()=>(await outboxKeys(A1)).length===0,15000);
  check('S03 the undo action is available for the saved set',await undoLast(A1));
  const tombstoned=await waitFor(async()=>serverRow(deleteId)?.deleted===true,15000);
  check('S03 undo uploads a tombstone for the same item id',tombstoned,JSON.stringify(serverRow(deleteId)));
  await syncClick(B1);
  check('S03 device B removes the deleted record',
    await waitFor(async()=>!(await localSets(B1)).some(s=>s.id===deleteId),15000),
    JSON.stringify((await localSets(B1)).map(s=>s.id)));
  const trashEntry=await A1.evaluate(()=>window.GymJournal.trashList().find(entry=>entry.kind==='set')??null);
  check('S03 device A keeps a local trash entry',Boolean(trashEntry)&&String(trashEntry.summary).includes('45'),JSON.stringify(trashEntry));

  // ---- S04 restore: the deletion is undone under the original id and travels to the other device
  const trashId=trashEntry?.id??null;
  await A1.evaluate(id=>window.GymJournal.restoreTrash(id),trashId);
  const restoredId=await waitForValue(async()=>{const hit=(await localSets(A1)).find(s=>s.id===deleteId);return hit?.id??null;});
  check('S04 restore revives the original record id',restoredId===deleteId,JSON.stringify({restoredId,deleteId}));
  const revived=await waitFor(async()=>serverRow(deleteId)?.deleted===false&&serverRow(deleteId)?.payload?.weight===45,20000);
  check('S04 the restored record is un-deleted on the server',revived,JSON.stringify(serverRow(deleteId)));
  check('S04 the recycle-bin copy is gone after the restore',
    await waitFor(async()=>!(await A1.evaluate(id=>window.GymJournal.trashList().some(entry=>entry.id===id),trashId)),10000));
  await syncClick(B1);
  check('S04 device B sees the restored record again',
    await waitFor(async()=>(await localSets(B1)).some(s=>s.id===deleteId),15000),
    JSON.stringify((await localSets(B1)).map(s=>[s.id,s.weight])));

  // ---- S03b cross-device recycle bin: device B sees the deletion and can restore it
  await recordSet(A1,43,8);
  const binId=await waitForValue(async()=>{const id=await newestSetId(A1);return serverRow(id)?.payload?.weight===43?id:null;});
  await waitFor(async()=>(await outboxKeys(A1)).length===0,15000);
  check('S03b the record exists before the delete',Boolean(binId));
  await undoLast(A1);
  await waitFor(async()=>serverRow(binId)?.deleted===true,20000);
  await syncClick(B1);
  const bTrash=await waitForValue(async()=>{
    const entry=await B1.evaluate(()=>window.GymJournal.trashList().find(item=>item.kind==='set'&&String(item.summary).includes('43'))??null);
    return entry?.id??null;
  },20000);
  check('S03b device B sees the deleted record in its recycle bin',Boolean(bTrash));
  check('S03b device B no longer shows the deleted record',!(await localSets(B1)).some(s=>s.id===binId));
  if(bTrash)await B1.evaluate(id=>window.GymJournal.restoreTrash(id),bTrash);
  const revivedByB=await waitFor(async()=>serverRow(binId)?.deleted===false&&serverRow(binId)?.payload?.weight===43,20000);
  check('S03b restoring on device B un-deletes the record for every device',revivedByB,JSON.stringify(serverRow(binId)));
  await syncClick(A1);
  check('S03b device A sees the record restored by device B',
    await waitFor(async()=>(await localSets(A1)).some(s=>s.id===binId),15000),
    JSON.stringify((await localSets(A1)).map(s=>[s.id,s.weight])));

  // ---- S12 multi-device edit propagation
  await editSet(B1,restoredId,46);
  check('S12 the device B edit updates the shared server row',
    await waitFor(async()=>serverRow(restoredId)?.payload?.weight===46,15000),JSON.stringify(serverRow(restoredId)));
  await syncClick(A1);
  check('S12 device A receives the edit made on device B',
    await waitFor(async()=>await setWeight(A1,restoredId)===46,15000),String(await setWeight(A1,restoredId)));
  check('S12 the edited record is still a single server row',serverSets().filter(r=>r.item_id===restoredId).length===1);

  // ---- S13b lossless auto-merge: two devices change different fields of the same record
  await recordSet(A1,60,10);
  const mergeId=await waitForValue(async()=>{const id=await newestSetId(A1);return serverRow(id)?.payload?.weight===60?id:null;});
  await waitFor(async()=>(await outboxKeys(A1)).length===0,15000);
  await syncClick(B1);
  await waitFor(async()=>(await localSets(B1)).some(s=>s.id===mergeId),15000);
  await deviceA.context.setOffline(true);
  await deviceB.context.setOffline(true);
  await editSetField(A1,mergeId,{weight:61});
  await editSetField(B1,mergeId,{reps:12});
  check('S13b both devices hold an unsynced edit of the same record',
    (await outboxKeys(A1)).includes(`set:${mergeId}`)&&(await outboxKeys(B1)).includes(`set:${mergeId}`),
    JSON.stringify({a:await outboxKeys(A1),b:await outboxKeys(B1)}));
  await deviceB.context.setOffline(false);
  await syncClick(B1);
  check('S13b the first device to sync wins the server row',
    await waitFor(async()=>serverRow(mergeId)?.payload?.reps===12,20000),JSON.stringify(serverRow(mergeId)));
  await deviceA.context.setOffline(false);
  await syncClick(A1);
  const merged=await waitFor(async()=>serverRow(mergeId)?.payload?.weight===61&&serverRow(mergeId)?.payload?.reps===12,20000);
  check('S13b the two edits are merged without losing either change',merged,JSON.stringify(serverRow(mergeId)));
  check('S13b no manual conflict was raised for the merged record',
    !(await A1.evaluate(id=>window.EasySyncConflicts.list().then(list=>list.some(c=>c.item_id===id&&c.status==='open')),mergeId)));
  check('S13b the merged record is still a single server row',serverSets().filter(r=>r.item_id===mergeId).length===1);
  await syncClick(B1);
  check('S13b device B receives the merged record',
    await waitFor(async()=>{const row=(await localSets(B1)).find(s=>s.id===mergeId);return row?.weight===61&&row?.reps===12;},20000),
    JSON.stringify((await localSets(B1)).map(s=>[s.id,s.weight,s.reps])));

  // ---- S15 delete on one device against a pending edit on the other: no resurrection of the id
  await recordSet(A1,47,10);
  const raceId=await waitForValue(async()=>{const id=await newestSetId(A1);return serverRow(id)?.payload?.weight===47?id:null;});
  await syncClick(B1);
  await waitFor(async()=>(await localSets(B1)).some(s=>s.id===raceId),15000);
  await deviceB.context.setOffline(true);
  await editSet(B1,raceId,48);
  check('S15 the offline edit on device B stays in its durable outbox',
    (await outboxKeys(B1)).includes(`set:${raceId}`),JSON.stringify(await outboxKeys(B1)));
  await waitFor(async()=>(await outboxKeys(A1)).length===0,15000);
  check('S15 device A can delete the record',await undoLast(A1));
  check('S15 device A deletes the record while device B holds an unsynced edit',
    await waitFor(async()=>serverRow(raceId)?.deleted===true,15000),JSON.stringify(serverRow(raceId)));
  await deviceB.context.setOffline(false);
  await syncClick(B1);
  // Conflicts now persist both versions and wait for explicit confirmation.
  const conflictKey=JSON.stringify(['set',raceId]);
  const raised=await waitFor(async()=>(await B1.evaluate(()=>window.EasySyncConflicts?.list?.()??[])).some(c=>c.item_id===raceId&&c.status==='open'),20000);
  check('S15 the delete-vs-update conflict is persisted with both versions',Boolean(raised));
  const detail=raised?await B1.evaluate(id=>window.EasySyncConflicts.get(id),conflictKey):null;
  check('S15 the deleted server version and the local edit are both snapshotted',
    Boolean(detail&&detail.server.deleted===true&&detail.local.payload.weight===48));
  const resolved=await B1.evaluate(async id=>{
    const r=await window.EasySyncConflicts.resolve(id,'keep_both');
    return Boolean(r.conflict.resolution?.result_item_id||r.conflict.resolution?.archived);
  },conflictKey);
  check('S15 explicit keep_both is accepted',resolved);
  await syncClick(B1);
  const keptBoth=await waitFor(async()=>{
    const sets=serverSets();
    return sets.some(r=>r.item_id===raceId&&r.deleted===true)&&sets.some(r=>r.item_id!==raceId&&r.payload?.weight===48&&!r.deleted);
  },20000);
  check('S15 the deleted id is not resurrected and the local edit survives under a new id',keptBoth,
    JSON.stringify(serverSets().map(r=>[r.item_id,r.payload?.weight,r.deleted,r.seq])));
  check('S15 device B keeps exactly one copy of its edited record',
    (await localSets(B1)).filter(s=>s.weight===48).length===1,JSON.stringify((await localSets(B1)).map(s=>[s.id,s.weight])));
  check('S15 device B finishes the conflict round without a stuck operation',
    await waitFor(async()=>(await outboxKeys(B1)).length===0,20000),
    JSON.stringify({outbox:await outboxKeys(B1),error:await syncError(B1)}));

  // ---- S06 interrupted upload: the server committed, the response never arrived
  await deviceA.context.setOffline(true);
  await recordSet(A1,50,10);
  const lostId=await newestSetId(A1);
  check('S06 the offline record waits in the outbox',(await outboxKeys(A1)).includes(`set:${lostId}`));
  pushMode='lost';
  await deviceA.context.setOffline(false);
  await syncClick(A1);
  check('S06 the server committed the interrupted upload',
    await waitFor(async()=>serverRow(lostId)?.payload?.weight===50,15000),JSON.stringify(serverRow(lostId)));
  check('S06 the client keeps the unacknowledged operation',
    (await outboxKeys(A1)).includes(`set:${lostId}`),JSON.stringify(await outboxKeys(A1)));
  pushMode='ok';
  await A1.reload();
  await A1.locator('#view-journal').waitFor({state:'visible',timeout:15000});
  check('S06 the retry after a restart acknowledges the same operation',
    await waitFor(async()=>(await outboxKeys(A1)).length===0,20000),
    JSON.stringify({outbox:await outboxKeys(A1),error:await syncError(A1)}));
  check('S06 the interrupted upload produced exactly one server row',serverSets().filter(r=>r.item_id===lostId).length===1);

  // ---- S09 failed upload: the queue survives and the retry uploads exactly once
  await deviceA.context.setOffline(true);
  await recordSet(A1,52,10);
  const retryId=await newestSetId(A1);
  pushMode='fail';
  await clearSyncError(A1);
  await deviceA.context.setOffline(false);
  await syncClick(A1);
  const failedOnce=await waitFor(async()=>Boolean(await syncError(A1)),15000);
  check('S09 a rejected upload reports an error and keeps the record',
    failedOnce&&(await outboxKeys(A1)).includes(`set:${retryId}`)&&!serverRow(retryId),
    JSON.stringify({error:await syncError(A1),outbox:await outboxKeys(A1)}));
  pushMode='ok';
  await syncClick(A1);
  check('S09 the retry uploads exactly once',
    await waitFor(async()=>serverRow(retryId)?.payload?.weight===52,15000)&&serverSets().filter(r=>r.item_id===retryId).length===1,
    JSON.stringify(serverSets().map(r=>[r.item_id,r.payload?.weight])));

  // ---- S10 re-login: an unsynced record survives a revoked session and uploads after signing in again
  await deviceA.context.setOffline(true);
  await recordSet(A1,54,10);
  const reloginId=await newestSetId(A1);
  rejectRpc=true;
  await deviceA.context.setOffline(false);
  await syncClick(A1);
  check('S10 a revoked session closes the private view',await waitFor(async()=>await ownerOf(A1)===null,20000));
  const kept=await localData(A1);
  check('S10 the unsynced record and its outbox entry survive the revoked session',
    Boolean(kept?.sets?.some(s=>s.id===reloginId))&&Object.keys(kept?._syncOutbox??{}).includes(`set:${reloginId}`),
    JSON.stringify(Object.keys(kept?._syncOutbox??{})));
  rejectRpc=false;
  check('S10 the account signs in again',await login(deviceA));
  check('device A records under the verified account profile',await ensureProfile(A1),String(await A1.evaluate(()=>window.GymJournal.navigationState().profileId)));
  await syncClick(A1);
  check('S10 the pending record uploads after signing in again',
    await waitFor(async()=>serverRow(reloginId)?.payload?.weight===54,20000)&&serverSets().filter(r=>r.item_id===reloginId).length===1,
    JSON.stringify(serverSets().map(r=>[r.item_id,r.payload?.weight])));

  // ---- S16 cursor reset: a server restore behind the client cursor forces a full re-pull
  const cursorBefore=(await cacheState(A1))?.cursor??0;
  const dropped=restoreToEarlierPoint();
  const serverMax=seqs.get(A.id);
  await clearSyncError(A1);
  await syncClick(A1);
  const reset=await waitFor(async()=>((await cacheState(A1))?.cursor??-1)===serverMax,20000);
  check('S16 a cursor ahead of the server resets and re-pulls',cursorBefore>serverMax&&reset,
    JSON.stringify({cursorBefore,serverMax,cursor:(await cacheState(A1))?.cursor,dropped:dropped?.item_id}));
  const localAfterReset=await localSets(A1);
  check('S16 the reset leaves no duplicate local records',new Set(localAfterReset.map(s=>s.id)).size===localAfterReset.length);
  check('S16 the reset reports no sync error',!(await syncError(A1)),JSON.stringify(await syncError(A1)));

  // ---- S14 delete against a newer remote revision fails closed
  await recordSet(B1,56,10);
  const conflictId=await waitForValue(async()=>{const id=await newestSetId(B1);return serverRow(id)?.payload?.weight===56?id:null;});
  check('S14 device B publishes the record that device A will revise',Boolean(conflictId));
  await syncClick(A1);
  await waitFor(async()=>(await localSets(A1)).some(s=>s.id===conflictId),15000);
  check('device A records under the verified account profile',await ensureProfile(A1),String(await A1.evaluate(()=>window.GymJournal.navigationState().profileId)));
  await deviceB.context.setOffline(true);
  await waitFor(async()=>(await outboxKeys(B1)).length===0,15000);
  await editSet(A1,conflictId,58);
  check('S14 device A publishes a newer revision of the same record',
    await waitFor(async()=>serverRow(conflictId)?.payload?.weight===58,15000),JSON.stringify(serverRow(conflictId)));
  check('S14 device B deletes the record offline',await undoLast(B1)&&(await outboxKeys(B1)).includes(`set:${conflictId}`),
    JSON.stringify(await outboxKeys(B1)));
  await clearSyncError(B1);
  await deviceB.context.setOffline(false);
  await syncClick(B1);
  const closed=await waitFor(async()=>(await B1.evaluate(()=>window.EasySyncConflicts?.list?.()??[])).some(c=>c.item_id===conflictId&&c.status==='open'),20000);
  check('S14 the stale delete is refused instead of erasing the newer revision',
    closed&&serverRow(conflictId)?.deleted===false&&serverRow(conflictId)?.payload?.weight===58,
    JSON.stringify({row:serverRow(conflictId)}));
  check('S14 the refused delete stays visible as an unsynced local operation',
    (await outboxKeys(B1)).includes(`set:${conflictId}`),JSON.stringify(await outboxKeys(B1)));

  check('no uncaught page errors',deviceA.errors.length===0&&deviceB.errors.length===0,[...deviceA.errors,...deviceB.errors].join(' | '));
}catch(error){
  failed++;
  console.log('FAIL  suite aborted :: '+(error?.stack||error));
}finally{
  await browser.close();
  server.kill();
}
console.log(failed?`${failed} sync scenario check(s) failed`:'all sync scenario checks passed');
process.exit(failed?1:0);
