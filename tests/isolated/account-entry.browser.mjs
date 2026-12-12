// Real browser verification of the formal account entry in the actual built page.
import {chromium} from 'playwright';
import {spawn} from 'node:child_process';
const PORT=8791;
const server=spawn('python3',['-m','http.server',String(PORT),'--bind','127.0.0.1','--directory','dist'],{stdio:'ignore'});
const browser=await chromium.launch({headless:true});
let failed=0;
const check=(name,ok,detail='')=>{console.log((ok?'PASS  ':'FAIL  ')+name+(ok?'':' :: '+detail));if(!ok)failed++;};
try{
  for(let i=0;i<40;i++){try{if((await fetch(`http://127.0.0.1:${PORT}/`)).ok)break;}catch{}await new Promise(r=>setTimeout(r,200));}
  const routeFixture=route=>{
    const url=new URL(route.request().url());
    if(url.origin===`http://127.0.0.1:${PORT}`)return route.continue();
    if(url.pathname.includes('/functions/v1/easy-phone-auth'))return route.fulfill({json:{ok:true,email:'p0@phone.easypro.local'}});
    if(url.pathname.includes('/auth/v1/token'))return route.fulfill({status:400,json:{error:'invalid_grant',error_description:'Invalid login credentials'}});
    if(url.pathname.includes('/rest/v1/rpc/'))return route.fulfill({status:401,json:{message:'no session'}});
    return route.abort();
  };
  const context=await browser.newContext({viewport:{width:390,height:844}});
  await context.route('**/*',routeFixture);
  // The flag-off device keeps its own storage so its remembered choice cannot leak into the flag-on run.
  const offContext=await browser.newContext({viewport:{width:390,height:844}});
  await offContext.route('**/*',routeFixture);

  const off=await offContext.newPage();
  const offErrors=[];off.on('pageerror',e=>offErrors.push(e.message));
  // An explicit opt-out is a deliberate device choice: no sign-in page, no account card.
  await off.goto(`http://127.0.0.1:${PORT}/?epaccount=0`);
  await off.locator('#view-journal').waitFor({state:'visible',timeout:15000});
  await off.waitForTimeout(400);
  check('flag off: an opted-out device is never forced into the sign-in page',await off.locator('#easy-login-dialog').evaluate(d=>d.open)===false);
  check('flag off: the app works in local mode and mounts no account card',await off.locator('#easy-account-card').count()===0&&await off.locator('#view-journal').isVisible());
  const offScope=await off.evaluate(()=>({phase:window.EasyAccountScope?.phase,key:window.EasyAccountScope?.key('gym-map-training-v1')}));
  check('flag off: business keys stay on their historical names',offScope.phase==='local'&&offScope.key==='gym-map-training-v1',JSON.stringify(offScope));
  await off.locator('#easy-open-settings').click();
  await off.locator('#easy-settings-dialog').waitFor({state:'visible',timeout:15000});
  await off.locator('#easy-settings-scroll [data-settings-open="account"]').click();
  await off.locator('#easy-settings-page-account').waitFor({state:'visible',timeout:15000});
  check('flag off: settings offers to enable accounts again',await off.locator('#easy-account-mode-toggle').isVisible());
  check('flag off: no page errors',offErrors.length===0,offErrors.join(' | '));
  await offContext.close();

  const on=await context.newPage();
  const onErrors=[];on.on('pageerror',e=>onErrors.push(e.message));
  await on.goto(`http://127.0.0.1:${PORT}/?epaccount=1`);
  await on.locator('#view-journal').waitFor({state:'visible',timeout:15000});
  // An anonymous visitor with an enabled flag gets the standalone page, not a settings form.
  await on.locator('#easy-login-dialog').waitFor({state:'visible',timeout:15000});
  check('flag on: the standalone sign-in page opens before authentication',await on.locator('#easy-login-dialog').evaluate(d=>d.open));
  check('flag on: the account card is mounted for settings',await on.locator('#easy-account-card').count()===1);
  const brand=await on.evaluate(()=>({
    logo:!!document.querySelector('#easy-login-dialog .easy-login-logo')?.getBoundingClientRect().width,
    title:document.getElementById('easy-login-title')?.textContent.trim(),
    tagline:!!document.querySelector('.easy-login-tagline')?.textContent.trim(),
    local:!!document.getElementById('easy-login-local')?.getBoundingClientRect().height,
  }));
  check('flag on: brand mark, name, one-line promise and local entry are present',brand.logo&&brand.title==='Easy Pro'&&brand.tagline&&brand.local,JSON.stringify(brand));
  const loginGeometry=await on.locator('#easy-login-form').evaluate(form=>{
    const phone=form.querySelector('#easy-login-phone').getBoundingClientRect();
    const password=form.querySelector('input[type=password]').getBoundingClientRect();
    const submit=form.querySelector('.easy-login-submit').getBoundingClientRect();
    const bounds=form.getBoundingClientRect();
    return {stacked:phone.bottom<=password.top&&password.bottom<=submit.top,fullWidth:Math.abs(phone.width-password.width)<1&&Math.abs(password.width-submit.width)<1&&phone.left>=bounds.left-1&&submit.right<=bounds.right+1,minTarget:submit.height>=44};
  });
  check('flag on: phone, password and action are full-width, stacked and touch-sized',Object.values(loginGeometry).every(Boolean),JSON.stringify(loginGeometry));

  // Password reveal toggles the native input type without losing the value.
  await on.locator('#easy-login-password').fill('reveal-me-please');
  await on.locator('#easy-login-reveal').click();
  const revealed=await on.evaluate(()=>({type:document.getElementById('easy-login-password').type,value:document.getElementById('easy-login-password').value,pressed:document.getElementById('easy-login-reveal').getAttribute('aria-pressed')}));
  check('flag on: password reveal switches to text and keeps the value',revealed.type==='text'&&revealed.value==='reveal-me-please'&&revealed.pressed==='true',JSON.stringify(revealed));
  await on.locator('#easy-login-reveal').click();
  check('flag on: password reveal switches back to hidden',await on.locator('#easy-login-password').evaluate(el=>el.type)==='password');

  // A wrong password keeps the phone number and never claims a network failure.
  await on.locator('#easy-login-phone').fill('13800138000');
  await on.locator('#easy-login-password').fill('a-wrong-password');
  await on.locator('#easy-login-submit').click();
  await on.waitForFunction(()=>document.getElementById('easy-login-status').textContent.length>0,{timeout:15000});
  const failure=await on.evaluate(()=>({status:document.getElementById('easy-login-status').textContent,state:document.getElementById('easy-login-status').dataset.state,phone:document.getElementById('easy-login-phone').value,open:document.getElementById('easy-login-dialog').open,submit:document.getElementById('easy-login-submit').disabled}));
  check('wrong credentials show one short message and keep the account number',/账号或密码不正确/.test(failure.status)&&failure.state==='error'&&failure.phone==='13800138000'&&failure.open&&!failure.submit,JSON.stringify(failure));
  check('flag on: no session means no account data is exposed',await on.getByRole('button',{name:'退出登录',exact:true}).isVisible()===false);

  // Local mode is a real, remembered choice.
  await on.locator('#easy-login-local').click();
  await on.locator('#easy-login-dialog').waitFor({state:'hidden',timeout:15000});
  check('local entry closes the page and keeps the app usable',await on.locator('#view-journal').isVisible());
  const localScope=await on.evaluate(()=>({phase:window.EasyAccountScope?.phase,locked:window.EasyAccountScope?.locked,account:window.EasyAccountScope?.account,key:window.EasyAccountScope?.key('gym-map-training-v1')}));
  check('local mode keeps the legacy keys readable instead of an empty locked app',localScope.phase==='local'&&!localScope.locked&&!localScope.account&&localScope.key==='gym-map-training-v1',JSON.stringify(localScope));
  check('local mode is remembered on this device',await on.evaluate(()=>localStorage.getItem('easy-pro-account-local-mode'))==='1');

  await on.reload();
  await on.locator('#view-journal').waitFor({state:'visible',timeout:15000});
  await on.waitForTimeout(600);
  check('a remembered local mode does not ask for login again',await on.locator('#easy-login-dialog').evaluate(d=>d.open)===false);

  const opener=on.locator('#easy-open-settings');
  await opener.click();
  await on.locator('#easy-settings-dialog').waitFor({state:'visible',timeout:15000});
  await on.locator('#easy-settings-scroll [data-settings-open="account"]').click();
  await on.locator('#easy-settings-page-account').waitFor({state:'visible',timeout:15000});
  check('the account page reports local mode instead of a fake identity',/本机使用/.test(await on.locator('#easy-account-card').textContent()));
  await on.locator('#easy-account-card [data-account-action="login"]').click();
  await on.locator('#easy-login-dialog').waitFor({state:'visible',timeout:15000});
  check('settings sign-in opens the same standalone page, not a second form',await on.locator('#easy-settings-dialog').evaluate(d=>d.open)===false);
  await on.locator('#easy-login-local').click();
  await on.locator('#easy-login-dialog').waitFor({state:'hidden',timeout:15000});
  check('flag on: app still usable and no fatal page errors',onErrors.length===0,onErrors.join(' | '));
}finally{
  await browser.close();
  server.kill();
}
console.log(failed?`\n${failed} browser check(s) failed`:'\nall browser checks passed');
if(failed)process.exitCode=1;
