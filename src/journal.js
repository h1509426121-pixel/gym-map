(() => {
/* @ep-include:src/journal/chart-observer.js */
  const storageReg = GymRecordCore.storageRegistry;
  const storageKey = storageReg.training;
  // Business storage resolves through the account scope; with no account the key is unchanged.
  const scoped = k => (window.EasyAccountScope ? window.EasyAccountScope.key(k) : k);
  const measurementsKey = storageReg.measurements;
  const measurementsMigratedKey = storageReg.measurementsMigrated;
  const legacyBackupKey = storageReg.measurementsLegacyBackup;
  const profileKey = storageReg.selectedTrainee;
  const sportPresets = ['羽毛球', '网球', '普拉提', '跑步', '游泳', '瑜伽', '骑行', '爬坡'];
  const sportIntensityLabels = { light: '轻松', medium: '中等', high: '高强度' };
  const syncConfig = {
    url: 'https://imamiqvdqyhhxbzabnao.supabase.co',
    publishableKey: 'sb_publishable_fHXqlbBUM2WFbl2mHdja6w_AqmoT0bW',
    defaultPasscode: 'gym-frj3sy',
    connectedKey: storageReg.syncConnected,
    seqKey: storageReg.syncSeq,
    queueKey: storageReg.syncQueue,
    pollMs: 15000,
    idlePollMs: 90000,
    resumeMinMs: 5000,
    timeoutMs: 10000,
  };
  const self = { id: 'self', name: '我' };
  const weightTypes = {
    total: { name: '重量', field: '重量（kg）', increment: 2.5 },
    plates: { name: '单侧挂片', field: '每侧（kg）', increment: 2.5 },
    dumbbell: { name: '每只哑铃', field: '每只（kg）', increment: 1 },
    assisted: { name: '助力重量', field: '助力（kg）', increment: 2.5 },
    bar: { name: '空杆' },
    body: { name: '自重' },
  };
  const presets = [
    { id: 'preset:bench-press', name: '平板杠铃卧推' },
    { id: 'preset:chest-supported-row', name: '胸托划船' },
    { id: 'preset:machine-chest-press', name: '坐姿器械推胸' },
    { id: 'preset:machine-curl', name: '器械弯举' },
    { id: 'preset:machine-lateral-raise', name: '器械侧平举' },
    { id: 'preset:leg-press', name: '倒蹬' },
    { id: 'preset:barbell-curl', name: '杠铃弯举' },
    { id: 'preset:hammer-curl', name: '哑铃锤式弯举', mode: 'dumbbell' },
    { id: 'preset:dumbbell-extension', name: '哑铃颈后臂屈伸', mode: 'dumbbell' },
    { id: 'preset:dumbbell-shoulder-press', name: '坐姿哑铃推肩', mode: 'dumbbell' },
    { id: 'preset:dumbbell-curl', name: '哑铃弯举', mode: 'dumbbell' },
    { id: 'preset:dumbbell-bench-press', name: '平板哑铃卧推', mode: 'dumbbell' },
    { id: 'preset:dumbbell-incline-press', name: '上斜哑铃卧推', mode: 'dumbbell' },
    { id: 'preset:dumbbell-row', name: '单臂哑铃划船', mode: 'dumbbell', perSide: true },
    { id: 'preset:dumbbell-lateral-raise', name: '哑铃侧平举', mode: 'dumbbell' },
    { id: 'preset:goblet-squat', name: '哑铃高脚杯深蹲', mode: 'dumbbell' },
    { id: 'preset:dumbbell-romanian-deadlift', name: '哑铃罗马尼亚硬拉', mode: 'dumbbell' },
    { id: 'preset:leg-extension', name: '坐姿腿屈伸', mode: 'total' },
    { id: 'preset:seated-leg-curl', name: '坐姿腿弯举', mode: 'total' },
    { id: 'preset:pec-deck-fly', name: '器械夹胸', mode: 'total' },
    { id: 'preset:machine-reverse-fly', name: '反向飞鸟', mode: 'total' },
    { id: 'preset:barbell-row', name: '杠铃俯身划船' },
    { id: 'preset:barbell-overhead-press', name: '杠铃推举' },
    { id: 'preset:cable-fly', name: '飞鸟夹胸' },
    { id: 'preset:lat-pulldown', name: '高位下拉' },
    { id: 'preset:seated-cable-row', name: '坐姿绳索划船' },
    { id: 'preset:cable-lateral-raise', name: '绳索侧平举' },
    { id: 'preset:triceps-pushdown', name: '绳索下压' },
    { id: 'preset:face-pull', name: '绳索面拉' },
    { id: 'preset:pull-up', name: '引体向上', mode: 'body' },
    { id: 'preset:assisted-pull-up', name: '辅助引体向上', mode: 'assisted' },
    { id: 'preset:assisted-dip', name: '辅助双杠臂屈伸', mode: 'assisted' },
    { id: 'preset:hip-adduction', name: '坐姿髋内收' },
    { id: 'preset:hip-abduction', name: '坐姿髋外展' },
    { id: 'preset:smith-squat', name: '史密斯深蹲', mode: 'plates' },
    { id: 'preset:smith-bench-press', name: '史密斯卧推', mode: 'plates' },
    { id: 'preset:smith-romanian-deadlift', name: '史密斯罗马尼亚硬拉', mode: 'plates' },
    { id: 'preset:dead-bug', name: '死虫式', mode: 'body', perSide: true },
    { id: 'preset:plank', name: '平板支撑', mode: 'body', timed: true },
    { id: 'preset:bird-dog', name: '鸟狗式', mode: 'body', perSide: true },
    { id: 'preset:core-training', name: '核心训练', mode: 'body' },
  ];
  const presetsById = new Map(presets.map(move => [move.id, move]));
  const presetsByName = new Map(presets.map(move => [move.name, move]));

  function equipmentMovement(record) {
    return {
      id: `equipment:${record.id}`, name: record.actionName ?? record.name,
      code: record.code ?? record.displayCode, mode: record.weightMode,
      isStation: Boolean(record.suggestedMoves?.length) || presetsByName.has(record.actionName),
    };
  }

  function getSuggestedMoves(record) {
    if (record.actionName) return [presetsByName.get(record.actionName) ?? equipmentMovement(record)];
    return (record.suggestedMoves ?? [])
      .map(key => presetsById.get(`preset:${key}`))
      .filter(Boolean);
  }

  function localDate(date = new Date()) {
    return GymPlans.localDate(date);
  }

  function dateLabel(date) {
    const [year, month, day] = date.split('-').map(Number);
    return year === new Date().getFullYear()
      ? `${month}月${day}日`
      : `${year}年${month}月${day}日`;
  }

  function newId() {
    return globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  }

  function emptyData() {
    return {
      profiles: [self], movements: [], sets: [], activities: [],
      sports: [], bodyStats: [], plans: [], correctionBackups: [],
    };
  }

  function normalizeData(data, aliases) {
    if(data?._schemaVersion!==undefined&&data._schemaVersion!==1)throw new Error('数据结构版本不兼容，请保留原数据并更新软件');
    if (!Array.isArray(data.profiles) || !Array.isArray(data.movements) || !Array.isArray(data.sets)) {
      throw new Error('无法读取此浏览器中的训练记录');
    }
    if (data.activities === undefined) data.activities = [];
    if (!Array.isArray(data.activities)) throw new Error('无法读取只记动作的训练记录');
    if (data.sports === undefined) data.sports = [];
    if (!Array.isArray(data.sports)) throw new Error('无法读取其它运动记录');
    if (data.bodyStats === undefined) data.bodyStats = [];
    if (!Array.isArray(data.bodyStats)) throw new Error('无法读取身体数据记录');
    if (data.plans === undefined) data.plans = [];
    if (!Array.isArray(data.plans)) throw new Error('无法读取周训练计划');
    if (data.correctionBackups === undefined) data.correctionBackups = [];
    if (!Array.isArray(data.correctionBackups)) throw new Error('无法读取训练记录的更正备份');
    if (!data.profiles.some(profile => profile.id === self.id)) data.profiles.unshift(self);
    for(const [key,rows] of Object.entries(data)){if(['profiles','movements','sets','activities','sports','bodyStats','plans','correctionBackups'].includes(key)&&rows.some(row=>!row||typeof row!=='object'||Array.isArray(row)))throw new Error('记录格式异常，已保护原始数据：'+key);}
    for (const entry of [...data.sets, ...data.activities]) {
      const alias = aliases.get(entry.movementId);
      if (!alias) continue;
      entry.equipmentId ??= entry.movementId.slice('equipment:'.length);
      entry.movementId = alias;
    }
    for (const backup of data.correctionBackups) {
      backup.movementId = aliases.get(backup.movementId) ?? backup.movementId;
    }
    return data;
  }

  // Account phases: 'locked' (transition in flight) may not read or write any
  // private business data; 'account' is a verified owner; 'local' keeps the
  // historical shared keys and behaviour.
  const accountMode = () => Boolean(window.EasyAccountScope?.enabled);
  const accountLocked = () => Boolean(window.EasyAccountScope?.locked);
  const accountActive = () => Boolean(window.EasyAccountScope?.account);
  // Local mode: no account is active and no transition is in flight. Records stay on this device
  // and nothing is queued for, or sent to, any cloud — the legacy anonymous room included.
  const localPhase = () => !accountActive() && !accountLocked();
  const manualHealthId = (profile,part,day) => `manual:${part}:${profile}${part==='day'?':'+day:''}`;
  const manualHealthProfileAllowed = id => {
    const account=window.EasyAccountAccess?.current();
    return Boolean(account?.owner&&(id===account.owner||id===account.profileId));
  };
  function manualHealthRecord(itemId,payload){
    const {profileId,part,day,value}=payload??{};
    return manualHealthProfileAllowed(profileId)&&['day','profile','library'].includes(part)&&
      (part==='day'?GymRecordCore.validDate(day):day===undefined)&&itemId===manualHealthId(profileId,part,day)&&
      (value===null||(value&&typeof value==='object'&&!Array.isArray(value)&&
        (part!=='day'||(value.values&&typeof value.values==='object'&&!Array.isArray(value.values)))));
  }
  function readData(aliases) {
    if (accountLocked()) return emptyData();
    const raw = localStorage.getItem(scoped(storageKey));
    if (!raw) return emptyData();
    return normalizeData(JSON.parse(raw), aliases);
  }

  function backupItemId(backup) {
    return backup.id ?? `${backup.day}|${backup.profileId}|${backup.movementId}|${backup.sets?.[0]?.id ?? ''}|${backup.sets?.length ?? 0}`;
  }

  const sportItemId = sport => (sport.id.startsWith('sport:') ? sport.id : `sport:${sport.id}`);
  const bodyItemId = stat => `body:${stat.profileId}:${stat.day}`;
  const planItemId = plan => {
    if (plan.entryType === 'planDay' || plan.weekday != null) return `plan:${plan.profileId}:${plan.weekday}`;
    return plan.id?.startsWith('plan:') ? plan.id : `plan:${plan.profileId}`;
  };

  function snapshotItems(source) {
    const map = new Map();
    const put = (kind, itemId, payload) => {
      map.set(`${kind}:${itemId}`, { kind, item_id: itemId, payload, serialized: JSON.stringify(payload) });
    };
    for (const profile of source.profiles) {
      if (profile.id !== self.id) put('profile', profile.id, profile);
    }
    for (const item of source.movements) put('movement', item.id, item);
    for (const set of source.sets) put('set', set.id, set);
    for (const activity of source.activities) put('activity', activity.id, activity);
    for (const sport of source.sports) put('activity', sportItemId(sport), { ...sport, entryType: 'sport' });
    for (const stat of source.bodyStats) put('activity', bodyItemId(stat), { ...stat, entryType: 'body' });
    for (const plan of source.plans) {
      const entryType = GymRecordCore.planEntryType(plan);
      put('activity', planItemId(plan), { ...plan, entryType });
    }
    for (const backup of source.correctionBackups) put('backup', backupItemId(backup), backup);
    return map;
  }

  function diffSnapshots(before, after) {
    const ops = [];
    for (const [key, next] of after) {
      const prev = before.get(key);
      if (!prev || prev.serialized !== next.serialized) {
        ops.push({ kind: next.kind, item_id: next.item_id, deleted: false, payload: next.payload });
      }
    }
    for (const [key, prev] of before) {
      if (!after.has(key)) {
        ops.push({ kind: prev.kind, item_id: prev.item_id, deleted: true });
      }
    }
    return ops;
  }

  function readStorageJson(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function writeStorageValue(key, value) {
    try {
      if (value == null) localStorage.removeItem(key);
      else localStorage.setItem(key, typeof value === 'string' ? value : JSON.stringify(value));
    } catch { /* Ignore storage quota or private mode restrictions. */ }
  }

  async function gymRpc(name, body, passcode, { keepalive = false } = {}) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), syncConfig.timeoutMs);
    const serialized = JSON.stringify(body);
    try {
      const fetchOptions = {
        method: 'POST',
        headers: {
          apikey: syncConfig.publishableKey,
          'Content-Type': 'application/json',
          'x-gym-passcode': passcode,
        },
        body: serialized,
        signal: controller.signal,
      };
      if (keepalive && new TextEncoder().encode(serialized).byteLength < 60000) fetchOptions.keepalive = true;
      const response = await fetch(`${syncConfig.url}/rest/v1/rpc/${name}`, fetchOptions);
      const text = await response.text();
      let payload = null;
      try { payload = text ? JSON.parse(text) : null; } catch { payload = null; }
      if (!response.ok) {
        const error = new Error(payload?.message || `HTTP ${response.status}`);
        error.code = payload?.code || '';
        error.status = response.status;
        throw error;
      }
      return payload;
    } finally {
      clearTimeout(timer);
    }
  }

  function weightText(set) {
    const type = weightTypes[set.mode];
    if (type.field && set.weight == null) return set.mode === 'total' ? '重量未记' : `${type.name}未记`;
    if (set.mode === 'total') return `${set.weight} kg`;
    return type.field ? `${type.name} ${set.weight} kg` : type.name;
  }

  const timedSet = set => set.movementId === 'preset:plank';
  function setText(set, compactMode = false) {
    const timed=timedSet(set);
    const reps = set.reps == null ? (timed?'时长未记':'次数未记') : `${set.reps} ${timed?'秒':'次'}${!timed&&set.perSide ? '／每侧' : ''}`;
    const complete = set.reps !== null && (!weightTypes[set.mode].field || set.weight != null);
    return [`${compactMode&&weightTypes[set.mode].field&&set.weight!=null ? `${set.weight} kg` : weightText(set)}${complete ? ' × ' : ' · '}${reps}`,set.note].filter(Boolean).join(' · ');
  }

  function node(tag, className, content) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (content !== undefined) element.textContent = content;
    return element;
  }

  function csvCell(value) {
    let field = String(value ?? '');
    if (typeof value === 'string' && /^[\s]*[=+\-@\t\r]/.test(field)) field = "'" + field;
    return '"' + field.replaceAll('"', '""') + '"';
  }

  function mount({ equipment, element = document.getElementById('journal') }) {
    const points = new Map(equipment.map(point => [point.id, point]));
    const linkedMoves = new Map(equipment.map(point => [point.id, getSuggestedMoves(point)]));
    const items = equipment.map(equipmentMovement);
    const aliases = new Map();
    for (const point of equipment) {
      const shared = presetsByName.get(point.actionName);
      if (shared) aliases.set(`equipment:${point.id}`, shared.id);
    }
    const draftStorageKey=storageReg.trainingDrafts;
    function loadDrafts(){try{const entries=JSON.parse(localStorage.getItem(scoped(draftStorageKey))||'[]');return GymRecordCore.readDraftRows(entries);}catch{return new Map();}}
    const drafts = loadDrafts();
    function persistDrafts(){try{localStorage.setItem(scoped(draftStorageKey),JSON.stringify([...drafts]));}catch{window.dispatchEvent(new Event('easy-storage-warning'));/* Current session draft remains available. */}}
    function dropDraft(key){drafts.delete(key);persistDrafts();}
    const convenienceKey=storageReg.convenience;
    function readConvenience(){try{const v=JSON.parse(localStorage.getItem(scoped(convenienceKey))||'{}');return v&&typeof v==='object'&&!Array.isArray(v)?v:{};}catch{return {};}}
    function writeConvenience(key,value){try{const v=readConvenience();if(value===null)delete v[key];else v[key]=value;localStorage.setItem(scoped(convenienceKey),JSON.stringify(v));return true;}catch{return false;}}
    // Device-local catalogue; no change to the synchronized record shape.
    const venueKey=id=>JSON.stringify(['venue-v1',id]);
    const gearKey=id=>JSON.stringify(['venue-equipment-v1',id]);
    const activeVenueKey='active-venue-v1';
    function venueList(){
      return Object.entries(readConvenience()).flatMap(([key,v])=>{try{const p=JSON.parse(key);const valid=GymRecordCore.venuePreference(p,v);return p[0]==='venue-v1'&&valid?[{id:p[1],name:valid.name}]:[];}catch{return [];}});
    }
    function venueId(){const id=readConvenience()[activeVenueKey];return venueList().some(v=>v.id===id)?id:'';}
    function gearList(venue,moveId){
      return Object.entries(readConvenience()).flatMap(([key,v])=>{try{const p=JSON.parse(key),valid=GymRecordCore.venuePreference(p,v),identity=GymRecordCore.venueEquipment(p[1]);return p[0]==='venue-equipment-v1'&&valid&&identity?.venue===venue&&(!moveId||valid.moveId===moveId)?[{id:p[1],...valid}]:[];}catch{return [];}});
    }
    function externalPoint(id){
      const identity=GymRecordCore.venueEquipment(id);if(!identity)return null;
      const name=venueList().find(v=>v.id===identity.venue)?.name||'其他场馆';
      const gear=gearList(identity.venue).find(v=>v.id===id);
      return {id,code:name+' · '+(gear?.name||(identity.known?'外部器械':'未标器械')),name:gear?.name||'未标器械',external:true};
    }
    function sourceForVenue(id,explicit){
      const venue=venueId(),belongs=point=>{const x=GymRecordCore.venueEquipment(point);return venue?x?.venue===venue:!x;};
      if(explicit!==undefined&&belongs(explicit)&&(!venue||explicit))return explicit;
      const recent=todaySets().findLast(s=>s.movementId===id&&belongs(pointIdOf(s))&&(!venue||GymRecordCore.venueEquipment(pointIdOf(s))?.known));
      if(recent)return pointIdOf(recent);
      if(venue){const gear=gearList(venue,id),last=lastDaySets(priorSets().filter(s=>gear.some(g=>g.id===pointIdOf(s)))).at(-1);return last?pointIdOf(last):'venue:'+venue+':unknown';}
      return planPointFor(id)?.id??pointIdOf({movementId:id});
    }
    function setVenue(id,newName){
      if(isSaving()||movementId||sportContext||backfillMode)return false;
      try{
        const raw=localStorage.getItem(scoped(convenienceKey)),v=raw===null?{}:JSON.parse(raw);
        if(!v||typeof v!=='object'||Array.isArray(v))return false;
        if(newName!==undefined){const item=GymRecordCore.venuePreference(['venue-v1',id],{name:newName});if(!item||venueList().some(x=>x.name===item.name))return false;v[venueKey(id)]=item;}
        else if(id&&!venueList().some(x=>x.id===id))return false;
        v[activeVenueKey]=id;localStorage.setItem(scoped(convenienceKey),JSON.stringify(v));render();return true;
      }catch{return false;}
    }
    function chooseVenueGear(id){
      if(isSaving()||selectedSet||!movementId)return false;
      const venue=venueId(),parsed=GymRecordCore.venueEquipment(id);if(!venue||parsed?.venue!==venue||parsed.known&&!gearList(venue,movementId).some(g=>g.id===id))return false;
      rememberDraft();sourceId=id;get('venue-gear').close();resetChoice();return true;
    }
    function openVenueGear(){
      const venue=venueId();if(!venue||!movementId||selectedSet||isSaving())return;
      const list=get('venue-gear-list');list.replaceChildren();
      const unknown='venue:'+venue+':unknown';
      for(const item of [{id:unknown,name:'未标器械'},...gearList(venue,movementId)]){
        const b=node('button','journal-picker-choice',item.name);b.type='button';b.setAttribute('aria-pressed',String(item.id===sourceId));b.addEventListener('click',()=>chooseVenueGear(item.id));list.append(b);
      }
      get('venue-gear-form').reset();get('venue-gear-feedback').textContent='';get('venue-gear').showModal();
    }
    const setupKey=()=>JSON.stringify(['setup',profileId,sourceId]);
    const contextKey=(id=profileId,date=journalDate)=>JSON.stringify(['training-context',id,date]);
    const undoKey=(id=profileId,date=journalDate)=>JSON.stringify(['undo',id,date]);
    function saveTrainingContext(){
      if(pane==='log'&&profileId&&journalDate===localDate()&&movementId&&canRecord()){const key=contextKey(),old=readConvenience()[key];if(old?.movementId!==movementId||old?.sourceId!==sourceId||old?.active!==true)writeConvenience(key,{movementId,sourceId,active:true});}
    }
    function restoreTrainingContext({fallback=null}={}){
      const v=readConvenience()[contextKey()];
      const choice=v?.active!==false&&v&&movement(v.movementId)?v:fallback;
      movementId=choice&&movement(choice.movementId)?choice.movementId:'';
      sourceId=movementId?(venueId()?sourceForVenue(movementId,choice?.sourceId):points.has(choice?.sourceId)?choice.sourceId:''):'';
    }
    let recordReturn=null;
    function finishRecording(force=false){
      if(savingSet||savingSport||pendingCount)return false;
      // Leaving an exercise, the sport form or the map inside a backfilled day returns to that
      // day's overview and keeps its date; only the explicit exit leaves backfill.
      if(!force&&backfillMode){movementId='';sourceId='';selectedSet=null;recordContext=null;recordReturn=null;residentIds=[];clearSportForm();resetChoice();return true;}
      if(journalDate===localDate()&&profileId)writeConvenience(contextKey(),{active:false});
      const origin=backfillMode?null:recordReturn;recordReturn=null;movementId='';sourceId='';selectedSet=null;recordContext=null;backfillMode=false;journalDate=localDate();residentIds=[];clearSportForm();if(origin?.profileId===profileId&&origin.pane!=='log')showPane(origin.pane);resetChoice();const pos=origin?.profileId===profileId?origin.scroll:0;requestAnimationFrame(()=>{scroll.scrollTop=pos||0;});return true;
    }
    function restoreUndo(){
      const info=readConvenience()[undoKey()];
      lastSaved=info&&todaySets().find(s=>s.id===info.id&&s.updatedAt===info.updatedAt)||null;
    }
    let data = emptyData();
    let storageReadable=true;
    let profileId = '';
    let viewingArchived = false;
    let journalDate = localDate();
    let backfillMode = false;
    let recordContext = null;
    let movementId = '';
    let sourceId = '';
    let pickerPoint = null;
    let historyMove = '';
    let historyDate = '';
    let calendarMonth = '';
    let correction = null;
    let pane = 'log';
    element.dataset.pane=pane;
    let selectedSet = null;
    let lastSaved = null;
    let deleteId = null;
    let editingSport = null;
    let sportContext = null;
    let savingSport = false;
    let sportDeleteId = null;
    let profileEditId = '';
    let pendingCount = 0;
    let savingSet = false;
    const isSaving=()=>Boolean(savingSet||savingSport||pendingCount);
    let persistQueue = Promise.resolve();

    element.innerHTML = `
      <dialog class="journal-picker journal-profile-manager" id="journal-profile-manager" aria-labelledby="journal-profile-manager-title">
        <div class="journal-picker-head">
          <h2 id="journal-profile-manager-title">训练人</h2>
          <button class="ep-icon-button" type="button" id="journal-close-profiles" aria-label="关闭">@@icon:x:action@@</button>
        </div>
        <div id="journal-profile-list"></div><button type="button" class="journal-quiet ep-add-person" id="journal-add-profile">@@icon:plus:detail@@添加训练人</button><details id="journal-inactive-profiles" hidden><summary>旧档案与归档人员</summary><div id="journal-inactive-list"></div><button type="button" class="journal-quiet ep-delete-action" id="journal-clean-inactive">清理旧档案及记录</button></details>
        <form class="journal-inline-form" id="journal-profile-form" hidden>
          <label for="journal-profile-name">姓名</label>
          <input type="text" id="journal-profile-name" maxlength="24" required>
          <label for="journal-profile-template">训练模板</label>
          <select id="journal-profile-template"><option value="balanced">通用均衡</option><option value="he">力量与卧推进阶</option><option value="yu">臀腿与全身均衡</option><option value="blank">自由安排</option></select>
          <button class="journal-quiet" type="submit" id="journal-save-profile">添加训练人</button>
          <button class="journal-quiet" type="button" id="journal-cancel-profile-rename" hidden>取消改名</button>
        </form>
        <p class="journal-feedback" id="journal-profile-feedback" role="status"></p>
      </dialog>
      <section class="journal-sync" id="journal-sync" aria-label="云端同步">
        <h3>云端同步</h3>
        <div class="journal-sync-row">
          <div>
            <p class="journal-sync-status" id="journal-sync-status" role="status"></p>
            <p class="journal-history-meta" id="journal-sync-detail" hidden></p>
          </div>
          <div class="journal-sync-actions">
            <button class="journal-quiet" type="button" id="journal-sync-now">立即同步</button>
          </div>
        </div>
      </section>
      <section id="journal-log" class="journal-log" aria-labelledby="journal-heading">
        <div id="journal-backfill-warning" class="journal-backfill-warning" hidden><strong>补记模式：<span id="journal-backfill-date"></span></strong><button type="button" class="journal-quiet" id="journal-exit-backfill">退出补记</button></div>
        <div class="journal-day-head">
          <div>
            <h2 id="journal-heading">今天训练</h2>
            <strong id="journal-today-title" class="plan-banner-title" hidden></strong>
          </div>
          <div class="journal-log-actions">
            <button class="journal-quiet" id="journal-pick-map" type="button" hidden>从地图选器械</button>

            
          </div>
        </div>
        <section id="journal-plan-banner" class="journal-plan-banner" aria-label="当天训练计划" hidden></section>
        <button class="journal-primary journal-today-cta" id="journal-today-cta" type="button" hidden></button>
        <div class="ep-extra-action"><button class="journal-quiet ep-text-action" id="journal-open-picker" type="button" aria-haspopup="dialog">@@icon:plus:detail@@添加动作</button></div>
        <section id="journal-sport-entry" class="journal-card journal-sport-entry" aria-labelledby="journal-sport-heading" hidden>
          <div class="journal-card-head">
            <div>
              <h3 id="journal-sport-heading" tabindex="-1">记录其它运动</h3>
              <p class="journal-history-meta" id="journal-sport-context"></p>
            </div>
            <button class="journal-quiet" type="button" id="journal-close-sport">收起</button>
          </div>
          <div class="journal-sport-presets" id="journal-sport-presets" role="group" aria-label="常用其它运动">
            ${sportPresets.map(name => `<button class="journal-quiet" type="button" data-sport-preset="${name}">${name}</button>`).join('')}
          </div>
          <form class="journal-form" id="journal-sport-form">
            <div class="journal-field">
              <label for="journal-sport-name">运动项目</label>
              <input type="text" id="journal-sport-name" maxlength="32" placeholder="如：羽毛球、网球、普拉提" required>
            </div>
            <div class="journal-field">
              <label for="journal-sport-duration">时长（分钟） <small>选填</small></label>
              <div class="journal-plusminus">
                <button type="button" data-sport-adjust="-10" aria-label="减少 10 分钟">@@icon:minus:action@@</button>
                <input type="number" id="journal-sport-duration" min="1" max="600" step="1" inputmode="numeric" placeholder="60">
                <button type="button" data-sport-adjust="10" aria-label="增加 10 分钟">@@icon:plus:action@@</button>
              </div>
            </div>
            <details class="journal-compact-more" id="journal-sport-more">
              <summary>更多</summary>
              <div class="journal-form">
                <div class="journal-field">
                  <label for="journal-sport-intensity">体感强度 <small>选填</small></label>
                  <select id="journal-sport-intensity">
                    <option value="">未记录</option>
                    <option value="medium">中等</option>
                    <option value="light">轻松</option>
                    <option value="high">高强度</option>
                  </select>
                </div>
                <div class="journal-field">
                  <label for="journal-sport-note">备注 <small>选填</small></label>
                  <input type="text" id="journal-sport-note" maxlength="80" placeholder="例如：双打 2 小时 / 核心垫上拉伸">
                </div>
              </div>
            </details>
            <div class="journal-actions">
              <button class="journal-primary" id="journal-save-sport" type="submit">保存记录</button>
              <button class="journal-quiet" id="journal-cancel-sport-edit" type="button" hidden>取消编辑</button>
            </div>
            <p class="journal-feedback" id="journal-sport-feedback" role="status" aria-live="polite"></p>
          </form>
        </section>
        <section id="journal-day-sports" class="journal-card journal-day-sports" aria-label="当天其它运动记录" hidden></section>
        <section id="journal-entry" class="journal-card journal-entry" aria-labelledby="journal-entry-heading" hidden>
          <div class="journal-card-head">
            <div>
              <h3 id="journal-entry-heading" tabindex="-1"></h3>
              <button type="button" class="journal-quiet journal-history-meta" id="journal-source-label" hidden></button>
              <button type="button" class="journal-quiet ep-alt-switch" id="journal-alt-switch" hidden></button>
              <p class="journal-history-meta" id="journal-edit-label" hidden></p>
            </div>
            <div class="ep-active-goal"><span class="journal-badge" id="journal-active-count"></span><button type="button" class="journal-quiet" id="journal-add-one" hidden>@@icon:plus:detail@@加一组</button></div>
          </div>
          <section class="journal-last" id="journal-last" aria-label="上次训练"></section>
          <form class="journal-form" id="journal-set-form" hidden>
            <div class="journal-setup">
              <details class="journal-mode-options" id="journal-mode-options"><summary>计重方式</summary><div class="journal-mode-row">
                <label for="journal-mode" class="ep-visually-hidden">计重方式</label>
                <select id="journal-mode">
                  <option value="total">器械/总重</option>
                  <option value="plates">每边挂片</option>
                  <option value="dumbbell">每只哑铃</option>
                  <option value="assisted">助力重量</option>
                  <option value="bar">空杆</option>
                  <option value="body">自重</option>
                </select>
              </div></details>
            </div>
            <p class="journal-history-meta" id="journal-value-origin" hidden></p>
            <div class="journal-weights">
              <div class="journal-field" id="journal-weight-field">
                <label for="journal-weight"><span id="journal-weight-label">重量（kg）</span></label>
                <div class="journal-plusminus">
                  <button type="button" aria-label="减轻重量" data-adjust="weight" data-direction="-1">@@icon:minus:action@@</button>
                  <input id="journal-weight" type="number" min="0" max="2000" step="0.01" inputmode="decimal" placeholder="—">
                  <button type="button" aria-label="增加重量" data-adjust="weight" data-direction="1">@@icon:plus:action@@</button>
                </div>
              </div>
              <div class="journal-field">
                <label for="journal-reps"><span id="journal-reps-label">次数</span></label>
                <div class="journal-plusminus">
                  <button type="button" aria-label="减少次数" data-adjust="reps" data-direction="-1">@@icon:minus:action@@</button>
                  <input id="journal-reps" type="number" min="1" max="999" step="1" inputmode="numeric" placeholder="—">
                  <button type="button" aria-label="增加次数" data-adjust="reps" data-direction="1">@@icon:plus:action@@</button>
                </div>
              </div>
            </div>
            <details id="journal-machine-settings" class="journal-machine-settings" hidden><summary id="journal-machine-summary">器械设置</summary><div class="easy-settings-grid"><label>座椅<input id="journal-seat" maxlength="32" placeholder="档位或位置"></label><label>靠背 / 其他<input id="journal-backrest" maxlength="64" placeholder="靠背、握距等"></label><label id="journal-weight-step-row">重量步长（kg）<input id="journal-weight-step" type="number" inputmode="decimal" min="0.01" max="100" step="any" placeholder="按实际器械填写"><small class="journal-history-meta">留空使用通用加减值</small></label><button id="journal-save-machine" type="button" class="journal-quiet">保存设置</button><span class="journal-history-meta" id="journal-machine-feedback" role="status">本机记忆 · 按人员及器械区分</span></div></details>
            <button type="button" class="journal-quiet journal-repeat-set" id="journal-repeat-set" hidden>沿用上一组</button>
            <div id="journal-actions-slot">
              <div id="journal-entry-dock" class="journal-entry-dock" hidden>
                 <div class="journal-dock-meta">
                <p class="journal-record-context" id="journal-record-context"></p>
                </div>
                <div class="journal-actions journal-entry-actions">
                  <button class="journal-primary" id="journal-save-set" type="submit" form="journal-set-form">记录第 1 组</button>
                  <button class="journal-quiet" id="journal-cancel-edit" type="button" hidden>取消编辑</button>
                </div>
                <div class="journal-save-feedback">
                  <p class="journal-feedback" id="journal-feedback" role="status" aria-live="polite"></p>
                  <button class="journal-quiet" id="journal-undo" type="button" hidden>撤销上一组</button>
                </div>
              </div>
            </div>
            
          </form>
          <section id="journal-completed" class="journal-completed" aria-label="这个动作已完成的组" hidden></section>
        </section>
        <div id="journal-empty-log" class="journal-empty">
          <p id="journal-empty-text">选择动作后开始记录。</p>
          <button type="button" class="journal-primary" id="journal-empty-add" hidden>添加训练人</button>
        </div>
      </section>
      <section id="journal-data-panel" class="journal-data" aria-label="数据" hidden>
        <section id="journal-data-sync" class="ep-data-sync" aria-label="数据同步状态">
          <p id="journal-data-sync-text" class="ep-status-line" role="status" aria-live="polite"></p>
          <div class="journal-sync-actions">
            <button type="button" class="journal-quiet" id="journal-data-sync-retry" hidden>重试</button>
            <button type="button" class="journal-quiet" id="journal-data-sync-detail" hidden>查看详情</button>
          </div>
        </section>
        <section id="journal-data-confirm" class="ep-data-confirm" aria-label="账户数据核对" hidden>
          <h3 class="ep-data-confirm-title">核对一下你的云端数据</h3>
          <dl id="journal-data-confirm-rows" class="ep-data-confirm-rows"></dl>
          <div class="journal-sync-actions"><button type="button" class="journal-quiet" id="journal-data-confirm-ok">知道了</button></div>
        </section>
        <div id="journal-data-overview" class="easy-week-grid" aria-label="训练概览"></div>
        <p id="journal-data-empty" class="ep-status-line" hidden></p>
        <section id="journal-health-summary" class="ep-data-section" aria-label="今日健康摘要"></section>
        <section id="journal-data-progress" class="ep-data-section" aria-label="近期进步"></section>
        <section class="ep-data-section" id="ep-body-summary"><div class="ep-body-summary-head"><button type="button" class="ep-data-heading" id="ep-body-open">身体数据<span class="ep-row-chevron">@@icon:chevron-right:detail@@</span></button><button type="button" class="journal-quiet" id="ep-body-record" aria-label="记录身体数据" aria-haspopup="dialog" hidden>@@icon:plus:detail@@ 记录</button></div><div id="ep-body-metrics" class="ep-data-metrics"></div><canvas id="ep-body-trend" role="img" aria-label="近期体重趋势" hidden></canvas><p id="ep-body-trend-note" class="journal-history-meta" hidden></p><p id="ep-body-source" class="journal-history-meta"></p><div id="ep-body-health-metrics" class="ep-data-metrics" hidden></div></section>
        <dialog id="measure-quick" class="ep-choice-dialog measure-quick" aria-labelledby="measure-quick-title">
          <div class="ep-dialog-head"><h2 id="measure-quick-title">记录身体数据</h2><button id="measure-quick-close" type="button" class="ep-icon-button" aria-label="关闭身体数据录入" autofocus>@@icon:x:action@@</button></div>
          <p class="journal-history-meta" id="measure-quick-person"></p>
        </dialog>
        <button type="button" class="journal-open-history" id="journal-open-history"><span><strong>训练历史</strong><small>按日期查看训练日历和每组记录</small></span><span aria-hidden="true">›</span></button>
        <details class="easy-week" id="journal-week-report"><summary>训练统计</summary><div class="easy-report-filters"><label for="journal-report-range">时间范围</label><select id="journal-report-range"><option value="week">本周</option><option value="previous">上周</option><option value="30">近30天</option><option value="90">近90天</option><option value="all">全部</option><option value="custom">自选日期</option></select><div id="journal-report-custom" hidden><label>开始<input type="date" id="journal-report-start"></label><label>结束<input type="date" id="journal-report-end"></label></div></div><div id="journal-week-report-content"></div></details>
        <button type="button" class="journal-open-history" id="journal-open-health"><span><strong>营养与健康记录</strong><small>饮食、饮水、睡眠与每日营养</small></span><span aria-hidden="true">›</span></button>
        <details id="journal-health-insights"><summary>健康数据</summary><div id="health-data-date-row" class="health-date-line"><label for="health-data-date">补录日期</label><input type="date" id="health-data-date"><button id="health-data-today" class="journal-quiet" type="button">今天</button></div><p id="health-data-feedback" class="journal-history-meta" role="status"></p></details>
      </section>
      <section id="journal-history-panel" class="journal-card journal-history" aria-labelledby="journal-history-heading" hidden>
        <div class="journal-history-topbar"><button type="button" class="journal-quiet" id="journal-back-data">‹ 返回数据</button><h2 id="journal-history-heading">训练历史</h2></div>
        <h3 class="ep-data-history-heading">训练日历</h3><details class="journal-calendar-wrap" id="journal-calendar-wrap"><summary>训练日历</summary><section class="journal-calendar" aria-label="训练月历">
          <div class="journal-calendar-head">
            <button class="journal-quiet" id="journal-calendar-prev" type="button" aria-label="上个月">@@icon:chevron-left:action@@</button>
            <div class="journal-calendar-selects">
              <select id="journal-calendar-year" aria-label="训练年份"></select>
              <select id="journal-calendar-month" aria-label="训练月份"></select>
            </div>
            <button class="journal-quiet" id="journal-calendar-next" type="button" aria-label="下个月">@@icon:chevron-right:action@@</button>
          </div>
          <div id="journal-calendar-days" class="journal-calendar-days" role="group" aria-label="按日查看训练记录"></div>
          <p class="journal-calendar-legend"><span>● 力量训练</span><span class="legend-sport">◆ 其他运动</span></p>
        </section></details>
        <div class="journal-card-head journal-history-day">
          <p class="journal-history-meta" id="journal-summary" aria-live="polite"></p>
          <div class="journal-actions">
            <button class="journal-quiet journal-step" id="journal-history-prev" type="button" aria-label="上一次训练日">@@icon:chevron-left:action@@</button>
            <button class="journal-quiet journal-step" id="journal-history-next" type="button" aria-label="下一次训练日">@@icon:chevron-right:action@@</button>
            <button class="journal-quiet" id="journal-backfill" type="button" aria-label="补记这一天">@@icon:plus:detail@@记录</button>
          </div>
        </div>
        <div class="journal-history-filters">
          <select id="journal-history-movement" aria-label="按动作筛选历史" hidden></select>
        </div>
        <div id="journal-history"></div>
        <details class="journal-export-panel"><summary>更多操作</summary><div class="journal-actions journal-export">
          <button class="journal-quiet" type="button" id="journal-copy-day">复制当天记录</button>
          <button class="journal-quiet" type="button" id="journal-export-day">导出当天 CSV</button>
          <button class="journal-quiet" type="button" id="journal-export-all">导出此人全部日期 CSV</button>
        </div></details>
        <p class="journal-feedback" role="status" id="journal-export-feedback" aria-live="polite"></p>
        <div class="journal-field" id="journal-copy-fallback" hidden>
          <label for="journal-copy-text">可手动复制当天记录</label>
          <textarea id="journal-copy-text" rows="5" readonly></textarea>
        </div>
      </section>
      <section id="journal-plan-panel" aria-labelledby="plan-day-title" hidden></section>
      <section id="journal-measurements" aria-labelledby="journal-measurements-title" hidden></section>
      <section id="journal-health" aria-labelledby="journal-health-title" hidden></section>
      <dialog class="journal-picker journal-trend" id="journal-trend" aria-labelledby="journal-trend-title">
        <div class="journal-picker-head">
          <h2 id="journal-trend-title"></h2>
          <button class="journal-quiet" id="journal-close-trend" type="button">关闭</button>
        </div>
        <div id="journal-trend-content" class="journal-trend-content"></div>
      </dialog>
      <dialog class="journal-picker" id="journal-picker" aria-labelledby="journal-picker-heading">
        <div class="journal-picker-head">
          <h2 id="journal-picker-heading">选择动作</h2>
          <button class="journal-quiet" id="journal-close-picker" type="button" aria-label="关闭动作列表">关闭</button>
        </div>
        <button class="journal-quiet" id="journal-open-sport" type="button">@@icon:plus:detail@@其它运动</button>
        <input id="journal-movement-search" type="search" placeholder="搜索动作或器械" aria-label="搜索动作或器械">
        <div class="journal-picker-list" id="journal-picker-list"></div>
        <div class="journal-picker-footer">
          <button class="journal-quiet" id="journal-add-movement" type="button" aria-expanded="false" aria-controls="journal-movement-form">@@icon:plus:detail@@自定义动作</button>
          <form class="journal-inline-form" id="journal-movement-form" hidden>
            <label for="journal-movement-name">动作名称</label>
            <input type="text" id="journal-movement-name" maxlength="48" placeholder="例如上斜哑铃卧推" required>
            <button class="journal-quiet" type="submit" id="journal-save-movement">使用此动作</button>
            <p class="journal-feedback" id="journal-movement-feedback" role="status"></p>
          </form>
        </div>
      </dialog>
      <dialog class="journal-picker" id="journal-venue-gear" aria-labelledby="journal-venue-gear-title">
        <div class="journal-picker-head"><h2 id="journal-venue-gear-title">选择器械</h2><button class="journal-quiet" id="journal-venue-gear-close" type="button">关闭</button></div>
        <div class="journal-picker-list" id="journal-venue-gear-list"></div>
        <form class="journal-inline-form" id="journal-venue-gear-form"><label for="journal-venue-gear-name">新器械名称</label><input id="journal-venue-gear-name" maxlength="32" required placeholder="例如：靠窗推胸机"><button type="submit" class="journal-quiet">添加并使用</button><p id="journal-venue-gear-feedback" role="status" class="journal-feedback"></p></form>
      </dialog>
      <dialog class="journal-picker journal-correction" id="journal-correction" aria-labelledby="journal-correction-title">
        <div class="journal-picker-head">
          <h2 id="journal-correction-title">更正记录</h2>
          <button class="journal-quiet" id="journal-close-correction" type="button">关闭</button>
        </div>
        <p class="journal-history-meta" id="journal-correction-original"></p>
        <form class="journal-form" id="journal-correction-form">
          <div class="journal-field">
            <label for="journal-correction-profile">训练人</label>
            <select id="journal-correction-profile" required></select>
          </div>
          <div class="journal-field">
            <label for="journal-correction-date">训练日期</label>
            <input type="date" id="journal-correction-date" required>
          </div>
          <div class="journal-field">
            <label for="journal-correction-move">动作</label>
            <select id="journal-correction-move" required></select>
          </div>
          <div class="journal-field">
            <label for="journal-correction-point">器材点位</label>
            <select id="journal-correction-point"></select>
          </div>
          <div class="journal-field" id="journal-correction-handling-row" hidden>
            <label for="journal-correction-handling">怎么处理原有组数和重量</label>
            <select id="journal-correction-handling" aria-describedby="journal-correction-handling-note">
              <option value="keep">保留原组数据</option>
              <option value="reweigh">保留组数和次数，重量待补</option>
            </select>
            <p class="journal-history-meta" id="journal-correction-handling-note"></p>
          </div>
          <button class="journal-primary" id="journal-save-correction" type="submit">保存更正</button>
          <p class="journal-feedback" id="journal-correction-feedback" role="status" aria-live="polite"></p>
        </form>
      </dialog>
      <footer class="journal-person-dock" id="journal-person-dock" aria-label="训练人">
        <div id="journal-profile" class="journal-profile-choices" role="group" aria-label="选择训练人"></div>
        <button class="journal-quiet journal-people-manage" type="button" id="journal-manage-profiles" aria-label="添加或管理训练人" aria-haspopup="dialog">@@icon:plus:detail@@<span>管理</span></button>
      </footer> `;

    const scroll = node('div', 'journal-scroll');
    scroll.id = 'journal-scroll';
    scroll.append(...element.childNodes);
    element.append(scroll);
    const recoveryPanel=document.getElementById('easy-recovery-dialog');
    if(recoveryPanel)scroll.append(recoveryPanel);
    // Backfill context is fixed above the content scroll owner, not inside it.
    element.insertBefore(scroll.querySelector('#journal-backfill-warning'),scroll);

    const get = name => element.querySelector('#journal-' + name) ?? document.getElementById('journal-'+name);
    const controls = Object.fromEntries([
      'profile', 'mode', 'weight', 'reps', 'last', 'history', 'feedback',
      'save-set', 'entry-heading', 'cancel-edit', 'set-form', 'profile-form', 'profile-name',
      'movement-form', 'movement-name', 'add-movement',
      'summary', 'active-count', 'weight-field', 'weight-label', 'copy-day', 'export-day',
      'export-all', 'export-feedback', 'copy-fallback', 'copy-text',
      'log', 'entry', 'empty-log', 'edit-label', 'completed', 'undo',
      'history-panel', 'open-picker', 'picker', 'picker-list', 'movement-search',
      'source-label', 'value-origin', 'reps-label',
      'history-movement', 'correction', 'correction-form', 'correction-profile', 'correction-date',
      'correction-move', 'correction-point', 'correction-handling', 'correction-feedback',
      'sync-status', 'sync-now',
    ].map(name => [name, get(name)]));
    const dock = get('entry-dock');
    const personDock = get('person-dock');
    const app=document.querySelector('.app');
    app.append(document.querySelector('.view-switch'),personDock);
    const avatar=document.getElementById('easy-person-avatar');
    const peopleDialog=document.createElement('dialog');
    peopleDialog.className='journal-picker easy-person-picker';
    peopleDialog.id='journal-person-switcher';
    peopleDialog.setAttribute('aria-label','切换训练人');
    peopleDialog.innerHTML='<div class="journal-picker-head"><h2>切换训练人</h2><button type="button" class="ep-icon-button" data-close-people aria-label="关闭">@@icon:x:action@@</button></div><div id="journal-person-list" class="easy-person-list"></div><button type="button" class="ep-person-manage" data-manage-people><span>管理训练人</span>@@icon:chevron-right:action@@</button>';
    document.body.append(peopleDialog);
    let residentIds=[],recentPeople=[];try{const saved=readConvenience()['recent-people'];if(Array.isArray(saved))recentPeople=saved.filter(v=>typeof v==='string').slice(0,30);}catch{}
    // One account is one person: account mode never offers switching or managing other profiles.
    function refreshAccountPeopleGate(){
      const locked=accountActive();
      for(const id of ['journal-manage-profiles','easy-settings-people-open','easy-settings-people-manage']){const target=document.getElementById(id);if(target)target.hidden=locked;}
    }
    window.addEventListener('easy-account-access-change',refreshAccountPeopleGate);
    refreshAccountPeopleGate();
    function showPeople(){if(accountActive()||savingSet||savingSport||pendingCount)return;renderPeopleList();if(!peopleDialog.open)peopleDialog.showModal();}
    function renderPeopleList(){
      const list=get('person-list');list.replaceChildren();
      const profiles=activeProfiles();
      for(const p of profiles){
        const button=document.createElement('button');
        button.type='button';button.className='ep-person-row';button.dataset.choosePerson=p.id;
        button.setAttribute('aria-pressed',String(p.id===profileId));
        const identity=node('span','ep-person-identity');
        identity.append(node('span','ep-profile-avatar',Array.from(p.name.trim())[0]||'我'),node('span','ep-person-name',p.name));
        button.append(identity);
        // A single check mark marks the current person; no large highlighted row.
        if(p.id===profileId)button.append(window.EasyIcons.node('check','action'));
        list.append(button);
      }
    }
    peopleDialog.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;if(b.hasAttribute('data-close-people'))peopleDialog.close();else if(b.hasAttribute('data-manage-people')){peopleDialog.close();get('manage-profiles').click();}else if(b.dataset.choosePerson&&(b.dataset.choosePerson===profileId||switchTrainingPerson(b.dataset.choosePerson)))peopleDialog.close();});
    // One interaction for the trainee entry: the avatar always opens the same list.
    avatar.addEventListener('click',()=>{if(savingSet||savingSport||pendingCount)return;showPeople();});
    document.body.append(get('profile-manager'));
    // One sync implementation, owned by the settings "数据与同步" page.
    document.getElementById('easy-settings-sync-host')?.append(get('sync'));
    document.getElementById('easy-settings-people-open')?.addEventListener('click',showPeople);
    const compact = window.matchMedia('(max-width: 41.99rem)');

    function placeRecordActions() {
      const destination = compact.matches ? element : get('actions-slot');
      if (dock.parentElement !== destination) {
        if (destination === element) element.append(dock);
        else destination.append(dock);
      }
      window.EasyViewport.schedule();
    }

    placeRecordActions();
    compact.addEventListener('change', placeRecordActions);
    controls['save-set'].addEventListener('pointerdown',e=>{if(document.activeElement?.matches('input,textarea')&&personDock.classList.contains('keyboard-active'))e.preventDefault();});

    // The ids this verified account may own: its preserved legacy alias and its own
    // account id. The server accepts no other profileId for this account.
    const accountOwnedIds = () => {
      if (!accountActive()) return [];
      const access = window.EasyAccountAccess?.current?.();
      return [access?.profileId, access?.owner].filter(id => typeof id === 'string' && id);
    };
    // In account mode the account's own person is always selectable: an archived
    // flag must never hide the records the account actually holds.
    const activeProfiles = (source = data) => {
      const owned = accountOwnedIds();
      return source.profiles.filter(profile => profile.id !== self.id && (!profile.archived || owned.includes(profile.id)));
    };
    const person = () => data.profiles.find(profile => profile.id === profileId);
    const canRecord = () => Boolean(storageReadable&&person() && !viewingArchived && activeProfiles().some(profile => profile.id === profileId));
    const updateDock = () => { dock.hidden = pane !== 'log' || controls.entry.hidden; };
    const personSports = () => data.sports.filter(sport => sport.profileId === profileId);
    const sportsForDate = date => personSports().filter(sport => sport.day === date);
    const todaySports = () => sportsForDate(journalDate);
    const historySports = () => sportsForDate(historyDate);
    function customDaysFor(id,source=data) {
      const days = {};
      for (const plan of source.plans) {
        if (plan.profileId !== id) continue;
        if (!GymRecordCore.isPlanVersion(plan) && plan.entryType !== 'planDay' && plan.days) Object.assign(days, plan.days);
      }
      for (const plan of source.plans) {
        if (plan.profileId !== id) continue;
        if ((plan.entryType === 'planDay' || plan.weekday != null) && plan.dayPlan) {
          days[String(plan.weekday)] = plan.dayPlan;
        }
      }
      return Object.keys(days).length ? days : null;
    }
    // Dated revisions are separate ordinary plan items, not one ever-growing profile payload.
    function planProfile(id,source=data){
      const actor=source.profiles.find(p=>p.id===id);if(!actor)return null;
      const versions=new Map((Array.isArray(actor.planVersions)?actor.planVersions:[]).map(v=>[v.from,v]));
      for(const p of source.plans)if(p.profileId===id&&GymRecordCore.isPlanVersion(p))versions.set(p.version.from,p.version);
      return {...actor,planVersions:[...versions.values()]};
    }
    function savePlanTransition(source,id,before,after,today){
      const actor=planProfile(id,source),changed=[];
      if(!GymPlans.recordPlanTransition(actor,before,after,today))return changed;
      const byId=new Map(source.plans.filter(p=>p.profileId===id&&GymRecordCore.isPlanVersion(p)).map(p=>[p.id,p]));
      for(const version of actor.planVersions){
        const key='plan:'+id+':revision:'+version.from,prev=byId.get(key);
        if(prev&&JSON.stringify(prev.version)===JSON.stringify(version))continue;
        const item={...prev,entryType:'planVersion',id:key,profileId:id,version,updatedAt:newId()};
        source.plans=source.plans.filter(p=>planItemId(p)!==key);source.plans.push(item);changed.push(item);
      }
      return changed;
    }
    const sportText = sport => {
      const parts = [sport.sportName];
      if (sport.durationMinutes != null) parts.push(`${sport.durationMinutes} 分钟`);
      if (sport.intensity && sportIntensityLabels[sport.intensity]) parts.push(sportIntensityLabels[sport.intensity]);
      if (sport.note) parts.push(sport.note);
      return parts.join(' · ');
    };
    const mirrorMeasurements = (source, changed = true) => { try{if(localStorage.getItem(scoped(measurementsMigratedKey))&&(changed||localStorage.getItem(scoped(measurementsKey))===null))localStorage.setItem(scoped(measurementsKey),JSON.stringify(source.bodyStats));}catch{window.dispatchEvent(new Event('easy-storage-warning'));} };
    const bodyKeys = ['weight', 'bodyFat','skeletalMuscle', 'chest', 'waist', 'hips'];
    const sameBodyValues = (first, second) => bodyKeys.every(key => (first?.[key] ?? null) === (second?.[key] ?? null));

    async function saveBodyEntry(targetProfileId, targetDay, values, expected) {
      const targetFeedback = document.getElementById('measure-feedback') ?? controls.feedback;
      const epoch = window.EasyAccountScope?.epoch;
      let ops=[];
      return persist(next => {
        ops=[];
        if (person()?.id !== targetProfileId || window.EasyAccountScope?.epoch !== epoch)
          throw new JournalError('训练人或账户已切换，请核对后重试。');
        if (!activeProfiles(next).some(p => p.id === targetProfileId)) throw new JournalError('训练人已归档，请核对后重试。');
        const index = next.bodyStats.findIndex(item => item.profileId === targetProfileId && item.day === targetDay);
        const current = index >= 0 ? next.bodyStats[index] : null;
        if (!sameBodyValues(current, expected)) {
          throw new JournalError('当天记录已在其他设备或标签页更改，请重新选择日期后再保存。');
        }
        if (index >= 0 && !values) pushTrash(next, { body: current });
        if (index >= 0) next.bodyStats.splice(index, 1);
        if (values) {
          const entry={
            ...current,
            entryType: 'body',
            id: `body:${targetProfileId}:${targetDay}`,
            profileId: targetProfileId,
            day: targetDay,
            ...values,
            updatedAt: newId(),
          };
          next.bodyStats.push(entry);
          ops=[GymRecordCore.bodyOperation(entry)];
        } else if (index >= 0) {
          ops=[GymRecordCore.bodyOperation({profileId:targetProfileId,day:targetDay},true)];
        }
      }, targetFeedback, ()=>ops);
    }

    async function saveCustomDay(targetProfileId, weekday, dayPlan, targetFeedback = controls.feedback, expected) {
      let ops=[];
      return persist(next => {
        ops=[];
        if (!activeProfiles(next).some(profile => profile.id === targetProfileId)) {
          throw new JournalError('先选择训练人。');
        }
        if(expected!==undefined&&JSON.stringify(customDaysFor(targetProfileId,next)?.[weekday]??null)!==expected)throw new JournalError('当天计划已更新，请重新打开编辑。');
        const actor=next.profiles.find(p=>p.id===targetProfileId),before=GymPlans.getWeekPlan(actor,customDaysFor(targetProfileId,next)).days;
        const itemId = `plan:${targetProfileId}:${weekday}`;
        const legacy=next.plans.some(plan=>plan.profileId===targetProfileId&&plan.entryType!=='planDay'&&plan.days?.[weekday]);
        // A normal per-day template overrides an older bundled plan without touching other weekdays.
        const chosen=dayPlan??(legacy?GymPlans.getDayPlan(next.profiles.find(p=>p.id===targetProfileId),null,weekday):null);
        const hadItem=next.plans.some(plan=>planItemId(plan)===itemId);
        next.plans = next.plans.filter(plan => planItemId(plan) !== itemId);
        if (chosen) {
          const item={
            entryType: 'planDay',
            id: itemId,
            profileId: targetProfileId,
            weekday: Number(weekday),
            dayPlan:chosen,
            updatedAt: newId(),
          };
          next.plans.push(item);
          ops.push({kind:'activity',item_id:itemId,deleted:false,payload:item});
        } else if (hadItem) {
          ops.push({kind:'activity',item_id:itemId,deleted:true});
        }
        for(const vItem of savePlanTransition(next,targetProfileId,before,GymPlans.getWeekPlan(actor,customDaysFor(targetProfileId,next)).days,localDate())){
          ops.push({kind:'activity',item_id:planItemId(vItem),deleted:false,payload:{...vItem,entryType:GymRecordCore.planEntryType(vItem)}});
        }
      }, targetFeedback, ()=>ops);
    }

    async function resetCustomPlan(targetProfileId,expected,targetFeedback = controls.feedback) {
      let ops=[];
      return persist(next => {
        ops=[];
        if (!activeProfiles(next).some(profile => profile.id === targetProfileId)) {
          throw new JournalError('先选择训练人。');
        }
        if(expected!==undefined&&JSON.stringify(customDaysFor(targetProfileId,next))!==expected)throw new JournalError('周计划已更新，请核对后再恢复。');
        const actor=next.profiles.find(p=>p.id===targetProfileId),before=GymPlans.getWeekPlan(actor,customDaysFor(targetProfileId,next)).days;
        const removed=new Set();
        for(const plan of next.plans){
          if(plan.profileId===targetProfileId&&!GymRecordCore.isPlanVersion(plan)){
            const id=planItemId(plan);
            if(!removed.has(id)){removed.add(id);ops.push({kind:'activity',item_id:id,deleted:true});}
          }
        }
        next.plans = next.plans.filter(plan => plan.profileId !== targetProfileId||GymRecordCore.isPlanVersion(plan));
        for(const vItem of savePlanTransition(next,targetProfileId,before,GymPlans.getWeekPlan(actor,customDaysFor(targetProfileId,next)).days,localDate())){
          ops.push({kind:'activity',item_id:planItemId(vItem),deleted:false,payload:{...vItem,entryType:GymRecordCore.planEntryType(vItem)}});
        }
      }, targetFeedback, ()=>ops);
    }

    // Daily and weekly views consume exactly the same raw/valid record projection.
    function progressFor(targetProfileId,date){
      const sets=indexedTraining().days.get(JSON.stringify([targetProfileId,date]))??emptyList;
      const sports=data.sports.filter(s=>s.profileId===targetProfileId&&s.day===date);
      const bodyLogged=data.bodyStats.some(b=>b.profileId===targetProfileId&&b.day===date);
      return GymRecordCore.trainingProgress(sets,sports,bodyLogged,mode=>Boolean(weightTypes[mode]?.field),id=>aliases.get(id)??id);
    }


    // Health v2: local-only, independent of training sync.
