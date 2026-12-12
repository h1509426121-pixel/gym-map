// Computed-style audit (not a gate). Three questions, answered from what the browser really
// computes rather than from the stylesheet:
//   1. every visible text element uses the one body font family;
//   2. every element bound to a typography role (docs/design/typography-roles.json) really
//      renders with that role's size / weight / leading, and a role never renders two ways;
//   3. every visible HTML control keeps a 44px tap target.
// Usage: node tests/ui-computed-audit.mjs [--json]
import {chromium} from 'playwright';
import {spawn} from 'node:child_process';
import {readFileSync} from 'node:fs';

const PORT=8772, ORIGIN=`http://127.0.0.1:${PORT}`;
const server=spawn('python3',['-m','http.server',String(PORT),'--bind','127.0.0.1','--directory','dist'],{stdio:'ignore'});
const registry=JSON.parse(readFileSync('docs/design/typography-roles.json','utf8'));
const today=new Date().toISOString().slice(0,10);
const fixture={
  profiles:[{id:'self',name:'我'},{id:'fixture-a',name:'何',planTemplate:'he'},{id:'fixture-b',name:'玉',planTemplate:'yu'}],
  movements:[],
  sets:[
    {id:'set-today-1',profileId:'fixture-a',day:today,movementId:'preset:bench-press',movementName:'平板杠铃卧推',mode:'total',weight:60,reps:12,equipmentId:'eq-10',setType:'work',updatedAt:'u1'},
    {id:'set-today-2',profileId:'fixture-a',day:today,movementId:'preset:bench-press',movementName:'平板杠铃卧推',mode:'total',weight:65,reps:10,equipmentId:'eq-10',setType:'work',updatedAt:'u2'},
    {id:'set-old-1',profileId:'fixture-a',day:'2026-12-09',movementId:'preset:leg-press',movementName:'倒蹬',mode:'plates',weight:80,reps:12,equipmentId:'eq-20',setType:'work',updatedAt:'u3'},
  ],
  activities:[],sports:[{id:'sport-1',profileId:'fixture-a',day:today,sportName:'快走',durationMinutes:30,intensity:'medium',updatedAt:'u4'}],
  bodyStats:[
    {id:`body:fixture-a:${today}`,profileId:'fixture-a',day:today,weight:67.6,bodyFat:18.3,skeletalMuscle:31.8,chest:98,waist:80,hips:96,updatedAt:'b1'},
    {id:'body:fixture-a:2026-12-09',profileId:'fixture-a',day:'2026-12-09',weight:68.1,bodyFat:18.6,skeletalMuscle:31.6,updatedAt:'b2'},
  ],
  plans:[],correctionBackups:[],_localTrash:[],
};

const PAGES=[
  ['recovery',async page=>{await page.locator('#view-recovery').click();await page.locator('#easy-recovery-dialog').waitFor({state:'visible'});}],
  ['today',async page=>{await page.locator('#view-journal').click();await page.locator('#journal-plan-banner').waitFor({state:'visible'});}],
  ['plan',async page=>{await page.locator('#view-plan').click();await page.locator('#journal-plan-panel').waitFor({state:'visible'});}],
  ['data',async page=>{await page.locator('#view-data').click();await page.locator('#journal-data-panel').waitFor({state:'visible'});}],
  ['settings',async page=>{await page.locator('#easy-open-settings').click();await page.locator('#easy-settings-dialog').waitFor({state:'visible'});}],
  ['settings-venue',async page=>{await page.locator('#easy-settings-scroll [data-settings-open="venue"]').click();await page.locator('#easy-settings-dialog [data-settings-page="venue"]').waitFor({state:'visible'});}],
  ['settings-account',async page=>{await page.locator('#easy-open-settings').click();await page.locator('#easy-settings-dialog').waitFor({state:'visible'});await page.locator('#easy-settings-scroll [data-settings-open="account"]').click();await page.locator('#easy-settings-dialog [data-settings-page="account"]').waitFor({state:'visible'});}],
];

