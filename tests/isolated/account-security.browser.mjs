// Real browser verification of the account lifecycle against the built page:
// password verification, change-password re-authentication, sign-out cleanup,
// the account feature switch and first activation. A stateful in-page fake
// implements only the deployed Auth/RPC contract; no production project is used.
import {chromium} from 'playwright';
import {spawn} from 'node:child_process';

const PORT=8788;
const ORIGIN=`http://127.0.0.1:${PORT}`;
const UUID=n=>`${String(n).repeat(8)}-0000-4000-8000-${String(n).repeat(12)}`;
const ACCOUNTS=[
  {id:UUID(1),phone:'+8613800000001',password:'alpha-password-1',name:'甲',legacy:'aaaaaaaa-0000-4000-8000-00000000000a',must_change_password:false,activation_expired:false},
  {id:UUID(2),phone:'+8613800000002',password:'temporary-password-2',name:'乙',legacy:'bbbbbbbb-0000-4000-8000-00000000000b',must_change_password:true,activation_expired:false},
];
const tokens=new Map();
let tokenSerial=0;
const requests=[];
const json=(route,status,body)=>route.fulfill({status,contentType:'application/json',
  headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'*'},body:JSON.stringify(body)});
const accountOf=req=>tokens.get((req.headers()['authorization']??'').replace(/^Bearer\s+/i,''))??null;
const session=account=>{
  const token=`access-${++tokenSerial}-${account.id}`;
  tokens.set(token,account);
  const now=Math.floor(Date.now()/1000);
  return {access_token:token,token_type:'bearer',expires_in:3600,expires_at:now+3600,refresh_token:`refresh-${account.id}`,
    user:{id:account.id,aud:'authenticated',role:'authenticated',phone:account.phone,app_metadata:{},user_metadata:{}}};
};

const server=spawn('python3',['-m','http.server',String(PORT),'--bind','127.0.0.1','--directory','dist'],{stdio:'ignore'});
const browser=await chromium.launch({headless:true});
let failed=0;
const check=(name,ok,detail='')=>{console.log((ok?'PASS  ':'FAIL  ')+name+(ok?'':' :: '+detail));if(!ok)failed++;};
const waitFor=async(fn,timeout=15000)=>{const end=Date.now()+timeout;while(Date.now()<end){if(await fn())return true;await new Promise(r=>setTimeout(r,100));}return false;};