/* @ep-include:src/journal/nutrition.js */

    const measurements = GymMeasurements.mount({
      element: get('measurements'),
      person,
      canRecord,
      localDate,
      dateLabel,
      drawChart: drawTrend,
      readAll: () => data.bodyStats,
      writeEntry: saveBodyEntry,
    });
    get('data-panel').querySelector('#ep-body-open').addEventListener('click',()=>{showPane('measurements');measurements.openPreferred();measurements.render();});
    get('data-panel').querySelector('#ep-body-record').addEventListener('click',measurements.openQuick);
    const plans = GymPlans.mount({
      element: get('plan-panel'),
      person,
      canRecord,
      localDate,
      dateLabel,
      allMovements: () => [...presets, ...data.movements, ...items.filter(item => !aliases.has(item.id))],
      readCustomDays: customDaysFor,
      readPlanProfile: id=>planProfile(id),
      saveCustomDay,
      resetCustomPlan,
      canonicalMove: id=>aliases.get(id)??id,
      readProgress:(id,date)=>progressFor(id,date),
      onApplyToday({actorId,today,sourceDate,day}) {
        if(isSaving()||!canRecord()||profileId!==actorId||today!==localDate()||!GymRecordCore.validDate(sourceDate)||!day||!Array.isArray(day.moves))return;
        if(!writeConvenience(dailyPlanKey(actorId,today),{sourceDate,day:JSON.parse(JSON.stringify(day))})){
          feedback('课表没存上，检查一下存储。',true);return;
        }
        showPane('log');journalDate=today;backfillMode=false;recordReturn=null;movementId='';sourceId='';resetChoice();
      },
    });
    // Rebuild indexes only when the authoritative in-memory snapshot changes.
    let indexedSets=null,setIndex=null,indexedMoves=null,moveIndex=null;
    const emptyList=Object.freeze([]);
    function indexedTraining(){
      if(indexedSets!==data.sets){
        const people=new Map(),days=new Map(),moves=new Map();
        const push=(map,k,v)=>{let a=map.get(k);if(!a){a=[];map.set(k,a);}a.push(v);};
        for(const set of data.sets){push(people,set.profileId,set);push(days,JSON.stringify([set.profileId,set.day]),set);push(moves,JSON.stringify([set.profileId,set.movementId]),set);}
        setIndex={people,days,moves};indexedSets=data.sets;
      }
      return setIndex;
    }
    const personSets = () => indexedTraining().people.get(profileId)??emptyList;
    const personEntries = personSets;
    const setsForDate = date => indexedTraining().days.get(JSON.stringify([profileId,date]))??emptyList;
    const todaySets = () => setsForDate(journalDate);
    const historySets = () => setsForDate(historyDate);
    const activeSets = () => todaySets().filter(set => set.movementId === movementId);
    const movement = id => {
      if(indexedMoves!==data.movements){moveIndex=new Map();for(const item of [...presets,...items,...data.movements])if(!moveIndex.has(item.id))moveIndex.set(item.id,item);indexedMoves=data.movements;}
      return moveIndex.get(aliases.get(id)??id);
    };
    const movementName = set => movement(set.movementId)?.name ?? set.movementName;
    const pointIdOf = entry => entry.equipmentId
      ?? (entry.movementId.startsWith('equipment:') ? entry.movementId.slice('equipment:'.length) : '');
    const pointOf = entry => points.get(pointIdOf(entry))??externalPoint(pointIdOf(entry));
    const priorSets = () => (indexedTraining().moves.get(JSON.stringify([profileId,movementId]))??emptyList).filter(set=>set.day<journalDate);
    const samePoint = set => pointIdOf(set) === sourceId && GymRecordCore.venueEquipment(sourceId)?.known!==false;
    const comparable = set => samePoint(set) && set.mode === controls.mode.value && Boolean(set.perSide) === Boolean(movement(movementId)?.perSide);
    function lastDaySets(sets) {
      const lastDay = sets.reduce((latest, set) => set.day > latest ? set.day : latest, '');
      return sets.filter(set => set.day === lastDay);
    }

    const matchesDayMove = (entry, target) => entry.day === target.day
      && entry.profileId === target.profileId && entry.movementId === target.movementId;

    function feedback(message, error = false, target = controls.feedback) {
      if(target.textContent!==message)target.textContent = message;
      target.dataset.state = message ? (error ? 'error' : 'success') : '';
    }

    function refresh() {
      try {
        data = readData(aliases);storageReadable=true;
      } catch {
        storageReadable=false;feedback('无法读取本机训练记录。原始数据已保留，请备份后检查存储。', true);
      }
    }

    function persist(change, errorTarget = controls.feedback, exactOps = null) {
      const startedEpoch = window.EasyAccountScope?.epoch ?? 0;
      const scopeKey = scoped(storageKey);
      const stale = () => window.EasyAccountScope?.stale(startedEpoch);
      const run = async () => {
        if (stale()) return false;
        pendingCount++;
        controls['save-set'].disabled = true;
        let diffOps = [];
        const write = () => {
          if (stale()) throw new JournalError('账户已切换，本次保存已取消。');
          if (accountLocked()) throw new JournalError('请先登录账户后再记录。');
          const next = readData(aliases);
          const before = exactOps ? null : snapshotItems(next);
          change(next);
          diffOps = exactOps ? exactOps() : diffSnapshots(before, snapshotItems(next));
          // An account switch during this transaction must not write into the new scope.
          if (stale()) throw new JournalError('账户已切换，本次保存已取消。');
          commitLocal(next, diffOps);
          data = next;
          mirrorMeasurements(next, diffOps.some(op => op.kind === 'activity' && String(op.item_id).startsWith('body:')));
          try{updateSyncUi();}catch{window.dispatchEvent(new Event('easy-storage-warning'));}
        };
        try {
          if (navigator.locks?.request) await navigator.locks.request(scopeKey, write);
          else write();
          if (stale()) return false;
          if (diffOps.length) void syncNow();
          return true;
        } catch (error) {
          if (!stale()) feedback(error instanceof JournalError ? error.message : '未能保存。请检查浏览器存储设置后重试。', true, errorTarget);
          return false;
        } finally {
          pendingCount--;
          controls['save-set'].disabled = pendingCount > 0 || savingSet;
        }
      };
      const result = persistQueue.then(run, run);
      persistQueue = result.catch(() => false);
      return result;
    }

