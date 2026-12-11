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
  const context=await browser.newContext({viewport:{width:390,height:844}});
  await context.route('**/*',route=>{
    const url=new URL(route.request().url());
    if(url.origin===`http://127.0.0.1:${PORT}`)return route.continue();
    if(url.pathname.includes('/auth/v1/token'))return route.fulfill({status:400,json:{error:'invalid_grant',error_description:'Invalid login credentials'}});
    if(url.pathname.includes('/rest/v1/rpc/'))return route.fulfill({status:401,json:{message:'no session'}});
    return route.abort();
  });

  const off=await context.newPage();
  const offErrors=[];off.on('pageerror',e=>offErrors.push(e.message));
  await off.goto(`http://127.0.0.1:${PORT}/`);
  await off.locator('#view-journal').waitFor({state:'visible',timeout:15000});
  check('flag off: app works and no account card is mounted',await off.locator('#easy-account-card').count()===0);
  check('flag off: no page errors',offErrors.length===0,offErrors.join(' | '));

  const on=await context.newPage();
  const onErrors=[];on.on('pageerror',e=>onErrors.push(e.message));
  await on.goto(`http://127.0.0.1:${PORT}/?epaccount=1`);
  await on.locator('#view-journal').waitFor({state:'visible',timeout:15000});
  await on.locator('#easy-account-card').waitFor({state:'attached',timeout:15000});
  check('flag on: account card is mounted in the real page',await on.locator('#easy-account-card').count()===1);
  // Account features live in settings; open it the way a user would.
  const opener=on.locator('#easy-open-settings');
  if(!await opener.isVisible())await on.locator('#easy-person-menu').click();
  await opener.click();
  await on.locator('#easy-settings-dialog').waitFor({state:'visible',timeout:15000});
  // The account card lives on the settings "Easy Pro 账户" page.
  await on.locator('#easy-settings-scroll [data-settings-open="account"]').click();
  await on.locator('#easy-settings-page-account').waitFor({state:'visible',timeout:15000});
  check('flag on: login form is visible inside settings before authentication',await on.locator('#easy-account-card input[type=password]').isVisible());
  const accountGeometry=await on.locator('#easy-account-card').evaluate(card=>{
    const tel=card.querySelector('input[type=tel]').getBoundingClientRect();
    const password=card.querySelector('input[type=password]').getBoundingClientRect();
    const login=card.querySelector('.journal-primary').getBoundingClientRect();
    const bounds=card.getBoundingClientRect();
    return {stacked:tel.bottom<=password.top&&password.bottom<=login.top,fullWidth:Math.abs(tel.width-password.width)<1&&Math.abs(password.width-login.width)<1&&tel.left>=bounds.left&&login.right<=bounds.right,minTarget:login.height>=44};
  });
  check('flag on: account inputs and action are full-width, stacked and touch-sized',Object.values(accountGeometry).every(Boolean),JSON.stringify(accountGeometry));
  check('flag on: no session means no account data is exposed',await on.getByRole('button',{name:'退出登录',exact:true}).isVisible()===false);

  await on.locator('#easy-account-card input[type=tel]').fill('13800138000');
  await on.locator('#easy-account-card input[type=password]').fill('a-wrong-password');
  await on.getByRole('button',{name:'登录',exact:true}).click();
  await on.waitForTimeout(1500);
  const status=await on.locator('#easy-account-card p[role=status]').textContent();
  check('wrong credentials do not authenticate',!(await on.getByRole('button',{name:'退出登录',exact:true}).isVisible()),status||'');
  check('flag on: app still usable and no fatal page errors',onErrors.length===0,onErrors.join(' | '));
}finally{
  await browser.close();
  server.kill();
}
console.log(failed?`\n${failed} browser check(s) failed`:'\nall browser checks passed');
if(failed)process.exitCode=1;
