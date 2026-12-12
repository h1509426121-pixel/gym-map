import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import {parseFocus,selectedCheck} from './ui-focus.mjs';
import {openSettings,openSettingsPage,choosePerson,leaveEntry,expand,selectValue,confirmQuestion,openLegacyNutrition} from './ui-driver.mjs';

import {spawn} from 'node:child_process';
import {mkdir,writeFile} from 'node:fs/promises';

const focus=parseFocus(process.argv.slice(2));
const ROOT='http://127.0.0.1:8765', BASE='http://127.0.0.1:8766', OUT=focus?'test-artifacts/scheme-c-focused':'test-artifacts/scheme-c';
const legacy={id:'legacy-set',day:'2020-01-01',profileId:'fixture-a',movementId:'preset:bench-press',movementName:'平板杠铃卧推',mode:'total',weight:20,reps:null,equipmentId:'',perSide:false,setType:'unknown',updatedAt:'legacy-revision',extraLegacyField:'preserve'};
const fixture={profiles:[{id:'self',name:'我'},{id:'fixture-a',name:'测试甲',planTemplate:'he'},{id:'fixture-b',name:'测试乙',planTemplate:'yu'}],movements:[],sets:[legacy],activities:[],sports:[],bodyStats:[],plans:[],correctionBackups:[]};
const servers=[];
let browser;
const checks=[],failures=[],executed=[],skipped=[];
async function checked(label,fn){if(!selectedCheck(label,focus)){skipped.push(label);return;}const t=performance.now();try{await fn();}catch(e){const message=label+': '+String(e);failures.push(message);console.error(message);}finally{executed.push({label,seconds:Number(((performance.now()-t)/1000).toFixed(3))});}}
const log=(message)=>{checks.push(message);console.log(message);};
async function serve(dir,port){
 const proc=spawn('python3',['-m','http.server',String(port),'--bind','127.0.0.1','--directory',dir],{stdio:'ignore'});
 servers.push(proc);
 for(let i=0;i<40;i++){try{if((await fetch('http://127.0.0.1:'+port+'/')).ok)return;}catch{}await new Promise(r=>setTimeout(r,150));}
 throw Error('Fixture server failed');
}
async function context(origin,width,height,options={}){
 const ctx=await browser.newContext({viewport:{width,height},isMobile:true,deviceScaleFactor:1,hasTouch:true,serviceWorkers:'block',...options});
 await ctx.route('**/*',route=>{
  const u=new URL(route.request().url());
  if(u.origin===origin)return route.continue();
  if(u.pathname.endsWith('/rpc/gym_pull'))return route.fulfill({json:{items:[],server_seq:0}});
  if(u.pathname.endsWith('/rpc/gym_push'))return route.fulfill({json:{ok:true}});
  return route.abort();
 });
 await ctx.addInitScript(data=>{
  if(localStorage.getItem('gym-map-training-v1'))return;
  localStorage.setItem('gym-map-training-v1',JSON.stringify(data));
  localStorage.setItem('gym-map-selected-trainee','fixture-a');
  localStorage.setItem('gym-map-sync-connected-v1','1');
  localStorage.setItem('gym-map-measurements-migrated-v1','1');
  // This device already chose local mode, so the first-launch login page stays out of the way.
  localStorage.setItem('easy-pro-account-local-mode','1');
 },fixture);
 return ctx;
}
const views=['journal','plan','recovery','data','health','map'];
async function ready(page,origin){const errors=[];page.on('pageerror',e=>errors.push(e.stack||e.message));page.on('console',m=>{if(m.type()==='error')errors.push('console: '+m.text());});await page.goto(origin+'/?epaccount=0');try{await page.waitForFunction(()=>window.EasyBoot?.readyState===true,{timeout:10000});}catch(error){const state=await page.evaluate(()=>({boot:typeof window.EasyBoot,ready:window.EasyBoot?.readyState,updateView:typeof window.EasyProUpdateView,journal:typeof window.GymJournal,profile:!!document.querySelector('#journal-profile'),nav:document.querySelector('#view-journal')?.getAttribute('aria-pressed'),scripts:[...document.scripts].map(s=>s.src||'inline').slice(-8)}));throw Error(error.message+'; state='+JSON.stringify(state)+'; errors='+JSON.stringify(errors));}await page.locator('#view-journal').waitFor({state:'visible'});}
async function switchView(page,id){await leaveEntry(page);if(id==='health'){await openLegacyNutrition(page);assert.equal(await page.locator('#journal-health').isVisible(),true);return;}if((id==='plan'||id==='map')&&!await page.locator('#view-'+id).isVisible())await page.locator('#view-journal').click();await page.locator('#view-'+id).click();assert.equal(await page.locator('#view-'+id).getAttribute('aria-pressed'),'true');}
async function geometry(page,width,height,desc){
 const result=await page.evaluate(()=>{
  const app=document.querySelector('.app'), main=document.querySelector('.main'), footer=document.querySelector('.app[data-recording=true] #journal-person-dock')||document.querySelector('.app>.view-switch')||document.querySelector('#journal-person-dock');
  const f=footer.getBoundingClientRect(),m=main.getBoundingClientRect(),a=app.getBoundingClientRect();
  const ids=['journal','map-panel','journal-person-dock','journal-profile','easy-settings-dialog','journal-sync','journal-plan-panel','journal-health','journal-history-panel','health-sleep-card','health-water-card','health-food-card'];
  return {scroll:document.documentElement.scrollWidth,inner:innerWidth,footer:[f.left,f.top,f.right,f.bottom],main:[m.top,m.bottom],app:[a.top,a.bottom],dups:ids.filter(id=>document.querySelectorAll('#'+id).length!==1)};
 });
 assert.ok(result.scroll<=result.inner+1,desc+' horizontal overflow '+JSON.stringify(result));
 assert.deepEqual(result.dups,[],desc+' duplicate roots');
 assert.ok(result.footer[0]>=-1&&result.footer[2]<=width+1,desc+' footer clipped');
 assert.ok(result.footer[3]<=height+2,desc+' footer below viewport '+JSON.stringify(result));
 assert.ok(result.main[1]<=result.footer[1]+2,desc+' footer overlaps main');
}
async function iconContract(page,view){
 const issues=await page.evaluate(()=>{
  const problems=[];
  const visible=e=>e.getClientRects().length>0&&e.getBoundingClientRect().width>0&&e.getBoundingClientRect().height>0&&getComputedStyle(e).visibility!=='hidden';
  for(const icon of document.querySelectorAll('.ep-icon')){
    if(!visible(icon))continue;
    const name=icon.dataset.epIcon,size=({detail:16,action:20,nav:24})[icon.dataset.size],r=icon.getBoundingClientRect();
    if(!Object.hasOwn(window.EasyIcons.paths,name)||!size||Math.abs(r.width-size)>.5||Math.abs(r.height-size)>.5||icon.getAttribute('viewBox')!=='0 0 24 24'||icon.getAttribute('stroke-width')!=='2'||icon.getAttribute('aria-hidden')!=='true')problems.push({name,size,w:r.width,h:r.height,reason:'icon geometry'});
    const p=icon.parentElement;
    if(p.matches('button,summary')&&!p.textContent.trim()){
      const b=p.getBoundingClientRect();
      if(!p.getAttribute('aria-label')&& !p.getAttribute('aria-labelledby'))problems.push({name,reason:'missing name'});
      if(b.width<43.5||b.height<43.5)problems.push({name,w:b.width,h:b.height,reason:'target'});
    }
  }
  for(const summary of document.querySelectorAll('.ep-food-menu>summary,.ep-person-actions>summary')){
    if(visible(summary)&&getComputedStyle(summary,'::after').display!=='none')problems.push({reason:'duplicate overflow disclosure'});
  }
  return problems;
 });
 assert.deepEqual(issues,[],view+' icon contract '+JSON.stringify(issues));
}
async function contrast(page){
 const pairs=[["--text-primary","--bg-surface-1",4.5],["--text-secondary","--bg-surface-1",4.5],["--text-tertiary","--bg-surface-2",4.5],["--accent-on-primary","--accent-primary",4.5],["--accent-on-primary","--accent-primary-active",4.5],["--profile-active-text","--profile-active-bg",4.5],["--color-success","--bg-surface-1",4.5],["--color-warning","--bg-surface-1",4.5],["--control-border","--bg-surface-1",3],["--accent-link","--bg-surface-1",4.5],["--accent-link","--accent-soft",4.5],["--color-danger","--color-danger-bg",4.5],["--color-warning","--color-warning-bg",4.5],["--color-success","--color-success-bg",4.5],["--disabled-text","--disabled-bg",4.5],["--focus-ring","--bg-surface-1",3],["--text-secondary","--bg-surface-2",4.5]];
 const ratios=await page.evaluate(pairs=>{
  const cs=getComputedStyle(document.documentElement),lum=hex=>{let h=hex.trim().replace('#','');if(h.length===3)h=h.split('').map(x=>x+x).join('');const rgb=h.match(/../g).map(x=>parseInt(x,16)/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4);return .2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2]};
  return pairs.map(([a,b,min])=>{const x=lum(cs.getPropertyValue(a)),y=lum(cs.getPropertyValue(b));return {a,b,min,ratio:(Math.max(x,y)+.05)/(Math.min(x,y)+.05)}});
 },pairs);
 const failures=ratios.filter(pair=>pair.ratio<pair.min||!Number.isFinite(pair.ratio));assert.deepEqual(failures,[],JSON.stringify(failures));
 return ratios;
}
async function settings(page,shot){
 await openSettings(page);
 const dialog=page.locator('#easy-settings-dialog');
 await dialog.waitFor({state:'visible'});
 await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
 const frame=await dialog.evaluate(d=>{const r=d.getBoundingClientRect(),v=visualViewport;return {mobile:matchMedia('(max-width:40rem)').matches,top:r.top,bottom:r.bottom,viewportTop:v.offsetTop,viewportBottom:v.offsetTop+v.height,left:r.left,right:r.right,width:innerWidth};});
 if(frame.mobile){assert.ok(Math.abs(frame.top-frame.viewportTop)<=2&&Math.abs(frame.bottom-frame.viewportBottom)<=2,'fullscreen settings exposes underlying page: '+JSON.stringify(frame));assert.ok(Math.abs(frame.left)<=2&&Math.abs(frame.right-frame.width)<=2,'settings horizontal gap');}

 const noOverlap=()=>page.locator('#easy-settings-scroll').evaluate(s=>{const rows=[...s.querySelectorAll('.ep-row,.ep-info-row,.easy-pref-row,.ep-field-row')].filter(n=>n.getClientRects().length);return rows.some((n,i)=>i>0&&n.getBoundingClientRect().top<rows[i-1].getBoundingClientRect().bottom-1)});
 assert.equal(await noOverlap(),false,'settings rows overlap');
 assert.equal(await page.locator('#easy-settings-scroll').evaluate(s=>document.querySelector('#easy-settings-dialog .journal-picker-head').getBoundingClientRect().bottom<=s.getBoundingClientRect().top+1),true,'settings header must stay outside the scroller');
 const scroller=await page.locator('#easy-settings-scroll').evaluate(s=>({overflow:getComputedStyle(s).overflowY,fits:s.scrollHeight<=s.clientHeight+1}));
 assert.equal(scroller.overflow,'auto','settings list must own vertical scrolling');
 if(!scroller.fits)assert.equal(await page.locator('#easy-settings-scroll').evaluate(s=>{const before=s.scrollTop;s.scrollTop+=40;const moved=s.scrollTop!==before;s.scrollTop=before;return moved;}),true,'settings list must scroll its overflow');
 // Every secondary page opens with its own panels and returns to the same list.
 const deviceRow=page.locator('#easy-settings-device-row');
 assert.equal(await deviceRow.isHidden(),true,'unbound trainees have no device settings');
 for(const section of ['account','people','venue','prefs','sync','backup','appearance','feedback','privacy','about']){
  await page.locator('#easy-settings-scroll [data-settings-open="'+section+'"]').click();
  assert.equal(await page.locator('#easy-settings-dialog [data-settings-page="'+section+'"]').isVisible(),true,section);
  assert.notEqual(await page.locator('#easy-settings-title').textContent(),'设置',section);
  assert.equal(await noOverlap(),false,section);
  for(const id of section==='sync'?['easy-trash-panel']:section==='backup'?['easy-snapshot-panel','easy-restore-panel']:section==='about'?['easy-diagnostic-panel']:[]){
   const detail=page.locator('#'+id);if(await detail.getAttribute('open')===null)await detail.locator('summary').click();
  }
  if(['sync','backup','about'].includes(section))assert.equal(await noOverlap(),false,section+' expanded');
  await page.locator('#easy-settings-back').click();
  assert.equal(await page.locator('#easy-settings-home').isVisible(),true,section+' back');
 }
 // Device data is account-only: a device that never signed in keeps the entry hidden and says why.
 assert.equal(await deviceRow.isHidden(),true);
 assert.equal((await page.locator('#easy-settings-device-state').textContent()).includes('需要登录账户'),true);
 // The timer was intentionally removed in 3.3.3; verify the remaining theme control and layout.
 assert.deepEqual(await page.locator('.easy-pref-row select').evaluateAll(rows=>rows.map(x=>x.id)),['easy-recovery-model','easy-theme']);
 assert.equal(await page.locator('#easy-rest-duration,#journal-rest,#journal-rir').count(),0);
 await page.locator('#easy-settings-scroll [data-settings-open="appearance"]').click();
 const themeBounds=await page.locator('#easy-theme').evaluate(el=>{const row=el.closest('.easy-pref-row'),control=row.querySelector('.ep-choice-group,.ep-select-trigger')||el;const r=control.getBoundingClientRect(),p=row.getBoundingClientRect();return {width:r.width,inside:r.left>=p.left-1&&r.right<=p.right+1};});
 assert.ok(themeBounds.width>0&&themeBounds.inside,'theme selector must fit its settings row');
 await page.locator('#easy-settings-back').click();
 if(shot){await page.locator('#easy-settings-scroll').evaluate(s=>s.scrollTop=0);await page.screenshot({path:shot});}
 await page.locator('#easy-close-settings').click();
}
try{
 await mkdir(OUT,{recursive:true});
 await serve('dist',8765);
 browser=await chromium.launch({headless:true});
 for(const [width,height] of (focus?[[390,844]]:[[320,640],[360,740],[360,800],[390,844],[430,932]])){
  const ctx=await context(ROOT,width,height);const page=await ctx.newPage();const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(10000);await ready(page,ROOT);
  for(const theme of ['light','dark']){
   await page.evaluate(theme=>{document.documentElement.dataset.theme=theme;localStorage.setItem('easy-pro-theme',theme)},theme);
   await checked(width+'px '+theme+' contrast',()=>contrast(page));
   for(const view of views){
    await checked(width+'px '+theme+' '+view,async()=>{
    await switchView(page,view);
    await geometry(page,width,height,width+' '+theme+' '+view);
    await iconContract(page,view);
    assert.equal(await page.locator('#journal-week-copy,#journal-week-text').count(),0);
    if(view==='map'){assert.equal(await page.locator('#category-filters').isVisible(),false);await page.locator('#map-filter-toggle').click();const q=await page.locator('#category-filters').evaluate(el=>({display:getComputedStyle(el).display,rows:new Set([...el.children].map(x=>Math.round(x.getBoundingClientRect().top))).size,overflow:el.scrollWidth>el.clientWidth+1}));assert.equal(q.display,'grid');assert.ok(q.rows>1);assert.equal(q.overflow,false);await page.locator('#map-filter-toggle').click();const stage=await page.locator('.map-card .stage').boundingBox();assert.ok(stage&&stage.height>=110);}
    if(view==='health'){assert.equal(await page.locator('#health-summary .health-metric small').filter({hasText:/^未记录$/}).count(),0);}
    if(view==='journal'){assert.equal(await page.locator('#journal-empty-log').isVisible(),false);}
    if(view==='plan'){assert.equal(await page.locator('.plan-week-sub').filter({hasText:/^(今天|已记)$/}).count(),0);}
    const targetSizes=await page.locator('#journal-alt-switch:visible,#journal-source-label:visible,.ep-icon-button:visible,.measure-metric-select:not(.ep-native-select):visible').evaluateAll(nodes=>nodes.map(n=>({id:n.id||n.className,height:n.getBoundingClientRect().height})));
    assert.ok(targetSizes.every(n=>n.height>=43.5),'high-frequency touch target below 44px '+JSON.stringify(targetSizes));
    const markers=await page.locator('details>summary:visible').evaluateAll(rows=>rows.map(x=>getComputedStyle(x).listStyleType));assert.ok(markers.every(x=>x==='none'));
    if(width===390)await page.screenshot({path:OUT+'/after-'+theme+'-'+view+'.png'});
    });
   }
   await checked(width+'px '+theme+' settings',()=>settings(page,width===390?OUT+'/after-'+theme+'-settings.png':null));
   if(await page.locator('#easy-settings-dialog').evaluate(d=>d.open))await page.locator('#easy-close-settings').click();
   log(width+'px '+theme+': visual checks executed');
  }
  await page.emulateMedia({colorScheme:'dark'});await page.evaluate(()=>{document.documentElement.dataset.theme='light';localStorage.setItem('easy-pro-theme','light');});
  await checked(width+'px os-dark explicit-light contrast',()=>contrast(page));
  await page.emulateMedia({colorScheme:'dark'});await page.evaluate(()=>document.documentElement.dataset.theme='system');
  await checked(width+'px system dark contrast',()=>contrast(page));
  await page.emulateMedia({colorScheme:'light'});await checked(width+'px system light contrast',()=>contrast(page));
  await checked(width+'px runtime errors',()=>assert.deepEqual(errors,[]));
  await ctx.close();
 }
 // Typography regression: computed roles and large-text activation in an isolated fixture.
 await checked('typography roles / 200% root text',async()=>{
   const ctx=await context(ROOT,390,844),page=await ctx.newPage();try{
     await ready(page,ROOT);
     assert.equal(await page.locator('#easy-page-title').evaluate(e=>getComputedStyle(e).fontSize),'28px');
     assert.equal(await page.locator('#view-map').evaluate(e=>getComputedStyle(e).fontSize),'13px');
     await page.evaluate(()=>document.documentElement.style.fontSize='200%');
     await page.waitForFunction(()=>document.documentElement.dataset.epLargeType==='true');
     assert.equal(await page.locator('#easy-page-title').evaluate(e=>getComputedStyle(e).fontSize),'56px');
     assert.equal(await page.locator('.app').evaluate(e=>getComputedStyle(e).position),'relative');
     await page.evaluate(()=>document.documentElement.style.fontSize='');
     await page.waitForFunction(()=>document.documentElement.dataset.epLargeType==='false');
     assert.equal(await page.locator('#easy-page-title').evaluate(e=>getComputedStyle(e).fontSize),'28px');
   }finally{await ctx.close();}
 });
 // Real modal entry points at narrow phone and keyboard-sized viewports.
 for(const [width,height] of [[360,740],[390,844]]){
  await checked('modal viewport contract '+width+'x'+height,async()=>{
   const ctx=await context(ROOT,width,height),page=await ctx.newPage();page.setDefaultTimeout(10000);const errors=[];page.on('pageerror',e=>errors.push(e.message));const el=id=>page.locator('#'+id);
   const check=async(id)=>{await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));const frame=await el(id).evaluate(d=>{const r=d.getBoundingClientRect(),v=visualViewport;return {top:r.top,bottom:r.bottom,left:r.left,right:r.right,topLimit:v.offsetTop,bottomLimit:v.offsetTop+v.height,width:innerWidth,open:d.open,root:document.documentElement.scrollTop};});assert.ok(frame.open&&frame.top>=frame.topLimit-2&&frame.bottom<=frame.bottomLimit+2&&frame.left>=-2&&frame.right<=frame.width+2&&frame.root===0,id+' outside viewport '+JSON.stringify(frame));};
   const focusCheck=async(id,modal,owner)=>{await el(id).focus();await page.setViewportSize({width,height:360});await check(modal);const visible=await el(id).evaluate((e,o)=>{const a=e.getBoundingClientRect(),b=document.querySelector(o).getBoundingClientRect(),d=e.closest('dialog').getBoundingClientRect();return a.top>=Math.max(b.top,d.top)-2&&a.bottom<=Math.min(b.bottom,d.bottom)+2;},owner);assert.equal(visible,true,id+' hidden in keyboard viewport');await el(id).blur();await page.setViewportSize({width,height});await check(modal);};
   try{
    await ready(page,ROOT);
    await el('journal-open-picker').click();await check('journal-picker');await focusCheck('journal-movement-search','journal-picker','#journal-picker');
    await el('journal-add-movement').click();await focusCheck('journal-movement-name','journal-picker','#journal-picker');await el('journal-close-picker').click();
    await el('easy-person-avatar').click();await check('journal-person-switcher');await page.locator('[data-manage-people]').click();await check('journal-profile-manager');
    await el('journal-add-profile').click();await focusCheck('journal-profile-name','journal-profile-manager','#journal-profile-manager');await el('journal-close-profiles').click();
    await switchView(page,'plan');await el('plan-edit-day').click();await check('plan-editor');await el('plan-advanced').locator('summary').click();await focusCheck('plan-edit-note','plan-editor','#plan-editor-form');
    await page.locator('#plan-edit-category + .ep-select-trigger').click();await page.setViewportSize({width,height:360});await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
    const choice=await page.locator('.ep-choice-dialog[open]').evaluate(d=>{const r=d.getBoundingClientRect();return r.top>=visualViewport.offsetTop-2&&r.bottom<=visualViewport.offsetTop+visualViewport.height+2;});assert.equal(choice,true,'choice sheet clips keyboard viewport');await page.locator('.ep-choice-dialog[open] [aria-label="关闭选择"]').click();await page.setViewportSize({width,height});await el('plan-close-editor').click();
    await switchView(page,'data');await page.locator('#journal-open-history').click();await page.locator('#journal-history-panel').waitFor({state:'visible'});await expand(page,'#journal-calendar-wrap');await selectValue(page,'journal-calendar-year','2020');await selectValue(page,'journal-calendar-month','1');await page.locator('#journal-calendar-days [data-calendar-day="2020-01-01"]').click();
    await expand(page,'#journal-history details[data-history-group]');await page.locator('[data-correct-movement]').click();await check('journal-correction');await page.setViewportSize({width,height:360});await check('journal-correction');await el('journal-save-correction').scrollIntoViewIfNeeded();await check('journal-correction');await el('journal-close-correction').click();await page.setViewportSize({width,height});assert.deepEqual(errors,[]);
   }finally{await ctx.close();}
  });
 }
 // Dynamic viewport contract: real metric/foldout/select clicks; no document, shell or main scrolling.
 for(const [width,height] of [[320,640],[360,740],[360,800],[390,844],[430,932],[360,480]]){
  await checked('viewport ownership '+width+'x'+height,async()=>{
   const ctx=await context(ROOT,width,height),page=await ctx.newPage();page.setDefaultTimeout(10000);const errors=[];page.on('pageerror',e=>errors.push(e.message));
   try{
    await ready(page,ROOT);await switchView(page,'health');
    const snapshot=()=>page.evaluate(()=>{const q=s=>document.querySelector(s),r=s=>{const b=q(s).getBoundingClientRect();return [b.top,b.bottom,b.height]};return {root:[window.scrollY,document.documentElement.scrollTop,document.body.scrollTop,q('.app').scrollTop,q('.main').scrollTop,q('.journal').scrollTop],app:r('.app'),header:r('.header'),footer:r('.app>.view-switch'),content:r('#journal-scroll'),scroll:q('#journal-scroll').scrollTop,max:q('#journal-scroll').scrollHeight-q('#journal-scroll').clientHeight,keyboard:q('.app').dataset.keyboard,viewport:visualViewport.height,top:visualViewport.offsetTop};});
    const stable=async label=>{await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));const s=await snapshot();assert.ok(s.root.every(x=>Math.abs(x)<=1),label+' root moved '+JSON.stringify(s));assert.ok(Math.abs(s.app[0]-s.top)<=2&&Math.abs(s.app[2]-s.viewport)<=2,label+' shell outside viewport '+JSON.stringify(s));assert.ok(s.content[2]>20,label+' content collapsed '+JSON.stringify(s));assert.ok(s.scroll>=0&&s.scroll<=s.max+1,label+' scroll exceeds bounds');if(s.keyboard!=='true'){assert.ok(s.footer[2]>0&&s.footer[1]<=s.app[1]+1&&s.app[1]-s.footer[1]<24,label+' footer missing '+JSON.stringify(s));assert.ok(s.content[1]<=s.footer[0]+1,label+' content overlaps footer');}return s;};
    const before=await stable('initial');
    const zoom=await page.evaluate(()=>({body:getComputedStyle(document.body).touchAction,main:getComputedStyle(document.querySelector('.main')).touchAction,scroll:getComputedStyle(document.querySelector('.journal-scroll')).touchAction,meta:document.querySelector('meta[name=viewport]').content}));
    assert.ok([zoom.body,zoom.main,zoom.scroll].every(x=>x.includes('pinch-zoom')||x==='auto'||x==='manipulation'),'accessibility pinch zoom blocked: '+JSON.stringify(zoom));assert.ok(!/user-scalable=no|maximum-scale=1(?:,|$)/.test(zoom.meta));
    for(const metric of ['energy','protein','carb','fat']){
     await page.locator('#health-summary [data-metric="'+metric+'"]').click();
     assert.equal(await page.locator('#health-food-details').evaluate(d=>d.open),true);
     const after=await stable(metric);assert.ok(Math.abs(after.header[0]-before.header[0])<=1&&Math.abs(after.footer[0]-before.footer[0])<=1,metric+' chrome moved');
     const visible=await page.locator('#health-food-details > summary').evaluate(e=>{const r=e.getBoundingClientRect(),s=document.querySelector('#journal-scroll').getBoundingClientRect();return r.bottom>s.top&&r.top<s.bottom;});assert.equal(visible,true,metric+' entry not visible');
    }
    await selectValue(page,'health-food-unit','portion');await stable('choice dialog closed');
    await page.locator('#health-food-name').fill('测试餐食');await page.locator('#health-food-protein').fill('12');
    await stable('input focus');
    if(height>=640){
     await page.setViewportSize({width,height:Math.max(360,height-300)});await stable('keyboard-sized viewport');
     await page.locator('#health-food-protein').blur();await page.setViewportSize({width,height});await stable('viewport restored');
    }else await page.locator('#health-food-protein').blur();
    assert.equal(await page.locator('#health-food-name').inputValue(),'测试餐食');assert.equal(await page.locator('#health-food-protein').inputValue(),'12');
    await page.locator('#health-food-details > summary').click();await stable('foldout closed');
    await page.locator('#journal-scroll').evaluate(e=>e.scrollTop=e.scrollHeight);const end=await stable('bottom');assert.ok(Math.abs(end.scroll-end.max)<=1,'last content unreachable');
    await switchView(page,'data');await stable('data');
    await switchView(page,'journal');await stable('training');
    assert.deepEqual(errors,[]);
    if(width===390)await page.screenshot({path:OUT+'/viewport-contract-390.png'});
   }finally{await ctx.close();}
  });
 }
 await checked('nutrition unknown/zero, quantity and independent undo',async()=>{
  const ctx=await context(ROOT,390,844);const page=await ctx.newPage();page.setDefaultTimeout(10000);const el=id=>page.locator('#'+id);
  try{
   await ready(page,ROOT);await switchView(page,'health');
   const date=await el('health-day').inputValue(),key='gym-map-health-local-v1:day:fixture-a:'+date;
   const stored=()=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
   await el('health-water-more').locator(':scope > summary').click();
   await page.locator('[data-water="250"]').click();
   await page.locator('[data-metric="energy"]').first().click();
   await el('health-food-name').fill('测试食品');
   await el('health-food-quantity').fill('135');
   await selectValue(page,'health-food-unit','portion');
   assert.equal(await el('health-food-quantity').inputValue(),'');
   await el('health-food-quantity').fill('2');
   await selectValue(page,'health-food-unit','100g');
   assert.equal(await el('health-food-quantity').inputValue(),'135');
   await selectValue(page,'health-food-unit','portion');
   assert.equal(await el('health-food-quantity').inputValue(),'2');
   await el('health-food-energy').fill('100');await el('health-food-carb').fill('0');
   await el('health-food-save').click();await page.waitForFunction(k=>JSON.parse(localStorage.getItem(k))?.meals?.length===1,key);
   assert.equal(await el('health-error').evaluate(e=>e.classList.contains('ep-visually-hidden')),true,'one visible feedback surface');
   await page.evaluate(()=>{window.__mealNode=document.querySelector('#health-meals .health-meal-row');});
   let data=await stored();assert.equal(data.values.energy,200);assert.equal(data.values.carb,0);assert.equal(data.values.protein,undefined);assert.equal(data.meals[0].base.protein,null);
   await el('health-undo').click();assert.equal(await page.evaluate(()=>window.__mealNode===document.querySelector('#health-meals .health-meal-row')),true,'water undo must not replace meals');data=await stored();assert.equal(data.values.water,undefined);assert.equal(data.meals.length,1);
   await page.locator('[data-water="100"]').click();await el('health-undo-meal').click();data=await stored();assert.equal(data.values.water,100);assert.equal(data.meals.length,0);assert.equal(data.values.energy,undefined);
   await page.locator('#health-summary [data-metric="protein"]').click();await el('health-food-name').fill('保留草稿');
   await el('health-food-reset').click();await page.locator('.ep-question-dialog[open] .ep-question-actions .journal-quiet').click();assert.equal(await el('health-food-name').inputValue(),'保留草稿');
  }finally{await ctx.close();}
 });
 // External venue uses the same recording core, never the original map.
 await checked('mapless venue and stable custom equipment identity',async()=>{
  const ctx=await context(ROOT,390,844);const page=await ctx.newPage();
  try{
   await ready(page,ROOT);const el=id=>page.locator('#'+id);
   await openSettingsPage(page,'venue');
   await el('easy-venue-name').fill('测试场馆');await el('easy-venue-form').locator('button').click();
   const venue=await el('easy-venue-select').inputValue();assert.ok(venue);
   await el('easy-close-settings').click();assert.equal(await el('view-map').isVisible(),false);
   await el('journal-open-picker').click();await el('journal-movement-search').fill('平板杠铃卧推');await page.locator('#journal-picker-list button[data-movement-id]').first().click();
   assert.equal(await el('journal-weight').inputValue(),'');assert.match(await el('journal-source-label').textContent(),/未标器械/);
   await el('journal-source-label').click();await el('journal-venue-gear-name').fill('靠窗卧推架');await el('journal-venue-gear-form').locator('button').click();
   assert.match(await el('journal-source-label').textContent(),/靠窗卧推架/);
   if(await el('journal-weight').isEnabled())await el('journal-weight').fill('25');await el('journal-reps').fill('8');await el('journal-save-set').click();
   await page.waitForFunction(()=>JSON.parse(localStorage.getItem('gym-map-training-v1')).sets.some(x=>x.id!=='legacy-set'&&x.equipmentId.startsWith('venue:')));
   const id=await page.evaluate(()=>JSON.parse(localStorage.getItem('gym-map-training-v1')).sets.find(x=>x.equipmentId.startsWith('venue:')).equipmentId);
   assert.ok(id.startsWith('venue:'+venue+':'));assert.ok(!id.endsWith(':unknown'));
   await leaveEntry(page);await page.reload();await page.waitForFunction(()=>window.EasyBoot?.readyState===true);assert.equal(await el('view-map').isVisible(),false);
   await el('journal-open-picker').click();await el('journal-movement-search').fill('平板杠铃卧推');await page.locator('#journal-picker-list button[data-movement-id]').first().click();
   assert.match(await el('journal-source-label').textContent(),/靠窗卧推架/);assert.equal(await el('journal-reps').inputValue(),'8');
   await leaveEntry(page);await openSettingsPage(page,'venue');await selectValue(page,'easy-venue-select','');await el('easy-close-settings').click();assert.equal(await el('view-map').isVisible(),true);
  }finally{await ctx.close();}
 });
 // Historical reference and current-session prefill are independent; timed values remain seconds.
 await checked('aligned historical recording reference',async()=>{
  const ctx=await context(ROOT,390,844);const page=await ctx.newPage();
  try{
   await ready(page,ROOT);
   await page.evaluate(()=>{
    const d=JSON.parse(localStorage.getItem('gym-map-training-v1'));
    const row={day:'2020-01-02',profileId:'fixture-a',movementId:'preset:plank',movementName:'平板支撑',mode:'body',weight:null,equipmentId:'',perSide:false,setType:'unknown'};
    d.sets.push({...row,id:'plank-1',reps:30,updatedAt:'r1'},{...row,id:'plank-2',reps:45,updatedAt:'r2'},{...row,profileId:'fixture-b',id:'other-plank',reps:90,updatedAt:'r3'});
    localStorage.setItem('gym-map-training-v1',JSON.stringify(d));
   });
   await page.reload();await page.waitForFunction(()=>window.EasyBoot?.readyState===true);
   const el=id=>page.locator('#'+id);
   await el('journal-open-picker').click();await el('journal-movement-search').fill('平板支撑');
   await page.locator('#journal-picker-list button[data-movement-id]').first().click();
   assert.equal(await el('journal-reps').inputValue(),'30');
   assert.match(await el('journal-last').locator('summary').textContent(),/上次同条件第 1 组.*30 秒/);
   await el('journal-reps').fill('35');await el('journal-save-set').click();
   await page.waitForFunction(()=>document.getElementById('journal-save-set').textContent==='记录第 2 组');
   assert.equal(await el('journal-reps').inputValue(),'35');
   assert.match(await el('journal-last').locator('summary').textContent(),/上次同条件第 2 组.*45 秒/);
   await el('journal-save-set').click();
   await page.waitForFunction(()=>document.getElementById('journal-save-set').textContent==='记录第 3 组');
   assert.match(await el('journal-last').locator('summary').textContent(),/本组无对应记录/);
  }finally{await ctx.close();}
 });
 // Separate stateful fixture: old missing reps must survive new records and person/date switches.
 await checked('stateful recording/data compatibility',async()=>{
 const ctx=await context(ROOT,390,844);const page=await ctx.newPage();page.setDefaultTimeout(10000);const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await ready(page,ROOT);
 const el=id=>page.locator('#'+id);
 await el('journal-open-picker').click();await el('journal-movement-search').fill('平板杠铃卧推');
 await page.locator('#journal-picker-list button[data-movement-id]').first().click();
 assert.equal(await el('journal-reps').inputValue(),'12');
 if(await el('journal-weight').isEnabled())await el('journal-weight').fill('25');
 await el('journal-reps').fill('9');
 for(let i=1;i<=4;i++){
  await el('journal-save-set').click();
  await page.waitForFunction(n=>JSON.parse(localStorage.getItem('gym-map-training-v1')).sets.filter(x=>x.id!=='legacy-set').length===n,i);
  assert.equal(await el('journal-reps').inputValue(),'9');
 }
 const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('gym-map-training-v1')).sets);
 assert.deepEqual(saved.find(x=>x.id==='legacy-set'),legacy);
 assert.equal(new Set(saved.map(x=>x.id)).size,5);assert.equal(saved.filter(x=>x.id!=='legacy-set'&&x.profileId==='fixture-a'&&x.reps===9).length,4);
 await page.screenshot({path:OUT+'/after-recording.png'});
 await switchView(page,'map');
 await choosePerson(page,'fixture-b');
 assert.equal(await page.locator('#journal-profile button[data-profile-id="fixture-b"]').getAttribute('aria-pressed'),'true');
 await el('search').fill('器械提踵');
 await page.locator('#search-results button[data-equipment-id]').first().click();
 assert.equal(await el('details-record-context').getAttribute('data-profile-id'),'fixture-b');
 assert.equal(await el('details-record-context').isVisible(),false);
 await choosePerson(page,'fixture-a');
 assert.equal(await el('details-record-context').getAttribute('data-profile-id'),'fixture-a');
 assert.equal(await el('details-record-context').isVisible(),false);
 await switchView(page,'data');await page.locator('#journal-open-history').click();await page.locator('#journal-history-panel').waitFor({state:'visible'});await expand(page,'#journal-calendar-wrap');await selectValue(page,'journal-calendar-year','2020');await selectValue(page,'journal-calendar-month','1');await page.locator('#journal-calendar-days [data-calendar-day="2020-01-01"]').click();
 await switchView(page,'health');assert.equal(await el('health-day').inputValue(),await page.evaluate(()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')}));
 await el('health-day').fill('2020-01-02');await el('health-day').dispatchEvent('change');
 await el('health-water-more').locator(':scope > summary').click();
 await page.locator('[data-water="100"]').click();
 const waterKey='gym-map-health-local-v1:day:fixture-a:2020-01-02';
 assert.equal(await page.evaluate(k=>JSON.parse(localStorage.getItem(k)).values.water,waterKey),100);
 assert.match(await el('health-day-note').textContent(),/2020-01-02/);
 if(await el('health-water-more').getAttribute('open')===null)await el('health-water-more').locator(':scope > summary').click();
 await el('health-water-capacity').fill('350');
 await el('health-water-pref').locator('button[type="submit"]').click();
 assert.equal(await page.evaluate(k=>JSON.parse(localStorage.getItem(k)).values.water,waterKey),100);
 await el('health-custom-water').click();
 assert.equal(await page.evaluate(k=>JSON.parse(localStorage.getItem(k)).values.water,waterKey),450);
 await el('health-undo').click();
 assert.equal(await page.evaluate(k=>JSON.parse(localStorage.getItem(k)).values.water,waterKey),100);
 await choosePerson(page,'fixture-b');
 assert.equal(await el('health-custom-water').isVisible(),false);
 assert.equal(await page.evaluate(()=>localStorage.getItem('gym-map-health-local-v1:day:fixture-b:2020-01-02')),null);
 await choosePerson(page,'fixture-a');
 assert.equal(await el('health-custom-water').isVisible(),true);
 await page.reload();await switchView(page,'health');
 await el('health-day').fill('2020-01-02');await el('health-day').dispatchEvent('change');
 assert.equal(await page.evaluate(k=>JSON.parse(localStorage.getItem(k)).values.water,waterKey),100);
 assert.equal(await el('health-custom-water').isVisible(),true);
 await switchView(page,'data');await page.locator('#journal-open-history').click();await page.locator('#journal-history-panel').waitFor({state:'visible'});
 // Legacy and current rows retain access to actions and exports.
 const firstGroup=page.locator('details[data-history-group]').first();if(await firstGroup.count()&&await firstGroup.getAttribute('open')===null)await firstGroup.locator(':scope > summary').click();
 await firstGroup.locator('.journal-history-row-menu').first().locator(':scope > summary').click();
 assert.ok(await page.locator('.journal-history-row-menu[open] [data-edit]').first().isVisible());
 await page.locator('.journal-export-panel summary').click();assert.equal(await el('journal-export-all').isVisible(),true);
 assert.deepEqual(errors,[]);await ctx.close();
 log('Four explicit saves, inherited reps, original legacy row unchanged, map person context, historical water preference/undo and restart, history actions passed.');
 });

 await checked('p1a: nutrition entry resets today and other sport drafts never cross owners/dates',async()=>{
  const ctx=await context(ROOT,390,844),page=await ctx.newPage();
  try{
   await ready(page,ROOT);const el=id=>page.locator('#'+id);
   const today=await page.evaluate(()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')});
   await switchView(page,'health');await el('health-day').fill('2020-01-02');await el('health-day').dispatchEvent('change');
   await switchView(page,'data');await switchView(page,'health');assert.equal(await el('health-day').inputValue(),today);
   const openSport=async()=>{await el('journal-open-picker').click();await el('journal-open-sport').click();await el('journal-sport-name').waitFor({state:'visible'});};
   await switchView(page,'journal');await openSport();
   await el('journal-sport-name').fill('羽毛球');await el('journal-sport-duration').fill('35');
   if(await el('journal-sport-more').getAttribute('open')===null)await el('journal-sport-more').locator(':scope > summary').click();
   await el('journal-sport-note').fill('甲的独立草稿');
   await el('journal-close-sport').click();await leaveEntry(page);
   await choosePerson(page,'fixture-b');await openSport();assert.equal(await el('journal-sport-name').inputValue(),'');assert.equal(await el('journal-sport-note').inputValue(),'');
   await el('journal-sport-name').fill('网球');await el('journal-sport-duration').fill('20');await el('journal-save-sport').click();
   await page.waitForFunction(()=>JSON.parse(localStorage.getItem('gym-map-training-v1')).sports.some(x=>x.profileId==='fixture-b'&&x.sportName==='网球'&&x.durationMinutes===20));
   await leaveEntry(page);await choosePerson(page,'fixture-a');
   await page.reload();await page.waitForFunction(()=>window.EasyBoot?.readyState===true);await switchView(page,'journal');
   await openSport();assert.equal(await el('journal-sport-name').inputValue(),'羽毛球','original draft after switching people and reloading');assert.equal(await el('journal-sport-duration').inputValue(),'35');assert.equal(await el('journal-sport-note').inputValue(),'甲的独立草稿');
   await el('journal-close-sport').click();await leaveEntry(page);
   await switchView(page,'data');await page.locator('#journal-open-history').click();await page.locator('#journal-history-panel').waitFor({state:'visible'});await expand(page,'#journal-calendar-wrap');await selectValue(page,'journal-calendar-year','2020');await selectValue(page,'journal-calendar-month','1');await page.locator('#journal-calendar-days [data-calendar-day="2020-01-01"]').click();
   await el('journal-backfill').click();
   assert.equal(await el('journal-backfill-warning').evaluate(e=>e.parentElement.id),'journal','persistent banner belongs outside the content scroller');
   assert.equal(await el('journal-backfill-warning').isVisible(),true);
   await el('easy-training-today').click();assert.equal(await el('journal-backfill-warning').isVisible(),false,'today explicitly clears backfill');
   await switchView(page,'data');await page.locator('#journal-open-history').click();await page.locator('#journal-history-panel').waitFor({state:'visible'});await el('journal-backfill').click();await openSport();assert.equal(await el('journal-sport-name').inputValue(),'');
   assert.match(await el('journal-save-sport').textContent(),/补记到/);await el('journal-sport-name').fill('快走');await el('journal-save-sport').click();
   await page.waitForFunction(()=>JSON.parse(localStorage.getItem('gym-map-training-v1')).sports.some(x=>x.profileId==='fixture-a'&&x.day==='2020-01-01'&&x.sportName==='快走'));
   await el('journal-exit-backfill').click();assert.equal(await el('journal-backfill-warning').isVisible(),false);await switchView(page,'journal');await openSport();assert.equal(await el('journal-sport-name').inputValue(),'羽毛球','today draft after explicitly exiting historical backfill');
   await el('journal-save-sport').click();
   await page.waitForFunction(()=>JSON.parse(localStorage.getItem('gym-map-training-v1')).sports.some(x=>x.profileId==='fixture-a'&&x.sportName==='羽毛球'&&x.durationMinutes===35));
   const rows=await page.evaluate(()=>JSON.parse(localStorage.getItem('gym-map-training-v1')).sports);
   assert.equal(rows.length,3);assert.equal(rows.find(x=>x.sportName==='羽毛球').day,today);
  }finally{await ctx.close();}
 });

 await checked('first launch shows the standalone login page and remembers local mode',async()=>{
  const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,deviceScaleFactor:1,hasTouch:true,serviceWorkers:'block'});
  await ctx.route('**/*',route=>{
   const u=new URL(route.request().url());
   if(u.origin===ROOT)return route.continue();
   if(u.pathname.endsWith('/rpc/gym_pull'))return route.fulfill({json:{items:[],server_seq:0}});
   if(u.pathname.endsWith('/rpc/gym_push'))return route.fulfill({json:{ok:true}});
   return route.abort();
  });
  // No remembered mode choice: this is the very first launch on the device.
  await ctx.addInitScript(data=>{
   if(localStorage.getItem('gym-map-training-v1'))return;
   localStorage.setItem('gym-map-training-v1',JSON.stringify(data));
   localStorage.setItem('gym-map-selected-trainee','fixture-a');
  },fixture);
  const page=await ctx.newPage();page.setDefaultTimeout(10000);
  try{
   await page.goto(ROOT+'/');
   await page.locator('#easy-login-dialog').waitFor({state:'visible'});
   assert.equal(await page.locator('#easy-login-dialog').evaluate(d=>d.open),true,'first launch opens the login page');
   assert.equal(await page.locator('#easy-login-phone').isVisible(),true);
   assert.equal(await page.locator('#easy-login-password').isVisible(),true);
   assert.match(await page.locator('#easy-login-local').textContent(),/继续本机使用/);
   await page.locator('#easy-login-phone').fill('13800000000');
   await page.locator('#easy-login-password').fill('not-a-real-password');
   await page.locator('#easy-login-submit').click();
   // Every external request is blocked in this fixture, so the real sign-in fails. It must never fake a session.
   await page.waitForFunction(()=>document.getElementById('easy-login-status')?.textContent.trim().length>0,null,{timeout:10000});
   assert.notEqual(await page.locator('#easy-login-status').getAttribute('data-state'),'success','a failed sign-in must never report success');
   assert.doesNotMatch(await page.locator('#easy-login-status').textContent(),/登录成功|已登录|欢迎回来/,'a failed sign-in must never report success');
   assert.notEqual(await page.locator('#easy-login-submit').getAttribute('data-state'),'success','a failed sign-in must never mark the submit control as signed in');
   assert.equal(await page.locator('#easy-login-dialog').evaluate(d=>d.open),true,'a failed sign-in keeps the page open');
   assert.equal(await page.locator('#easy-account-card .ep-account-signout,#easy-account-card [data-account-action="logout"]').isVisible(),false,'a failed sign-in exposes no session');
   assert.equal(await page.evaluate(()=>Boolean(window.EasyAccountScope?.account||window.EasyAccountScope?.owner)),false,'a failed sign-in exposes no account data');
   await page.locator('#easy-login-reveal').click();
   assert.equal(await page.locator('#easy-login-password').getAttribute('type'),'text','password reveal still works');
   await page.locator('#easy-login-local').click();
   assert.equal(await page.locator('#easy-login-dialog').evaluate(d=>d.open),false,'local mode closes the page');
   assert.equal(await page.evaluate(()=>localStorage.getItem('easy-pro-account-local-mode')),'1');
   await page.reload();
   await page.waitForFunction(()=>window.EasyBoot?.readyState===true);
   assert.equal(await page.locator('#easy-login-dialog').evaluate(d=>d.open),false,'the remembered choice is not asked again');
  }finally{await ctx.close();}
 });

 await checked('backfill keeps its day when leaving an exercise',async()=>{
  const ctx=await context(ROOT,390,844),page=await ctx.newPage();page.setDefaultTimeout(10000);
  const el=id=>page.locator('#'+id);
  try{
   await ready(page,ROOT);
   await switchView(page,'data');await page.locator('#journal-open-history').click();await page.locator('#journal-history-panel').waitFor({state:'visible'});
   await expand(page,'#journal-calendar-wrap');await selectValue(page,'journal-calendar-year','2020');await selectValue(page,'journal-calendar-month','1');
   await page.locator('#journal-calendar-days [data-calendar-day="2020-01-01"]').click();
   await el('journal-backfill').click();
   assert.equal(await el('journal-backfill-warning').isVisible(),true);
   assert.equal(await el('journal-backfill-date').textContent(),'2020-01-01');
   await el('journal-open-picker').click();
   await el('journal-movement-search').fill('平板杠铃卧推');
   await page.locator('#journal-picker-list button[data-movement-id]').first().click();
   await el('journal-set-form').waitFor({state:'visible'});
   await leaveEntry(page);await page.waitForTimeout(150);
   assert.equal(await el('journal-backfill-warning').isVisible(),true,'leaving the exercise keeps the backfilled day');
   assert.equal(await el('journal-backfill-date').textContent(),'2020-01-01');
   assert.equal(await el('journal-set-form').isHidden(),true,'the day overview is shown again');
   await el('journal-exit-backfill').click();await page.waitForTimeout(150);
   assert.equal(await el('journal-backfill-warning').isVisible(),false,'the explicit exit still leaves backfill');
  }finally{await ctx.close();}
 });

 // Exercise the new daily-only plan and real map action using isolated fixtures.
 for(const [width,height] of [[360,740],[390,844]]){
  await checked('today execution '+width+'x'+height,async()=>{
   const ctx=await context(ROOT,width,height),page=await ctx.newPage();page.setDefaultTimeout(10000);
   const el=id=>page.locator('#'+id);
   try{
    await ready(page,ROOT);await switchView(page,'plan');await page.locator('#plan-week-strip [data-weekday="1"]').click();
    assert.ok(await el('plan-moves-list').locator('.plan-move-item').count()>0,'weekly plan must render non-free day movements');
    assert.equal(await el('plan-moves-list').locator('button').count(),0,'weekly plan must be read-only');
    assert.equal(await el('journal-plan-panel').locator('.ep-plan-count').count(),0,'weekly plan must not show live execution counts');
    await page.locator('#plan-week-strip [data-weekday="6"]').click();
    assert.equal(await el('plan-moves-list').innerText(),'今天不排固定任务，按自己的节奏来。','a free day keeps one short state');
    await page.locator('#plan-week-strip [data-weekday="1"]').click();
    assert.equal(await page.locator('.plan-overview-card').count(),0,'standalone template card must be removed');
    assert.equal(await page.locator('#plan-editor #plan-insight').count(),1,'rules belong inside plan editor');assert.equal(await page.locator('.plan-week-recorded,#plan-edit-add-btn').count(),0,'weekly status and second add action are retired');
    assert.equal(await el('plan-map-category').count(),0);assert.equal(await el('view-map').isVisible(),true);
    await page.locator('.plan-more-actions > summary').click();
    await el('plan-apply-today').click();await el('journal-log').waitFor({state:'visible'});
    assert.equal(await page.locator('.plan-next-move,.ep-plan-start-dock,#journal-source-row,#journal-day-moves,#journal-active-goal,#journal-device-note').count(),0,'retired controls must not remain in DOM');
    await switchView(page,'data');await el('ep-body-open').click();
    assert.equal(await el('easy-map-back').isVisible(),false,'measurements sub-tab must not show redundant back button');
    assert.equal(await el('measure-more').evaluate(d=>d.open),false,'secondary measurements collapsed by default');
    assert.equal(await el('measure-metric-select').inputValue(),'weight');
    await switchView(page,'journal');
    assert.equal(await el('journal-warmup').count(),0,'warmup suggestions are not part of the primary training workflow');
    const locate=page.locator('#journal-plan-banner [data-locate-today]').first(),point=await locate.getAttribute('data-locate-point');
    await locate.click();await el('map-panel').waitFor({state:'visible'});assert.equal(await page.locator('#map .is-selected').getAttribute('id'),point);
    await el('view-journal').click();await el('journal-log').waitFor({state:'visible'});assert.equal(await el('journal-set-form').isVisible(),false);assert.equal(await el('journal-warmup').count(),0);
    const move=page.locator('#journal-plan-banner [data-plan-move="preset:leg-press"]').first();assert.match(await move.textContent(),/0\/3/);
    await move.click();assert.equal(await el('journal-active-count').textContent(),'0/3 组');
    assert.equal(await el('journal-save-set').textContent(),'记录第 1 组');
    assert.equal(await el('journal-source-label').isVisible(),false,'legacy movement without mapped equipment must not invent a station');
    for(let i=1;i<=3;i++){
     if(await el('journal-weight').isEnabled())await el('journal-weight').fill('25');
     await el('journal-reps').fill('12');await el('journal-save-set').click();
     await page.waitForFunction(n=>JSON.parse(localStorage.getItem('gym-map-training-v1')).sets.filter(x=>x.id!=='legacy-set').length===n,i);
    }
    await page.waitForFunction(()=>/动作完成|今日计划已完成/.test(document.getElementById('journal-feedback').textContent));
    assert.equal(await page.locator('.ep-delight-layer').count(),1,'first target crossing should celebrate');
     assert.equal(await el('journal-save-set').evaluate(e=>e.classList.contains('ep-saved')),false,'next group cannot inherit previous success');
    assert.equal(await page.locator('.ep-delight-layer').evaluate(e=>getComputedStyle(e).pointerEvents),'none');
    await page.waitForFunction(()=>!document.querySelector('.ep-delight-layer'));
    await page.evaluate(()=>localStorage.setItem('easy-pro-delight','off'));
    await el('journal-add-one').click();assert.match(await el('journal-active-count').textContent(),/\/4 组$/);
    assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('gym-map-training-v1')).sets.length),4,'raising target must not invent a set');
    if(await el('journal-weight').isEnabled())await el('journal-weight').fill('25');
    await el('journal-reps').fill('12');await el('journal-save-set').click();
    await page.waitForFunction(()=>JSON.parse(localStorage.getItem('gym-map-training-v1')).sets.length===5);
    await leaveEntry(page);
    assert.equal(await page.locator('#journal-plan-banner [data-plan-move="preset:leg-press"]').first().evaluate(e=>e.parentElement.dataset.complete),'true');
    const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('gym-map-training-v1')));assert.deepEqual(saved.sets.find(x=>x.id==='legacy-set'),legacy);assert.equal(saved.plans.length,0,'day application must not overwrite weekly plan');
   }finally{await ctx.close();}
  });
 }
 // Verify the dated shared plan and actual leg04 mapping in a browser without altering fixture history.
 for(const [width,height] of [[360,740],[390,844]]){
  await checked('confirmed joint schedule '+width+'x'+height,async()=>{
   const ctx=await context(ROOT,width,height),page=await ctx.newPage();
   try{
    await page.clock.setFixedTime(new Date(2026,11,8,12));
    await ready(page,ROOT);await switchView(page,'journal');
    for(const actor of ['fixture-a','fixture-b']){
     await choosePerson(page,actor);await switchView(page,'plan');
     for(const [day,groups,names] of [['2',[4,4,3,3],['平板杠铃卧推','高位下拉','胸托划船','器械夹胸']],['4',[4,4,4,3],['哈克深蹲','坐姿腿弯举','器械臀桥','坐姿髋外展']],['5',[4,4,3,3],['平板杠铃卧推','坐姿绳索划船','器械侧平举','反向飞鸟']]]){
      await page.locator('#plan-week-strip [data-weekday="'+day+'"]').click();
      const rows=page.locator('#plan-moves-list .plan-move-item');assert.equal(await rows.count(),4);
      for(let i=0;i<4;i++){assert.equal(await rows.nth(i).locator('strong').textContent(),names[i]);assert.ok((await rows.nth(i).textContent()).includes(groups[i]+' 组'));}
     }
     await page.locator('#plan-week-strip [data-weekday="4"]').click();
     await page.locator('.plan-more-actions > summary').click();
     await page.locator('#plan-apply-today').click();
     const locate=page.locator('#journal-plan-banner [data-locate-today="preset:seated-leg-curl"]');
     assert.equal(await locate.getAttribute('data-locate-point'),'eq-15');
     await locate.click();await page.locator('#map-panel').waitFor({state:'visible'});
     assert.equal(await page.locator('#map .is-selected').getAttribute('id'),'eq-15');
     assert.match(await page.locator('#details-title').textContent(),/坐姿腿弯举/);
     await page.locator('#reset-map').click();
     assert.equal(await page.locator('#details').isVisible(),true,'fit map must not dismiss selection');
     assert.equal(await page.locator('#map .is-selected').getAttribute('id'),'eq-15');
     await page.locator('#easy-map-back').click();
     assert.equal(await page.locator('#map-panel').isVisible(),false,'header back exits selected equipment map in one tap');
     assert.equal(await page.locator('#details').evaluate(e=>e.hidden),true,'map detail cleared on exit');
     await page.locator('#view-map').click();
     await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
     const cameraBefore=await page.locator('#map-world').getAttribute('transform');
     await page.locator('#map-filter-toggle').click();
     await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
     assert.equal(await page.locator('#map-world').getAttribute('transform'),cameraBefore,'category popup must not resize the map');
     await page.locator('#easy-map-back').click();
     assert.equal(await page.locator('#map-panel').isVisible(),false,'header back exits even with filter panel open');
     await page.locator('#view-journal').click();
     await page.locator('#journal-plan-banner [data-plan-move="preset:seated-leg-curl"]').click();
     await page.locator('#journal-source-label').click();await page.locator('#map-panel').waitFor({state:'visible'});
     assert.ok(await page.locator('#map .ep-switch-same').count()>0,'mapped action highlighted');
     const unrelated=page.locator('#map .ep-switch-muted').first();
     await unrelated.evaluate(e=>e.dispatchEvent(new MouseEvent('click',{bubbles:true,detail:0})));
     assert.equal(await page.locator('#map-panel').isVisible(),true,'unrelated station never changes training');
     assert.equal(await page.locator('#record-equipment').isVisible(),false,'unrelated station has no replacement action');
     await page.locator('#easy-map-back').click();await page.locator('#journal-set-form').waitFor({state:'visible'});
     assert.match(await page.locator('#journal-source-label').textContent(),/腿04/);
     assert.equal(await page.locator('#journal-active-count').textContent(),'0/4 组');
     await page.locator('#journal-source-label').click();await page.locator('#map-panel').waitFor({state:'visible'});
     await page.locator('#eq-15').evaluate(e=>e.dispatchEvent(new MouseEvent('click',{bubbles:true,detail:0})));
     await page.locator('#journal-set-form').waitFor({state:'visible'});
     assert.match(await page.locator('#journal-entry-heading').textContent(),/坐姿腿弯举/);
     await leaveEntry(page);await page.locator('[data-clear-applied]').click();
    }
    const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('gym-map-training-v1')));
    assert.deepEqual(saved.sets,[legacy]);assert.equal(saved.plans.length,0);
   }finally{await ctx.close();}
  });
 }
 // The training controls must not occlude the actual inputs at phone heights.
 for(const [width,height] of [[360,740],[390,844]]){
  await checked('recording geometry '+width+'x'+height,async()=>{
  const ctx=await context(ROOT,width,height),page=await ctx.newPage();await ready(page,ROOT);
  const el=id=>page.locator('#'+id);
  await el('journal-open-picker').click();await el('journal-movement-search').fill('平板杠铃卧推');await page.locator('#journal-picker-list button[data-movement-id]').first().click();
  assert.equal(await el('view-journal').isVisible(),false);
  await el('journal-weight').fill('25');await el('journal-reps').fill('9');await el('journal-reps').blur();
  for(let i=0;i<2;i++){
   await el('journal-weight').scrollIntoViewIfNeeded();await el('journal-reps').scrollIntoViewIfNeeded();
   const result=await page.evaluate(()=>{const r=id=>document.getElementById(id).getBoundingClientRect();const w=r('journal-weight'),n=r('journal-reps'),s=r('journal-save-set'),clip=r('journal-scroll');return {fits:[w,n].every(b=>b.top>=clip.top-1&&b.bottom<=clip.bottom+1&&b.bottom<=s.top+1),save:s.top>=0&&s.bottom<=innerHeight+1};});
   assert.equal(result.fits,true,JSON.stringify(result));assert.equal(result.save,true);
   await page.screenshot({path:OUT+'/p0-recording-'+width+'x'+height+'-set-'+i+'.png'});
   await el('journal-save-set').click();await page.waitForFunction(n=>JSON.parse(localStorage.getItem('gym-map-training-v1')).sets.filter(s=>s.id!=='legacy-set').length===n,i+1);
  }
  await leaveEntry(page);assert.equal(await el('view-journal').isVisible(),true);await page.reload();assert.equal(await el('journal-set-form').isVisible(),false);await ctx.close();
  });
 }
 // Screen-space labels are independent of the world transform.
 await checked('map label renderer and camera',async()=>{
  const ctx=await context(ROOT,390,844),page=await ctx.newPage();try{
   await ready(page,ROOT);await switchView(page,'map');
   await page.waitForFunction(()=>document.getElementById('map').dataset.renderer==='ready');
   const snapshot=()=>page.evaluate(()=>{
    const map=document.getElementById('map'),layer=document.getElementById('map-labels'),m=layer.getScreenCTM();
    const labels=[...layer.querySelectorAll('g[data-map-label-id]')].map(g=>({id:g.dataset.mapLabelId,name:g.querySelector('[data-map-line=name]')?.textContent,code:g.querySelector('[data-map-line=code]')?.textContent,font:parseFloat(g.querySelector('text').getAttribute('font-size'))}));
    return {level:map.dataset.detailLevel,labels,matrixScale:m.a,legacyVisible:getComputedStyle(document.querySelector('#architecture')).display,redrawVisible:getComputedStyle(document.querySelector('#map-orientation')).display,states:[...map.querySelectorAll('.equipment')].every(g=>!!g.dataset.mapState),theme:getComputedStyle(document.getElementById('map-panel')).getPropertyValue('--map-canvas').trim()};
   });
   let s=await snapshot();assert.equal(s.level,'overview');assert.equal(s.legacyVisible,'none');assert.ok(s.states);assert.equal(s.labels.length,42,'overview labels only identification-critical stations');assert.notEqual(s.redrawVisible,'none');
   assert.ok(s.labels.every(l=>l.name&&!l.code&&l.font>0&&!/区$/.test(l.id)));assert.equal(new Set(s.labels.map(l=>l.id)).size,42);
   for(const id of ['eq-33a','eq-33b','eq-33c']){assert.equal(await page.locator('#'+id).isVisible(),false,'bench hidden by default: '+id);assert.equal(await page.locator('#'+id).getAttribute('tabindex'),'-1');}
   for(const id of ['eq-30a','eq-30b','eq-r01','eq-32']){assert.equal(await page.locator('#'+id+' [data-map-symbol]').count(),1);assert.ok(!s.labels.some(l=>l.id===id));}
   await page.locator('#search').fill('牧师凳');await page.locator('#search-results button[data-equipment-id="eq-33b"]').click();assert.equal(await page.locator('#eq-33b').isVisible(),true);await page.locator('#close-details').click();assert.equal(await page.locator('#eq-33b').isVisible(),false,'bench hidden again after details close');await page.locator('#search').fill('');await page.locator('#reset-map').click();await page.locator('#map-controls').waitFor({state:'hidden'});assert.ok(Math.abs(s.matrixScale-1)<.02);
   assert.equal(await page.locator('#map-controls').isVisible(),false);
    await page.locator('#map-filter-toggle').click();await page.locator('#map-zoom-start').click();
    for(let i=0;i<3;i++)await page.locator('#zoom-in').click();
   await page.waitForFunction(()=>document.getElementById('map').dataset.detailLevel!=='overview');
   s=await snapshot();assert.ok(s.labels.length>0&&s.labels.every(l=>l.name&&!l.code&&l.font>0));assert.ok(s.labels.some(l=>l.font>=12),'reading zoom has readable names');
   await page.locator('#search').fill('室内侧杠铃卧推架');await page.locator('#search-results button[data-equipment-id="eq-29"]').click();
   await page.waitForFunction(()=>document.querySelector('#map .is-selected')?.dataset.mapState==='selected');
   await page.waitForFunction(()=>document.querySelector('#map-labels [data-map-label-role=selected]'));
   const selected=await page.locator('#map-labels [data-map-label-role=selected] [data-map-line=name]').getAttribute('font-size');assert.ok(Number(selected)>=10);assert.equal(await page.locator('#map-labels .map-label-backdrop').count(),0);
   await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
   const beforeRestore=await page.locator('#map-world').getAttribute('transform');
   await page.locator('#easy-map-back').click();await page.locator('#view-map').click();
   await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
   assert.equal(await page.locator('#map-world').getAttribute('transform'),beforeRestore,'return to map preserves selected camera');
   await page.evaluate(()=>document.documentElement.dataset.theme='dark');
   assert.notEqual((await snapshot()).theme,s.theme);
   await page.locator('#close-details').click();
   await page.locator('#easy-map-back').click();assert.equal(await page.locator('#journal').isVisible(),true);
  }finally{await ctx.close();}
 });
 // A station with several movements records the movement the search or the history names; an unnamed default is never written.
 await checked('map search intent names the recorded movement',async()=>{
  const ctx=await context(ROOT,390,844),page=await ctx.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const el=id=>page.locator('#'+id);
  try{
   await ready(page,ROOT);await switchView(page,'map');
   // An exact movement name in the search selects that movement on a multi-movement station.
   await el('search').fill('高位下拉');await page.locator('#search-results button[data-equipment-id="eq-03"]').click();
   assert.equal(await page.locator('#details-moves button[data-move-id="preset:lat-pulldown"]').getAttribute('aria-pressed'),'true');
   assert.equal(await el('record-equipment').textContent(),'记录「高位下拉」');assert.equal(await el('record-equipment').isEnabled(),true);
   await el('record-equipment').click();await el('journal-set-form').waitFor({state:'visible'});
   assert.equal(await el('journal-entry-heading').textContent(),'高位下拉');
   await leaveEntry(page);await switchView(page,'map');
   // The station name alone is ambiguous: nothing is preselected and the action waits for a choice.
   await el('search').fill('综合训练器');await page.locator('#search-results button[data-equipment-id="eq-03"]').click();
   assert.equal(await page.locator('#details-moves button[aria-pressed="true"]').count(),0);
   assert.equal(await el('record-equipment').textContent(),'请先选择动作');assert.equal(await el('record-equipment').isDisabled(),true);
   await page.locator('#details-moves button[data-move-id="preset:seated-cable-row"]').click();
   assert.equal(await el('record-equipment').textContent(),'记录「坐姿绳索划船」');assert.equal(await el('record-equipment').isEnabled(),true);
   await el('record-equipment').click();await el('journal-set-form').waitFor({state:'visible'});
   assert.equal(await el('journal-entry-heading').textContent(),'坐姿绳索划船');
   await leaveEntry(page);await switchView(page,'map');
   // One movement on the station stays a direct action, and the action still names what it records.
   await el('search').fill('器械提踵');await page.locator('#search-results button[data-equipment-id="eq-12"]').click();
   assert.equal(await el('record-equipment').textContent(),'记录「器械提踵」');assert.equal(await el('record-equipment').isEnabled(),true);
   // Locating a recorded point from history keeps the movement whose records are on screen.
   await page.evaluate(()=>{
    const key='gym-map-training-v1',d=JSON.parse(localStorage.getItem(key));
    d.sets.push({id:'map-intent-row',profileId:'fixture-a',day:window.GymPlans.localDate(),movementId:'preset:cable-lateral-raise',movementName:'绳索侧平举',mode:'total',weight:10,reps:15,equipmentId:'eq-03',perSide:false,setType:'unknown',updatedAt:'map-intent-revision'});
    localStorage.setItem(key,JSON.stringify(d));
   });
   await page.reload();await page.waitForFunction(()=>window.EasyBoot?.readyState===true);
   await switchView(page,'data');await page.locator('#journal-open-history').click();await page.locator('#journal-history-panel').waitFor({state:'visible'});
   const group=page.locator('details[data-history-group="preset:cable-lateral-raise"]');
   if(await group.getAttribute('open')===null)await group.locator(':scope > summary').click();
   await group.locator('[data-locate-point="eq-03"]').click();await page.locator('#map-panel').waitFor({state:'visible'});
   assert.equal(await page.locator('#map .is-selected').getAttribute('id'),'eq-03');
   assert.equal(await page.locator('#details-moves button[data-move-id="preset:cable-lateral-raise"]').getAttribute('aria-pressed'),'true');
   assert.equal(await el('record-equipment').textContent(),'记录「绳索侧平举」');
   assert.deepEqual(errors,[]);
  }finally{await ctx.close();}
 });
 // Verify map/details single scroll owner, landscape split, pinned footer CTA, touch independence and unified picker.
 for(const [width,height] of [[320,568],[360,740],[740,360]]){
  await checked('map details layout & picker '+width+'x'+height,async()=>{
   const ctx=await context(ROOT,width,height),page=await ctx.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
   const el=id=>page.locator('#'+id);
   try{
    await ready(page,ROOT);
    await el('journal-open-picker').click();
    assert.deepEqual(await page.locator('#journal-picker-list .journal-picker-group h3').allTextContents(),['最近','常用动作']);
    assert.equal(await page.locator('.journal-move-practiced,.journal-move-unpracticed').count(),0);
    await el('journal-movement-search').fill('平板杠铃卧推');
    assert.deepEqual(await page.locator('#journal-picker-list .journal-picker-group h3').allTextContents(),[]);
    assert.equal(await page.locator('#journal-picker-list button[data-movement-id]').filter({hasText:'平板杠铃卧推'}).count(),1);
    await el('journal-close-picker').click();

    await switchView(page,'map');
    assert.equal(await page.locator('.details-grabber,#details-progress').count(),0);
    assert.equal(await el('map-controls').isVisible(),false,'overview has no floating zoom controls');
    const full=await page.evaluate(()=>{const stage=document.querySelector('.map-card .stage').getBoundingClientRect(),map=document.getElementById('map').getBoundingClientRect(),search=document.querySelector('.map-search').getBoundingClientRect();return {stage,map,search};});
    assert.ok(Math.abs(full.stage.height-full.map.height)<=1,'SVG fills stage');assert.ok(full.search.top>=full.stage.bottom-1,'search follows map');

    await el('search').fill('室内侧杠铃卧推架');
    await page.locator('#search-results button[data-equipment-id="eq-29"]').click();
    assert.equal(await el('details-record-context').isVisible(),false);assert.equal(await el('details-location').count(),0);
    assert.doesNotMatch(await el('details-record-context').textContent(),/测试甲/);

    await el('search').fill('综合训练器');
    await page.locator('#search-results button[data-equipment-id="eq-03"]').click();
    assert.equal(await el('details-more').evaluate(d=>d.open),false);
    await el('details-more').locator(':scope > summary').click();
    const layout=await page.evaluate(()=>{
     const stage=document.querySelector('.map-card .stage').getBoundingClientRect();
     const det=document.getElementById('details').getBoundingClientRect();
     const content=document.querySelector('#details .details-content');
     const heading=document.querySelector('#details .details-heading');
     const rec=document.getElementById('record-equipment').getBoundingClientRect();
     content.scrollTop=content.scrollHeight;
     const overflow=content.scrollHeight>content.clientHeight+1;
     const atBottom=!overflow||Math.abs(content.scrollTop-(content.scrollHeight-content.clientHeight))<=2;
     return {stage,det,rec,atBottom,overflow,contentTouch:getComputedStyle(content).touchAction,headingTouch:getComputedStyle(heading).touchAction,rootScroll:document.documentElement.scrollTop};
    });
    assert.equal(layout.atBottom,true,'details-content must scroll cleanly to bottom');
    if(width<=320||height<=500)assert.equal(layout.overflow,true,'expanded guide must scroll on compact viewports');
    assert.equal(layout.rootScroll,0);
    assert.ok(layout.contentTouch.includes('pan-y')&&layout.headingTouch.includes('pan-y'));
    assert.ok(layout.rec.height>=48&&layout.rec.top>=0&&layout.rec.bottom<=height+1,'record CTA clipped '+JSON.stringify(layout.rec));
    if(width>height&&height<=500){
     assert.ok(layout.det.left>=layout.stage.right-2&&layout.stage.height>=140&&layout.det.height>=140,'landscape must split side by side');
    }

    // Real touch drag vertically inside details-content must scroll natively and NEVER close #details.
    const cdp=await ctx.newCDPSession(page);
    let touchSeq=1;
    const touchSwipe=async(x1,y1,x2,y2,steps=8)=>{
     const id=touchSeq++;
     await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:x1,y:y1,id}]});
     await page.waitForTimeout(30);
     for(let s=1;s<=steps;s++){
      await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:Math.round(x1+(x2-x1)*s/steps),y:Math.round(y1+(y2-y1)*s/steps),id}]});
      await page.waitForTimeout(20);
     }
     await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
     await page.waitForTimeout(40);
    };
    const cBox=await page.locator('#details .details-content').boundingBox();
    const yStart=Math.round(cBox.y+Math.min(30,cBox.height*.25)), yEnd=Math.round(cBox.y+Math.min(cBox.height-15,110));
    await touchSwipe(Math.round(cBox.x+cBox.width/2),yStart,Math.round(cBox.x+cBox.width/2),yEnd);
    assert.equal(await el('details').isVisible(),true);

    // Direct entry from machine details after choosing action, then return to map.
    assert.equal(await el('record-equipment').isDisabled(),true,'a station with several movements waits for a choice');
    await page.locator('#details-moves button[data-move-id="preset:lat-pulldown"]').click();
    assert.equal(await el('record-equipment').textContent(),'记录「高位下拉」');
    await el('record-equipment').click();
    await el('journal-set-form').waitFor({state:'visible'});
    await leaveEntry(page);
    await switchView(page,'map');

    // Horizontal touch swipe on .details-heading steps to the next machine cleanly when multiple items exist.
    await el('map-filter-toggle').click();await page.locator('#category-filters button[data-category]').nth(1).click();
    assert.equal(await el('search-results').isVisible(),false);await el('map-filter-list').click();
    await page.locator('#search-results button[data-equipment-id]').first().click();
    await el('details-next').waitFor({state:'visible'});
    assert.equal(await el('details-next').isEnabled(),true);
    const beforeId=await page.locator('#map .is-selected').getAttribute('id');
    const hBox=await page.locator('#details .details-heading > div').boundingBox();
    const hY=Math.round(hBox.y+Math.min(20,hBox.height/2));
    await page.evaluate(()=>{
     window.__epSwipeLog=[];
     const h=document.querySelector('#details .details-heading');
     for(const ev of ['pointerdown','pointermove','pointerup','pointercancel','lostpointercapture','touchstart','touchmove','touchend','touchcancel']){
      h.addEventListener(ev,e=>window.__epSwipeLog.push({t:ev,pt:e.pointerType||'',p:e.isPrimary,id:e.pointerId||0,x:Math.round(e.clientX||e.touches?.[0]?.clientX||0),y:Math.round(e.clientY||e.touches?.[0]?.clientY||0),tgt:e.target.id||e.target.className}),true);
     }
    });
    await touchSwipe(Math.round(hBox.x+hBox.width-12),hY,Math.round(hBox.x+12),hY);
    const afterId=await page.locator('#map .is-selected').getAttribute('id');
    if(afterId===beforeId){
     const dbg=await page.evaluate(()=>({before:document.querySelector('#map .is-selected')?.id,nextDisabled:document.getElementById('details-next')?.disabled,log:window.__epSwipeLog}));
     assert.notEqual(afterId,beforeId,'horizontal touch swipe on heading did not step: '+JSON.stringify(dbg));
    }
    assert.equal(errors.length,0);
   }finally{await ctx.close();}
  });
 }
 await checked('OS dark with explicit light keeps dark text & reset template closes editor cleanly',async()=>{
  const ctx=await context(ROOT,390,844),page=await ctx.newPage();page.setDefaultTimeout(10000);const errors=[];page.on('pageerror',e=>errors.push(e.message));
  try{
   await page.emulateMedia({colorScheme:'dark'});
   await ready(page,ROOT);
   await page.evaluate(()=>{document.documentElement.dataset.theme='light';localStorage.setItem('easy-pro-theme','light');});
   await switchView(page,'plan');
   await page.locator('#plan-edit-day').click();
   const editor=page.locator('#plan-editor');await editor.waitFor({state:'visible'});
   const safetyRatio=await page.evaluate(()=>{
    const d=document.getElementById('plan-insight');if(!d)return 99;
    const prev=d.hidden;d.hidden=false;d.open=true;
    const note=document.querySelector('.plan-safety-note'),editor=document.getElementById('plan-editor');
    const parseRgb=s=>{const m=s.match(/\d+/g).slice(0,3).map(Number);const c=m.map(v=>{const x=v/255;return x<=0.04045?x/12.92:((x+0.055)/1.055)**2.4;});return 0.2126*c[0]+0.7152*c[1]+0.0722*c[2];};
    const fg=parseRgb(getComputedStyle(note).color),bg=parseRgb(getComputedStyle(editor).backgroundColor);
    d.hidden=prev;
    return (Math.max(fg,bg)+0.05)/(Math.min(fg,bg)+0.05);
   });
   assert.ok(safetyRatio>=4.5,'plan safety note light-on-light contrast leak: '+safetyRatio);
   await page.locator('#plan-edit-title').fill('自定义测试日');
   await page.locator('#plan-save-day').click();
   await page.waitForFunction(()=>!document.getElementById('plan-editor').open);
   await page.locator('#plan-edit-day').click();
   await editor.waitFor({state:'visible'});
   await page.locator('#plan-reset-template').locator('xpath=ancestor::details[1]/summary').click();
   await page.locator('#plan-reset-template').click();
   await page.locator('.ep-question-dialog[open] .journal-primary').click();
   await page.waitForFunction(()=>!document.getElementById('plan-editor').open);
   await page.locator('#plan-edit-day').click();
   await editor.waitFor({state:'visible'});
   await page.locator('#plan-save-day').click();
   await page.waitForFunction(()=>!document.getElementById('plan-editor').open);
   assert.equal(errors.length,0);
  }finally{await ctx.close();}
 });
 if(!focus&&process.env.EP_BASELINE_DIST){
  await serve(process.env.EP_BASELINE_DIST,8766);
  const before=await context(BASE,390,844);const page=await before.newPage();await ready(page,BASE);
  for(const theme of ['light','dark']){
   await page.evaluate(theme=>{document.documentElement.dataset.theme=theme},theme);
   for(const view of views.filter(view=>view!=='recovery')){await switchView(page,view);await page.screenshot({path:OUT+'/before-'+theme+'-'+view+'.png'});}
   await openSettings(page);
   await page.screenshot({path:OUT+'/before-'+theme+'-settings.png'});
   await page.locator('#easy-close-settings').click();
  }
  await before.close();log('Baseline comparison screenshots captured (synthetic fixture).');
 }
 assert.ok(executed.length>0,'No selected browser checks executed');
 assert.deepEqual(failures,[],failures.join('\n'));
 await writeFile(OUT+'/results.json',JSON.stringify({status:'passed',mode:focus?'focused':'full',groups:focus?[...focus]:null,executed,skipped,checks,failures},null,2)+'\n');
}catch(error){await writeFile(OUT+'/results.json',JSON.stringify({status:'failed',mode:focus?'focused':'full',groups:focus?[...focus]:null,executed,skipped,checks,failures,error:String(error)},null,2)+'\n');throw error;}
finally{await browser?.close();for(const p of servers)p.kill();}
