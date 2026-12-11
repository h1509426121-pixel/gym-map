import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizePhone,validateNewPassword,createAccountService} from '../src/account/account-service.mjs';
const account={user_id:'user-a',name:'A',role:'member',must_change_password:false};
function fixture({session={user:{id:'user-a'}},accountResult=account,networkError=null,password=null,activate=null}={}){
  const calls=[];
  const ok=data=>({data,error:null});
  const client={auth:{
    getSession:async()=>ok({session}),
    getUser:async()=>networkError?{data:null,error:networkError}:ok({user:session?.user??{id:'user-a'}}),
    signInWithPassword:async arg=>{
      calls.push(['password',arg]);
      if(password!==null&&arg.password!==password)return {data:null,error:Object.assign(new Error('Invalid login credentials'),{status:400})};
      return ok({user:{id:'user-a'}});
    },
    updateUser:async arg=>{calls.push(['updateUser',arg]);return ok({user:{id:'user-a'}});},
    signOut:async arg=>{calls.push(['logout',arg]);return ok(null);}
  },rpc:async(name,params)=>{calls.push([name,params]);return ok(name==='easy_v2_me'?accountResult:null);},
  functions:{invoke:async(name,params)=>{
    calls.push([name,params]);
    if(activate)return activate(name,params);
    return ok({ok:true,status:200,reauthenticate:true});
  }}};
  return {calls,service:createAccountService(client)};
}
test('normalize mainland numbers and reject other identifiers',()=>{
  assert.equal(normalizePhone(' +86 138-0013-8000 '),'+8613800138000');
  assert.equal(normalizePhone('13800138000'),'+8613800138000');
  for(const p of ['123','+1 5551234567','13800138000a',''])assert.throws(()=>normalizePhone(p));
});
test('new password length policy and no accidental trimming',()=>{
  assert.equal(validateNewPassword(' a long password '),' a long password ');
  assert.throws(()=>validateNewPassword('short'));
  assert.throws(()=>validateNewPassword('密'.repeat(25)));
});
test('password login uses native auth; no SMS API or automatic signup',async()=>{
  const {service,calls}=fixture();
  assert.equal(await service.login('13800138000',' password '),account);
  assert.deepEqual(calls,[['password',{phone:'+8613800138000',password:' password '}],['easy_v2_me',{}]]);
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
  await assert.rejects(service.activate('short'));
  assert.equal(calls.length,0);
  await service.activate('a strong temporary test password');
  assert.deepEqual(calls.map(x=>x[0]),['easy-account-activate','logout']);
});
test('an activation that is not confirmed by the backend never signs out or unlocks',async()=>{
  const refused=fixture({activate:()=>({data:{ok:false,code:'ACTIVATION_NOT_ALLOWED'},error:null})});
  await assert.rejects(refused.service.activate('a strong temporary test password'),error=>error.code==='ACTIVATION_NOT_ALLOWED');
  assert.deepEqual(refused.calls.map(x=>x[0]),['easy-account-activate']);
  const failed=fixture({activate:()=>({data:null,error:Object.assign(new Error('FunctionsHttpError'),{context:{json:async()=>({code:'RECOVERY_REQUIRED'})}})})});
  await assert.rejects(failed.service.activate('a strong temporary test password'),error=>error.code==='RECOVERY_REQUIRED');
  assert.deepEqual(failed.calls.map(x=>x[0]),['easy-account-activate']);
});
test('changing a password always re-verifies the current one and the same account',async()=>{
  const missing=fixture();
  await assert.rejects(missing.service.changePassword({phone:'13800138000',password:'a strong new password'}),/当前密码/);
  await assert.rejects(missing.service.changePassword({phone:'13800138000',currentPassword:'',password:'a strong new password'}),/当前密码/);
  assert.deepEqual(missing.calls,[]);

  const wrong=fixture({password:'correct-password'});
  await assert.rejects(wrong.service.changePassword({phone:'13800138000',currentPassword:'not-the-password',password:'a strong new password'}),/Invalid login credentials/);
  assert.deepEqual(wrong.calls.map(x=>x[0]),['password']);

  const foreign=fixture({password:'correct-password',accountResult:{...account,user_id:'other'}});
  await assert.rejects(foreign.service.changePassword({phone:'13800138000',currentPassword:'correct-password',password:'a strong new password'}),/未激活|停用/);
  assert.equal(foreign.calls.some(x=>x[0]==='updateUser'),false);

  const good=fixture({password:'correct-password'});
  const result=await good.service.changePassword({phone:'13800138000',currentPassword:'correct-password',password:'a strong new password'});
  assert.equal(result.user_id,'user-a');
  assert.deepEqual(good.calls.map(x=>x[0]),['password','easy_v2_me','updateUser']);
  assert.deepEqual(good.calls.at(-1)[1],{password:'a strong new password'});
  await assert.rejects(good.service.changePassword({phone:'13800138000',currentPassword:'correct-password',password:'short'}),/密码至少/);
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
