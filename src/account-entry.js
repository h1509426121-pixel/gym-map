// Formal account entry. Default off: with the flag closed this file does nothing and
// the existing app behaves exactly as before. It never contains a mock login.
import {createAccountSession,accountGateEnabled,ACCOUNT_STATES} from './account/boot.mjs';
import {createAccountScopedStorage} from './account/storage-scope.mjs';
import {createAccountService,validateNewPassword,loginMessage} from './account/account-service.mjs';
import {createPinnedAccountTransport,createAccountCache} from './account/account-cache.mjs';
import {fetchAuthCapabilities,authConfigProblem,authPolicyWarning} from './account/auth-config.mjs';
import {storageRegistry} from './account/registry.mjs';
import {createClient} from '@supabase/supabase-js';

const SUPABASE_URL='https://imamiqvdqyhhxbzabnao.supabase.co';
const SUPABASE_PUBLISHABLE_KEY='sb_publishable_fHXqlbBUM2WFbl2mHdja6w_AqmoT0bW';

const el=(tag,props={},text)=>{const node=document.createElement(tag);Object.assign(node,props);if(text!=null)node.textContent=text;return node;};
const $=id=>document.getElementById(id);

// Account management surface: identity, switching and sign-out only.
function mountAccountCard(host){
  const card=el('section',{className:'journal-card ep-account-card'});card.id='easy-account-card';
  const list=el('div',{className:'ep-list'});
  const arrow=()=>window.EasyIcons?.markup('chevron-right','detail')??'';
  const identity=el('button',{type:'button',className:'ep-row ep-account-identity'});identity.id='easy-account-identity';identity.dataset.settingsOpen='profile';
  const avatar=el('span',{className:'ep-profile-avatar ep-profile-avatar-lg'});avatar.id='easy-account-avatar';avatar.setAttribute('aria-hidden','true');
  const identityText=el('span',{className:'ep-profile-text'});
  const name=el('strong');name.id='easy-account-name';
  const detail=el('small',{className:'journal-history-meta'});detail.id='easy-account-sub';
  identityText.append(name,detail);identity.append(avatar,identityText);identity.insertAdjacentHTML('beforeend','<span class="ep-row-chevron">'+arrow()+'</span>');
  const login=el('button',{type:'button',className:'ep-row'},'登录账户');login.dataset.accountAction='login';login.insertAdjacentHTML('beforeend','<span class="ep-row-chevron">'+arrow()+'</span>');
  const switchBtn=el('button',{type:'button',className:'ep-row'},'切换账户');switchBtn.dataset.accountAction='switch';switchBtn.insertAdjacentHTML('beforeend','<span class="ep-row-chevron">'+arrow()+'</span>');
  const out=el('button',{type:'button',className:'ep-row ep-account-signout'},'退出登录');out.dataset.accountAction='logout';
  const upgrade=el('button',{type:'button',className:'ep-row',hidden:true},'升级账户');
  const changePassword=el('button',{type:'button',className:'ep-row',hidden:true},'修改密码');
  list.append(identity,upgrade,login,changePassword,switchBtn,out);
  const status=el('p',{className:'ep-account-status journal-history-meta'});status.setAttribute('role','status');status.hidden=true;
  card.append(list,status);
  host.append(card);
  return {card,list,identity,login,switchBtn,out,status,upgrade,changePassword};
}

// Standalone login page: brand, phone, password with reveal, local-mode entry.
function mountLogin(dialog){
  const phone=$('easy-login-phone'),password=$('easy-login-password'),reveal=$('easy-login-reveal'),
    form=$('easy-login-form'),submit=$('easy-login-submit'),activate=$('easy-login-activate'),
    activateSubmit=$('easy-login-activate-submit'),newPassword=$('easy-login-new-password'),
    confirmPassword=$('easy-login-confirm-password'),status=$('easy-login-status'),local=$('easy-login-local'),
    title=$('easy-login-title'),
    registerForm=$('easy-login-register'),registerPhone=$('easy-register-phone'),
    registerPassword=$('easy-register-password'),registerConfirm=$('easy-register-confirm'),
    registerSubmit=$('easy-login-register-submit'),registerBack=$('easy-login-register-back'),
    registerLink=$('easy-login-register-link');
  reveal.addEventListener('click',()=>{
    const shown=password.type==='text';
    password.type=shown?'password':'text';
    reveal.textContent=shown?'显示密码':'隐藏密码';
    reveal.setAttribute('aria-pressed',String(!shown));
    password.focus({preventScroll:true});
  });
  return {dialog,phone,password,reveal,form,submit,activate,activateSubmit,newPassword,confirmPassword,status,local,title,
    registerForm,registerPhone,registerPassword,registerConfirm,registerSubmit,registerBack,registerLink};
}

