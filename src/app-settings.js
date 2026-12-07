(() => {
  const $=id=>document.getElementById(id);
  const version=document.querySelector('meta[name="easy-pro-version"]')?.content||'unknown';
  // Once a requested version has loaded, subsequent launches use the fast cached path.
  try{const u=new URL(location.href);if(u.searchParams.get('epv')===version||u.searchParams.has('epfallback')){if(u.searchParams.get('epv')===version)u.searchParams.delete('epv');u.searchParams.delete('epfallback');history.replaceState(history.state,'',u.href);}}catch{}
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
    const allowed=new Set(['gym-map-training-v1','gym-map-measurements-v1','gym-map-measurements-legacy-backup-v2','gym-map-measurements-migrated-v1','gym-map-health-local-v1','gym-map-selected-trainee','gym-map-sync-queue-v1','gym-map-sync-seq-v1','gym-map-sync-connected-v1','easy-pro-training-drafts-v1','easy-pro-theme',key]);
    const values={};
    for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);if(k&&(allowed.has(k)||k.startsWith('gym-map-health-local-v1:')))values[k]=localStorage.getItem(k);}
    return JSON.stringify({format:'easy-pro-device-backup',version:1,appVersion:version,createdAt:new Date().toISOString(),values},null,2);
  }
  function revealBackup(text){const a=$('easy-backup-text');a.value=text;a.hidden=false;a.focus();a.select();}
  $('easy-backup-copy').addEventListener('click',async()=>{try{const text=backupText();try{await navigator.clipboard.writeText(text);$('easy-backup-status').textContent='本机备份已复制，请保存到自己的文件。';}catch{revealBackup(text);$('easy-backup-status').textContent='请长按复制下方文本。';}}catch{$('easy-backup-status').textContent='读取本机数据失败。';}});
  $('easy-backup-download').addEventListener('click',()=>{try{const text=backupText(),url=URL.createObjectURL(new Blob([text],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download='Easy-Pro-backup-'+new Date().toISOString().slice(0,10)+'.json';dialog.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);revealBackup(text);$('easy-backup-status').textContent='已发起文件保存；若手机未出现下载，可复制下方文本。';}catch{$('easy-backup-status').textContent='生成备份失败。';}});
  // Non-destructive device-only restore. Never import cloud sequence, tombstones or sync queues.
  const healthKey='gym-map-health-local-v1';
  const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
  const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
  const safeKey=k=>typeof k==='string'&&k.length<=300&&!['__proto__','constructor','prototype'].includes(k);
  const readJson=k=>{const raw=localStorage.getItem(k);return raw===null?null:JSON.parse(raw);};
  let restoreSource=null;
  function planRestore(text){
    if(typeof text!=='string'||text.length>12000000)throw Error('备份过大或格式不正确');
    const b=JSON.parse(text);
    if(!object(b)||b.format!=='easy-pro-device-backup'||b.version!==1||!object(b.values))throw Error('不是受支持的 Easy Pro 备份');
    const values=b.values, changes=new Map();let skipped=0,healthCount=0,settingsCount=0,draftCount=0;
    const incoming=k=>{const s=values[k];if(typeof s!=='string')throw Error('备份字段格式有误');return JSON.parse(s);};
    const addMissing=(k,v)=>{if(localStorage.getItem(k)!==null||changes.has(k)){skipped++;return false;}changes.set(k,JSON.stringify(v));return true;};
    const currentHealth=readJson(healthKey)??{};
    if(!object(currentHealth))throw Error('本机健康数据异常，已停止');
    function addHealth(kind,id,date,value){
      if(!safeKey(id)||!id||!['day','profile','library'].includes(kind)||value===null||!object(value)&&!Array.isArray(value))return;
      if(kind==='day'&&!/^\d{4}-\d{2}-\d{2}$/.test(date||''))return;
      const base=own(currentHealth,id)?currentHealth[id]:null;
      const hasLegacy=kind==='day'?object(base?.records)&&own(base.records,date):object(base)&&own(base,kind)&&base[kind]!=null;
      if(hasLegacy){skipped++;return;}
      const k=healthKey+':'+kind+':'+encodeURIComponent(id)+(kind==='day'?':'+date:'');
      if(addMissing(k,value))healthCount++;
    }
    // Per-record storage takes precedence over old aggregate storage, including explicit null tombstones.
    const modern=new Set();
    for(const k of Object.keys(values)){
      if(!k.startsWith(healthKey+':'))continue;
      const [kind,encoded,date,...extra]=k.slice(healthKey.length+1).split(':');
      if(extra.length||!encoded||!['day','profile','library'].includes(kind))continue;
      const id=decodeURIComponent(encoded);modern.add(JSON.stringify([kind,id,date||'']));
      addHealth(kind,id,date,incoming(k));
    }
    if(own(values,healthKey)){
      const legacy=incoming(healthKey);if(!object(legacy))throw Error('旧健康备份格式有误');
      for(const [id,entry] of Object.entries(legacy)){if(!object(entry)||!safeKey(id))continue;
        for(const kind of ['profile','library'])if(!modern.has(JSON.stringify([kind,id,''])))addHealth(kind,id,'',entry[kind]);
        if(object(entry.records))for(const [date,value] of Object.entries(entry.records))if(!modern.has(JSON.stringify(['day',id,date])))addHealth('day',id,date,value);
      }
    }
    if(own(values,key)){
      const source=incoming(key),current=readPrefs(),merged={...current};if(!object(source))throw Error('器械设置格式有误');
      for(const [k,v] of Object.entries(source)){
        if(k==='restSeconds'){if(!own(current,k)&&[0,60,90,120,180].includes(v)){merged[k]=v;settingsCount++;}else skipped++;continue;}
        let parts;try{parts=JSON.parse(k);}catch{continue;}
        if(!Array.isArray(parts)||parts[0]!=='setup'||parts.length!==3||!parts.slice(1).every(safeKey)||!object(v))continue;
        if(own(current,k)){skipped++;continue;}
        merged[k]={seat:typeof v.seat==='string'?v.seat.slice(0,32):'',backrest:typeof v.backrest==='string'?v.backrest.slice(0,64):''};settingsCount++;
      }
      if(settingsCount)changes.set(key,JSON.stringify(merged));
    }
    const dk='easy-pro-training-drafts-v1';
    if(own(values,dk)){
      const source=incoming(dk),current=readJson(dk)??[];if(!Array.isArray(source)||!Array.isArray(current))throw Error('草稿格式有误');
      const merged=new Map(current);for(const row of source){if(!Array.isArray(row)||row.length!==2||!safeKey(row[0])||!object(row[1]))continue;if(merged.has(row[0])){skipped++;continue;}if(merged.size>=150){skipped++;continue;}const d=row[1];merged.set(row[0],Object.fromEntries(['mode','weight','reps','rir'].filter(k=>typeof d[k]==='string'&&d[k].length<=80).map(k=>[k,d[k]])));draftCount++;}
      if(draftCount)changes.set(dk,JSON.stringify([...merged]));
    }
    if(own(values,'easy-pro-theme')&&['light','dark','system'].includes(values['easy-pro-theme'])&&localStorage.getItem('easy-pro-theme')===null)changes.set('easy-pro-theme',values['easy-pro-theme']);
    let training=0,pending=0;
    if(own(values,'gym-map-training-v1')){const d=incoming('gym-map-training-v1');if(!object(d))throw Error('训练备份格式有误');training=Array.isArray(d.sets)?d.sets.length:0;pending=object(d._syncOutbox)?Object.keys(d._syncOutbox).length:0;}
    if(own(values,'gym-map-sync-queue-v1')){const q=incoming('gym-map-sync-queue-v1');if(object(q))pending+=Object.keys(q).length;}
    return {changes,healthCount,settingsCount,draftCount,skipped,training,pending};
  }
  function describeRestore(p){return '可补充健康 '+p.healthCount+' 项、器械/偏好 '+p.settingsCount+' 项、训练草稿 '+p.draftCount+' 项；跳过已有 '+p.skipped+' 项。备份含 '+p.training+' 组训练、'+p.pending+' 项待同步操作，仅供核对，不会自动上传。';}
  $('easy-restore-file').addEventListener('change',async()=>{const file=$('easy-restore-file').files?.[0];if(!file)return;try{if(file.size>12000000)throw Error('文件过大');$('easy-restore-input').value=await file.text();restoreSource=null;$('easy-restore-apply').hidden=true;$('easy-restore-status').textContent='文件已读取，请检查。';}catch(e){$('easy-restore-status').textContent=e.message;}});
  $('easy-restore-input').addEventListener('input',()=>{restoreSource=null;$('easy-restore-apply').hidden=true;});
  $('easy-restore-preview').addEventListener('click',()=>{try{restoreSource=$('easy-restore-input').value;const p=planRestore(restoreSource);$('easy-restore-status').textContent=describeRestore(p);$('easy-restore-apply').hidden=p.changes.size===0;}catch(e){restoreSource=null;$('easy-restore-status').textContent='无法恢复：'+e.message;$('easy-restore-apply').hidden=true;}});
  $('easy-restore-apply').addEventListener('click',()=>{
    if(!restoreSource)return;
    try{
      const p=planRestore(restoreSource),before=new Map();
      if(!p.changes.size){$('easy-restore-status').textContent=describeRestore(p);$('easy-restore-apply').hidden=true;return;}
      if(!confirm('仅恢复缺失的本机项目？请先保存正在编辑的内容。'))return;
      try{for(const [k,v] of p.changes){before.set(k,localStorage.getItem(k));localStorage.setItem(k,v);}}
      catch(e){for(const [k,v] of before){try{if(v===null)localStorage.removeItem(k);else localStorage.setItem(k,v);}catch{}}throw Error('存储空间不足或写入失败，请保留原备份');}
      $('easy-restore-status').textContent='已补充 '+p.changes.size+' 个存储项目。'+describeRestore(p);
      $('easy-restore-apply').hidden=true;$('easy-restore-reload').hidden=false;restoreSource=null;
    }catch(e){$('easy-restore-status').textContent='恢复未完成：'+e.message;}
  });
  $('easy-restore-reload').addEventListener('click',()=>{if(confirm('确认已保存当前输入，再重新加载？'))location.reload();});
  window.addEventListener('online',showConnectivity);window.addEventListener('offline',showConnectivity);
  if('serviceWorker' in navigator&&location.protocol!=='file:'){
    navigator.serviceWorker.register('./sw.js').then(showConnectivity).catch(showConnectivity);
    navigator.serviceWorker.addEventListener('controllerchange',showConnectivity);
  }else showConnectivity();
})();
