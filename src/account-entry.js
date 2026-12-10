// Formal account entry. Default off: with the flag closed this file does nothing and
// the existing app behaves exactly as before. It never contains a mock login.
import {createAccountSession,accountGateEnabled,ACCOUNT_STATES} from './account/boot.mjs';
import {createAccountScopedStorage} from './account/storage-scope.mjs';
import {createAccountService} from './account/account-service.mjs';
import {createPinnedAccountTransport,createAccountCache} from './account/account-cache.mjs';
import {storageRegistry} from './account/registry.mjs';
import {createClient} from '@supabase/supabase-js';

const SUPABASE_URL='https://imamiqvdqyhhxbzabnao.supabase.co';
const SUPABASE_PUBLISHABLE_KEY='sb_publishable_fHXqlbBUM2WFbl2mHdja6w_AqmoT0bW';

function mount(root){
  const el=(tag,props={},text)=>{const node=document.createElement(tag);Object.assign(node,props);if(text!=null)node.textContent=text;return node;};
  const box=el('section',{className:'journal-card'});box.id='easy-account-card';
  const title=el('h3',{},'个人账户');
  const status=el('p',{className:'journal-history-meta'});status.setAttribute('role','status');
  const form=el('form',{className:'easy-account-form',hidden:true});
  const phone=el('input',{name:'username',type:'tel',required:true,autocomplete:'username',placeholder:'手机号'});phone.setAttribute('aria-label','手机号');
  const password=el('input',{name:'password',type:'password',required:true,autocomplete:'current-password',placeholder:'密码'});password.setAttribute('aria-label','密码');
  const passwordRow=el('div',{className:'easy-account-password-row'});
  const showPassword=el('button',{type:'button',className:'journal-quiet'},'显示密码');
  const revealPassword=visible=>{
    password.type=visible?'text':'password';
    showPassword.textContent=visible?'隐藏密码':'显示密码';
    showPassword.setAttribute('aria-pressed',String(visible));
  };
  revealPassword(false);
  showPassword.addEventListener('click',()=>revealPassword(password.type==='password'));
  passwordRow.append(password,showPassword);
  const submit=el('button',{type:'submit',className:'journal-primary'},'登录');
  form.append(phone,passwordRow,submit);
  const info=el('div',{hidden:true});
  const who=el('p',{className:'journal-history-meta'});
  const out=el('button',{type:'button'},'退出登录');out.className='journal-quiet';
  const sw=el('button',{type:'button'},'切换账户');sw.className='journal-quiet';
  info.append(who,out,sw);
  box.append(title,status,form,info);
  root.prepend(box);
  return {box,status,form,info,phone,password,submit,who,out,sw,revealPassword};
}