/* @ep-include:src/journal/profile-picker.js */
    // Use the existing equipment catalogue; never guess a location from a name.
    function planPointFor(id, preferredPoint = '', recordDay = journalDate, { fallbackFirst = false } = {}) {
      if (!id || venueId()) return null;
      const canonical = aliases.get(id) ?? id;
      const candidates = [...points.values()].filter(point =>
        (linkedMoves.get(point.id) ?? []).some(move => move.id === canonical));
      if (!candidates.length) return null;
      const allowed = new Set(candidates.map(point => point.id));
      if (allowed.has(preferredPoint)) return points.get(preferredPoint);
      const direct = typeof id === 'string' && id.startsWith('equipment:') ? id.slice('equipment:'.length) : '';
      if (allowed.has(direct)) return points.get(direct);
      const moveMode = movement(canonical)?.mode;
      const compatible = moveMode ? candidates.filter(point => !point.weightMode || point.weightMode === moveMode) : candidates;
      const pool = compatible.length ? compatible : candidates;
      const poolAllowed = new Set(pool.map(point => point.id));
      const latest = lastDaySets(personSets().filter(set =>
        set.day <= recordDay && (aliases.get(set.movementId) ?? set.movementId) === canonical &&
        poolAllowed.has(pointIdOf(set)))).at(-1)
        ?? lastDaySets(personSets().filter(set =>
          set.day <= recordDay && (aliases.get(set.movementId) ?? set.movementId) === canonical &&
          allowed.has(pointIdOf(set)))).at(-1);
      if (latest) return points.get(pointIdOf(latest));
      return pool.length===1||fallbackFirst?pool[0]:null;
    }

    function locatePlanMove(id, preferredPoint = '', recordDay = journalDate) {
      const point = planPointFor(id, preferredPoint, recordDay, { fallbackFirst: true });
      if (!point) return false;
      element.dispatchEvent(new CustomEvent('locate-equipment', {
        detail: { id: point.id, moveId: aliases.get(id) ?? id, day: recordDay === localDate() ? '' : recordDay }
      }));
      return true;
    }

    function revealEntry() {
      if (!compact.matches || controls.entry.hidden || element.hidden || pane !== 'log') return;
      requestAnimationFrame(() => {
        if (element.hidden || controls.entry.hidden || pane !== 'log') return;
        window.EasyViewport.reveal(controls.reps.closest('.journal-weights'),scroll);
      });
    }

    function chooseMovement(id, pointId) {
      if(savingSet||savingSport||pendingCount)return;
      if(!movementId&&!recordReturn)recordReturn={profileId,pane,scroll:scroll.scrollTop};movementId = aliases.get(id) ?? id;
      sourceId = sourceForVenue(movementId,pointId);
      if (controls.picker.open) controls.picker.close();
      resetChoice();
      controls['entry-heading'].focus({ preventScroll: true });
      revealEntry();
    }

