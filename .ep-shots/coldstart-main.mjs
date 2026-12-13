// Cold-start acceptance scenarios against a fake account server. Not part of the repository.
import {createRequire} from 'node:module';
import {spawn} from 'node:child_process';
const require=createRequire('/workspace/.ep-main/');
const {chromium}=require('playwright');
const PORT=8782,ORIGIN=`http://127.0.0.1:${PORT}`;
const UUID=n=>`${String(n).repeat(8)}-0000-4000-8000-${String(n).repeat(12)}`;
const A={id:UUID(1),phone:'13800000001',email:'p8613800000001@phone.easypro.local',password:'alpha-password-1',name:'甲',legacy:'aaaaaaaa-0000-4000-8000-00000000000a'};
const B={id:UUID(2),phone:'13800000002',email:'p8613800000002@phone.easypro.local',password:'bravo-password-2',name:'乙',legacy:'bbbbbbbb-0000-4000-8000-00000000000b'};
const rows=new Map([[A.id,new Map()],[B.id,new Map()]]);
const seqs=new Map([[A.id,1],[B.id,1]]);
const tokens=new Map();let serial=0;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const json=(route,status,body)=>route.fulfill({status,contentType:'application/json',headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'*'},body:JSON.stringify(body)});
for(const acc of [A,B])rows.get(acc.id).set('profile:'+acc.legacy,{kind:'profile',item_id:acc.legacy,payload:{id:acc.legacy,name:acc.name,updatedAt:'seed'},deleted:false,seq:1,updated_at:new Date().toISOString()});
const control={mode:'normal',delayUser:0,delayMe:0,userId:null};
function session(account){const token=`access-${++serial}-${account.id}`;tokens.set(token,account);const now=Math.floor(Date.now()/1000);return {access_token:token,token_type:'bearer',expires_in:3600,expires_at:now+3600,refresh_token:`refresh-${account.id}`,user:{id:account.id,aud:'authenticated',role:'authenticated',email:account.email,app_metadata:{},user_metadata:{}}};}
const authOf=req=>tokens.get((req.headers()['authorization']??'').replace(/^Bearer\s+/i,''))??null;
function push(account,ops){
  const userRows=new Map(rows.get(account.id));let seq=seqs.get(account.id);const applied=[];
  for(const op of ops){
    const key=`${op.kind}:${op.item_id}`,existing=userRows.get(key);
    if(existing&&JSON.stringify(existing.payload)===JSON.stringify(op.payload??{})&&existing.deleted===op.deleted){applied.push({kind:op.kind,item_id:op.item_id,seq:existing.seq});continue;}
    if(op.expected_seq!==(existing?.seq??0))return {error:{code:'40001',message:'SYNC_CONFLICT'}};
    seq+=1;userRows.set(key,{kind:op.kind,item_id:op.item_id,payload:op.deleted?{}:op.payload,deleted:op.deleted,seq,updated_at:new Date().toISOString()});
    applied.push({kind:op.kind,item_id:op.item_id,seq});
  }
  seqs.set(account.id,seq);rows.set(account.id,userRows);return {applied};
}
const server=spawn('python3',['-m','http.server',String(PORT),'--bind','127.0.0.1','--directory','/workspace/.ep-main/dist'],{stdio:'ignore'});
const browser=await chromium.launch({headless:true});
let failed=0;
const check=(name,ok,detail='')=>{console.log((ok?'PASS  ':'FAIL  ')+name+(ok?'':' :: '+detail));if(!ok)failed++;};
const scopedKey=id=>`easy-pro-account-scope:${id.toLowerCase()}:gym-map-training-v1`;
async function newContext(){
  const ctx=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'});
  await ctx.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url());
    if(url.origin===ORIGIN)return route.continue();
    if(req.method()==='OPTIONS')return route.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'*'}});
    const path=url.pathname;
    if(control.mode==='offline'&&(path==='/auth/v1/user'||path.startsWith('/rest/v1/rpc/')))return route.abort('internetdisconnected');
    if(path==='/auth/v1/settings')return json(route,200,{external:{email:true,phone:true},disable_signup:true});
    if(path==='/functions/v1/easy-phone-auth'){let b={};try{b=JSON.parse(req.postData()||'{}');}catch{}const acc=[A,B].find(a=>a.phone===b.phone);return json(route,200,{ok:true,email:acc?acc.email:'p'+String(b.phone??'').replace(/^\+/,'')+'@phone.easypro.local'});}
    if(path==='/auth/v1/token'||path==='/auth/v1/signup'){
      let b={};try{b=JSON.parse(req.postData()||'{}');}catch{}
      if(url.searchParams.get('grant_type')==='refresh_token'){const acc=authOf(req)??A;return json(route,200,session(acc));}
      const acc=[A,B].find(a=>a.email===b.email&&a.password===b.password);
      if(!acc)return json(route,400,{error:'invalid_grant',error_description:'Invalid login credentials'});
      return json(route,200,session(acc));
    }
    if(path==='/auth/v1/user'){
      await sleep(control.delayUser);
      const acc=authOf(req);if(!acc)return json(route,401,{message:'invalid token'});
      if(control.mode==='invalid')return json(route,401,{message:'invalid token',error_code:'session_not_found'});
      const id=control.mode==='mismatch'?(control.userId??B.id):acc.id;
      return json(route,200,{id,aud:'authenticated',role:'authenticated',email:acc.email,app_metadata:{},user_metadata:{}});
    }
    if(path==='/auth/v1/logout')return route.fulfill({status:204,headers:{'access-control-allow-origin':'*'}});
    if(path.startsWith('/rest/v1/rpc/')){
      const acc=authOf(req);if(!acc)return json(route,401,{code:'42501',message:'invalid token'});
      const m=path.slice('/rest/v1/rpc/'.length);let b={};try{b=JSON.parse(req.postData()||'{}');}catch{}
      if(m==='easy_v2_me'){await sleep(control.delayMe);const id=control.mode==='mismatch'?(control.userId??B.id):acc.id;const who=[A,B].find(a=>a.id===id)??acc;return json(route,200,{user_id:id,name:who.name,role:'member',legacy_profile_id:who.legacy,must_change_password:false,activation_expired:false});}
      if(m==='easy_v2_partners')return json(route,200,[]);
      if(m==='easy_v2_pull'){const since=Number(b.p_since)||0,max=seqs.get(acc.id);return json(route,200,{owner_id:acc.id,server_seq:max,has_more:false,items:[...rows.get(acc.id).values()].filter(r=>r.seq>since).sort((x,y)=>x.seq-y.seq)});}
      if(m==='easy_v2_push'){const result=push(acc,Array.isArray(b.p_ops)?b.p_ops:[]);if(result.error)return json(route,400,result.error);return json(route,200,{owner_id:acc.id,applied:result.applied});}
      return json(route,404,{message:'unknown rpc'});
    }
    return route.abort();
  });
  return ctx;
}
const openMovement=page=>page.evaluate(()=>{const parsed=JSON.parse(document.getElementById('equipment-data').textContent);const equipment=Array.isArray(parsed)?parsed:parsed.equipment;const record=equipment.find(x=>x.suggestedMoves?.includes('bench-press'))||equipment.find(x=>x.actionName==='平板杠铃卧推')||equipment.find(x=>x.suggestedMoves?.length);window.GymJournal.open(record,'preset:bench-press');});
async function saveSet(page,weight){
  try{
    await openMovement(page);
    await page.locator('#journal-weight').waitFor({state:'visible',timeout:8000});
    await page.locator('#journal-weight').fill(String(weight));
    await page.locator('#journal-reps').fill('8');
    await page.locator('#journal-save-set').click();
    await page.waitForTimeout(500);
    return true;
  }catch{return false;}
}
const localSets=(page,id)=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)||'null')?.sets?.map(s=>s.weight)??[],scopedKey(id));
const serverSets=id=>[...rows.get(id).values()].filter(r=>r.kind==='set').map(r=>r.payload.weight);
const scope=page=>page.evaluate(()=>({phase:window.EasyAccountScope?.phase,boot:window.EasyAccountScope?.boot,preview:window.EasyAccountScope?.previewOwner,provisional:Boolean(window.EasyAccountScope?.provisional),account:Boolean(window.EasyAccountScope?.account),bannerVisible:Boolean(document.querySelector('#journal-empty-log')&&!document.querySelector('#journal-empty-log').hidden&&document.querySelector('#journal-empty-log').getClientRects().length),status:document.querySelector('#journal-sync-status')?.textContent??''}));
async function login(page,acc){
  await page.goto(ORIGIN+'/?epaccount=1');
  await page.locator('#easy-login-phone').fill(acc.phone);
  await page.locator('#easy-login-password').fill(acc.password);
  await page.locator('#easy-login-submit').click();
  await page.waitForFunction(()=>Boolean(window.EasyAccountScope?.owner),{timeout:20000});
  await page.waitForFunction(()=>window.GymJournal?.diagnostic?.()?.sync==='synced'&&window.GymJournal?.diagnostic?.()?.records?.profiles>=2,{timeout:25000}).catch(()=>{});
  await page.waitForTimeout(500);
}
try{
  for(let i=0;i<40;i++){try{if((await fetch(ORIGIN+'/')).ok)break;}catch{}await sleep(200);}
  const errors=[];
  control.mode='normal';control.delayUser=1200;control.delayMe=1200;
  const ctx=await newContext();const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));
  await login(page,A);
  await saveSet(page,60);
  for(let i=0;i<100&&!serverSets(A.id).includes(60);i++)await sleep(200);
  check('S1 first record reaches the server',serverSets(A.id).includes(60),JSON.stringify(serverSets(A.id)));
  const t0=Date.now();await page.reload();
  let writableAt=null;
  for(let i=0;i<200;i++){const s=await scope(page).catch(()=>null);if(s?.provisional){writableAt=Date.now()-t0;break;}if(s?.account)break;await sleep(15);}
  check('S1 the account becomes writable without waiting for the cloud',writableAt!==null&&writableAt<600,'writableAt='+writableAt);
  const early=await scope(page);
  check('S1 no read-only banner while the identity is being verified',early.bannerVisible===false,JSON.stringify(early));
  const saved=await saveSet(page,72.5);
  check('S1 a record made during verification is stored locally',saved&&(await localSets(page,A.id)).includes(72.5),JSON.stringify(await localSets(page,A.id)));
  await page.waitForFunction(()=>window.EasyAccountScope?.account===true,{timeout:20000});
  for(let i=0;i<100&&!serverSets(A.id).includes(72.5);i++)await sleep(200);
  check('S1 both records reach the cloud after verification',serverSets(A.id).includes(60)&&serverSets(A.id).includes(72.5),JSON.stringify(serverSets(A.id)));
  await ctx.close();

  const ctx2=await newContext();const page2=await ctx2.newPage();page2.on('pageerror',e=>errors.push(e.message));
  await login(page2,A);
  for(let i=0;i<100&&!(await localSets(page2,A.id)).includes(60);i++)await sleep(200);
  control.mode='offline';await page2.reload();await page2.waitForTimeout(1500);
  const offline=await scope(page2);
  check('S2 offline start keeps the stored identity usable',offline.provisional===true&&offline.phase==='locked',JSON.stringify(offline));
  const savedOffline=await saveSet(page2,80);
  check('S2 a record made offline is stored in that account queue',savedOffline&&(await localSets(page2,A.id)).includes(80),JSON.stringify(await localSets(page2,A.id)));
  control.mode='normal';
  await page2.evaluate(()=>window.dispatchEvent(new Event('online')));
  for(let i=0;i<150&&!serverSets(A.id).includes(80);i++)await sleep(200);
  check('S2 the offline record uploads after reconnecting',serverSets(A.id).includes(80),JSON.stringify(serverSets(A.id)));
  await ctx2.close();

  const ctx3=await newContext();const page3=await ctx3.newPage();page3.on('pageerror',e=>errors.push(e.message));
  await login(page3,A);
  for(let i=0;i<100&&!(await localSets(page3,A.id)).includes(60);i++)await sleep(200);
  const before=await localSets(page3,A.id);
  control.mode='invalid';await page3.reload();await page3.waitForTimeout(2500);
  const invalid=await scope(page3);
  check('S3 a rejected session stops writing',invalid.provisional===false&&invalid.account===false,JSON.stringify(invalid));
  const savedInvalid=await saveSet(page3,90);
  check('S3 nothing can be recorded after the session is rejected',!savedInvalid&&JSON.stringify(await localSets(page3,A.id))===JSON.stringify(before),JSON.stringify(await localSets(page3,A.id)));
  await ctx3.close();

  control.mode='normal';
  const ctx4=await newContext();const page4=await ctx4.newPage();page4.on('pageerror',e=>errors.push(e.message));
  await login(page4,A);
  for(let i=0;i<100&&!(await localSets(page4,A.id)).includes(60);i++)await sleep(200);
  const beforeA=await localSets(page4,A.id);
  control.mode='mismatch';control.userId=B.id;await page4.reload();await page4.waitForTimeout(2500);
  const mismatch=await scope(page4);
  check('S4 an account mismatch stops writing',mismatch.provisional===false,JSON.stringify(mismatch));
  check('S4 the first account keeps its own records',JSON.stringify(await localSets(page4,A.id))===JSON.stringify(beforeA),JSON.stringify(await localSets(page4,A.id)));
  check('S4 nothing was written into the other account',(await localSets(page4,B.id)).length===0,JSON.stringify(await localSets(page4,B.id)));
  await ctx4.close();

  check('no page errors',errors.length===0,errors.join(' | '));
}finally{await browser.close();server.kill();}
console.log(failed?`\n${failed} scenario check(s) failed`:'\nall cold-start scenarios passed');
