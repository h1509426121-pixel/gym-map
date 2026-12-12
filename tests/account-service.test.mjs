import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizePhone,validateNewPassword,createAccountService} from '../src/account/account-service.mjs';
const account={user_id:'user-a',name:'A',role:'member',must_change_password:false};
function fixture({session={user:{id:'user-a'}},accountResult=account,networkError=null}={}){
  const calls=[];
  const ok=data=>({data,error:null});
  const client={auth:{
    getSession:async()=>ok({session}),
    getUser:async()=>networkError?{data:null,error:networkError}:ok({user:session?.user??{id:'user-a'}}),
    signInWithPassword:async arg=>{calls.push(['password',arg]);return ok({user:{id:'user-a'}});},
    signOut:async arg=>{calls.push(['logout',arg]);return ok(null);}
  },rpc:async(name,params)=>{calls.push([name,params]);return ok(name==='easy_v2_me'?accountResult:null);},
  functions:{invoke:async(name,params)=>{calls.push(['invoke:'+name,params]);return ok({ok:true,email:'p-test@phone.easypro.local'});}}};
  return {calls,service:createAccountService(client)};
}
test('normalize 11-digit account numbers and reject other identifiers',()=>{
  assert.equal(normalizePhone(' 138-0013-8000 '),'13800138000');
  assert.equal(normalizePhone('13800138000'),'13800138000');
  for(const p of ['123','+8613800138000','+1 5551234567','13800138000a',''])assert.throws(()=>normalizePhone(p));
});
test('a new password needs eight characters and is never trimmed',()=>{
  assert.equal(validateNewPassword(' a long password '),' a long password ');
  assert.equal(validateNewPassword('12345678'),'12345678');
  assert.equal(validateNewPassword('密码密码密码密码'),'密码密码密码密码');
  assert.equal(validateNewPassword('密'.repeat(100)),'密'.repeat(100));
  assert.throws(()=>validateNewPassword(''),/请输入密码/);
  assert.throws(()=>validateNewPassword('1234567'),/至少 8 个字符/);
  assert.throws(()=>validateNewPassword('密码密码密码密'),/至少 8 个字符/);
});
test('password login maps the account number server-side, then uses native auth; no SMS or automatic signup',async()=>{
  const {service,calls}=fixture();
  assert.equal(await service.login('13800138000',' password '),account);
  assert.deepEqual(calls,[['invoke:easy-phone-auth',{body:{action:'resolve',phone:'13800138000'}}],
    ['password',{email:'p-test@phone.easypro.local',password:' password '}],['easy_v2_me',{}]]);
});
test('an email still signs in directly without the account-number mapping',async()=>{
  const {service,calls}=fixture();
  assert.equal(await service.login(' User@Example.com ','password'),account);
  assert.deepEqual(calls,[['password',{email:'user@example.com',password:'password'}],['easy_v2_me',{}]]);
});
test('registration goes through the server mapping and a short password is refused locally',async()=>{
  const {service,calls}=fixture();
  await assert.rejects(service.register('13800138000',''));
  await assert.rejects(service.register('13800138000','1234567'),/至少 8 个字符/);
  assert.equal(calls.length,0);
  await service.register('13800138000','88888888');
  assert.deepEqual(calls,[['invoke:easy-phone-auth',{body:{action:'register',phone:'13800138000',password:'88888888'}}]]);
});
test('a refused registration maps to its friendly code',async()=>{
  const ok=data=>({data,error:null});
  const client={auth:{
    getSession:async()=>ok({session:null}),getUser:async()=>ok({user:null}),
    signInWithPassword:async()=>ok({user:{id:'user-a'}}),signOut:async()=>ok(null)
  },rpc:async()=>ok(null),
  functions:{invoke:async()=>ok({ok:false,code:'FINALIZE_FAILED'})}};
  await assert.rejects(createAccountService(client).register('13800138000','a-long-enough-password'),/注册暂时未完成/);
});
test('no session does not query private account; temporary network error is not logged out',async()=>{
  const empty=fixture({session:null});
  assert.equal(await empty.service.restore(),null);
  assert.deepEqual(empty.calls,[]);
  const fail=fixture({networkError:new Error('offline')});
  await assert.rejects(fail.service.restore(),/offline/);
  assert.deepEqual(fail.calls,[]);
});
test('mismatched or inactive account fails closed',async()=>{
  for(const record of [null,{...account,user_id:'other'}]){
    await assert.rejects(fixture({accountResult:record}).service.restore(),/未激活|停用/);
  }
});
test('mandatory activation delegates password update to backend and exits local session',async()=>{
  const {service,calls}=fixture();
  await assert.rejects(service.activate(''));
  await assert.rejects(service.activate('1234567'),/至少 8 个字符/);
  assert.equal(calls.length,0);
  await service.activate('a strong temporary test password');
  assert.deepEqual(calls,[['invoke:easy-account-activate',{body:{password:'a strong temporary test password'}}],['logout',{scope:'local'}]]);
});
test('partner invites and explicit booleans only',async()=>{
  const {service,calls}=fixture();
  assert.throws(()=>service.setPartner('other','false'));
  assert.throws(()=>service.setActive('other',1));
  await service.createPartnerInvite();
  await service.acceptPartnerInvite(' token ');
  await service.cancelPartnerInvite();
  await service.setPartner('other',false);
  assert.deepEqual(calls.map(x=>x[0]),['easy_v2_partner_invite','easy_v2_partner_accept','easy_v2_partner_cancel','easy_v2_partner_set']);
});
