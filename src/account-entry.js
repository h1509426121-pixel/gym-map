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
  const host=dialog?.querySelector('#easy-settings-scroll')??dialog;
  if(!host)return;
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

  const render=()=>{
    const authenticated=session.state===ACCOUNT_STATES.AUTHENTICATED;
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
  };
  // Logout must never discard unsynced records. An unreadable queue blocks logout.
  const hasUnsyncedChanges=()=>{
    const owner=session.account?.user_id;
    if(!owner)return false;
    const raw=localStorage.getItem('easy-pro-account-v2:'+owner.toLowerCase());
    if(raw===null)return false;
    try{
      const state=JSON.parse(raw);
      if(!state||typeof state!=='object'||!state.pending||typeof state.pending!=='object')return true;
      return Object.keys(state.pending).length>0;
    }catch{return true;}
  };
  // Switching requires the target credentials, so the form must be usable again.
  let switching=false;
  const run=async(action)=>{try{await action();say('');switching=false;}catch(error){say(error?.message||'操作失败',true);}finally{ui.password.value='';render();}};

  ui.submit.addEventListener('click',()=>run(()=>switching?session.switchTo({phone:ui.phone.value,password:ui.password.value}):session.login(ui.phone.value,ui.password.value)));
  ui.out.addEventListener('click',()=>run(()=>session.logout({hasUnsyncedChanges})));
  ui.sw.addEventListener('click',()=>{if(!switching){switching=true;say('请输入目标账户手机号与密码');render();return;}run(()=>session.switchTo({phone:ui.phone.value,password:ui.password.value}));});
  service.subscribe(()=>render());
  // A rejected token must not leave the private view open on a dead session.
  window.addEventListener('easy-account-session-invalid',()=>{
    void run(async()=>{
      try{await session.logout({hasUnsyncedChanges:()=>false});}catch{}
      login();
      say('登录已失效，请重新登录',true);
    });
  });

  render();
  void session.restore().then(render).catch(()=>{say('无法确认登录状态',true);render();});
}

if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});
else start();
