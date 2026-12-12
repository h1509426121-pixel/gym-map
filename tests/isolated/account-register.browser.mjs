// Real browser verification of the phone+password self-service registration flow:
// the register form, its validations, the server register call, automatic sign-in,
// the freshly provisioned "我" profile, sign-out and sign-in again. A stateful
// in-browser fake implements only the deployed easy_phone_auth / easy_v2_* contract;
// no production project is contacted and no success is faked client-side.
//
// Run with Playwright installed:
//   node tests/isolated/account-register.browser.mjs
import {chromium} from 'playwright';
import {spawn} from 'node:child_process';

const PORT=8798;
const ORIGIN=`http://127.0.0.1:${PORT}`;
const C={id:'cccccccc-0000-4000-8000-000000000003',phone:'+8613800000003',email:'p8613800000003@phone.easypro.local',password:'brand-new-password-3'};
const tokens=new Map();
let tokenSerial=0;
let registerCalls=0;
let resolveCalls=0;

const json=(route,status,body)=>route.fulfill({status,contentType:'application/json',headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'*'},body:JSON.stringify(body)});
const userOf=token=>tokens.get(token)??null;
const authOf=req=>userOf((req.headers()['authorization']??'').replace(/^Bearer\s+/i,''));
const session=()=>{
  const token=`access-${++tokenSerial}-${C.id}`;
  tokens.set(token,C);
  const now=Math.floor(Date.now()/1000);
  return {access_token:token,token_type:'bearer',expires_in:3600,expires_at:now+3600,refresh_token:`refresh-${C.id}`,user:{id:C.id,aud:'authenticated',role:'authenticated',app_metadata:{},user_metadata:{}}};
};
const profileItem={kind:'profile',item_id:C.id,payload:{id:C.id,name:'我',planTemplate:''},deleted:false,seq:1,updated_at:new Date().toISOString()};

const routeFixture=async route=>{
  const req=route.request(),url=new URL(req.url());
  if(url.origin===ORIGIN)return route.continue();
  if(req.method()==='OPTIONS')return route.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'*'}});
  const path=url.pathname;
  if(path==='/functions/v1/easy-phone-auth'){
    let body={};try{body=JSON.parse(req.postData()||'{}');}catch{}
    if(body.action==='resolve'){resolveCalls+=1;return json(route,200,{ok:true,email:body.phone===C.phone?C.email:'p'+String(body.phone??'').replace(/^\+/,'')+'@phone.easypro.local'});}
    if(body.action==='register'){registerCalls+=1;return json(route,200,{ok:true});}
    return json(route,400,{ok:false,code:'INVALID_REQUEST'});
  }
  if(path==='/auth/v1/token'||path==='/auth/v1/signup'){
    let body={};try{body=JSON.parse(req.postData()||'{}');}catch{}
    if(body.email===C.email&&body.password===C.password)return json(route,200,session());
    return json(route,400,{error:'invalid_grant',error_description:'Invalid login credentials'});
  }
  if(path==='/auth/v1/user'){
    const account=authOf(req);
    if(!account)return json(route,401,{message:'invalid token'});
    return json(route,200,{id:account.id,aud:'authenticated',role:'authenticated',app_metadata:{},user_metadata:{}});
  }
  if(path==='/auth/v1/logout')return route.fulfill({status:204,headers:{'access-control-allow-origin':'*'}});
  if(path.startsWith('/rest/v1/rpc/')){
    const account=authOf(req);
    if(!account)return json(route,401,{code:'42501',message:'invalid token'});
    const method=path.slice('/rest/v1/rpc/'.length);
    if(method==='easy_v2_me')return json(route,200,{user_id:account.id,name:'我',role:'member',legacy_profile_id:null,must_change_password:false,activation_expired:false});
    if(method==='easy_v2_partners')return json(route,200,[]);
    if(method==='easy_v2_pull')return json(route,200,{owner_id:account.id,server_seq:1,has_more:false,items:[profileItem]});
    if(method==='easy_v2_push')return json(route,200,{owner_id:account.id,applied:[]});
    return json(route,404,{message:'unknown rpc'});
  }
  return route.abort();
};

