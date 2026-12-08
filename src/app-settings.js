(() => {
  const $=id=>document.getElementById(id);
  const version=document.querySelector('meta[name="easy-pro-version"]')?.content||'unknown';
  // Once a requested version has loaded, subsequent launches use the fast cached path.
  try{const u=new URL(location.href);if(u.searchParams.get('epv')===version||u.searchParams.has('epfallback')){if(u.searchParams.get('epv')===version){u.searchParams.delete('epv');u.searchParams.delete('epforce');}u.searchParams.delete('epfallback');history.replaceState(history.state,'',u.href);}}catch{}
  const key='easy-pro-convenience-v1';
  try{const u=new URL(location.href);if(u.searchParams.has('eprecover')){u.searchParams.delete('eprecover');history.replaceState(history.state,'',u.href);}}catch{}
  const dialog=$('easy-settings-dialog');
  const readPrefs=()=>{try{const p=JSON.parse(localStorage.getItem(key)||'{}');return p&&typeof p==='object'&&!Array.isArray(p)?p:{};}catch{return {};}};
  function showConnectivity(){
    const controlled=!!navigator.serviceWorker?.controller;
    $('easy-offline-label').textContent=(navigator.onLine?'网络在线':'网络离线')+' · '+(controlled?'快速启动缓存已启用':'离线启动尚未确认');
  }
  $('easy-version-label').textContent='V'+version;
  let checking=false,checkingPage=false,available='',availableHash='',lastInteraction=Date.now(),lastChecked=0,pollTimer=null,updateFailures=0,nextApplyAt=0,lastCheckResult='未检查',blockedTarget='';
  for(const event of ['pointerdown','keydown','touchstart','scroll'])document.addEventListener(event,()=>{lastInteraction=Date.now();},{capture:true,passive:true});
  function notice(message,action=true){$('easy-update-message').textContent=message;$('easy-update-notice').hidden=false;$('easy-update-action').hidden=!action;}
  function clearNotice(){$('easy-update-notice').hidden=true;delete $('easy-person-menu').dataset.update;delete $('easy-open-settings').dataset.update;$('easy-open-settings').setAttribute('aria-label','软件设置与版本');}
  function safeToReload(){
    const active=document.activeElement;
    return document.visibilityState==='visible'&&navigator.onLine!==false&&
      !document.querySelector('dialog[open]')&&!active?.matches('input,textarea,select,[contenteditable="true"]')&&
      !window.EasyProUpdateView?.blocked()&&Date.now()-lastInteraction>=3000;
  }
  const validVersion=v=>typeof v==='string'&&/^\d+\.\d+\.\d+(?:[-+][\w.-]+)?$/.test(v);
  function noCacheUrl(file){const u=new URL(file,location.href);u.searchParams.set('_ep',String(Date.now()));return u;}
  function recentlyAttempted(target){try{const v=JSON.parse(sessionStorage.getItem('easy-pro-update-attempt')||'null');return v?.target===target&&Date.now()-v.time<120000;}catch{return true;}}
  async function applyUpdate(manual=false){
    const target=available;
    if(!target||checkingPage||navigator.onLine===false||document.visibilityState!=='visible'||(!manual&&Date.now()<nextApplyAt))return;
    if(!manual&&(!safeToReload()||recentlyAttempted(target)||blockedTarget===target))return;
    checkingPage=true;
    try{
      // A Pages rollout can expose version.json before index.html; confirm both agree.
      const res=await fetch(noCacheUrl('index.html'),{cache:'no-store',signal:AbortSignal.timeout(8000)});
      if(!res.ok)throw Error('page');
      const bytes=await res.arrayBuffer();
      if(availableHash){const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');if(digest!==availableHash)throw Error('integrity');}
      const doc=new DOMParser().parseFromString(new TextDecoder().decode(bytes),'text/html');
      if(doc.querySelector('meta[name="easy-pro-version"]')?.content!==target)throw Error('deployment');
      if(available!==target||(!manual&&!safeToReload()))return;
      if(manual&&!await window.EasyInteraction.confirm('更新将重新加载页面，请确认当前输入已保存。继续？'))return;
      if(available!==target||document.visibilityState!=='visible'||navigator.onLine===false||window.EasyProUpdateView?.blocked()){notice('请先结束训练记录或保存当前输入，再更新。');return;}
      const snapshot=window.EasyProUpdateView?.capture();
      sessionStorage.setItem('easy-pro-update-view',JSON.stringify(snapshot||null));
      sessionStorage.setItem('easy-pro-update-attempt',JSON.stringify({target,time:Date.now()}));
      notice('正在载入新版…',false);
      const url=new URL(location.href);url.searchParams.delete('eprecover');url.searchParams.set('epv',target);if(manual)url.searchParams.set('epforce','1');location.replace(url.href);
    }catch{updateFailures++;nextApplyAt=Date.now()+Math.min(120000,3000*2**Math.min(updateFailures,5));notice('新版尚未通过校验，保留当前版本。');}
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
      lastCheckResult='成功';if(info.version===version){available='';availableHash='';updateFailures=0;nextApplyAt=0;clearNotice();$('easy-reload').hidden=true;status.textContent=manual?'已是当前在线版本':'';return;}
      if(info.schema!==undefined&&info.schema!==1){lastCheckResult='数据结构不兼容';return;}
      if(info.sha256!==undefined&&!/^[a-f0-9]{64}$/.test(info.sha256)){lastCheckResult='清单格式异常';return;}
      if(available!==info.version){updateFailures=0;nextApplyAt=0;}available=info.version;availableHash=info.sha256||'';$('easy-open-settings').dataset.update='true';$('easy-open-settings').setAttribute('aria-label','设置：有新版本');
      status.textContent='发现在线版本 '+available+'，保存输入后可更新。';$('easy-reload').hidden=false;if(dialog.open)$('easy-about-panel').open=true;
      blockedTarget='';try{const c=await caches.open('easy-pro-recovery-v1'),r=await c.match(new URL('_ep-state',location.href).href),s=await r?.json();blockedTarget=s?.blocked||'';}catch{}
      if(blockedTarget===available){notice('新版 '+available+' 曾恢复失败 · 暂停自动更新');}else {$('easy-update-notice').hidden=true;$('easy-person-menu').dataset.update='true';}
      if(!manual)void applyUpdate();
    }catch{lastCheckResult='检查失败';status.textContent='暂时无法检查在线版本，当前功能不受影响。';}
    finally{checking=false;button.disabled=false;}
  }
  function startPolling(){if(pollTimer)clearInterval(pollTimer);pollTimer=null;if(document.visibilityState!=='visible')return;void checkVersion();pollTimer=setInterval(()=>void checkVersion(),45000);}
  document.addEventListener('visibilitychange',startPolling);
  window.addEventListener('online',()=>void checkVersion());
  window.addEventListener('pageshow',()=>void checkVersion());
  window.addEventListener('focus',()=>void checkVersion());
  startPolling();
  setInterval(()=>{if(available&&safeToReload())void applyUpdate();},3000);
  $('easy-update-action').addEventListener('click',()=>void applyUpdate(true));
  $('easy-open-settings').addEventListener('click',()=>{$('journal-person-switcher')?.close();showConnectivity();if(!dialog.open)dialog.showModal();$('easy-settings-scroll').scrollTop=0;});
  $('easy-sync-summary').addEventListener('click',()=>{$('easy-open-settings').click();window.EasyViewport.reveal($('journal-sync'),$('easy-settings-scroll'),'start');});
  $('easy-close-settings').addEventListener('click',()=>dialog.close());
  const theme=$('easy-theme');theme.value=document.documentElement.dataset.theme||'light';theme.addEventListener('change',()=>{document.documentElement.dataset.theme=theme.value;try{localStorage.setItem('easy-pro-theme',theme.value);}catch{}});

  window.EasyInteraction.choices(theme);
  const haptic=$('easy-haptic');haptic.checked=true;try{haptic.checked=localStorage.getItem('easy-pro-haptic')!=='off';}catch{}if(typeof navigator.vibrate!=='function'){haptic.disabled=true;$('easy-haptic-note').hidden=false;$('easy-haptic-note').textContent='当前设备不支持震动';}haptic.addEventListener('change',()=>{try{localStorage.setItem('easy-pro-haptic',haptic.checked?'on':'off');}catch{}});
  const delight=$('easy-delight');try{delight.checked=localStorage.getItem('easy-pro-delight')!=='off';}catch{delight.checked=false;}delight.addEventListener('change',()=>{try{localStorage.setItem('easy-pro-delight',delight.checked?'on':'off');}catch{delight.checked=false;}if(!delight.checked)window.EasyInteraction.clearDelight();});
  window.EasyInteraction.segment($('easy-training-tabs'));
  $('easy-check-update').addEventListener('click',()=>void checkVersion(true));
  $('easy-reload').addEventListener('click',()=>void applyUpdate(true));
  function backupText(){
    const allowed=new Set(['gym-map-training-v1','gym-map-measurements-v1','gym-map-measurements-legacy-backup-v2','gym-map-measurements-migrated-v1','gym-map-health-local-v1','gym-map-selected-trainee','gym-map-sync-queue-v1','gym-map-sync-seq-v1','gym-map-sync-connected-v1','easy-pro-training-drafts-v1','easy-pro-measure-drafts-v1','easy-pro-health-drafts-v1','easy-pro-theme',key]);
    const values={};
    for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);if(k&&(allowed.has(k)||k.startsWith('gym-map-health-local-v1:')))values[k]=localStorage.getItem(k);}
    return JSON.stringify({format:'easy-pro-device-backup',version:1,appVersion:version,createdAt:new Date().toISOString(),values},null,2);
  }
  const hashText=async text=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text))),b=>b.toString(16).padStart(2,'0')).join('');
  const canonicalValues=v=>JSON.stringify(Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])));
  async function checkedBackup(){const b=JSON.parse(backupText());b.schema=1;b.sha256=await hashText(canonicalValues(b.values));return JSON.stringify(b,null,2);}
  async function verifyBackup(text){if(typeof text!=='string'||text.length>12000000)throw Error('备份过大或格式不正确');const b=JSON.parse(text);if(!b||b.format!=='easy-pro-device-backup'||b.version!==1||!b.values||typeof b.values!=='object'||Array.isArray(b.values))throw Error('不是受支持的 Easy Pro 备份');if(b.schema!==undefined&&b.schema!==1)throw Error('备份数据结构版本不兼容');if(b.sha256!==undefined&&(!/^[a-f0-9]{64}$/.test(b.sha256)||await hashText(canonicalValues(b.values))!==b.sha256))throw Error('备份完整性校验失败，请使用原始文件');return b;}
  function revealBackup(text){const a=$('easy-backup-text');a.value=text;a.hidden=false;window.EasyViewport.focus(a);a.select();}
  $('easy-backup-copy').addEventListener('click',async()=>{try{const text=await checkedBackup();try{await navigator.clipboard.writeText(text);try{localStorage.setItem('easy-pro-last-backup',new Date().toISOString());}catch{}$('easy-backup-status').textContent='本机备份已复制，请保存到自己的文件。';}catch{revealBackup(text);$('easy-backup-status').textContent='请长按复制下方文本。';}}catch{$('easy-backup-status').textContent='读取本机数据失败。';}});
  $('easy-backup-download').addEventListener('click',async()=>{try{const text=await checkedBackup(),url=URL.createObjectURL(new Blob([text],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download='Easy-Pro-backup-'+new Date().toISOString().slice(0,10)+'.json';dialog.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);revealBackup(text);$('easy-backup-status').textContent='已发起文件保存；若手机未出现下载，可复制下方文本。';}catch{$('easy-backup-status').textContent='生成备份失败。';}});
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
        let parts;try{parts=JSON.parse(k);}catch{continue;}
        if(Array.isArray(parts)&&parts[0]==='weighing'&&parts.length===3&&parts.slice(1).every(safeKey)&&['total','plates','dumbbell','assisted','bar','body'].includes(v)){if(!own(current,k)){merged[k]=v;settingsCount++;}else skipped++;continue;}
        if(!Array.isArray(parts)||parts[0]!=='setup'||parts.length!==3||!parts.slice(1).every(safeKey)||!object(v))continue;
        if(own(current,k)){skipped++;continue;}
        merged[k]={seat:typeof v.seat==='string'?v.seat.slice(0,32):'',backrest:typeof v.backrest==='string'?v.backrest.slice(0,64):''};settingsCount++;
      }
      if(settingsCount)changes.set(key,JSON.stringify(merged));
    }
    const dk='easy-pro-training-drafts-v1';
    if(own(values,dk)){
      const source=incoming(dk),current=readJson(dk)??[];if(!Array.isArray(source)||!Array.isArray(current))throw Error('草稿格式有误');
      const merged=new Map(current);for(const row of source){if(!Array.isArray(row)||row.length!==2||!safeKey(row[0])||!object(row[1]))continue;if(merged.has(row[0])){skipped++;continue;}const d=row[1];merged.set(row[0],Object.fromEntries(['mode','weight','reps','rir'].filter(k=>typeof d[k]==='string'&&d[k].length<=80).map(k=>[k,d[k]])));draftCount++;}
      if(draftCount)changes.set(dk,JSON.stringify([...merged]));
    }
    const md='easy-pro-measure-drafts-v1';
    if(own(values,md)){const source=incoming(md),current=readJson(md)??[];if(!Array.isArray(source)||!Array.isArray(current))throw Error('身体草稿格式有误');const merged=new Map(current);let added=0;for(const row of source){if(!Array.isArray(row)||row.length!==2||!safeKey(row[0])||!object(row[1])||!object(row[1].values)||JSON.stringify(row[1]).length>6000||merged.has(row[0]))continue;merged.set(row[0],row[1]);added++;}if(added){changes.set(md,JSON.stringify([...merged]));draftCount+=added;}}
    const hd='easy-pro-health-drafts-v1';
    if(own(values,hd)){const source=incoming(hd),current=readJson(hd)??{},merged={...current};if(!object(source)||!object(current))throw Error('健康草稿格式有误');let added=0;for(const group of ['manual','food','profile','sleep']){const rows=source[group],present=current[group]??[];if(!Array.isArray(rows)||!Array.isArray(present))continue;const map=new Map(present);for(const row of rows){if(!Array.isArray(row)||row.length!==2||!safeKey(row[0])||!row[1]||typeof row[1]!=='object'||JSON.stringify(row[1]).length>6000)continue;if(map.has(row[0])){skipped++;continue;}if(map.size>=40){skipped++;continue;}map.set(row[0],row[1]);added++;}merged[group]=[...map];}if(added){changes.set(hd,JSON.stringify(merged));draftCount+=added;}}
    if(own(values,'easy-pro-theme')&&['light','dark','system'].includes(values['easy-pro-theme'])&&localStorage.getItem('easy-pro-theme')===null)changes.set('easy-pro-theme',values['easy-pro-theme']);
    let training=0,pending=0;
    if(own(values,'gym-map-training-v1')){const d=incoming('gym-map-training-v1');if(!object(d))throw Error('训练备份格式有误');training=Array.isArray(d.sets)?d.sets.length:0;pending=object(d._syncOutbox)?Object.keys(d._syncOutbox).length:0;}
    if(own(values,'gym-map-sync-queue-v1')){const q=incoming('gym-map-sync-queue-v1');if(object(q))pending+=Object.keys(q).length;}
    return {changes,healthCount,settingsCount,draftCount,skipped,training,pending};
  }
  function describeRestore(p){return '可补充健康 '+p.healthCount+' 项、器械/偏好 '+p.settingsCount+' 项、训练草稿 '+p.draftCount+' 项；跳过已有 '+p.skipped+' 项。备份含 '+p.training+' 组训练、'+p.pending+' 项待同步操作，仅供核对，不会自动上传。';}
  $('easy-restore-file').addEventListener('change',async()=>{const file=$('easy-restore-file').files?.[0];if(!file)return;try{if(file.size>12000000)throw Error('文件过大');$('easy-restore-input').value=await file.text();restoreSource=null;$('easy-restore-apply').hidden=true;$('easy-restore-status').textContent='文件已读取，请检查。';}catch(e){$('easy-restore-status').textContent=e.message;}});
  $('easy-restore-input').addEventListener('input',()=>{restoreSource=null;$('easy-restore-apply').hidden=true;$('easy-restore-pending').hidden=true;});
  $('easy-restore-preview').addEventListener('click',async()=>{try{const text=$('easy-restore-input').value,b=await verifyBackup(text);if($('easy-restore-input').value!==text)return;restoreSource=text;const p=planRestore(text);$('easy-restore-status').textContent=(b.sha256?'完整性校验通过。':'旧版无校验码，请确认原始备份。')+describeRestore(p);$('easy-restore-apply').hidden=p.changes.size===0;$('easy-restore-pending').hidden=p.pending===0;}catch(e){restoreSource=null;$('easy-restore-status').textContent='无法恢复：'+e.message;$('easy-restore-apply').hidden=true;$('easy-restore-pending').hidden=true;}});
  $('easy-restore-apply').addEventListener('click',async()=>{
    if(!restoreSource)return;
    try{
      const source=restoreSource;await verifyBackup(source);if(restoreSource!==source)return;const p=planRestore(source),before=new Map();
      if(!p.changes.size){$('easy-restore-status').textContent=describeRestore(p);$('easy-restore-apply').hidden=true;return;}
      if(!await window.EasyInteraction.confirm('仅恢复缺失的本机项目？请先保存正在编辑的内容。'))return;
      try{for(const [k,v] of p.changes){before.set(k,localStorage.getItem(k));localStorage.setItem(k,v);}}
      catch(e){for(const [k,v] of before){try{if(v===null)localStorage.removeItem(k);else localStorage.setItem(k,v);}catch{}}throw Error('存储空间不足或写入失败，请保留原备份');}
      $('easy-restore-status').textContent='已补充 '+p.changes.size+' 个存储项目。'+describeRestore(p);
      $('easy-restore-apply').hidden=true;$('easy-restore-reload').hidden=false;restoreSource=null;
    }catch(e){$('easy-restore-status').textContent='恢复未完成：'+e.message;}
  });
  $('easy-restore-reload').addEventListener('click',async()=>{if(await window.EasyInteraction.confirm('确认已保存当前输入，再重新加载？'))location.reload();});
  $('easy-restore-pending').addEventListener('click',async()=>{
    try{const b=await verifyBackup(restoreSource),d=JSON.parse(b.values['gym-map-training-v1']||'{}'),q=JSON.parse(b.values['gym-map-sync-queue-v1']||'{}');const pending={...q,...d._syncOutbox};const current=JSON.parse(localStorage.getItem('gym-map-training-v1')||'{}'),sets=new Map((current.sets||[]).map(s=>[s.id,s]));const rows=Object.entries(pending).map(([k,op])=>({key:k,kind:op.kind,item_id:op.item_id,deleted:!!op.deleted,localComparison:op.kind==='set'?(sets.has(op.item_id)?'当前本机存在同ID':'当前本机无同ID，仍需核对云端'):'需核对',payload:op.deleted?null:op.payload}));revealBackup(JSON.stringify({format:'easy-pro-pending-review',createdAt:new Date().toISOString(),warning:'对账材料，不是恢复文件；未核实云端，不要批量上传',rows},null,2));$('easy-restore-status').textContent='已生成本机对账材料，可复制留存；没有发送或覆盖任何云端记录。';}catch(e){$('easy-restore-status').textContent='对账材料生成失败：'+e.message;}
  });
  // Rolling local snapshots are a secondary copy, not a replacement for the authoritative store or an off-device backup.
  let snapshotDbPromise=null,snapshotBusy=false,snapshotLast=0,snapshotHash='';
  function snapshotDb(){
    if(snapshotDbPromise)return snapshotDbPromise;
    snapshotDbPromise=new Promise((resolve,reject)=>{if(!window.indexedDB){reject(Error('不支持 IndexedDB'));return;}const req=indexedDB.open('easy-pro-device-snapshots-v1',1);req.onupgradeneeded=()=>{if(!req.result.objectStoreNames.contains('snapshots'))req.result.createObjectStore('snapshots',{keyPath:'id'});};req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);req.onblocked=()=>reject(Error('快照存储被占用'));}).catch(e=>{snapshotDbPromise=null;throw e;});
    return snapshotDbPromise;
  }
  async function snapshots(){const db=await snapshotDb();return new Promise((resolve,reject)=>{const tx=db.transaction('snapshots','readonly'),r=tx.objectStore('snapshots').getAll();r.onsuccess=()=>resolve(r.result.sort((a,b)=>b.createdAt.localeCompare(a.createdAt)));r.onerror=()=>reject(r.error);});}
  async function refreshSnapshots(){
    const status=$('easy-snapshot-status'),list=$('easy-snapshot-list'),old=list.value;
    try{const rows=await snapshots();list.replaceChildren();for(const row of rows){const opt=document.createElement('option');opt.value=row.id;opt.textContent=new Date(row.createdAt).toLocaleString()+' · '+Math.round(row.size/1024)+' KB';list.append(opt);}if(rows.some(x=>x.id===old))list.value=old;status.textContent=rows.length?'本机保留 '+rows.length+' 份快照 · 最新 '+new Date(rows[0].createdAt).toLocaleString():'暂无快照';$('easy-snapshot-restore').disabled=!rows.length;$('easy-snapshot-copy').disabled=!rows.length;}
    catch{status.textContent='快照存储不可用，仍可手动导出备份。';}
  }
  async function createSnapshot(force=false){
    if(snapshotBusy||(!force&&(document.visibilityState!=='visible'||Date.now()-snapshotLast<3600000)))return;
    snapshotBusy=true;
    try{
      const raw=localStorage.getItem('gym-map-training-v1');if(raw!==null){const d=JSON.parse(raw);if(!Array.isArray(d.profiles)||!Array.isArray(d.sets)||!Array.isArray(d.movements)||d._schemaVersion!==undefined&&d._schemaVersion!==1)throw Error('当前训练数据格式异常');}
      const text=await checkedBackup(),b=JSON.parse(text),size=new TextEncoder().encode(text).length;if(size>12000000)throw Error('备份过大');
      const rows=await snapshots(),now=Date.now();
      if(!force&&rows.length&&now-Date.parse(rows[0].createdAt)<3600000){snapshotLast=Date.parse(rows[0].createdAt);return;}
      if(rows.some(r=>r.sha256===b.sha256)){snapshotLast=now;if(force)await refreshSnapshots();return;}
      const db=await snapshotDb(),id=crypto.randomUUID(),createdAt=new Date().toISOString();
      await new Promise((resolve,reject)=>{const tx=db.transaction('snapshots','readwrite'),store=tx.objectStore('snapshots');store.put({id,createdAt,sha256:b.sha256,size,text});let total=size;for(let i=0;i<rows.length;i++){total+=rows[i].size;if(i>=6||total>28000000)store.delete(rows[i].id);}tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error||Error('快照写入取消'));});
      snapshotLast=now;snapshotHash=b.sha256;await refreshSnapshots();
    }catch(e){$('easy-snapshot-status').textContent='未生成快照：'+(e.message||'存储不可用')+'；旧快照保留。';}
    finally{snapshotBusy=false;}
  }
  $('easy-snapshot-panel').addEventListener('toggle',()=>{if($('easy-snapshot-panel').open)void refreshSnapshots();});
  $('easy-snapshot-create').addEventListener('click',()=>void createSnapshot(true));
  async function selectedSnapshot(){const id=$('easy-snapshot-list').value,r=(await snapshots()).find(x=>x.id===id);if(!r)throw Error('快照不存在');await verifyBackup(r.text);return r.text;}
  $('easy-snapshot-restore').addEventListener('click',async()=>{try{$('easy-restore-panel').open=true;$('easy-restore-input').value=await selectedSnapshot();$('easy-restore-input').dispatchEvent(new Event('input'));$('easy-restore-preview').click();}catch{$('easy-snapshot-status').textContent='快照无法通过校验。';}});
  $('easy-snapshot-copy').addEventListener('click',async()=>{try{const text=await selectedSnapshot();try{await navigator.clipboard.writeText(text);$('easy-snapshot-status').textContent='快照已复制，请保存到设备外部。';}catch{revealBackup(text);}}catch{$('easy-snapshot-status').textContent='快照无法通过校验。';}});
  setTimeout(()=>void createSnapshot(),5000);setInterval(()=>void createSnapshot(),300000);
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')void createSnapshot();});
  window.addEventListener('easy-storage-warning',()=>{$('easy-backup-status').textContent='草稿未能写入本机存储，请保留当前页面并尽快备份。';});
  const trashPanel=$('easy-trash-panel');
  function renderTrash(){const list=$('easy-trash-list');list.replaceChildren();const rows=window.GymJournal?.trashList()||[];if(!rows.length){list.textContent='暂无可恢复训练组';return;}for(const x of rows){const item=document.createElement('div'),label=document.createElement('p'),btn=document.createElement('button');item.className='easy-trash-row';label.textContent=x.day+' · '+x.person+' · '+x.name+' · '+(x.weight??'—')+' kg × '+(x.reps??'—');btn.type='button';btn.className='journal-quiet';btn.textContent='恢复';btn.addEventListener('click',async()=>{if(!await window.EasyInteraction.confirm('恢复此训练组为一条新记录？'))return;btn.disabled=true;const ok=await window.GymJournal.restoreTrash(x.id);$('easy-trash-status').textContent=ok?'已恢复并进入正常同步队列。':'无法恢复，请核对原人员和动作。';renderTrash();});item.append(label,btn);list.append(item);}}
  trashPanel.addEventListener('toggle',()=>{if(trashPanel.open)renderTrash();});
  const diagPanel=$('easy-diagnostic-panel');
  async function diagnostic(){
    let usage=null,quota=null,persisted=null,cacheVersions=[],localBytes=0,storageStatus='正常',lastBackup=null;
    try{for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);if(k)localBytes+=(k.length+(localStorage.getItem(k)||'').length)*2;}lastBackup=localStorage.getItem('easy-pro-last-backup');JSON.parse(localStorage.getItem('gym-map-training-v1')||'{}');}catch{storageStatus='读取异常';}
    try{const e=await navigator.storage?.estimate();usage=e?.usage??null;quota=e?.quota??null;persisted=await navigator.storage?.persisted()??null;}catch{}
    try{cacheVersions=(await caches.keys()).filter(k=>/^easy-pro-shell-\d+\.\d+\.\d+$/.test(k)).map(k=>k.slice('easy-pro-shell-'.length));}catch{}
    let localSnapshots=null;try{localSnapshots=(await snapshots()).map(x=>({时间:x.createdAt,字节:x.size}));}catch{}
    const d=window.GymJournal?.diagnostic();
    const report={网页版本:version,数据结构:1,启动初始化毫秒:window.EasyBoot?.ms??null,网络:navigator.onLine?'在线':'离线',本机存储:storageStatus,本机数据估算字节:localBytes,站点占用字节:usage,站点配额字节:quota,持久存储:persisted,待同步操作:d?.queue>=0?d.queue:'无法读取',训练同步状态:d?.sync??'未知',最近同步时间:d?.lastSyncSuccess?new Date(d.lastSyncSuccess).toISOString():null,连续同步失败:d?.failures??null,记录数量:d?.records??null,缓存版本:cacheVersions,本机快照:localSnapshots,更新检查:lastCheckResult,最近备份操作:lastBackup};
    $('easy-diagnostic-report').textContent=JSON.stringify(report,null,2);
    return report;
  }
  diagPanel.addEventListener('toggle',()=>{if(diagPanel.open)void diagnostic();});
  $('easy-diagnostic-refresh').addEventListener('click',()=>void diagnostic());
  $('easy-diagnostic-copy').addEventListener('click',async()=>{const report=await diagnostic();try{await navigator.clipboard.writeText(JSON.stringify(report,null,2));$('easy-diagnostic-status').textContent='已复制诊断报告';}catch{$('easy-diagnostic-status').textContent='复制不可用，请长按选择诊断报告。';}});
  $('easy-persist').addEventListener('click',async()=>{try{const ok=await navigator.storage?.persist();$('easy-diagnostic-status').textContent=ok?'已获得持久存储许可，仍需独立备份。':'系统未授予持久存储，仍可正常使用。';await diagnostic();}catch{$('easy-diagnostic-status').textContent='当前运行环境不支持此功能。';}});
  $('easy-recover').addEventListener('click',async()=>{if(!navigator.serviceWorker?.controller){$('easy-diagnostic-status').textContent='恢复服务尚未就绪；请先备份数据。';return;}if(!await window.EasyInteraction.confirm('恢复程序不会清理个人数据。请先保存输入，继续？'))return;const url=new URL(location.href);url.searchParams.delete('epv');url.searchParams.set('eprecover','1');location.replace(url.href);});
  window.addEventListener('online',showConnectivity);window.addEventListener('offline',showConnectivity);
  if('serviceWorker' in navigator&&location.protocol!=='file:'){
    navigator.serviceWorker.register('./sw.js').then(showConnectivity).catch(showConnectivity);
    function acknowledge(){navigator.serviceWorker.controller?.postMessage({type:'ep-boot-ok',version});}
    navigator.serviceWorker.addEventListener('controllerchange',()=>{showConnectivity();if(window.EasyBoot?.readyState)acknowledge();});
    navigator.serviceWorker.ready.then(()=>{if(window.EasyBoot?.readyState)acknowledge();}).catch(()=>{});
  }else showConnectivity();
  if(window.EasyProUpdateView&&document.querySelector('#journal-profile')){window.EasyBoot?.ready();navigator.serviceWorker?.controller?.postMessage({type:'ep-boot-ok',version});}
})();
