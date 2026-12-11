// Bottom navigation contract against the real built page.
// Locks the confirmed final navigation (恢复 → 训练 → 数据) and the rendered
// rules that the legacy navigation styles used to break.
//
// Run with Playwright installed:
//   node tests/isolated/nav-contract.browser.mjs
import {chromium} from 'playwright';
import {spawn} from 'node:child_process';

const PORT=8798;
const ORIGIN=`http://127.0.0.1:${PORT}`;
const server=spawn('python3',['-m','http.server',String(PORT),'--bind','127.0.0.1','--directory','dist'],{stdio:'ignore'});
const browser=await chromium.launch({headless:true});
let failed=0;
const check=(name,ok,detail='')=>{console.log((ok?'PASS  ':'FAIL  ')+name+(ok?'':' :: '+detail));if(!ok)failed++;};

const snapshot=page=>page.evaluate(()=>{
  const bar=document.querySelector('.app > .view-switch');
  const cs=el=>getComputedStyle(el);
  const pick=(el,props)=>Object.fromEntries(props.map(p=>[p,cs(el).getPropertyValue(p)]));
  const buttons=[...bar.querySelectorAll('button')].map(b=>{
    const icon=b.querySelector('.ep-icon');
    const rect=b.getBoundingClientRect();
    return {
      id:b.id,label:b.textContent.trim(),pressed:b.getAttribute('aria-pressed'),
      style:pick(b,['background-color','box-shadow','border-top-width','border-radius','color','font-size','font-weight','line-height','transform','min-height']),
      icon:icon?pick(icon,['width','height']):null,
      rect:{x:Math.round(rect.x),y:Math.round(rect.y),w:Math.round(rect.width),h:Math.round(rect.height)},
    };
  });
  const barRect=bar.getBoundingClientRect();
  const scroller=document.querySelector('.journal-scroll')??document.querySelector('.main');
  const scrollRect=scroller?scroller.getBoundingClientRect():null;
  return {
    bar:pick(bar,['display','grid-template-columns','gap','background-color','backdrop-filter','-webkit-backdrop-filter','box-shadow','border-top-width','padding-bottom','position']),
    barRect:{top:Math.round(barRect.top),bottom:Math.round(barRect.bottom)},
    viewport:window.innerHeight,
    scrollBottom:scrollRect?Math.round(scrollRect.bottom):null,
    buttons,
  };
});

