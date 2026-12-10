// Offline stand-in used only to verify the account flow. It is not an auth
// implementation and must never be used as evidence of production security.
const ok=data=>({data,error:null});
const ACCOUNTS={
  '13800138000':{user_id:'00000000-0000-4000-8000-000000000001',name:'测试甲',role:'member',must_change_password:false},
  '13800138001':{user_id:'00000000-0000-4000-8000-000000000002',name:'测试乙',role:'member',must_change_password:false},
};
const PASSWORD='a-long-enough-password';
export function createFixtureClient(){
  let current=null;
  const listeners=new Set();
  const emit=(event,session)=>{for(const fn of listeners)fn(event,session);};
  return {
    auth:{
      getUser:async()=>ok({user:current?{id:current.user_id}:null}),
      getSession:async()=>ok({session:current?{user:{id:current.user_id}}:null}),
      signInWithPassword:async({phone,password})=>{
        const account=ACCOUNTS[String(phone).replace(/^\+86/,'')]??null;
        if(!account||password!==PASSWORD)return {data:null,error:new Error('手机号或密码不正确')};
        current=account;emit('SIGNED_IN',{user:{id:account.user_id}});
        return ok({user:{id:account.user_id}});
      },
      signOut:async()=>{current=null;emit('SIGNED_OUT',null);return ok(null);},
      onAuthStateChange:handler=>{listeners.add(handler);return {data:{subscription:{unsubscribe(){listeners.delete(handler);}}}};},
    },
    rpc:async name=>ok(name==='easy_v2_me'?current:null),
    functions:{invoke:async()=>ok(null)},
  };
}
