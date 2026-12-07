import { chromium, webkit, devices } from 'playwright';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
const server=spawn('python3',['-m','http.server','8765','--bind','127.0.0.1','--directory','dist'],{stdio:'ignore'});
const url='http://127.0.0.1:8765/';
let seq=0;const items=new Map();
const clone=x=>JSON.parse(JSON.stringify(x));
const put=(kind,id,payload,deleted=false)=>items.set(kind+':'+id,{kind,item_id:id,payload:clone(payload),deleted,seq:++seq});
put('profile','test-he',{id:'test-he',name:'何'});
put('profile','test-yu',{id:'test-yu',name:'玉'});
const base={id:'body:test-he:2026-12-07',entryType:'body',profileId:'test-he',day:'2026-12-07',weight:70,updatedAt:'base'};
put('activity',base.id,base);
await new Promise(r=>setTimeout(r,800));
let offline=new Set(),lostAck=new Set();
async function context(browser,tag,device){
 const c=await browser.newContext({...device,timezoneId:'Asia/Shanghai'});
 await c.route('**/rest/v1/rpc/**',async route=>{
   if(offline.has(tag)){await route.abort('failed');return;}
   const req=route.request(),body=req.postDataJSON(),name=req.url().split('/').at(-1);
   if(name==='gym_pull'){await route.fulfill({json:{server_seq:seq,items:[...items.values()].filter(i=>i.seq>body.p_since_seq).map(clone)}});return;}
   if(name==='gym_push'){for(const op of body.p_ops)put(op.kind,op.item_id,op.payload,op.deleted);if(lostAck.delete(tag)){await route.abort('failed');return;}await route.fulfill({json:{ok:true}});return;}
   await route.abort();
 });
 const page=await c.newPage(), errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(url);await page.locator('#view-journal').click();await page.locator('#journal-profile button[data-profile-id="test-he"]').waitFor({timeout:20000});await page.locator('#journal-profile button[data-profile-id="test-he"]').click();await page.locator('#journal-show-health').click();
 return {c,page,errors};
}
const delay=ms=>new Promise(r=>setTimeout(r,ms));
async function until(fn,msg){const t=Date.now();while(Date.now()-t<25000){if(await fn())return;await delay(200)}throw Error(msg);}
const value=(p,id)=>p.locator('#health-log-'+id).inputValue();
async function sync(p){await p.locator('#journal-sync-now').click();await until(async()=>/云端已同步/.test(await p.locator('#journal-sync-status').innerText()),'sync timeout');}
try{
 const b=await chromium.launch({headless:true});
 const A=await context(b,'A',devices['Pixel 7']),B=await context(b,'B',devices['iPhone 13']);
 const a=A.page,bp=B.page;
 await a.locator('#health-adult').check();await a.locator('#health-profile button[type=submit]').click();
 await sync(a);await sync(bp);
 await until(async()=>!(await bp.locator('#health-settings').evaluate(x=>x.open))||await bp.locator('#health-error').innerText()!=='','profile cloud update');
 await bp.locator('#health-reload').click();
 offline.add('A');offline.add('B');
 await a.locator('[data-water="250"]').click();await bp.locator('[data-water="500"]').click();
 assert.equal(await value(a,'water'),'250');assert.equal(await value(bp,'water'),'500');
 // An offline page reload retains its pending operation.
 await a.reload();await a.locator('#view-journal').click();await a.locator('#journal-show-health').click();
 assert.equal(await value(a,'water'),'250');
 offline.delete('A');offline.delete('B');lostAck.add('A');
 await sync(a);await sync(bp);await sync(a);
 await until(async()=>await value(a,'water')==='750'&&await value(bp,'water')==='750','water did not converge');
 console.log('PASS: two isolated mobile browser contexts, offline restart, lost receipt, additive water merge');
 offline.add('A');offline.add('B');
 async function meal(p,name,energy){await p.locator('#health-food-details summary').click();await p.locator('#health-food-name').fill(name);await p.locator('#health-food-unit').selectOption('portion');await p.locator('#health-food-quantity').fill('1');await p.locator('#health-food-energy').fill(String(energy));await p.locator('#health-food-protein').fill('5');await p.locator('#health-food-carb').fill('10');await p.locator('#health-food-fat').fill('2');await p.locator('#health-food-save').click();}
 await meal(a,'模拟食物A',100);await meal(bp,'模拟食物B',200);
 offline.delete('A');offline.delete('B');await sync(a);await sync(bp);await sync(a);
 await until(async()=>await value(a,'energy')==='300'&&await value(bp,'energy')==='300','food did not converge');
 console.log('PASS: independent meal records and macro totals merge');
 // Same-day absolute edits conflict rather than losing either operation.
 offline.add('A');offline.add('B');
 async function sleep(p,h){if(!(await p.locator('#health-manual-details').evaluate(e=>e.open)))await p.locator('#health-manual-details summary').click();await p.locator('#health-log-sleep').fill(String(h));await p.locator('#health-log button[type=submit]').click();}
 await sleep(a,6);await sleep(bp,8);offline.delete('A');offline.delete('B');await sync(a);await sync(bp);await sync(a);
 await until(async()=>(await a.locator('#health-conflicts').getAttribute('hidden'))===null,'conflict not shown');
 assert.ok([6,8].includes(Number(await value(a,'sleep'))));
 await a.locator('#health-conflicts summary').click();await a.locator('#health-conflict-list button').filter({hasText:'保留当前版本'}).first().click();await sync(a);await sync(bp);
 await until(async()=>await bp.locator('#health-conflicts').getAttribute('hidden')!==null,'resolution not synced');
 console.log('PASS: same-field conflict preservation and cross-device resolution');
 await a.locator('#journal-profile button[data-profile-id="test-yu"]').click();assert.equal(await value(a,'water'),'');
 assert.deepEqual(A.errors,[]);assert.deepEqual(B.errors,[]);
 await b.close();
 const w=await webkit.launch({headless:true});const W=await context(w,'W',devices['iPhone 13']);
 await until(async()=>await value(W.page,'water')==='750','WebKit hydration');
 const width=await W.page.evaluate(()=>({viewport:innerWidth,document:document.documentElement.scrollWidth}));
 assert.ok(width.document<=width.viewport+2,'horizontal overflow '+JSON.stringify(width));
 assert.deepEqual(W.errors,[]);
 console.log('PASS: iPhone WebKit emulation, cloud hydration and viewport width');
 await w.close();
}finally{server.kill();}
