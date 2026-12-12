// The phone-auth handler the Edge Function runs: derivation determinism, enumaration
// safety, idempotent registration and adapter isolation. No network is involved.
import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizePhone,validatePhonePassword,derivePhoneEmail,createPhoneAuthHandler} from '../src/account/phone-auth.mjs';

test('normalize 11-digit account numbers and reject other identifiers',()=>{
  assert.equal(normalizePhone(' 138-0013-8000 '),'13800138000');
  assert.equal(normalizePhone('13800138000'),'13800138000');
  for(const p of ['123','+8613800138000','+1 5551234567','13800138000a',''])assert.throws(()=>normalizePhone(p));
});

test('a registration password needs eight characters and is never trimmed',()=>{
  assert.equal(validatePhonePassword(' a long password '),' a long password ');
  assert.equal(validatePhonePassword('88888888'),'88888888');
  assert.equal(validatePhonePassword('密码密码密码密码'),'密码密码密码密码');
  assert.throws(()=>validatePhonePassword(123));
  assert.throws(()=>validatePhonePassword(''));
  assert.throws(()=>validatePhonePassword('1234567'));
  assert.throws(()=>validatePhonePassword('密码密码密码密'));
});

test('the derived address is deterministic per secret and account number',async()=>{
  const a=await derivePhoneEmail('secret-one','13800138000');
  const b=await derivePhoneEmail('secret-one','13800138000');
  assert.equal(a,b);
  assert.match(a,/^p[0-9a-f]{64}@phone\.easypro\.local$/);
  assert.equal(await derivePhoneEmail('secret-one','13800138000','alt.example'),'p'+a.slice(1,a.indexOf('@'))+'@alt.example');
  assert.notEqual(await derivePhoneEmail('secret-two','13800138000'),a);
  assert.notEqual(await derivePhoneEmail('secret-one','13800138001'),a);
});

test('resolve answers the derived address without checking existence',async()=>{
  const calls=[];
  const handler=createPhoneAuthHandler({
    deriveEmail:async phone=>'p-x@phone.easypro.local',
    createUser:async()=>{calls.push('createUser');},
    finalize:async()=>{calls.push('finalize');},
  });
  const result=await handler({body:{action:'resolve',phone:'13800138000',password:'ignored'}});
  assert.deepEqual(result,{ok:true,status:200,email:'p-x@phone.easypro.local'});
  assert.deepEqual(calls,[]);
});

test('register ignores caller-supplied roles, user ids and metadata',async()=>{
  let seen=null;
  const handler=createPhoneAuthHandler({
    deriveEmail:async phone=>'p-'+phone.replace('+','')+'@phone.easypro.local',
    createUser:async arg=>{seen=arg;},
    finalize:async()=>{},
  });
  const result=await handler({body:{action:'register',phone:'13800138000',password:'a-long-enough-password',
    role:'owner',user_id:'forged',app_metadata:{admin:true}}});
  assert.equal(result.ok,true);
  assert.deepEqual(seen,{email:'p-13800138000@phone.easypro.local',phone:'13800138000',password:'a-long-enough-password'});
});

test('register rejects a weak password or bad phone before any adapter runs',async()=>{
  const calls=[];
  const handler=createPhoneAuthHandler({
    deriveEmail:async()=>{calls.push('derive');return 'p-x@phone.easypro.local';},
    createUser:async()=>{calls.push('createUser');},
    finalize:async()=>{calls.push('finalize');},
  });
  const weak=await handler({body:{action:'register',phone:'13800138000',password:''}});
  assert.equal(weak.ok,false);
  assert.equal(weak.code,'WEAK_PASSWORD');
  const short=await handler({body:{action:'register',phone:'13800138000',password:'1234567'}});
  assert.equal(short.ok,false);
  assert.equal(short.code,'WEAK_PASSWORD');
  const badPhone=await handler({body:{action:'register',phone:'123',password:'a-long-enough-password'}});
  assert.equal(badPhone.ok,false);
  assert.equal(badPhone.code,'INVALID_REQUEST');
  assert.deepEqual(calls,[]);
});

test('an already registered number answers exactly like a new one and re-runs finalize',async()=>{
  const calls=[];
  const handler=createPhoneAuthHandler({
    deriveEmail:async phone=>'p-'+phone+'@phone.easypro.local',
    createUser:async()=>{calls.push('createUser');const error=new Error('User already registered');throw error;},
    finalize:async()=>{calls.push('finalize');},
  });
  const result=await handler({body:{action:'register',phone:'13800138000',password:'a-long-enough-password'}});
  assert.deepEqual(result,{ok:true,status:200});
  assert.deepEqual(calls,['createUser','finalize']);
});

test('the real GoTrue duplicate-identity error is treated as already registered',async()=>{
  const calls=[];
  const handler=createPhoneAuthHandler({
    deriveEmail:async phone=>'p-'+phone+'@phone.easypro.local',
    createUser:async()=>{
      calls.push('createUser');
      // Exactly what GoTrue returns for an existing email identity: "already" and
      // "registered" are separated by "been", and the machine-readable code is email_exists.
      throw Object.assign(new Error('A user with this email address has already been registered'),{error_code:'email_exists',status:422});
    },
    finalize:async()=>{calls.push('finalize');},
  });
  const result=await handler({body:{action:'register',phone:'13800138000',password:'a-long-enough-password'}});
  assert.deepEqual(result,{ok:true,status:200});
  assert.deepEqual(calls,['createUser','finalize']);
});

test('a failed finalize is retryable and never reported as registered',async()=>{
  const handler=createPhoneAuthHandler({
    deriveEmail:async phone=>'p-'+phone+'@phone.easypro.local',
    createUser:async()=>{},
    finalize:async()=>{throw new Error('FINALIZE_FAILED');},
  });
  const result=await handler({body:{action:'register',phone:'13800138000',password:'a-long-enough-password'}});
  assert.equal(result.ok,false);
  assert.equal(result.status,502);
  assert.equal(result.code,'FINALIZE_FAILED');
});

test('an unexpected identity failure is mapped and never leaks details',async()=>{
  const handler=createPhoneAuthHandler({
    deriveEmail:async phone=>'p-'+phone+'@phone.easypro.local',
    createUser:async()=>{throw new Error('Database error reaching authentication schema');},
    finalize:async()=>{},
  });
  const result=await handler({body:{action:'register',phone:'13800138000',password:'a-long-enough-password'}});
  assert.equal(result.ok,false);
  assert.equal(result.status,502);
  assert.equal(result.code,'REGISTER_FAILED');
});

test('an unknown action is refused',async()=>{
  const handler=createPhoneAuthHandler({deriveEmail:async()=>'',createUser:async()=>{},finalize:async()=>{}});
  const result=await handler({body:{action:'admin',phone:'13800138000',password:'a-long-enough-password'}});
  assert.deepEqual(result,{ok:false,status:400,code:'INVALID_REQUEST'});
});
