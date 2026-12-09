(() => {
  'use strict';
  const $=id=>document.getElementById(id);
  const trigger=$('journal-open-recovery'),dialog=$('easy-recovery-dialog'),svg=$('easy-recovery-map');
  const list=$('easy-recovery-list'),other=$('easy-recovery-other-list'),backSvg=$('easy-recovery-back-map'),journal=$('journal');
  const engine=window.EasyRecoveryEngine,paths=window.EasyRecoveryMapData;
  if(!trigger||!dialog||!svg||!list||!journal||!window.GymJournal||!engine||!paths)return;
  const config=engine.MUSCLES,NS='http://www.w3.org/2000/svg';
  const hiddenSubgroups=new Set(['upper-chest','lower-chest','inner-quad','outer-quad','upper-abs','lower-abs','front-deltoid','rear-deltoid','upper-trapezius','lower-trapezius','serratus']);
  const state={gender:'male',side:'front',profileId:'',snapshot:null,result:null,equipmentMap:{}};
  const feedback=$('easy-recovery-calibration-feedback');
  function readEquipment(){
    try{const source=$('equipment-data'),data=JSON.parse(source?.textContent||'{}');state.equipmentMap=engine.equipmentMuscleMap(data.equipment||[]);}
    catch{state.equipmentMap={};}
  }
  function formatHours(hours){
    if(!Number.isFinite(hours)||hours<=0)return '不到 1 小时';
    if(hours<24)return hours+' 小时';
    const days=Math.floor(hours/24),rest=hours%24;
    return days+' 天'+(rest?rest+' 小时':'');
  }
  function muscle(id){return state.result?.muscles?.[id]||null;}
  function svgNode(tag){return document.createElementNS(NS,tag);}
  function selectMuscle(id){
    if(!Object.hasOwn(config,id))return;
    const focusedMap=[svg,backSvg].find(x=>x.contains(document.activeElement));const restoreMapFocus=Boolean(focusedMap);
    const focusedList=[list,other].find(x=>x.contains(document.activeElement));const restoreListFocus=Boolean(focusedList);
    state.selected=id;renderMap();renderList();renderDetail();
    if(restoreMapFocus){
      [...focusedMap.querySelectorAll('g[data-muscle]')].find(node=>node.dataset.muscle===id)?.focus({preventScroll:true});
    }else if(restoreListFocus){
      [...focusedList.querySelectorAll('button[data-muscle]')].find(node=>node.dataset.muscle===id)?.focus({preventScroll:true});
    }
  }
  function renderControls(){
    dialog.querySelectorAll('[data-recovery-gender]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.recoveryGender===state.gender)));
    dialog.querySelectorAll('[data-recovery-side]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.recoverySide===state.side)));
  }
  function renderMap(){
    for(const [svg,side] of [[document.getElementById('easy-recovery-map'),'front'],[backSvg,'back']]){
    const view=paths.getViewBox(state.gender,side),parts=paths.getPaths(state.gender,side);
    svg.setAttribute('viewBox',[view.originX,view.originY,view.width,view.height].join(' '));
    svg.setAttribute('aria-label',(state.gender==='female'?'女性':'男性')+'人体'+(side==='front'?'正面':'背面')+'肌群图');
    const fragment=document.createDocumentFragment();
    for(const part of parts){
      if(hiddenSubgroups.has(part.slug))continue;
      const known=Object.hasOwn(config,part.slug),group=svgNode('g');
      if(known){
        const item=muscle(part.slug);
        group.classList.add('easy-recovery-muscle');
        group.dataset.muscle=part.slug;
        group.dataset.state=item?.status||'unknown';
        group.dataset.selected=String(state.selected===part.slug);
        group.setAttribute('role','button');
        group.setAttribute('tabindex','0');
        group.setAttribute('aria-pressed',String(state.selected===part.slug));
        group.setAttribute('aria-label',config[part.slug].name+'，'+(item?.statusLabel||'暂无近期记录'));
      }else group.classList.add('easy-recovery-anatomy');
      for(const d of [...(part.common||[]),...(part.left||[]),...(part.right||[])]){
        const path=svgNode('path');
        path.setAttribute('d',d);
        path.setAttribute('fill-rule','evenodd');
        path.setAttribute('vector-effect','non-scaling-stroke');
        group.append(path);
      }
      fragment.append(group);
    }
    svg.replaceChildren(fragment);
    }
  }
  function renderList(){
    list.replaceChildren();other.replaceChildren();
    const rows=Object.keys(config).map(id=>muscle(id)||{id,name:config[id].name,recovery:null,status:'unknown'}).sort((a,b)=>{
      const av=a?.recovery==null?101:a.recovery,bv=b?.recovery==null?101:b.recovery;
      return av-bv||(a?.name||'').localeCompare(b?.name||'');
    });
    let known=0,ready=0;
    for(const item of rows){
      if(item?.recovery!=null)known++;
      if(item?.status==='ready')ready++;
      const button=document.createElement('button');
      button.type='button';button.className='easy-recovery-row';button.dataset.muscle=item.id;
      button.setAttribute('aria-pressed',String(state.selected===item.id));
      const main=document.createElement('span');main.className='easy-recovery-row-main';
      const name=document.createElement('strong');name.textContent=item.name;
      const detail=document.createElement('small');
      detail.textContent=item.recovery==null?'暂无近期记录':item.statusLabel;
      const value=document.createElement('strong');value.className='easy-recovery-value';
      value.textContent=item.recovery==null?'—':item.status==='ready'?'可考虑安排':'约 '+formatHours(item.hoursTo85);
      main.append(name,detail);button.append(main,value);(item.status==='rest'||item.status==='recovering'?list:other).append(button);
    }
    const attention=rows.filter(x=>x.status==='rest'||x.status==='recovering');$('easy-recovery-summary').textContent=attention.length?attention.map(x=>x.name).join('、')+'仍在恢复':known?'近期可估算肌群已达到参考状态':'暂无近期训练记录';$('easy-recovery-ready-count').textContent=attention.length?attention.length+' 个需关注':'';$('easy-recovery-preview').textContent=attention.length?attention.map(x=>x.name).slice(0,2).join('、')+'仍在恢复':'查看肌群恢复';
  }
  function lastText(item){
    if(!item)return '近 10 天没有可识别的训练刺激';
    if(item.precision==='day')return '上次刺激：'+item.day+'（历史记录仅有日期）';
    const elapsed=Math.max(0,Date.now()-item.timestamp),hours=Math.floor(elapsed/3600000);
    const ago=hours<1?Math.max(1,Math.floor(elapsed/60000))+' 分钟前':hours<24?hours+' 小时前':Math.floor(hours/24)+' 天前';
    return '上次刺激：'+ago+' · '+item.movementName+' · '+item.role;
  }
  function renderDetail(){
    const item=muscle(state.selected),cfg=config[state.selected];
    $('easy-recovery-detail-name').textContent=cfg?.name||'选择肌群';
    $('easy-recovery-detail-status').textContent=item?.recovery==null?'暂无近期可识别刺激':item.statusLabel;
    $('easy-recovery-detail-meta').textContent=item?.recovery==null?
      '没有可识别记录不代表已经恢复。记录可识别动作后，系统才会估算这一肌群。':
      (item.hoursTo85===0?'已达到参考状态':'预计约 '+formatHours(item.hoursTo85)+' 达到参考状态')+' · '+lastText(item.lastWorkout);
    const enabled=Boolean(state.snapshot&&item?.recovery!=null);
    $('easy-recovery-sore').disabled=!enabled;
    $('easy-recovery-reset').disabled=!enabled;
  }
  function renderNote(){
    const note=$('easy-recovery-note');
    if(!state.snapshot||!state.result){
      const nav=window.GymJournal.navigationState?.();
      note.textContent=nav?.profileId?'当前训练人记录暂不可读取，估算已暂停；请先检查本机数据状态。':'请先选择训练人。恢复估算只读取当前训练人的记录。';
      return;
    }
    const s=state.result.summary,parts=['近 10 天纳入 '+s.mappedSetCount+' 组可识别训练'];
    if(s.unmappedSetCount)parts.push(s.unmappedSetCount+' 组未识别动作未纳入');
    if(s.dateOnlyCount)parts.push(s.dateOnlyCount+' 组旧记录只有日期，按当天结束时保守估算');
    if(s.rirMissingCount)parts.push(s.rirMissingCount+' 组未记录 RIR，使用默认强度系数');
    if(state.snapshot.otherSportsCount)parts.push(state.snapshot.otherSportsCount+' 项其他运动未纳入');
    parts.push('体感校准仅保存在本机');
    note.textContent=parts.join(' · ')+'。恢复度是训练模型估算，不是生理检测；实际酸痛、睡眠和动作质量优先。';
  }
  function refresh(){
    const snapshot=window.GymJournal.recoverySnapshot();
    if(!snapshot){
      state.snapshot=null;state.result=null;state.profileId='';state.selected='chest';dialog.dataset.profileId='';
    }else{
      if(state.profileId&&state.profileId!==snapshot.profileId)state.selected='chest';
      state.profileId=snapshot.profileId;state.snapshot=snapshot;
      state.result=engine.calculateRecovery(snapshot.sets,window.GymJournal.recoveryCalibrations(),Date.now(),state.equipmentMap);
      if(!Object.hasOwn(config,state.selected))state.selected='chest';
      dialog.dataset.profileId=snapshot.profileId;
    }
    try{state.gender=localStorage.getItem('easy-recovery-model:'+state.profileId)==='female'?'female':'male';}catch{};$('easy-recovery-model').value=state.gender;
    renderControls();renderMap();renderList();renderDetail();renderNote();
  }
  function calibrate(type){
    const snapshot=window.GymJournal.recoverySnapshot();
    if(!snapshot||snapshot.profileId!==state.profileId||muscle(state.selected)?.recovery==null){
      refresh();feedback.textContent='当前肌群没有可校准的近期记录。';return;
    }
    const recent=window.GymJournal.recoveryCalibrations().findLast(x=>x.muscleId===state.selected);if(recent?.type===type&&Date.now()-recent.timestamp<12*3600000){feedback.textContent='已记录此次体感';return;}
    const saved=window.GymJournal.saveRecoveryCalibration(state.selected,type);
    if(saved){
      refresh();
      feedback.textContent=type==='sore'?'已增加约 12 小时的估算负荷。':'已按体感清除当前估算疲劳，不会删除训练记录。';
    }else feedback.textContent='校准未保存，请确认训练人状态后重试。';
  }
  trigger.addEventListener('click',()=>{
    if(window.GymJournal.writing?.()||window.GymJournal.navigationState?.().recording)return;
    refresh();if(!dialog.open)dialog.showModal();
  });
  $('easy-recovery-close').addEventListener('click',()=>dialog.close());
  dialog.addEventListener('click',event=>{if(event.target===dialog)dialog.close();});
  dialog.querySelectorAll('[data-recovery-gender]').forEach(button=>button.addEventListener('click',()=>{
    state.gender=button.dataset.recoveryGender;renderControls();renderMap();
  }));
  dialog.querySelectorAll('[data-recovery-side]').forEach(button=>button.addEventListener('click',()=>{
    state.side=button.dataset.recoverySide;renderControls();renderMap();
  }));
  for(const target of [list,other])target.addEventListener('click',event=>{
    const button=event.target.closest('button[data-muscle]');
    if(button)selectMuscle(button.dataset.muscle);
  });
  for(const map of [svg,backSvg])map.addEventListener('click',event=>{
    const group=event.target.closest('g[data-muscle]');
    if(group)selectMuscle(group.dataset.muscle);
  });
  for(const map of [svg,backSvg])map.addEventListener('keydown',event=>{
    if(event.key!=='Enter'&&event.key!==' ')return;
    const group=event.target.closest('g[data-muscle]');
    if(!group)return;
    event.preventDefault();selectMuscle(group.dataset.muscle);
  });
  $('easy-recovery-sore').addEventListener('click',()=>calibrate('sore'));
  $('easy-recovery-reset').addEventListener('click',()=>calibrate('reset'));
  journal.addEventListener('journal-context',()=>{if(dialog.open||window.GymJournal.navigationState().pane==='history')refresh();});
  $('easy-recovery-model').addEventListener('change',e=>{const actor=window.GymJournal.navigationState().profileId;if(actor)try{localStorage.setItem('easy-recovery-model:'+actor,e.target.value);}catch{};refresh();});
  journal.addEventListener('journal-pane',()=>{if(window.GymJournal.navigationState().pane==='history')refresh();});
  readEquipment();renderControls();
})();