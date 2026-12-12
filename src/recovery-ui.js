(() => {
  'use strict';
  const $=id=>document.getElementById(id);
  const panel=$('easy-recovery-dialog'),svg=$('easy-recovery-map');
  const list=$('easy-recovery-list'),journal=$('journal');
  const engine=window.EasyRecoveryEngine,paths=window.EasyRecoveryMapData;
  if(!panel||!svg||!list||!journal||!window.GymJournal||!engine||!paths)return;
  const config=engine.MUSCLES,NS='http://www.w3.org/2000/svg';
  const hiddenSubgroups=new Set(['upper-chest','lower-chest','inner-quad','outer-quad','upper-abs','lower-abs','front-deltoid','rear-deltoid','upper-trapezius','lower-trapezius','serratus']);
  const state={gender:'male',side:'front',profileId:'',snapshot:null,result:null,equipmentMap:{},selected:null};
  const feedback=$('easy-recovery-calibration-feedback');
  const backSvg=svgNode('svg');backSvg.setAttribute('preserveAspectRatio','xMidYMid meet');backSvg.setAttribute('role','group');backSvg.id='easy-recovery-back-map';$('easy-recovery-back-wrap').append(backSvg);const maps=[svg,backSvg];const model=$('easy-recovery-model');
  function readEquipment(){
    try{const source=$('equipment-data'),data=JSON.parse(source?.textContent||'{}');state.equipmentMap=engine.equipmentMuscleMap(data.equipment||[]);}
    catch{state.equipmentMap={};}
  }
  function muscle(id){return state.result?.muscles?.[id]||null;}
  function svgNode(tag){return document.createElementNS(NS,tag);}
  function stateLabel(item){const s=item?.status;return s==='rest'?'需要休息':s==='recovering'?'恢复中':s==='ready'?'状态平稳':'暂无记录';}
  function selectMuscle(id){
    if(!Object.hasOwn(config,id))return;
    const detail=$('easy-recovery-detail');
    // Tapping the selected muscle again clears the selection and closes the detail panel.
    if(state.selected===id&&!detail.hidden){state.selected=null;renderMap();renderList();detail.hidden=true;return;}
    const restoreMapFocus=maps.find(map=>map.contains(document.activeElement));
    const restoreListFocus=[list,$('easy-recovery-other-list')].find(container=>container.contains(document.activeElement));
    state.selected=id;renderMap();renderList();renderDetail();detail.hidden=false;window.EasyViewport.reveal(detail,document.getElementById('journal-scroll'),'nearest');
    if(restoreMapFocus){
      [...restoreMapFocus.querySelectorAll('g[data-muscle]')].find(node=>node.dataset.muscle===id)?.focus({preventScroll:true});
    }else if(restoreListFocus){
      [...restoreListFocus.querySelectorAll('button[data-muscle]')].find(node=>node.dataset.muscle===id)?.focus({preventScroll:true});
    }
  }
  function renderMap(){
    for(const [index,map] of maps.entries()){
    const side=index===0?'front':'back',view=paths.getViewBox(state.gender,side),parts=paths.getPaths(state.gender,side);
    // Keep both models on the same optical scale while leaving room for feet and hands.
    const pad=0.035;
    map.setAttribute('viewBox',[view.originX-view.width*pad,view.originY-view.height*pad,view.width*(1+pad*2),view.height*(1+pad*2)].join(' '));
    map.setAttribute('aria-label',(state.gender==='female'?'女性':'男性')+'人体'+(side==='front'?'正面':'背面')+'肌群图');
    const fragment=document.createDocumentFragment();
    // The enlarged tap targets live in their own layer below every painted shape: a tap on a
    // painted pixel always resolves to the muscle that is painted there, and only a tap on empty
    // space falls through to the wider target of the nearest muscle.
    const hits=svgNode('g');
    hits.setAttribute('class','easy-recovery-hits');
    hits.setAttribute('aria-hidden','true');
    fragment.append(hits);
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
        group.setAttribute('aria-label',config[part.slug].name+'，'+stateLabel(item));
        const hit=svgNode('path');
        hit.setAttribute('d',[...(part.common||[]),...(part.left||[]),...(part.right||[])].join(' '));
        hit.setAttribute('class','easy-recovery-hit');
        hit.dataset.muscle=part.slug;
        hits.append(hit);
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
    map.replaceChildren(fragment);
    }
  }
  // A missing snapshot is never "no recent training": name the real state, exactly as the training page does.
  function emptySummary(){
    const scope=window.EasyAccountScope;
    const nav=window.GymJournal.navigationState?.()??{};
    if(nav.storageReadable===false)return '本机训练记录读不出来，恢复估算已暂停。先到设置里导出备份，再看系统诊断。';
    if(scope?.locked)return scope.boot==='unverified'
      ? '暂时无法确认账户数据，恢复估算已暂停；历史记录仍保存在这台设备上。'
      : '正在确认账户数据，恢复估算暂时不可用。';
    if(nav.profileId)return '当前训练人记录暂不可读取，估算已暂停；请先检查本机数据状态。';
    return scope?.account?'这个账户还没有训练档案，恢复估算暂不可用。':'请先添加训练人，恢复估算只读取当前训练人的记录。';
  }
  function renderList(){
    list.replaceChildren();const other=$('easy-recovery-other-list');other.replaceChildren();
    const rows=Object.keys(config).map(id=>muscle(id)||{id,name:config[id].name,recovery:null,status:'unknown'}).sort((a,b)=>{
      const av=a?.recovery==null?101:a.recovery,bv=b?.recovery==null?101:b.recovery;
      return av-bv||(a?.name||'').localeCompare(b?.name||'');
    });
    const rest=rows.filter(item=>item.status==='rest').length,recovering=rows.filter(item=>item.status==='recovering').length,attention=rest+recovering;
    const known=rows.filter(item=>item?.recovery!=null).length;
    $('easy-recovery-summary').textContent=!state.snapshot
      ? emptySummary()
      : attention?[rest?rest+' 个需要休息':'',recovering?recovering+' 个恢复中':''].filter(Boolean).join(' · ')
        : known?'肌群状态平稳':'还没有近期训练，练过之后这里才会有估算';
    list.hidden=attention===0;
    // An empty body map is noise; the summary already says there is nothing to show yet.
    const mapWrap=document.querySelector('#easy-recovery-dialog .easy-recovery-map-wrap');
    if(mapWrap)mapWrap.hidden=known===0;
    // Without any evidence every row would read 暂无记录, so the full list has nothing to offer.
    const otherDetails=$('easy-recovery-other');
    if(otherDetails)otherDetails.hidden=known===0;
    for(const item of rows){
      const button=document.createElement('button');
      button.type='button';button.className='easy-recovery-row';button.dataset.muscle=item.id;
      button.setAttribute('aria-pressed',String(state.selected===item.id));
      const main=document.createElement('span');main.className='easy-recovery-row-main';
      const dot=document.createElement('span');dot.className='easy-recovery-state-dot';dot.dataset.state=item.status||'unknown';dot.setAttribute('aria-hidden','true');
      const name=document.createElement('strong');name.textContent=item.name;
      main.append(dot,name);
      const detail=document.createElement('small');detail.className='easy-recovery-row-status';detail.textContent=stateLabel(item);
      button.append(main,detail);(item.status==='rest'||item.status==='recovering'?list:other).append(button);
    }
  }
  const stimulusList=document.createElement('div');stimulusList.className='easy-recovery-stimuli';
  $('easy-recovery-detail-meta').after(stimulusList);
  function renderDetail(){
    const item=muscle(state.selected),cfg=config[state.selected];
    $('easy-recovery-detail-name').textContent=cfg?.name||'选择肌群';
    // The engine's own estimate stays the only source; an unknown muscle never shows a time.
    // The model reads sets, reps and time only — no heart rate, no sleep — so a single exact
    // hour reads as more precise than the evidence is. Show a range and say what it is based on.
    const hours=Number.isFinite(item?.hoursTo85)?item.hoursTo85:0;
    const rangeText=h=>{
      if(!(h>0))return '';
      if(h<=2)return `预计 ${Math.max(1,Math.round(h))} 小时内恢复`;
      const lo=Math.max(1,Math.round(h*0.8)),hi=Math.round(h*1.25);
      return lo===hi?`预计约 ${lo} 小时后恢复`:`预计约 ${lo}–${hi} 小时后恢复`;
    };
    $('easy-recovery-detail-status').textContent=item?.recovery==null?'还没有能识别的近期训练刺激':stateLabel(item)+(hours>0?' · '+rangeText(hours)+'（估算）':'');
    const history=item?.stimulusHistory||[];
    $('easy-recovery-detail-meta').textContent=(history.length?'近期训练刺激 · 近 10 天':'没有可识别的近期训练刺激，这不代表已经恢复。')+'。恢复时间按训练组数与时间估算，未使用心率或睡眠；实际酸痛与动作质量优先。';
    stimulusList.replaceChildren();stimulusList.hidden=!history.length;
    for(const source of history){
      const row=document.createElement('div');row.className='easy-recovery-stimulus';
      const main=document.createElement('div'),name=document.createElement('strong'),meta=document.createElement('small'),open=document.createElement('button');
      name.textContent=source.movementName;meta.textContent=source.day+' · '+source.role;
      open.type='button';open.className='journal-quiet ep-recovery-record';open.textContent=source.effectiveSets+' 组 · 查看记录';
      open.setAttribute('aria-label','查看 '+source.day+' 的训练记录');
      open.addEventListener('click',()=>{window.GymJournal.openHistoryDay?.(source.day);});
      main.append(name,meta);row.append(main,open);stimulusList.append(row);
    }
    const enabled=Boolean(state.snapshot&&item?.recovery!=null);
    $('easy-recovery-sore').disabled=!enabled;
    $('easy-recovery-reset').disabled=!enabled;
  }
  function renderNote(){
    const note=$('easy-recovery-note');
    // The visible summary already states why there is no estimate; the note keeps only the disclaimer.
    if(!state.snapshot||!state.result){
      note.textContent='恢复度是训练模型估算，不是生理检测；实际酸痛、睡眠和动作质量优先。';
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
    if(state.profileId!==(snapshot?.profileId||''))feedback.textContent='';
    if(!snapshot){
      state.snapshot=null;state.result=null;state.profileId='';state.selected=null;panel.dataset.profileId='';
    }else{
      // Nothing is selected until the person taps a muscle; a different profile clears it.
      if(state.profileId&&state.profileId!==snapshot.profileId)state.selected=null;
      state.profileId=snapshot.profileId;state.snapshot=snapshot;try{state.gender=localStorage.getItem((window.EasyAccountScope?.key('easy-recovery-model:'+state.profileId))??('easy-recovery-model:'+state.profileId))==='female'?'female':'male';}catch{}model.value=state.gender;
      state.result=engine.calculateRecovery(snapshot.sets,window.GymJournal.recoveryCalibrations(),Date.now(),state.equipmentMap);
      if(state.selected&&!Object.hasOwn(config,state.selected))state.selected=null;
      panel.dataset.profileId=snapshot.profileId;
    }
    renderMap();renderList();renderDetail();renderNote();
    $('easy-recovery-detail').hidden=!state.selected;
  }
  function calibrate(type){
    const snapshot=window.GymJournal.recoverySnapshot();
    if(!snapshot||snapshot.profileId!==state.profileId||muscle(state.selected)?.recovery==null){
      refresh();feedback.textContent='当前肌群没有可校准的近期记录。';return;
    }
    const recent=window.GymJournal.recoveryCalibrations().find(x=>x.muscleId===state.selected&&x.type===type&&Date.now()-x.timestamp<12*3600000&&x.timestamp>(muscle(state.selected)?.lastWorkout?.timestamp||0));
    // 一小时内同样的反馈只记一条：这里必须说清楚这次没有写入、估算不会变，
    // 否则用户看到「已记录」而状态没动，会以为反馈被吞掉或估算坏了。
    if(recent){feedback.textContent='一小时内已经记录过同样的反馈，这次没有重复写入，恢复估算保持不变。';return;}
    const saved=window.GymJournal.saveRecoveryCalibration(state.selected,type);
    if(saved){
      refresh();
      feedback.textContent='已记录体感，恢复估算已更新。';
    }else feedback.textContent='校准未保存，请确认训练人状态后重试。';
  }
  for(const container of [list,$('easy-recovery-other-list')])container.addEventListener('click',event=>{
    const button=event.target.closest('button[data-muscle]');
    if(button)selectMuscle(button.dataset.muscle);
  });
  for(const map of maps){map.addEventListener('click',event=>{
    // A painted muscle or its enlarged target below the painted layer both carry data-muscle.
    const node=event.target.closest('[data-muscle]');
    if(node)selectMuscle(node.dataset.muscle);
  });
  map.addEventListener('keydown',event=>{
    if(event.key!=='Enter'&&event.key!==' ')return;
    const group=event.target.closest('g[data-muscle]');
    if(!group)return;
    event.preventDefault();selectMuscle(group.dataset.muscle);
  });}
  $('easy-recovery-sore').addEventListener('click',()=>calibrate('sore'));
  $('easy-recovery-reset').addEventListener('click',()=>calibrate('reset'));
  model.addEventListener('change',()=>{const id=window.GymJournal.navigationState()?.profileId;if(!id)return;try{localStorage.setItem((window.EasyAccountScope?.key('easy-recovery-model:'+id))??('easy-recovery-model:'+id),model.value);}catch{}refresh();});
  journal.addEventListener('journal-context',()=>{const pane=window.GymJournal.navigationState()?.pane;if(!panel.hidden||pane==='data'||pane==='recovery')refresh();});journal.addEventListener('journal-pane',()=>{const pane=window.GymJournal.navigationState()?.pane;if(pane==='data'||pane==='recovery')refresh();});
  readEquipment();
})();