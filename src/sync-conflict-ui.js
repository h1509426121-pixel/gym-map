/* Sync conflict UI. Contract: docs/development/sync-conflict-protocol.md.
 * Reads window.EasySyncConflicts only. Both versions always stay preserved:
 * this module never overwrites or deletes record data by itself. */
(function(root){
  'use strict';
  const KIND_LABELS=Object.freeze({profile:'训练人',movement:'动作',set:'训练组',activity:'其他记录',backup:'纠错备份',health:'健康数据',measurement:'体测'});
  const ACTIVITY_LABELS=Object.freeze({body:'身体记录',sport:'其他运动',plan:'训练计划'});
  const PART_LABELS=Object.freeze({day:'每日健康记录',profile:'健康档案',library:'食物库'});
  const REASON_LABELS=Object.freeze({
    CONCURRENT_UPDATE:'本机与云端各自修改了同一条记录',
    DELETE_VS_UPDATE:'一方删除、另一方修改了同一条记录',
    NATURAL_KEY:'同一天或同一计划的记录无法拆成两条',
    UNSUPPORTED:'无法为双方生成独立记录，需要人工确认'
  });
  const CHOICES=Object.freeze([
    {id:'keep_both',label:'保留双方',hint:'云端版本保持不变，本机版本尽量另存为新记录；无法另存时双方版本都留在这条冲突记录里。'},
    {id:'keep_local',label:'以本机为准',hint:'用本机版本覆盖云端版本；云端版本仍留在这条冲突记录里。',confirm:'用本机版本覆盖云端版本？云端版本仍会留在这条冲突记录里。'},
    {id:'keep_server',label:'以云端为准',hint:'放弃本机尚未同步的修改；本机版本仍留在这条冲突记录里。',confirm:'放弃本机尚未同步的修改？本机版本仍会留在这条冲突记录里。'},
    {id:'retain',label:'稍后再决定',hint:'保持待确认，不写入任何数据。'}
  ]);
  const FIELD_LABELS=Object.freeze({
    id:'记录编号',profileId:'训练人编号',day:'日期',movementId:'动作编号',movementName:'动作',equipmentId:'器械编号',
    mode:'计重方式',weight:'重量',reps:'次数',setType:'组类型',rir:'保留次数',note:'备注',recordedAt:'记录时间',
    updatedAt:'更新时间',entryType:'记录类型',sportName:'运动',durationMinutes:'时长（分钟）',intensity:'强度',
    bodyFat:'体脂率',skeletalMuscle:'骨骼肌',chest:'胸围',waist:'腰围',hips:'臀围',name:'名称',planTemplate:'计划模板',
    archived:'已归档',weekday:'星期',part:'健康记录类型',value:'内容',sets:'训练组'
  });
  const ERROR_TEXT=Object.freeze({
    CONFLICT_STALE:'云端版本已更新，未做任何修改。请先刷新状态再确认。',
    CONFLICT_DELETION_REVIVAL:'云端已删除这条记录，不能用本机版本恢复它。未做任何修改。',
    CONFLICT_NO_PENDING:'本机待同步的修改已不存在，无法这样处理。未做任何修改。',
    CONFLICT_NOT_FOUND:'这条冲突已不存在，或属于其他账户。',
    CONFLICT_RESOLVED:'这条冲突已经处理过。',
    CONFLICT_UNSUPPORTED_CHOICE:'不支持的处理方式，未做任何修改。',
    SESSION_CHANGED:'账户已变化，本次操作已取消，未做任何修改。'
  });
  const NATURAL_PREFIXES=Object.freeze(['body:','plan:']);
  const MAX_VALUE=160,MAX_RAW=20000;

  function itemLabel(kind,itemId){
    const id=String(itemId??'');
    if(kind==='activity')for(const [prefix,label] of Object.entries(ACTIVITY_LABELS))if(id.startsWith(prefix+':'))return label;
    return KIND_LABELS[kind]||String(kind??'记录');
  }
  function conflictTitle(record){
    const label=itemLabel(record?.kind,record?.item_id);
    const local=record?.local?.deleted?null:record?.local?.payload;
    const server=record?.server?.deleted?null:record?.server?.payload;
    const payload=local&&Object.keys(local).length?local:(server&&typeof server==='object'?server:{});
    const name=payload.movementName||payload.sportName||payload.name||payload.day||(payload.part?PART_LABELS[payload.part]||payload.part:'');
    return name?label+' · '+String(name):label;
  }
  function stamp(ms){
    const date=new Date(ms);
    if(!Number.isFinite(ms)||Number.isNaN(date.getTime()))return '时间未知';
    const pad=n=>String(n).padStart(2,'0');
    return date.getFullYear()+'-'+pad(date.getMonth()+1)+'-'+pad(date.getDate())+' '+pad(date.getHours())+':'+pad(date.getMinutes());
  }
  function metaText(record){
    const bits=['发现于 '+stamp(record?.created_at)];
    if(Number.isInteger(record?.base_seq))bits.push('本机基于修订 '+record.base_seq);
    if(Number.isInteger(record?.server_seq))bits.push('云端修订 '+record.server_seq);
    return bits.join(' · ');
  }
  function valueText(value){
    if(value===null)return '空值';
    if(value===undefined)return '—';
    if(typeof value==='boolean')return value?'是':'否';
    if(typeof value==='number')return Number.isFinite(value)?String(value):'—';
    if(typeof value==='string'){
      if(!value)return '（空文本）';
      return value.length>MAX_VALUE?value.slice(0,MAX_VALUE)+'…（共 '+value.length+' 个字符）':value;
    }
    const json=JSON.stringify(value);
    if(typeof json!=='string')return '—';
    return json.length>MAX_VALUE?json.slice(0,MAX_VALUE)+'…（共 '+json.length+' 个字符）':json;
  }
  function fieldRows(payload){
    const rows=[];
    for(const [key,value] of Object.entries(payload||{}))rows.push({name:FIELD_LABELS[key]||key,text:valueText(value)});
    return rows;
  }
  function rawText(payload){
    const json=JSON.stringify(payload,null,2);
    if(typeof json!=='string'||!json)return '';
    return json.length>MAX_RAW?json.slice(0,MAX_RAW)+'\n…内容较长，仅显示前 '+MAX_RAW+' 个字符；完整数据未被修改。':json;
  }
  function versionView(snapshot,side){
    const title=side==='local'?'本机版本':'云端版本';
    const data=snapshot&&typeof snapshot==='object'?snapshot:{};
    if(!data.available)return {side,title,state:'absent',stateText:'检测时没有这一方版本',fields:[],raw:''};
    if(data.deleted)return {side,title,state:'deleted',stateText:'这一方删除了这条记录',fields:[],raw:''};
    const payload=data.payload&&typeof data.payload==='object'?data.payload:{};
    return {side,title,state:'present',stateText:side==='local'?'本机尚未同步的版本':'云端当前生效的版本',fields:fieldRows(payload),raw:rawText(payload)};
  }
  function choiceAvailability(record){
    const stale=Boolean(record?.stale);
    const serverDeleted=Boolean(record?.server?.available&&record.server.deleted);
    const localDeleted=Boolean(record?.local?.deleted);
    const natural=record?.kind==='activity'&&NATURAL_PREFIXES.some(prefix=>String(record?.item_id??'').startsWith(prefix));
    const staleReason='云端版本已更新，请先刷新状态再确认。';
    return CHOICES.map(choice=>{
      let hint=choice.hint,disabled=false;
      if(choice.id==='keep_both'&&(natural||localDeleted))hint='无法为本机版本另存新记录；选择后双方版本都留在这条冲突记录里，云端版本继续生效。';
      if(choice.id==='keep_local'&&localDeleted)hint='本机删除了这条记录；选择后云端记录也会被删除。';
      if(choice.id==='keep_local'&&serverDeleted&&!localDeleted){disabled=true;hint='云端已删除这条记录，不能用本机版本恢复它。';}
      if(stale){disabled=true;hint=staleReason;}
      return {id:choice.id,label:choice.label,hint,disabled,confirm:choice.confirm||''};
    });
  }
  function resolutionText(record){
    const resolution=record?.resolution;
    if(!resolution)return '';
    const head={keep_both:'已保留双方',keep_local:'已以本机为准',keep_server:'已以云端为准',retain:'已选择稍后再决定'}[resolution.choice]||'已处理';
    let detail='未写入任何数据，冲突保持待确认。';
    if(resolution.choice==='keep_both')detail=resolution.result_item_id?'本机版本已另存为新记录，下次同步时上传；云端原记录保留。':'双方版本都留在这条冲突记录里，云端版本继续生效。';
    else if(resolution.choice==='keep_local')detail='本机版本将按云端当前修订重新上传；云端版本仍留在这条冲突记录里。';
    else if(resolution.choice==='keep_server')detail='本机未同步的修改已放弃；本机版本仍留在这条冲突记录里。';
    return head+' · '+detail;
  }
  function noticeText(openCount){return openCount>0?'有 '+openCount+' 条同步冲突待确认，本机与云端版本都已保留。':'';}
  function rowValueText(openCount,resolvedCount){return openCount>0?openCount+' 条待确认':resolvedCount>0?'已处理 '+resolvedCount:'';}

  const api=Object.freeze({KIND_LABELS,REASON_LABELS,CHOICES,ERROR_TEXT,itemLabel,conflictTitle,stamp,metaText,valueText,fieldRows,rawText,versionView,choiceAvailability,resolutionText,noticeText,rowValueText});
  if(typeof module==='object'&&module.exports){module.exports=api;return;}
  root.EasySyncConflictUI=api;
  if(typeof document==='undefined')return;

  const $=id=>document.getElementById(id);
  const make=(tag,cls,text)=>{const el=document.createElement(tag);if(cls)el.className=cls;if(text!=null)el.textContent=text;return el;};
  const facade=()=>window.EasySyncConflicts||null;
  const currentOwner=()=>window.EasyAccountScope?.owner??null;
  const state={items:[],loaded:new Map(),openIds:new Set(),errors:new Map(),busy:'',off:null,serial:0};
  let lastOwner=null;

  function sideNode(snapshot,side){
    const view=versionView(snapshot,side);
    const box=make('section','ep-conflict-side');
    box.dataset.side=view.side;box.dataset.state=view.state;
    box.append(make('h4','ep-conflict-side-title',view.title),make('p','ep-conflict-side-state',view.stateText));
    if(view.fields.length){
      const list=make('dl','ep-conflict-fields');
      for(const field of view.fields)list.append(make('dt','ep-conflict-field-name',field.name),make('dd','ep-conflict-field-value',field.text));
      box.append(list);
    }
    if(view.raw){
      const raw=make('details','ep-conflict-raw');
      raw.append(make('summary','ep-conflict-raw-summary','完整数据'),make('pre','ep-conflict-raw-text',view.raw));
      box.append(raw);
    }
    return box;
  }
  function actionsNode(record){
    const box=make('div','ep-conflict-actions');
    for(const choice of choiceAvailability(record)){
      const button=make('button','ep-conflict-choice');
      button.type='button';button.dataset.conflictChoice=choice.id;
      button.disabled=choice.disabled||state.busy===record.id;
      button.append(make('span','ep-conflict-choice-label',choice.label),make('span','ep-conflict-choice-hint',choice.hint));
      button.addEventListener('click',()=>{void applyChoice(record.id,choice.id);});
      box.append(button);
    }
    if(record.stale){
      const refreshButton=make('button','journal-quiet','刷新状态');
      refreshButton.type='button';refreshButton.dataset.conflictRefresh='';
      refreshButton.disabled=state.busy===record.id;
      refreshButton.addEventListener('click',()=>{void refreshConflict(record.id);});
      box.append(refreshButton);
    }
    return box;
  }
  function renderBody(node,record){
    const status=make('p','ep-group-note ep-conflict-status');
    status.setAttribute('role','status');
    status.textContent=state.busy===record.id?'正在处理…':state.errors.get(record.id)||resolutionText(record);
    const parts=[make('p','ep-group-note',REASON_LABELS[record.reason]||'这条冲突需要人工确认'),make('p','ep-group-note',metaText(record))];
    if(record.stale)parts.push(make('p','ep-group-note ep-conflict-warning','云端版本在这条冲突之后又更新了。为避免覆盖最新数据，现在不能处理，请先刷新状态。'));
    parts.push(sideNode(record.local,'local'),sideNode(record.server,'server'));
    if(record.status==='open')parts.push(actionsNode(record));
    parts.push(status);
    node.querySelector('.ep-detail-body').replaceChildren(...parts);
  }
  function titleOf(summary){
    const record=state.loaded.get(summary.id);
    return record?conflictTitle(record):itemLabel(summary.kind,summary.item_id);
  }
  function itemNode(summary){
    const node=make('details','ep-detail ep-conflict');
    node.dataset.conflictId=summary.id;
    const head=make('summary','ep-row');
    const icon=make('span','ep-row-icon');
    icon.dataset.tone=summary.status==='open'?'orange':'gray';
    const chevron=make('span','ep-row-chevron');
    if(window.EasyIcons?.node){icon.append(window.EasyIcons.node('circle-alert','action'));chevron.append(window.EasyIcons.node('chevron-down','detail'));}
    head.append(icon,make('span','ep-row-label',titleOf(summary)),make('span','ep-row-value',summary.status==='open'?(summary.stale?'需刷新':'待确认'):'已处理'),chevron);
    node.append(head,make('div','ep-detail-body'));
    node.addEventListener('toggle',()=>{if(node.open)openItem(node);else state.openIds.delete(node.dataset.conflictId);});
    return node;
  }
  function openItem(node){
    const id=node.dataset.conflictId;
    state.openIds.add(id);
    const record=state.loaded.get(id);
    if(record){renderBody(node,record);return;}
    node.querySelector('.ep-detail-body').replaceChildren(make('p','ep-group-note','正在读取双方版本…'));
    void loadDetail(id);
  }
  function renderItem(id){
    const scope=$('easy-settings-page-conflicts');
    if(!scope)return;
    for(const node of scope.querySelectorAll('details[data-conflict-id]')){
      if(node.dataset.conflictId!==id)continue;
      const summary=state.items.find(x=>x.id===id);
      if(summary)node.querySelector('.ep-row-label').textContent=titleOf(summary);
      const record=state.loaded.get(id);
      if(node.open&&record)renderBody(node,record);
    }
  }
  function render(){
    const notice=$('easy-conflict-notice'),message=$('easy-conflict-message'),row=$('easy-settings-conflict-row'),value=$('easy-settings-conflict-count');
    const openList=$('easy-conflict-open-list'),openEmpty=$('easy-conflict-open-empty'),resolvedGroup=$('easy-conflict-resolved-group'),resolvedList=$('easy-conflict-resolved-list');
    if(!notice||!row||!openList||!resolvedList)return;
    const open=state.items.filter(x=>x.status==='open'),resolved=state.items.filter(x=>x.status!=='open');
    const text=noticeText(open.length),rowText=rowValueText(open.length,resolved.length);
    if(message.textContent!==text)message.textContent=text;
    notice.hidden=!text;
    row.hidden=!state.items.length;
    if(value.textContent!==rowText)value.textContent=rowText;
    openList.replaceChildren(...open.map(itemNode));
    if(openEmpty)openEmpty.hidden=open.length>0;
    if(resolvedGroup)resolvedGroup.hidden=!resolved.length;
    resolvedList.replaceChildren(...resolved.map(itemNode));
    for(const node of [...openList.children,...resolvedList.children])if(state.openIds.has(node.dataset.conflictId))node.open=true;
  }
  async function loadDetail(id){
    const f=facade();
    if(!f||state.loaded.has(id))return;
    try{state.loaded.set(id,await f.get(id));}
    catch(error){state.errors.set(id,ERROR_TEXT[error?.code]||'无法读取这条冲突的详情。');}
    renderItem(id);
  }
  async function refresh(){
    const f=facade(),serial=++state.serial;
    if(!f){state.items=[];state.loaded.clear();state.openIds.clear();state.errors.clear();render();return;}
    let items=[];
    try{items=await f.list();}catch{items=[];}
    if(serial!==state.serial)return;
    state.items=Array.isArray(items)?items:[];
    const ids=new Set(state.items.map(x=>x.id));
    for(const id of [...state.loaded.keys()])if(!ids.has(id))state.loaded.delete(id);
    for(const id of [...state.openIds])if(!ids.has(id))state.openIds.delete(id);
    for(const id of [...state.errors.keys()])if(!ids.has(id))state.errors.delete(id);
    render();
    for(const item of state.items)if(item.status==='open')void loadDetail(item.id);
  }
  async function applyChoice(id,choiceId){
    const f=facade();
    if(!f||state.busy)return;
    const choice=CHOICES.find(x=>x.id===choiceId);
    if(!choice)return;
    if(choice.confirm&&!await window.EasyInteraction.confirm(choice.confirm))return;
    state.busy=id;state.errors.delete(id);renderItem(id);
    try{
      const result=await f.resolve(id,choiceId);
      if(result?.conflict)state.loaded.set(id,result.conflict);
      state.openIds.add(id);
    }catch(error){
      state.errors.set(id,ERROR_TEXT[error?.code]||'操作未完成，未做任何修改。');
    }finally{state.busy='';}
    await refresh();
    focusItem(id,choiceId);
  }
  async function refreshConflict(id){
    const f=facade();
    if(!f||state.busy)return;
    state.busy=id;state.errors.delete(id);renderItem(id);
    try{state.loaded.set(id,await f.refresh(id));state.openIds.add(id);}
    catch(error){state.errors.set(id,ERROR_TEXT[error?.code]||'无法刷新这条冲突的状态。');}
    finally{state.busy='';}
    await refresh();
    focusItem(id);
  }
  function focusItem(id,choiceId){
    const scope=$('easy-settings-page-conflicts');
    if(!scope)return;
    let target=null;
    for(const node of scope.querySelectorAll('details[data-conflict-id]')){
      if(node.dataset.conflictId!==id)continue;
      target=(choiceId&&node.querySelector('[data-conflict-choice="'+choiceId+'"]:not([disabled])'))||node.querySelector('summary');
    }
    if(target)window.EasyViewport?.focus(target);
  }
  function attach(){
    const f=facade();
    if(!f||state.off)return;
    lastOwner=currentOwner();
    state.off=f.subscribe(()=>{void refresh();});
    void refresh();
  }
  function reattach(){
    const owner=currentOwner();
    if(state.off&&owner===lastOwner)return;
    lastOwner=owner;
    state.off?.();state.off=null;
    state.items=[];state.loaded.clear();state.openIds.clear();state.errors.clear();
    render();
    attach();
  }
  function openConflictsPage(){
    if(window.EasySettings?.open){window.EasySettings.open('conflicts');return;}
    const opener=$('easy-open-settings');
    if(opener&&!opener.hidden)opener.click();
    $('easy-settings-conflict-row')?.click();
  }

  function mount(){
    if(!$('easy-conflict-notice')||!$('easy-conflict-action')||!$('easy-settings-conflict-row')||!$('easy-settings-page-conflicts'))return;
    $('easy-conflict-action').addEventListener('click',openConflictsPage);
    const retry=()=>attach();
    if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>{retry();setTimeout(retry,0);},{once:true});
    else{retry();setTimeout(retry,0);}
    window.addEventListener('load',retry,{once:true});
    window.addEventListener('easy-account-access-change',reattach);
    window.addEventListener('easy-sync-conflict',()=>{if(!state.off)attach();});
    window.addEventListener('online',()=>{void refresh();});
    document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')void refresh();});
    render();
  }
  mount();
})(typeof window==='object'?window:globalThis);
