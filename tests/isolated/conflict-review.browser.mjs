// Settings must show both versions of a sync conflict and let the user decide.
// The account backend is replaced by an in-page fixture, so no network and no
// production data can be involved.
import {chromium} from 'playwright';
import {spawn} from 'node:child_process';
const PORT=8790;
const server=spawn('python3',['-m','http.server',String(PORT),'--bind','127.0.0.1','--directory','dist'],{stdio:'ignore'});
const browser=await chromium.launch({headless:true});
let failed=0;
const check=(name,ok,detail='')=>{console.log((ok?'PASS  ':'FAIL  ')+name+(ok?'':' :: '+detail));if(!ok)failed++;};
try{
  for(let i=0;i<40;i++){try{if((await fetch(`http://127.0.0.1:${PORT}/`)).ok)break;}catch{}await new Promise(r=>setTimeout(r,200));}
  const context=await browser.newContext({viewport:{width:390,height:844}});
  await context.route('**/*',route=>{const url=new URL(route.request().url());return url.origin===`http://127.0.0.1:${PORT}`?route.continue():route.abort();});
  const page=await context.newPage();
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(`http://127.0.0.1:${PORT}/?epaccount=0`);
  await page.locator('#view-journal').waitFor({state:'visible',timeout:15000});
  await page.evaluate(()=>{
    const owner='00000000-0000-4000-8000-000000000001';
    window.EasyAccountScope=Object.freeze({enabled:true,owner,epoch:1,phase:'account',locked:false,account:true,
      key:b=>'easy-pro-account-scope:'+owner+':'+b,keyFor:(o,b)=>b,isDeviceKey:()=>false,setOwner(){},setPhase(){},stale:()=>false,onChange:()=>()=>{}});
    const conflict={id:'["set","s1"]',key:'["set","s1"]',kind:'set',item_id:'s1',status:'open',reason:'CONCURRENT_UPDATE',stale:false,
      created_at:1,updated_at:2,base_seq:1,server_seq:2,hasResolution:false,
      local:{available:true,kind:'set',item_id:'s1',deleted:false,payload:{id:'s1',weight:80,reps:8}},
      server:{available:true,kind:'set',item_id:'s1',deleted:false,payload:{id:'s1',weight:85,reps:8},seq:2},resolution:null};
    window.__calls=[];
    window.EasySyncConflicts={
      list:async()=>[conflict],
      get:async()=>conflict,
      resolve:async(id,choice)=>{window.__calls.push(['resolve',id,choice]);return {ok:true,conflict:{...conflict,status:'resolved',resolution:{choice,note:'已处理'}}};},
      clearResolved:async()=>{window.__calls.push(['clear']);return 1;},
      subscribe:()=>()=>{},
    };
    window.EasyAccountCache={
      tombstones:async()=>[{kind:'set',item_id:'gone',seq:3,payload:{id:'gone',weight:70},restorable:true}],
      restoreTombstone:async(kind,id)=>{window.__calls.push(['restore',kind,id]);return {restored_item_id:'restored:x'};},
      purge:async()=>{throw Object.assign(new Error('SYNC_FAILED'),{code:'PURGE_UNSUPPORTED'});},
    };
    window.EasyInteraction.confirm=async()=>true;
  });
  await page.locator('#easy-open-settings').click();
  await page.locator('#easy-settings-scroll [data-settings-open="sync"]').click();
  await page.locator('#easy-conflict-host').waitFor({state:'visible',timeout:15000});
  await page.waitForFunction(()=>document.querySelector('#easy-conflict-host pre'),{timeout:15000});
  const panel=(await page.locator('#easy-conflict-host').innerText()).replace(/\s+/g,' ');
  check('both versions are shown before any decision',panel.includes('本机版本')&&panel.includes('云端版本')&&panel.includes('80')&&panel.includes('85'),panel.slice(0,200));
  for(const label of ['保留双方','保留本机','保留云端','稍后处理'])check('the '+label+' action is offered',panel.includes(label));
  await page.locator('#easy-conflict-host button',{hasText:'保留双方'}).first().click();
  await page.waitForFunction(()=>window.__calls.some(c=>c[0]==='resolve'),{timeout:15000});
  const calls=await page.evaluate(()=>window.__calls);
  check('the decision reaches the conflict API once',calls.filter(c=>c[0]==='resolve').length===1&&calls[0][2]==='keep_both',JSON.stringify(calls));
  check('the result is reported without claiming more than happened',(await page.locator('#easy-conflict-status').textContent()).includes('已处理'));
  await page.locator('#easy-trash-panel summary').click();
  await page.waitForFunction(()=>document.querySelector('#easy-cloud-trash-list button'),{timeout:15000});
  const cloud=(await page.locator('#easy-cloud-trash-list').innerText()).replace(/\s+/g,' ');
  check('the cloud recycle bin lists deleted records',cloud.includes('训练组')&&cloud.includes('gone'),cloud.slice(0,160));
  await page.locator('#easy-cloud-trash-list button',{hasText:'恢复为新记录'}).first().click();
  await page.waitForFunction(()=>window.__calls.some(c=>c[0]==='restore'),{timeout:15000});
  check('restoring asks the cache for a new record',(await page.evaluate(()=>window.__calls)).some(c=>c[0]==='restore'&&c[2]==='gone'));
  await page.locator('#easy-cloud-trash-list button',{hasText:'永久删除'}).first().click();
  await page.waitForFunction(()=>document.getElementById('easy-cloud-trash-status').textContent.length>0,{timeout:15000});
  check('an unsupported server purge is reported honestly',(await page.locator('#easy-cloud-trash-status').textContent()).includes('云端尚未提供彻底删除接口'));
  check('no page errors',errors.length===0,errors.join(' | '));
}finally{
  await browser.close();
  server.kill();
}
console.log(failed?`\n${failed} browser check(s) failed`:'\nall browser checks passed');
if(failed)process.exitCode=1;
