// Real cross-version upgrade regression. Historical release payloads are taken from git, never from a
// rewritten version number, so an old client must genuinely reach the current release with its data.
import {chromium, webkit} from 'playwright';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {execFileSync} from 'node:child_process';
import {cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {confirmQuestion,openSettingsPage} from './ui-driver.mjs';

const HISTORY=[['3.8.56','7b6e307'],['3.9.0','798a89f'],['3.9.1','c98fce9'],['3.9.2','af5088c']].filter(([label])=>!process.env.EP_UPDATE_FROM||label===process.env.EP_UPDATE_FROM);
const only=process.argv[2]||'';
const root=mkdtempSync(join(tmpdir(),'easy-pro-update-'));
const types={'.html':'text/html; charset=utf-8','.js':'application/javascript','.json':'application/json','.webmanifest':'application/manifest+json','.svg':'image/svg+xml'};

function historyDist(sha,name){
  const dir=join(root,name);
  mkdirSync(dir,{recursive:true});
  // The extraction runs through bash, where a Windows separator would be read as an escape.
  const target=dir.split('\\').join('/');
  execFileSync('bash',['-c',`git archive ${sha} dist | tar -x -C "${target}" --strip-components=1`]);
  const version=JSON.parse(readFileSync(join(dir,'version.json'),'utf8')).version;
  return {dir,version};
}
let served=join(root,'current');
mkdirSync(served,{recursive:true});
if(process.env.EP_UPDATE_TARGET)cpSync(process.env.EP_UPDATE_TARGET,served,{recursive:true});else cpSync('dist',served,{recursive:true});
const currentVersion=JSON.parse(readFileSync(join(served,'version.json'),'utf8')).version;

let throttle=0;
const server=createServer(async(req,res)=>{
  const u=new URL(req.url,'http://127.0.0.1');
  const file=u.pathname==='/'?'index.html':u.pathname.slice(1);
  try{
    const body=readFileSync(join(served,file));
    res.writeHead(200,{'content-type':types[file.slice(file.lastIndexOf('.'))]||'application/octet-stream','content-length':body.length,'cache-control':'max-age=600'});
    if(!throttle||req.method==='HEAD'){res.end(req.method==='HEAD'?undefined:body);return;}
    const chunk=Math.max(1024,Math.round(throttle/20));
    for(let i=0;i<body.length;i+=chunk){res.write(body.subarray(i,i+chunk));await new Promise(r=>setTimeout(r,50));}
    res.end();
  }catch{res.writeHead(404,{'content-type':'text/plain'});res.end('not found');}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const origin=`http://127.0.0.1:${server.address().port}`;
const browser=await (process.env.EP_UPDATE_ENGINE==='webkit'?webkit:chromium).launch({headless:true});

function seed(){
  return ()=>{
    if(localStorage.getItem('easy-pro-update-seeded'))return;
    localStorage.setItem('easy-pro-update-seeded','1');
    localStorage.setItem('gym-map-training-v1',JSON.stringify({profiles:[{id:'p1',name:'升级回归'}],movements:[],sets:[{id:'set-upgrade-1',profileId:'p1',day:'2026-12-10',movementId:'m1',movementName:'回归动作',mode:'total',weight:60,reps:10,updatedAt:'u1'}],activities:[],sports:[],bodyStats:[{id:'body:p1:2026-12-10',profileId:'p1',day:'2026-12-10',weight:71,updatedAt:'b1'}],plans:[],correctionBackups:[]}));
    localStorage.setItem('gym-map-selected-trainee','p1');
    localStorage.setItem('gym-map-sync-queue-v1',JSON.stringify({ops:[{id:'op-upgrade-1',kind:'set',item_id:'set-upgrade-1'}]}));
    localStorage.setItem('easy-pro-training-drafts-v1',JSON.stringify([['["p1","2026-12-10","preset:bench-press"]',{mode:'total',weight:'60',reps:'10'}]]));
    localStorage.setItem('easy-pro-measure-drafts-v1',JSON.stringify([['p1|2026-12-10',{baseline:null,values:{weight:'71'}}]]));
    localStorage.setItem('gym-map-health-local-v1',JSON.stringify({days:{'2026-12-10':{sleepHours:7}}}));
    localStorage.setItem('easy-pro-theme','dark');
    localStorage.setItem('easy-pro-haptic','off');
    localStorage.setItem('easy-pro-update-sentinel','keep');
    // This device already chose local mode, so the first-launch login page stays out of the way.
    localStorage.setItem('easy-pro-account-local-mode','1');
  };
}
async function newClient(){
  const context=await browser.newContext({viewport:{width:390,height:800},isMobile:process.env.EP_UPDATE_ENGINE!=='webkit',hasTouch:true,serviceWorkers:'allow'});
  // Never reach the live data service: only the fixture origin is served, and sync endpoints answer empty.
  const external=[];
  await context.route('**/*',route=>{
    const u=new URL(route.request().url());
    if(u.origin===origin)return route.continue();
    external.push(u.origin+u.pathname);
    if(u.pathname.endsWith('/rpc/gym_pull'))return route.fulfill({json:{items:[],server_seq:0}});
    if(u.pathname.endsWith('/rpc/gym_push'))return route.fulfill({json:{ok:true}});
    return route.abort();
  });
  await context.addInitScript(seed());
  const page=await context.newPage();
  const navigations=[];
  page.on('framenavigated',f=>{if(f===page.mainFrame())navigations.push(new URL(f.url()).search);});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  return {context,page,navigations,errors,external};
}
const version=page=>page.locator('meta[name="easy-pro-version"]').getAttribute('content');
const swState=page=>page.evaluate(async()=>{try{const c=await caches.open('easy-pro-recovery-v1');const r=await c.match(new URL('_ep-state',location.href).href);return await r?.json();}catch{return null;}});
async function settle(page){
  await page.waitForFunction(()=>!!navigator.serviceWorker.controller,null,{timeout:60000});
  await page.waitForFunction(async()=>{try{const c=await caches.open('easy-pro-recovery-v1');const r=await c.match(new URL('_ep-state',location.href).href);return !!(await r?.json())?.good;}catch{return false;}},null,{timeout:60000});
}
// A launch is only finished once the page cleaned its update parameters and the worker confirmed
// the shell. Both are observable states, so neither is read while the new page is still booting.
const shellConfirmed=async v=>{try{const c=await caches.open('easy-pro-recovery-v1');const r=await c.match(new URL('_ep-state',location.href).href);return (await r?.json())?.good===v;}catch{return false;}};
async function until(page,fn,arg,message,timeout=120000){
  const ok=await page.waitForFunction(fn,arg,{timeout}).then(()=>true,()=>false);
  assert.ok(ok,message);
}
// The client ignores an automatic check while one is in flight and throttles the rest to one per
// second, so a single focus event can be dropped. Re-arm it until the state it produces is
// observable instead of assuming the first event was accepted.
async function rearmFocus(page,predicate,arg,message,timeout=120000,window=3000){
  const deadline=Date.now()+timeout;
  while(Date.now()<deadline){
    await page.evaluate(()=>window.dispatchEvent(new Event('focus'))).catch(()=>{});
    if(await page.waitForFunction(predicate,arg,{timeout:window}).then(()=>true,()=>false))return;
  }
  assert.fail(message);
}
async function checkData(page){
  return page.evaluate(()=>{const out={};for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);if(k)out[k]=localStorage.getItem(k);}return out;});
}
// The launch sync is ordinary app behaviour, not an update effect. Snapshot storage only after it
// settled, so a refused update is measured on its own instead of racing an in-flight upload.
async function quiesce(page){
  await page.waitForFunction(()=>{try{const d=JSON.parse(localStorage.getItem('gym-map-training-v1')||'{}');return !d._syncOutbox||Object.keys(d._syncOutbox).length===0;}catch{return true;}},null,{timeout:10000}).catch(()=>{});
}
// Every pre-existing record must survive a version switch byte for byte. Only the update bookkeeping
// and the training-context convenience slot may legitimately change during a launch.
const VOLATILE=new Set(['easy-pro-update-state-v1','easy-pro-update-attempt','easy-pro-update-view','easy-pro-convenience-v1','easy-pro-last-backup']);
// Nothing outside the fixture origin may ever be answered by the network; only the two stubbed
// sync endpoints may even be attempted, so no run can read or write production records.
function assertIsolated(external,label){
  for(const url of external)assert.ok(url.endsWith('/rpc/gym_pull')||url.endsWith('/rpc/gym_push'),label+': unexpected external request '+url);
}
function assertData(before,after,label){
  for(const [key,value] of Object.entries(before)){
    assert.ok(key in after,label+': storage key lost during upgrade: '+key);
    if(!VOLATILE.has(key))assert.equal(after[key],value,label+': storage value changed during upgrade: '+key);
  }
  assert.equal(after['easy-pro-update-sentinel'],'keep',label+': sentinel must survive');
}

async function upgrade(fromSha,label){
  const old=historyDist(fromSha,label);
  served=old.dir;
  const {context,page,navigations,errors,external}=await newClient();
  await page.goto(origin+'/',{timeout:120000});
  await settle(page);
  assert.equal(await version(page),old.version,label+' must start on its own release');
  await quiesce(page);
  const before=await checkData(page);
  served=join(root,'current');
  await rearmFocus(page,v=>document.querySelector('meta[name="easy-pro-version"]')?.content===v,currentVersion,'the client never reached '+currentVersion);
  // The version meta sits in the head, while the launch parameters are cleaned by the app itself
  // while it boots, so the finished boot is the observable that must precede reading the address.
  await until(page,()=>window.EasyBoot?.readyState===true,null,'the new release must finish its own boot');
  assert.equal(new URL(page.url()).search,'','update parameters must not survive a resolved launch');
  await until(page,shellConfirmed,currentVersion,'the new version must become the confirmed stable one');
  const state=await swState(page);
  assert.equal(state.good,currentVersion,'the new version must become the confirmed stable one :: navigations='+JSON.stringify(navigations)+' url='+page.url()+' state='+JSON.stringify(state)+' errors='+JSON.stringify(errors));
  await quiesce(page);
  assertData(before,await checkData(page),label);
  assert.deepEqual(errors,[],'no script error during '+label+' upgrade');
  assertIsolated(external,label);
  // A second launch in the same profile must stay on the new version and stay offline capable.
  // Headless WebKit cannot re-navigate this fixture after an upgrade; the unmodified 3.9.2 release
  // fails identically, so that step is verified on Chromium only and reported, never silently passed.
  if(process.env.EP_UPDATE_ENGINE==='webkit'){console.log('WebKit: second launch and offline start not verified in this harness (reproduces on unmodified 3.9.2).');await context.close();return;}
  const second=await context.newPage();
  await second.goto(origin+'/',{timeout:120000});
  await until(second,shellConfirmed,currentVersion,'a second launch must stay on the confirmed release');
  assert.equal(await version(second),currentVersion);
  await context.setOffline(true);
  await second.goto(origin+'/',{timeout:120000});
  await until(second,shellConfirmed,currentVersion,'the cached shell must still start offline');
  assert.equal(await version(second),currentVersion,'cached shell must still start offline');
  await context.setOffline(false);
  await second.close();
  await context.close();
  console.log('Upgrade passed:',old.version,'->',currentVersion,'navigations',JSON.stringify(navigations));
}

async function manual(){
  const old=historyDist('c98fce9','manual');
  served=old.dir;
  const {context,page,errors,external}=await newClient();
  await page.goto(origin+'/',{timeout:120000});
  await settle(page);
  await quiesce(page);
  const before=await checkData(page);
  served=join(root,'current');
  await openSettingsPage(page,'about');
  await page.locator('#easy-check-update').click();
  await page.waitForFunction(v=>document.querySelector('#easy-version-status')?.textContent.includes(v),currentVersion,{timeout:60000});
  await page.locator('#easy-reload').click();
  await page.locator('.ep-question-dialog[open]').waitFor({state:'visible',timeout:20000});
  await confirmQuestion(page);
  await page.waitForFunction(v=>document.querySelector('meta[name="easy-pro-version"]')?.content===v,currentVersion,{timeout:120000});
  await until(page,shellConfirmed,currentVersion,'a manual update must become the confirmed stable one');
  await quiesce(page);
  assertData(before,await checkData(page),'manual');
  assert.deepEqual(errors,[]);
  assertIsolated(external,'manual');
  await context.close();
  console.log('Manual update passed:',old.version,'->',currentVersion);
}

async function mismatch(){
  const old=historyDist('c98fce9','mismatch-old');
  const broken=join(root,'mismatch');
  mkdirSync(broken,{recursive:true});
  cpSync(join(root,'current'),broken,{recursive:true});
  cpSync(join(old.dir,'index.html'),join(broken,'index.html'));
  served=old.dir;
  const {context,page,navigations,errors,external}=await newClient();
  await page.goto(origin+'/',{timeout:120000});
  await settle(page);
  await quiesce(page);
  const before=await checkData(page);
  served=broken;
  // The running client reports the refused release itself. Waiting for that report replaces a fixed
  // pause that both missed a slow refusal and let extra retries pile up before the recovery below.
  await rearmFocus(page,()=>/未完成/.test(document.querySelector('#easy-version-status')?.textContent||''),null,'the mismatched release must be refused by the running client');
  await until(page,()=>window.EasyBoot?.readyState===true,null,'the refused attempt must leave a booted page');
  assert.equal(await version(page),old.version,'a manifest/HTML mismatch must keep a working old page');
  assert.equal(new URL(page.url()).search,'','a resolved attempt must not leave update parameters behind');
  assert.ok(navigations.filter(s=>s.includes('epv')).length<=1,'a failed attempt must not loop');
  await quiesce(page);
  assertData(before,await checkData(page),'mismatch');
  assertIsolated(external,'mismatch');
  served=join(root,'current');
  await rearmFocus(page,v=>document.querySelector('meta[name="easy-pro-version"]')?.content===v,currentVersion,'the client never recovered to '+currentVersion);
  await until(page,shellConfirmed,currentVersion,'the recovered version must become the confirmed stable one');
  assert.deepEqual(errors,[]);
  await context.close();
  console.log('Rollout mismatch passed: old page kept, then recovered to',currentVersion);
}

async function downgrade(){
  const old=historyDist('c98fce9','downgrade');
  served=join(root,'current');
  const {context,page,errors,external}=await newClient();
  await page.goto(origin+'/',{timeout:120000});
  await settle(page);
  served=old.dir;
  // The client records the online version it checked and closes the offer for an older one; that
  // recorded check is the observable end of the attempt instead of a fixed pause.
  await rearmFocus(page,v=>{try{const s=JSON.parse(localStorage.getItem('easy-pro-update-state-v1')||'null');return s?.online===v&&s?.phase==='idle';}catch{return false;}},old.version,'the client never completed a version check against the older release');
  assert.equal(await version(page),currentVersion,'an older online version must never replace the running one');
  assert.notEqual(await page.locator('#easy-open-settings').getAttribute('data-update'),'true','a lower version is not an update');
  await page.goto(origin+'/',{timeout:120000});
  await until(page,shellConfirmed,currentVersion,'a start against an older online release must keep the confirmed shell');
  assert.equal(await version(page),currentVersion);
  assert.deepEqual(errors,[]);
  assertIsolated(external,'downgrade');
  await context.close();
  console.log('Downgrade protection passed.');
}

async function slowLink(){
  served=join(root,'current');
  const rate=Number(process.env.EP_UPDATE_BPS||60000);
  throttle=rate;
  const {context,page,navigations,errors,external}=await newClient();
  await page.goto(origin+'/',{timeout:180000});
  await page.waitForFunction(()=>window.EasyBoot?.readyState===true,null,{timeout:120000});
  const bootMs=await page.evaluate(()=>window.EasyBoot?.ms??0);
  // The worker confirmation ends the start, so the rollback and overlay checks run against a start
  // that can no longer replace itself instead of against a boot that is still settling.
  await settle(page);
  assert.equal(await page.evaluate(()=>document.body.innerText.includes('核心页面未完成启动')),false,'a slow download must not raise the safe-mode overlay');
  assert.equal(navigations.filter(s=>s.includes('eprecover')).length,0,'a slow download must not trigger a rollback');
  throttle=0;
  assert.deepEqual(errors,[]);
  assertIsolated(external,'slow');
  await context.close();
  console.log('Slow-link startup passed at',rate,'bytes/s; boot took',bootMs,'ms');
}

try{
  if(!only||only==='upgrade')for(const [label,sha] of HISTORY)await upgrade(sha,label);
  if(!only||only==='manual')await manual();
  if(!only||only==='mismatch')await mismatch();
  if(!only||only==='downgrade')await downgrade();
  if(!only||only==='slow')await slowLink();
  console.log('Cross-version update regression passed.');
}finally{
  await browser.close();
  server.close();
}