const audit=roles=>{
  const CSS_PROP={fontSize:'font-size',fontWeight:'font-weight',lineHeight:'line-height'};
  const resolve=(name,prop,withSize)=>{const probe=document.createElement('span');probe.style.cssText=`${withSize?`font-size:var(--ep-role-${withSize}-size);`:''}${CSS_PROP[prop]}:var(${name});position:absolute;visibility:hidden;height:auto`;document.body.append(probe);const value=getComputedStyle(probe)[prop];probe.remove();return value;};
  const visible=el=>{const cs=getComputedStyle(el);if(cs.visibility==='hidden'||cs.display==='none'||cs.opacity==='0')return false;const r=el.getBoundingClientRect();return r.width>0&&r.height>0;};
  const label=el=>{const id=el.id?'#'+el.id:'';const cls=typeof el.className==='string'&&el.className?'.'+el.className.trim().split(/\s+/).slice(0,2).join('.'):'';return el.tagName.toLowerCase()+id+cls;};
  const rootFamily=getComputedStyle(document.body).fontFamily;
  const roleSizes=new Set(),roleWeights=new Set();
  const roleReport=[];
  for(const [role,selectors] of Object.entries(roles)){
    const expected=`${resolve(`--ep-role-${role}-size`,'fontSize')}/${resolve(`--ep-weight-role-${role}`,'fontWeight')}/${resolve(`--ep-leading-role-${role}`,'lineHeight',role)}`;
    const found=new Map();
    for(const selector of selectors){
      for(const el of document.querySelectorAll(selector)){
        if(!visible(el))continue;
        const cs=getComputedStyle(el);
        const signature=`${cs.fontSize}/${cs.fontWeight}/${cs.lineHeight}`;
        if(!found.has(signature))found.set(signature,[]);
        if(found.get(signature).length<2)found.get(signature).push(label(el));
        roleSizes.add(cs.fontSize);roleWeights.add(cs.fontWeight);
      }
    }
    if(found.size)roleReport.push({role,expected,found:[...found.entries()].map(([signature,els])=>({signature,els}))});
  }
  const fonts=[],taps=[];
  const walker=document.createTreeWalker(document.body,NodeFilter.SHOW_ELEMENT);
  while(walker.nextNode()){
    const el=walker.currentNode;
    if(!visible(el))continue;
    const own=[...el.childNodes].filter(n=>n.nodeType===3).map(n=>n.textContent.trim()).join('');
    if(own){const cs=getComputedStyle(el);fonts.push({el:label(el),text:own.slice(0,14),size:cs.fontSize,weight:cs.fontWeight,family:cs.fontFamily});}
    if(el instanceof SVGElement)continue;
    if(el.matches('button,a[href],select,input,textarea,summary,[role="button"],[role="tab"]')){
      const r=el.getBoundingClientRect();
      if(r.height<44||r.width<44)taps.push({el:label(el),text:(el.textContent||'').trim().slice(0,12),w:Math.round(r.width),h:Math.round(r.height)});
    }
  }
  return {rootFamily,roleReport,roleSizes:[...roleSizes],roleWeights:[...roleWeights],fonts,taps};
};

let browser;
const report={};
try{
  for(let i=0;i<40;i++){try{if((await fetch(ORIGIN+'/')).ok)break;}catch{}await new Promise(r=>setTimeout(r,200));}
  browser=await chromium.launch({headless:true});
  const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,deviceScaleFactor:2,hasTouch:true,serviceWorkers:'block'});
  await ctx.route('**/*',route=>{
    const u=new URL(route.request().url());
    if(u.origin===ORIGIN)return route.continue();
    if(u.pathname.endsWith('/rpc/gym_pull'))return route.fulfill({json:{items:[],server_seq:0}});
    if(u.pathname.endsWith('/rpc/gym_push'))return route.fulfill({json:{ok:true}});
    if(u.pathname.endsWith('/rpc/health_read'))return route.fulfill({json:{ok:true,body_measurements:[],daily_summaries:[],last_sync_at:null}});
    return route.abort();
  });
  await ctx.addInitScript(data=>{
    if(localStorage.getItem('gym-map-training-v1'))return;
    localStorage.setItem('gym-map-training-v1',JSON.stringify(data));
    localStorage.setItem('gym-map-selected-trainee','fixture-a');
    localStorage.setItem('gym-map-sync-connected-v1','1');
    localStorage.setItem('gym-map-measurements-migrated-v1','1');
    localStorage.setItem('easy-pro-account-local-mode','1');
  },fixture);
  const page=await ctx.newPage();
  await page.goto(ORIGIN+'/?epaccount=0');
  await page.waitForFunction(()=>window.EasyBoot?.readyState===true,null,{timeout:20000});
  for(const [name,open] of PAGES){
    try{await open(page);}catch(error){report[name]={error:String(error?.message||error).slice(0,140)};continue;}
    await page.waitForTimeout(250);
    const result=await page.evaluate(audit,registry);
    const sizeSet=new Set(result.roleSizes),weightSet=new Set(result.roleWeights);
    const offScale=result.fonts.filter(f=>!sizeSet.has(f.size)||!weightSet.has(f.weight)||f.family!==result.rootFamily);
    const roleDrift=result.roleReport.filter(r=>r.found.length>1||r.found[0].signature!==r.expected);
    report[name]={
      elements:result.fonts.length,
      families:[...new Set(result.fonts.map(f=>f.family))].length,
      offScaleCount:offScale.length,
      offScale:offScale.slice(0,8).map(f=>`${f.el} ${f.size}/${f.weight} "${f.text}"`),
      roleDrift:roleDrift.map(r=>({role:r.role,expected:r.expected,found:r.found})),
      smallTargetCount:result.taps.length,
      smallTargets:result.taps.slice(0,8),
    };
    if(name==='settings-venue'){await page.locator('#easy-settings-back').click();await page.locator('#easy-close-settings').click();}
  }
}finally{
  await browser?.close();
  server.kill();
}
if(process.argv.includes('--json'))console.log(JSON.stringify(report,null,2));
else{
  for(const [name,data] of Object.entries(report)){
    if(data.error){console.log(`\n[${name}] 打开失败：${data.error}`);continue;}
    console.log(`\n[${name}] 文本元素 ${data.elements} · 字体族 ${data.families} 种 · 超出角色字号/字重/字体族 ${data.offScaleCount} · 角色内部不一致 ${data.roleDrift.length} · 低于 44px 控件 ${data.smallTargetCount}`);
    for(const row of data.offScale)console.log('    越界 · '+row);
    for(const role of data.roleDrift)console.log(`    角色 ${role.role} 期望 ${role.expected} 实际 ${role.found.map(f=>f.signature+'('+f.els.join(',')+')').join(' | ')}`);
    for(const row of data.smallTargets)console.log(`    小控件 · ${row.el} ${row.w}×${row.h} "${row.text}"`);
  }
}
