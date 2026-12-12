import test from 'node:test';
import assert from 'node:assert/strict';
import {createAccountService} from '../src/account/account-service.mjs';

// The service keeps its own epoch. These tests exercise that layer directly, not the
// session wrapper, so a race in the authentication service itself is visible.
function client({getUser,getSession,signIn,signOut,rpc,onAuth}={}){
  const ok=data=>({data,error:null});
  return {
    auth:{
      getUser:getUser??(async()=>ok({user:{id:'user-a'}})),
      getSession:getSession??(async()=>ok({session:{user:{id:'user-a'}}})),
      signInWithPassword:signIn??(async()=>ok({user:{id:'user-a'}})),
      signOut:signOut??(async()=>ok(null)),
      onAuthStateChange:onAuth??(()=>({data:{subscription:{unsubscribe(){}}}})),
    },
    rpc:rpc??(async name=>ok(name==='easy_v2_me'?{user_id:'user-a',name:'A',role:'member',must_change_password:false}:null)),
    functions:{invoke:async()=>ok({ok:true,email:'p-test@phone.easypro.local'})},
  };
}
const deferred=()=>{let resolve;const promise=new Promise(r=>{resolve=r;});return {promise,resolve};};
const account={user_id:'user-a',name:'A',role:'member',must_change_password:false};

test('two concurrent logins cannot both land',async()=>{
  const gate=deferred();
  let calls=0;
  const service=createAccountService(client({
    signIn:async()=>{calls++;if(calls===1)await gate.promise;return {data:{user:{id:'user-a'}},error:null};},
  }));
  const first=service.login('13800138000','a-long-enough-password');
  const second=service.login('13800138000','a-long-enough-password');
  gate.resolve();
  const settled=await Promise.allSettled([first,second]);
  assert.equal(settled.filter(r=>r.status==='fulfilled').length,1);
  const rejected=settled.find(r=>r.status==='rejected');
  assert.match(rejected.reason.message,/身份已变化/);
});
test('a logout during an in-flight account read invalidates that read',async()=>{
  const gate=deferred();
  const service=createAccountService(client({
    rpc:async name=>{if(name==='easy_v2_me')await gate.promise;return {data:account,error:null};},
  }));
  const pending=service.me();
  await service.logout();
  gate.resolve();
  await assert.rejects(pending,/身份已变化/);
});
test('a sign-out event invalidates an in-flight account read',async()=>{
  const gate=deferred();
  let emit;
  const service=createAccountService(client({
    onAuth:handler=>{emit=handler;return {data:{subscription:{unsubscribe(){}}}};},
    rpc:async name=>{if(name==='easy_v2_me')await gate.promise;return {data:account,error:null};},
  }));
  service.subscribe(()=>{});
  const pending=service.me();
  emit('SIGNED_OUT',null);
  gate.resolve();
  await assert.rejects(pending,/身份已变化/);
});
test('an account belonging to another identity is refused',async()=>{
  const service=createAccountService(client({rpc:async()=>({data:{user_id:'user-b',name:'B'},error:null})}));
  await assert.rejects(service.me(),/账户未激活或已停用/);
});
test('a missing account row is refused even with a valid session',async()=>{
  const service=createAccountService(client({rpc:async()=>({data:null,error:null})}));
  await assert.rejects(service.me(),/账户未激活或已停用/);
});
test('restore with no session does not query the private interface',async()=>{
  let rpcCalls=0;
  const service=createAccountService(client({
    getSession:async()=>({data:{session:null},error:null}),
    rpc:async()=>{rpcCalls++;return {data:account,error:null};},
  }));
  assert.equal(await service.restore(),null);
  assert.equal(rpcCalls,0);
});
test('a network failure during restore is not treated as a logged-out device',async()=>{
  const service=createAccountService(client({getUser:async()=>({data:null,error:new Error('network')})}));
  await assert.rejects(service.restore(),/network/);
});
test('a login superseded by another login cannot publish its account',async()=>{
  const gate=deferred();
  let calls=0;
  const service=createAccountService(client({
    signIn:async()=>{calls++;if(calls===1)await gate.promise;return {data:{user:{id:'user-a'}},error:null};},
    rpc:async()=>{await Promise.resolve();return {data:account,error:null};},
  }));
  const first=service.login('13800138000','a-long-enough-password');
  await service.logout();
  gate.resolve();
  await assert.rejects(first,/身份已变化/);
});
test('activation delegates to the backend and never clears the gate client-side',async()=>{
  const calls=[];
  const service=createAccountService({
    auth:{
      getUser:async()=>({data:{user:{id:'user-a'}},error:null}),
      getSession:async()=>({data:{session:{user:{id:'user-a'}}},error:null}),
      signInWithPassword:async()=>({data:{user:{id:'user-a'}},error:null}),
      signOut:async arg=>{calls.push(['logout',arg]);return {data:null,error:null};},
      onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}}),
    },
    rpc:async()=>({data:account,error:null}),
    functions:{invoke:async(name,params)=>{calls.push([name,params]);return {data:null,error:null};}},
  });
  await service.activate('a-long-enough-password');
  assert.deepEqual(calls,[['easy-account-activate',{body:{password:'a-long-enough-password'}}],['logout',{scope:'local'}]]);
});