try{
  for(let i=0;i<40;i++){try{if((await fetch(ORIGIN+'/')).ok)break;}catch{}await new Promise(r=>setTimeout(r,200));}

  for(const [width,height] of [[320,568],[360,740],[390,844],[430,932],[844,390]]){
    for(const theme of ['light','dark']){
      const context=await browser.newContext({viewport:{width,height},serviceWorkers:'block'});
      // No browser test may reach the live data service: only the fixture origin continues.
      await context.route('**/*',route=>{const url=new URL(route.request().url());if(url.origin===ORIGIN)return route.continue();return route.abort();});
      await context.addInitScript(t=>{localStorage.setItem('easy-pro-theme',t);localStorage.setItem('easy-pro-account-local-mode','1');},theme);
      const page=await context.newPage();
      await page.goto(ORIGIN+'/');
      await page.locator('#view-journal').waitFor({state:'visible',timeout:15000});
      await page.evaluate(t=>document.documentElement.setAttribute('data-theme',t),theme);
      const tag=`${width}x${height} ${theme}`;
      const states={};
      for(const id of ['view-recovery','view-journal','view-data']){
        await page.locator('#'+id).click();
        await page.waitForTimeout(250);
        states[id]=await snapshot(page);
      }
      const first=states['view-recovery'];
      check(`${tag}: exactly three entries in the confirmed order`,
        first.buttons.length===3&&first.buttons.map(b=>b.label).join('>')==='恢复>训练>数据',
        JSON.stringify(first.buttons.map(b=>b.label)));
      check(`${tag}: the bar renders three equal columns`,
        first.bar['grid-template-columns'].split(' ').length===3,first.bar['grid-template-columns']);
      check(`${tag}: the bar is opaque and has no blur`,
        !first.bar['background-color'].includes('/')&&!first.bar['backdrop-filter'].includes('blur')&&!first.bar['-webkit-backdrop-filter'].includes('blur'),
        JSON.stringify(first.bar));
      check(`${tag}: the bar sits on the viewport bottom without covering the scroller`,
        first.barRect.bottom===first.viewport&&(first.scrollBottom===null||first.scrollBottom<=first.barRect.top+1),
        JSON.stringify({bar:first.barRect,scrollBottom:first.scrollBottom,viewport:first.viewport}));
      for(const [id,state] of Object.entries(states)){
        const pressed=state.buttons.find(b=>b.pressed==='true');
        const others=state.buttons.filter(b=>b.pressed!=='true');
        check(`${tag} ${id}: exactly one entry is selected`,Boolean(pressed)&&others.length===2&&pressed.id===id,
          JSON.stringify(state.buttons.map(b=>[b.id,b.pressed])));
        check(`${tag} ${id}: selection uses colour and weight only`,
          pressed&&others.every(o=>
            o.style['background-color']==='rgba(0, 0, 0, 0)'&&pressed.style['background-color']==='rgba(0, 0, 0, 0)'&&
            o.style['box-shadow']==='none'&&pressed.style['box-shadow']==='none'&&
            o.style['border-top-width']==='0px'&&pressed.style['border-top-width']==='0px'&&
            o.style.transform==='none'&&pressed.style.transform==='none'&&
            o.style['font-size']===pressed.style['font-size']&&o.style['line-height']===pressed.style['line-height']&&
            o.style['min-height']===pressed.style['min-height']&&
            o.style.color!==pressed.style.color&&o.style['font-weight']!==pressed.style['font-weight']),
          JSON.stringify(state.buttons.map(b=>[b.id,b.style['background-color'],b.style['box-shadow'],b.style.color,b.style['font-weight'],b.style.transform])));
        check(`${tag} ${id}: icons keep one size in every state`,
          state.buttons.every(b=>b.icon&&b.icon.width==='24px'&&b.icon.height==='24px'),
          JSON.stringify(state.buttons.map(b=>b.icon)));
      }
      const baseline=states['view-recovery'].buttons.map(b=>b.rect);
      check(`${tag}: switching pages does not move or resize the entries`,
        Object.values(states).every(s=>JSON.stringify(s.buttons.map(b=>b.rect))===JSON.stringify(baseline)),
        JSON.stringify(Object.values(states).map(s=>s.buttons.map(b=>b.rect))));
      await context.close();
    }
  }

  // The system theme follows the OS scheme; the legacy selectors used to win there.
  for(const scheme of ['light','dark']){
    const context=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block',colorScheme:scheme});
    await context.route('**/*',route=>{const url=new URL(route.request().url());if(url.origin===ORIGIN)return route.continue();return route.abort();});
    await context.addInitScript(()=>{localStorage.setItem('easy-pro-theme','system');localStorage.setItem('easy-pro-account-local-mode','1');});
    const page=await context.newPage();
    await page.goto(ORIGIN+'/');
    await page.locator('#view-journal').waitFor({state:'visible',timeout:15000});
    await page.locator('#view-recovery').click();
    await page.waitForTimeout(250);
    const state=await snapshot(page);
    const pressed=state.buttons.find(b=>b.pressed==='true');
    const others=state.buttons.filter(b=>b.pressed!=='true');
    check(`system ${scheme}: the selected entry keeps its own colour`,
      pressed&&others.length===2&&others.every(o=>o.style.color!==pressed.style.color),
      JSON.stringify(state.buttons.map(b=>[b.id,b.style.color])));
    check(`system ${scheme}: the bar keeps the design-system surface`,
      !state.bar['background-color'].includes('/')&&!state.bar['backdrop-filter'].includes('blur'),JSON.stringify(state.bar));
    await context.close();
  }
}catch(error){
  failed++;
  console.log('FAIL  suite aborted :: '+(error?.stack||error));
}finally{
  await browser.close();
  server.kill();
}
console.log(failed?`${failed} navigation contract check(s) failed`:'all navigation contract checks passed');
process.exit(failed?1:0);