function start(){
  if(!accountGateEnabled({search:location.search,storage:localStorage}))return;
  const dialog=document.getElementById('easy-settings-dialog');
  const host=dialog?.querySelector('#easy-settings-scroll')??dialog;
  const entry=document.getElementById('easy-account-entry-slot');
  const opening=document.getElementById('easy-account-opening');
  const avatar=document.getElementById('easy-person-avatar');
  if(!host||!entry||!opening)return;
  const ui=mount(host);
  const client=createClient(SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY,{auth:{persistSession:true,autoRefreshToken:true}});
  const service=createAccountService(client);
  const session=createAccountSession({service,storage:localStorage,registry:storageRegistry,createScope:createAccountScopedStorage});
  const transport=createPinnedAccountTransport({url:SUPABASE_URL,publishableKey:SUPABASE_PUBLISHABLE_KEY,auth:client.auth});
  let cache=null;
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
  const say=(message,error=false)=>{
    ui.status.textContent=message;
    ui.status.hidden=!message;
    ui.status.dataset.state=message&&error?'error':'';
  };
  let switching=false, transition='', busy=false, restoring=true;

  // Minimal interface for other business modules (health and future views).
  // It reuses this verified session: no second sign-in, no client-supplied owner.
  const accessListeners=new Set();
  const accessState=()=>({
    owner:!transition&&session.state===ACCOUNT_STATES.AUTHENTICATED?(session.account?.user_id??null):null,
    state:transition||session.state,
    epoch:session.epoch,
  });
  let lastAccess='';
  const publishAccess=()=>{
    const next=accessState(),signature=next.owner+'|'+next.state+'|'+next.epoch;
    if(signature===lastAccess)return;
    lastAccess=signature;
    for(const listener of accessListeners){try{listener(next);}catch{}}
  };
  const dateKey=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)?value:null;
  window.EasyAccountAccess=Object.freeze({
    current:()=>({...accessState()}),
    onChange(listener){
      if(typeof listener!=='function')throw new Error('无效的账户监听器');
      accessListeners.add(listener);
      return ()=>accessListeners.delete(listener);
    },
    async readHealth(params={}){
      const started=accessState();
      if(!started.owner)throw new Error('请先登录账户');
      const from=dateKey(params.p_from),to=dateKey(params.p_to),limit=params.p_limit;
      if(!from||!to)throw new Error('健康数据日期格式不正确');
      if(!Number.isInteger(limit)||limit<1||limit>500)throw new Error('健康数据读取条数不正确');
      const {data,error}=await client.rpc('easy_v2_health_read',{p_from:from,p_to:to,p_limit:limit});
      if(error)throw Object.assign(new Error(error.message||'健康数据读取失败'),{code:error.code});
      const after=accessState();
      if(after.owner!==started.owner||after.epoch!==started.epoch)throw new Error('账户已变化，本次健康读取已取消');
      return data;
    },
  });

  const render=()=>{
    const authenticated=Boolean(accessState().owner);
    document.documentElement.dataset.accountLocked=String(!authenticated);
    ui.box.hidden=!authenticated;
    const target=authenticated?ui.box:entry;
    if(ui.form.parentElement!==target)target.append(ui.form,ui.status);
    opening.hidden=!restoring&&!transition;
    opening.textContent=transition==='switching'?'正在切换账户…':transition==='signing-out'?'正在退出账户…':'正在恢复会话…';
    ui.form.hidden=Boolean(restoring||transition)||(authenticated&&!switching)||(!authenticated&&navigator.onLine===false);
    ui.info.hidden=!authenticated;
    ui.submit.disabled=busy;
    ui.sw.disabled=busy;
    ui.out.disabled=busy;
    ui.submit.textContent=switching?'验证并切换':'登录';
    if(authenticated){
      const {account,scope}=session.requireSession();
      ui.who.textContent=(account.name??'')+' · '+(account.role==='owner'?'所有者':'成员');
      // The cache must exist before the owner change so the business layer can
      // read and sync the new scope immediately.
      try{openCache(account.user_id.toLowerCase());}catch{closeCache();}
      // Select the account's preserved training profile before the scope activates.
      try{
        if(typeof account.legacy_profile_id==='string'&&account.legacy_profile_id)
          localStorage.setItem(window.EasyAccountScope.keyFor(account.user_id,storageRegistry.selectedTrainee),account.legacy_profile_id);
      }catch{}
      window.EasyAccountScope.setOwner(account.user_id);void scope;
      if(avatar){
        const name=account.name||'账户';
        avatar.textContent=[...name][0];
        avatar.setAttribute('aria-label','个人账户 · '+name);
      }
    }else{
      closeCache();
      window.EasyAccountScope.setOwner(null);
    }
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
  // Switching requires the target credentials, so the form must be usable again.
  // Keep operational codes out of the interface; only actionable text is shown.
  const friendly=error=>{
    const code=String(error?.code??error?.message??''),message=String(error?.message??'');
    if(code==='UNSYNCED_CHANGES')return '还有记录尚未同步，请联网后再退出。';
    if(code==='ACCOUNT_SWITCH_PENDING')return '还有记录待同步或输入未保存，请先处理后再切换账户。';
    if(code==='REAUTH_REQUIRED')return '请输入目标账户的手机号与密码。';
    if(code==='NOT_AUTHENTICATED')return '请先登录账户。';
    if(/invalid login credentials/i.test(message))return '手机号或密码不正确。';
    if(/phone.*(valid|format)|invalid.*phone/i.test(message))return '手机号格式不正确。';
    if(/fetch|network|timeout|abort/i.test(message+code))return '网络连接失败，请稍后重试。';
    return message||'操作失败';
  };
  const run=async(action)=>{
    if(busy||restoring)return;
    busy=true;
    render();
    try{await action();say('');switching=false;}
    catch(error){say(friendly(error),true);}
    finally{busy=false;transition='';ui.password.value='';ui.revealPassword(false);render();}
  };
  const switchAccount=async(phone,password)=>{
    if(hasUnsyncedChanges()||window.GymJournal.accountSwitchBlocked())throw new Error('ACCOUNT_SWITCH_PENDING');
    transition='switching';
    render();
    await session.switchTo({phone,password});
  };
  const signOut=async(force=false)=>{
    if(!force&&hasUnsyncedChanges())throw new Error('UNSYNCED_CHANGES');
    transition='signing-out';
    render();
    await session.logout();
  };
  ui.form.addEventListener('submit',event=>{
    event.preventDefault();
    const phone=ui.phone.value,password=ui.password.value;
    void run(()=>switching?switchAccount(phone,password):session.login(phone,password));
  });
  ui.out.addEventListener('click',()=>void run(()=>signOut()));
  ui.sw.addEventListener('click',()=>{
    switching=!switching;
    say(switching?'请输入目标账户手机号与密码':'');
    render();
    if(switching)window.EasyViewport.focus(ui.phone);
  });
  service.subscribe(()=>render());
  // A rejected token must not leave the private view open on a dead session.
  // Local records are kept; only the verified session and in-memory view close.
  window.addEventListener('easy-account-session-invalid',()=>{
    if(!accessState().owner||busy)return;
    void run(()=>signOut(true))
      .then(()=>say('登录已失效，请重新登录',true));
  });

  async function restoreSession(){
    restoring=true;
    render();
    try{
      const result=await session.restore();
      if(navigator.onLine===false) say('暂时离线，联网后恢复会话。');
      else if(result.state===ACCOUNT_STATES.UNVERIFIED) say('暂时无法确认会话，请重试。',true);
      else say('');
    }catch{say('暂时无法确认会话，请重试。',true);}
    finally{restoring=false;render();}
  }
  window.addEventListener('offline',()=>{
    if(accessState().owner)return;
    say('暂时离线，联网后恢复会话。');
    render();
  });
  window.addEventListener('online',()=>{
    if(accessState().owner||busy||restoring)return;
    void restoreSession();
  });
  void restoreSession();
}

if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});
else start();
