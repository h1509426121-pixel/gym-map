import test from 'node:test';
import assert from 'node:assert/strict';
import {createActivationHandler,validateActivationPassword,ACTIVATION_CODES} from '../src/account/activate.mjs';
const USER='11111111-1111-4111-8111-111111111111',SESSION='22222222-2222-4222-8222-222222222222',JOB='33333333-3333-4333-8333-333333333333';
const GOOD='a-long-enough-password';
function harness({begin,jobs=[]}={}){
  const calls=[];
  const admin={
    begin:begin??(async args=>{calls.push(['begin',args]);return JOB;}),
    setPassword:async args=>{calls.push(['setPassword',args]);},
    finish:async args=>{calls.push(['finish',args]);},
  };
  const authenticate=async()=>({userId:USER,sessionId:SESSION});
  return {calls,admin,handler:createActivationHandler({admin,authenticate})};
}
const dbError=code=>Object.assign(new Error(code),{code:'42501'});
test('a new activation password needs eight characters and rejects non-strings',()=>{
  assert.equal(validateActivationPassword(GOOD),GOOD);
  assert.equal(validateActivationPassword(' a long password '),' a long password ');
  assert.equal(validateActivationPassword('88888888'),'88888888');
  assert.equal(validateActivationPassword('密码密码密码密码'),'密码密码密码密码');
  assert.throws(()=>validateActivationPassword(''),/WEAK_PASSWORD/);
  assert.throws(()=>validateActivationPassword('1234567'),/WEAK_PASSWORD/);
  assert.throws(()=>validateActivationPassword('密码密码密码密'),/WEAK_PASSWORD/);
  assert.throws(()=>validateActivationPassword(null),/INVALID_REQUEST/);
});
test('successful activation uses only server-derived identity and requires re-login',async()=>{
  const {calls,handler}=harness();
  const result=await handler({body:{password:GOOD,user_id:'attacker',owner_id:'attacker',role:'owner'}});
  assert.deepEqual(result,{ok:true,status:200,reauthenticate:true});
  assert.deepEqual(calls,[['begin',{userId:USER,sessionId:SESSION}],['setPassword',{userId:USER,password:GOOD}],['finish',{userId:USER,jobId:JOB}]]);
  for(const [name,args] of calls)assert.ok(!Object.hasOwn(args,'role')&&!Object.hasOwn(args,'owner_id'),name);
});
test('unauthenticated caller is rejected before any privileged call',async()=>{
  const calls=[];
  const handler=createActivationHandler({admin:{begin:async()=>{calls.push('begin');return JOB;},setPassword:async()=>{},finish:async()=>{}},authenticate:async()=>{throw new Error('no token');}});
  const result=await handler({body:{password:GOOD}});
  assert.deepEqual(result,{ok:false,status:401,code:ACTIVATION_CODES.UNAUTHENTICATED,recoverable:true});
  assert.deepEqual(calls,[]);
});
test('gate refusals map to explicit states without leaking server detail',async()=>{
  for(const [dbCode,expected,recoverable] of [
    ['ACTIVATION_NOT_ALLOWED',ACTIVATION_CODES.ACTIVATION_NOT_ALLOWED,false],
    ['RECENT_SESSION_REQUIRED',ACTIVATION_CODES.RECENT_SESSION_REQUIRED,true],
    ['PASSWORD_NOT_PROVISIONED',ACTIVATION_CODES.PASSWORD_NOT_PROVISIONED,false],
    ['ACTIVATION_IN_PROGRESS_OR_RECOVERY_REQUIRED',ACTIVATION_CODES.RECOVERY_REQUIRED,false],
  ]){
    const {calls,handler}=harness({begin:async()=>{throw dbError(dbCode);}});
    const result=await handler({body:{password:GOOD}});
    assert.equal(result.ok,false);
    assert.equal(result.code,expected);
    assert.equal(result.recoverable,recoverable);
    assert.deepEqual(calls,[]);
    assert.ok(!JSON.stringify(result).includes('service_role'));
  }
});
test('a short password never reaches the database gate',async()=>{
  const {calls,handler}=harness();
  for(const password of ['','1234567']){
    const result=await handler({body:{password}});
    assert.deepEqual(result,{ok:false,status:400,code:ACTIVATION_CODES.WEAK_PASSWORD,recoverable:true});
  }
  assert.deepEqual(calls,[]);
});
test('password update failure leaves the job for operator recovery',async()=>{
  const calls=[];
  const handler=createActivationHandler({admin:{
    begin:async()=>{calls.push('begin');return JOB;},
    setPassword:async()=>{calls.push('setPassword');throw new Error('auth unavailable');},
    finish:async()=>{calls.push('finish');},
  },authenticate:async()=>({userId:USER,sessionId:SESSION})});
  const result=await handler({body:{password:GOOD}});
  assert.deepEqual(result,{ok:false,status:500,code:ACTIVATION_CODES.RECOVERY_REQUIRED,recoverable:false});
  assert.deepEqual(calls,['begin','setPassword']);
});
test('finish failure after a changed password is never reported as success',async()=>{
  for(const dbCode of ['ACTIVATION_JOB_EXPIRED','PASSWORD_NOT_CHANGED','SOMETHING_UNEXPECTED']){
    const calls=[];
    const handler=createActivationHandler({admin:{
      begin:async()=>{calls.push('begin');return JOB;},
      setPassword:async()=>{calls.push('setPassword');},
      finish:async()=>{calls.push('finish');throw dbError(dbCode);},
    },authenticate:async()=>({userId:USER,sessionId:SESSION})});
    const result=await handler({body:{password:GOOD}});
    assert.equal(result.ok,false,dbCode);
    assert.equal(result.recoverable,false,dbCode);
    assert.deepEqual(calls,['begin','setPassword','finish']);
  }
});
test('an empty job identifier fails closed instead of continuing',async()=>{
  const calls=[];
  const handler=createActivationHandler({admin:{
    begin:async()=>{calls.push('begin');return null;},
    setPassword:async()=>{calls.push('setPassword');},
    finish:async()=>{calls.push('finish');},
  },authenticate:async()=>({userId:USER,sessionId:SESSION})});
  const result=await handler({body:{password:GOOD}});
  assert.deepEqual(result,{ok:false,status:500,code:ACTIVATION_CODES.ACTIVATION_FAILED,recoverable:false});
  assert.deepEqual(calls,['begin']);
});
test('handler construction refuses an incomplete privileged client',()=>{
  assert.throws(()=>createActivationHandler({admin:{begin:async()=>{}},authenticate:async()=>{}}),/ACTIVATION_FAILED/);
  assert.throws(()=>createActivationHandler({admin:{begin:async()=>{},setPassword:async()=>{},finish:async()=>{}}}),/ACTIVATION_FAILED/);
});