try{
  for(let i=0;i<40;i++){try{if((await fetch(ORIGIN+'/')).ok)break;}catch{}await new Promise(r=>setTimeout(r,200));}
  const context=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'});
  const routeFixture=async route=>{
    const req=route.request(),url=new URL(req.url());
    if(url.origin===ORIGIN)return route.continue();
    if(req.method()==='OPTIONS')return route.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'*'}});
    const path=url.pathname;
    let body={};try{body=JSON.parse(req.postData()||'{}');}catch{}
    if(path==='/auth/v1/token'){
      requests.push(['token',body.phone??null]);
      const account=ACCOUNTS.find(a=>a.phone===body.phone&&a.password===body.password);
      if(!account)return json(route,400,{error:'invalid_grant',error_description:'Invalid login credentials'});
      return json(route,200,session(account));
    }
    if(path==='/auth/v1/user'){
      const account=accountOf(req);
      if(!account)return json(route,401,{message:'invalid token'});
      if(req.method()==='PUT'){
        requests.push(['updateUser',body.password??null]);
        if(typeof body.password!=='string'||body.password.length<12)return json(route,422,{message:'weak password'});
        account.password=body.password;
        return json(route,200,{id:account.id,aud:'authenticated',role:'authenticated',phone:account.phone});
      }
      return json(route,200,{id:account.id,aud:'authenticated',role:'authenticated',phone:account.phone,app_metadata:{},user_metadata:{}});
    }
    if(path==='/auth/v1/logout')return route.fulfill({status:204,headers:{'access-control-allow-origin':'*'}});
    if(path==='/functions/v1/easy-account-activate'){
      requests.push(['activate',body.password??null]);
      const account=accountOf(req);
      if(!account)return json(route,401,{ok:false,code:'UNAUTHENTICATED'});
      if(!account.must_change_password)return json(route,403,{ok:false,code:'ACTIVATION_NOT_ALLOWED'});
      if(typeof body.password!=='string'||body.password.length<12)return json(route,400,{ok:false,code:'WEAK_PASSWORD'});
      account.password=body.password;account.must_change_password=false;
      return json(route,200,{ok:true,status:200,reauthenticate:true});
    }
    if(path.startsWith('/rest/v1/rpc/')){
      const account=accountOf(req);
      if(!account)return json(route,401,{code:'42501',message:'invalid token'});
      const method=path.slice('/rest/v1/rpc/'.length);
      if(method==='easy_v2_me')return json(route,200,{user_id:account.id,name:account.name,role:'member',
        legacy_profile_id:account.legacy,must_change_password:account.must_change_password,activation_expired:account.activation_expired});
      if(method==='easy_v2_pull')return json(route,200,{owner_id:account.id,server_seq:0,has_more:false,items:[]});
      if(method==='easy_v2_push')return json(route,200,{owner_id:account.id,applied:(body.p_ops??[]).map(op=>({kind:op.kind,item_id:op.item_id,seq:1}))});
      return json(route,404,{message:'unknown rpc'});
    }
    return route.abort();
  };
  await context.route('**/*',routeFixture);
  const page=await context.newPage();
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(ORIGIN+'/?epaccount=1');
  await page.locator('#view-journal').waitFor({state:'visible',timeout:15000});
  await page.locator('#easy-login-dialog').waitFor({state:'visible',timeout:15000});

  // Mobile keyboards must not rewrite what the user types into a password.
  const attributes=await page.evaluate(()=>['easy-login-password','easy-login-new-password','easy-login-confirm-password','easy-login-current-password']
    .map(id=>{const el=document.getElementById(id);return el?{id,autocapitalize:el.getAttribute('autocapitalize'),autocorrect:el.getAttribute('autocorrect'),spellcheck:el.getAttribute('spellcheck'),type:el.type}:null;}));
  check('every password field disables auto-capitalisation, correction and spelling',
    attributes.every(a=>a&&a.autocapitalize==='none'&&a.autocorrect==='off'&&a.spellcheck==='false'),JSON.stringify(attributes));
  check('the sign-in note explains invitation-only accounts',
    /邀请制/.test(await page.locator('#easy-login-dialog .easy-login-note').textContent()));

  const signIn=async(phone,password)=>{
    await page.locator('#easy-login-phone').fill(phone.replace('+86',''));
    await page.locator('#easy-login-password').fill(password);
    await page.locator('#easy-login-submit').click();
  };
  const openAccountPage=async()=>{
    // Never fall back to the local entry here: these checks are about the account flow.
    await page.waitForFunction(()=>!document.getElementById('easy-login-dialog')?.open,{timeout:15000});
    if(!(await page.locator('#easy-settings-dialog').evaluate(d=>d.open))){
      await page.locator('#easy-open-settings').click();
      await page.locator('#easy-settings-dialog').waitFor({state:'visible',timeout:15000});
    }
    const row=page.locator('#easy-settings-scroll [data-settings-open="account"]');
    if(await row.isVisible())await row.click();
    await page.locator('#easy-settings-page-account').waitFor({state:'visible',timeout:15000});
  };

  await signIn(ACCOUNTS[0].phone,ACCOUNTS[0].password);
  await waitFor(async()=>!(await page.locator('#easy-login-dialog').evaluate(d=>d.open)));
  check('a verified account signs in',await page.evaluate(()=>window.EasyAccountScope?.phase)==='account');
  check('the sign-in form keeps no identity after a successful sign-in',(await page.locator('#easy-login-phone').inputValue())==='');

  // ---- password change requires the current password -------------------------
  await openAccountPage();
  await page.getByRole('button',{name:'修改密码'}).click();
  await page.locator('#easy-login-activate').waitFor({state:'visible',timeout:15000});
  check('the change-password form asks for the current password',
    await page.locator('#easy-login-current-password').isVisible()&&await page.locator('#easy-login-current-phone').isVisible());
  const before=requests.filter(r=>r[0]==='updateUser').length;
  await page.locator('#easy-login-new-password').fill('a-brand-new-password');
  await page.locator('#easy-login-confirm-password').fill('a-brand-new-password');
  await page.locator('#easy-login-activate-submit').click();
  check('an empty current password is refused before any request',
    /请输入当前密码/.test(await page.locator('#easy-login-status').textContent())&&requests.filter(r=>r[0]==='updateUser').length===before);
  await page.locator('#easy-login-current-phone').fill(ACCOUNTS[0].phone.replace('+86',''));
  await page.locator('#easy-login-current-password').fill('not-the-current-password');
  await page.locator('#easy-login-activate-submit').click();
  await waitFor(async()=>/不正确/.test(await page.locator('#easy-login-status').textContent()));
  check('a wrong current password never changes the password',
    /不正确/.test(await page.locator('#easy-login-status').textContent())&&requests.filter(r=>r[0]==='updateUser').length===before,
    await page.locator('#easy-login-status').textContent());

  // The way back must not push the user into local mode.
  await page.locator('#easy-login-activate-back').click();
  await waitFor(async()=>!(await page.locator('#easy-login-dialog').evaluate(d=>d.open)));
  check('leaving the change-password form keeps the signed-in account',
    await page.evaluate(()=>window.EasyAccountScope?.phase)==='account'&&!(await page.evaluate(()=>localStorage.getItem('easy-pro-account-local-mode')==='1')));

  await openAccountPage();
  await page.getByRole('button',{name:'修改密码'}).click();
  await page.locator('#easy-login-activate').waitFor({state:'visible',timeout:15000});
  await page.locator('#easy-login-current-phone').fill(ACCOUNTS[0].phone.replace('+86',''));
  await page.locator('#easy-login-current-password').fill(ACCOUNTS[0].password);
  await page.locator('#easy-login-new-password').fill('a-brand-new-password');
  await page.locator('#easy-login-confirm-password').fill('a-brand-new-password');
  await page.locator('#easy-login-activate-submit').click();
  await waitFor(async()=>requests.some(r=>r[0]==='updateUser'&&r[1]==='a-brand-new-password'));
  check('the verified change reaches the backend exactly once',requests.filter(r=>r[0]==='updateUser').length===before+1);
  await waitFor(async()=>!(await page.locator('#easy-login-dialog').evaluate(d=>d.open)));
  await openAccountPage();
  check('the account card confirms the change',/密码已修改/.test(await page.locator('#easy-account-card').textContent()));

  // ---- sign-out cleans the session and the visible identity -------------------
  await openAccountPage();
  await page.getByRole('button',{name:'退出登录'}).click();
  await waitFor(async()=>await page.evaluate(()=>window.EasyAccountScope?.phase)==='local');
  const stored=await page.evaluate(()=>Object.keys(localStorage).filter(k=>/^sb-.*-auth-token$/.test(k)&&localStorage.getItem(k)));
  check('signing out removes the stored session and the phone number',
    stored.length===0&&(await page.locator('#easy-login-phone').inputValue())==='',JSON.stringify(stored));

  // The new password is the one that works now.
  await openAccountPage();
  await page.locator('#easy-account-card [data-account-action="login"]').click();
  await page.locator('#easy-login-dialog').waitFor({state:'visible',timeout:15000});
  await signIn(ACCOUNTS[0].phone,'alpha-password-1');
  await waitFor(async()=>/不正确/.test(await page.locator('#easy-login-status').textContent()));
  check('the previous password no longer signs in',/不正确/.test(await page.locator('#easy-login-status').textContent()));
  await signIn(ACCOUNTS[0].phone,'a-brand-new-password');
  await waitFor(async()=>!(await page.locator('#easy-login-dialog').evaluate(d=>d.open)));
  check('the new password signs in',await page.evaluate(()=>window.EasyAccountScope?.phase)==='account');

  // ---- turning the account feature off must not keep a live identity ---------
  await openAccountPage();
  await page.locator('#easy-account-mode-toggle').click();
  await page.locator('.ep-question-dialog .journal-primary').click();
  await page.waitForFunction(()=>!window.EasyAccountScope?.enabled,{timeout:15000});
  const afterDisable=await page.evaluate(()=>({phase:window.EasyAccountScope?.phase,
    sessions:Object.keys(localStorage).filter(k=>/^sb-.*-auth-token$/.test(k)&&localStorage.getItem(k)),
    dialog:document.getElementById('easy-login-dialog')?.open}));
  check('a disabled account feature drops the session and stays in local mode',
    afterDisable.phase==='local'&&afterDisable.sessions.length===0&&afterDisable.dialog===false,JSON.stringify(afterDisable));

  // ---- first activation of an invited account --------------------------------
  await openAccountPage();
  await page.locator('#easy-account-mode-toggle').click();
  await page.locator('.ep-question-dialog .journal-primary').click();
  await page.waitForFunction(()=>Boolean(window.EasyAccountScope?.enabled),{timeout:15000});
  // The account entry mounts after the shell; a device without a remembered local choice is asked to sign in.
  await page.locator('#easy-account-card').waitFor({state:'attached',timeout:15000});
  if(!(await page.locator('#easy-login-dialog').evaluate(d=>d.open))){
    await openAccountPage();
    await page.locator('#easy-account-card [data-account-action="login"]').click();
  }
  await page.locator('#easy-login-dialog').waitFor({state:'visible',timeout:15000});
  await signIn(ACCOUNTS[1].phone,ACCOUNTS[1].password);
  await page.locator('#easy-login-activate').waitFor({state:'visible',timeout:15000});
  const activationState=await page.evaluate(()=>({phase:window.EasyAccountScope?.phase,
    currentVisible:!!document.getElementById('easy-login-current-password')?.offsetParent,
    hint:document.getElementById('easy-login-activate-hint')?.textContent}));
  check('an invited account must set its own password before any data is exposed',
    activationState.phase==='locked'&&activationState.currentVisible===false,JSON.stringify(activationState));
  await page.locator('#easy-login-activate-back').click();
  await waitFor(async()=>await page.locator('#easy-login-form').isVisible());
  check('the activation form can return to the sign-in form without leaving the account flow',
    await page.locator('#easy-login-form').isVisible()&&!(await page.evaluate(()=>localStorage.getItem('easy-pro-account-local-mode')==='1')));
  await signIn(ACCOUNTS[1].phone,ACCOUNTS[1].password);
  await page.locator('#easy-login-activate').waitFor({state:'visible',timeout:15000});
  await page.locator('#easy-login-new-password').fill('own-secret-password');
  await page.locator('#easy-login-confirm-password').fill('own-secret-password');
  await page.locator('#easy-login-activate-submit').click();
  await waitFor(async()=>requests.some(r=>r[0]==='activate'&&r[1]==='own-secret-password'));
  await waitFor(async()=>await page.evaluate(()=>window.EasyAccountScope?.phase)==='account',20000);
  check('activation delegates to the backend and then signs in with the new password',
    requests.some(r=>r[0]==='activate'&&r[1]==='own-secret-password')&&await page.evaluate(()=>window.EasyAccountScope?.phase)==='account');

  check('no uncaught page errors',errors.length===0,errors.join(' | '));
}finally{
  await browser.close();
  server.kill();
}
console.log(failed?`\n${failed} browser check(s) failed`:'\nall browser checks passed');
if(failed)process.exitCode=1;
