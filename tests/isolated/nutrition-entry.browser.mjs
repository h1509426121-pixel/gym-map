// The nutrition page must stay reachable without adding a bottom-bar entry.
import {chromium} from 'playwright';
import {spawn} from 'node:child_process';
const PORT=8794;
const server=spawn('python3',['-m','http.server',String(PORT),'--bind','127.0.0.1','--directory','dist'],{stdio:'ignore'});
const browser=await chromium.launch({headless:true});
let failed=0;
const check=(name,ok,detail='')=>{console.log((ok?'PASS  ':'FAIL  ')+name+(ok?'':' :: '+detail));if(!ok)failed++;};
try{
  for(let i=0;i<40;i++){try{if((await fetch(`http://127.0.0.1:${PORT}/`)).ok)break;}catch{}await new Promise(r=>setTimeout(r,200));}
  const context=await browser.newContext({viewport:{width:390,height:844}});
  // Only the local fixture origin may answer; no production request may leave the page.
  await context.route('**/*',route=>{const url=new URL(route.request().url());return url.origin===`http://127.0.0.1:${PORT}`?route.continue():route.abort();});
  await context.addInitScript(()=>{
    if(localStorage.getItem('gym-map-training-v1'))return;
    localStorage.setItem('gym-map-training-v1',JSON.stringify({_schemaVersion:1,profiles:[{id:'p1',name:'我'}],movements:[],sets:[],activities:[],sports:[],bodyStats:[],plans:[],correctionBackups:[]}));
    localStorage.setItem('gym-map-selected-trainee','p1');
  });
  const page=await context.newPage();
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(`http://127.0.0.1:${PORT}/?epaccount=0`);
  await page.locator('#view-journal').waitFor({state:'visible',timeout:15000});
  const entries=await page.locator('.view-switch button').allTextContents();
  check('the bottom bar keeps exactly three entries',entries.map(t=>t.trim()).join('|')==='恢复|训练|数据',entries.join('|'));
  await page.locator('#view-data').click();
  await page.locator('#journal-open-health').waitFor({state:'visible',timeout:15000});
  check('the data page offers a plain nutrition entry',await page.locator('#journal-open-health').isVisible());
  await page.locator('#journal-open-health').click();
  await page.waitForFunction(()=>document.getElementById('journal')?.dataset.pane==='health',{timeout:15000});
  const state=await page.evaluate(()=>({hidden:document.getElementById('journal-health')?.hidden,person:document.getElementById('health-person')?.textContent||'',food:!!document.getElementById('health-food-save'),water:!!document.getElementById('health-water-primary')}));
  check('the nutrition page opens with the current person',state.hidden===false&&state.person==='我'&&state.food&&state.water,JSON.stringify(state));
  await page.locator('#view-data').click();
  await page.waitForFunction(()=>document.getElementById('journal')?.dataset.pane==='data',{timeout:15000});
  check('back navigation returns to the data page',await page.locator('#journal-open-health').isVisible());
  check('no page errors',errors.length===0,errors.join(' | '));
}finally{
  await browser.close();
  server.kill();
}
console.log(failed?`\n${failed} browser check(s) failed`:'\nall browser checks passed');
if(failed)process.exitCode=1;