/* @ep-include:src/journal/recording-input.js */
/* @ep-include:src/journal/history-calendar.js */
    function rowButton(label, attribute, id) {
      const button = node('button', 'journal-quiet', label);
      button.type = 'button';
      button.dataset[attribute] = id;
      return button;
    }

    function movementPoints(id) {
      const possible = new Map();
      for (const [pointId, moves] of linkedMoves) {
        if (moves.some(move => move.id === id)) possible.set(pointId, points.get(pointId));
      }
      const point = pointOf({ movementId: id });
      if (point) possible.set(point.id, point);
      return possible;
    }

    const machineStepKey=()=>JSON.stringify(['weight-step',sourceId,controls.mode.value]);
    function machineWeightStep(){const configured=points.get(sourceId)?.weightStep,saved=sourceId?readConvenience()[machineStepKey()]:null;return Number.isFinite(saved)&&saved>0?saved:Number.isFinite(configured)&&configured>0?configured:null;}
    function renderMachineSettings(){
      const panel=get('machine-settings'), key=setupKey();
      panel.hidden=!sourceId||!points.has(sourceId)||!canRecord();
      if(panel.hidden)return;
      const v=readConvenience()[key]||{},stepKey=machineStepKey();
      get('weight-step-row').hidden=!weightTypes[controls.mode.value]?.field;
      if(panel.dataset.stepKey!==stepKey){panel.dataset.stepKey=stepKey;get('weight-step').value=machineWeightStep()??'';}
      if(panel.dataset.key!==key){panel.dataset.key=key;panel.open=false;get('seat').value=v.seat||'';get('backrest').value=v.backrest||'';get('machine-feedback').textContent='';}
      get('machine-summary').textContent=[v.seat?'座椅 '+v.seat:'',v.backrest?'靠背 / 其他 '+v.backrest:''].filter(Boolean).join(' · ')||'器械设置';
    }
    get('save-machine').addEventListener('click',()=>{
      if(!canRecord()||!sourceId||get('machine-settings').dataset.key!==setupKey())return;
      const seat=get('seat').value.trim(),backrest=get('backrest').value.trim();
      const input=get('weight-step'),step=input.value===''?null:input.valueAsNumber;
      if(!get('weight-step-row').hidden&&step!==null&&(!Number.isFinite(step)||step<.01||step>100)){get('machine-feedback').textContent='请填写实际重量步长（0.01–100 kg）';return;}
      const ok=writeConvenience(setupKey(),seat||backrest?{seat,backrest}:null)&& (get('weight-step-row').hidden||writeConvenience(machineStepKey(),step));
      get('machine-feedback').textContent=ok?'设置已记在这台设备':'没存上，检查一下本机存储';
      if(ok)renderMachineSettings();
    });
    function renderSource() {
      const ext=externalPoint(sourceId);if(ext||venueId()&&!selectedSet){const b=controls['source-label'];b.hidden=false;b.disabled=Boolean(selectedSet);b.textContent=ext?.code||'选择器械';b.setAttribute('aria-label',b.textContent+(selectedSet?'':'，更换器械'));return;}
      const possible = movementPoints(movementId);
      const point = points.get(sourceId);
      if (point) possible.set(point.id, point);
      const latestAtPoint = lastDaySets(priorSets()).findLast(set => points.has(pointIdOf(set)));
      const recentPoint = latestAtPoint ? pointIdOf(latestAtPoint) : '';
      if (recentPoint) possible.set(recentPoint, points.get(recentPoint));
      controls['source-label'].hidden = selectedSet ? !point : !possible.size;
      controls['source-label'].textContent = point ? point.code : '选择器械';if(point&&!selectedSet)controls['source-label'].append(window.EasyIcons.node('arrow-left-right','detail'));
      controls['source-label'].disabled=Boolean(selectedSet);
      controls['source-label'].setAttribute('aria-label',point?`当前器材 ${point.code} ${point.name}，更换器材`:'在地图选择器械');
    }

    const sportFields=['sport-name','sport-duration','sport-intensity','sport-note'];
    function rememberSportDraft(){
      if(!sportContext||savingSport||get('sport-entry').hidden)return;
      const key=GymRecordCore.sportDraftKey(sportContext);
      const next=Object.fromEntries(sportFields.map(id=>[id,get(id).value]));
      const old=drafts.get(key);
      if(!old||sportFields.some(id=>next[id]!==old[id])){drafts.set(key,next);persistDrafts();}
    }
    function renderSportContext(){
      if(!sportContext)return;
      const historic=sportContext.mode==='backfill';
      get('sport-context').textContent=[person()?.name??'',historic?dateLabel(sportContext.day):'今天'].join(' · ');
      get('save-sport').textContent=historic?((sportContext.editingId?'修改 ':'补记到 ')+dateLabel(sportContext.day)+' · 保存'):(sportContext.editingId?'保存修改':'保存记录');
    }
    function openSportForm(prefillName = '', sportToEdit = null) {
      if(savingSet||savingSport||pendingCount)return;
      if (!canRecord() || savingSport) return;
      if(sportToEdit&&(sportToEdit.profileId!==profileId||sportToEdit.day!==journalDate))return;
      const ctx=GymRecordCore.sportContext(profileId,journalDate,backfillMode?'backfill':'normal',sportToEdit?'':String(prefillName||''),sportToEdit?.id??null,sportToEdit?.updatedAt??null);
      const error=GymRecordCore.sportContextError(ctx,profileId,journalDate,localDate());
      if(error){feedback(error,true);return;}
      editingSport = sportToEdit;
      sportContext = ctx;
      sportDeleteId = null;
      const box = get('sport-entry');
      box.hidden = false;
      get('sport-heading').textContent = sportToEdit ? '编辑其它运动' : '记录其它运动';
      renderSportContext();
      const defaults={'sport-name':sportToEdit?.sportName??prefillName??'','sport-duration':sportToEdit?.durationMinutes??'','sport-intensity':sportToEdit?.intensity??'','sport-note':sportToEdit?.note??''};
      const draft=drafts.get(GymRecordCore.sportDraftKey(ctx));
      for(const id of sportFields)get(id).value=typeof draft?.[id]==='string'?draft[id]:defaults[id];
      const sportMore=get('sport-more');if(sportMore)sportMore.open=Boolean(get('sport-intensity').value||get('sport-note').value);
      const nameValue=get('sport-name').value;
      get('cancel-sport-edit').hidden = !sportToEdit;
      feedback(draft?'已恢复未保存的其它运动输入':'', false, get('sport-feedback'));
      for (const chip of get('sport-presets').querySelectorAll('[data-sport-preset]')) {
        chip.setAttribute('aria-pressed', String(chip.dataset.sportPreset === nameValue));
      }
      controls['empty-log'].hidden = true;
      updateDock();
      element.dispatchEvent(new CustomEvent('journal-context'));
      // Preset chips are the normal entry path; don't open the keyboard uninvited.
    }

    function clearSportForm() {
      editingSport = null;
      sportContext = null;
      sportDeleteId = null;
      get('sport-entry').hidden = true;
      get('cancel-sport-edit').hidden = true;
      feedback('', false, get('sport-feedback'));
    }

    function closeSportForm() {
      if (savingSport) return;
      clearSportForm();
      renderLog();
      element.dispatchEvent(new CustomEvent('journal-context'));
    }

