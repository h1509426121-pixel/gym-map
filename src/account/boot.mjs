// Account session integration: gate, epoch guard, scope lifecycle and protected state.
// Pure logic with injected dependencies so it is testable without a browser.
//
// The account system is opt-in. The stable legacy entry stays the default until the
// production cutover is approved.
const fail=code=>Object.assign(new Error(code),{code});

export const ACCOUNT_STATES=Object.freeze({DISABLED:'disabled',ANONYMOUS:'anonymous',RESTORING:'restoring',SWITCHING:'switching',AUTHENTICATED:'authenticated',UNVERIFIED:'unverified'});

export function accountGateEnabled({search='',storage}={}){
  if(typeof search==='string'){
    try{const params=new URLSearchParams(search);if(params.get('epaccount')==='1')return true;if(params.get('epaccount')==='0')return false;}catch{}
  }
  try{
    // A remembered local-mode choice keeps the account entry unmounted, exactly
    // like a closed opt-in flag.
    if(storage?.getItem('easy-pro-account-local-mode')==='1')return false;
    return storage?.getItem('easy-pro-account-opt-in')==='1';
  }catch{return false;}
}

export function createAccountSession({service,storage,registry,createScope,prefix}){
  if(!service||typeof service.restore!=='function'||typeof service.logout!=='function')throw fail('INVALID_SERVICE');
  if(typeof createScope!=='function')throw fail('INVALID_SCOPE_FACTORY');
  let epoch=0,state=ACCOUNT_STATES.ANONYMOUS,account=null,scope=null;

  const assertCurrent=started=>{if(started!==epoch)throw fail('STALE_RESULT');};
  const dropScope=()=>{if(scope){try{scope.freeze();}catch{}scope=null;}};
  const lock=next=>{dropScope();account=null;state=next;};

  return Object.freeze({
    get state(){return state;},
    get account(){return account;},
    get scope(){return scope;},
    get epoch(){return epoch;},
    // Restore never exposes data before the session is verified. Starting a restore
    // supersedes any earlier in-flight work, so only the latest result may land.
    async restore(){
      const started=++epoch;
      state=ACCOUNT_STATES.RESTORING;account=null;dropScope();
      let restored;
      try{restored=await service.restore();}
      catch{assertCurrent(started);state=ACCOUNT_STATES.UNVERIFIED;return {state};}
      assertCurrent(started);
      if(!restored){state=ACCOUNT_STATES.ANONYMOUS;return {state};}
      account=restored;
      scope=createScope({owner:restored.user_id,storage,registry,prefix});
      state=ACCOUNT_STATES.AUTHENTICATED;
      return {state,account};
    },
    async login(phone,password){
      const started=++epoch;
      let result;
      try{result=await service.login(phone,password);}
      catch(error){
        // A rejected credential must never leave a different account's persisted
        // session behind: a refresh would silently return to it.
        if(started===epoch){lock(ACCOUNT_STATES.ANONYMOUS);try{await service.logout();}catch{}}
        throw error;
      }
      assertCurrent(started);
      dropScope();
      account=result;
      scope=createScope({owner:result.user_id,storage,registry,prefix});
      state=ACCOUNT_STATES.AUTHENTICATED;
      return {state,account};
    },
    // Switching accounts requires re-verifying the target account's password.
    // The previous scope is frozen and the session fails closed to anonymous if the
    // target credentials are rejected, so no stale scope can survive the attempt.
    // The persisted session is cleared as well: a failed switch must not be
    // recoverable by reloading the page.
    async switchTo({phone,password}={}){
      if(state!==ACCOUNT_STATES.AUTHENTICATED&&state!==ACCOUNT_STATES.SWITCHING)throw fail('NOT_AUTHENTICATED');
      if(typeof phone!=='string'||!phone||typeof password!=='string'||!password)throw fail('REAUTH_REQUIRED');
      const started=++epoch;
      lock(ACCOUNT_STATES.SWITCHING);
      let result;
      try{result=await service.login(phone,password);}
      catch(error){
        if(started!==epoch)throw fail('STALE_RESULT');
        lock(ACCOUNT_STATES.ANONYMOUS);
        try{await service.logout();}catch{}
        throw error;
      }
      assertCurrent(started);
      dropScope();
      account=result;
      scope=createScope({owner:result.user_id,storage,registry,prefix});
      state=ACCOUNT_STATES.AUTHENTICATED;
      return {state,account};
    },
    requireSession(){
      if(state!==ACCOUNT_STATES.AUTHENTICATED||!account||!scope)throw fail('SESSION_REQUIRED');
      return {account,scope};
    },
    // Any async work must present the epoch it started with.
    guard(started){return ()=>assertCurrent(started);},
    currentEpoch:()=>epoch,
    invalidate(){
      if(state===ACCOUNT_STATES.ANONYMOUS)return;
      epoch++;
      lock(ACCOUNT_STATES.ANONYMOUS);
    },
    async logout({hasUnsyncedChanges=()=>false}={}){
      if(state===ACCOUNT_STATES.AUTHENTICATED&&hasUnsyncedChanges())throw fail('UNSYNCED_CHANGES');
      epoch++;
      lock(ACCOUNT_STATES.ANONYMOUS);
      await service.logout();
      return {state};
    },
  });
}
