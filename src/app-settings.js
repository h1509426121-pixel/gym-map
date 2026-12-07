(() => {
  const $=id=>document.getElementById(id);
  const version=document.querySelector('meta[name="easy-pro-version"]')?.content||'unknown';
  // Once a requested version has loaded, subsequent launches use the fast cached path.
  try{const u=new URL(location.href);if(u.searchParams.get('epv')===version){u.searchParams.delete('epv');history.replaceState(history.state,'',u.href);}}catch{}
  const key='easy-pro-convenience-v1';
  const dialog=$('easy-settings-dialog');
  const readPrefs=()=>{try{const p=JSON.parse(localStorage.getItem(key)||'{}');return p&&typeof p==='object'&&!Array.isArray(p)?p:{};}catch{return {};}};
  function showConnectivity(){
    const controlled=!!navigator.serviceWorker?.controller;
    $('easy-offline-label').textContent=(navigator.onLine?'网络在线':'网络离线')+' · '+(controlled?'快速启动缓存已启用':'离线启动尚未确认');
  }
  $('easy-version-label').textContent='当前网页版本 '+version;
  const interval=30000;
  let checking=false,checkingPage=false,available='',lastInteraction=Date.now(),lastChecked=0,pollTimer=null;
  let extraDirty=false;
  // Other health inputs (goal/sleep detail) are not covered by the training draft store.
  document.addEventListener('input',e=>{
    lastInteraction=Date.now();
    const id=e.target?.id||'';
    if(e.target?.closest('#journal-health')&&!id.startsWith('health-log-')&&!e.target.closest('#health-food-form')&&id!=='health-sleep-hours')extraDirty=true;
  },true);
  for(const event of ['pointerdown','keydown','touchstart','scroll'])document.addEventListener(event,()=>{lastInteraction=Date.now();},{capture:true,passive:true});
  function notice(message,action=true){$('easy-update-message').textContent=message;$('easy-update-notice').hidden=false;$('easy-update-action').hidden=!action;}
  function clearNotice(){$('easy-update-notice').hidden=true;delete $('easy-open-settings').dataset.update;$('easy-open-settings').setAttribute('aria-label','软件设置与版本');}
  function safeToReload(){
    const active=document.activeElement;
    return document.visibilityState==='visible'&&navigator.onLine!==false&&!extraDirty&&
      !document.querySelector('dialog[open]')&&!active?.matches('input,textarea,select,[contenteditable="true"]')&&
      !window.EasyProUpdateView?.blocked()&&Date.now()-lastInteraction>=3000;
  }
  const validVersion=v=>typeof v==='string'&&/^\d+\.\d+\.\d+(?:[-+][\w.-]+)?$/.test(v);
  function noCacheUrl(file){const u=new URL(file,location.href);u.searchParams.set('_ep',String(Date.now()));return u;}
  function recentlyAttempted(target){try{const v=JSON.parse(sessionStorage.getItem('easy-pro-update-attempt')||'null');return v?.target===target&&Date.now()-v.time<120000;}catch{return true;}}
  async function applyUpdate(manual=false){
    const target=available;
    if(!target||checkingPage||navigator.onLine===false||document.visibilityState!=='visible')return;
    if(!manual&&(!safeToReload()||recentlyAttempted(target)))return;
    checkingPage=true;
    try{
      // A Pages rollout can expose version.json before index.html; confirm both agree.
      const res=await fetch(noCacheUrl('index.html'),{cache:'no-store',signal:AbortSignal.timeout(8000)});
      if(!res.ok)throw Error('page');
      const doc=new DOMParser().parseFromString(await res.text(),'text/html');
      if(doc.querySelector('meta[name="easy-pro-version"]')?.content!==target)throw Error('deployment');
      if(available!==target||(!manual&&!safeToReload()))return;
      if(manual&&!confirm('更新将重新加载页面，请确认当前输入已保存。继续？'))return;
      const snapshot=window.EasyProUpdateView?.capture();
      sessionStorage.setItem('easy-pro-update-view',JSON.stringify(snapshot||null));
      sessionStorage.setItem('easy-pro-update-attempt',JSON.stringify({target,time:Date.now()}));
      notice('正在载入新版…',false);
      const url=new URL(location.href);url.searchParams.set('epv',target);location.replace(url.href);
    }catch{notice('新版已发现，网页尚未就绪，将稍后重试。');}
    finally{checkingPage=false;}
  }
  async function checkVersion(manual=false){
    if(checking||navigator.onLine===false||document.visibilityState!=='visible')return;
    if(!manual&&Date.now()-lastChecked<1000)return;
    checking=true;lastChecked=Date.now();const status=$('easy-version-status'),button=$('easy-check-update');
    if(manual){button.disabled=true;status.textContent='正在检查…';}
    try{
      const r=await fetch(noCacheUrl('version.json'),{cache:'no-store',signal:AbortSignal.timeout(8000)});
      if(!r.ok)throw Error('version');const info=await r.json();if(!validVersion(info.version))throw Error('version');
      if(info.version===version){available='';clearNotice();$('easy-reload').hidden=true;if(manual)status.textContent='已经是当前在线版本';return;}
      available=info.version;$('easy-open-settings').dataset.update='true';$('easy-open-settings').setAttribute('aria-label','设置：有新版本');
      status.textContent='发现在线版本 '+available+'，保存输入后可更新。';$('easy-reload').hidden=false;
      notice('新版 '+available+' 已就绪 · 空闲时自动更新');
      if(!manual)void applyUpdate();
    }catch{if(manual)status.textContent='暂时无法检查在线版本，当前功能不受影响。';}
    finally{checking=false;button.disabled=false;}
  }
  function startPolling(){if(pollTimer)clearInterval(pollTimer);pollTimer=null;if(document.visibilityState!=='visible')return;void checkVersion();pollTimer=setInterval(()=>void checkVersion(),interval);}
  document.addEventListener('visibilitychange',startPolling);
  window.addEventListener('online',()=>void checkVersion());
  window.addEventListener('pageshow',()=>void checkVersion());
  window.addEventListener('focus',()=>void checkVersion());
  startPolling();
  setInterval(()=>{if(available&&safeToReload())void applyUpdate();},3000);
  $('easy-update-action').addEventListener('click',()=>void applyUpdate(true));
  $('easy-open-settings').addEventListener('click',()=>{const s=readPrefs().restSeconds??90;$('easy-rest-duration').value=String([0,60,90,120,180].includes(s)?s:90);showConnectivity();dialog.showModal();});
  $('easy-close-settings').addEventListener('click',()=>dialog.close());
  const theme=$('easy-theme');theme.value=document.documentElement.dataset.theme||'light';theme.addEventListener('change',()=>{document.documentElement.dataset.theme=theme.value;try{localStorage.setItem('easy-pro-theme',theme.value);}catch{}});

  $('easy-rest-duration').addEventListener('change',()=>{try{const p=readPrefs(),seconds=Number($('easy-rest-duration').value);p.restSeconds=seconds;if(seconds===0){for(const k of Object.keys(p))if(k.startsWith('["rest",'))delete p[k];}localStorage.setItem(key,JSON.stringify(p));}catch{$('easy-version-status').textContent='设置未保存，请检查本机存储。';}});
  $('easy-check-update').addEventListener('click',()=>void checkVersion(true));
  $('easy-reload').addEventListener('click',()=>void applyUpdate(true));
  function backupText(){
    const allowed=new Set(['gym-map-training-v1','gym-map-measurements-v1','gym-map-measurements-legacy-backup-v2','gym-map-measurements-migrated-v1','gym-map-health-local-v1','gym-map-selected-trainee','gym-map-sync-queue-v1','easy-pro-training-drafts-v1',key]);
    const values={};
    for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);if(k&&(allowed.has(k)||k.startsWith('gym-map-health-local-v1:')))values[k]=localStorage.getItem(k);}
    return JSON.stringify({format:'easy-pro-device-backup',version:1,appVersion:version,createdAt:new Date().toISOString(),values},null,2);
  }
  function revealBackup(text){const a=$('easy-backup-text');a.value=text;a.hidden=false;a.focus();a.select();}
  $('easy-backup-copy').addEventListener('click',async()=>{try{const text=backupText();try{await navigator.clipboard.writeText(text);$('easy-backup-status').textContent='本机备份已复制，请保存到自己的文件。';}catch{revealBackup(text);$('easy-backup-status').textContent='请长按复制下方文本。';}}catch{$('easy-backup-status').textContent='读取本机数据失败。';}});
  $('easy-backup-download').addEventListener('click',()=>{try{const text=backupText(),url=URL.createObjectURL(new Blob([text],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download='Easy-Pro-backup-'+new Date().toISOString().slice(0,10)+'.json';dialog.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);revealBackup(text);$('easy-backup-status').textContent='已发起文件保存；若手机未出现下载，可复制下方文本。';}catch{$('easy-backup-status').textContent='生成备份失败。';}});
  window.addEventListener('online',showConnectivity);window.addEventListener('offline',showConnectivity);
  if('serviceWorker' in navigator&&location.protocol!=='file:'){
    navigator.serviceWorker.register('./sw.js').then(showConnectivity).catch(showConnectivity);
    navigator.serviceWorker.addEventListener('controllerchange',showConnectivity);
  }else showConnectivity();
})();