/* @ep-include:src/journal/daily-execution.js */
/* @ep-include:src/journal/history-report.js */
    function render() {
      const firstHistory = pane === 'history' && !profileId;
      if (ensureSelectedProfile()) {
        selectedSet = null;
        lastSaved = null;
        clearSportForm();
        if (firstHistory && profileId) {
          historyDate = latestHistoryDate();

          calendarMonth = historyDate.slice(0,7);
        }
        suggestSet();
        restoreDraft();
      }
      if (sportContext && (sportContext.profileId !== profileId || sportContext.day !== journalDate || !canRecord())) clearSportForm();
      renderOptions();
      if (pane === 'log') renderLog(); else updateDock();
      if (pane === 'data' || pane === 'history') renderHistory();
      if (pane === 'plan') plans.render();
      if (pane === 'measurements') measurements.render();
      measurements.syncOverview();
      if (pane === 'health') health.render();
      renderDataSyncState();
      element.dispatchEvent(new CustomEvent('journal-context'));
    }

    const viewPositions=new Map(),historyViews=new Map();
    let measurementOrigin=null;
    const positionKey=(id=profileId,p=pane)=>JSON.stringify([id,p]);
    function showPane(next) {
      if (pane === next || savingSet || savingSport || pendingCount) return;
      viewPositions.set(positionKey(),scroll.scrollTop);
      if(next==='measurements')measurementOrigin={profileId,pane,healthDate:health.captureDate(),scroll:scroll.scrollTop};
      else if(pane==='measurements')measurementOrigin=null;
      saveTrainingContext();
      if(pane==='log'){if(journalDate===localDate()&&profileId)writeConvenience(contextKey(),{active:false});journalDate=localDate();backfillMode=false;selectedSet=null;recordContext=null;recordReturn=null;movementId='';sourceId='';residentIds=[];clearSportForm();}
      get('backfill-warning').hidden=true;
      pane = next;
      element.dataset.pane=pane;
      for (const [key, panel] of [['log', 'log'], ['plan', 'plan-panel'], ['data', 'data-panel'], ['history', 'history-panel'], ['measurements', 'measurements'], ['health', 'health'], ['recovery', 'recovery-dialog']]) {
        const target=panel==='recovery-dialog'?document.getElementById('easy-recovery-dialog'):get(panel);
        if(target)target.hidden=pane!==key;
      }
      updateDock();
      const key=positionKey(),pos=viewPositions.get(key)||0;requestAnimationFrame(()=>{if(positionKey()===key)scroll.scrollTop=pos;});
      // Every explicit entry into nutrition starts on today. Historical
      // nutrition remains available via its own date picker and scoped drafts.
      if(next==='health')health.render({resetDate:true});
      element.dispatchEvent(new CustomEvent('journal-pane'));
    }

    function stopEditing() {
      selectedSet = null;
      updateSaveLabel();
      controls['cancel-edit'].hidden = true;
    }

    function updateSaveLabel() {
      const name = person()?.name ?? '训练人';
      const date = journalDate === localDate() ? '今天' : dateLabel(journalDate);
      const point = points.get(sourceId)??externalPoint(sourceId);
      const label=[name,date,point?.code].filter(Boolean).join(' · ');get('record-context').textContent=label;
      const action = selectedSet ? '保存修改' : `记录第 ${activeSets().length + 1} 组`;
      const type=weightTypes[controls.mode.value],w=controls.weight.value,reps=controls.reps.value;
      const values=type&&reps!==''&&(!type.field||w!=='')?setText({movementId,mode:controls.mode.value,weight:type.field?Number(w):null,reps:Number(reps),perSide:Boolean(movement(movementId)?.perSide)}):'';
      controls['save-set'].textContent=backfillMode?(selectedSet?'保存修改':'补记到 '+dateLabel(journalDate)):action;
      controls['save-set'].setAttribute('aria-label',backfillMode?controls['save-set'].textContent:`为${name} ${date} ${action}${values?' · '+values:''}`);
    }

    function resetChoice() {
      if (sportContext && (sportContext.profileId !== profileId || sportContext.day !== journalDate)) clearSportForm();
      deleteId = null;
      lastSaved = null;
      ensureSelectedProfile();
      stopEditing();
      restoreUndo();
      suggestSet();
      restoreDraft();
      saveTrainingContext();
      feedback('');
      feedback('', false, controls['export-feedback']);
      controls['copy-fallback'].hidden = true;
      render();
    }

    function changeDate(value, follow = !value) {
      if(savingSet||savingSport||pendingCount||value&&!GymRecordCore.validDate(value))return;
      if(pane==='history'){historyDate=value||localDate();calendarMonth=historyDate.slice(0,7);deleteId=null;sportDeleteId=null;renderHistory();return;}
      journalDate=value||localDate();backfillMode=!follow&&journalDate<localDate();
      if(!backfillMode)journalDate=localDate();



      resetChoice();
    }

    function updateToday() {
      const today = localDate();
      if (backfillMode || journalDate === today) return false;
      // Normal recording cannot silently turn into a past-date write.
      if (isSaving()) return false;
      // Crossing midnight is NOT explicit consent to backfill. Old drafts remain
      // in their original composite keys, recoverable by deliberately reopening that date.
      if(pane==='log'&&(movementId||sportContext)){journalDate=today;backfillMode=false;selectedSet=null;recordContext=null;recordReturn=null;movementId='';sourceId='';residentIds=[];clearSportForm();resetChoice();feedback('日期已跨天，已返回今天。昨日草稿仍保留，请从历史页主动补记。');return true;}
      journalDate = today;
      selectedSet=null;movementId='';sourceId='';
      resetChoice();
      return true;
    }

    function edit(set) {
      if(isSaving()||!canRecord()||set.profileId!==profileId||!GymRecordCore.validDate(set.day)||set.day>localDate())return;showPane('log');journalDate=set.day;backfillMode=set.day<localDate();selectedSet=set;
      movementId = set.movementId;
      sourceId = pointIdOf(set);
      deleteId = null;
      lastSaved = null;
      freezeRecordContext();
      populate(set);
      restoreDraft();
      render();
      controls['cancel-edit'].hidden = false;
      feedback('');
      window.EasyViewport.reveal(controls['entry-heading'],scroll);
      window.EasyViewport.focus(controls.weight.disabled ? controls.reps : controls.weight);
    }

    function toggleForm(form, button, field, show) {
      form.hidden = !show;
      button.setAttribute('aria-expanded', String(show));
      if (show) window.EasyViewport.focus(field);
    }

    function renderCorrectionPoints() {
      const id = controls['correction-move'].value;
      const select = controls['correction-point'];
      const isSameMovement = id === correction.original.movementId;
      const hasExternal=[...correction.pointIds].some(id=>GymRecordCore.venueEquipment(id));
      const possible = hasExternal?new Map():movementPoints(id);
      if (isSameMovement||hasExternal) {
        for (const pointId of correction.pointIds) {
          const point=points.get(pointId)??externalPoint(pointId);if(point)possible.set(pointId,point);
        }
      }
      select.replaceChildren();
      appendOption(select, '', '未标点位');
      if ((isSameMovement && correction.pointIds.size > 1)||hasExternal&&!isSameMovement) {
        appendOption(select, 'keep', '保留各组原点位');
      }
      for (const [pointId, point] of possible) appendOption(select, pointId, `${point.code} · ${point.name}`);
      if (isSameMovement) {
        select.value = correction.pointIds.size > 1 ? 'keep' : [...correction.pointIds][0] ?? '';
      } else {
        select.value = hasExternal?'keep':possible.size === 1 ? [...possible.keys()][0] : '';
      }
      renderCorrectionHandling();
    }

    function correctionHandling() {
      const id = controls['correction-move'].value;
      const pointId = controls['correction-point'].value;
      const item = movement(id);
      const movementChanged = id !== correction.original.movementId;
      const changed = movementChanged || (pointId !== 'keep' && correction.sets.some(set => pointIdOf(set) !== pointId));
      const expectedMode = item?.mode ?? points.get(pointId)?.weightMode;
      const perSide = Boolean(item?.perSide);
      const sameReps = !movementChanged || correction.sets.every(set => set.reps == null || (Boolean(set.perSide) === perSide && timedSet(set)===Boolean(item?.timed)));
      const sameWeight = correction.sets.every(set => expectedMode ? set.mode === expectedMode
        : !movementChanged || ['total', 'plates', 'bar'].includes(set.mode));
      return { changed, keep: !changed || (sameReps && sameWeight), reweigh: sameReps,
        mode: expectedMode ?? (movementChanged ? 'total' : correction.sets[0]?.mode) ?? 'total', perSide };
    }

    function renderCorrectionHandling() {
      if (!correction.sets.length) return;
      const handling = correctionHandling();
      const select = controls['correction-handling'];
      select.querySelector('[value="keep"]').disabled = !handling.keep;
      select.querySelector('[value="keep"]').textContent = handling.changed ? '已核对，保留原组数据' : '保留原组数据';
      select.querySelector('[value="reweigh"]').disabled = !handling.reweigh;
      select.querySelector('[value="reweigh"]').textContent = weightTypes[handling.mode].field
        ? '保留组数和次数，重量待补' : '保留组数和次数，按新动作记法';
      select.value = handling.keep ? 'keep' : handling.reweigh ? 'reweigh' : '';
      get('correction-handling-note').textContent = handling.changed
        ? '换动作或器材后，请核对重量记法。原组可存入更正备份。' : '';
    }

    function openCorrection(id) {
      const original = { day: historyDate, profileId, movementId: id };
      const entries = personEntries().filter(entry => matchesDayMove(entry, original));
      if (!entries.length) return;
      correction = {
        original,
        versions: new Map(entries.map(entry => [entry.id, entry.updatedAt])),
        pointIds: new Set(entries.map(pointIdOf)),
        sets: dayGroups(historySets()).get(id).sets,
      };
      const groups = correction.sets.length;
      get('correction-original').textContent = `${person().name} · ${dateLabel(historyDate)} · ${movementName(entries[0])} · ${groups} 组`;
      get('correction-handling-row').hidden = !groups;
      controls['correction-handling'].value = 'keep';
      controls['correction-profile'].replaceChildren();
      for (const profile of activeProfiles()) appendOption(controls['correction-profile'], profile.id, profile.name);
      controls['correction-profile'].value = canRecord() ? profileId : '';
      controls['correction-date'].max = localDate();
      controls['correction-date'].value = historyDate;
      controls['correction-move'].replaceChildren();
      for (const item of [...presets, ...data.movements, ...items.filter(item => !aliases.has(item.id))]) {
        appendOption(controls['correction-move'], item.id, item.code ? `${item.code} · ${item.name}` : item.name);
      }
      if (!movement(id)) appendOption(controls['correction-move'], id, movementName(entries[0]));
      controls['correction-move'].value = id;
      renderCorrectionPoints();
      feedback('', false, controls['correction-feedback']);
      controls.correction.showModal();
    }

    get('close-correction').addEventListener('click', () => controls.correction.close());
    controls.correction.addEventListener('close', () => { correction = null; });
    controls['correction-move'].addEventListener('change', renderCorrectionPoints);
    controls['correction-point'].addEventListener('change', renderCorrectionHandling);
    controls['correction-form'].addEventListener('submit', async event => {
      event.preventDefault();
      if (!correction) return;
      const { original, versions } = correction;
      const destination = {
        day: controls['correction-date'].value,
        profileId: controls['correction-profile'].value,
        movementId: controls['correction-move'].value,
      };
      const pointId = controls['correction-point'].value;
      const choice = correction.sets.length ? controls['correction-handling'].value : 'keep';
      const handling = correctionHandling();
      if (!destination.day || destination.day > localDate()) {
        feedback('训练日期不能晚于今天。', true, controls['correction-feedback']);
        return;
      }
      if (correction.sets.length && ((choice === 'keep' && !handling.keep) || (choice === 'reweigh' && !handling.reweigh) || !choice)) {
        feedback('请选择原组数据的处理方式。', true, controls['correction-feedback']);
        return;
      }
      const updatedAt = newId();
      const saveButton = get('save-correction');
      saveButton.disabled = true;
      let ops=[];
      const saved = await persist(next => {
        ops=[];
        if (!activeProfiles(next).some(profile => profile.id === destination.profileId)) {
          throw new JournalError('先选择训练人。');
        }
        const entries = next.sets.filter(entry => matchesDayMove(entry, original));
        if (entries.length !== versions.size || entries.some(entry => !versions.has(entry.id) || versions.get(entry.id) !== entry.updatedAt)) {
          throw new JournalError('原记录已变化，请关闭后重新打开。');
        }
        const name = movement(destination.movementId)?.name ?? entries[0].movementName;
        const backups = next.correctionBackups.filter(backup => matchesDayMove(backup, original));
        for (const backup of backups) {
          const prevId = backupItemId(backup);
          Object.assign(backup, destination);
          const nextId = backupItemId(backup);
          if (prevId !== nextId) ops.push({ kind: 'backup', item_id: prevId, deleted: true });
          ops.push({ kind: 'backup', item_id: nextId, deleted: false, payload: backup });
        }
        if (choice !== 'keep' && entries.length) {
          const created = { id: newId(), ...destination, sets: entries.map(set => ({ ...set })) };
          next.correctionBackups.push(created);
          ops.push({ kind: 'backup', item_id: backupItemId(created), deleted: false, payload: created });
        }
        for (const entry of entries) {
          const equipmentId = pointId === 'keep' ? pointIdOf(entry) : pointId;
          Object.assign(entry, destination, { movementName: name, equipmentId, updatedAt });
        }
        if (choice === 'reweigh') {
          for (const set of entries) {
            Object.assign(set, { mode: handling.mode, weight: null, perSide: handling.perSide });
          }
        }
        for (const entry of entries) ops.push(GymRecordCore.setOperation(entry));
      }, controls['correction-feedback'], () => ops);
      saveButton.disabled = false;
      if (!saved) return;
      controls.correction.close();
      selectProfile(destination.profileId);
      movementId = destination.movementId;
      if (historyMove) historyMove = movementId;
      sourceId = pointId === 'keep' ? '' : pointId;
      changeDate(destination.day, false);
      feedback('已更正训练记录。', false, controls['export-feedback']);
      get('history-heading').focus({ preventScroll: true });
    });

    get('manage-profiles').addEventListener('click', () => {
      if(accountActive())return;
      changeProfileForm();
      renderProfileManager();
      feedback('', false, get('profile-feedback'));
      get('profile-manager').showModal();
    });
    get('close-profiles').addEventListener('click', () => get('profile-manager').close());
    get('cancel-profile-rename').addEventListener('click', () => changeProfileForm());
    get('add-profile').addEventListener('click',()=>{changeProfileForm('',true);window.EasyViewport.focus(controls['profile-name']);});
    async function deleteInactive(ids){
      const chosen=new Set(ids.filter(id=>id===self.id||data.profiles.some(p=>p.id===id&&p.archived)));if(!chosen.size||savingSet||savingSport||pendingCount)return;
      const names=data.profiles.filter(p=>chosen.has(p.id)).map(p=>p.id===self.id?'我（旧记录）':p.name+'（已归档）');
      const epoch=window.EasyAccountScope?.epoch;
      if(!await window.EasyInteraction.confirm('永久删除 '+names.join('、')+' 的关联训练、体测、计划及本机健康记录？现用档案不受影响。云端删除将通过原同步机制提交。'))return;
      if(window.EasyAccountScope?.stale(epoch))return;
      const owns=x=>chosen.has(x?.profileId);
      const ops=new Map(),addOp=op=>ops.set(`${op.kind}:${op.item_id}`,op);
      const deleteHealth=next=>{
        if(!accountActive())return;
        const healthOps=[];
        for(const {payload} of Object.values(next._manualHealth??{})){
          if(owns(payload)&&payload.value!==null)writeManualHealth(next,payload.profileId,payload.part,payload.day,null,healthOps);
        }
        for(const op of healthOps)addOp(op);
      };
      const saved=await persist(next=>{ops.clear();for(const id of chosen){if(id!==self.id&&!next.profiles.some(p=>p.id===id&&p.archived))throw new JournalError('档案状态已变化，未执行删除。');}for(const p of next.profiles)if(p.id!==self.id&&chosen.has(p.id))addOp({kind:'profile',item_id:p.id,deleted:true});next.profiles=next.profiles.filter(p=>p.id===self.id||!chosen.has(p.id));for(const s of next.sets)if(owns(s))addOp(GymRecordCore.setOperation(s,true));for(const a of next.activities)if(owns(a))addOp({kind:'activity',item_id:a.id,deleted:true});for(const s of next.sports)if(owns(s))addOp(GymRecordCore.sportOperation(s,true));for(const b of next.bodyStats)if(owns(b))addOp(GymRecordCore.bodyOperation(b,true));for(const p of next.plans)if(owns(p))addOp({kind:'activity',item_id:planItemId(p),deleted:true});for(const k of ['sets','activities','sports','bodyStats','plans'])next[k]=next[k].filter(x=>!owns(x));for(const b of next.correctionBackups)if(owns(b)||b.sets?.some(owns))addOp({kind:'backup',item_id:backupItemId(b),deleted:true});next.correctionBackups=next.correctionBackups.filter(x=>!owns(x)&&!x.sets?.some(owns));if(Array.isArray(next._localTrash))next._localTrash=next._localTrash.filter(x=>!owns(x.set)&&!owns(x.sport)&&!owns(x.body));deleteHealth(next);},get('profile-feedback'),()=>[...ops.values()]);if(!saved)return;
      const localOK=health.purge(chosen);for(const key of drafts.keys()){try{const parts=JSON.parse(key);if(Array.isArray(parts)&&chosen.has(parts[0]))drafts.delete(key);}catch{}}persistDrafts();viewingArchived=false;ensureSelectedProfile();changeProfileForm();renderProfileManager();resetChoice();feedback(localOK?'旧档案已清理；云端以同步状态为准。':'训练档案已清理；部分本机健康数据未能清理，请检查存储。',!localOK,get('profile-feedback'));
    }
    get('clean-inactive').addEventListener('click',()=>void deleteInactive(data.profiles.filter(p=>p.archived||(p.id===self.id&&profileHasHistory(data,p.id))).map(p=>p.id)));
    get('profile-manager').addEventListener('click', async event => {
      const button = event.target.closest('button');
      if (!button) return;
      const { renameProfile, viewProfile, toggleProfile, deleteProfile } = button.dataset;if(deleteProfile){await deleteInactive([deleteProfile]);return;}
      if (renameProfile) {
        changeProfileForm(renameProfile);
        window.EasyViewport.focus(controls['profile-name']);
        return;
      }
      if (viewProfile) {
        get('profile-manager').close();
        viewingArchived = true;
        profileId = viewProfile;
        historyMove = '';
        showPane('history');
        changeDate(latestHistoryDate(), false);
        if(element.hidden)document.getElementById('view-data')?.click();
        return;
      }
      if (!toggleProfile) return;
      let ops=[];
      const saved = await persist(next => {
        const profile = next.profiles.find(entry => entry.id === toggleProfile && entry.id !== self.id);
        if (!profile) throw new JournalError('此档案已变动，请重新查看。');
        profile.archived = !profile.archived;
        ops=[{kind:'profile',item_id:profile.id,deleted:false,payload:profile}];
      }, get('profile-feedback'), () => ops);
      if (!saved) return;
      if (profileEditId === toggleProfile) changeProfileForm();
      renderProfileManager();
      resetChoice();
      feedback('档案状态已更新。', false, get('profile-feedback'));
    });
    controls['add-movement'].addEventListener('click', () => toggleForm(
      controls['movement-form'], controls['add-movement'], controls['movement-name'], controls['movement-form'].hidden,
    ));
    controls['open-picker'].addEventListener('click', () => {
      pickerPoint = null;
      openPicker();
    });
    get('close-picker').addEventListener('click', () => controls.picker.close());
    controls.picker.addEventListener('close', () => {
      toggleForm(controls['movement-form'], controls['add-movement'], controls['movement-name'], false);
      feedback('', false, get('movement-feedback'));
    });
    controls['movement-search'].addEventListener('input', renderPicker);
    controls['movement-search'].addEventListener('keydown', event => {
      if (event.key === 'Enter' && !event.isComposing) {
        event.preventDefault();
        controls['picker-list'].querySelector('button[data-movement-id]')?.click();
      }
    });
    controls['picker-list'].addEventListener('click', event => {
      const button = event.target.closest('button[data-movement-id]');
      if (button) chooseMovement(button.dataset.movementId, pickerPoint?.id);
    });
    controls['completed'].addEventListener('click', event => {
      const id = event.target.closest('button[data-edit]')?.dataset.edit;
      const set = activeSets().find(entry => entry.id === id);
      if (set) edit(set);
    });
    // One pane router. Header tabs and the bottom navigation call this same entry,
    // so no second navigation layer has to exist inside the journal.
    function openPane(next) {
      if (!['log', 'plan', 'history', 'data', 'measurements', 'recovery', 'health'].includes(next)) return false;
      if (isSaving()) return false;
      if (next === 'log') {
        if(pane==='log'&&!viewingArchived&&!backfillMode&&!selectedSet)return true;
        if (viewingArchived) selectProfile(activeProfiles()[0]?.id ?? '');
        showPane('log');
        journalDate=localDate();backfillMode=false;
        movementId='';sourceId='';
        resetChoice();
        return true;
      }
      if (pane === next) {
        if (next === 'measurements') measurements.render();
        else if (next === 'plan') plans.render();
        return true;
      }
      showPane(next);
      if (next === 'history') changeDate(historyDate || latestHistoryDate(), false);
      else if (next === 'plan') plans.render();
      else if (next === 'measurements') measurements.render();
      else if (next === 'health') health.render();
      else render();
      return true;
    }
    // A recovery stimulus can open the records of the day that produced it.
    function openHistoryDay(day){
      if(!GymRecordCore.validDate(day))return false;
      if(pane!=='history'&&!openPane('history'))return false;
      historyDate=day;calendarMonth=day.slice(0,7);deleteId=null;sportDeleteId=null;renderHistory();
      return true;
    }
    get('exit-backfill').addEventListener('click',()=>finishRecording(true));
    get('pick-map').addEventListener('click', () => {
      if (!canRecord() || journalDate > localDate()) return;
      element.dispatchEvent(new CustomEvent('pick-equipment', { detail: { day: journalDate===localDate()?'':journalDate } }));
    });
    get('empty-add')?.addEventListener('click', () => { if (accountActive()) return; get('manage-profiles').click(); get('add-profile').click(); });
    get('today-cta')?.addEventListener('click', () => {
      const action = get('today-cta').dataset.action;
      if (action === 'history') { openHistoryDay(localDate()); return; }
      if (!canRecord()) return;
      if (action === 'start') {
        const day = executionPlan(profileId, journalDate);
        const status = GymPlans.planStatus(day, progressFor(profileId, journalDate), canonicalExercise);
        const pending = status.moves.find(x => x.target == null || x.done < (x.target ?? 0));
        const id = pending ? canonicalExercise(pending.move.id) : '';
        if (pending && movement(id)) {
          const point = planPointFor(pending.move.id, pending.move.pointId, journalDate, { fallbackFirst: true });
          chooseMovement(id, point?.id);
          return;
        }
      }
      openPicker();
    });
    get('open-history').addEventListener('click',()=>openPane('history'));
    // Nutrition keeps a plain entry on the data page; the bottom bar stays at three entries.
    get('open-health').addEventListener('click',()=>openPane('health'));
    get('back-data').addEventListener('click',()=>openPane('data'));
    get('open-sport').addEventListener('click', () => {if(controls.picker.open)controls.picker.close();openSportForm();});
    get('close-sport').addEventListener('click', closeSportForm);
    get('cancel-sport-edit').addEventListener('click', () => {
      if(savingSport)return;
      if(sportContext?.editingId)dropDraft(GymRecordCore.sportDraftKey(sportContext));
      closeSportForm();
    });
    for(const ev of ['input','change'])get('sport-form').addEventListener(ev,rememberSportDraft);
    get('sport-presets').addEventListener('click', event => {
      const btn = event.target.closest('[data-sport-preset]');
      if (!btn) return;
      const name = btn.dataset.sportPreset;
      get('sport-name').value = name;
      for (const chip of get('sport-presets').querySelectorAll('[data-sport-preset]')) {
        chip.setAttribute('aria-pressed', String(chip === btn));
      }
      rememberSportDraft();
    });
    get('sport-name').addEventListener('input', () => {
      const current = get('sport-name').value.trim();
      for (const chip of get('sport-presets').querySelectorAll('[data-sport-preset]')) {
        chip.setAttribute('aria-pressed', String(chip.dataset.sportPreset === current));
      }
    });
    get('sport-form').addEventListener('click', event => {
      const adjustBtn = event.target.closest('[data-sport-adjust]');
      if (!adjustBtn) return;
      const input = get('sport-duration');
      const current = Number(input.value) || 0;
      const delta = Number(adjustBtn.dataset.sportAdjust);
      const nextValue = Math.min(600, Math.max(5, current ? current + delta : (delta > 0 ? 30 : 20)));
      input.value = String(nextValue);
      rememberSportDraft();
    });
    get('sport-form').addEventListener('submit', async event => {
      event.preventDefault();
      if (isSaving() || pane!=='log' || !canRecord()) return;
      if(updateToday())return;
      const ctx=sportContext;
      const contextError=GymRecordCore.sportContextError(ctx,profileId,journalDate,localDate());
      if(contextError){feedback(contextError,true,get('sport-feedback'));return;}
      const key=GymRecordCore.sportDraftKey(ctx);
      const sportName = get('sport-name').value.trim();
      if (!sportName) {
        feedback('请填写或选择运动项目。', true, get('sport-feedback'));
        return;
      }
      const durationRaw = get('sport-duration').value.trim();
      let durationMinutes = null;
      if (durationRaw) {
        const parsed = Math.round(Number(durationRaw));
        if (!Number.isFinite(parsed) || parsed < 1 || parsed > 600) {
          feedback('时长请输入 1～600 分钟。', true, get('sport-feedback'));
          return;
        }
        durationMinutes = parsed;
      }
      const intensity = get('sport-intensity').value || null;
      const note = get('sport-note').value.trim();
      const targetId = ctx.editingId ?? `sport:${newId()}`;
      const targetProfile = ctx.profileId, targetDate = ctx.day;
      const wasEditing = ctx.editingId!==null;
      const updatedAt = newId();
      savingSport = true;
      get('save-sport').disabled = true;
      let saved,ops=[];
      try { saved = await persist(next => {
        ops=[];
        if (!activeProfiles(next).some(profile => profile.id === targetProfile)) {
          throw new JournalError('训练人已变动，请刷新后重试。');
        }
        const entry = {
          entryType: 'sport',
          id: targetId,
          profileId: targetProfile,
          day: targetDate,
          sportName,
          durationMinutes,
          intensity,
          note,
          updatedAt,
        };
        if(!GymRecordCore.writeSport(next,entry,ctx))throw new JournalError('这条运动的归属或版本已变化，请重新查看后操作。');
        const written=next.sports.find(x=>x.id===targetId);
        if(written)ops=[GymRecordCore.sportOperation(written)];
      }, get('sport-feedback'), ()=>ops); } finally {
        savingSport = false;
        get('save-sport').disabled = false;
      }
      if (!saved) return;
      dropDraft(key);
      if(sportContext!==ctx||profileId!==targetProfile||journalDate!==targetDate){render();return;}
      clearSportForm();
      render();
      feedback(wasEditing ? '已修改其它运动记录。' : `已记入${sportName}。`);
    });
    get('day-sports').addEventListener('click', async event => {
      const btn = event.target.closest('button');
      if (!btn || !canRecord()) return;
      const { editSport, deleteSport, confirmDeleteSport, cancelDeleteSport } = btn.dataset;
      const id = editSport ?? deleteSport ?? confirmDeleteSport ?? cancelDeleteSport;
      const sport = todaySports().find(item => item.id === id);
      if (!sport) return;
      if (editSport) {
        openSportForm('', sport);
      } else if (confirmDeleteSport) {
        let ops=[];
        const saved = await persist(next => {
          ops=[];
          const current = next.sports.find(item => item.id === id);
          if (!current || current.updatedAt !== sport.updatedAt) throw new JournalError('这条运动已变更，请重新查看。');
          ops=[GymRecordCore.sportOperation(current,true)];
          pushTrash(next, { sport: current });
          next.sports = next.sports.filter(item => item.id !== id);
        }, controls.feedback, ()=>ops);
        if (!saved) return;
        if(sportContext?.editingId===id){dropDraft(GymRecordCore.sportDraftKey(sportContext));clearSportForm();}
        sportDeleteId = null;
        render();
        feedback('已删除这条其它运动记录。');
      } else {
        sportDeleteId = deleteSport ? id : null;
        renderLog();
      }
    });
    get('add-one').addEventListener('click',()=>addDailyGroup(movementId,sourceId));
    get('alt-switch')?.addEventListener('click',()=>{const target=get('alt-switch').dataset.altTarget;if(target&&!selectedSet)chooseMovement(target,planPointFor(target)?.id||undefined);});
    get('plan-banner').addEventListener('click', event => {
      if(isSaving())return;
      const add=event.target.closest('[data-add-daily-group]');if(add){event.stopPropagation();addDailyGroup(add.dataset.addDailyGroup,add.dataset.addPoint,true);return;}
      if(event.target.closest('[data-clear-applied]')){if(!backfillMode&&journalDate===localDate()&&writeConvenience(dailyPlanKey(),null))renderLog();return;}
      if (event.target.closest('[data-open-plan]')) {
        showPane('plan');
        plans.render();
        return;
      }
      const resume=event.target.closest('[data-resume-move]');if(resume){const id=resume.dataset.resumeMove,group=dayGroups().get(id);if(group)chooseMovement(id,pointIdOf(group.sets.at(-1)??group.sample));return;}
      const locateBtn=event.target.closest('[data-locate-today]');
      if(locateBtn){event.stopPropagation();locatePlanMove(locateBtn.dataset.locateToday,locateBtn.dataset.locatePoint);return;}
      const moveBtn = event.target.closest('[data-plan-move]');
      if (moveBtn) {
        const id=moveBtn.dataset.planMove,point=moveBtn.dataset.planPoint || '';
        chooseMovement(id,planPointFor(id,point)?.id || undefined);
        return;
      }
      const sportBtn = event.target.closest('[data-plan-sport]');
      if (sportBtn) {
        openSportForm(sportBtn.dataset.planSport);
        return;
      }
      if (event.target.closest('[data-plan-body]')) {
        showPane('measurements');
        measurements.render();
      }
    });
    get('backfill').addEventListener('click', () => {
      if (isSaving() || !canRecord() || !GymRecordCore.validDate(historyDate) || !historyDate.startsWith(calendarMonth) || historyDate > localDate()) return;
      const target=historyDate;
      showPane('log');journalDate=target;backfillMode=target<localDate();
      resetChoice();
      window.EasyViewport.focus(controls['open-picker']);
    });
    controls['profile-form'].addEventListener('submit', async event => {
      event.preventDefault();
      const name = controls['profile-name'].value.trim();
      if (!name) return;
      const editId = profileEditId;
      const template = get('profile-template').value;
      const id = editId || newId();
      let ops=[];
      const saved = await persist(next => {
        ops=[];
        if (next.profiles.some(existing => existing.id !== id && existing.name === name)) throw new JournalError('这个训练人已存在。');
        if (editId) {
          const profile = activeProfiles(next).find(existing => existing.id === id);
          if (!profile) throw new JournalError('此档案已变动，请重新查看。');
          const before=GymPlans.getWeekPlan(profile,customDaysFor(id,next)).days;
          profile.name = name;
          profile.planTemplate = template;
          ops.push({kind:'profile',item_id:profile.id,deleted:false,payload:profile});
          for(const vItem of savePlanTransition(next,id,before,GymPlans.getWeekPlan(profile,customDaysFor(id,next)).days,localDate())){
            ops.push({kind:'activity',item_id:planItemId(vItem),deleted:false,payload:{...vItem,entryType:GymRecordCore.planEntryType(vItem)}});
          }
        } else {
          const created = { id, name, planTemplate: template };
          next.profiles.push(created);
          ops.push({kind:'profile',item_id:created.id,deleted:false,payload:created});
        }
      }, get('profile-feedback'), ()=>ops);
      if (!saved) return;
      if (!editId) selectProfile(id);
      changeProfileForm();
      renderProfileManager();
      resetChoice();
      feedback(editId ? '档案已更新。' : '训练人已添加。', false, get('profile-feedback'));
    });
    controls['movement-form'].addEventListener('submit', async event => {
      event.preventDefault();
      const name = controls['movement-name'].value.trim();
      if (!name) return;
      const item = { id: `custom:${newId()}`, name };
      const saved = await persist(next => {
        if ([...presets, ...items, ...next.movements].some(existing => existing.name === name)) {
          throw new JournalError('这个动作已在列表中。');
        }
        next.movements.push(item);
      }, get('movement-feedback'), ()=>[{kind:'movement',item_id:item.id,deleted:false,payload:item}]);
      if (!saved) return;
      controls['movement-form'].reset();
      chooseMovement(item.id, pickerPoint?.id);
    });
    function switchTrainingPerson(id) {
      if (!id || id === profileId || savingSet || savingSport || pendingCount || !activeProfiles().some(p => p.id === id)) return false;
      const wasBackfill=backfillMode;
      const keepEntry = !wasBackfill&&!element.hidden&&pane === 'log' && !controls.entry.hidden;
      viewPositions.set(positionKey(),scroll.scrollTop);historyViews.set(profileId,{historyDate,calendarMonth,historyMove});
      saveTrainingContext();
      const shared=keepEntry?{movementId,sourceId}:null;
      selectProfile(id);
      recordReturn=null;measurementOrigin=null;
      if(wasBackfill){journalDate=localDate();backfillMode=false;recordContext=null;selectedSet=null;residentIds=[];clearSportForm();}
      const historyView=historyViews.get(profileId);historyMove=historyView?.historyMove||'';historyDate=historyView?.historyDate||latestHistoryDate();calendarMonth=historyView?.calendarMonth||historyDate.slice(0,7);
      if(pane==='log'){if(shared){movementId=shared.movementId;sourceId=shared.sourceId;}else{movementId='';sourceId='';}}
      resetChoice();
      if (keepEntry) revealEntry();
      else {const key=positionKey(),pos=viewPositions.get(key)||0;requestAnimationFrame(()=>{if(positionKey()===key)scroll.scrollTop=pos;});}
      return true;
    }
    controls.profile.addEventListener('click', event => {
      const button = event.target.closest('button[data-profile-id]');
      if (button) switchTrainingPerson(button.dataset.profileId);
    });
    controls['history-movement'].addEventListener('change', () => {
      historyMove = controls['history-movement'].value;
      controls['copy-fallback'].hidden = true;
      feedback('', false, controls['export-feedback']);
      renderHistory();
    });
    controls['source-label'].addEventListener('click',()=>{if(selectedSet||isSaving())return;if(venueId()){openVenueGear();return;}if(externalPoint(sourceId))return;rememberDraft();element.dispatchEvent(new CustomEvent('switch-equipment',{detail:{id:sourceId,moveId:movementId,day:journalDate===localDate()?'':journalDate}}));});
    get('venue-gear-close').addEventListener('click',()=>get('venue-gear').close());
    get('venue-gear-form').addEventListener('submit',event=>{
      event.preventDefault();if(isSaving()||selectedSet||!movementId||!venueId())return;
      const venue=venueId(),name=get('venue-gear-name').value.trim(),id='venue:'+venue+':'+newId(),item=GymRecordCore.venuePreference(['venue-equipment-v1',id],{name,moveId:movementId});
      if(!item){get('venue-gear-feedback').textContent='请输入器械名称';return;}
      const existing=gearList(venue,movementId).find(g=>g.name===name);
      if(existing){chooseVenueGear(existing.id);return;}
      try{const raw=localStorage.getItem(scoped(convenienceKey));const v=raw===null?{}:JSON.parse(raw);if(!v||typeof v!=='object'||Array.isArray(v))throw Error('invalid');v[gearKey(id)]=item;localStorage.setItem(scoped(convenienceKey),JSON.stringify(v));}catch{get('venue-gear-feedback').textContent='没存上，检查一下本机存储';return;}
      chooseVenueGear(id);
    });
    controls.mode.addEventListener('change', () => {
      controls.weight.value = '';
      if(!selectedSet&&sourceId&&!fixedWeightMode()&&Object.hasOwn(weightTypes,controls.mode.value)){
        if(!writeConvenience(modePreferenceKey(),controls.mode.value))feedback('计重偏好没记住，检查一下存储。',true);
      }
      updateWeightMode();
      renderMachineSettings();
      rememberDraft();
      renderLast();
    });
    controls.weight.addEventListener('input', () => rememberDraft());
    controls.reps.addEventListener('input', () => rememberDraft());
    get('repeat-set').addEventListener('click',()=>{const last=activeSets().filter(comparable).at(-1);if(!last||selectedSet)return;populate(last);rememberDraft('沿用上一组');renderLast();feedback('');});
    controls['cancel-edit'].addEventListener('click',()=>{if(!savingSet){if(backfillMode){journalDate=localDate();backfillMode=false;restoreTrainingContext();}resetChoice();}});
    function adjustSet(button){
      if(!button||savingSet||savingSport||pendingCount||controls.entry.hidden||pane!=='log')return false;
      const field = button.dataset.adjust;
      const input = controls[field];
      const configuredStep=machineWeightStep();const step = field === 'reps' ? (movement(movementId)?.timed?5:1) : (Number.isFinite(configuredStep)&&configuredStep>0?configuredStep:weightTypes[controls.mode.value].increment);
      if (input.disabled || !Number.isFinite(step)) return;
      const change = Number(button.dataset.direction) * step;
      if(input.value===''&&field==='weight'&&change<0)return;
      const value = Number(input.value) + change;
      const next=Math.min(Number(input.max),Math.max(Number(input.min),Math.round(value*100)/100));if(String(next)===input.value)return false;input.value=next;if(!hold?.repeated)window.EasyInteraction.number(input,Math.sign(change));rememberDraft();return true;
    }
    let hold=null,suppressAdjust=null;function stopHold(){if(!hold)return;clearTimeout(hold.timer);clearInterval(hold.interval);if(hold.repeated)suppressAdjust={button:hold.button,until:Date.now()+600};hold=null;}
    controls['set-form'].addEventListener('pointerdown',e=>{const b=e.target.closest('[data-adjust]');if(!b||e.button!==0||!e.isPrimary)return;stopHold();suppressAdjust=null;const ctx=recordContext;hold={button:b,id:e.pointerId,x:e.clientX,y:e.clientY,repeated:false};const current=hold;current.timer=setTimeout(()=>{if(hold!==current||ctx!==recordContext)return stopHold();current.repeated=true;adjustSet(b);current.interval=setInterval(()=>{if(hold!==current||ctx!==recordContext||controls.entry.hidden||pane!=='log')return stopHold();adjustSet(b);},110);},400);});
    window.addEventListener('pointermove',e=>{if(hold&&e.pointerId===hold.id&&Math.hypot(e.clientX-hold.x,e.clientY-hold.y)>12)stopHold();},{passive:true});for(const ev of ['pointerup','pointercancel'])window.addEventListener(ev,e=>{if(hold&&e.pointerId===hold.id)stopHold();});window.addEventListener('blur',stopHold);document.addEventListener('visibilitychange',stopHold);element.addEventListener('journal-context',stopHold);
    controls['set-form'].addEventListener('click',e=>{const b=e.target.closest('[data-adjust]');if(!b)return;if(suppressAdjust?.button===b&&Date.now()<suppressAdjust.until){suppressAdjust=null;return;}adjustSet(b);});
    controls['set-form'].addEventListener('submit', async event => {
      event.preventDefault();
      if(savingSet||savingSport||pendingCount>0||pane!=='log'||!recordContext)return;
      const ctx=recordContext;
      if(ctx.mode==='normal'&&ctx.localDate!==localDate()){
        updateToday();feedback('日期已跨天，请核对记录日期后再保存。',true);
        return;
      }
      if(ctx.localDate>localDate()||(ctx.mode==='backfill'&&ctx.localDate>=localDate())){
        feedback('训练日期不能晚于今天。', true);
        return;
      }
      const oldSet = selectedSet;
      if(ctx.actorId!==profileId||ctx.localDate!==journalDate||ctx.mode!==(backfillMode?'backfill':'normal')||ctx.exerciseId!==movementId||ctx.equipmentId!==sourceId||ctx.editingSetId!==(oldSet?.id||null)||ctx.editingRevision!==(oldSet?.updatedAt||null)||(oldSet&&(oldSet.profileId!==ctx.actorId||oldSet.day!==ctx.localDate||oldSet.movementId!==ctx.exerciseId))){
        resetChoice();
        feedback('训练人、日期或动作已切换，请重新打开该组编辑。', true);
        return;
      }
      const mode = controls.mode.value;
      const item=movement(ctx.exerciseId);
      if (!item || !canRecord()) return;
      const key=draftKey(ctx);
      const set = {
        ...oldSet,
        id:oldSet?.id??newId(),day:ctx.localDate,profileId:ctx.actorId,movementId:ctx.exerciseId,movementName:item.name,mode,
        weight: weightTypes[mode].field && controls.weight.value ? controls.weight.valueAsNumber : null,
        reps: controls.reps.value ? controls.reps.valueAsNumber : null,
        equipmentId:ctx.equipmentId,perSide:Boolean(item.perSide),
        setType:oldSet?.setType ?? 'unknown',rir:oldSet?.rir??null,
        updatedAt: newId(),
      };
      if(oldSet?.recordedAt)set.recordedAt=oldSet.recordedAt;
      else if(!oldSet&&ctx.mode==='normal')set.recordedAt=new Date().toISOString();
      if (oldSet?.note) set.note = oldSet.note;
      if (!oldSet && weightTypes[mode].field && set.weight === null) {
        feedback('请填写本组实际重量；空杆或自重请选择对应计重方式。', true);
        controls.weight.focus({ preventScroll: true });
        return;
      }
      if (!oldSet && set.reps === null) {
        feedback(item.timed ? '请填写实际持续秒数。' : '请填写实际次数。', true);
        controls.reps.focus({ preventScroll: true });
        return;
      }
      const error=GymRecordCore.recordError(ctx,set,localDate(),{weighted:Boolean(weightTypes[mode]?.field),editing:Boolean(oldSet)});if(error){feedback(error,true);return;}
      if (set.weight === null && set.reps === null && !oldSet) {
        feedback(item.timed?'请填写实际持续秒数。':weightTypes[mode].field?'重量或次数至少填一项。':'请填写实际次数。', true);
        return;
      }
      savingSet = true;
      controls['save-set'].disabled = true;
      let saved,delight=[];
      try {
        saved = await persist(next => {
        if (!activeProfiles(next).some(profile => profile.id === set.profileId)) {
          throw new JournalError('训练人已归档或移除，请重新选择。');
        }
        // Presentation must never prevent a valid write. Compare the actual transaction snapshot.
        let before=null,day=null,history=null;
        const eligible=!oldSet&&ctx.mode==='normal'&&ctx.localDate===localDate();
        const progress=()=>GymRecordCore.trainingProgress(next.sets.filter(s=>s.profileId===set.profileId&&s.day===set.day),[],false,m=>Boolean(weightTypes[m]?.field),canonicalExercise);
        if(eligible)try{day=executionPlan(set.profileId,set.day,next);before=GymPlans.planStatus(day,progress(),canonicalExercise);history=next.sets.filter(s=>s.profileId===set.profileId&&canonicalExercise(s.movementId)===canonicalExercise(set.movementId));}catch{}
        if(!GymRecordCore.writeSet(next,set,oldSet))throw new JournalError('这组记录已变更，请重新打开后编辑。');
        if(eligible&&before&&history)try{delight=GymRecordCore.delightMilestones(set,history,before,GymPlans.planStatus(day,progress(),canonicalExercise),canonicalExercise,Boolean(item.timed));}catch{}
        },controls.feedback,()=>[GymRecordCore.setOperation(set)]);
      } finally {
        savingSet = false;
        controls['save-set'].disabled = pendingCount > 0;
      }
      if (!saved) return;
      if(document.activeElement?.matches('input,textarea'))document.activeElement.blur();
      dropDraft(key);
      if(!oldSet)writeConvenience(undoKey(set.profileId,set.day),{id:set.id,updatedAt:set.updatedAt});
      else if(readConvenience()[undoKey(set.profileId,set.day)]?.id===set.id)writeConvenience(undoKey(set.profileId,set.day),null);
      if(recordContext!==ctx||profileId!==set.profileId||journalDate!==set.day||movementId!==set.movementId||sourceId!==set.equipmentId){
        render();
        return;
      }
      stopEditing();
      lastSaved = oldSet ? null : set;
      suggestSet(set.mode);
      render();
      let message=oldSet ? '这一组已改好' : `第 ${activeSets().length} 组已记录`;
      feedback(message);
      if(!oldSet&&ctx.mode==='normal'&&ctx.localDate===localDate())try{const milestone=window.EasyInteraction.delight(controls.feedback,delight,set.day);if(milestone)feedback(milestone);}catch{}
      else window.EasyInteraction.success(controls.feedback,10);
    });

    controls.undo.addEventListener('click', async () => {
      const set = lastSaved;
      if (!set||savingSet||savingSport||pendingCount) return;
      const saved = await deleteSet(set);
      if (!saved) return;
      if(readConvenience()[undoKey(set.profileId,set.day)]?.id===set.id)writeConvenience(undoKey(set.profileId,set.day),null);
      resetChoice();
      window.EasyInteraction.vibrate(10);feedback('已撤销');
      controls['save-set'].focus({ preventScroll: true });
    });

    function trashKey(entry) {
      if (entry?.set) return 'set:' + entry.set.id;
      if (entry?.sport) return 'sport:' + entry.sport.id;
      if (entry?.body) return 'body:' + entry.body.profileId + ':' + entry.body.day;
      return 'entry:' + entry?.id;
    }
    function pushTrash(next, entry) {
      const key = trashKey(entry);
      next._localTrash = [...(Array.isArray(next._localTrash) ? next._localTrash : []).filter(x => trashKey(x) !== key), { id: newId(), deletedAt: Date.now(), ...entry }]
        .filter(x => Number.isFinite(x?.deletedAt) && Date.now() - x.deletedAt < 30 * 86400000).slice(-200);
    }

    function deleteSet(set, errorTarget) {
      return persist(next => {
        const index = next.sets.findIndex(entry => entry.id === set.id && entry.updatedAt === set.updatedAt);
        if (index < 0) throw new JournalError('这组记录已在其他页面更改，请重新查看。');
        const deleted=next.sets[index];
        pushTrash(next, { set: deleted });
        next.sets.splice(index, 1);
      }, errorTarget,()=>[GymRecordCore.setOperation(set,true)]);
    }

