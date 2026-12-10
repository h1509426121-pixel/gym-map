// Real browser verification of the formal account entry in the actual built page.
import {chromium} from 'playwright';
import {spawn} from 'node:child_process';
import {mkdirSync} from 'node:fs';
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
  const launch=on.locator('#easy-account-launch');
  const password=launch.getByLabel('密码',{exact:true});
  await password.waitFor({state:'visible',timeout:15000});
  check('flag on: the app opens directly to the login page',await launch.isVisible());
  check('unauthenticated users cannot view private navigation',!await on.locator('#view-journal').isVisible());
  check('flag on: no session means no account data is exposed',await on.getByRole('button',{name:'退出登录',exact:true}).isVisible()===false);
  const screenshots='test-artifacts/v14-core';
  mkdirSync(screenshots,{recursive:true});
  await on.screenshot({path:`${screenshots}/01-login.png`});
  await launch.getByRole('button',{name:'显示密码'}).click();
  check('password visibility toggle works',await password.getAttribute('type')==='text');
  await launch.getByRole('button',{name:'隐藏密码'}).click();

  await launch.getByLabel('手机号').fill('13800138000');
  await password.fill('a-wrong-password');
  await on.getByRole('button',{name:'登录',exact:true}).click();
  await launch.getByText('手机号或密码不正确。',{exact:true}).waitFor();
  check('wrong credentials do not authenticate',!await on.locator('#view-journal').isVisible());
  check('flag on: app still usable and no fatal page errors',onErrors.length===0,onErrors.join(' | '));

  await on.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));
  await context.setOffline(true);
  const offlinePage=await on.reload({waitUntil:'domcontentloaded'});
  check('offline navigation loads the verified cached HTML',offlinePage?.fromServiceWorker()===true&&offlinePage.ok());
  await launch.getByText('暂时离线，联网后恢复会话。',{exact:true}).waitFor();
  check('offline unverified entry does not request a password or expose private data',
    !await password.isVisible()&&!await on.locator('#view-journal').isVisible()&&onErrors.length===0,onErrors.join(' | '));
  const version=await on.locator('meta[name=easy-pro-version]').getAttribute('content');
  await on.evaluate(()=>{
    localStorage.setItem('easy-pro-account-scope:test-fixture:gym-map-training-v1','private-fixture');
    localStorage.setItem('easy-pro-account-v2:test-fixture','private-account-cache');
    localStorage.setItem('gym-map-training-v1','legacy-fixture');
  });
  const recovery=`http://127.0.0.1:${PORT}/?eprecover=${version}`;
  await on.goto(recovery+'&epaccount=1');
  await on.getByText('联网验证账户后，可在设置中导出个人备份。',{exact:true}).waitFor();
  check('the account recovery shell cannot export unverified records',!await on.locator('#backup').isVisible());
  await on.goto(recovery+'&epaccount=0');
  await on.locator('#backup').click();
  const recoveryValues=JSON.parse(await on.locator('#out').inputValue()).values;
  check('legacy emergency recovery excludes the private account stores',
    recoveryValues['gym-map-training-v1']==='legacy-fixture'&&!Object.keys(recoveryValues).some(key=>key.startsWith('easy-pro-account-scope:')||key.startsWith('easy-pro-account-v2:')));
}finally{
  await browser.close();
  server.kill();
}
console.log(failed?`\n${failed} browser check(s) failed`:'\nall browser checks passed');
if(failed)process.exitCode=1;