const server=spawn('python3',['-m','http.server',String(PORT),'--bind','127.0.0.1','--directory','dist'],{stdio:'ignore'});
const browser=await chromium.launch({headless:true});
let failed=0;
const check=(name,ok,detail='')=>{console.log((ok?'PASS  ':'FAIL  ')+name+(ok?'':' :: '+detail));if(!ok)failed++;};
const waitFor=async(fn,timeout=15000)=>{const end=Date.now()+timeout;while(Date.now()<end){if(await fn())return true;await new Promise(r=>setTimeout(r,100));}return false;};

try{
  for(let i=0;i<40;i++){try{if((await fetch(ORIGIN+'/')).ok)break;}catch{}await new Promise(r=>setTimeout(r,200));}
  const open=async()=>{
    const context=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'});
    await context.route('**/*',routeFixture);
    await context.addInitScript(()=>{
      if(!localStorage.getItem('gym-map-training-v1'))localStorage.setItem('gym-map-training-v1',JSON.stringify({profiles:[],movements:[],sets:[],activities:[],sports:[],bodyStats:[],plans:[],correctionBackups:[]}));
    });
    const page=await context.newPage();
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.goto(ORIGIN+'/?epaccount=1');
    await page.locator('#easy-login-dialog').waitFor({state:'visible',timeout:20000});
    return {context,page,errors};
  };
  const status=page=>page.locator('#easy-login-status').textContent();

  // 1. The register form opens from the login page and validates before any server call.
  {
    const {context,page,errors}=await open();
    await page.locator('#easy-login-register-link').click();
    check('注册入口切换到注册表单',await page.locator('#easy-login-register').isVisible()&&await page.locator('#easy-login-form').isHidden());
    check('注册页标题说明注册',/注册 Easy Pro 账户/.test(await page.locator('#easy-login-title').textContent()));
    check('注册说明无需短信验证码',/无需短信验证码/.test(await page.locator('#easy-login-register').textContent()));
    const before={register:registerCalls,resolve:resolveCalls};
    await page.locator('#easy-register-phone').fill('123');
    await page.locator('#easy-register-password').fill('brand-new-password-3');
    await page.locator('#easy-register-confirm').fill('brand-new-password-3');
    await page.locator('#easy-login-register-submit').click();
    check('非法手机号被拒绝',/11 位中国大陆手机号/.test((await status(page))??''),await status(page));
    await page.locator('#easy-register-phone').fill('13800000003');
    await page.locator('#easy-register-password').fill('short');
    await page.locator('#easy-register-confirm').fill('short');
    await page.locator('#easy-login-register-submit').click();
    check('弱密码被拒绝',/至少12个字符/.test((await status(page))??''),await status(page));
    await page.locator('#easy-register-password').fill('brand-new-password-3');
    await page.locator('#easy-register-confirm').fill('brand-new-password-4');
    await page.locator('#easy-login-register-submit').click();
    check('两次密码不一致被拒绝',/不一致/.test((await status(page))??''),await status(page));
    check('本地校验阶段没有发起任何服务端调用',registerCalls===before.register&&resolveCalls===before.resolve);
    check('没有未捕获的页面错误',errors.length===0,errors.join(' | '));
    await context.close();
  }
  // 2. A successful registration signs the new account in automatically.
  {
    const {context,page,errors}=await open();
    await page.locator('#easy-login-register-link').click();
    await page.locator('#easy-register-phone').fill('13800000003');
    await page.locator('#easy-register-password').fill(C.password);
    await page.locator('#easy-register-confirm').fill(C.password);
    await page.locator('#easy-login-register-submit').click();
    const ownerOk=await waitFor(async()=>await page.evaluate(id=>window.EasyAccountScope?.owner?.toLowerCase()===id,C.id.toLowerCase()).catch(()=>false));
    check('注册成功后自动登录并激活账户作用域',ownerOk,await status(page));
    check('注册走服务端流程（register 后 resolve 登录）',registerCalls===1&&resolveCalls===1,`register=${registerCalls} resolve=${resolveCalls}`);
    check('登录页自动关闭',await waitFor(async()=>await page.locator('#easy-login-dialog').evaluate(d=>!d.open)));
    const profileOk=await waitFor(async()=>await page.evaluate(id=>window.GymJournal.navigationState().profileId===id,C.id).catch(()=>false));
    check('新账户自动选中默认训练者「我」档案',profileOk);
    // 退出登录后可以用同一手机号和密码重新登录。
    await page.locator('#easy-open-settings').click();
    await page.locator('#easy-settings-dialog').waitFor({state:'visible',timeout:15000});
    await page.locator('#easy-settings-scroll [data-settings-open="account"]').click();
    await page.locator('#easy-settings-page-account').waitFor({state:'visible',timeout:15000});
    await page.getByRole('button',{name:'退出登录',exact:true}).click();
    await waitFor(async()=>await page.evaluate(()=>window.EasyAccountScope?.owner)===null);
    check('退出登录后账户作用域关闭',await page.evaluate(()=>window.EasyAccountScope?.owner)===null);
    await page.locator('#easy-close-settings').click({timeout:5000}).catch(()=>{});
    await page.locator('#easy-open-settings').click();
    await page.locator('#easy-settings-dialog').waitFor({state:'visible',timeout:15000});
    await page.locator('#easy-settings-scroll [data-settings-open="account"]').click();
    await page.locator('#easy-settings-page-account').waitFor({state:'visible',timeout:15000});
    await page.locator('#easy-account-card [data-account-action="login"]').click();
    await page.locator('#easy-login-dialog').waitFor({state:'visible',timeout:15000});
    await page.locator('#easy-login-phone').fill('13800000003');
    await page.locator('#easy-login-password').fill('a-wrong-password');
    await page.locator('#easy-login-submit').click();
    await page.waitForFunction(()=>document.getElementById('easy-login-status').textContent.length>0,{timeout:15000});
    check('错误密码显示统一提示',/手机号或密码不正确/.test((await status(page))??''),await status(page));
    await page.locator('#easy-login-password').fill(C.password);
    await page.locator('#easy-login-submit').click();
    check('重新登录成功',await waitFor(async()=>await page.evaluate(id=>window.EasyAccountScope?.owner?.toLowerCase()===id,C.id.toLowerCase()).catch(()=>false)));
    check('没有未捕获的页面错误',errors.length===0,errors.join(' | '));
    await context.close();
  }
  // 3. Re-registering the same phone is answered exactly like the first time (idempotent).
  {
    const {context,page,errors}=await open();
    const before=registerCalls;
    await page.locator('#easy-login-register-link').click();
    await page.locator('#easy-register-phone').fill('13800000003');
    await page.locator('#easy-register-password').fill(C.password);
    await page.locator('#easy-register-confirm').fill(C.password);
    await page.locator('#easy-login-register-submit').click();
    const ok=await waitFor(async()=>await page.evaluate(id=>window.EasyAccountScope?.owner?.toLowerCase()===id,C.id.toLowerCase()).catch(()=>false));
    check('重复注册同样成功且不产生新身份',ok&&registerCalls===before+1,`register=${registerCalls}`);
    check('没有未捕获的页面错误',errors.length===0,errors.join(' | '));
    await context.close();
  }
}finally{
  await browser.close();
  server.kill();
}
console.log(failed?`\n${failed} registration flow check(s) failed`:'\nall registration flow checks passed');
if(failed)process.exitCode=1;
