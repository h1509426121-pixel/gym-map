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
    if(old){const index=next.sets.findIndex(x=>x.id===old.id&&x.updatedAt===old.updatedAt);if(index<0)return false;next.sets[index]={...next.sets[index],...set};}
    else{if(next.sets.some(x=>x.id===set.id))return false;next.sets.push(set);}
    return true;
  }
  // Other sports have no equipment ID, but still require immutable identity/date
  // and an exact edit revision. The six-part tagged key cannot collide with strength drafts.
  function sportContext(profileId,day,mode,formKey='',editingId=null,editingRevision=null){
    return Object.freeze({profileId,day,mode,formKey,editingId,editingRevision});
  }
  function sportDraftKey(c){return c?JSON.stringify([c.profileId,c.day,'sport-v1',c.formKey,c.editingId,c.editingRevision]):'';}
  function sportContextError(c,profileId,day,today){
    if(!c||!c.profileId||c.profileId!==profileId||c.day!==day||!validDate(c.day)||!validDate(today))return '训练人或日期已变更，请重新打开其它运动。';
    if(!((c.mode==='normal'&&c.day===today)||(c.mode==='backfill'&&c.day<today)))return '训练日期已变更，请重新确认。';
    return '';
  }
  function writeSport(next,entry,c){
    if(!c||entry.profileId!==c.profileId||entry.day!==c.day)return false;
    const index=next.sports.findIndex(x=>x.id===entry.id);
    if(c.editingId!==null){
      if(entry.id!==c.editingId||index<0)return false;
      const old=next.sports[index];
      if(old.profileId!==c.profileId||old.day!==c.day||(old.updatedAt??null)!==c.editingRevision)return false;
      next.sports[index]={...old,...entry};
    }else{
      if(index>=0)return false;
      next.sports.push(entry);
    }
    return true;
  }
  function readDraftRows(rows){return new Map(Array.isArray(rows)?rows.filter(x=>Array.isArray(x)&&typeof x[0]==='string'&&x[1]&&typeof x[1]==='object'):[]);}
  function trainingProgress(sets,sports,bodyLogged,weighted,canonical=id=>id){
    const allSets=sets.map(s=>({id:s.id,movementId:canonical(s.movementId),reps:s.reps,weight:s.weight,mode:s.mode,setType:s.setType}));
    return {allSets,validSets:allSets.filter(s=>['total','plates','dumbbell','assisted','bar','body'].includes(s.mode)&&Number.isInteger(s.reps)&&s.reps>0&&s.reps<=999&&(!weighted(s.mode)||(Number.isFinite(s.weight)&&s.weight>=0&&s.weight<=2000))),setCount:allSets.length,
      formalCount:allSets.filter(s=>s.setType==='work').length,warmupCount:allSets.filter(s=>s.setType==='warmup').length,unknownCount:allSets.filter(s=>!['work','warmup'].includes(s.setType)).length,
      moveCount:new Set(allSets.map(s=>s.movementId)).size,sportNames:sports.map(s=>s.sportName),bodyLogged:Boolean(bodyLogged)};
  }
  function navigationModel({pane='log',view='journal',recording=false}={}){
    const visible=view==='journal',activeRecording=visible&&pane==='log'&&Boolean(recording);
    const training=visible&&['log','plan'].includes(pane);
    const primary=training?'training':visible?pane==='health'?'health':'data':'map';
    const title=activeRecording?'训练中':visible?({log:'训练',plan:'训练',history:'数据',measurements:'数据',health:'营养'}[pane]||'训练'):'器械地图';
    return {visible,recording:activeRecording,training,primary,title,back:!visible,selectedTab:training?'view-journal':primary==='health'?'view-health':primary==='data'?'view-data':'view-map'};
  }
  const macroIds=['energy','protein','carb','fat'];
  const known=n=>typeof n==='number'&&Number.isFinite(n)&&n>=0;
  const rounded=n=>Math.round(n*10)/10;
  function mealProjection(items){
    const sums=Object.fromEntries(macroIds.map(id=>[id,0])),missing=Object.fromEntries(macroIds.map(id=>[id,0]));
    for(const meal of items){
      const amount=meal.unit==='100g'?meal.quantity/100:meal.quantity;
      for(const id of macroIds){const v=meal.base?.[id];if(known(v)&&known(amount))sums[id]+=v*amount;else missing[id]++;}
    }
    return Object.fromEntries(macroIds.map(id=>[id,{known:rounded(sums[id]),missing:missing[id],total:missing[id]?null:rounded(sums[id])}]));
  }
  // Preserve explicit manual amounts separately from incomplete meal totals.
  function mealChange(row,list){
    const previous=row?.meals||[],before=mealProjection(previous),after=mealProjection(list),values={...(row?.values||{})},remainder={...(row?.nutritionRemainder||{})},override={...(row?.nutritionOverride||{})};
    for(const id of macroIds){
      const saved=values[id],b=before[id],a=after[id];
      if(!known(remainder[id])&&!known(override[id])&&known(saved)){
        if(b.missing)override[id]=saved;
        else if(!previous.length||saved>b.known+.11)remainder[id]=rounded(Math.max(0,saved-b.known));
        else if(saved+.11<b.known)throw Error('原营养汇总低于已知餐食，请先核对。');
      }
      if(known(override[id])){
        if(override[id]+.11<a.known)throw Error('已知餐食超过手动总量，请先核对手动汇总。');
        values[id]=override[id];
      }else if(!a.missing&&(list.length||known(remainder[id])))values[id]=rounded(a.known+(known(remainder[id])?remainder[id]:0));
      else delete values[id];
    }
    return {values,nutritionRemainder:remainder,nutritionOverride:override};
  }
  function manualNutrition(row,values){
    const list=row?.meals||[],projection=mealProjection(list),remainder={},override={};
    for(const id of macroIds){
      const v=values[id],p=projection[id];
      if(known(v)){
        if(v+.11<p.known)throw Error('当天总量不能低于已知餐食。');
        if(p.missing)override[id]=v;
        else remainder[id]=rounded(Math.max(0,v-p.known));
      }else if(list.length&&!p.missing)values[id]=p.total;
      else if(p.missing&&known(row?.nutritionRemainder?.[id]))remainder[id]=row.nutritionRemainder[id];
    }
    return {nutritionRemainder:remainder,nutritionOverride:override};
  }
  // The frozen date context and expected field revision are checked after asynchronous UI.
  function sameContext(a,b){return JSON.stringify(a)===JSON.stringify(b);}
  function isPlanVersion(p){return Boolean(p?.version&&validDate(p.version.from)&&p.version.days&&p.id==='plan:'+p.profileId+':revision:'+p.version.from);}
  function planEntryType(p){return isPlanVersion(p)?'planVersion':p.entryType==='planDay'||p.weekday!=null?'planDay':'plan';}
  // A failed queue read is not an empty queue; let existing sync report the error.
  function shouldSyncPassively({visible,online,inFlight,pending,now,nextSyncAt,lastSyncSuccess,minInterval}){
    if(!visible||!online||inFlight||now<nextSyncAt)return false;
    return pending!==0||!lastSyncSuccess||now-lastSyncSuccess>=minInterval;
  }
  // Presentation-only milestones; no changes to actual records or goals.
  function delightMilestones(set,history,before,after,canonical=id=>id,timed=false){
    const out=[],key=kind=>JSON.stringify([set.profileId,set.day,kind]);
    if(after?.complete&&!before?.complete)out.push({kind:'day',key:key('day'),message:'✓ 今日计划完成'});
    if(!timed&&set.setType!=='warmup'&&set.equipmentId&&['total','plates','dumbbell'].includes(set.mode)&&Number.isFinite(set.weight)&&Number.isInteger(set.reps)&&set.reps>0){
      const rows=history.filter(s=>s.id!==set.id&&s.profileId===set.profileId&&s.day<=set.day&&canonical(s.movementId)===canonical(set.movementId)&&s.equipmentId===set.equipmentId&&s.mode===set.mode&&Boolean(s.perSide)===Boolean(set.perSide)&&s.setType!=='warmup'&&Number.isFinite(s.weight)&&s.weight>=0&&Number.isInteger(s.reps)&&s.reps>0&&s.reps<=999);
      const compare=(metric,match)=>{const a=rows.filter(match);if(!a.some(s=>s.day<set.day))return null;const top=a.reduce((max,s)=>Math.max(max,s[metric]),-Infinity);return set[metric]>top?Math.round((set[metric]-top)*100)/100:null;};
      const kg=compare('weight',s=>s.reps===set.reps),reps=compare('reps',s=>s.weight===set.weight);
      if(kg>0||reps>0){const unit=set.mode==='plates'?' kg/侧':set.mode==='dumbbell'?' kg/只':' kg';out.push({kind:'record',key:key(JSON.stringify(['record',canonical(set.movementId),set.equipmentId,set.mode,set.weight,set.reps,Boolean(set.perSide)])),message:kg>0?'✦ 同次数重量新高 · +'+kg+unit:'✦ 同重量次数新高 · +'+reps+' 次'});}
    }
    const prior=before?.moves||[];
    for(const [i,x] of (after?.moves||[]).entries())if(x.complete&&!prior[i]?.complete&&x.target!==null&&(canonical(x.move.id)===canonical(set.movementId)||(x.move.altId&&canonical(x.move.altId)===canonical(set.movementId))))out.push({kind:'move',key:key('move:'+canonical(x.move.id)),message:'✓ 动作完成 · '+x.done+'/'+x.target+' 组'});
    return out;
  }
  function equipmentRelation(ctx,item,moveId){
    if(!ctx||!item||item.category==='收纳')return 'unrelated';
    const ids=Array.isArray(item.moves)?item.moves:[];
    const allowed=moveId?[moveId].filter(id=>ids.includes(id)):ids;
    if(allowed.includes(ctx.moveId))return item.id===ctx.id?'current':'same';
    if(allowed.some(id=>Array.isArray(ctx.alternatives)&&ctx.alternatives.includes(id)))return 'alternative';
    return 'unrelated';
  }
  window.GymRecordCore=Object.freeze({equipmentRelation,delightMilestones,sportContext,sportDraftKey,sportContextError,writeSport,shouldSyncPassively,validDate,context,draftKey,recordError,setOperation,writeSet,readDraftRows,trainingProgress,navigationModel,mealProjection,mealChange,manualNutrition,sameContext,isPlanVersion,planEntryType});
})();
