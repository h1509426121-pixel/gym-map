import test from 'node:test';
import assert from 'node:assert/strict';
import {createAccountSession,accountGateEnabled,ACCOUNT_STATES} from '../src/account/boot.mjs';
import {createAccountScopedStorage} from '../src/account/storage-scope.mjs';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const scope={window:{}};vm.runInNewContext(readFileSync('src/record-core.js','utf8'),scope);
const registry=scope.window.GymRecordCore.storageRegistry;
const A='00000000-0000-4000-8000-000000000001',B='00000000-0000-4000-8000-000000000002';
function fixture({restore,login,logout}={}){
  const m=new Map();
  const storage={get length(){return m.size;},key:i=>[...m.keys()][i]??null,getItem:k=>m.has(k)?m.get(k):null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k)};
  const service={
    restore:restore??(async()=>null),
    login:login??(async()=>({user_id:A,name:'A',role:'member',must_change_password:false})),
    logout:logout??(async()=>null),
  };
  const session=createAccountSession({service,storage,registry,createScope:createAccountScopedStorage});
  return {m,storage,session};
}
test('account entry is opt-in and never enabled by default',()=>{
  assert.equal(accountGateEnabled({}),false);
  assert.equal(accountGateEnabled({search:'?x=1'}),false);
  assert.equal(accountGateEnabled({search:'?epaccount=0'}),false);
  assert.equal(accountGateEnabled({search:'?epaccount=1'}),true);
  assert.equal(accountGateEnabled({storage:{getItem:k=>k==='easy-pro-account-opt-in'?'1':null}}),true);
  assert.equal(accountGateEnabled({storage:{getItem:()=>{throw new Error('blocked');}}}),false);
  // A remembered local-mode choice closes the gate even with a leftover opt-in.
  assert.equal(accountGateEnabled({storage:{getItem:()=>'1'}}),false);
});
test('no session stays anonymous and exposes no scope',async()=>{
  const {session}=fixture();
  assert.deepEqual(await session.restore(),{state:ACCOUNT_STATES.ANONYMOUS});
  assert.equal(session.scope,null);
  assert.throws(()=>session.requireSession(),/SESSION_REQUIRED/);
});
test('restore failure is unverified, not a silent logout',async()=>{
  const {session}=fixture({restore:async()=>{throw new Error('network');}});
  assert.deepEqual(await session.restore(),{state:ACCOUNT_STATES.UNVERIFIED});
  assert.throws(()=>session.requireSession(),/SESSION_REQUIRED/);
});
test('restore failure cannot be mistaken for an authenticated session',async()=>{
  const {session}=fixture({restore:async()=>{const e=new Error('x');e.code='NETWORK';throw e;}});
  await session.restore();
  assert.equal(session.state,ACCOUNT_STATES.UNVERIFIED);
  assert.equal(session.account,null);
});
test('authenticated session owns a scope and can read its own data',async()=>{
  const {session}=fixture({restore:async()=>({user_id:A,name:'A',role:'member',must_change_password:false})});
  await session.restore();
  const {scope}=session.requireSession();
  scope.write(registry.training,{sets:[{id:'a1'}]});
  assert.deepEqual(scope.read(registry.training),{sets:[{id:'a1'}]});
});
test('a stale async result cannot populate state after logout',async()=>{
  let release;
  const pending=new Promise(r=>{release=r;});
  const {session}=fixture({restore:()=>pending});
  const restorePromise=session.restore();
  await session.logout();
  release({user_id:A,name:'A',role:'member',must_change_password:false});
  await assert.rejects(restorePromise,/STALE_RESULT/);
  assert.equal(session.account,null);
  assert.equal(session.scope,null);
  assert.equal(session.state,ACCOUNT_STATES.ANONYMOUS);
});
test('a second restore supersedes the first and only the latest result wins',async()=>{
  let releaseFirst;
  const first=new Promise(r=>{releaseFirst=r;});
  let call=0;
  const {session}=fixture({restore:()=>{call++;return call===1?first:Promise.resolve({user_id:B,name:'B',role:'member',must_change_password:false});}});
  const firstRestore=session.restore();
  const secondRestore=session.restore();
  assert.deepEqual(await secondRestore,{state:ACCOUNT_STATES.AUTHENTICATED,account:{user_id:B,name:'B',role:'member',must_change_password:false}});
  releaseFirst({user_id:A,name:'A',role:'member',must_change_password:false});
  await assert.rejects(firstRestore,/STALE_RESULT/);
  assert.equal(session.account.user_id,B);
});
test('switching accounts requires the target password and freezes the previous scope',async()=>{
  const {session,storage}=fixture({
    restore:async()=>({user_id:A,name:'A',role:'member',must_change_password:false}),
    login:async(phone,password)=>{
      if(phone!=='13900000000'||password!=='target-password-ok')throw new Error('手机号或密码不正确');
      return {user_id:B,name:'B',role:'member',must_change_password:false};
    },
  });
  await session.restore();
  const first=session.requireSession().scope;
  first.write(registry.training,{sets:[{id:'a1'}]});
  await assert.rejects(session.switchTo({phone:'13900000000',password:'wrong-password'}),/手机号或密码不正确/);
  assert.equal(session.state,ACCOUNT_STATES.ANONYMOUS);
  assert.equal(session.scope,null);
  assert.throws(()=>first.read(registry.training),/SCOPE_FROZEN/);
  const next=createAccountScopedStorage({owner:B,storage,registry});
  assert.equal(next.read(registry.training),null);
});
test('a verified switch adopts the target scope and keeps the two owners separate',async()=>{
  const {session,storage}=fixture({
    restore:async()=>({user_id:A,name:'A',role:'member',must_change_password:false}),
    login:async()=>({user_id:B,name:'B',role:'member',must_change_password:false}),
  });
  await session.restore();
  session.requireSession().scope.write(registry.training,{sets:[{id:'a1'}]});
  const result=await session.switchTo({phone:'13900000000',password:'target-password-ok'});
  assert.equal(result.account.user_id,B);
  assert.equal(session.requireSession().scope.read(registry.training),null);
  session.requireSession().scope.write(registry.training,{sets:[{id:'b1'}]});
  const backToA=createAccountScopedStorage({owner:A,storage,registry});
  assert.deepEqual(backToA.read(registry.training),{sets:[{id:'a1'}]});
});
test('rapid account switches lock the old scope immediately and ignore a superseded failure',async()=>{
  let rejectFirst;
  const {session}=fixture({
    restore:async()=>({user_id:A}),
    login:phone=>phone==='first'?new Promise((_,reject)=>{rejectFirst=reject;}):Promise.resolve({user_id:B}),
  });
  await session.restore();
  const scope=session.requireSession().scope;
  const first=session.switchTo({phone:'first',password:'fixture'});
  assert.equal(session.state,ACCOUNT_STATES.SWITCHING);
  assert.equal(session.account,null);
  assert.throws(()=>scope.read(registry.training),/SCOPE_FROZEN/);
  const second=session.switchTo({phone:'second',password:'fixture'});
  await second;
  rejectFirst(new Error('fixture rejected a stale switch'));
  await assert.rejects(first,/STALE_RESULT/);
  assert.equal(session.account.user_id,B);
});
test('logout refuses while unsynced changes exist and keeps the scope',async()=>{
  let loggedOut=false;
  const {session}=fixture({restore:async()=>({user_id:A,name:'A',role:'member',must_change_password:false}),logout:async()=>{loggedOut=true;}});
  await session.restore();
  await assert.rejects(session.logout({hasUnsyncedChanges:()=>true}),/UNSYNCED_CHANGES/);
  assert.equal(loggedOut,false);
  assert.equal(session.state,ACCOUNT_STATES.AUTHENTICATED);
  assert.ok(session.scope);
});
test('logout drops the scope and invalidates in-flight work',async()=>{
  const {session}=fixture({restore:async()=>({user_id:A,name:'A',role:'member',must_change_password:false})});
  await session.restore();
  const scope=session.requireSession().scope;
  const epoch=session.currentEpoch();
  await session.logout();
  assert.equal(session.state,ACCOUNT_STATES.ANONYMOUS);
  assert.equal(session.scope,null);
  assert.throws(()=>scope.read(registry.training),/SCOPE_FROZEN/);
  assert.throws(session.guard(epoch),/STALE_RESULT/);
});
test('switching without credentials is refused and keeps the current session',async()=>{
  const {session}=fixture({restore:async()=>({user_id:A,name:'A',role:'member',must_change_password:false})});
  await session.restore();
  await assert.rejects(session.switchTo({}),/REAUTH_REQUIRED/);
  await assert.rejects(session.switchTo({phone:'13900000000'}),/REAUTH_REQUIRED/);
  await assert.rejects(session.switchTo({password:'x'}),/REAUTH_REQUIRED/);
  assert.equal(session.state,ACCOUNT_STATES.AUTHENTICATED);
});
test('switching is refused before a session exists',async()=>{
  const {session}=fixture();
  await assert.rejects(session.switchTo({phone:'13900000000',password:'x'}),/NOT_AUTHENTICATED/);
});
test('construction refuses incomplete dependencies',()=>{
  assert.throws(()=>createAccountSession({service:{},storage:{},registry,createScope:createAccountScopedStorage}),/INVALID_SERVICE/);
  assert.throws(()=>createAccountSession({service:{restore(){},logout(){}},storage:{},registry}),/INVALID_SCOPE_FACTORY/);
});

