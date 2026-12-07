(() => {
  const $=id=>document.getElementById(id);
  const version=document.querySelector('meta[name="easy-pro-version"]')?.content||'unknown';
  const key='easy-pro-convenience-v1';
  const dialog=$('easy-settings-dialog');
  const readPrefs=()=>{try{const p=JSON.parse(localStorage.getItem(key)||'{}');return p&&typeof p==='object'&&!Array.isArray(p)?p:{};}catch{return {};}};
  function showConnectivity(){
    const controlled=!!navigator.serviceWorker?.controller;
    $('easy-offline-label').textContent=(navigator.onLine?'网络在线':'网络离线')+' · '+(controlled?'离线页面缓存已启用':'离线启动尚未确认');
  }
  $('easy-version-label').textContent='当前网页版本 '+version;
  let lastCheck=0,checking=false;
  async function checkInBackground(){
    if(checking||!navigator.onLine||document.visibilityState!=='visible'||Date.now()-lastCheck<300000)return;
    checking=true;lastCheck=Date.now();
    try{const r=await fetch(new URL('version.json',location.href),{cache:'no-store',signal:AbortSignal.timeout(8000)});if(!r.ok)return;const info=await r.json();if(typeof info.version==='string'&&info.version!==version){$('easy-open-settings').dataset.update='true';$('easy-open-settings').setAttribute('aria-label','设置：有新版本');$('easy-version-status').textContent='发现在线版本 '+info.version+'，可在训练结束后更新。';$('easy-reload').hidden=false;}}catch{}finally{checking=false;}
  }
  window.addEventListener('online',checkInBackground);document.addEventListener('visibilitychange',checkInBackground);setTimeout(checkInBackground,2000);setInterval(checkInBackground,300000);
  $('easy-open-settings').addEventListener('click',()=>{const s=readPrefs().restSeconds??90;$('easy-rest-duration').value=String([0,60,90,120,180].includes(s)?s:90);showConnectivity();dialog.showModal();});
  $('easy-close-settings').addEventListener('click',()=>dialog.close());
  const theme=$('easy-theme');theme.value=document.documentElement.dataset.theme||'light';theme.addEventListener('change',()=>{document.documentElement.dataset.theme=theme.value;try{localStorage.setItem('easy-pro-theme',theme.value);}catch{}});

  $('easy-rest-duration').addEventListener('change',()=>{try{const p=readPrefs(),seconds=Number($('easy-rest-duration').value);p.restSeconds=seconds;if(seconds===0){for(const k of Object.keys(p))if(k.startsWith('["rest",'))delete p[k];}localStorage.setItem(key,JSON.stringify(p));}catch{$('easy-version-status').textContent='设置未保存，请检查本机存储。';}});
  $('easy-check-update').addEventListener('click',async()=>{const status=$('easy-version-status'),button=$('easy-check-update');button.disabled=true;status.textContent='正在检查…';$('easy-reload').hidden=true;try{const r=await fetch(new URL('version.json',location.href),{cache:'no-store',signal:AbortSignal.timeout(8000)});if(!r.ok)throw Error('version');const info=await r.json();if(typeof info.version!=='string')throw Error('version');if(info.version===version)status.textContent='已经是当前在线版本';else{status.textContent='在线版本 '+info.version+'，可在组间或训练结束后更新。';$('easy-reload').hidden=false;}}catch{status.textContent='暂时无法检查在线版本，请稍后重试。';}finally{button.disabled=false;}});
  $('easy-reload').addEventListener('click',()=>{if(confirm('重新加载页面？请先保存正在输入的训练或健康记录。'))location.reload();});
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
