(() => {
  'use strict';
  const DAY=86400000,HOUR=3600000,LOOKBACK_DAYS=10;
  const MUSCLES=Object.freeze({
    chest:{name:'胸大肌',hours:72},'upper-back':{name:'背阔肌 / 上背部',hours:72},
    'lower-back':{name:'下背部',hours:72},quadriceps:{name:'股四头肌',hours:72},
    hamstring:{name:'腘绳肌',hours:72},gluteal:{name:'臀大肌',hours:72},
    deltoids:{name:'三角肌',hours:48},biceps:{name:'肱二头肌',hours:48},
    triceps:{name:'肱三头肌',hours:48},trapezius:{name:'斜方肌',hours:48},
    calves:{name:'小腿肌群',hours:48},abs:{name:'腹肌 / 核心',hours:30},
    forearm:{name:'前臂肌群',hours:30},adductors:{name:'大腿内收肌',hours:48},
    'hip-flexors':{name:'髋屈肌',hours:48},obliques:{name:'腹斜肌',hours:30}
  });
  const EXERCISES=Object.freeze({
    'preset:bench-press':{primary:['chest'],secondary:['triceps','deltoids']},
    'preset:chest-supported-row':{primary:['upper-back'],secondary:['biceps','trapezius','deltoids']},
    'preset:machine-chest-press':{primary:['chest'],secondary:['triceps','deltoids']},
    'preset:machine-curl':{primary:['biceps'],secondary:['forearm']},
    'preset:machine-lateral-raise':{primary:['deltoids'],secondary:['trapezius']},
    'preset:leg-press':{primary:['quadriceps'],secondary:['gluteal','hamstring']},
    'preset:barbell-curl':{primary:['biceps'],secondary:['forearm']},
    'preset:hammer-curl':{primary:['biceps'],secondary:['forearm']},
    'preset:dumbbell-extension':{primary:['triceps'],secondary:['deltoids']},
    'preset:dumbbell-shoulder-press':{primary:['deltoids'],secondary:['triceps','trapezius']},
    'preset:dumbbell-curl':{primary:['biceps'],secondary:['forearm']},
    'preset:dumbbell-bench-press':{primary:['chest'],secondary:['triceps','deltoids']},
    'preset:dumbbell-incline-press':{primary:['chest'],secondary:['deltoids','triceps']},
    'preset:dumbbell-row':{primary:['upper-back'],secondary:['biceps','trapezius']},
    'preset:dumbbell-lateral-raise':{primary:['deltoids'],secondary:['trapezius']},
    'preset:goblet-squat':{primary:['quadriceps'],secondary:['gluteal','hamstring','abs']},
    'preset:dumbbell-romanian-deadlift':{primary:['hamstring'],secondary:['gluteal','lower-back']},
    'preset:leg-extension':{primary:['quadriceps'],secondary:[]},
    'preset:seated-leg-curl':{primary:['hamstring'],secondary:[]},
    'preset:pec-deck-fly':{primary:['chest'],secondary:['deltoids']},
    'preset:machine-reverse-fly':{primary:['deltoids'],secondary:['upper-back','trapezius']},
    'preset:barbell-row':{primary:['upper-back'],secondary:['biceps','deltoids','lower-back']},
    'preset:barbell-overhead-press':{primary:['deltoids'],secondary:['triceps','trapezius','abs']},
    'preset:cable-fly':{primary:['chest'],secondary:['deltoids']},
    'preset:lat-pulldown':{primary:['upper-back'],secondary:['biceps','forearm']},
    'preset:seated-cable-row':{primary:['upper-back'],secondary:['biceps','trapezius']},
    'preset:cable-lateral-raise':{primary:['deltoids'],secondary:['trapezius']},
    'preset:triceps-pushdown':{primary:['triceps'],secondary:['forearm']},
    'preset:face-pull':{primary:['deltoids','trapezius'],secondary:['upper-back']},
    'preset:pull-up':{primary:['upper-back'],secondary:['biceps','forearm']},
    'preset:assisted-pull-up':{primary:['upper-back'],secondary:['biceps','forearm']},
    'preset:assisted-dip':{primary:['chest','triceps'],secondary:['deltoids']},
    'preset:hip-adduction':{primary:['adductors'],secondary:[]},
    'preset:hip-abduction':{primary:['gluteal'],secondary:[]},
    'preset:smith-squat':{primary:['quadriceps'],secondary:['gluteal','hamstring']},
    'preset:smith-bench-press':{primary:['chest'],secondary:['triceps','deltoids']},
    'preset:smith-romanian-deadlift':{primary:['hamstring'],secondary:['gluteal','lower-back']},
    'preset:dead-bug':{primary:['abs'],secondary:['hip-flexors']},
    'preset:plank':{primary:['abs'],secondary:['obliques']},
    'preset:bird-dog':{primary:['lower-back'],secondary:['abs','gluteal']},
    'preset:core-training':{primary:['abs'],secondary:['obliques']}
  });
  const LABELS=[
    ['胸大肌','chest'],['胸肌','chest'],['背阔肌','upper-back'],['中背部','upper-back'],['菱形肌','upper-back'],
    ['斜方肌','trapezius'],['三角肌','deltoids'],['肱二头肌','biceps'],['肱三头肌','triceps'],
    ['股四头肌','quadriceps'],['腘绳肌','hamstring'],['臀大肌','gluteal'],['臀中肌','gluteal'],['臀部','gluteal'],
    ['腹直肌','abs'],['腹肌','abs'],['腹斜肌','obliques'],['髋屈肌','hip-flexors'],
    ['小腿','calves'],['腓肠肌','calves'],['前臂','forearm'],['髋内收肌','adductors'],['大腿内收肌','adductors'],
    ['内收肌','adductors'],['竖脊肌','lower-back'],['下背部','lower-back']
  ];
  function equipmentMuscleMap(rows){
    const map={};
    for(const item of Array.isArray(rows)?rows:[]){
      if(!item||typeof item.id!=='string'||!Array.isArray(item.primaryMuscles))continue;
      const ids=[];
      for(const value of item.primaryMuscles){
        const label=String(value||'').trim();
        if(!label||/待核|暂定|疑似|多肌群/.test(label))continue;
        for(const [needle,id] of LABELS)if(label.includes(needle))ids.push(id);
      }
      const primary=[...new Set(ids)].filter(id=>Object.hasOwn(MUSCLES,id));
      if(primary.length)map['equipment:'+item.id]={primary,secondary:[]};
    }
    return map;
  }
  function validDay(day){
    if(typeof day!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(day))return false;
    const [y,m,d]=day.split('-').map(Number),date=new Date(y,m-1,d);
    return date.getFullYear()===y&&date.getMonth()===m-1&&date.getDate()===d;
  }
  function eventTime(set,now){
    if(!validDay(set.day))return null;
    const [y,m,d]=set.day.split('-').map(Number);
    const dayStamp=new Date(y,m-1,d,23,59,59,999).getTime();
    if(typeof set.recordedAt==='string'){
      const stamp=Date.parse(set.recordedAt);
      if(Number.isFinite(stamp)&&stamp>=0&&stamp<=now+300000){
        // A corrected training date wins over the entry time: the estimate follows the day
        // the training happened, at day precision. recordedAt itself stays for audit.
        const recorded=new Date(stamp);
        const recordedDay=[recorded.getFullYear(),String(recorded.getMonth()+1).padStart(2,'0'),String(recorded.getDate()).padStart(2,'0')].join('-');
        if(recordedDay===set.day)return {stamp:Math.min(stamp,now),precision:'minute'};
      }
    }
    return {stamp:Math.min(dayStamp,now),precision:'day'};
  }
  function effort(rir){
    if(!Number.isInteger(rir)||rir<0||rir>10)return 0.9;
    if(rir<=1)return 1.15;
    if(rir<=3)return 1;
    if(rir<=5)return 0.8;
    return 0.6;
  }
  function calculateRecovery(sets,calibrations,now=Date.now(),equipmentMap={}){
    now=Number.isFinite(now)?now:Date.now();
    const cutoff=now-LOOKBACK_DAYS*DAY;
    const events=Object.fromEntries(Object.keys(MUSCLES).map(id=>[id,[]]));
    const seen=new Set();
    let mappedSetCount=0,unmappedSetCount=0,dateOnlyCount=0,rirMissingCount=0;
    for(const set of Array.isArray(sets)?sets:[]){
      if(!set||set.setType==='warmup'||/估计|待确认|待核|重量待补/.test(String(set.note||'')))continue;
      if(!Number.isInteger(set.reps)||set.reps<1||set.reps>999||!validDay(set.day))continue;
      if(typeof set.id==='string'&&seen.has(set.id))continue;
      if(typeof set.id==='string')seen.add(set.id);
      const time=eventTime(set,now);
      if(!time||time.stamp<cutoff||time.stamp>now)continue;
      const mapping=EXERCISES[set.movementId]||equipmentMap[set.movementId]||(set.equipmentId?equipmentMap['equipment:'+set.equipmentId]:null);
      if(!mapping){unmappedSetCount++;continue;}
      const primary=Array.isArray(mapping)?mapping:(mapping.primary||[]);
      const secondary=Array.isArray(mapping)?[]:(mapping.secondary||[]);
      const p=[...new Set(primary.filter(id=>Object.hasOwn(events,id)))];
      const s=[...new Set(secondary.filter(id=>Object.hasOwn(events,id)&&!p.includes(id)))];
      if(!p.length&&!s.length){unmappedSetCount++;continue;}
      mappedSetCount++;
      if(time.precision==='day')dateOnlyCount++;
      if(!Number.isInteger(set.rir)||set.rir<0||set.rir>10)rirMissingCount++;
      const factor=effort(set.rir)*(set.setType==='work'?1:0.82);
      const name=typeof set.movementName==='string'&&set.movementName.trim()?set.movementName.trim():'已记录动作';
      const base={stamp:time.stamp,day:set.day,precision:time.precision,movementName:name,movementId:set.movementId,kind:'workout'};
      for(const id of p)events[id].push({...base,role:'主要刺激',delta:18*factor});
      for(const id of s)events[id].push({...base,role:'协同刺激',delta:6*factor});
    }
    let calibrationCount=0;
    for(const item of Array.isArray(calibrations)?calibrations:[]){
      if(!item||!Object.hasOwn(events,item.muscleId)||!['sore','reset'].includes(item.type))continue;
      const stamp=Number(item.timestamp);
      if(!Number.isFinite(stamp)||stamp<cutoff||stamp>now)continue;
      events[item.muscleId].push({stamp,kind:item.type});
      calibrationCount++;
    }
    const muscles={};
    for(const [id,config] of Object.entries(MUSCLES)){
      const rows=events[id].sort((a,b)=>a.stamp-b.stamp);
      let fatigue=0,cursor=cutoff,lastWorkout=null,evidenceCount=0;
      for(const event of rows){
        fatigue=Math.max(0,fatigue-(event.stamp-cursor)/HOUR*100/config.hours);
        if(event.kind==='workout'){fatigue=Math.min(100,fatigue+event.delta);lastWorkout=event;evidenceCount++;}
        else if(event.kind==='sore')fatigue=Math.min(100,fatigue+12*100/config.hours);
        else if(event.kind==='reset')fatigue=0;
        cursor=event.stamp;
      }
      fatigue=Math.max(0,fatigue-(now-cursor)/HOUR*100/config.hours);
      if(!lastWorkout){
        muscles[id]={id,name:config.name,maxHours:config.hours,fatigue:null,recovery:null,status:'unknown',statusLabel:'暂无记录',hoursTo85:null,lastWorkout:null,evidenceCount:0,stimulusHistory:[]};
        continue;
      }
      // Read-only presentation evidence from the exact events used by the unchanged estimator.
      const grouped=new Map();
      for(const event of rows){
        if(event.kind!=='workout')continue;
        const key=JSON.stringify([event.day,event.movementId||event.movementName,event.role]);
        const prior=grouped.get(key);
        if(prior){prior.effectiveSets++;prior.timestamp=event.stamp;prior.movementName=event.movementName;}
        else grouped.set(key,{day:event.day,movementName:event.movementName,role:event.role,effectiveSets:1,timestamp:event.stamp});
      }
      const stimulusHistory=[...grouped.values()].sort((a,b)=>b.timestamp-a.timestamp).map(({timestamp,...entry})=>entry);
      const recovery=Math.max(0,Math.min(100,Math.round((100-fatigue)*10)/10));
      const status=recovery>=85?'ready':recovery>=45?'recovering':'rest';
      muscles[id]={
        id,name:config.name,maxHours:config.hours,fatigue:Math.round(fatigue*10)/10,recovery,status,
        statusLabel:status==='ready'?'可考虑安排':status==='recovering'?'恢复中':'优先恢复',
        hoursTo85:Math.ceil(Math.max(0,fatigue-15)*config.hours/100),
        lastWorkout:{timestamp:lastWorkout.stamp,day:lastWorkout.day,precision:lastWorkout.precision,movementName:lastWorkout.movementName,role:lastWorkout.role},
        evidenceCount,stimulusHistory
      };
    }
    return {muscles,summary:{lookbackDays:LOOKBACK_DAYS,mappedSetCount,unmappedSetCount,dateOnlyCount,rirMissingCount,calibrationCount}};
  }
  window.EasyRecoveryEngine=Object.freeze({MUSCLES,EXERCISES,equipmentMuscleMap,calculateRecovery});
})();