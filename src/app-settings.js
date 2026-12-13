(() => {
  const $=id=>document.getElementById(id);
  const version=document.querySelector('meta[name="easy-pro-version"]')?.content||'unknown';
  // A launch that carried update parameters has already been resolved by the service worker. Clean the
  // address so a later reload cannot repeat the same download, and keep what was requested for the record.
  let launchTarget='',launchRecover=false;
  try{const u=new URL(location.href);launchTarget=u.searchParams.get('epv')||'';launchRecover=u.searchParams.has('eprecover');if(u.searchParams.has('epv')||u.searchParams.has('epforce')||u.searchParams.has('eprecover')||u.searchParams.has('epfallback')){for(const k of ['epv','epforce','eprecover','epfallback'])u.searchParams.delete(k);history.replaceState(history.state,'',u.href);}}catch{}
  const storage=window.GymRecordCore?.storageRegistry||{
    training:'gym-map-training-v1',health:'gym-map-health-local-v1',healthPrefix:'gym-map-health-local-v1:',
    convenience:'easy-pro-convenience-v1',trainingDrafts:'easy-pro-training-drafts-v1',
    measureDrafts:'easy-pro-measure-drafts-v1',healthDrafts:'easy-pro-health-drafts-v1',
    theme:'easy-pro-theme',measureMetric:'easy-pro-measure-metric-v1',haptic:'easy-pro-haptic',delight:'easy-pro-delight',
    syncQueue:'gym-map-sync-queue-v1',
    backupKeys:['gym-map-training-v1','gym-map-measurements-v1','gym-map-measurements-legacy-backup-v2','gym-map-measurements-migrated-v1','gym-map-health-local-v1','gym-map-selected-trainee','gym-map-sync-queue-v1','gym-map-sync-seq-v1','gym-map-sync-connected-v1','easy-pro-training-drafts-v1','easy-pro-measure-drafts-v1','easy-pro-health-drafts-v1','easy-pro-convenience-v1','easy-pro-theme','easy-pro-measure-metric-v1','easy-pro-haptic','easy-pro-delight'],
  };

  const dialog=$('easy-settings-dialog');
  // Settings is one list plus secondary pages: a single state owner, one back target.
  const settingsScroll=$('easy-settings-scroll');
  const settingsTitles={home:'设置',profile:'我的资料',account:'Easy Pro 账户',people:'训练人管理',venue:'训练场馆',prefs:'训练偏好',device:'设备与健康',sync:'数据与同步',backup:'备份与恢复',appearance:'外观与反馈',update:'软件更新',about:'关于与隐私'};
  const settingsPages=[...settingsScroll.querySelectorAll('[data-settings-page]')];
  const settingsScrollMemory={};
  let settingsPage='home';
  // One account is one person: an active account hides the training-person entry entirely.
  const accountMode=()=>Boolean(window.EasyAccountScope?.account);
  function refreshAccountModeRows(){
    const row=settingsScroll.querySelector('[data-settings-open="people"]');
    if(row)row.hidden=accountMode();
    // A device without an account has no cloud: conflicts and cloud tombstones cannot exist,
    // so those blocks are not offered instead of explaining something that never happens.
    for(const id of ['easy-settings-conflict-group','easy-cloud-trash-block']){
      const block=$(id);
      if(block)block.hidden=!accountMode();
    }
  }
  window.addEventListener('easy-account-access-change',refreshAccountModeRows);
  refreshAccountModeRows();
  function refreshDeviceStatus(){
    const status=window.GymJournal?.deviceHealthStatus();
    const visible=Boolean(status?.visible);
    $('easy-settings-device-row').hidden=!visible;
    $('easy-settings-device-open').hidden=!visible;
    $('easy-settings-device-state').textContent=visible?(status.label+(status.error?'：'+status.error:'')):(status?.gateText??'小米设备数据需要登录账户后读取；本机模式不读取设备数据。');
    $('easy-settings-device-sync').parentElement.hidden=!visible||!status.syncText;
    $('easy-settings-device-sync').textContent=visible?status.syncText:'';
    $('easy-settings-device-home').textContent=visible?status.label:'';
  }
  window.addEventListener('easy-device-health',refreshDeviceStatus);
  // 旧身体记录迁移结果：已迁移、账户中已有、仍在本机、需要处理分别说明，不静默跳过。
  function renderLegacyMeasurementsNote(){
    const note=$('easy-legacy-measurements-note');
    if(!note)return;
    const key=window.EasyAccountScope?.key?.('easy-pro-legacy-measurements-result-v1')??'easy-pro-legacy-measurements-result-v1';
    let result=null;
    try{result=JSON.parse(localStorage.getItem(key)||'null');}catch{}
    if(!result||typeof result!=='object'){note.hidden=true;note.textContent='';return;}
    const parts=[];
    if(result.migrated)parts.push('已迁移 '+result.migrated+' 条');
    if(result.existing)parts.push('账户中已有 '+result.existing+' 条（无需迁移）');
    if(result.keptLocal)parts.push('仍在本机 '+result.keptLocal+' 条（档案不匹配，未上传）');
    if(result.needsHandling)parts.push('需要处理 '+result.needsHandling+' 条（缺少档案或日期，或没有可用数值）');
    if(!parts.length){note.hidden=true;note.textContent='';return;}
    note.textContent='旧身体记录迁移结果：'+parts.join('；')+'。未迁移的原始记录仍保留在本机，不会显示为已同步。';
    note.hidden=false;
  }
  function showSettingsPage(name){
    // Account mode is one account per person: the training-person page is not offered there.
    refreshAccountModeRows();
    const next=Object.hasOwn(settingsTitles,name)&&!(name==='people'&&accountMode())?name:'home';
    if(next===settingsPage)return;
    settingsScrollMemory[settingsPage]=settingsScroll.scrollTop;
    settingsPage=next;
    for(const page of settingsPages)page.hidden=page.dataset.settingsPage!==next;
    $('easy-settings-title').textContent=settingsTitles[next];
    // The back chevron keeps its place on the home page (reserved, not removed), so the title
    // stays where it is when a secondary page opens and closes.
    const back=$('easy-settings-back');back.hidden=false;back.classList.toggle('is-reserved',next==='home');back.tabIndex=next==='home'?-1:0;back.setAttribute('aria-hidden',String(next==='home'));
    settingsScroll.scrollTop=settingsScrollMemory[next]||0;
    if(next==='device')refreshDeviceStatus();
    if(next==='sync'){void renderConflicts();renderLegacyMeasurementsNote();}
    if(next==='profile')openProfilePage();
    if(next==='account')renderMyProfile();
    window.EasyViewport.schedule();
  }
  // ---- 我的资料：头像与名字只保存在这台设备，不上传，也不改动训练档案 ----
  const PROFILE_KEY='easy-pro-my-profile-v1';
  const profileKey=()=>window.EasyAccountScope?.key?.(PROFILE_KEY)??PROFILE_KEY;
  const readMyProfile=()=>{try{const raw=JSON.parse(localStorage.getItem(profileKey())||'{}');return raw&&typeof raw==='object'&&!Array.isArray(raw)?raw:{};}catch{return {};}};
  const saveMyProfile=value=>{try{localStorage.setItem(profileKey(),JSON.stringify(value));return true;}catch{window.dispatchEvent(new Event('easy-storage-warning'));return false;}};
  const accountIdentity=()=>window.EasyAccountAccess?.current?.()??null;
  const identityName=()=>{
    const access=accountIdentity();
    if(access?.owner&&typeof access.name==='string'&&access.name.trim())return access.name.trim();
    return window.GymJournal?.navigationState?.()?.profileName??'';
  };
  const displayName=profile=>(typeof profile.name==='string'&&profile.name.trim())||identityName()||'我';
  function paintAvatar(target,avatar,name){
    target.replaceChildren();
    if(typeof avatar==='string'&&avatar.startsWith('data:image/')){
      const image=document.createElement('img');
      image.src=avatar;image.alt='';image.decoding='async';
      target.append(image);
      return;
    }
    target.textContent=Array.from(name)[0]??'我';
  }
  function renderMyProfile(){
    const profile=readMyProfile(),name=displayName(profile),access=accountIdentity();
    const sub=access?.owner
      ? [access.phoneMask?'账号：'+access.phoneMask:'已登录',access.role?(access.role==='owner'?'所有者':'成员'):null].filter(Boolean).join(' · ')
      : '本机使用';
    $('easy-profile-name').textContent=name;
    $('easy-profile-sub').textContent=sub;
    paintAvatar($('easy-profile-avatar'),profile.avatar,name);
    const accountName=$('easy-account-name'),accountSub=$('easy-account-sub'),accountAvatar=$('easy-account-avatar');
    if(accountName)accountName.textContent=name;
    if(accountSub)accountSub.textContent=sub;
    if(accountAvatar)paintAvatar(accountAvatar,profile.avatar,name);
  }
  // undefined keeps the stored avatar, null falls back to the initial letter.
  let pendingAvatar;
  function openProfilePage(){
    const profile=readMyProfile();
    pendingAvatar=typeof profile.avatar==='string'?profile.avatar:null;
    const input=$('easy-profile-name-input');
    input.value=displayName(profile);
    $('easy-profile-error').hidden=true;
    paintAvatar($('easy-profile-preview'),pendingAvatar,input.value.trim()||'我');
  }
  // A picked photo is cropped to a square and kept small; the original file never leaves this device.
  function readAvatar(file){
    return new Promise((resolve,reject)=>{
      if(!file||!/^image\//.test(file.type)){reject(new Error('请选择图片文件。'));return;}
      if(file.size>8*1024*1024){reject(new Error('图片太大，请换一张。'));return;}
      const reader=new FileReader();
      reader.onerror=()=>reject(new Error('图片读取失败。'));
      reader.onload=()=>{
        const image=new Image();
        image.onerror=()=>reject(new Error('这张图片无法使用。'));
        image.onload=()=>{
          const side=Math.min(image.naturalWidth,image.naturalHeight);
          const context=document.createElement('canvas').getContext('2d');
          if(!side||!context){reject(new Error('这张图片无法处理。'));return;}
          context.canvas.width=192;context.canvas.height=192;
          context.drawImage(image,(image.naturalWidth-side)/2,(image.naturalHeight-side)/2,side,side,0,0,192,192);
          try{resolve(context.canvas.toDataURL('image/jpeg',0.82));}catch{reject(new Error('这张图片无法处理。'));}
        };
        image.src=String(reader.result);
      };
      reader.readAsDataURL(file);
    });
  }
  $('easy-profile-upload').addEventListener('click',()=>$('easy-profile-file').click());
  $('easy-profile-file').addEventListener('change',async event=>{
    const file=event.target.files?.[0];
    event.target.value='';
    if(!file)return;
    const error=$('easy-profile-error');
    try{
      pendingAvatar=await readAvatar(file);
      paintAvatar($('easy-profile-preview'),pendingAvatar,$('easy-profile-name-input').value.trim()||'我');
      error.hidden=true;
    }catch(failure){
      error.textContent=failure.message;error.hidden=false;
    }
  });
  $('easy-profile-avatar-reset').addEventListener('click',()=>{
    pendingAvatar=null;
    $('easy-profile-error').hidden=true;
    paintAvatar($('easy-profile-preview'),null,$('easy-profile-name-input').value.trim()||'我');
  });
  $('easy-profile-form').addEventListener('submit',event=>{
    event.preventDefault();
    const input=$('easy-profile-name-input'),error=$('easy-profile-error'),name=input.value.trim();
    if(!name){error.textContent='名字不能为空。';error.hidden=false;window.EasyViewport?.focus?.(input);return;}
    const next={name};
    if(typeof pendingAvatar==='string')next.avatar=pendingAvatar;
    if(!saveMyProfile(next)){error.textContent='保存失败，请检查浏览器存储设置。';error.hidden=false;return;}
    error.hidden=true;
    renderMyProfile();
    showSettingsPage('home');
  });
  window.addEventListener('easy-account-access-change',renderMyProfile);
  window.addEventListener('journal-context',renderMyProfile);

  function openSettings(name='home'){
    $('journal-person-switcher')?.close();
    showConnectivity();
    renderVenues();
    refreshDeviceStatus();
    refreshAccountModeRows();
    renderMyProfile();
    for(const key of Object.keys(settingsScrollMemory))delete settingsScrollMemory[key];
    settingsPage='';
    showSettingsPage(name);
    if(!dialog.open)dialog.showModal();
    settingsScroll.scrollTop=0;
  }
  settingsScroll.addEventListener('click',event=>{const row=event.target.closest('[data-settings-open]');if(row&&settingsScroll.contains(row))showSettingsPage(row.dataset.settingsOpen);});
  $('easy-settings-back').addEventListener('click',()=>{showSettingsPage('home');$('easy-settings-back').blur();});
  // Hardware or browser back returns to the list before closing the whole dialog.
  const previousBack=window.EasyProBack;
  window.EasyProBack=()=>{
    if(dialog.open){
      // A focused field means the keyboard is open: close it first, never leave the page.
      const active=document.activeElement;
      if(active&&dialog.contains(active)&&active.matches?.('input:not([type=checkbox]):not([type=radio]),textarea,select,[contenteditable=true]')){active.blur();return true;}
      if(settingsPage!=='home'){showSettingsPage('home');return true;}
    }
    return typeof previousBack==='function'?previousBack():false;
  };
  function showConnectivity(){
    const controlled=!!navigator.serviceWorker?.controller;
    $('easy-offline-label').textContent=(navigator.onLine?'网络在线':'网络离线')+' · '+(controlled?'快速启动缓存已启用':'离线启动尚未确认');
  }
  $('easy-version-label').textContent='V'+version;
  const aboutVersion=$('easy-settings-version-about');if(aboutVersion)aboutVersion.textContent='V'+version;
  $('easy-settings-version').textContent='V'+version;
  // One update state owner. Phase, attempts and the last failure survive reloads and other windows.
  const UPDATE_KEY='easy-pro-update-state-v1';
  const validVersion=v=>typeof v==='string'&&/^\d+\.\d+\.\d+(?:[-+][\w.-]+)?$/.test(v);
  const versionParts=v=>String(v).split(/[-+]/)[0].split('.').map(Number);
  // Only a genuinely newer release is offered; an online rollback is never treated as an update.
  function compareVersions(a,b){if(!validVersion(a)||!validVersion(b))return 0;const x=versionParts(a),y=versionParts(b);for(let i=0;i<3;i++){if((x[i]||0)!==(y[i]||0))return (x[i]||0)>(y[i]||0)?1:-1;}return 0;}
  function loadUpdateState(){try{const v=JSON.parse(localStorage.getItem(UPDATE_KEY)||'null');return v&&typeof v==='object'&&!Array.isArray(v)?v:{};}catch{return {};}}
  let updateState=loadUpdateState();
  function saveUpdateState(patch){updateState={...updateState,...patch,at:Date.now()};try{localStorage.setItem(UPDATE_KEY,JSON.stringify(updateState));}catch{}}
  // AbortSignal.timeout is missing in older Safari and WebView builds; keep the same bound everywhere.
  function withTimeout(ms){if(typeof AbortSignal!=='undefined'&&typeof AbortSignal.timeout==='function')return AbortSignal.timeout(ms);const c=new AbortController();setTimeout(()=>c.abort(),ms);return c.signal;}
  let checking=false,checkingPage=false,available='',availableHash='',lastInteraction=Date.now(),lastChecked=0,pollTimer=null,updateFailures=0,nextApplyAt=0,lastCheckResult='未检查',blockedTarget='',storageRisk=false,workerVersion='',workerState=null;
  for(const event of ['pointerdown','keydown','touchstart','scroll'])document.addEventListener(event,()=>{lastInteraction=Date.now();},{capture:true,passive:true});
  function notice(message,action=true){$('easy-update-message').textContent=message;$('easy-update-notice').hidden=false;$('easy-update-action').hidden=!action;}
  function clearNotice(){$('easy-update-notice').hidden=true;delete $('easy-open-settings').dataset.update;$('easy-open-settings').setAttribute('aria-label','软件设置与版本');}
  let storageAlertKind='';
  function showStorageAlert(kind,msg){storageAlertKind=kind;const box=$('easy-storage-notice'),label=$('easy-storage-message');if(label)label.textContent=msg;if(box)box.hidden=false;}
  function clearStorageAlert(kind){if(kind&&storageAlertKind!==kind)return;storageAlertKind='';const box=$('easy-storage-notice');if(box)box.hidden=true;}
  let applyTimer=null;
  function syncApplyTimer(){if(available&&blockedTarget!==available){if(!applyTimer)applyTimer=setInterval(()=>{if(available&&autoSafe())void applyUpdate();else if(!available)syncApplyTimer();},3000);}else if(applyTimer){clearInterval(applyTimer);applyTimer=null;}}
  // Only an in-flight write stops a version switch. Persisted drafts never do, so an explicit update can proceed.
  function safeToReload(){
    const active=document.activeElement;
    return document.visibilityState==='visible'&&navigator.onLine!==false&&
      !document.querySelector('dialog[open]')&&!active?.matches('input,textarea,select,[contenteditable="true"]')&&
      !window.EasyProUpdateView?.blocked()&&!storageRisk&&Date.now()-lastInteraction>=3000;
  }
  // Automatic updates additionally wait for unsaved drafts; the user is never interrupted mid-entry.
  function autoSafe(){return safeToReload()&&!window.EasyProUpdateView?.soft?.();}
  function noCacheUrl(file){const u=new URL(file,location.href);u.searchParams.set('_ep',String(Date.now()));return u;}
  function recentlyAttempted(target){try{const v=JSON.parse(sessionStorage.getItem('easy-pro-update-attempt')||'null');return v?.target===target&&Date.now()-v.time<120000;}catch{return true;}}
  const updateFailureLabels={manifest:'发布清单已变化',session:'无法保存更新前的页面状态'};
  // The service worker downloads the new page once and verifies its exact SHA-256 before
  // showing it, so the page only re-reads the tiny manifest. Downloading the whole page
  // here as well doubled the transfer and was the main reason slow links never updated.
  async function confirmRelease(target,hash){
    const r=await fetch(noCacheUrl('version.json'),{cache:'no-store',signal:withTimeout(15000)});
    if(!r.ok)throw Error('manifest');
    const info=await r.json();
    if(info.version!==target||info.schema!==1||info.sha256!==hash||!/^[a-f0-9]{64}$/.test(hash))throw Error('manifest');
  }
  // One window installs a version at a time; other windows fall back to their own check later.
  async function withUpdateLock(job){try{if(navigator.locks?.request)return await navigator.locks.request('easy-pro-update',{ifAvailable:true},lock=>lock?job():false);}catch{}return job();}
  async function applyUpdate(manual=false){
    const target=available;
    if(!target||checkingPage||navigator.onLine===false||document.visibilityState!=='visible'||(!manual&&Date.now()<nextApplyAt))return;
    // Automatic attempts stop after three failures; the manual entry always stays available.
    if(!manual&&(!autoSafe()||recentlyAttempted(target)||blockedTarget===target||updateFailures>=3))return;
    checkingPage=true;
    try{
      saveUpdateState({phase:'checking',target});
      const hash=availableHash;
      await confirmRelease(target,hash);
      if(availableHash!==hash)return;
      if(available!==target||(!manual&&!autoSafe()))return;
      if(manual&&!await window.EasyInteraction.confirm('更新将重新加载页面，请确认当前输入已保存。继续？'))return;
      if(available!==target||document.visibilityState!=='visible'||navigator.onLine===false||window.EasyProUpdateView?.blocked()||storageRisk){notice('当前训练尚未保存，完成记录后将继续更新。',false);return;}
      const started=await withUpdateLock(async()=>{
        if(available!==target)return false;
        const snapshot=window.EasyProUpdateView?.capture();
        try{
          sessionStorage.setItem('easy-pro-update-view',JSON.stringify(snapshot||null));
          sessionStorage.setItem('easy-pro-update-attempt',JSON.stringify({target,time:Date.now()}));
        }catch{throw Error('session');}
        saveUpdateState({phase:'booting',target,attemptAt:Date.now(),stage:null,reason:null});
        notice('正在更新…',false);
        const url=new URL(location.href);url.searchParams.delete('eprecover');url.searchParams.set('epv',target);if(manual)url.searchParams.set('epforce','1');location.replace(url.href);
        return true;
      });
      if(started===false)notice('另一个窗口正在更新，请稍后查看。',false);
    }catch(error){
      updateFailures++;
      nextApplyAt=Date.now()+Math.min(120000,3000*2**Math.min(updateFailures,5));
      const reason=updateFailureLabels[error?.message]||(error?.name==='TimeoutError'||error?.name==='AbortError'?'网络请求超时':'网络或校验服务暂不可用');
      lastCheckResult='更新未完成：'+reason;
      saveUpdateState({phase:'failed',target,stage:'prepare',reason,lastFailureAt:Date.now()});
      $('easy-version-status').textContent='更新暂未完成，请重试。当前版本仍可正常使用。';
      if(manual||updateFailures>=3)notice('暂时无法完成更新，当前版本仍可正常使用。');
    }
    finally{checkingPage=false;}
  }
  async function checkVersion(manual=false){
    if(checking||navigator.onLine===false||document.visibilityState!=='visible')return;
    if(!manual&&Date.now()-lastChecked<1000)return;
    checking=true;lastChecked=Date.now();const status=$('easy-version-status'),button=$('easy-check-update');
    if(manual){button.disabled=true;status.textContent='正在检查…';}
    try{
      const r=await fetch(noCacheUrl('version.json'),{cache:'no-store',signal:withTimeout(15000)});
      if(!r.ok)throw Error('version');const info=await r.json();if(!validVersion(info.version))throw Error('version');
      lastCheckResult='成功';saveUpdateState({lastCheckAt:Date.now(),online:info.version});
      if(compareVersions(info.version,version)<=0){available='';availableHash='';updateFailures=0;nextApplyAt=0;syncApplyTimer();clearNotice();$('easy-reload').hidden=true;saveUpdateState({phase:'idle',target:null,reason:null});status.textContent=manual?'已是最新版本':'';return;}
      if(info.schema!==1){lastCheckResult='数据结构不兼容';return;}
      if(!/^[a-f0-9]{64}$/.test(info.sha256||'')){lastCheckResult='清单格式异常';return;}
      if(available!==info.version){updateFailures=0;nextApplyAt=0;}available=info.version;availableHash=info.sha256||'';$('easy-open-settings').dataset.update='true';$('easy-open-settings').setAttribute('aria-label','设置：有新版本');
      status.textContent='发现新版本 '+available+'，保存输入后可更新。';$('easy-reload').hidden=false;
      saveUpdateState({phase:'available',target:available});
      blockedTarget='';try{const c=await caches.open('easy-pro-recovery-v1'),r=await c.match(new URL('_ep-state',location.href).href),s=await r?.json();blockedTarget=s?.blocked||'';if(s)workerState=s;}catch{}
      if(blockedTarget===available){notice('新版 '+available+' 曾恢复失败 · 暂停自动更新');}else {$('easy-update-notice').hidden=true;$('easy-open-settings').dataset.update='true';}
      syncApplyTimer();
      if(!manual)void applyUpdate();
    }catch{lastCheckResult='检查失败';status.textContent='暂时无法检查在线版本，当前功能不受影响。';}
    finally{checking=false;button.disabled=false;}
  }
  // Resolve the previous attempt: this page runs the requested version, or a stable one was restored.
  if(launchRecover)saveUpdateState({phase:'rollback',target:updateState.target||'',stage:'boot',reason:'recovery',lastFailureAt:Date.now()});
  else if(launchTarget&&launchTarget!==version){saveUpdateState({phase:'failed',target:launchTarget,stage:'install',reason:'fallback',lastFailureAt:Date.now()});updateFailures=Math.max(updateFailures,1);}
  else if(launchTarget)saveUpdateState({phase:'success',target:launchTarget,lastSuccessAt:Date.now(),reason:null});
  if('serviceWorker' in navigator)navigator.serviceWorker.addEventListener('message',event=>{
    const d=event.data;if(!d||typeof d!=='object')return;
    if(d.type==='ep-update-state'){workerVersion=d.worker||'';if(d.state)workerState=d.state;return;}
    if(d.type!=='ep-update-status'||!validVersion(d.target))return;
    // A late message about an older target must not overwrite the attempt in progress.
    if(updateState.target&&d.target!==updateState.target&&compareVersions(d.target,updateState.target)<0)return;
    if(d.phase==='downloading')saveUpdateState({phase:'downloading',target:d.target});
    else if(d.phase==='installing')saveUpdateState({phase:'installing',target:d.target,verified:d.verified||null});
    else if(d.phase==='failed')saveUpdateState({phase:'failed',target:d.target,stage:d.stage||'download',reason:d.reason||'download',lastFailureAt:Date.now()});
    else if(d.phase==='rollback'){saveUpdateState({phase:'rollback',target:d.target,restored:d.restored||'',lastFailureAt:Date.now()});notice('已恢复至稳定版本，你的个人数据未被清除。',false);}
    else if(d.phase==='success')saveUpdateState({phase:'success',target:d.target,lastSuccessAt:Date.now(),reason:null});
  });
  function startPolling(){if(pollTimer)clearInterval(pollTimer);pollTimer=null;if(document.visibilityState!=='visible')return;void checkVersion();pollTimer=setInterval(()=>void checkVersion(),45000);}
  document.addEventListener('visibilitychange',startPolling);
  window.addEventListener('online',()=>void checkVersion());
  window.addEventListener('pageshow',()=>void checkVersion());
  window.addEventListener('focus',()=>void checkVersion());
  startPolling();
  $('easy-update-action').addEventListener('click',()=>void applyUpdate(true));
  $('easy-storage-action')?.addEventListener('click',()=>{openSettings('backup');window.EasyViewport.reveal($('easy-backup-download'),settingsScroll,'start');});
  function renderVenues(){const state=window.GymJournal.venueState(),select=$('easy-venue-select');select.replaceChildren();for(const v of [{id:'',name:'原健身房 · 地图'},...state.venues]){const o=document.createElement('option');o.value=v.id;o.textContent=v.name;select.append(o);}select.value=state.id;$('easy-venue-current').textContent=select.selectedOptions[0]?.textContent||'';window.EasyInteraction?.sync?.(select);}
  $('easy-venue-select').addEventListener('change',()=>{const ok=window.GymJournal.selectVenue($('easy-venue-select').value);renderVenues();$('easy-venue-feedback').textContent=ok?'':'请先结束当前记录，或检查本机存储。';});
  // The venue form validates in the app: no native required bubble, no focus jump, no keyboard reset.
  const venueName=$('easy-venue-name'),venueError=$('easy-venue-error'),venueSubmit=$('easy-venue-submit');
  // The soft keyboard covers the lower part of the sheet: keep the field and its submit in view.
  venueName.addEventListener('focus',()=>{setTimeout(()=>{try{window.EasyViewport?.reveal?.(venueName,settingsScroll,'nearest');venueSubmit.scrollIntoView?.({block:'nearest'});}catch{}},260);});
  const venueProblem=value=>{const name=value.trim();if(!name)return '请输入场馆名称。';if(name.length>32)return '场馆名称不能超过 32 个字符。';if(window.GymJournal.venueState().venues.some(v=>v.name===name))return '这个场馆已经存在。';return '';};
  const syncVenueForm=()=>{const typed=venueName.value.trim().length>0,problem=venueProblem(venueName.value);venueSubmit.disabled=!typed;venueError.textContent=typed&&problem?problem:'';venueError.hidden=!venueError.textContent;venueName.setAttribute('aria-invalid',String(Boolean(venueError.textContent)));};
  venueName.addEventListener('input',syncVenueForm);
  $('easy-venue-form').addEventListener('submit',e=>{e.preventDefault();const problem=venueProblem(venueName.value);if(problem){venueError.textContent=problem;venueError.hidden=false;venueName.setAttribute('aria-invalid','true');venueName.focus({preventScroll:true});return;}const ok=window.GymJournal.addVenue(venueName.value.trim());renderVenues();$('easy-venue-feedback').textContent=ok?'':'正在记录或本机存储失败，请稍后再试。';if(ok){e.target.reset();syncVenueForm();}});
  $('easy-open-settings').addEventListener('click',()=>openSettings('home'));
  $('easy-sync-summary').addEventListener('click',()=>{openSettings('sync');window.EasyViewport.reveal($('journal-sync'),settingsScroll,'start');});
  $('easy-settings-people-manage').addEventListener('click',()=>{$('journal-manage-profiles')?.click();});
  $('easy-settings-device-open').addEventListener('click',()=>{dialog.close();$('view-data')?.click();if(window.GymJournal?.openDeviceMeasurements())requestAnimationFrame(()=>requestAnimationFrame(()=>{const panel=$('measure-device-panel'),scroll=$('journal-scroll');if(panel&&!panel.hidden&&scroll)window.EasyViewport.reveal(panel,scroll,'start');}));});
  $('easy-close-settings').addEventListener('click',()=>dialog.close());
  // 浏览器与 Android 壳的状态栏颜色取自 theme-color：切换主题、系统主题变化时都要同步，
  // 否则深色模式下顶栏仍是浅色，与页面割裂。
  const themeColorMeta=document.querySelector('meta[name="theme-color"]');
  const syncThemeColor=()=>{if(!themeColorMeta)return;const mode=document.documentElement.dataset.theme||'light';const dark=mode==='dark'||(mode==='system'&&window.matchMedia?.('(prefers-color-scheme: dark)').matches);const next=dark?'#000000':'#f2f2f7';if(themeColorMeta.getAttribute('content')!==next)themeColorMeta.setAttribute('content',next);};
  window.matchMedia?.('(prefers-color-scheme: dark)').addEventListener?.('change',syncThemeColor);
  syncThemeColor();
  const theme=$('easy-theme');theme.value=document.documentElement.dataset.theme||'light';theme.addEventListener('change',()=>{document.documentElement.dataset.theme=theme.value;try{localStorage.setItem('easy-pro-theme',theme.value);}catch{}syncThemeColor();});

  window.EasyInteraction.choices(theme);
  const haptic=$('easy-haptic');haptic.checked=true;try{haptic.checked=localStorage.getItem('easy-pro-haptic')!=='off';}catch{}if(typeof navigator.vibrate!=='function'){haptic.disabled=true;$('easy-haptic-note').hidden=false;$('easy-haptic-note').textContent='当前设备不支持震动';}haptic.addEventListener('change',()=>{try{localStorage.setItem('easy-pro-haptic',haptic.checked?'on':'off');}catch{}});
  const delight=$('easy-delight');try{delight.checked=localStorage.getItem('easy-pro-delight')!=='off';}catch{delight.checked=false;}delight.addEventListener('change',()=>{try{localStorage.setItem('easy-pro-delight',delight.checked?'on':'off');}catch{delight.checked=false;}if(!delight.checked)window.EasyInteraction.clearDelight();});
  $('easy-check-update').addEventListener('click',()=>void checkVersion(true));
  $('easy-reload').addEventListener('click',()=>void applyUpdate(true));
  const currentOwner=()=>window.EasyAccountScope?.owner??null;
  // An account transition in flight (locked): no verified owner, so no private data may be
  // exported as this person's backup and nothing may be restored into the legacy shared keys.
  const scopeLocked=()=>Boolean(window.EasyAccountScope?.locked);
  const LOCKED_BACKUP_NOTE='账户状态未确认：本次只导出设备偏好，不含个人数据；请登录账户或切换到本机模式后重新导出。';
  const backupStatus=message=>scopeLocked()?LOCKED_BACKUP_NOTE:message;
  // Snapshots and diagnostics must inspect the store the current phase really uses.
  const trainingKey=()=>window.EasyAccountScope?.key?.('gym-map-training-v1')??'gym-map-training-v1';
  function backupText(){return window.GymRecordCore.collectDeviceBackup(localStorage,version,currentOwner(),{locked:scopeLocked()});}
  const hashText=async text=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text))),b=>b.toString(16).padStart(2,'0')).join('');
  const canonicalValues=v=>JSON.stringify(Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])));
  async function checkedBackup(){const b=JSON.parse(backupText());b.schema=1;b.sha256=await hashText(canonicalValues(b.values));return JSON.stringify(b,null,2);}
  async function verifyBackup(text){if(typeof text!=='string'||text.length>12000000)throw Error('备份过大或格式不正确');const b=JSON.parse(text);if(!b||b.format!=='easy-pro-device-backup'||b.version!==1||!b.values||typeof b.values!=='object'||Array.isArray(b.values))throw Error('不是受支持的 Easy Pro 备份');if(b.schema!==undefined&&b.schema!==1)throw Error('备份数据结构版本不兼容');if(b.sha256!==undefined&&(!/^[a-f0-9]{64}$/.test(b.sha256)||await hashText(canonicalValues(b.values))!==b.sha256))throw Error('备份完整性校验失败，请使用原始文件');return b;}
  function revealBackup(text){const a=$('easy-backup-text');a.value=text;a.hidden=false;window.EasyViewport.focus(a);a.select();}
  $('easy-backup-copy').addEventListener('click',async()=>{try{const text=await checkedBackup();try{await navigator.clipboard.writeText(text);try{localStorage.setItem('easy-pro-last-backup',new Date().toISOString());}catch{}$('easy-backup-status').textContent=backupStatus('本机备份已复制；请另存到独立设备，复制不代表已完成灾备。');clearStorageAlert();}catch{revealBackup(text);$('easy-backup-status').textContent='请长按复制下方文本。';}}catch{$('easy-backup-status').textContent='读取本机数据失败。';}});
  $('easy-backup-download').addEventListener('click',async()=>{try{const text=await checkedBackup(),url=URL.createObjectURL(new Blob([text],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download='Easy-Pro-backup-'+new Date().toISOString().slice(0,10)+'.json';dialog.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);revealBackup(text);$('easy-backup-status').textContent=backupStatus('已发起文件保存；若手机未出现下载，可复制下方文本。');clearStorageAlert();}catch{$('easy-backup-status').textContent='生成备份失败。';}});
  // Non-destructive device-only restore. Never import cloud sequence, tombstones or sync queues.
  let restoreSource=null;
  // 备份、恢复与对账材料只属于当前这一次请求：账户变化、退出或关闭设置页时全部清掉，
  // 同设备的下一位使用者不能在页面上看到上一账户的训练与健康记录。
  function clearSensitiveViews(){
    const backup=$('easy-backup-text');if(backup){backup.value='';backup.hidden=true;}
    const input=$('easy-restore-input');if(input)input.value='';
    const file=$('easy-restore-file');if(file)file.value='';
    restoreSource=null;
    for(const id of ['easy-restore-apply','easy-restore-pending','easy-restore-reload']){const el=$(id);if(el)el.hidden=true;}
    for(const id of ['easy-restore-status','easy-backup-status','easy-conflict-status','easy-cloud-trash-status','easy-trash-status']){const el=$(id);if(el)el.textContent='';}
    const snaps=$('easy-snapshot-list');if(snaps)snaps.replaceChildren();
    const snapshotStatus=$('easy-snapshot-status');if(snapshotStatus)snapshotStatus.textContent='';
    if(typeof conflictHost!=='undefined'&&conflictHost)conflictHost.replaceChildren();
    if(typeof cloudList!=='undefined'&&cloudList)cloudList.replaceChildren();
    // 回收站只在展开时重绘：面板开着时切换账户，上一位使用者的删除记录会一直留在页面上。
    const trashList=$('easy-trash-list');if(trashList)trashList.replaceChildren();
    const trash=$('easy-trash-panel');if(trash)trash.open=false;
  }
  const planRestore=text=>window.GymRecordCore.planDeviceRestore(text,k=>localStorage.getItem(k),currentOwner(),{locked:scopeLocked()});
  function describeRestore(p){return '可补充健康 '+p.healthCount+' 项、器械/偏好 '+p.settingsCount+' 项、训练草稿 '+p.draftCount+' 项；跳过已有 '+p.skipped+' 项。备份含 '+p.training+' 组训练、'+p.pending+' 项待同步操作，仅供核对，不会自动上传。';}
  $('easy-restore-file').addEventListener('change',async()=>{const file=$('easy-restore-file').files?.[0];if(!file)return;try{if(file.size>12000000)throw Error('文件过大');$('easy-restore-input').value=await file.text();restoreSource=null;$('easy-restore-apply').hidden=true;$('easy-restore-status').textContent='文件已读取，请检查。';}catch(e){$('easy-restore-status').textContent=e.message;}});
  $('easy-restore-input').addEventListener('input',()=>{restoreSource=null;$('easy-restore-apply').hidden=true;$('easy-restore-pending').hidden=true;});
  $('easy-restore-preview').addEventListener('click',async()=>{try{const text=$('easy-restore-input').value,b=await verifyBackup(text);if($('easy-restore-input').value!==text)return;restoreSource=text;const p=planRestore(text);$('easy-restore-status').textContent=(b.sha256?'完整性校验通过。':'旧版无校验码，请确认原始备份。')+describeRestore(p);$('easy-restore-apply').hidden=p.changes.size===0;$('easy-restore-pending').hidden=p.pending===0;}catch(e){restoreSource=null;$('easy-restore-status').textContent='无法恢复：'+e.message;$('easy-restore-apply').hidden=true;$('easy-restore-pending').hidden=true;}});
  $('easy-restore-apply').addEventListener('click',async()=>{
    if(!restoreSource)return;
    try{
      const source=restoreSource;await verifyBackup(source);if(restoreSource!==source)return;const p=planRestore(source);
      if(!p.changes.size){$('easy-restore-status').textContent=describeRestore(p);$('easy-restore-apply').hidden=true;return;}
      if(!await window.EasyInteraction.confirm('仅恢复缺失的本机项目？请先保存正在编辑的内容。'))return;
      if(restoreSource!==source)return;
      window.GymRecordCore.applyDeviceRestore(source,localStorage,p.changes,currentOwner());
      // The page keeps drafts in memory; a restored draft key would be overwritten by
      // the next keystroke unless the running modules observe the change.
      for(const key of p.changes.keys()){
        try{window.dispatchEvent(new StorageEvent('storage',{key,newValue:localStorage.getItem(key),storageArea:localStorage}));}catch{}
      }
      $('easy-restore-status').textContent='已补充 '+p.changes.size+' 个存储项目。'+describeRestore(p);
      $('easy-restore-apply').hidden=true;$('easy-restore-pending').hidden=true;$('easy-restore-reload').hidden=false;restoreSource=null;
    }catch(e){$('easy-restore-status').textContent='恢复未完成：'+e.message;}
  });
  $('easy-restore-reload').addEventListener('click',async()=>{if(await window.EasyInteraction.confirm('确认已保存当前输入，再重新加载？'))location.reload();});
  $('easy-restore-pending').addEventListener('click',async()=>{
    try{const b=await verifyBackup(restoreSource),owner=currentOwner(),prefix=owner?'easy-pro-account-scope:'+owner+':':'';const d=JSON.parse(b.values[prefix+'gym-map-training-v1']||'{}'),q=JSON.parse(b.values[prefix+'gym-map-sync-queue-v1']||'{}');const current=JSON.parse((owner?localStorage.getItem(prefix+'gym-map-training-v1'):localStorage.getItem('gym-map-training-v1'))||'{}');const pending=window.GymRecordCore.pendingBackupEntries(d,q);const sets=new Map((current.sets||[]).map(s=>[s.id,s]));const rows=pending.map(op=>({...op,localComparison:op.kind==='set'?(sets.has(op.item_id)?'当前本机存在同ID':'当前本机无同ID，仍需核对云端'):'需核对',payload:op.deleted?null:op.payload}));revealBackup(JSON.stringify({format:'easy-pro-pending-review',createdAt:new Date().toISOString(),warning:'对账材料，不是恢复文件；未核实云端，不要批量上传',rows},null,2));$('easy-restore-status').textContent='已生成本机对账材料，可复制留存；没有发送或覆盖任何云端记录。';}catch(e){$('easy-restore-status').textContent='对账材料生成失败：'+e.message;}
  });
  // Rolling local snapshots are a secondary copy, not a replacement for the authoritative store or an off-device backup.
  let snapshotDbPromise=null,snapshotBusy=false,snapshotLast=0,snapshotHash='',snapshotFailures=0;
  function snapshotDb(){
    if(snapshotDbPromise)return snapshotDbPromise;
    snapshotDbPromise=new Promise((resolve,reject)=>{if(!window.indexedDB){reject(Error('不支持 IndexedDB'));return;}const req=indexedDB.open('easy-pro-device-snapshots-v1',1);req.onupgradeneeded=()=>{if(!req.result.objectStoreNames.contains('snapshots'))req.result.createObjectStore('snapshots',{keyPath:'id'});};req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);req.onblocked=()=>reject(Error('快照存储被占用'));}).catch(e=>{snapshotDbPromise=null;throw e;});
    return snapshotDbPromise;
  }
  const snapshotOwner=()=>window.EasyAccountScope?.owner??null;
  const snapshotEpoch=()=>window.EasyAccountScope?.epoch??0;
  // Snapshots belong to one owner; a run that outlives an account switch is discarded.
  async function snapshots(owner=snapshotOwner()){const db=await snapshotDb();const rows=await new Promise((resolve,reject)=>{const tx=db.transaction('snapshots','readonly'),r=tx.objectStore('snapshots').getAll();r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});return rows.filter(row=>row.owner===owner).sort((a,b)=>b.createdAt.localeCompare(a.createdAt));}
  async function refreshSnapshots(){
    const startedOwner=snapshotOwner(),startedEpoch=snapshotEpoch();
    const status=$('easy-snapshot-status'),list=$('easy-snapshot-list'),old=list.value;
    try{const all=await snapshots(),rows=[];let damaged=0;for(const row of all){try{await verifySnapshot(row);rows.push(row);}catch{damaged++;}}list.replaceChildren();for(const row of rows){const opt=document.createElement('option');opt.value=row.id;opt.textContent=new Date(row.createdAt).toLocaleString()+' · '+Math.round(row.size/1024)+' KB';list.append(opt);}if(rows.some(x=>x.id===old))list.value=old;status.textContent=(rows.length?'本机保留 '+rows.length+' 份已校验快照 · 最新 '+new Date(rows[0].createdAt).toLocaleString():'还没有已校验快照')+(damaged?'；'+damaged+' 份无法校验，原件保留':'');$('easy-snapshot-restore').disabled=!rows.length;$('easy-snapshot-copy').disabled=!rows.length;}
    catch{status.textContent='快照存储不可用，仍可手动导出备份。';}
  }
  async function createSnapshot(force=false){
    if(snapshotBusy||(!force&&(document.visibilityState!=='visible'||Date.now()-snapshotLast<3600000)))return;
    const startedOwner=snapshotOwner(),startedEpoch=snapshotEpoch();
    const stale=()=>startedOwner!==snapshotOwner()||startedEpoch!==snapshotEpoch();
    snapshotBusy=true;
    try{
      const raw=localStorage.getItem(trainingKey());if(raw!==null){const d=JSON.parse(raw);if(!Array.isArray(d.profiles)||!Array.isArray(d.sets)||!Array.isArray(d.movements)||d._schemaVersion!==undefined&&d._schemaVersion!==1)throw Error('当前训练数据格式异常');}
      const text=await checkedBackup(),b=JSON.parse(text),size=new TextEncoder().encode(text).length;if(size>12000000)throw Error('备份过大');
      const all=await snapshots(),rows=[],now=Date.now();for(const row of all){try{await verifySnapshot(row);rows.push(row);}catch{/* Keep damaged originals out of normal retention/deduplication. */}}
      if(!force&&rows.length&&now-Date.parse(rows[0].createdAt)<3600000){snapshotLast=Date.parse(rows[0].createdAt);snapshotFailures=0;clearStorageAlert('snapshot');return;}
      if(rows.some(r=>r.sha256===b.sha256)){snapshotLast=now;snapshotFailures=0;clearStorageAlert('snapshot');if(force)await refreshSnapshots();return;}
      const db=await snapshotDb(),id=crypto.randomUUID(),createdAt=new Date().toISOString();
      await new Promise((resolve,reject)=>{const tx=db.transaction('snapshots','readwrite'),store=tx.objectStore('snapshots');if(stale())throw Error('账户已切换');store.put({id,owner:startedOwner,createdAt,sha256:b.sha256,size,text});let total=size;for(let i=0;i<rows.length;i++){total+=rows[i].size;if(i>=6||total>28000000)store.delete(rows[i].id);}tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error||Error('快照写入取消'));});
      snapshotLast=now;snapshotHash=b.sha256;snapshotFailures=0;clearStorageAlert('snapshot');await refreshSnapshots();
    }catch(e){snapshotFailures++;$('easy-snapshot-status').textContent='未生成快照：'+(e.message||'存储不可用')+'；旧快照保留。';if(snapshotFailures>=2)showStorageAlert('snapshot','本机快照连续失败，请导出独立备份。');}
    finally{snapshotBusy=false;}
  }
  $('easy-snapshot-panel').addEventListener('toggle',()=>{if($('easy-snapshot-panel').open)void refreshSnapshots();});
  $('easy-snapshot-create').addEventListener('click',()=>void createSnapshot(true));
  async function verifySnapshot(r){const b=await verifyBackup(r.text);if(!b.sha256||b.sha256!==r.sha256||new TextEncoder().encode(r.text).length!==r.size||!Number.isFinite(Date.parse(r.createdAt)))throw Error('快照元数据与内容不一致');return b;}
  async function selectedSnapshot(){const owner=snapshotOwner(),epoch=snapshotEpoch();const id=$('easy-snapshot-list').value,r=(await snapshots(owner)).find(x=>x.id===id);if(owner!==snapshotOwner()||epoch!==snapshotEpoch())throw Error('账户已切换');if(!r)throw Error('快照不存在');await verifySnapshot(r);return r.text;}
  $('easy-snapshot-restore').addEventListener('click',async()=>{try{$('easy-restore-panel').open=true;$('easy-restore-input').value=await selectedSnapshot();$('easy-restore-input').dispatchEvent(new Event('input'));$('easy-restore-preview').click();}catch{$('easy-snapshot-status').textContent='快照无法通过校验。';}});
  $('easy-snapshot-copy').addEventListener('click',async()=>{try{const text=await selectedSnapshot();try{await navigator.clipboard.writeText(text);$('easy-snapshot-status').textContent='快照已复制，请保存到设备外部。';}catch{revealBackup(text);}}catch{$('easy-snapshot-status').textContent='快照无法通过校验。';}});
  setTimeout(()=>void createSnapshot(),5000);setInterval(()=>void createSnapshot(),300000);
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')void createSnapshot();});
  window.addEventListener('easy-storage-warning',()=>{storageRisk=true;$('easy-backup-status').textContent='草稿未能写入本机存储，请保留当前页面并尽快备份。';showStorageAlert('storage','本机存储写入受限，请保留当前页面并导出备份。');});
  const trashPanel=$('easy-trash-panel');
  // ---- Sync conflicts ------------------------------------------------------
  // Both versions stay persisted until the user decides. Every write re-reads
  // the record and the owner first, so a stale decision can never overwrite a
  // newer server revision or another account's data.
  const conflictHost=$('easy-conflict-host'),conflictStatus=$('easy-conflict-status');
  const conflictKindLabels={set:'训练组',activity:'其它运动/身体/计划',backup:'更正备份',health:'健康记录',measurement:'身体数据',profile:'训练人',movement:'动作'};
  const conflictReasonLabels={CONCURRENT_UPDATE:'另一台设备更新了这条记录',DELETE_VS_UPDATE:'一条记录被删除，另一条被修改',NATURAL_KEY:'同一自然键无法安全改 ID',UNSUPPORTED:'这条记录无法自动合并'};
  const conflictChoiceLabels={keep_both:'保留双方',keep_local:'保留本机',keep_server:'保留云端',retain:'稍后处理'};
  // 缓存抛出的冲突码不直接给用户看：界面只说这次为什么没处理完、下一步能做什么。
  const conflictErrorText=error=>{
    const code=String(error?.code??'');
    if(code==='CONFLICT_DELETION_REVIVAL')return '云端这条记录已被删除，不能把已删除的记录改回来。';
    if(code==='CONFLICT_NO_PENDING')return '这条冲突已经没有待同步的本机版本。';
    if(code==='CONFLICT_STALE')return '云端版本已变化，请刷新后重新确认。';
    if(code==='CONFLICT_NOT_FOUND')return '这条冲突已经处理或不存在。';
    if(code==='CONFLICT_UNSUPPORTED_CHOICE')return '这个选项不适用于这条冲突。';
    return error?.message||'请重试';
  };
  const describeSnapshot=(side,full=false)=>{
    if(!side?.available)return '（无此版本）';
    const head=(side.deleted?'已删除':'已修改')+' · '+(conflictKindLabels[side.kind]??side.kind)+' · '+side.item_id;
    if(side.deleted)return head;
    const text=JSON.stringify(side.payload??{},null,1);
    // 健康记录与身体数据按日期合并：两版原文必须完整列出，用户才看得懂该选哪一边。
    return head+'\n'+(full?text:text.slice(0,600)+(text.length>600?'…':''));
  };
  const ownerEpoch=()=>({owner:window.EasyAccountScope?.owner??null,epoch:window.EasyAccountScope?.epoch??0});
  async function renderConflicts(){
    if(!conflictHost)return;
    conflictHost.replaceChildren();
    const api=window.EasySyncConflicts;
    if(!api||!window.EasyAccountScope?.account){const p=document.createElement('p');p.className='ep-group-note';p.textContent='登录账户后才会出现同步冲突。';conflictHost.append(p);return;}
    let list=[];
    try{list=await api.list();}catch{conflictStatus.textContent='暂时无法读取冲突记录。';return;}
    const open=list.filter(x=>x.status==='open');
    if(!list.length){const p=document.createElement('p');p.className='ep-group-note';p.textContent='没有需要处理的冲突。';conflictHost.append(p);return;}
    for(const summary of list){
      const row=document.createElement('div');row.className='easy-trash-row';
      const label=document.createElement('p');
      label.textContent=(conflictKindLabels[summary.kind]??summary.kind)+' · '+(conflictReasonLabels[summary.reason]??summary.reason)+(summary.status==='resolved'?' · 已处理':'');
      row.append(label);
      if(summary.status==='open'){
        let detail;
        try{detail=await api.get(summary.id);}catch{continue;}
        // 「保留双方」只有在能真正另存为一条新记录时才提供：
        // · 健康记录与身体数据的云端投影按日期识别，另存的副本不会出现在用户可见的记录里；
        // · 自然键（body: / plan:）冲突无法安全改 ID，两版不能共存；
        // · 本机这条是删除：没有可另存的版本。
        // 云端已删除而本机是修改时，缓存会把本机版本另存为新记录、原记录保持墓碑，保留双方安全且可完成。
        const itemId=String(detail.local?.item_id??detail.server?.item_id??'');
        const natural=summary.kind==='activity'&&['body:','plan:'].some(prefix=>itemId.startsWith(prefix));
        const localDelete=Boolean(detail.local?.deleted),serverDelete=Boolean(detail.server?.deleted);
        const keepBothSafe=!['health','measurement'].includes(summary.kind)&&!natural&&!localDelete;
        // 云端已删除、本机是修改：缓存拒绝把已删除的记录改回来，界面不能给出一个必然失败的按钮。
        const keepLocalBlocked=serverDelete&&!localDelete;
        // 涉及删除或不能另存的冲突，两版原文都要完整列出，用户才看得懂该选哪一边。
        const showFull=!keepBothSafe||serverDelete||localDelete;
        const versions=document.createElement('pre');versions.className='easy-diagnostic-report';
        versions.textContent='本机版本：'+describeSnapshot(detail.local,showFull)+'\n\n云端版本：'+describeSnapshot(detail.server,showFull);
        row.append(versions);
        if(detail.stale){const note=document.createElement('p');note.className='ep-group-note';note.textContent='云端已有更新的版本，请先刷新再决定。';row.append(note);}
        if(!keepBothSafe){const note=document.createElement('p');note.className='ep-group-note';note.textContent=natural?'同一自然键的两版不能并存，不能另存为新记录。请选择保留本机或保留云端；两版原文都完整列在上面。':localDelete?'本机这条是删除，不能另存为新记录。请选择保留本机（按云端最新版本执行这次删除）或保留云端；两版原文都完整列在上面。':'这类记录按日期合并，不能另存为新记录。请选择保留本机或保留云端；两版原文都完整列在上面。';row.append(note);}
        if(keepLocalBlocked){const note=document.createElement('p');note.className='ep-group-note';note.textContent='云端这条记录已被删除，不能把已删除的记录改回来。可以保留双方（本机版本另存为新记录）或保留云端。';row.append(note);}
        const actions=document.createElement('div');actions.className='ep-detail-actions';
        for(const choice of ['keep_both','keep_local','keep_server','retain']){
          const button=document.createElement('button');button.type='button';button.className=choice==='keep_server'?'journal-quiet':'journal-primary';
          button.textContent=conflictChoiceLabels[choice];
          if((choice==='keep_both'&&!keepBothSafe)||(choice==='keep_local'&&keepLocalBlocked)){button.disabled=true;button.setAttribute('aria-disabled','true');}
          button.addEventListener('click',async()=>{
            button.disabled=true;
            try{
              const started=ownerEpoch();
              if(detail.stale&&choice!=='retain'){conflictStatus.textContent='云端版本已变化，已为你刷新，请重新确认。';await renderConflicts();return;}
              if(choice==='keep_both'&&!await window.EasyInteraction.confirm('保留双方：本机版本会另存为一条新记录，云端原记录保持不变。')){button.disabled=false;return;}
              if(choice==='keep_server'&&!await window.EasyInteraction.confirm('放弃本机待同步的版本，只保留云端版本？此操作不可撤销。')){button.disabled=false;return;}
              const now=ownerEpoch();
              if(now.owner!==started.owner||now.epoch!==started.epoch)throw Error('账户已变化');
              const fresh=await api.get(summary.id);
              if(fresh.updated_at!==detail.updated_at&&choice!=='retain')throw Error('冲突记录已变化');
              const result=await api.resolve(summary.id,choice);
              conflictStatus.textContent=result?.conflict?.resolution?.note||'已处理。';
              await window.GymJournal?.syncNow?.({interactive:true});
            }catch(error){conflictStatus.textContent='未处理：'+conflictErrorText(error);}
            finally{button.disabled=false;await renderConflicts();}
          });
          actions.append(button);
        }
        row.append(actions);
      }else if(summary.hasResolution){
        const note=document.createElement('p');note.className='ep-group-note';note.textContent='处理结果：'+summary.id.slice(0,40);
        row.append(note);
      }
      conflictHost.append(row);
    }
    if(open.length){
      const clear=document.createElement('button');clear.type='button';clear.className='journal-quiet';clear.textContent='清理已处理的记录';
      clear.addEventListener('click',async()=>{try{await api.clearResolved();}catch{}await renderConflicts();});
      conflictHost.append(clear);
    }
  }
  window.addEventListener('easy-sync-conflict',()=>{if(dialog.open)void renderConflicts();});
  window.addEventListener('easy-account-access-change',()=>{if(dialog.open)void renderConflicts();});
  // ---- Cross-device recycle bin -------------------------------------------
  const cloudList=$('easy-cloud-trash-list'),cloudStatus=$('easy-cloud-trash-status');
  const PURGED_KEY='easy-pro-purged-tombstones-v1';
  const readPurged=()=>{try{const v=JSON.parse(localStorage.getItem(PURGED_KEY)||'[]');return Array.isArray(v)?v.filter(x=>typeof x==='string'):[];}catch{return [];}};
  const writePurged=ids=>{try{localStorage.setItem(PURGED_KEY,JSON.stringify([...new Set(ids)].slice(-500)));}catch{}};
  async function renderCloudTrash(){
    if(!cloudList)return;
    cloudList.replaceChildren();
    const cache=window.EasyAccountCache;
    if(!cache||!window.EasyAccountScope?.account){const p=document.createElement('p');p.className='ep-group-note';p.textContent='登录账户后才会显示云端已删除的记录。';cloudList.append(p);return;}
    let rows=[];
    try{rows=await cache.tombstones();}catch{cloudStatus.textContent='暂时无法读取云端回收站。';return;}
    const purged=new Set(readPurged());
    rows=rows.filter(row=>!purged.has(row.kind+':'+row.item_id));
    if(!rows.length){const p=document.createElement('p');p.className='ep-group-note';p.textContent='云端没有已删除的记录。';cloudList.append(p);return;}
    for(const row of rows){
      const item=document.createElement('div');item.className='easy-trash-row';
      const label=document.createElement('p');
      label.textContent=(conflictKindLabels[row.kind]??row.kind)+' · '+row.item_id;
      const actions=document.createElement('div');actions.className='ep-detail-actions';
      const restore=document.createElement('button');restore.type='button';restore.className='journal-quiet';restore.textContent='恢复为新记录';
      const hasContent=Boolean(row.restorable)&&row.payload&&typeof row.payload==='object'&&Object.keys(row.payload).length>0;
      restore.disabled=!hasContent;
      restore.addEventListener('click',async()=>{
        restore.disabled=true;
        try{
          const started=ownerEpoch();
          if(!await window.EasyInteraction.confirm('恢复为一条新记录？原删除记录保留，不会覆盖任何现有记录。'))return;
          const now=ownerEpoch();
          if(now.owner!==started.owner||now.epoch!==started.epoch)throw Error('账户已变化');
          await cache.restoreTombstone(row.kind,row.item_id,row.payload);
          if(row.kind!=='set'&&row.kind!=='backup')cloudStatus.textContent='已恢复为新记录并进入同步队列。';
          await window.GymJournal?.syncNow?.({interactive:true});
          cloudStatus.textContent='已恢复为新记录并进入同步队列。';
        }catch(error){cloudStatus.textContent='未恢复：'+(error?.message||'请重试');}
        finally{await renderCloudTrash();}
      });
      const purge=document.createElement('button');purge.type='button';purge.className='journal-quiet ep-danger-confirm';purge.textContent='永久删除';
      purge.addEventListener('click',async()=>{
        purge.disabled=true;
        try{
          const started=ownerEpoch();
          if(!await window.EasyInteraction.confirm('永久删除这条云端记录？此操作不可撤销，且其它设备也无法再恢复。'))return;
          const now=ownerEpoch();
          if(now.owner!==started.owner||now.epoch!==started.epoch)throw Error('账户已变化');
          try{await cache.purge(row.kind,row.item_id);cloudStatus.textContent='已从云端永久删除。';}
          catch(error){
            if(error?.code!=='PURGE_UNSUPPORTED')throw error;
            writePurged([...readPurged(),row.kind+':'+row.item_id]);
            cloudStatus.textContent='云端尚未提供彻底删除接口，已在本机隐藏；原记录仍保存在云端。';
          }
        }catch(error){cloudStatus.textContent='未删除：'+(error?.message||'请重试');}
        finally{await renderCloudTrash();}
      });
      if(!hasContent){const note=document.createElement('p');note.className='ep-group-note';note.textContent='这条记录的内容已不在本机，且云端未保留删除前的内容，无法直接恢复；本机回收站或备份中仍可恢复。';item.append(label,note,actions);}else item.append(label,actions);
      actions.append(restore,purge);
      cloudList.append(item);
    }
  }
  function renderTrash(){const list=$('easy-trash-list');list.replaceChildren();const rows=window.GymJournal?.trashList()||[];if(!rows.length){list.textContent='没有可恢复的记录';return;}for(const x of rows){const item=document.createElement('div'),label=document.createElement('p'),btn=document.createElement('button');item.className='easy-trash-row';label.textContent=x.day+' · '+x.person+' · '+x.summary;btn.type='button';btn.className='journal-quiet';btn.textContent='恢复';btn.addEventListener('click',async()=>{if(!await window.EasyInteraction.confirm(x.kind==='set'?'恢复此训练组为一条新记录？':'恢复此记录为一条新记录？'))return;btn.disabled=true;const ok=await window.GymJournal.restoreTrash(x.id);$('easy-trash-status').textContent=ok?'已恢复并进入正常同步队列。':'无法恢复，请核对原人员和记录。';renderTrash();});item.append(label,btn);list.append(item);}}
  trashPanel.addEventListener('toggle',()=>{if(trashPanel.open){renderTrash();void renderCloudTrash();}});
  const diagPanel=$('easy-diagnostic-panel');
  async function diagnostic(){
    // Ask the worker for its own version and recovery state and wait briefly, so the report never
    // shows placeholders while the reply is still in flight. No worker means a graceful empty.
    const workerReply=new Promise(resolve=>{
      if(!('serviceWorker' in navigator)){resolve(null);return;}
      let settled=false;
      const finish=value=>{if(settled)return;settled=true;navigator.serviceWorker.removeEventListener('message',onMessage);clearTimeout(timer);resolve(value);};
      const onMessage=e=>{if(e.data&&e.data.type==='ep-update-state')finish(e.data);};
      const timer=setTimeout(()=>finish(null),1000);
      navigator.serviceWorker.addEventListener('message',onMessage);
    });
    navigator.serviceWorker?.controller?.postMessage({type:'ep-update-request'});
    const reply=await workerReply;
    if(reply){workerVersion=reply.worker||'';if(reply.state)workerState=reply.state;}
    let usage=null,quota=null,persisted=null,cacheVersions=[],localBytes=0,storageStatus='正常',lastBackup=null;
    try{for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);if(k)localBytes+=(k.length+(localStorage.getItem(k)||'').length)*2;}lastBackup=localStorage.getItem('easy-pro-last-backup');JSON.parse(localStorage.getItem(trainingKey())||'{}');}catch{storageStatus='读取异常';}
    try{const e=await navigator.storage?.estimate();usage=e?.usage??null;quota=e?.quota??null;persisted=await navigator.storage?.persisted()??null;}catch{}
    try{cacheVersions=(await caches.keys()).filter(k=>/^easy-pro-shell-\d+\.\d+\.\d+$/.test(k)).map(k=>k.slice('easy-pro-shell-'.length));}catch{}
    let localSnapshots=null;try{localSnapshots=(await snapshots()).map(x=>({时间:x.createdAt,字节:x.size}));}catch{}
    const d=window.GymJournal?.diagnostic();
    const report={网页版本:version,数据结构:1,启动初始化毫秒:window.EasyBoot?.ms??null,网络:navigator.onLine?'在线':'离线',本机存储:storageStatus,本机数据估算字节:localBytes,站点占用字节:usage,站点配额字节:quota,持久存储:persisted,待同步操作:d?.queue>=0?d.queue:'无法读取',训练同步状态:d?.sync??'未知',最近同步时间:d?.lastSyncSuccess?new Date(d.lastSyncSuccess).toISOString():null,连续同步失败:d?.failures??null,记录数量:d?.records??null,缓存版本:cacheVersions,本机快照:localSnapshots,更新检查:lastCheckResult,软件更新:{当前阶段:updateState.phase||'idle',目标版本:updateState.target??null,在线版本:updateState.online??null,服务进程版本:workerVersion||'未确认',待安装版本:workerState?.pending??null,最近稳定版本:workerState?.good??null,被阻止版本:workerState?.blocked??null,最近检查时间:updateState.lastCheckAt?new Date(updateState.lastCheckAt).toISOString():null,最近失败阶段:updateState.stage??null,最近失败原因:updateState.reason??null,重试次数:updateFailures,更新拦截:window.EasyProUpdateView?.blocked()?'正在写入数据':storageRisk?'本机存储写入受限':window.EasyProUpdateView?.soft?.()?'存在未提交草稿':null,恢复模式:launchRecover,完整性校验:updateState.verified??null,最近成功启动确认:updateState.lastSuccessAt?new Date(updateState.lastSuccessAt).toISOString():null},最近备份操作:lastBackup};
    $('easy-diagnostic-report').textContent=JSON.stringify(report,null,2);
    return report;
  }
  diagPanel.addEventListener('toggle',()=>{if(diagPanel.open)void diagnostic();});
  $('easy-diagnostic-refresh').addEventListener('click',()=>void diagnostic());
  $('easy-diagnostic-copy').addEventListener('click',async()=>{const report=await diagnostic();try{await navigator.clipboard.writeText(JSON.stringify(report,null,2));$('easy-diagnostic-status').textContent='已复制诊断报告';}catch{$('easy-diagnostic-status').textContent='复制不可用，请长按选择诊断报告。';}});
  $('easy-persist').addEventListener('click',async()=>{try{const ok=await navigator.storage?.persist();$('easy-diagnostic-status').textContent=ok?'已获得持久存储许可，仍需独立备份。':'系统未授予持久存储，仍可正常使用。';await diagnostic();}catch{$('easy-diagnostic-status').textContent='当前运行环境不支持此功能。';}});
  $('easy-recover').addEventListener('click',async()=>{if(!navigator.serviceWorker?.controller){$('easy-diagnostic-status').textContent='恢复服务尚未就绪；请先备份数据。';return;}if(!await window.EasyInteraction.confirm('恢复程序不会清理个人数据。请先保存输入，继续？'))return;const url=new URL(location.href);url.searchParams.delete('epv');url.searchParams.set('eprecover','1');location.replace(url.href);});
  window.addEventListener('online',showConnectivity);window.addEventListener('offline',showConnectivity);
  // 账户身份一变（登录、切换、退出、会话失效）就清掉页面上属于上一位使用者的内容；
  // 关闭设置页同样清掉，备份文本只在这次请求期间留在页面里。
  window.EasyAccountScope?.onChange?.(clearSensitiveViews);
  window.addEventListener('easy-account-access-change',clearSensitiveViews);
  dialog.addEventListener('close',clearSensitiveViews);
  if('serviceWorker' in navigator&&location.protocol!=='file:'){
    navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'}).then(showConnectivity).catch(showConnectivity);
    function acknowledge(){navigator.serviceWorker.controller?.postMessage({type:'ep-boot-ok',version});navigator.serviceWorker.controller?.postMessage({type:'ep-update-request'});}
    navigator.serviceWorker.addEventListener('controllerchange',()=>{showConnectivity();if(window.EasyBoot?.readyState)acknowledge();});
    navigator.serviceWorker.ready.then(()=>{if(window.EasyBoot?.readyState)acknowledge();}).catch(()=>{});
  }else showConnectivity();
  if(window.EasyProUpdateView&&document.querySelector('#journal-profile')){window.EasyBoot?.ready();navigator.serviceWorker?.controller?.postMessage({type:'ep-boot-ok',version});}
})();