// A rejected credential must not leave another account's session recoverable.
test('a failed switch clears the persisted session so a reload cannot return to the old account',async()=>{
  let logouts=0;
  const {session}=fixture({
    restore:async()=>({user_id:A,name:'A',role:'member',must_change_password:false}),
    login:async()=>{throw new Error('手机号或密码不正确');},
    logout:async()=>{logouts++;},
  });
  await session.restore();
  await assert.rejects(session.switchTo({phone:'13900000000',password:'wrong-password'}),/手机号或密码不正确/);
  assert.equal(session.state,ACCOUNT_STATES.ANONYMOUS);
  assert.equal(session.account,null);
  assert.equal(logouts,1);
});
test('a failed login clears any persisted session of a different account',async()=>{
  let logouts=0;
  const {session}=fixture({login:async()=>{throw new Error('手机号或密码不正确');},logout:async()=>{logouts++;}});
  await assert.rejects(session.login('13900000000','wrong-password'),/手机号或密码不正确/);
  assert.equal(session.state,ACCOUNT_STATES.ANONYMOUS);
  assert.equal(logouts,1);
});
test('a superseded switch failure never signs out the account that already won',async()=>{
  let logouts=0;
  let rejectFirst;
  const {session}=fixture({
    restore:async()=>({user_id:A}),
    login:phone=>phone==='first'?new Promise((_,reject)=>{rejectFirst=reject;}):Promise.resolve({user_id:B}),
    logout:async()=>{logouts++;},
  });
  await session.restore();
  const first=session.switchTo({phone:'first',password:'fixture'});
  const second=session.switchTo({phone:'second',password:'fixture'});
  await second;
  rejectFirst(new Error('fixture rejected a stale switch'));
  await assert.rejects(first,/STALE_RESULT/);
  assert.equal(session.account.user_id,B);
  assert.equal(logouts,0);
});