// Stable UI-facing facade for sync conflicts. It contains no DOM and no auth
// logic; it only forwards to the owner-scoped cache API. TRAE owns presentation.
function mountSyncConflictApi(getCache){
  const listeners=new Set();
  const facade={
    list:async()=>{const c=getCache();if(!c)return [];return c.conflictList();},
    get:async id=>{const c=getCache();if(!c)throw Object.assign(new Error('SESSION_CHANGED'),{code:'SESSION_CHANGED'});return c.conflictDetail(id);},
    getLocalSnapshot:async id=>{const c=getCache();if(!c)throw Object.assign(new Error('SESSION_CHANGED'),{code:'SESSION_CHANGED'});return c.conflictSnapshots(id).local;},
    getServerSnapshot:async id=>{const c=getCache();if(!c)throw Object.assign(new Error('SESSION_CHANGED'),{code:'SESSION_CHANGED'});return c.conflictSnapshots(id).server;},
    refresh:async id=>{const c=getCache();if(!c)throw Object.assign(new Error('SESSION_CHANGED'),{code:'SESSION_CHANGED'});return c.conflictRefresh(id);},
    resolve:async(id,choice)=>{
      const c=getCache();if(!c)throw Object.assign(new Error('SESSION_CHANGED'),{code:'SESSION_CHANGED'});
      const result=await c.conflictResolve(id,choice);
      try{window.EasyJournalConflictSettlement?.(id,choice);}catch{}
      // A decision can leave new operations queued in the cache; the journal must
      // push them without waiting for its own polling interval.
      try{window.dispatchEvent(new CustomEvent('easy-sync-conflict-settled',{detail:{id,choice}}));}catch{}
      return result;
    },
    clearResolved:async()=>{const c=getCache();if(!c)return 0;return c.conflictClearResolved();},
    subscribe(listener){
      if(typeof listener!=='function')return()=>{};
      listeners.add(listener);
      return()=>listeners.delete(listener);
    }
  };
  window.EasySyncConflicts=facade;
  window.addEventListener('easy-sync-conflict',event=>{
    for(const listener of listeners){try{listener(event.detail);}catch{}}
  });
  return facade;
}
// The account feature itself can be turned off on this device. Turning it off
// keeps every record where it is; the app simply stops offering accounts.
function mountAccountModeSwitch(host,gate){
  const card=el('section',{className:'journal-card ep-account-card'});card.id='easy-account-mode-card';
  const list=el('div',{className:'ep-list'});
  const row=el('button',{type:'button',className:'ep-row'},gate?'停用账户功能':'启用账户功能');
  row.id='easy-account-mode-toggle';row.dataset.accountMode=gate?'off':'on';
  // The row must not read as "deactivate my account": the switch only changes this device.
  row.insertAdjacentHTML('beforeend','<span class="ep-row-value">仅这台设备</span><span class="ep-row-chevron">'+((window.EasyIcons?.markup('chevron-right','detail'))??'')+'</span>');
  const status=el('p',{className:'ep-account-status journal-history-meta'});status.setAttribute('role','status');status.hidden=true;
  list.append(row);card.append(list,status);host.append(card);
  // 已登录时这一行不出现：它只是把账户功能关掉，并不会退出账户会话，留在这里会让人
  // 以为点一下就退出了。已登录的账户操作只有「退出登录」和「切换账户」。
  const syncVisibility=()=>{row.hidden=Boolean(window.EasyAccountScope?.account);card.hidden=row.hidden&&status.hidden;};
  window.addEventListener('easy-account-access-change',syncVisibility);
  window.EasyAccountScope?.onChange?.(syncVisibility);
  syncVisibility();
  row.addEventListener('click',()=>{
    if(!window.EasyInteraction?.confirm)return;
    void window.EasyInteraction.confirm(gate?'停用后本机记录保持不变，但不再提供登录、云同步与账户隔离。确定停用账户功能？':'启用账户功能后需要登录账户或选择在本机使用。确定启用？').then(ok=>{
      if(!ok)return;
      try{if(gate)localStorage.setItem('easy-pro-account-opt-in','0');else localStorage.removeItem('easy-pro-account-opt-in');}catch{}
      const url=new URL(location.href);url.searchParams.delete('epaccount');location.replace(url.href);
    });
  });
  return {card,row,status};
}

