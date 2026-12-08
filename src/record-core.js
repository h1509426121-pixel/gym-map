(() => {
  function validDate(value) {
    if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
    const [y,m,d]=value.split('-').map(Number);
    return y>=1000&&m>=1&&m<=12&&d>=1&&d<=[31,y%4===0&&(y%100!==0||y%400===0)?29:28,31,30,31,30,31,31,30,31,30,31][m-1];
  }
  function context(actorId,localDate,mode,exerciseId,equipmentId,editingSetId=null,editingRevision=null){
    return Object.freeze({actorId,localDate,mode,exerciseId,equipmentId,editingSetId,editingRevision});
  }
  function draftKey(c){return c?JSON.stringify([c.actorId,c.localDate,c.exerciseId,c.equipmentId,c.editingSetId]):'';}
  function recordError(c,set,today,{weighted,editing}){
    if(!c||!c.actorId||!c.exerciseId||!validDate(c.localDate)||!validDate(today)||c.localDate>today)return '训练上下文或日期无效，请重新打开动作。';
    if((c.mode==='normal'&&c.localDate!==today)||(c.mode==='backfill'&&c.localDate>=today)||!['normal','backfill'].includes(c.mode))return '训练日期已变更，请重新确认。';
    if(set.profileId!==c.actorId||set.day!==c.localDate||set.movementId!==c.exerciseId||set.equipmentId!==c.equipmentId)return '记录归属发生变化，请重新打开动作。';
    if(weighted&&set.weight===null&&!editing)return '请填写本组实际重量。';
    if(set.weight!==null&&(!Number.isFinite(set.weight)||set.weight<0||set.weight>2000))return '请核对重量。';
    if(set.reps===null&&!editing)return '请填写实际次数或持续时间。';
    if(set.reps!==null&&(!Number.isInteger(set.reps)||set.reps<1||set.reps>999))return '请核对次数或持续时间。';
    if(set.rir!=null&&(!Number.isInteger(set.rir)||set.rir<0||set.rir>10))return '请核对剩余次数。';
    return '';
  }
  function setOperation(set,deleted=false){return deleted?{kind:'set',item_id:set.id,deleted:true}:{kind:'set',item_id:set.id,deleted:false,payload:set};}
  function writeSet(next,set,old){
    if(old){const index=next.sets.findIndex(x=>x.id===old.id&&x.updatedAt===old.updatedAt);if(index<0)return false;next.sets[index]=set;}
    else{if(next.sets.some(x=>x.id===set.id))return false;next.sets.push(set);}
    return true;
  }
  function readDraftRows(rows){return new Map(Array.isArray(rows)?rows.filter(x=>Array.isArray(x)&&typeof x[0]==='string'&&x[1]&&typeof x[1]==='object'):[]);}
  function trainingProgress(sets,sports,bodyLogged,weighted,canonical=id=>id){
    const allSets=sets.map(s=>({id:s.id,movementId:canonical(s.movementId),reps:s.reps,weight:s.weight,mode:s.mode,setType:s.setType}));
    return {allSets,validSets:allSets.filter(s=>Number.isInteger(s.reps)&&s.reps>0&&(!weighted(s.mode)||Number.isFinite(s.weight))),setCount:allSets.length,
      formalCount:allSets.filter(s=>s.setType==='work').length,warmupCount:allSets.filter(s=>s.setType==='warmup').length,unknownCount:allSets.filter(s=>!['work','warmup'].includes(s.setType)).length,
      moveCount:new Set(allSets.map(s=>s.movementId)).size,sportNames:sports.map(s=>s.sportName),bodyLogged:Boolean(bodyLogged)};
  }
  function navigationModel({pane='log',view='journal',recording=false}={}){
    const visible=view==='journal',activeRecording=visible&&pane==='log'&&Boolean(recording);
    const training=visible&&['log','plan'].includes(pane);
    const primary=training?'training':visible?pane==='health'?'health':'data':'map';
    const title=activeRecording?'训练中':visible?({log:'训练',plan:'训练',history:'数据',measurements:'数据',health:'营养'}[pane]||'训练'):'器械地图';
    return {visible,recording:activeRecording,training,primary,title,back:!visible||pane==='measurements',selectedTab:training?'view-journal':primary==='health'?'view-health':primary==='data'?'view-data':'view-map'};
  }
  window.GymRecordCore=Object.freeze({validDate,context,draftKey,recordError,setOperation,writeSet,readDraftRows,trainingProgress,navigationModel});
})();
