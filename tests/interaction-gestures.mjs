// Global interaction regression: real touch gestures through the browser input pipeline (never click()).
// Covers the continuous page sequence, week-plan date paging, gesture ownership, cancel/cleanup,
// the person menu and the page hierarchy used by back navigation.
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdir} from 'node:fs/promises';

const PORT=8767, ORIGIN=`http://127.0.0.1:${PORT}`;
const server=spawn('python3',['-m','http.server',String(PORT),'--bind','127.0.0.1','--directory','dist'],{stdio:'ignore'});
let browser;
try{
  for(let i=0;i<40;i++){try{if((await fetch(ORIGIN+'/')).ok)break;}catch{}await new Promise(r=>setTimeout(r,200));}
  browser=await chromium.launch({headless:true});
  const context=await browser.newContext({viewport:{width:390,height:800},isMobile:true,deviceScaleFactor:2,hasTouch:true,serviceWorkers:'block'});
  // Never reach the live data service; only the fixture origin is served.
  await context.route('**/*',route=>{
    const url=new URL(route.request().url());
    if(url.origin===ORIGIN)return route.continue();
    if(url.pathname.endsWith('/rpc/gym_pull'))return route.fulfill({json:{items:[],server_seq:0}});
    if(url.pathname.endsWith('/rpc/gym_push'))return route.fulfill({json:{ok:true}});
    return route.abort();
  });
  await context.addInitScript(()=>{
    if(localStorage.getItem('gym-map-training-v1'))return;
    localStorage.setItem('gym-map-training-v1',JSON.stringify({profiles:[{id:'self',name:'我'},{id:'fixture-a',name:'何',planTemplate:'he'},{id:'fixture-b',name:'玉',planTemplate:'yu'}],movements:[],sets:[{id:'set-1',profileId:'fixture-a',day:new Date().toISOString().slice(0,10),movementId:'preset:bench-press',movementName:'平板杠铃卧推',mode:'total',weight:60,reps:10,updatedAt:'u1'}],activities:[],sports:[],bodyStats:[],plans:[],correctionBackups:[]}));
    localStorage.setItem('gym-map-selected-trainee','fixture-a');
    localStorage.setItem('gym-map-sync-connected-v1','1');
    localStorage.setItem('gym-map-measurements-migrated-v1','1');
    // This device already chose local mode, so the first-launch login page stays out of the way.
    localStorage.setItem('easy-pro-account-local-mode','1');
  });
  const page=await context.newPage();
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const cdp=await context.newCDPSession(page);
  await page.goto(ORIGIN+'/?epaccount=0');
  await page.locator('#view-journal').waitFor({state:'visible'});

  const pane=()=>page.evaluate(()=>window.GymJournal.navigationState().pane);
  const weekday=()=>page.evaluate(()=>Number(document.querySelector('#plan-week-strip [aria-selected="true"]')?.dataset.weekday||0));
  const centre=async selector=>{const box=await page.locator(selector).first().boundingBox();assert.ok(box,selector+' must be visible');return {x:box.x+box.width/2,y:box.y+box.height/2};};
  // A real point inside the page content that no local gesture owner and no navigation bar covers.
  const neutralPoint=async()=>{
    const point=await page.evaluate(()=>{
      const root=document.querySelector('.main'),box=root.getBoundingClientRect();
      const owned='input,textarea,select,[contenteditable="true"],#map,.journal-calendar,.journal-history-day,.journal-card-head,.health-date-line,.journal-trend-content,.measure-chart,.plan-day-card,.view-switch,.easy-training-tabs,.easy-header-actions';
      for(let y=box.top+48;y<box.bottom-48;y+=24){
        for(const x of [box.left+box.width*0.5,box.left+box.width*0.3,box.left+box.width*0.7]){
          const el=document.elementFromPoint(x,y);
          if(el&&el.closest('.main')&&!el.closest(owned))return {x,y};
        }
      }
      return null;
    });
    assert.ok(point,'a neutral content point must exist');
    return point;
  };
  // Real touch input: touchStart → touchMove… → touchEnd, exactly what a finger produces.
  async function swipe(from,{dx=0,dy=0,steps=10,cancel=false,mid=null}={}){
    await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:from.x,y:from.y,id:1}]});
    for(let i=1;i<=steps;i++){
      await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:from.x+dx*i/steps,y:from.y+dy*i/steps,id:1}]});
      if(mid&&i===Math.floor(steps/2))await mid();
      await page.waitForTimeout(8);
    }
    await cdp.send('Input.dispatchTouchEvent',{type:cancel?'touchCancel':'touchEnd',touchPoints:[]});
    await page.waitForTimeout(220);
  }
  const settle=async expected=>{await page.waitForFunction(p=>window.GymJournal.navigationState().pane===p,expected,{timeout:5000});};
  const go=async target=>{await page.locator(target).click();await settle(target==='#view-recovery'?'recovery':target==='#view-plan'?'plan':target==='#view-data'?'data':'log');};

  // 1. Continuous sequence 身体 ↔ 今日训练 ↔ 周计划 ↔ 数据 with real swipes.
  assert.equal(await pane(),'log');
  await swipe(await neutralPoint(),{dx:-220});await settle('plan');
  // The week-plan card owns its own dates, so the wide header area switches pages.
  await swipe(await centre('#easy-page-title'),{dx:-220});await settle('data');
  await swipe(await neutralPoint(),{dx:-220});assert.equal(await pane(),'data','the last page has no further page to the right');
  await swipe(await centre('#easy-page-title'),{dx:220});await settle('plan');
  await swipe(await centre('#easy-page-title'),{dx:220});await settle('log');
  await swipe(await neutralPoint(),{dx:220});await settle('recovery');
  await swipe(await centre('#easy-page-title'),{dx:220});assert.equal(await pane(),'recovery','the first page has no further page to the left');
  // 2. An ordinary card or row button participates in the page gesture.
  await go('#view-journal');
  const cardPoint=await page.evaluate(()=>{
    const owned='input,textarea,select,[contenteditable="true"],#map,.journal-calendar,.journal-history-day,.journal-card-head,.health-date-line,.journal-trend-content,.measure-chart,.plan-day-card,.view-switch,.easy-training-tabs,.easy-header-actions';
    for(const el of document.querySelectorAll('.journal-scroll button,.journal-scroll .plan-banner,.journal-scroll .journal-card')){
      const r=el.getBoundingClientRect();
      if(!r.width||!r.height||r.top<0||r.bottom>innerHeight)continue;
      const x=r.left+r.width/2,y=r.top+r.height/2,top=document.elementFromPoint(x,y);
      if(top&&top.closest('.main')&&!top.closest(owned))return {x,y,cls:el.className||el.tagName};
    }
    return null;
  });
  assert.ok(cardPoint,'a visible ordinary card or row must exist on the training page');
  await swipe(cardPoint,{dx:-220});await settle('plan');
  // 3. Week plan: strip, body and move list page dates; the boundary only bounces.
  await go('#view-plan');
  const start=await weekday();
  await swipe(await centre('#plan-week-strip'),{dx:-160});
  assert.equal(await weekday(),Math.min(7,start+1),'the weekday strip pages dates');
  await swipe(await centre('#plan-day-body'),{dx:-160});
  assert.equal(await weekday(),Math.min(7,start+2),'the plan body pages dates');
  // A rest day has no move list, so page back to a planned day before testing the move list itself.
  for(let guard=0;guard<6&&!(await page.locator('.plan-move-item').count());guard++)await swipe(await centre('#plan-day-body'),{dx:160});
  assert.ok(await page.locator('.plan-move-item').count()>0,'a planned day with moves must exist');
  const withMoves=await weekday();
  await swipe(await centre('.plan-move-item'),{dx:160});
  assert.equal(await weekday(),Math.max(1,withMoves-1),'the move list pages dates');
  await page.locator('#plan-week-strip [data-weekday="1"]').click();
  await swipe(await centre('#plan-day-body'),{dx:200});
  assert.equal(await pane(),'plan','the day card owns its gesture at the boundary');
  assert.equal(await weekday(),1);
  await swipe(await centre('#easy-page-title'),{dx:200});await settle('log');
  // 4. Vertical scrolling never navigates, and a cancelled gesture changes nothing.
  await go('#view-data');
  const before=await page.evaluate(()=>document.querySelector('.journal-scroll').scrollTop);
  await swipe(await neutralPoint(),{dx:-20,dy:260});
  assert.equal(await pane(),'data','a vertical gesture must not switch pages');
  assert.ok(await page.evaluate(()=>document.querySelector('.journal-scroll').scrollTop)>=before,'vertical scrolling still works');
  await swipe(await neutralPoint(),{dx:-240,cancel:true});
  assert.equal(await pane(),'data','a cancelled gesture must not switch pages');
  // 5. Consecutive gestures each perform exactly one action.
  await go('#view-journal');
  await swipe(await neutralPoint(),{dx:-220});
  await swipe(await centre('#easy-page-title'),{dx:-220});
  await settle('data');
  // 6. An open dialog and a focused input own the interaction.
  await go('#view-journal');
  const dialogPoint=await neutralPoint();
  await page.locator('#easy-open-settings').click();
  await page.locator('#easy-settings-dialog').waitFor({state:'visible'});
  await swipe(dialogPoint,{dx:-220});
  assert.equal(await pane(),'log','an open dialog blocks page gestures');
  await page.locator('#easy-close-settings').click();
  await page.locator('#journal-open-picker').click();
  await page.locator('#journal-movement-search').fill('卧推');
  await swipe(await centre('#journal-movement-search'),{dx:-220});
  assert.equal(await pane(),'log','an input owns its own gesture');
  await page.locator('#journal-close-picker').click();
  // 7. Page hierarchy: back returns details to 数据, the plan to 今日训练, and roots only exit.
  await go('#view-plan');
  assert.equal(await page.evaluate(()=>window.EasyProBack()),true);
  assert.equal(await pane(),'log','back from the week plan returns to today');
  await go('#view-data');
  await page.locator('#view-data').click();
  await page.evaluate(()=>window.GymJournal.openPane('history'));
  await page.waitForFunction(()=>window.GymJournal.navigationState().pane==='history');
  assert.equal(await page.evaluate(()=>window.EasyProBack()),true);
  assert.equal(await pane(),'data','back from training history returns to 数据');
  await go('#view-recovery');
  assert.equal(await page.evaluate(()=>window.EasyProBack()),true,'身体 is a first-level page and only asks to exit');
  assert.equal(await pane(),'recovery','back must not move 身体 under 数据');
  // The map returns to the training context it was opened from.
  await go('#view-journal');
  await page.locator('#view-map').click();
  await page.waitForFunction(()=>document.getElementById('journal').hidden===true);
  assert.equal(await page.evaluate(()=>window.EasyProBack()),true);
  assert.equal(await page.evaluate(()=>document.getElementById('journal').hidden),false,'back returns from the map to the training page');
  assert.equal(await pane(),'log');
  // A gesture interrupted by a hidden page is cancelled, never applied late.
  const hiddenPoint=await neutralPoint();
  await swipe(hiddenPoint,{dx:-240,mid:async()=>{await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,get:()=>true});document.dispatchEvent(new Event('visibilitychange'));});}});
  assert.equal(await pane(),'log','a gesture cancelled by a hidden page must not switch pages');
  await page.evaluate(()=>{delete document.hidden;document.dispatchEvent(new Event('visibilitychange'));});
  // 8. Person menu: one list, circular avatars, a check mark, safe switching and no forced navigation.
  await go('#view-journal');
  await page.locator('#easy-person-avatar').click();
  const dialog=page.locator('#journal-person-switcher');
  await dialog.waitFor({state:'visible'});
  assert.equal(await dialog.locator('h2').textContent(),'切换训练人');
  const rows=dialog.locator('.ep-person-row');
  // The legacy placeholder profile has no history, so the menu lists the two real trainees.
  assert.equal(await rows.count(),2);
  assert.deepEqual(await rows.locator('.ep-person-name').allTextContents(),['何','玉']);
  assert.equal(await rows.first().locator('.ep-profile-avatar').count(),1);
  assert.equal(await dialog.locator('.ep-person-row[aria-pressed="true"] .ep-icon[data-ep-icon="check"]').count(),1);
  assert.equal(await dialog.locator('[data-manage-people]').textContent(),'管理训练人');
  await mkdir('test-artifacts/interaction',{recursive:true});
  await page.waitForTimeout(1900);
  await page.screenshot({path:'test-artifacts/interaction/person-menu-light-390.png'});
  await dialog.locator('.ep-person-row[aria-pressed="true"]').click();
  assert.equal(await dialog.isVisible(),false,'choosing the current person closes the menu');
  assert.equal(await page.evaluate(()=>window.GymJournal.navigationState().profileId),'fixture-a');
  await page.locator('#easy-person-avatar').click();
  await dialog.locator('.ep-person-row[data-choose-person="fixture-b"]').click();
  assert.equal(await dialog.isVisible(),false,'choosing another person closes the menu');
  assert.equal(await page.evaluate(()=>window.GymJournal.navigationState().profileId),'fixture-b');
  assert.equal(await pane(),'log','switching a person keeps the current page');
  assert.equal(await page.locator('#easy-person-avatar').getAttribute('aria-label'),'当前训练人 玉，点击切换训练人');
  // 9. Widths and themes for the person menu and the primary pages.
  for(const width of [320,360,390,430]){
    for(const theme of ['light','dark']){
      await page.setViewportSize({width,height:800});
      await page.evaluate(t=>{document.documentElement.dataset.theme=t;},theme);
      await page.locator('#easy-person-avatar').click();
      await dialog.waitFor({state:'visible'});
      await page.screenshot({path:`test-artifacts/interaction/person-menu-${theme}-${width}.png`});
      await dialog.locator('[data-close-people]').click();
    }
  }
  await page.evaluate(()=>{document.documentElement.dataset.theme='light';});
  await page.setViewportSize({width:390,height:800});
  for(const [id,name] of [['#view-recovery','recovery'],['#view-journal','log'],['#view-plan','plan'],['#view-data','data']]){
    await go(id);
    await page.screenshot({path:`test-artifacts/interaction/page-${name}-390.png`});
  }
  // 8. The visible surface is the one that moves, and a committed swipe is one continuous movement.
  const surfaces=()=>page.evaluate(()=>{
    window.__anims=[];
    if(window.__spy)return;
    window.__spy=true;
    const original=Element.prototype.animate;
    Element.prototype.animate=function(frames,options){
      if(this.id==='journal'||this.id==='easy-recovery-dialog')
        window.__anims.push({target:this.id,from:frames?.[0]?.transform??'',to:frames?.at?.(-1)?.transform??'',ms:options?.duration??0});
      return original.call(this,frames,options);
    };
  });
  await surfaces();
  await go('#view-recovery');
  await page.evaluate(()=>{window.__anims=[];});
  let during=null;
  await swipe(await neutralPoint(),{dx:-220,mid:async()=>{during=await page.evaluate(()=>({recovery:document.getElementById('easy-recovery-dialog').style.transform,journal:document.getElementById('journal').style.transform}));}});
  assert.ok(during?.recovery?.includes('translateX'),'the recovery page must follow the finger: '+JSON.stringify(during));
  assert.equal(during.journal,'','the hidden journal must not move while the recovery page is visible');
  await settle('log');
  const recoverySwipe=await page.evaluate(()=>window.__anims);
  assert.equal(recoverySwipe.length,2,'a committed swipe animates the outgoing and the incoming page once each: '+JSON.stringify(recoverySwipe));
  assert.equal(recoverySwipe[0].target,'easy-recovery-dialog','the recovery page leaves first');
  assert.ok(recoverySwipe[0].to.includes('translateX(-'),'the outgoing page continues to the left');
  assert.equal(recoverySwipe[1].target,'journal','the training page arrives second');
  assert.ok(recoverySwipe[1].from.includes('translateX('),'the incoming page arrives from the right');
  assert.ok(recoverySwipe[1].ms>0&&recoverySwipe[0].ms>0,'both phases carry a real duration');

  await page.evaluate(()=>{window.__anims=[];});
  await swipe(await neutralPoint(),{dx:-240,cancel:true});
  assert.equal(await pane(),'log','a cancelled swipe keeps the page');
  assert.deepEqual(await page.evaluate(()=>window.__anims),[],'a cancelled swipe animates nothing');

  await page.evaluate(()=>{window.__anims=[];});
  await go('#view-data');
  const tap=await page.evaluate(()=>window.__anims);
  assert.equal(tap.length,1,'a tap animates the page once: '+JSON.stringify(tap));
  await page.evaluate(()=>{window.__anims=[];});
  await go('#view-journal');
  assert.equal(await page.evaluate(()=>window.__anims.length),1,'the tap back animates once as well');

  assert.deepEqual(errors,[],'no script error during the interaction run');
  console.log('Interaction regression passed: continuous swipe sequence, plan date paging, gesture ownership, cancel, back hierarchy, person menu and continuous swipe transitions.');
}finally{
  await browser?.close();
  server.kill();
}