function start(){
  const gate=accountGateEnabled({search:location.search,storage:localStorage});
  const scope=window.EasyAccountScope;
  const settingsDialog=$('easy-settings-dialog');
  const host=settingsDialog?.querySelector('#easy-settings-account-host')??settingsDialog?.querySelector('#easy-settings-scroll');
  const loginDialog=$('easy-login-dialog');
  // Without a settings host or a login page the account feature cannot be
  // offered, so the app must never stay locked behind a transition.
  if(!host||!loginDialog){scope?.setPhase('local');scope?.setBoot('ready');return;}
  const modeSwitch=mountAccountModeSwitch(host,gate);
  if(!gate){
    // 这一行就在它上面：说明不能说「正式账户能力未开放」，否则与「启用账户功能」互相矛盾。
    const offNote=$('easy-account-note');
    if(offNote)offNote.textContent='当前使用本机模式：训练与健康数据只保存在这台设备。需要登录与云同步时，可在上方启用账户功能。';
    scope?.setPhase('local');scope?.setBoot('ready');return;
  }
  const upgradePilot=new URLSearchParams(location.search).get('epupgrade')==='1';
  const note=$('easy-account-note');if(note)note.hidden=true;
  const ui=mountLogin(loginDialog),card=mountAccountCard(host);
  // Keep the rare device-wide account toggle after the account identity/actions.
  host.append(modeSwitch.card);
  const client=createClient(SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY,{auth:{persistSession:true,autoRefreshToken:true}});
  const service=createAccountService(client);
  // The server's own answer about phone sign-in, read once per page load from the public auth
  // settings endpoint. A device whose server has the phone provider switched off is told so
  // before anyone types a password, and 本机模式 stays one tap away.
  let authCaps=null,authProblem=null,authWarning=null,authCheck=null;
  const checkAuthConfig=()=>{
    if(authCheck)return authCheck;
    authCheck=fetchAuthCapabilities({fetch:window.fetch.bind(window),url:SUPABASE_URL,apiKey:SUPABASE_PUBLISHABLE_KEY}).then(caps=>{
      authCaps=caps;authProblem=caps?authConfigProblem(caps):null;authWarning=caps?authPolicyWarning(caps):null;
      window.EasyAccountConfig=Object.freeze({capabilities:caps,problem:authProblem,warning:authWarning});
      return authProblem;
    });
    return authCheck;
  };
  const session=createAccountSession({service,storage:localStorage,registry:storageRegistry,createScope:createAccountScopedStorage});
  const transport=createPinnedAccountTransport({url:SUPABASE_URL,publishableKey:SUPABASE_PUBLISHABLE_KEY,auth:client.auth});
  let cache=null;
  mountSyncConflictApi(()=>cache);
  const openCache=owner=>{
    if(cache?.owner===owner)return;
    closeCache();
    cache=createAccountCache({owner,storage:localStorage,transport,locks:navigator.locks});
    window.EasyAccountCache=cache;
  };
  const closeCache=()=>{
    try{cache?.invalidate();}catch{}
    cache=null;window.EasyAccountCache=null;
  };
  // Signing out must not leave this account's server mirror on the device — but the cache also
  // knows what the server already has, so it is only dropped when nothing is waiting to upload.
  // Unsynced work (journal outbox or staged operations) keeps the cache, and clearForLogout
  // refuses on its own while operations are pending.
  const clearAccountCache=async()=>{
    try{if(hasUnsyncedChanges())return;await cache?.clearForLogout?.();}catch{}
  };
  let busy=false,switching=false,activating=false,changingPassword=false,registering=false,skipped=false;
  let claimEpoch=-1,lastPhone='';
  const upgradePanel=$('easy-login-upgrade'),claim=$('easy-login-claim'),upgradeProfile=$('easy-login-upgrade-profile');
  // Local mode is a deliberate choice, remembered per device until a real sign-in.
  const readLocalMode=()=>{try{return localStorage.getItem('easy-pro-account-local-mode')==='1';}catch{return false;}};
  const writeLocalMode=on=>{try{if(on)localStorage.setItem('easy-pro-account-local-mode','1');else localStorage.removeItem('easy-pro-account-local-mode');}catch{}};
  const homeState=$('easy-account-state');
  const say=(message,error=false)=>{ui.status.textContent=message;ui.status.dataset.state=message?(error?'error':'success'):'';};
  const sayCard=(message,error=false)=>{card.status.textContent=message;card.status.hidden=!message;card.status.dataset.state=error?'error':'success';};
  const live=()=>({authenticated:session.state===ACCOUNT_STATES.AUTHENTICATED&&!session.account?.must_change_password&&
    (!upgradePilot||claimEpoch===session.epoch),account:session.account});

  // Minimal interface for other business modules (health and future views).
  // It reuses this verified session: no second sign-in, no client-supplied owner.
  const accessListeners=new Set();
  let tokenOwner=null,tokenExpiresAt=null;
  const accessState=()=>{
    const {authenticated:verified}=live();
    const owner=verified?(session.account?.user_id?.toLowerCase()??null):null;
    return {owner,profileId:owner?(session.account.legacy_profile_id||owner):null,
      state:session.state,epoch:session.epoch,expiresAt:owner&&owner===tokenOwner?tokenExpiresAt:null,
      role:verified&&typeof session.account?.role==='string'?session.account.role:null,
      // The display name and masked account are already shown in the account card; other modules may read them.
      name:verified&&typeof session.account?.name==='string'?session.account.name:null,
      phoneMask:verified&&typeof session.account?.phone_mask==='string'?session.account.phone_mask:null};
  };
  let lastAccess='';
  const publishAccess=()=>{
    const next=accessState(),signature=JSON.stringify(next);
    if(signature===lastAccess)return;
    lastAccess=signature;
    for(const listener of accessListeners){try{listener(next);}catch{}}
    window.dispatchEvent(new Event('easy-account-access-change'));
  };
  const dateKey=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)?value:null;
  window.EasyAccountAccess=Object.freeze({
    current:()=>({...accessState()}),
    onChange(listener){
      if(typeof listener!=='function')throw new Error('无效的账户监听器');
      accessListeners.add(listener);
      return ()=>accessListeners.delete(listener);
    },
    async readHealth(params={},signal){
      const started=accessState();
      if(!started.owner)throw new Error('请先登录账户');
      const from=dateKey(params.p_from),to=dateKey(params.p_to),limit=params.p_limit;
      if(!from||!to)throw new Error('健康数据日期格式不正确');
      if(!Number.isInteger(limit)||limit<1||limit>500)throw new Error('健康数据读取条数不正确');
      const data=await transport(started.owner,'easy_v2_health_read',{p_from:from,p_to:to,p_limit:limit},signal);
      const after=accessState();
      if(after.owner!==started.owner||after.epoch!==started.epoch)throw new Error('账户已变化，本次健康读取已取消');
      return data;
    },
  });

  function renderAccount(){
    const {authenticated,account}=live();
    card.login.hidden=authenticated;
    card.upgrade.hidden=!upgradePilot||authenticated;
    card.changePassword.hidden=!authenticated;
    card.switchBtn.hidden=!authenticated;
    card.out.hidden=!authenticated;
    if(homeState)homeState.textContent=authenticated?(account?.role==='owner'?'已登录 · 所有者':'已登录'):'本机使用';
    if(note)note.hidden=authenticated;
    if(authenticated&&card.status.dataset.state==='error'){card.status.hidden=true;}
    if(authenticated)reportLegacyGap(account);
  }
  // Legacy records stay isolated until the server confirms the claim. Never hide
  // that silently: say where the records are and how to see them again.
  function reportLegacyGap(account){
    if(!card.status.hidden&&card.status.dataset.state==='error')return;
    try{
      const legacyKey=storageRegistry.training;
      const scopedKey=window.EasyAccountScope.keyFor(account.user_id,legacyKey);
      const legacy=JSON.parse(localStorage.getItem(legacyKey)||'null');
      const own=JSON.parse(localStorage.getItem(scopedKey)||'null');
      const legacyCount=Array.isArray(legacy?.sets)?legacy.sets.length:0;
      const ownCount=Array.isArray(own?.sets)?own.sets.length:0;
      if(legacyCount>0&&ownCount===0){
        card.status.textContent='本机旧记录尚未迁入此账户（需管理员完成档案认领）。原记录仍保存在本机，退出登录后可在本机模式查看。';
        card.status.hidden=false;card.status.dataset.state='';
        if(homeState)homeState.textContent='已登录 · 本机旧记录待迁移';
      }
    }catch{}
  }
  const render=()=>{
    const {authenticated,account}=live();
    if(authenticated){
      const {scope}=session.requireSession();
      // A verified identity that is not the one this device was previewing means the stored
      // session changed underneath us. The previous account's unsynced records stay where they
      // are: never merged into this account, never dropped.
      const previewed=window.EasyAccountScope.previewOwner;
      if(previewed&&previewed!==account.user_id.toLowerCase())sayCard('这台设备的登录已切换到另一个账户；原账户未同步的记录仍保留在本机。',true);
      // The cache must exist before the owner change so the business layer can
      // read and sync the new scope immediately.
      try{openCache(account.user_id.toLowerCase());}catch{closeCache();}
      // Select the account's preserved training profile before the scope activates.
      // A fresh phone account has no legacy alias: its default profile "我" lives
      // under the account id itself.
      try{
        const pid=typeof account.legacy_profile_id==='string'&&account.legacy_profile_id?account.legacy_profile_id:account.user_id;
        localStorage.setItem(window.EasyAccountScope.keyFor(account.user_id,storageRegistry.selectedTrainee),pid);
      }catch{}
      window.EasyAccountScope.setOwner(account.user_id);void scope;
      window.EasyAccountScope.setPhase('account');
      // Identity and data are settled now: real empty states may be shown again.
      window.EasyAccountScope.setPreviewOwner(null);
      window.EasyAccountScope.setBoot('ready');
    }else{
      closeCache();
      window.EasyAccountScope.setOwner(null);
      // A definite sign-out returns to local mode. An unverified session, a
      // pending activation or an in-flight switch keeps private data locked.
      const state=session.state;
      const local=state===ACCOUNT_STATES.ANONYMOUS||state===ACCOUNT_STATES.DISABLED||(readLocalMode()&&state!==ACCOUNT_STATES.SWITCHING);
      window.EasyAccountScope.setPhase(local?'local':'locked');
      // Boot state: while the identity is still being confirmed (or a switch is in flight)
      // no view may present a real empty state; a session that could not be verified says so.
      window.EasyAccountScope.setBoot(local?'ready':(state===ACCOUNT_STATES.UNVERIFIED?'unverified':'pending'));
      // Switching accounts or leaving one must never show the previous account's data,
      // not even for a frame: drop the read-only preview identity immediately.
      if(local||state===ACCOUNT_STATES.SWITCHING)window.EasyAccountScope.setPreviewOwner(null);
    }
    renderAccount();
    publishAccess();
  };
  // Logout must never discard unsynced records. Two queues exist during the
  // account transition: the account cache (server rows and expected_seq) and the
  // journal's durable outbox. Either one blocks logout; an unreadable queue also
  // blocks it, because silently dropping it would lose records.
  const hasUnsyncedChanges=()=>{
    const owner=session.account?.user_id;
    if(!owner)return false;
    try{
      const raw=localStorage.getItem('easy-pro-account-v2:'+owner.toLowerCase());
      if(raw!==null){
        const state=JSON.parse(raw);
        if(!state||typeof state!=='object'||!state.pending||typeof state.pending!=='object')return true;
        if(Object.keys(state.pending).length>0)return true;
      }
      const scoped=base=>window.EasyAccountScope.keyFor(owner,base);
      const trainingRaw=localStorage.getItem(scoped(storageRegistry.training));
      if(trainingRaw!==null){
        const data=JSON.parse(trainingRaw);
        if(!data||typeof data!=='object')return true;
        if(data._syncOutbox&&typeof data._syncOutbox==='object'&&Object.keys(data._syncOutbox).length>0)return true;
      }
      const queueRaw=localStorage.getItem(scoped(storageRegistry.syncQueue));
      if(queueRaw!==null){
        const queue=JSON.parse(queueRaw);
        if(queue&&typeof queue==='object'&&Object.keys(queue).length>0)return true;
      }
      return false;
    }catch{return true;}
  };
  // Keep operational codes out of the interface; only actionable text is shown.
  // A network failure is never reported as a wrong password.
  const friendly=error=>{
    const code=String(error?.code??'');
    if(code==='UNSYNCED_CHANGES')return '还有记录尚未同步，请联网后再退出。';
    if(code==='REAUTH_REQUIRED')return '请输入目标账户的数字账号与密码。';
    if(code==='NOT_AUTHENTICATED')return '请先登录账户。';
    return loginMessage(error);
  };
  // A stalled network must never leave the form disabled forever.
  const LOGIN_TIMEOUT_MS=20000;
  const withTimeout=(promise,ms=LOGIN_TIMEOUT_MS)=>{
    let timer;
    const guard=new Promise((_,reject)=>{timer=setTimeout(()=>reject(Object.assign(new Error('登录超时'),{code:'LOGIN_TIMEOUT'})),ms);});
    return Promise.race([promise,guard]).finally(()=>clearTimeout(timer));
  };
  const run=async(action)=>{try{await action();}catch(error){sayCard(friendly(error),true);}finally{render();}};

  function setFormBusy(on,label){
    const submit=activating?ui.activateSubmit:registering?ui.registerSubmit:ui.submit;
    busy=on;
    // A server that cannot sign anyone in keeps the button disabled; 本机模式 is unaffected.
    submit.disabled=on||(!activating&&!registering&&Boolean(authProblem));
    submit.dataset.state=on?'loading':'';
    submit.textContent=on?(label||'处理中…'):(activating?'设置密码':(registering?'注册并登录':(switching?'切换账户':'登录')));
    ui.phone.readOnly=on;ui.password.readOnly=on;ui.local.disabled=on;
    ui.newPassword.readOnly=on;ui.confirmPassword.readOnly=on;
    ui.registerPhone.readOnly=on;ui.registerPassword.readOnly=on;ui.registerConfirm.readOnly=on;
    ui.registerBack.disabled=on;ui.registerLink.disabled=on;
  }
  function openLogin(mode='login'){
    // Never stack the sign-in page on top of the settings dialog.
    const settings=$('easy-settings-dialog');
    if(settings?.open)settings.close();
    switching=mode==='switch';
    activating=false;
    changingPassword=false;
    registering=false;
    upgradePanel.hidden=true;
    ui.title.textContent=mode==='upgrade'?'升级你的 Easy Pro 账户':'Easy Pro';
    ui.local.textContent=mode==='upgrade'?'暂时继续使用':'继续本机使用';
    ui.form.hidden=false;ui.activate.hidden=true;ui.activate.reset();
    ui.registerForm.hidden=true;
    ui.registerPhone.value='';ui.registerPassword.value='';ui.registerConfirm.value='';
    ui.password.value='';ui.password.type='password';ui.reveal.textContent='显示密码';ui.reveal.setAttribute('aria-pressed','false');
    setFormBusy(false);
    say(mode==='upgrade'?'保留已有训练记录，开启云端同步。':switching?'请输入目标账户的数字账号与密码。':'');
    if(!loginDialog.open){loginDialog.showModal();
      // showModal() focuses the first field, which would raise the soft keyboard on a phone
      // before the person has chosen between signing in and staying local. The first screen
      // stays calm until they tap a field.
      const focused=document.activeElement;if(focused&&focused.matches?.('input,textarea'))focused.blur();
    }
    window.EasyViewport?.schedule();
    // Never make someone type credentials the server will refuse: ask the server first.
    void checkAuthConfig().then(problem=>{
      if(!problem||!loginDialog.open||busy)return;
      say(problem.message,true);
      setFormBusy(false);
    });
  }
  // Self-service registration: a numeric account id + self-chosen password. The account
  // is created by the server flow, then the same credentials sign the person in.
  function openRegister(){
    const settings=$('easy-settings-dialog');
    if(settings?.open)settings.close();
    switching=false;
    activating=false;
    changingPassword=false;
    registering=true;
    upgradePanel.hidden=true;
    ui.title.textContent='注册 Easy Pro 账户';
    ui.form.hidden=true;ui.activate.hidden=true;ui.activate.reset();
    ui.registerForm.hidden=false;
    ui.registerPhone.value='';ui.registerPassword.value='';ui.registerConfirm.value='';
    setFormBusy(false);
    say('设置数字账号和密码，注册后立即登录。');
    if(!loginDialog.open){loginDialog.showModal();
      const focused=document.activeElement;if(focused&&focused.matches?.('input,textarea'))focused.blur();
    }
    window.EasyViewport?.schedule();
  }
  function showActivation(change=false){
    activating=true;
    changingPassword=change;
    registering=false;
    upgradePanel.hidden=true;
    if(change)ui.title.textContent='修改密码';
    ui.form.hidden=true;ui.activate.hidden=false;ui.registerForm.hidden=true;
    ui.newPassword.value='';ui.confirmPassword.value='';
    setFormBusy(false);
    say('');
    ui.newPassword.focus({preventScroll:true});
  }
  // Restore may only auto-open the page when the user has not chosen local mode.
  function promptLoginWhenAnonymous(){
    if(live().authenticated)return;
    if(skipped||readLocalMode())return;
    if(upgradePilot&&navigator.onLine===false)return;
    // An unverified session is a network problem, not a signed-out device.
    if(session.state===ACCOUNT_STATES.UNVERIFIED){sayCard('暂时无法确认登录状态，本机记录不受影响。',true);return;}
    openLogin(upgradePilot?'upgrade':'login');
    if(session.account?.must_change_password&&!session.account.activation_expired)showActivation();
  }

  async function confirmUpgrade(apply=false){
    if(!upgradePilot)return true;
    const account=session.account,epoch=session.epoch;
    if(!account||account.must_change_password||navigator.onLine===false)return false;
    try{
      const result=await transport(account.user_id,'easy_v2_legacy_upgrade',{p_apply:apply});
      if(epoch!==session.epoch)return false;
      if(result.state==='claimed'){
        claimEpoch=epoch;
        upgradePanel.hidden=true;
        return true;
      }
      openLogin('upgrade');
      if(result.state==='ready'){
        ui.form.hidden=true;
        upgradeProfile.textContent=result.label||'已核验的旧档案';
        upgradePanel.hidden=false;
      }else say('没有可认领的档案，请联系管理员。',true);
    }catch{
      if(epoch===session.epoch)say('暂时无法核验档案。原记录已保留，请稍后重试或联系管理员。',true);
    }
    return false;
  }
  claim.addEventListener('click',async()=>{
    if(claim.disabled)return;
    claim.disabled=true;
    try{
      if(await confirmUpgrade(true)){
        render();
        if(loginDialog.open)loginDialog.close();
      }
    }finally{claim.disabled=false;}
  });

  async function submitLogin(phone,password){
    setFormBusy(true,switching?'切换中…':'登录中…');
    const target=switching;
    try{
      const pending=target?session.switchTo({phone,password}):session.login(phone,password);
      render();
      const result=await withTimeout(pending);
      lastPhone=phone;
      ui.password.value='';
      skipped=false;writeLocalMode(false);
      if(result.account?.must_change_password===true){
        if(result.account.activation_expired===true){say('激活凭证已过期，请联系管理员获取新凭证。',true);await clearAccountCache();await run(()=>session.logout({hasUnsyncedChanges:()=>false}));return;}
        showActivation();
        return;
      }
      if(!await confirmUpgrade()){setFormBusy(false);render();return;}
      ui.submit.dataset.state='success';ui.submit.textContent=target?'已切换':'已登录';
      render();
      await new Promise(resolve=>setTimeout(resolve,240));
      if(loginDialog.open)loginDialog.close();
    }catch(error){
      setFormBusy(false);
      // 切换失败后原账户会话按安全设计已经退出。继续留在「切换账户」模式只会让下一次
      // 提交反复提示「请先登录账户」：回到普通登录，让用户直接登录目标账户。
      if(target&&(error?.code==='NOT_AUTHENTICATED'||session.state==='anonymous')){
        switching=false;
        say('切换失败：原账户已退出登录。请重新输入目标账户完成登录。',true);
        render();
        return;
      }
      // Keep the phone number so a retry is one change away.
      say(friendly(error),true);
      render();
    }
  }
  ui.form.addEventListener('submit',event=>{
    event.preventDefault();
    if(busy)return;
    if(authProblem){say(authProblem.message,true);return;}
    const phone=ui.phone.value.trim(),password=ui.password.value;
    if(!phone){say('请输入数字账号或邮箱。',true);ui.phone.focus({preventScroll:true});return;}
    if(!password){say('请输入密码。',true);ui.password.focus({preventScroll:true});return;}
    void submitLogin(phone,password);
  });
  ui.registerLink.addEventListener('click',()=>{if(!busy)openRegister();});
  ui.registerBack.addEventListener('click',()=>{if(!busy)openLogin('login');});
  ui.registerForm.addEventListener('submit',event=>{
    event.preventDefault();
    if(busy)return;
    if(authProblem){say(authProblem.message,true);return;}
    const phone=ui.registerPhone.value.trim().replace(/[\s-]/g,'');
    const password=ui.registerPassword.value,confirm=ui.registerConfirm.value;
    if(!phone){say('请输入数字账号。',true);ui.registerPhone.focus({preventScroll:true});return;}
    if(!/^\d{11}$/.test(phone)){say('请输入 11 位数字账号。',true);ui.registerPhone.focus({preventScroll:true});return;}
    try{validateNewPassword(password);}
    catch(error){say(error.message,true);ui.registerPassword.focus({preventScroll:true});return;}
    if(password!==confirm){say('两次输入的密码不一致。',true);ui.registerConfirm.focus({preventScroll:true});return;}
    setFormBusy(true,'注册中…');
    void (async()=>{
      try{
        await withTimeout(service.register(phone,password));
        await submitLogin(phone,password);
      }catch(error){setFormBusy(false);say(friendly(error),true);}
    })();
  });
  ui.activate.addEventListener('submit',event=>{
    event.preventDefault();
    if(busy)return;
    const next=ui.newPassword.value,confirm=ui.confirmPassword.value;
    if(next!==confirm){say('两次输入的密码不一致。',true);ui.confirmPassword.focus({preventScroll:true});return;}
    try{validateNewPassword(next);}catch(error){say(error.message,true);ui.newPassword.focus({preventScroll:true});return;}
    setFormBusy(true,'保存中…');
    void (async()=>{
      try{
        if(changingPassword){
          await withTimeout(service.changePassword(next));
          ui.activate.reset();setFormBusy(false);loginDialog.close();
          return;
        }
        const phone=lastPhone||ui.phone.value.trim();
        await withTimeout(service.activate(next));
        await clearAccountCache();
        try{await session.logout({hasUnsyncedChanges});}catch{}
        activating=false;
        ui.activate.reset();ui.activate.hidden=true;ui.form.hidden=false;
        setFormBusy(false);
        if(phone){await submitLogin(phone,next);return;}
        say('密码已设置，请用新密码登录。');
        render();
      }catch(error){setFormBusy(false);say(friendly(error),true);}
    })();
  });
  ui.local.addEventListener('click',()=>{
    if(busy)return;
    skipped=true;writeLocalMode(true);
    say('');
    if(loginDialog.open)loginDialog.close();
    render();
  });
  card.login.addEventListener('click',()=>{writeLocalMode(false);openLogin('login');});
  card.upgrade.addEventListener('click',()=>{writeLocalMode(false);openLogin('upgrade');});
  card.changePassword.addEventListener('click',()=>{openLogin();showActivation(true);});
  card.switchBtn.addEventListener('click',()=>{
    if(window.GymJournal?.writing?.()){sayCard('请先结束当前训练记录，再切换账户。',true);return;}
    if(hasUnsyncedChanges()){sayCard('还有记录尚未同步，请联网后再切换。',true);return;}
    openLogin('switch');
  });
  card.out.addEventListener('click',()=>run(async()=>{
    // The verified session and view close; local records stay untouched.
    await clearAccountCache();
    const pending=session.logout({hasUnsyncedChanges});
    render();
    await pending;
    if(upgradePilot){writeLocalMode(false);openLogin('login');return;}
    skipped=true;writeLocalMode(true);
    sayCard('已退出登录，本机记录仍然保留。');
  }));
  service.subscribe((event,owner,expiresAt)=>{
    tokenOwner=owner?.toLowerCase()??null;
    tokenExpiresAt=Number.isFinite(expiresAt)?expiresAt*1000:null;
    if(event==='SIGNED_OUT'||(event==='SIGNED_IN'&&session.account&&session.account.user_id.toLowerCase()!==tokenOwner))
      session.invalidate();
    render();
  });
  // A rejected token must not leave the private view open on a dead session.
  window.addEventListener('easy-account-session-invalid',()=>{
    void run(async()=>{await clearAccountCache();const pending=session.logout({hasUnsyncedChanges:()=>false});render();await pending;})
      .then(()=>{sayCard('登录已失效，请重新登录。',true);openLogin('login');say('登录已失效，请重新登录。',true);});
  });

  // A cloud answer that rejects the session must stop writes at once; a transport failure must
  // not: the stored identity keeps owning its own namespace and its records stay usable.
  const afterRestore=()=>{
    if(session.restoreReason==='session_invalid'){
      window.EasyAccountScope.setPreviewWritable(false);
      sayCard('登录已失效：未同步的记录仍保存在本机，重新登录后可继续同步。',true);
    }else if(session.restoreReason==='network'){
      sayCard('暂时连不上云端：记录先保存在本机，联网后继续同步。');
    }
  };
  // Does this device's local cache really belong to that identity? The mirror carries its own
  // owner and the training store must be structurally sound. Anything else stays read-only.
  const localCacheOwnedBy=id=>{
    const owner=String(id).toLowerCase();
    try{
      const mirror=localStorage.getItem('easy-pro-account-v2:'+owner);
      if(mirror!==null){const state=JSON.parse(mirror);if(!state||typeof state!=='object'||state.schema!==1||state.owner_id!==owner)return false;}
      const training=localStorage.getItem(window.EasyAccountScope.keyFor(id,storageRegistry.training));
      if(training!==null){
        const data=JSON.parse(training);
        if(!data||typeof data!=='object'||!Array.isArray(data.profiles))return false;
        if(data._syncOutbox!==undefined&&(!data._syncOutbox||typeof data._syncOutbox!=='object'||Array.isArray(data._syncOutbox)))return false;
      }
      return true;
    }catch{return false;}
  };
  function restoreSession(){
    if(session.state===ACCOUNT_STATES.RESTORING)return;
    void session.restore().then(()=>{afterRestore();render();promptLoginWhenAnonymous();}).catch(()=>{render();});
  }
  window.addEventListener('online',()=>{
    if(session.state===ACCOUNT_STATES.UNVERIFIED&&!skipped&&!readLocalMode())restoreSession();
  });
  render();
  // Cold start: before the identity is confirmed, remember which identity this device's stored
  // session belongs to, so a slow or offline start can read that account's own cache instead of
  // showing an empty app. Writing into that namespace is granted only when the local cache
  // really belongs to that identity; cloud verification and sync still run in the background.
  void service.localIdentity?.().then(id=>{
    if(!id)return;
    if(session.state===ACCOUNT_STATES.AUTHENTICATED||session.state===ACCOUNT_STATES.SWITCHING||readLocalMode())return;
    // The profile this identity selected when it was last verified (legacy_profile_id or the
    // account id), written by render() above. Never inferred from a name.
    let pid=null;
    try{pid=localStorage.getItem(window.EasyAccountScope.keyFor(id,storageRegistry.selectedTrainee));}catch{}
    window.EasyAccountScope.setPreviewOwner(id,pid);
    if(localCacheOwnedBy(id))window.EasyAccountScope.setPreviewWritable(true);
  }).catch(()=>{});
  void session.restore().then(async()=>{
    afterRestore();
    if(upgradePilot&&session.account&&!session.account.must_change_password){
      if(await confirmUpgrade())render();
      else if(!loginDialog.open&&!readLocalMode())promptLoginWhenAnonymous();
      return;
    }
    render();promptLoginWhenAnonymous();
  }).catch(()=>{sayCard('暂时无法确认登录状态，本机记录不受影响。',true);render();});
  if(document.readyState!=='complete')window.addEventListener('load',()=>{if(!loginDialog.open)return;window.EasyViewport?.schedule();},{once:true});
}

if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});
else start();