/* @ep-include:src/journal/trend.js */
    function exportCsv(allDays) {
      const groups = visibleHistoryGroups();
      const sets = allDays ? personSets().slice().sort((first, second) => first.day.localeCompare(second.day))
        : groups.flatMap(([, group]) => group.sets);
      const sports = allDays
        ? personSports().sort((first, second) => first.day.localeCompare(second.day))
        : (historyMove ? [] : historySports());
      if (!sets.length && !sports.length) return;
      const groupKey = entry => `${entry.day}|${entry.movementId}`;
      const counts = new Map();
      const rows = [['日期', '训练人', '动作', '组次', '计重方式', '公斤', '次数或时长', '器械编号', '次数记法或单位', '状态','组类型','RIR']];
      for (const set of sets) {
        const group = groupKey(set);
        const number = (counts.get(group) ?? 0) + 1;
        counts.set(group, number);
        rows.push([
          set.day, person().name, movementName(set), number, weightTypes[set.mode].name,
          set.weight, set.reps, pointOf(set)?.code ?? '', timedSet(set)?'秒':set.perSide?'每侧':'次', set.note,set.setType==='work'?'正式':set.setType==='warmup'?'热身':'',set.rir,
        ]);
      }
      for (const sport of sports) {
        rows.push([
          sport.day,
          person().name,
          sport.sportName,
          '其它运动',
          sportIntensityLabels[sport.intensity] ?? '',
          '',
          sport.durationMinutes != null ? `${sport.durationMinutes}分钟` : '',
          '',
          '',
          sport.note ?? '', '', '',
        ]);
      }
      const csv = '\uFEFF' + rows.map(row => row.map(csvCell).join(',')).join('\r\n');
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
      const link = node('a');
      link.href = url;
      link.download = allDays ? '训练记录-全部日期.csv' : `训练记录-${historyDate}${historyMove ? '-筛选' : ''}.csv`;
      element.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      feedback('已导出', false, controls['export-feedback']);
    }

    controls['export-day'].addEventListener('click', () => exportCsv(false));
    controls['export-all'].addEventListener('click', () => exportCsv(true));
    controls['copy-day'].addEventListener('click', async () => {
      const groups = visibleHistoryGroups();
      const sportsOnDay = historyMove ? [] : historySports();
      if (!groups.length && !sportsOnDay.length) return;
      const recap = [historyDate + ' · ' + person().name + '的训练记录'];
      for (const [, group] of groups) {
        const title = movementName(group.sample);
        const sets = group.sets.map((set, index) => `第 ${index + 1} 组 ${setText(set)}`).join('\n');
        recap.push(`${title}（${group.sets.length} 组）\n${sets}`);
      }
      if (sportsOnDay.length) {
        recap.push(`其它运动（${sportsOnDay.length} 项）\n` + sportsOnDay.map(sportText).join('\n'));
      }
      const value = recap.join('\n\n');
      try {
        await navigator.clipboard.writeText(value);
        controls['copy-fallback'].hidden = true;
        feedback('已复制', false, controls['export-feedback']);
      } catch {
        controls['copy-text'].value = value;
        controls['copy-fallback'].hidden = false;
        window.EasyViewport.focus(controls['copy-text']);
        controls['copy-text'].select();
        feedback('请复制下方文字', false, controls['export-feedback']);
      }
    });

    let syncInFlight = null;
    let rerunSync = false;
    let rerunInteractive = false;
    let syncState = 'idle';
    let syncTimeLabel = '';
    let syncErrors = [],syncFailures=0,nextSyncAt=0,lastSyncSuccess=0;

    const readSyncConnected = () => {
      try { return Boolean(localStorage.getItem(scoped(syncConfig.connectedKey))); } catch { return false; }
    };
    const readLastSeq = () => Number(readStorageJson(scoped(syncConfig.seqKey), 0)) || 0;
    function readLegacyQueue() {
      const raw=localStorage.getItem(scoped(syncConfig.queueKey)), q=raw===null?{}:JSON.parse(raw);
      if(!q||typeof q!=='object'||Array.isArray(q))throw new JournalError('同步队列格式异常，已暂停写入。');
      return q;
    }
    function readSyncQueue(source=readData(aliases)){
      const q=source._syncOutbox??{};
      if(!q||typeof q!=='object'||Array.isArray(q))throw new JournalError('本地同步队列格式异常。');
      return accountActive()?{...q}:{...readLegacyQueue(),...q};
    }
    const queueCount=()=>{try{return Object.keys(readSyncQueue()).length+(accountActive()?Object.keys(readLegacyQueue()).length:0);}catch{return -1;}};
    function commitLocal(next,ops=[],queue=readSyncQueue(next)){
      // The outbox stays the durable record of what has not reached a cloud yet — including in
      // local mode, so nothing is lost when the person later connects an account. Local mode
      // simply never sends it (performSync returns before any request).
      const q={...queue};
      for(const op of ops)q[`${op.kind}:${op.item_id}`]={...op,ver:newId()};
      next._schemaVersion=1;
      if(Array.isArray(next._localTrash))next._localTrash=next._localTrash.filter(x=>Number.isFinite(x?.deletedAt)&&Date.now()-x.deletedAt<30*86400000).slice(-200);
      next._syncOutbox=q;
      localStorage.setItem(scoped(storageKey),JSON.stringify(next));
    }

    function writeManualHealth(next,profileId,part,day,value,ops){
      const item_id=manualHealthId(profileId,part,day);
      const payload={profileId,part,...(part==='day'?{day}:{}),value};
      if(!manualHealthRecord(item_id,payload))throw new JournalError('无法确认这项健康记录的归属或格式。');
      if(new TextEncoder().encode(JSON.stringify(payload)).length>240000)throw new JournalError('这项健康记录超过云端大小限制，原记录已保留。');
      const key=`health:${item_id}`, prior=next._syncOutbox?.[key];
      const records=next._manualHealth??={};
      const baseSeq=records[item_id]?.seq??0;
      // Null is an explicit account-owned tombstone; it is never a missing key.
      records[item_id]={payload,seq:baseSeq};
      ops.push({kind:'health',item_id,deleted:false,payload,baseSeq,lineage:prior?.lineage??newId()});
    }

    function formatSyncClock(date = new Date()) {
      return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
    }

    function updateSyncStatus() {
      const pendingCount = queueCount();
      const status = controls['sync-status'];
      const detail = get('sync-detail');
      get('sync').dataset.state = syncState;
      detail.hidden = syncState !== 'error' || !syncErrors.length;
      const explanation = detail.hidden ? '' : syncErrors.join(' · ');
      if (detail.textContent !== explanation) detail.textContent = explanation;
      let message;
      status.dataset.state = '';
      const badge=document.getElementById('easy-sync-summary');
      const badgeState=(label,state)=>{if(badge){badge.textContent=label;badge.dataset.state=state;badge.dataset.quiet=String(state==='synced'||state==='syncing'||((state==='pending'||state==='offline')&&!pendingCount));badge.setAttribute('aria-label',label+'，查看训练与体测同步详情');}};
      if(pendingCount<0){status.textContent='同步队列读不出来 · 记录都在本机，先备份';status.dataset.state='error';badgeState('同步异常','error');return;}
      if (accountLocked()) {
        message = '登录后同步个人记录';
      } else if (localPhase()) {
        message = '仅保存在这台设备';
        badgeState('仅本机','local');
      } else if (navigator.onLine===false) {
        message = pendingCount ? `离线使用中 · ${pendingCount} 项待同步` : '离线使用中';
      } else if (syncState === 'error') {
        message = pendingCount ? `训练与体测待上传 ${pendingCount} 项 · 已保存在此浏览器`
          : '这次没同步上，记录都在本机';
        status.dataset.state = 'error';
      } else if (syncState === 'syncing') {
        message = pendingCount ? `训练与体测同步 ${pendingCount} 项…` : '同步中…';
      } else if (syncState === 'synced' && !pendingCount) {
        message = syncTimeLabel ? `训练与体测已同步 · ${syncTimeLabel}` : '训练与体测已同步';
      } else {
        message = pendingCount ? `训练与体测待同步 ${pendingCount} 项` : '正在连接云端…';
      }
      if (status.textContent !== message) status.textContent = message;
      if(navigator.onLine===false)badgeState(pendingCount?'本机已保存 · 待同步':'离线','offline');
      else if(syncState==='error')badgeState(pendingCount?'待同步 '+pendingCount:'未同步','error');
      else if(syncState==='syncing')badgeState('同步中','syncing');
      else if(syncState==='synced'&&!pendingCount)badgeState('已同步','synced');
      else badgeState(pendingCount?'待同步 '+pendingCount:'同步未确认','pending');
    }

    // What the server mirror holds for this account right now. It is refreshed on
    // every merge so the data page can tell "there is no record" from "the records
    // have not arrived yet".
    let cloudSummary={sets:0,profiles:[],rejected:0,undelivered:0,at:0};
    const dataConfirmKey='easy-pro-data-confirmed-v1';
    const lastTrainingDay=()=>{let day='';for(const set of personSets())if(set.day>day)day=set.day;return day;};
    function renderDataSyncState(){
      const box=get('data-sync'),text=get('data-sync-text'),retry=get('data-sync-retry'),detail=get('data-sync-detail');
      if(!box||!text)return;
      const pending=queueCount();
      let state='synced',message='',canRetry=false,canDetail=false;
      if(accountLocked()){state='pending';message='正在切换账户…';}
      else if(localPhase()){state='local';message='仅保存在这台设备 · 登录账户后可在多台设备查看';}
      else if(syncState==='error'){state='error';message='同步失败：'+syncErrors.join('；');canRetry=true;canDetail=true;}
      else if(syncState==='syncing'){state='syncing';message='正在同步…';}
      else if(pending>0){state='pending';message=`有 ${pending} 项记录待上传`;canRetry=true;}
      else if(accountActive()&&cloudSummary.undelivered>0){state='error';message=`云端还有 ${cloudSummary.undelivered} 条记录没有送达`;canRetry=true;canDetail=true;}
      else if(accountActive()&&cloudSummary.rejected>0){state='error';message=`有 ${cloudSummary.rejected} 条云端记录格式异常，未能读取`;canDetail=true;}
      else if(accountActive()&&cloudSummary.sets>0&&!person()){state='error';message='云端有记录，但当前没有选中训练人';canDetail=true;}
      else if(accountActive()&&cloudSummary.sets>0&&!personSets().length){state='error';message='云端有记录，但当前训练人下没有显示';canRetry=true;canDetail=true;}
      else if(syncState==='synced'){message=syncTimeLabel?`云端数据已同步 · ${syncTimeLabel}`:'云端数据已同步';}
      else{state='pending';message='正在连接云端…';}
      box.dataset.state=state;
      if(text.textContent!==message)text.textContent=message;
      if(retry)retry.hidden=!canRetry;
      if(detail)detail.hidden=!canDetail;
      renderDataConfirmation();
    }
    // After the first successful sync of an account the person sees what the cloud
    // actually holds, so nobody has to guess from an empty page.
    function renderDataConfirmation(){
      const card=get('data-confirm'),rows=get('data-confirm-rows');
      if(!card||!rows)return;
      const access=window.EasyAccountAccess?.current?.();
      let confirmed=true;
      try{confirmed=localStorage.getItem(scoped(dataConfirmKey))==='1';}catch{}
      const show=accountActive()&&Boolean(access?.owner)&&cloudSummary.at>0&&!confirmed;
      card.hidden=!show;
      if(!show)return;
      const entries=[
        ['账户',[access?.name,access?.role==='owner'?'所有者':access?.role?'成员':''].filter(Boolean).join(' · ')||'已登录'],
        ['训练人',person()?.name??'未选中'],
        ['云端训练组',String(cloudSummary.sets)],
        ['本机训练组',String(personSets().length)],
        ['最后训练日期',lastTrainingDay()||'暂无'],
        ['同步完成时间',syncTimeLabel||'刚刚'],
      ];
      rows.replaceChildren(...entries.flatMap(([label,value])=>[node('dt',null,label),node('dd',null,value)]));
    }
    function updateSyncUi(){ updateSyncStatus(); renderDataSyncState(); }

    function applyItemsToData(target, remoteItems, skipKeys) {
      const maps = {
        profile: new Map(target.profiles.filter(profile => profile.id !== self.id).map(profile => [profile.id, profile])),
        movement: new Map(target.movements.map(item => [item.id, item])),
        set: new Map(target.sets.map(set => [set.id, set])),
        activity: new Map(target.activities.map(entry => [entry.id, entry])),
        sport: new Map(target.sports.map(entry => [sportItemId(entry), entry])),
        body: new Map(target.bodyStats.map(entry => [bodyItemId(entry), entry])),
        plan: new Map(target.plans.map(entry => [planItemId(entry), entry])),
        backup: new Map(target.correctionBackups.map(backup => [backupItemId(backup), backup])),
      };
      let changed = false;
      for (const item of remoteItems) {
        const key = `${item.kind}:${item.item_id}`;
        if (skipKeys.has(key)) continue;
        if(accountActive()&&item.kind==='health'&&item.item_id.startsWith('manual:')){
          const records=target._manualHealth??={};
          if((records[item.item_id]?.seq??-1)>=item.seq)continue;
          if(item.deleted){
            if(Object.hasOwn(records,item.item_id)){delete records[item.item_id];changed=true;}
          }else{
            if(!manualHealthRecord(item.item_id,item.payload))throw new JournalError('云端手动健康数据格式或归属异常。');
            records[item.item_id]={payload:item.payload,seq:item.seq};
            changed=true;
          }
          continue;
        }
        const mapKey = item.kind === 'activity'
          ? (item.item_id.startsWith('sport:') || item.payload?.entryType === 'sport' ? 'sport'
            : item.item_id.startsWith('body:') || item.payload?.entryType === 'body' ? 'body'
            : item.item_id.startsWith('plan:') || item.payload?.entryType === 'plan' || item.payload?.entryType === 'planDay' ? 'plan'
            : 'activity')
          : item.kind;
        const map = maps[mapKey];
        if (!map) continue;
        if (item.deleted) {
          if (map.delete(item.item_id)) changed = true;
        } else if (item.payload && typeof item.payload === 'object') {
          const nextValue = item.kind === 'backup' && !item.payload.id
            ? { id: item.item_id, ...item.payload }
            : item.payload;
          const prev = map.get(item.item_id);
          if (!prev || JSON.stringify(prev) !== JSON.stringify(nextValue)) {
            map.set(item.item_id, nextValue);
            changed = true;
          }
        }
      }
      if (!changed) return false;
      target.profiles = [self, ...maps.profile.values()];
      target.movements = [...maps.movement.values()];
      target.sets = [...maps.set.values()];
      target.activities = [...maps.activity.values()];
      target.sports = [...maps.sport.values()];
      target.bodyStats = [...maps.body.values()];
      target.plans = [...maps.plan.values()];
      target.correctionBackups = [...maps.backup.values()];
      normalizeData(target, aliases);
      return true;
    }

    function makeBatch(entries){
      const batch=[],payloadOps=[];
      for(const entry of entries.slice(0,20)){
        const op=entry[1],payload={kind:op.kind,item_id:op.item_id,deleted:!!op.deleted,payload:op.deleted?{}:op.payload};
        if(batch.length&&new TextEncoder().encode(JSON.stringify({p_ops:[...payloadOps,payload]})).byteLength>=60000)break;
        batch.push(entry);payloadOps.push(payload);
      }
      return {batch,payloadOps};
    }
    async function flushSyncQueue(passcode){
      while(true){
        const entries=Object.entries(readSyncQueue());
        if(!entries.length)break;
        const legacyBefore=readLegacyQueue(),{batch,payloadOps}=makeBatch(entries);
        await gymRpc('gym_push',{p_ops:payloadOps},passcode,{keepalive:true});
        const acknowledge=()=>{
          const next=readData(aliases),latest=readSyncQueue(next),legacy=readLegacyQueue();
          let legacyRemoved=false;
          for(const [key,sent] of batch){
            if(latest[key]?.ver===sent.ver)delete latest[key];
            if(legacy[key]&&JSON.stringify(legacy[key])===JSON.stringify(legacyBefore[key])){delete legacy[key];legacyRemoved=true;}
          }
          if(legacyRemoved)localStorage.setItem(scoped(syncConfig.queueKey),JSON.stringify(legacy));
          commitLocal(next,[],latest);data=next;
        };
        if(navigator.locks?.request)await navigator.locks.request(scoped(storageKey),acknowledge);else acknowledge();
      }
    }

    async function mergeRemoteResult(res, mergeLocalUnsynced = false) {
      const remoteItems = res?.items;
      const serverSeq = Number(res?.server_seq);
      if (!Array.isArray(remoteItems) || res.server_seq == null || !Number.isSafeInteger(serverSeq) || serverSeq < 0) {
        throw new JournalError('云端返回的数据格式有误。');
      }
      let changed = false;
      const runMerge = () => {
        if (serverSeq < readLastSeq()) return;
        const next = readData(aliases);
        const queue = readSyncQueue(next);
        const uploadOps = [];
        if (mergeLocalUnsynced) {
          const remoteKeys = new Set(remoteItems.map(item => `${item.kind}:${item.item_id}`));
          for (const [key, entry] of snapshotItems(next)) {
            if (!remoteKeys.has(key) && !queue[key]) {
              uploadOps.push({ kind: entry.kind, item_id: entry.item_id, deleted: false, payload: entry.payload });
            }
          }
        }
        const skipKeys = new Set([...Object.keys(queue), ...uploadOps.map(op => `${op.kind}:${op.item_id}`)]);
        changed = applyItemsToData(next, remoteItems, skipKeys);
        if (changed || uploadOps.length) {
          commitLocal(next, uploadOps, queue);
          const bodyChanged = changed && remoteItems.some(item => !skipKeys.has(`${item.kind}:${item.item_id}`) && item.kind === 'activity' && (item.item_id.startsWith('body:') || item.payload?.entryType === 'body'));
          mirrorMeasurements(next, bodyChanged);
          data = next;
        }
        if (serverSeq > readLastSeq()) localStorage.setItem(scoped(syncConfig.seqKey), String(serverSeq));
      };
      if (navigator.locks?.request) await navigator.locks.request(scoped(storageKey), runMerge);
      else runMerge();
      if (changed) {
        if (selectedSet && !data.sets.some(entry => entry.id === selectedSet.id)) {
          const obsoleteDraft = draftKey();
          dropDraft(obsoleteDraft);
          stopEditing();
          suggestSet();
          restoreDraft();
          feedback('这组记录已被另一台设备删除。', true);
        }
        if (sportContext?.editingId&&!data.sports.some(entry=>entry.id===sportContext.editingId)) {
          dropDraft(GymRecordCore.sportDraftKey(sportContext));
          clearSportForm();
          feedback('这条其它运动已被另一台设备删除。', true);
        }
        render();
      }
    }

    // ---- Account-mode sync -------------------------------------------------
    // The account cache owns server rows, the pull cursor and expected_seq.
    // The journal keeps its existing account-scoped outbox as the user's
    // overlay and stages it into that single queue; no second sync model.
    const itemKey = (kind, itemId) => `${kind}:${itemId}`;
    function accountCache() {
      const cache = window.EasyAccountCache;
      const owner = window.EasyAccountScope?.owner;
      if (!cache || !owner || cache.owner !== owner) throw new JournalError('账户同步尚未就绪，请重新登录。');
      return cache;
    }
    function requireCurrentCache(cache) {
      if (cache !== window.EasyAccountCache || cache.owner !== window.EasyAccountScope?.owner)
        throw new JournalError('账户已切换，本次同步已取消。');
    }
    function withStorageLock(cache,run) {
      const guard = () => { requireCurrentCache(cache); return run(); };
      const key = window.EasyAccountScope.keyFor(cache.owner,storageKey);
      if (navigator.locks?.request) return navigator.locks.request(key,guard);
      return Promise.resolve().then(guard);
    }
    async function stageAccountOutbox(cache) {
      if (Object.keys(readLegacyQueue()).length) throw new JournalError('旧版待同步操作需要先核对；本机记录已保留。');
      const outbox = readSyncQueue();
      let acknowledged=false;
      const settled=[];
      for (const [key, op] of Object.entries(outbox)) {
        if (!op || typeof op !== 'object' || typeof op.kind !== 'string' || typeof op.item_id !== 'string'||typeof op.deleted!=='boolean'||typeof op.ver!=='string')
          throw new JournalError('同步队列存在未核验的旧操作，请保留备份。');
        try {
          const result=await cache.stage({ kind: op.kind, item_id: op.item_id, deleted: op.deleted, payload: op.deleted ? {} : op.payload },op.ver,
            op.kind==='health'?{baseSeq:op.baseSeq,lineage:op.lineage}:undefined);
          if(result.alreadyAcknowledged)acknowledged=true;
          // The user already decided this key. Keeping the operation queued would
          // block logout forever and could resurrect a version that was dropped.
          if(result.conflictResolved)settled.push(key);
        } catch (error) {
          if (error?.code === 'SYNC_PENDING_RETRY') continue;
          if (error?.code === 'UNKNOWN_DELETE') throw new JournalError('删除记录的云端版本尚未核验，本机待同步记录已保留。');
          throw error;
        }
      }
      if(settled.length)await dropSettledOutbox(cache,settled);
      if(acknowledged)await clearAcknowledgedOutbox(cache,await cache.acknowledgements());
    }
    // A key whose conflict the user already resolved must leave the durable
    // outbox, otherwise logout stays blocked and the dropped version could return.
    async function dropSettledOutbox(cache,keys){
      if(!keys.length)return;
      await withStorageLock(cache,() => {
        const next=readData(aliases),queue=readSyncQueue(next);
        let changed=false;
        for(const key of keys)if(Object.hasOwn(queue,key)){delete queue[key];changed=true;}
        if(changed){commitLocal(next,[],queue);data=next;}
      });
    }
    async function clearAcknowledgedOutbox(cache,acknowledgements) {
      await withStorageLock(cache,() => {
        const next = readData(aliases), queue = readSyncQueue(next);
        let changed=false;
        for (const [key,ack] of Object.entries(acknowledgements)) {
          const op = queue[key];
          if(!op)continue;
          if(ack.lineage&&ack.lineage===op.lineage&&ack.seq>op.baseSeq){
            // A newer edit based on our own acknowledged write is still pending.
            // A revision from another device must never advance this baseline.
            op.baseSeq=ack.seq;
            next._manualHealth[op.item_id].seq=ack.seq;
            changed=true;
          }
          if(ack.version===op.ver){delete queue[key];changed=true;}
        }
        if(!changed)return;
        commitLocal(next, [], queue);
        data = next;
      });
    }
    async function mergeAccountState(cache) {
      const state = await cache.read();
      const pending = new Set(Object.keys(state.pending).map(key => { const [kind, itemId] = JSON.parse(key); return itemKey(kind, itemId); }));
      const rows = Object.values(state.rows);
      cloudSummary={sets:rows.filter(row=>row.kind==='set'&&!row.deleted).length,
        profiles:[...new Set(rows.filter(row=>row.kind==='profile'&&!row.deleted).map(row=>row.item_id))],
        rejected:state.rejected??0,undelivered:state.undelivered??0,at:Date.now()};
      let changed = false, bodyChanged = false;
      await withStorageLock(cache,() => {
        const next = readData(aliases), queue = readSyncQueue(next);
        const skip = new Set([...Object.keys(queue), ...pending]);
        changed = applyItemsToData(next, rows, skip);
        bodyChanged = changed && rows.some(row => !skip.has(itemKey(row.kind, row.item_id)) && row.kind === 'activity' && (String(row.item_id).startsWith('body:') || row.payload?.entryType === 'body'));
        if (changed) { commitLocal(next, [], queue); data = next; }
        localStorage.setItem(scoped(syncConfig.seqKey), String(state.cursor));
      });
      requireCurrentCache(cache);
      // The account's own profile can arrive with the first pull, and its records
      // can arrive before its profile row. Resolve the person again after every
      // merge so an empty placeholder is never left selected.
      const reselected = ensureSelectedProfile();
      if (changed || reselected) {
        mirrorMeasurements(data, bodyChanged);
        render();
      }
    }
    // A lossless three-way merge replaces the local version. The local record
    // and its queued operation adopt exactly the merged payload, so the next
    // push sends the union of both devices' changes under the server revision.
    async function applyMergedOperations(cache,merged){
      if(!merged.length)return;
      await withStorageLock(cache,() => {
        const next=readData(aliases),queue=readSyncQueue(next);
        for(const entry of merged){
          const key=itemKey(entry.kind,entry.item_id);
          if(!Object.hasOwn(queue,key))continue;
          applyItemsToData(next,[{kind:entry.kind,item_id:entry.item_id,deleted:false,payload:entry.payload,seq:entry.seq}],new Set());
          queue[key]={...queue[key],payload:JSON.parse(JSON.stringify(entry.payload)),ver:newId()};
        }
        commitLocal(next,[],queue);data=next;
      });
      render();
    }
    async function performAccountSync() {
      const started = window.EasyAccountScope?.epoch ?? 0;
      if (queueCount() < 0) throw new JournalError('本机同步队列无法读取');
      if (navigator.onLine === false) throw new JournalError('网络离线，记录保留在本机');
      const cache = accountCache();
      syncState = 'syncing'; updateSyncUi();
      try{await runAccountSync(cache,started);}
      catch(error){
        // An unreadable cache is recoverable: the damaged material is preserved
        // for review, the confirmed rows come back from the server and the
        // journal's own outbox still holds every unsynced record.
        if(error?.code!=='CACHE_UNREADABLE')throw error;
        await cache.rebuild();
        await runAccountSync(cache,started);
      }
    }
    // Reading and writing are independent. A device that cannot upload must still
    // see the account's own records, and a device that cannot read must still try
    // to upload what the person already saved here. Both failures are reported.
    async function pullAccountState(cache,started){
      await cache.pull();
      if (window.EasyAccountScope?.stale(started)) throw new JournalError('账户已切换，本次同步已取消。');
      await mergeAccountState(cache);
    }
    async function pushAccountOutbox(cache){
      for (let round = 0; round < 4; round++) {
        await clearAcknowledgedOutbox(cache,await cache.acknowledgements());
        await stageAccountOutbox(cache);
        if (!(await cache.pendingKeys()).length) break;
        try {
          await cache.push();
        } catch (error) {
          if (error?.code !== 'SYNC_CONFLICT') throw error;
          // Provably lossless cases are handled automatically; everything else
          // persists both versions and pauses only the conflicting operations.
          const {merged}=await cache.conflictReconcile();
          if(merged.length){await applyMergedOperations(cache,merged);continue;}
          if(!(await cache.pendingKeys()).length)break;
          continue;
        }
        await clearAcknowledgedOutbox(cache,await cache.acknowledgements());
      }
    }
    async function runAccountSync(cache,started) {
      let readError=null,uploadError=null;
      // Push first against the revision this device currently holds: refreshing
      // from the server before pushing would rebase a local edit onto the newer
      // row and silently turn a real concurrent edit into a successful overwrite.
      try{await pushAccountOutbox(cache);}
      catch(error){uploadError=error;}
      if (window.EasyAccountScope?.stale(started)) throw new JournalError('账户已切换，本次同步已取消。');
      // Reading is independent of upload: a device the server will not accept
      // from must still see the account's own records.
      try{await pullAccountState(cache,started);}
      catch(error){readError=error;}
      if(uploadError)throw uploadError;
      if(readError)throw readError;
      // This device's pre-account body records enter the account once; the
      // account-scoped marker keeps the migration idempotent.
      if (!localStorage.getItem(scoped(measurementsMigratedKey))) await backfillAccountLegacyMeasurements(cache);
    }
    // Only a profile that already belongs to the verified account is migrated:
    // nothing is inferred from a name, and an untouched copy stays in the
    // account scope for a later audit.
    async function backfillAccountLegacyMeasurements(cache){
      if(localStorage.getItem(scoped(measurementsMigratedKey)))return;
      const raw=localStorage.getItem(measurementsKey);
      if(raw===null){localStorage.setItem(scoped(measurementsMigratedKey),'1');return;}
      let rows;try{rows=JSON.parse(raw);}catch{throw new JournalError('旧身体记录格式异常，原数据已保留。');}
      if(!Array.isArray(rows))throw new JournalError('旧身体记录格式异常，原数据已保留。');
      if(localStorage.getItem(scoped(legacyBackupKey))===null)localStorage.setItem(scoped(legacyBackupKey),raw);
      const state=await cache.read();
      const known=new Set(Object.values(state.rows).filter(row=>row.kind==='activity').map(row=>row.item_id));
      let migrated=0;
      await withStorageLock(cache,() => {
        if(localStorage.getItem(scoped(measurementsMigratedKey)))return;
        const next=readData(aliases),before=snapshotItems(next);
        for(const item of rows){
          if(!item?.profileId||!/^\d{4}-\d{2}-\d{2}$/.test(item.day??''))continue;
          if(!next.profiles.some(p=>p.id===item.profileId))continue;
          const id=`body:${item.profileId}:${item.day}`;
          if(known.has(id)||next.bodyStats.some(e=>e.profileId===item.profileId&&e.day===item.day))continue;
          const entry={entryType:'body',id,profileId:item.profileId,day:item.day,updatedAt:newId()};
          for(const k of bodyKeys)entry[k]=Number.isFinite(item[k])&&item[k]>0?item[k]:null;
          if(bodyKeys.some(k=>entry[k]!=null)){next.bodyStats.push(entry);migrated++;}
        }
        if(migrated){commitLocal(next,diffSnapshots(before,snapshotItems(next)));data=next;}
        localStorage.setItem(scoped(measurementsMigratedKey),'1');
      });
      requireCurrentCache(cache);
      if(migrated){mirrorMeasurements(data,true);render();void syncNow();}
    }

    function preserveLegacyMeasurements(){
      if(localStorage.getItem(scoped(measurementsMigratedKey))||localStorage.getItem(scoped(legacyBackupKey))!==null)return;
      const raw=localStorage.getItem(scoped(measurementsKey))??'[]';
      if(!Array.isArray(JSON.parse(raw)))throw new JournalError('旧身体记录格式异常，原数据已保留。');
      localStorage.setItem(scoped(legacyBackupKey),raw);
    }
    async function backfillLegacyMeasurements(remoteItems){
      if(localStorage.getItem(scoped(measurementsMigratedKey)))return;
      if(!Array.isArray(remoteItems))throw new JournalError('尚未完整读取云端，暂缓旧记录迁移。');
      const known=new Set(remoteItems.filter(item=>item.kind==='activity').map(item=>item.item_id));
      let migrated=0;
      const run=()=>{
        if(localStorage.getItem(scoped(measurementsMigratedKey)))return;
        const rows=JSON.parse(localStorage.getItem(scoped(legacyBackupKey))??'[]');
        if(!Array.isArray(rows))throw new JournalError('旧身体记录备份格式异常。');
        const next=readData(aliases),before=snapshotItems(next);
        for(const item of rows){
          if(!item?.profileId||!/^\d{4}-\d{2}-\d{2}$/.test(item.day??''))continue;
          if(!next.profiles.some(p=>p.id===item.profileId))continue;
          const id=`body:${item.profileId}:${item.day}`;
          if(known.has(id)||next.bodyStats.some(e=>e.profileId===item.profileId&&e.day===item.day))continue;
          const entry={entryType:'body',id,profileId:item.profileId,day:item.day,updatedAt:newId()};
          for(const k of bodyKeys)entry[k]=Number.isFinite(item[k])&&item[k]>0?item[k]:null;
          if(bodyKeys.some(k=>entry[k]!=null)){next.bodyStats.push(entry);migrated++;}
        }
        if(migrated){commitLocal(next,diffSnapshots(before,snapshotItems(next)));data=next;}
      };
      if(navigator.locks?.request)await navigator.locks.request(scoped(storageKey),run);else run();
      if(migrated)render();
    }

    function syncError(phase, error) {
      if (error?.code === 'SESSION_REQUIRED' || error?.code === 'SESSION_CHANGED') return '登录已失效，请重新登录';
      if (error?.code === 'SYNC_CONFLICT') return '云端版本冲突，本地记录已保留';
      if (error?.code === 'CURSOR_RESET_REQUIRED') return '同步位置已重置，联网后再试';
      if (error?.code === 'OWNER_MISMATCH') return '账户身份与云端不一致，请重新登录';
      if (error?.code === 'INVALID_PULL' || error?.code === 'PULL_STALLED' || error?.code === 'PULL_PAGE_LIMIT') return '云端返回的记录不完整，已保留本机记录';
      if (error?.code === 'INVALID_ITEM' || error?.code === 'INVALID_PAYLOAD') return '云端有条记录格式异常，已跳过并保留原文';
      if (error?.code === 'CACHE_UNREADABLE') return '本机云端镜像损坏，正在重建';
      if (error.status === 401 || error.status === 403) return `${phase}被拒绝（HTTP ${error.status}）`;
      if (error.status) return `${phase}没完成（HTTP ${error.status}）`;
      if (error.name === 'AbortError') return `${phase}超时`;
      if (error instanceof JournalError) return error.message;
      if (error instanceof DOMException) return '浏览器存储暂不可用';
      return `${phase}没成功，暂时连不上云端；记录都在本机`;
    }

    // Account mode has no shared-room fallback: the account transport is required.
    function sharedRpcForbidden(){return accountActive();}
    async function performSync(interactive){
      // A transition in flight must not touch any cloud space or private key.
      if(accountLocked()){syncState='idle';syncErrors=[];updateSyncUi();return;}
      // Local mode never contacts a cloud: no legacy anonymous room, no shared passcode.
      if(localPhase()){syncState='local';syncErrors=[];updateSyncUi();return;}
      if(sharedRpcForbidden()){
        if(!window.EasyAccountScope?.owner){syncState='error';syncErrors=['请先登录账户，本机私人记录已锁定'];updateSyncUi();return;}
        const started=window.EasyAccountScope.epoch;
        try{
          await performAccountSync();
          if(window.EasyAccountScope.stale(started))return;
          const pending=queueCount();
          syncErrors=[];syncState=pending===0?'synced':'idle';syncTimeLabel=formatSyncClock();lastSyncSuccess=Date.now();syncFailures=0;nextSyncAt=0;
          if(pending>0)rerunSync=true;
        }catch(error){
          if(window.EasyAccountScope.stale(started))return;
          window.__easyAccountSyncError={code:error?.code??'',name:error?.name??'',message:String(error?.message??'').slice(0,120)};
          if(error?.code==='SESSION_REQUIRED'||error?.code==='SESSION_CHANGED'){
            window.dispatchEvent(new Event('easy-account-session-invalid'));
            return;
          }
          syncErrors=[syncError('账户同步',error)];syncState='error';syncFailures++;nextSyncAt=Date.now()+Math.min(300000,15000*2**Math.min(syncFailures,5));
        }
        updateSyncUi();return;
      }
      if(queueCount()<0){syncState='error';syncErrors=['本机同步队列无法读取'];updateSyncUi();return;}
      if(navigator.onLine===false){syncState='error';syncErrors=['网络离线，记录保留在本机'];updateSyncUi();return;}
      const passcode=syncConfig.defaultPasscode,hasPending=queueCount()>0;
      if(interactive||(hasPending&&syncState!=='error')||syncState==='idle'){syncState='syncing';updateSyncUi();}
      const errors=[];
      let migrationNeeded=false,full=null;
      try{
        migrationNeeded=!localStorage.getItem(scoped(measurementsMigratedKey));
        const first=!readSyncConnected()&&readLastSeq()===0;
        if(migrationNeeded)preserveLegacyMeasurements();
        if(first||migrationNeeded){
          full=await gymRpc('gym_pull',{p_since_seq:0},passcode);
          await mergeRemoteResult(full,first);
          localStorage.setItem(scoped(syncConfig.connectedKey),'1');
        }
        if(migrationNeeded)await backfillLegacyMeasurements(full?.items);
      }catch(error){errors.push(syncError('读取或迁移',error));}
      if(!errors.length){
        const attempted=queueCount()>0;
        try{
          readSyncQueue();
          if(attempted)await flushSyncQueue(passcode);
          if(migrationNeeded){
            const finish=()=>{if(Object.keys(readSyncQueue()).length)return;localStorage.setItem(scoped(measurementsMigratedKey),'1');mirrorMeasurements(readData(aliases));};
            if(navigator.locks?.request)await navigator.locks.request(scoped(storageKey),finish);else finish();
          }
        }catch(error){errors.push(syncError('上传',error));}
        if(!full||attempted){
          try{const response=await gymRpc('gym_pull',{p_since_seq:readLastSeq()},passcode);await mergeRemoteResult(response);}
          catch(error){errors.push(syncError('读取',error));}
        }
      }
      syncErrors=errors;syncState=errors.length?'error':'synced';
      if(!errors.length){syncTimeLabel=formatSyncClock();lastSyncSuccess=Date.now();syncFailures=0;nextSyncAt=0;}else{syncFailures++;nextSyncAt=Date.now()+Math.min(300000,15000*2**Math.min(syncFailures,5));}
      updateSyncUi();
    }

    function syncNow({ interactive = false } = {}) {
      if(!interactive&&Date.now()<nextSyncAt)return Promise.resolve();
      if (syncInFlight) {
        rerunSync = true;
        rerunInteractive = rerunInteractive || interactive;
        return syncInFlight;
      }
      syncInFlight = (async () => {
        let nextInteractive = interactive;
        do {
          rerunSync = false;
          rerunInteractive = false;
          if (navigator.locks?.request) await navigator.locks.request(scoped(storageKey) + ':network', () => performSync(nextInteractive));
          else await performSync(nextInteractive);
          nextInteractive = rerunInteractive;
          if(!nextInteractive&&Date.now()<nextSyncAt)break;
        } while (rerunSync);
      })().finally(() => {
        syncInFlight = null;
      });
      return syncInFlight;
    }

    // Passive sync never queues a duplicate pull while a request is in flight.
    // Explicit saves, manual sync and reconnect still use syncNow directly.
    function passiveSync(reason) {
      const now=Date.now();
      const active=!element.hidden&&pane==='log'&&(element.dataset.recording==='true'||Boolean(sportContext));
      if(GymRecordCore.shouldSyncPassively({
        visible:document.visibilityState==='visible',online:navigator.onLine!==false,
        inFlight:Boolean(syncInFlight),pending:queueCount(),now,nextSyncAt,lastSyncSuccess,
        minInterval:reason==='resume'?syncConfig.resumeMinMs:active?syncConfig.pollMs:syncConfig.idlePollMs
      }))void syncNow();
    }

    controls['sync-now'].addEventListener('click', () => { void syncNow({ interactive: true }); });
    get('data-sync-retry')?.addEventListener('click', () => { nextSyncAt = 0; void syncNow({ interactive: true }); });
    get('data-sync-detail')?.addEventListener('click', () => { document.getElementById('easy-sync-summary')?.click(); });
    get('data-confirm-ok')?.addEventListener('click', () => { try { localStorage.setItem(scoped(dataConfirmKey), '1'); } catch {} renderDataSyncState(); });

    window.addEventListener('storage', event => {
      if (event.key === scoped(syncConfig.queueKey) || event.key === scoped(syncConfig.connectedKey)) updateSyncUi();
      if (event.key !== scoped(storageKey) && event.key !== null) return;
      refresh();
      render();
    });
    window.addEventListener('online', () => { nextSyncAt=0;updateSyncUi();void syncNow(); });
    window.addEventListener('offline', updateSyncUi);
    window.addEventListener('focus', () => { passiveSync('resume'); });
    window.addEventListener('pagehide', () => {
      if (queueCount() > 0) void syncNow();
    });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        updateToday();
        if(pane==='plan')plans.render();
        if(pane==='health')health.render();
        element.dispatchEvent(new CustomEvent('journal-context'));
        passiveSync('resume');
      } else if (queueCount() > 0) {
        void syncNow();
      }
    });
    setInterval(() => {
      passiveSync('poll');
    }, syncConfig.pollMs);
    refresh();
    try {
      const savedProfile = localStorage.getItem(scoped(profileKey)) ?? sessionStorage.getItem(scoped(profileKey));
      if (data.profiles.some(profile => profile.id === savedProfile)) profileId = savedProfile;
    } catch { /* This page can still use the default selection. */ }
    ensureSelectedProfile();
    restoreTrainingContext();
    restoreUndo();
    suggestSet();
    restoreDraft();
    render();
    updateSyncUi();
    void syncNow();
    // Login, logout and account switch destroy the previous business view.
    // Only the newly verified scope may populate it; in-flight results are
    // already rejected by the epoch checks in persist/merge/performSync.
    function resetAccountState(){
      try{stopEditing();}catch{}
      health.resetScope();
      syncState='idle';syncTimeLabel='';syncErrors=[];syncFailures=0;nextSyncAt=0;lastSyncSuccess=0;
      cloudSummary={sets:0,profiles:[],rejected:0,undelivered:0,at:0};
      selectedSet=null;lastSaved=null;sportContext=null;movementId='';sourceId='';pickerPoint=null;recordReturn=null;
      drafts.clear();
      for(const [key,value] of loadDrafts())drafts.set(key,value);
      refresh();
      profileId='';
      ensureSelectedProfile();
      resetChoice();
      suggestSet();
      restoreDraft();
      render();
      updateSyncUi();
      void syncNow({interactive:true});
    }
    if(typeof window.EasyAccountScope?.onChange==='function')window.EasyAccountScope.onChange(resetAccountState);
    // A resolved conflict owns its local overlay: the journal outbox entry must
    // be retired so the next sync cannot re-arm the same operation under its
    // original id. The conflict record keeps both versions for audit.
    function settleSyncConflict(id,choice){
      if(!['keep_both','keep_server','keep_local'].includes(choice))return;
      let pair;try{pair=JSON.parse(id);}catch{return;}
      if(!Array.isArray(pair)||pair.length!==2||typeof pair[0]!=='string'||typeof pair[1]!=='string')return;
      const key=itemKey(pair[0],pair[1]);
      try{
        const next=readData(aliases),queue=readSyncQueue(next);
        if(!Object.hasOwn(queue,key))return;
        delete queue[key];
        commitLocal(next,[],queue);
        data=next;
        updateSyncUi();
      }catch{}
    }
    window.EasyJournalConflictSettlement=settleSyncConflict;
    // A resolved conflict can leave new operations queued in the account cache,
    // which the journal's own outbox does not see. Push them right away.
    window.addEventListener('easy-sync-conflict-settled',()=>{nextSyncAt=0;void syncNow({interactive:true});});

    return {
      recoverySnapshot(){
        if(!storageReadable||!canRecord())return null;
        return {
          profileId,
          otherSportsCount:data.sports.filter(s=>s.profileId===profileId).length,
          sets:data.sets.filter(s=>s.profileId===profileId).map(s=>({
            id:s.id,movementId:s.movementId,equipmentId:s.equipmentId??null,day:s.day,
            recordedAt:s.recordedAt??null,setType:s.setType??'unknown',rir:s.rir??null,
            reps:s.reps,movementName:s.movementName||movement(s.movementId)?.name||'',note:s.note||''
          }))
        };
      },
      recoveryCalibrations(){
        if(!canRecord())return [];
        const allowed=window.EasyRecoveryEngine?.MUSCLES||{};
        const saved=readConvenience()[JSON.stringify(['muscle-recovery-v1',profileId])];
        return Array.isArray(saved)?saved.filter(x=>x&&typeof x==='object'&&Object.hasOwn(allowed,x.muscleId)&&['sore','reset'].includes(x.type)&&Number.isFinite(x.timestamp)).slice(-120):[];
      },
      saveRecoveryCalibration(muscleId,type){
        const allowed=window.EasyRecoveryEngine?.MUSCLES||{};
        if(!canRecord()||isSaving()||!Object.hasOwn(allowed,muscleId)||!['sore','reset'].includes(type))return false;
        const key=JSON.stringify(['muscle-recovery-v1',profileId]),saved=readConvenience()[key];
        const current=Array.isArray(saved)?saved.filter(x=>x&&typeof x==='object'&&Object.hasOwn(allowed,x.muscleId)&&['sore','reset'].includes(x.type)&&Number.isFinite(x.timestamp)):[];
        return writeConvenience(key,[...current,{muscleId,type,timestamp:Date.now()}].slice(-120));
      },
      syncNow(options){return syncNow(options);},
      trashList(){return (Array.isArray(data._localTrash)?data._localTrash:[]).filter(x=>x&&(x.set||x.sport||x.body)&&Number.isFinite(x.deletedAt)&&Date.now()-x.deletedAt<30*86400000).map(x=>{const person=data.profiles.find(p=>p.id===(x.set?.profileId??x.sport?.profileId??x.body?.profileId))?.name||'未找到人员';if(x.sport)return{id:x.id,kind:'sport',day:x.sport.day,person,summary:(x.sport.sportName||'其它运动')+' · '+(x.sport.durationMinutes??'—')+' 分钟',deletedAt:x.deletedAt};if(x.body)return{id:x.id,kind:'body',day:x.body.day,person,summary:'身体记录'+(x.body.weight!=null?' · '+x.body.weight+' kg':''),deletedAt:x.deletedAt};return{id:x.id,kind:'set',day:x.set.day,person,summary:(x.set.movementName||movement(x.set.movementId)?.name||'训练组')+' · '+(x.set.weight??'—')+' kg × '+(x.set.reps??'—'),deletedAt:x.deletedAt};}).reverse();},
      async restoreTrash(id){let ops=[];const ok=await persist(next=>{ops=[];const entries=Array.isArray(next._localTrash)?next._localTrash:[];const entry=entries.find(x=>x.id===id);if(!entry||Date.now()-entry.deletedAt>=30*86400000)throw new JournalError('该记录已恢复或超过保留期');if(entry.sport){const s=entry.sport;if(!activeProfiles(next).some(p=>p.id===s.profileId))throw new JournalError('原训练人不可用，请先恢复人员档案');if(next.sports.some(x=>x.id===s.id))throw new JournalError('原运动记录已经存在，不重复恢复');const restored={...s,id:newId(),updatedAt:newId()};next.sports.push(restored);ops=[GymRecordCore.sportOperation(restored)];}else if(entry.body){const b=entry.body;if(!activeProfiles(next).some(p=>p.id===b.profileId))throw new JournalError('原训练人不可用，请先恢复人员档案');if(next.bodyStats.some(x=>x.profileId===b.profileId&&x.day===b.day))throw new JournalError('当天身体记录已经存在，不覆盖现有记录');const restored={...b,updatedAt:newId()};next.bodyStats.push(restored);ops=[GymRecordCore.bodyOperation(restored)];}else{const s=entry.set;if(!activeProfiles(next).some(p=>p.id===s.profileId))throw new JournalError('原训练人不可用，请先恢复人员档案');if(next.sets.some(x=>x.id===s.id))throw new JournalError('原训练组已经存在，不重复恢复');if(!movement(s.movementId))throw new JournalError('原训练动作不可用，请先核对动作');const restored={...s,id:newId(),updatedAt:newId()};next.sets.push(restored);ops=[GymRecordCore.setOperation(restored)];}next._localTrash=entries.filter(x=>x.id!==id);},controls.feedback,()=>ops);if(ok)render();return ok;},
      resumeSwitch(ctx){
        if(isSaving()||ctx.profileId!==profileId||!movement(ctx.moveId)||ctx.journalDate>localDate()||(!ctx.day&&ctx.journalDate!==localDate()))return false;
        journalDate=ctx.journalDate;backfillMode=journalDate<localDate();showPane('log');chooseMovement(ctx.moveId,ctx.id||'');return true;
      },
      switchContext(moveId,pointId,date=journalDate){
        if(!movement(canonicalExercise(moveId))||!GymRecordCore.validDate(date)||date>localDate()||!canRecord())return null;
        const id=canonicalExercise(moveId),day=executionPlan(profileId,date);
        const planned=(day.isFreeDay?[]:day.moves||[]).find(m=>canonicalExercise(m.id)===id||m.altId&&canonicalExercise(m.altId)===id);
        const alternatives=planned?[canonicalExercise(planned.id),planned.altId&&canonicalExercise(planned.altId)].filter(x=>x&&x!==id):[];
        return {id:pointId,moveId:id,alternatives,profileId,journalDate:date};
      },
      mapSuggestions(){
        if(!canRecord())return {title:'',items:[]};
        const date=localDate(),day=executionPlan(profileId,date),status=GymPlans.planStatus(day,progressFor(profileId,date),canonicalExercise);
        const pending=status.moves.filter(x=>x.target==null||x.done<x.target).map(x=>{
          const point=planPointFor(x.move.id,x.move.pointId,date,{fallbackFirst:true});
          return point?{id:point.id,moveId:canonicalExercise(x.move.id),name:x.move.name,code:point.code,progress:x.target==null?'':x.actual+'/'+x.target}:null;
        }).filter(Boolean);
        if(pending.length)return {title:'今日待练',items:pending.slice(0,4),pendingIds:[...new Set(pending.map(p=>p.id))]};
        const seen=new Set(),recent=[];
        for(const set of [...personSets()].filter(s=>s.day<=date).sort((a,b)=>b.day.localeCompare(a.day)).slice(0,250)){
          const id=pointIdOf(set),point=points.get(id),move=movement(set.movementId);
          if(!point||!move||seen.has(id)||!(linkedMoves.get(id)||[]).some(m=>m.id===move.id))continue;
          seen.add(id);recent.push({id,moveId:move.id,name:move.name,code:point.code,progress:''});if(recent.length===3)break;
        }
        return {title:'最近使用',items:recent};
      },
      equipmentContext(pointId,moveId,recordDay=journalDate){
        const personName=person()?.name||'未选训练人';
        const id=aliases.get(moveId)??moveId;
        const point=points.get(pointId), fixed=point?.weightMode??movement(id)?.mode??null;
        const saved=fixed?null:readConvenience()[JSON.stringify(['weighing',pointId,id])];
        const mode=fixed??(Object.hasOwn(weightTypes,saved)?saved:null);
        const entries=personSets().filter(s=>s.day<=recordDay&&pointIdOf(s)===pointId&&(!id||s.movementId===id)&&(!mode||s.mode===mode));
        const last=entries.reduce((best,s)=>!best||s.day>=best.day?s:best,null);
        return {personId:profileId,personName,modeConfirmed:Boolean(mode),mode:mode?weightTypes[mode]?.name:'计重方式待确认',last:last?dateLabel(last.day)+' · '+setText(last):'',lastValue:last?setText(last):''};
      },
      // Diagnostics stay free of raw account ids, profile ids and names: a support
      // report must never disclose who the person is. Counts and state are enough
      // to tell "no record" from "records not yet shown".
      diagnostic(){const access=window.EasyAccountAccess?.current?.();return {queue:queueCount(),sync:syncState,lastSyncSuccess:lastSyncSuccess||null,failures:syncFailures,errors:[...syncErrors],account:{active:Boolean(access?.owner),role:access?.role??null},selected:{chosen:Boolean(profileId),sets:personSets().length},cloud:{sets:cloudSummary.sets,rejected:cloudSummary.rejected,undelivered:cloudSummary.undelivered,hasProfiles:cloudSummary.profiles.length>0},records:{profiles:data.profiles.length,sets:data.sets.length,sports:data.sports.length,bodyStats:data.bodyStats.length},schema:1};},
      updateBlocked() {
        // Level 1 only: a write in flight must never be interrupted by a version switch.
        if(savingSet||savingSport||pendingCount||measurements.writing())return true;
        return false;
      },
      updateSoftBlocked() {
        // Level 2: drafts and entry modes are written to local storage on every input, so an explicit
        // update may still proceed after the state snapshot. Selection and browsing never block.
        if(sportContext||backfillMode||health.hasDrafts()||measurements.hasDrafts()||drafts.has(draftKey()))return true;
        return false;
      },
      captureUpdateState() {saveTrainingContext();return {profileId,journalDate,backfillMode,pane,plan:plans.capture?.(),historyDate,calendarMonth,historyMove,healthDate:health.captureDate(),measurementDate:measurements.captureDate(),measurementOrigin,reportRange:get('report-range').value,reportStart:get('report-start').value,reportEnd:get('report-end').value,scroll:scroll.scrollTop};},
      returnFromMeasurements(){
        if(isSaving()||pane!=='measurements')return false;
        const origin=measurementOrigin;measurementOrigin=null;
        const next=origin?.profileId===profileId&&['log','plan','health','history','data'].includes(origin.pane)?origin.pane:'data';
        showPane(next);render();
        if(next==='health'&&origin?.healthDate)health.restoreDate(origin.healthDate);
        if(origin?.profileId===profileId)requestAnimationFrame(()=>{if(pane===next)scroll.scrollTop=origin.scroll||0;});
        return true;
      },
      restoreUpdateState(s) {
        if(isSaving()||!s||!['log','history','data','recovery','plan','measurements','health'].includes(s.pane))return;
        showPane(s.pane);if(s.profileId&&s.profileId!==profileId){render();return;}
        if(s.pane==='history'){
          historyMove=typeof s.historyMove==='string'?s.historyMove:'';
          const validDay=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&x<=localDate();
          const d=s.historyDate||s.historyDay;if(validDay(d))historyDate=d;else historyDate=latestHistoryDate();
          if(/^\d{4}-\d{2}$/.test(s.calendarMonth||''))calendarMonth=s.calendarMonth;
          if(['week','previous','30','all','custom'].includes(s.reportRange)){
            get('report-range').value=s.reportRange;get('report-custom').hidden=s.reportRange!=='custom';
            get('report-start').value=s.reportStart||'';get('report-end').value=s.reportEnd||'';
          }
        }else if(s.pane==='plan'){plans.restore?.(s.plan);}else if(s.pane==='log'){
          backfillMode=Boolean(s.backfillMode&&GymRecordCore.validDate(s.journalDate)&&s.journalDate<localDate());
          journalDate=backfillMode?s.journalDate:localDate();recordReturn=null;movementId='';sourceId='';resetChoice();
        }
        render();
        if(s.pane==='health'&&s.healthDate)health.restoreDate(s.healthDate);
        if(s.pane==='measurements'){
          if(GymRecordCore.validDate(s.measurementDate)&&s.measurementDate<=localDate())measurements.setDay(s.measurementDate);
          measurementOrigin=s.measurementOrigin?.profileId===profileId?s.measurementOrigin:null;
        }
        const key=positionKey();requestAnimationFrame(()=>{if(positionKey()===key)scroll.scrollTop=Number(s.scroll)||0;});
      },
      finishRecording,
      openPane,
      deviceHealthStatus:measurements.deviceStatus,
      openDeviceMeasurements(){
        if (!measurements.deviceStatus().visible || !openPane('measurements')) return false;
        measurements.openPreferred();
        return true;
      },
      venueState(){return {id:venueId(),venues:venueList()};},
      selectVenue(id){return setVenue(id);},
      addVenue(name){return setVenue(newId(),name);},
      navigationState(){
        const sport=Boolean(sportContext), strength=Boolean(movement(movementId));
        const recording=pane==='log'&&canRecord()&&(sport||strength);
        const date=journalDate===localDate()?'今天':dateLabel(journalDate);
        const context=[person()?.name??'训练人',date,...(sport?[]:[(points.get(sourceId)??externalPoint(sourceId))?.code??'未标器械'])].join(' · ');
        return {pane,recording,context,journalDate,backfillMode,profileId,hasMap:!venueId()};
      },
      writing(){return Boolean(savingSet||savingSport||pendingCount);},
      open(record, moveId, recordDay) {
        if(isSaving())return;refresh();
        if (record) {
          if (viewingArchived) selectProfile(activeProfiles()[0]?.id ?? '');
          const moves = linkedMoves.get(record.id) ?? [];
          pickerPoint = moves.length ? record : null;
          showPane('log');
          const today = localDate();
          journalDate = GymRecordCore.validDate(recordDay) && recordDay < today ? recordDay : today;
          backfillMode = journalDate < today;
          sourceId = record.id;
          movementId = moves.some(move => move.id === moveId) ? moveId
            : moves.length === 1 ? moves[0].id : moves.length > 1 ? '' : `equipment:${record.id}`;
          resetChoice();
          scroll.scrollTop = 0;
          if (!movementId && pickerPoint && canRecord()) openPicker();
          else {
            controls['entry-heading'].focus({ preventScroll: true });
            revealEntry();
          }
        } else {
          pickerPoint = null;
          if (!updateToday()) render();
        }
        void syncNow();
      },
    };
  }

  class JournalError extends Error {}

  let journal;
  window.GymJournal = {
    getSuggestedMoves,
    mount(options) { journal = mount(options); },
    open(record, moveId, recordDay) { journal?.open(record, moveId, recordDay); },
    finishRecording(){return journal?.finishRecording()??false;},
    openPane(pane){return journal?.openPane(pane)??false;},
    openHistoryDay(day){return journal?.openHistoryDay?.(day)??false;},
    deviceHealthStatus(){return journal?.deviceHealthStatus()??null;},
    openDeviceMeasurements(){return journal?.openDeviceMeasurements()??false;},
    venueState(){return journal?.venueState()??{id:'',venues:[]};},
    selectVenue(id){return journal?.selectVenue(id)??false;},
    addVenue(name){return journal?.addVenue(name)??false;},
    navigationState(){return journal?.navigationState()??{pane:'log',recording:false,context:'',journalDate:null,backfillMode:false};},
    writing(){return journal?.writing()??false;},
    updateBlocked(){return journal?.updateBlocked()??true;},
    updateSoftBlocked(){return journal?.updateSoftBlocked()??true;},
    diagnostic(){return journal?.diagnostic()??null;},
    resumeSwitch(ctx){return journal?.resumeSwitch(ctx)??false;},
    switchContext(moveId,pointId,date){return journal?.switchContext(moveId,pointId,date)??null;},
    mapSuggestions(){return journal?.mapSuggestions()??{title:'',items:[]};},
    equipmentContext(pointId,moveId,recordDay){return journal?.equipmentContext(pointId,moveId,recordDay)??null;},
    recoverySnapshot(){return journal?.recoverySnapshot()??null;},
    recoveryCalibrations(){return journal?.recoveryCalibrations()??[];},
    saveRecoveryCalibration(muscleId,type){return journal?.saveRecoveryCalibration(muscleId,type)??false;},
    syncNow(options){return journal?.syncNow?.(options)??Promise.resolve();},
    trashList(){return journal?.trashList()??[];},
    restoreTrash(id){return journal?.restoreTrash(id)??Promise.resolve(false);},
    captureUpdateState(){return journal?.captureUpdateState();},
    restoreUpdateState(s){journal?.restoreUpdateState(s);},
    returnFromMeasurements(){return journal?.returnFromMeasurements()??false;},
  };
})();
