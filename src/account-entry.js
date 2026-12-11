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
  const title=el('h3',{},'账户');
  const status=el('p',{className:'journal-history-meta'});status.setAttribute('role','status');
  const form=el('div',{hidden:true});
  const phone=el('input',{type:'tel',autocomplete:'username',placeholder:'手机号'});phone.setAttribute('aria-label','手机号');
  const password=el('input',{type:'password',autocomplete:'current-password',placeholder:'密码'});password.setAttribute('aria-label','密码');
  const submit=el('button',{type:'button'},'登录');submit.className='journal-primary';
  form.append(phone,password,submit);
  const info=el('div',{hidden:true});
  const who=el('p',{className:'journal-history-meta'});
  const out=el('button',{type:'button'},'退出登录');out.className='journal-quiet';
  const sw=el('button',{type:'button'},'切换账户');sw.className='journal-quiet';
  info.append(who,out,sw);
  box.append(title,status,form,info);
  root.prepend(box);
  return {box,status,form,info,phone,password,submit,who,out,sw};
}

function start(){
  if(!accountGateEnabled({search:location.search,storage:localStorage}))return;
  const dialog=document.getElementById('easy-settings-dialog');
  const host=dialog?.querySelector('#easy-settings-account-host')??dialog?.querySelector('#easy-settings-scroll')??dialog;
  if(!host)return;
  const note=document.getElementById('easy-account-note');if(note)note.hidden=true;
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
  const say=(message,error=false)=>{ui.status.textContent=message;ui.status.dataset.state=message?(error?'error':'success'):'';};

  // Minimal interface for other business modules (health and future views).
  // It reuses this verified session: no second sign-in, no client-supplied owner.
  const accessListeners=new Set();
  const accessState=()=>({owner:session.state===ACCOUNT_STATES.AUTHENTICATED?(session.account?.user_id??null):null,state:session.state,epoch:session.epoch});
  let lastAccess='';
  const publishAccess=()=>{
    const next=accessState(),signature=next.owner+'|'+next.state;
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
    const authenticated=session.state===ACCOUNT_STATES.AUTHENTICATED;
    const stateLabel=document.getElementById('easy-account-state');
    if(stateLabel)stateLabel.textContent=authenticated?(session.account?.role==='owner'?'已登录 · 所有者':'已登录'):'本机使用';
    ui.form.hidden=authenticated&&!switching;ui.info.hidden=!authenticated;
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
  let switching=false;
  // Keep operational codes out of the interface; only actionable text is shown.
  const friendly=error=>{
    const code=String(error?.code??error?.message??''),message=String(error?.message??'');
    if(code==='UNSYNCED_CHANGES')return '还有记录尚未同步，请联网后再退出。';
    if(code==='REAUTH_REQUIRED')return '请输入目标账户的手机号与密码。';
    if(code==='NOT_AUTHENTICATED')return '请先登录账户。';
    if(/invalid login credentials/i.test(message))return '手机号或密码不正确。';
    if(/phone.*(valid|format)|invalid.*phone/i.test(message))return '手机号格式不正确。';
    if(/fetch|network|timeout|abort/i.test(message+code))return '网络连接失败，请稍后重试。';
    return message||'操作失败';
  };
  const run=async(action)=>{try{await action();say('');switching=false;}catch(error){say(friendly(error),true);}finally{ui.password.value='';render();}};

  ui.submit.addEventListener('click',()=>run(()=>switching?session.switchTo({phone:ui.phone.value,password:ui.password.value}):session.login(ui.phone.value,ui.password.value)));
  ui.out.addEventListener('click',()=>run(()=>session.logout({hasUnsyncedChanges})));
  ui.sw.addEventListener('click',()=>{if(!switching){switching=true;say('请输入目标账户手机号与密码');render();return;}run(()=>session.switchTo({phone:ui.phone.value,password:ui.password.value}));});
  service.subscribe(()=>render());
  // A rejected token must not leave the private view open on a dead session.
  // Local records are kept; only the verified session and in-memory view close.
  window.addEventListener('easy-account-session-invalid',()=>{
    void run(()=>session.logout({hasUnsyncedChanges:()=>false}))
      .then(()=>say('登录已失效，请重新登录',true));
  });

  render();
  void session.restore().then(render).catch(()=>{say('无法确认登录状态',true);render();});
}

if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});
else start();
