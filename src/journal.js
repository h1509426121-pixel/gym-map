(() => {
  const storageKey = 'gym-map-training-v1';
  const measurementsKey = 'gym-map-measurements-v1';
  const measurementsMigratedKey = 'gym-map-measurements-migrated-v1';
  const legacyBackupKey = 'gym-map-measurements-legacy-backup-v2';
  const profileKey = 'gym-map-selected-trainee';
  const sportPresets = ['羽毛球', '网球', '普拉提', '跑步', '游泳', '瑜伽', '骑行', '爬坡'];
  const sportIntensityLabels = { light: '轻松', medium: '中等', high: '高强度' };
  const syncConfig = {
    url: 'https://imamiqvdqyhhxbzabnao.supabase.co',
    publishableKey: 'sb_publishable_fHXqlbBUM2WFbl2mHdja6w_AqmoT0bW',
    defaultPasscode: 'gym-frj3sy',
    connectedKey: 'gym-map-sync-connected-v1',
    seqKey: 'gym-map-sync-seq-v1',
    queueKey: 'gym-map-sync-queue-v1',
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

  function readData(aliases) {
    const raw = localStorage.getItem(storageKey);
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
    const draftStorageKey='easy-pro-training-drafts-v1';
    function loadDrafts(){try{const entries=JSON.parse(localStorage.getItem(draftStorageKey)||'[]');return GymRecordCore.readDraftRows(entries);}catch{return new Map();}}
    const drafts = loadDrafts();
    function persistDrafts(){try{localStorage.setItem(draftStorageKey,JSON.stringify([...drafts]));}catch{window.dispatchEvent(new Event('easy-storage-warning'));/* Current session draft remains available. */}}
    function dropDraft(key){drafts.delete(key);persistDrafts();}
    const convenienceKey='easy-pro-convenience-v1';
    function readConvenience(){try{const v=JSON.parse(localStorage.getItem(convenienceKey)||'{}');return v&&typeof v==='object'&&!Array.isArray(v)?v:{};}catch{return {};}}
    function writeConvenience(key,value){try{const v=readConvenience();if(value===null)delete v[key];else v[key]=value;localStorage.setItem(convenienceKey,JSON.stringify(v));return true;}catch{return false;}}
    const setupKey=()=>JSON.stringify(['setup',profileId,sourceId]);
    const contextKey=(id=profileId,date=journalDate)=>JSON.stringify(['training-context',id,date]);
    const undoKey=(id=profileId,date=journalDate)=>JSON.stringify(['undo',id,date]);
    function saveTrainingContext(){
      if(pane==='log'&&profileId&&journalDate===localDate()&&movementId&&canRecord()){const key=contextKey(),old=readConvenience()[key],binding=currentPlanBinding();const value={movementId,sourceId,active:true,...(binding===undefined?{}:{planMoveId:binding})};if(JSON.stringify(old)!==JSON.stringify(value))writeConvenience(key,value);}
    }
    function restoreTrainingContext({fallback=null}={}){
      const v=readConvenience()[contextKey()];
      const choice=v?.active!==false&&v&&movement(v.movementId)?v:fallback;
      movementId=choice&&movement(choice.movementId)?choice.movementId:'';
      sourceId=movementId&&points.has(choice?.sourceId)?choice.sourceId:'';
      setPlanLink(choice&&Object.hasOwn(choice,'planMoveId')?choice.planMoveId:undefined);
    }
    let recordReturn=null;
    function finishRecording(){
      if(savingSet||savingSport||pendingCount)return false;
      if(journalDate===localDate()&&profileId)writeConvenience(contextKey(),{active:false});
      const origin=backfillMode?null:recordReturn;recordReturn=null;movementId='';sourceId='';selectedSet=null;recordContext=null;planLink=null;backfillMode=false;journalDate=localDate();residentIds=[];clearSportForm();if(origin?.profileId===profileId&&origin.pane!=='log')showPane(origin.pane);resetChoice();const pos=origin?.profileId===profileId?origin.scroll:0;requestAnimationFrame(()=>{scroll.scrollTop=pos||0;});return true;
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
    let planLink=null; // actor/day/actual action/point scoped.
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
    let statusTimer;
    let pendingCount = 0;
    let savingSet = false;
    const isSaving=()=>Boolean(savingSet||savingSport||pendingCount);
    let persistQueue = Promise.resolve();

    element.innerHTML = `
      <div class="journal-toolbar">
        <nav class="journal-tabs" aria-label="训练记录">
          <button id="journal-show-log" type="button" aria-pressed="true" aria-controls="journal-log">记训练</button>
          <button id="journal-show-plan" type="button" aria-pressed="false" aria-controls="journal-plan-panel">周计划</button>
          <button id="journal-show-history" type="button" aria-pressed="false" aria-controls="journal-history-panel">历史</button>
          <button id="journal-show-measurements" type="button" aria-pressed="false" aria-controls="journal-measurements">身体</button>
          <button id="journal-show-health" type="button" aria-pressed="false" aria-controls="journal-health" hidden>营养</button>
        </nav>
      </div>
      <dialog class="journal-picker journal-profile-manager" id="journal-profile-manager" aria-labelledby="journal-profile-manager-title">
        <div class="journal-picker-head">
          <h2 id="journal-profile-manager-title">训练人</h2>
          <button class="ep-icon-button" type="button" id="journal-close-profiles" aria-label="关闭">×</button>
        </div>
        <div id="journal-profile-list"></div><button type="button" class="journal-quiet ep-add-person" id="journal-add-profile">＋ 添加训练人</button><details id="journal-inactive-profiles" hidden><summary>旧档案与归档人员</summary><div id="journal-inactive-list"></div><button type="button" class="journal-quiet ep-delete-action" id="journal-clean-inactive">清理旧档案及记录</button></details>
        <form class="journal-inline-form" id="journal-profile-form" hidden>
          <label for="journal-profile-name">训练人姓名</label>
          <input type="text" id="journal-profile-name" maxlength="24" required>
          <label for="journal-profile-template">基础训练计划</label>
          <select id="journal-profile-template"><option value="balanced">通用均衡</option><option value="he">力量与卧推进阶</option><option value="yu">臀腿与全身均衡</option></select>
          <button class="journal-quiet" type="submit" id="journal-save-profile">添加训练人</button>
          <button class="journal-quiet" type="button" id="journal-cancel-profile-rename" hidden>取消改名</button>
        </form>
        <p class="journal-feedback" id="journal-profile-feedback" role="status"></p>
      </dialog>
      <section class="journal-sync" id="journal-sync" aria-label="云端同步">
        <div class="journal-sync-row">
          <div>
            <p class="journal-sync-status" id="journal-sync-status" role="status"></p>
            <p class="journal-history-meta" id="journal-sync-detail" hidden></p><p class="journal-history-meta">训练与体测同步 · 健康仅本机</p>
          </div>
          <div class="journal-sync-actions">
            <button class="journal-quiet" type="button" id="journal-sync-now">立即同步</button>
          </div>
        </div>
      </section>
      <section id="journal-log" class="journal-log" aria-labelledby="journal-heading">
        <div id="journal-backfill-warning" class="journal-backfill-warning" hidden><strong>补记模式：<span id="journal-backfill-date"></span></strong><button type="button" class="journal-quiet" id="journal-exit-backfill">退出补记</button></div>
        <details class="journal-card ep-warmup" id="journal-warmup" hidden>
          <summary class="ep-warmup-bar"><span class="ep-warmup-title"><strong id="journal-warmup-summary">热身</strong></span><button type="button" class="journal-quiet ep-warmup-btn" id="journal-warmup-done">完成</button></summary>
          <ul id="journal-warmup-list" class="ep-warmup-list"></ul>
        </details>
        <div class="journal-day-head">
          <div>
            <h2 id="journal-heading">今天训练</h2>
            <strong id="journal-today-title" class="plan-banner-title" hidden></strong>
            <p id="journal-log-date" class="journal-history-meta"></p>
          </div>
          <div class="journal-log-actions">
            <button class="journal-quiet" id="journal-return-today" type="button" hidden>回到今天</button>
            <button class="journal-quiet" id="journal-pick-map" type="button" hidden>从地图选器械</button>
            
            <button class="journal-quiet" id="journal-quick-body" type="button" hidden>记身体数据</button>
          </div>
        </div>
        <div id="journal-day-moves" class="journal-day-moves" aria-label="当天已练动作" hidden></div>
        <section id="journal-plan-banner" class="journal-plan-banner" aria-label="当天训练计划" hidden></section>
        <div class="ep-extra-action"><button class="journal-quiet ep-text-action" id="journal-open-picker" type="button" aria-haspopup="dialog"><span aria-hidden="true" class="ep-plus"></span>添加动作</button></div>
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
                <button type="button" data-sport-adjust="-10" aria-label="减少 10 分钟">−</button>
                <input type="number" id="journal-sport-duration" min="1" max="600" step="1" inputmode="numeric" placeholder="60">
                <button type="button" data-sport-adjust="10" aria-label="增加 10 分钟">＋</button>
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
              <button class="journal-primary" id="journal-save-sport" type="submit">保存其它运动</button>
              <button class="journal-quiet" id="journal-cancel-sport-edit" type="button" hidden>取消编辑</button>
            </div>
            <p class="journal-feedback" id="journal-sport-feedback" role="status" aria-live="polite"></p>
          </form>
        </section>
        <section id="journal-day-sports" class="journal-card journal-day-sports" aria-label="当天其它运动记录" hidden></section>
        <section id="journal-entry" class="journal-card journal-entry" aria-labelledby="journal-entry-heading" hidden>
          <div class="journal-card-head">
            <div>
              <h3 id="journal-entry-heading" tabindex="-1"></h3><p class="journal-history-meta" id="journal-form-context" hidden></p>
              <button type="button" class="journal-quiet journal-history-meta" id="journal-source-label" hidden></button>
              <button type="button" class="journal-quiet ep-alt-switch" id="journal-alt-switch" hidden></button>
              <p class="journal-history-meta" id="journal-edit-label" hidden></p>
            </div>
            <div class="ep-active-goal"><span class="journal-badge" id="journal-active-count"></span><small id="journal-active-goal"></small><button type="button" class="journal-quiet" id="journal-add-one" hidden>＋ 加一组</button></div>
          </div>
          <section class="journal-last" id="journal-last" aria-label="上次训练"></section>
          <form class="journal-form" id="journal-set-form" hidden>
            <div class="journal-setup">
              <div class="journal-mode-row" id="journal-source-row" hidden>
                <label for="journal-source">器材</label>
                <select id="journal-source"></select>
              </div>
              <details class="journal-mode-options" id="journal-mode-options"><summary>计重设置</summary><div class="journal-mode-row">
                <label for="journal-mode">重量记法</label>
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
            <details id="journal-machine-settings" class="journal-machine-settings" hidden><summary id="journal-machine-summary">器械个人设置</summary><div class="easy-settings-grid"><label>座椅<input id="journal-seat" maxlength="32" placeholder="档位或位置"></label><label>靠背 / 其他<input id="journal-backrest" maxlength="64" placeholder="靠背、握距等"></label><label id="journal-weight-step-row">重量步长（kg）<input id="journal-weight-step" type="number" inputmode="decimal" min="0.01" max="100" step="any" placeholder="按实际器械填写"><small class="journal-history-meta">留空使用通用加减值</small></label><button id="journal-save-machine" type="button" class="journal-quiet">保存设置</button><span class="journal-history-meta" id="journal-machine-feedback" role="status">本机记忆 · 按人员及器械区分</span></div></details>
            <div class="journal-weights">
              <div class="journal-field" id="journal-weight-field">
                <label for="journal-weight"><span id="journal-weight-label">重量（kg）</span></label>
                <div class="journal-plusminus">
                  <button type="button" aria-label="减轻重量" data-adjust="weight" data-direction="-1">−</button>
                  <input id="journal-weight" type="number" min="0" max="2000" step="0.01" inputmode="decimal" placeholder="—">
                  <button type="button" aria-label="增加重量" data-adjust="weight" data-direction="1">+</button>
                </div>
              </div>
              <div class="journal-field">
                <label for="journal-reps"><span id="journal-reps-label">次数</span></label>
                <div class="journal-plusminus">
                  <button type="button" aria-label="减少次数" data-adjust="reps" data-direction="-1">−</button>
                  <input id="journal-reps" type="number" min="1" max="999" step="1" inputmode="numeric" placeholder="—">
                  <button type="button" aria-label="增加次数" data-adjust="reps" data-direction="1">+</button>
                </div>
              </div>
            </div>
            <button type="button" class="journal-quiet journal-repeat-set" id="journal-repeat-set" hidden>沿用今天上一组</button>
            <div id="journal-actions-slot">
              <div id="journal-entry-dock" class="journal-entry-dock" hidden>
                 <div class="journal-dock-meta">
                <p class="journal-record-context" id="journal-record-context"></p>
                </div>
                <div class="journal-actions journal-entry-actions">
                  <button class="journal-primary" id="journal-save-set" type="submit" form="journal-set-form">完成第 1 组</button>
                  <button class="journal-quiet" id="journal-cancel-edit" type="button" hidden>取消编辑</button>
                </div>
                <div class="journal-save-feedback">
                  <p class="journal-feedback" id="journal-feedback" role="status" aria-live="polite"></p>
                  <button class="journal-quiet" id="journal-undo" type="button" hidden>撤销上一组</button>
                </div>
              </div>
            </div>
            <p class="journal-history-meta" id="journal-value-origin" hidden></p>
          </form>
          <section id="journal-completed" class="journal-completed" aria-label="这个动作已完成的组" hidden></section>
        </section>
        <p id="journal-empty-log" class="journal-empty">选一个动作，就能开始记组。</p>
      </section>
      <section id="journal-history-panel" class="journal-card journal-history" aria-labelledby="journal-history-heading" hidden>
        <div class="journal-card-head">
          <div>
            <h2 id="journal-history-heading" class="ep-visually-hidden" tabindex="-1">训练数据概览</h2>
          </div>
        </div>
        <div id="journal-data-overview" class="easy-week-grid" aria-label="本周训练与最新体重"></div><details class="journal-card easy-week" id="journal-week-report"><summary>训练趋势</summary><div class="easy-report-filters"><label for="journal-report-range">时间范围</label><select id="journal-report-range"><option value="week">本周</option><option value="previous">上周</option><option value="30">近30天</option><option value="all">全部</option><option value="custom">自选日期</option></select><div id="journal-report-custom" hidden><label>开始<input type="date" id="journal-report-start"></label><label>结束<input type="date" id="journal-report-end"></label></div></div><div id="journal-week-report-content"></div></details>
        <details class="journal-card" id="journal-health-insights"><summary>健康趋势</summary><div id="health-data-date-row" class="health-date-line"><label for="health-data-date">补录日期</label><input type="date" id="health-data-date"><button id="health-data-today" class="journal-quiet" type="button">今天</button></div><p id="health-data-feedback" class="journal-history-meta" role="status"></p></details>
        <details class="journal-calendar-wrap" id="journal-calendar-wrap"><summary>历史训练 · 日历</summary><section class="journal-calendar" aria-label="训练月历">
          <div class="journal-calendar-head">
            <button class="journal-quiet" id="journal-calendar-prev" type="button" aria-label="上个月">‹</button>
            <div class="journal-calendar-selects">
              <select id="journal-calendar-year" aria-label="训练年份"></select>
              <select id="journal-calendar-month" aria-label="训练月份"></select>
            </div>
            <button class="journal-quiet" id="journal-calendar-next" type="button" aria-label="下个月">›</button>
          </div>
          <div id="journal-calendar-days" class="journal-calendar-days" role="group" aria-label="按日查看训练记录"></div>
          <p class="journal-calendar-legend"><span>● 力量训练</span><span class="legend-sport">◆ 其它运动</span><span>灰 · 无记录</span></p>
        </section></details>
        <div class="journal-card-head journal-history-day">
          <p class="journal-history-meta" id="journal-summary" aria-live="polite"></p>
          <div class="journal-actions">
            <button class="journal-quiet journal-step" id="journal-history-prev" type="button" aria-label="上一次训练日">‹</button>
            <button class="journal-quiet journal-step" id="journal-history-next" type="button" aria-label="下一次训练日">›</button>
            <button class="journal-quiet" id="journal-backfill" type="button" aria-label="补记这一天">＋ 记录</button>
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
        <button class="journal-quiet" id="journal-open-sport" type="button">＋ 其它运动</button>
        <input id="journal-movement-search" type="search" placeholder="搜索动作或器械" aria-label="搜索动作或器械">
        <div class="journal-picker-list" id="journal-picker-list"></div>
        <div class="journal-picker-footer">
          <button class="journal-quiet" id="journal-add-movement" type="button" aria-expanded="false" aria-controls="journal-movement-form">＋ 自定义动作</button>
          <form class="journal-inline-form" id="journal-movement-form" hidden>
            <label for="journal-movement-name">动作名称</label>
            <input type="text" id="journal-movement-name" maxlength="48" placeholder="例如上斜哑铃卧推" required>
            <button class="journal-quiet" type="submit" id="journal-save-movement">使用此动作</button>
            <p class="journal-feedback" id="journal-movement-feedback" role="status"></p>
          </form>
        </div>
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
      <p class="journal-device-note" id="journal-device-note" hidden></p>
      <footer class="journal-person-dock" id="journal-person-dock" aria-label="训练人">
        <div id="journal-profile" class="journal-profile-choices" role="group" aria-label="选择训练人"></div>
        <button class="journal-quiet journal-people-manage" type="button" id="journal-manage-profiles" aria-label="添加或管理训练人" aria-haspopup="dialog">＋<span>管理</span></button>
      </footer> `;

    const scroll = node('div', 'journal-scroll');
    scroll.id = 'journal-scroll';
    scroll.append(...element.childNodes);
    element.append(scroll);
    // Backfill context is fixed above the content scroll owner, not inside it.
    element.insertBefore(scroll.querySelector('#journal-backfill-warning'),scroll);
    const planStartDock = node('div', 'ep-plan-start-dock');
    planStartDock.hidden = true;
    element.append(planStartDock);

    const get = name => element.querySelector('#journal-' + name) ?? document.getElementById('journal-'+name);
    const controls = Object.fromEntries([
      'profile', 'mode', 'weight', 'reps', 'last', 'history', 'feedback',
      'save-set', 'entry-heading', 'cancel-edit', 'set-form', 'profile-form', 'profile-name',
      'movement-form', 'movement-name', 'add-movement',
      'summary', 'active-count', 'weight-field', 'weight-label', 'copy-day', 'export-day',
      'export-all', 'export-feedback', 'copy-fallback', 'copy-text',
      'log', 'log-date', 'day-moves', 'entry', 'empty-log', 'edit-label', 'completed', 'undo',
      'history-panel', 'show-log', 'show-history', 'open-picker', 'picker', 'picker-list', 'movement-search',
      'source-label', 'source-row', 'source', 'value-origin', 'return-today', 'reps-label',
      'history-movement', 'correction', 'correction-form', 'correction-profile', 'correction-date',
      'correction-move', 'correction-point', 'correction-handling', 'correction-feedback',
      'sync-status', 'sync-now', 'device-note',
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
    peopleDialog.innerHTML='<div class="journal-picker-head"><h2>切换训练人</h2><button type="button" class="journal-quiet" data-close-people>关闭</button></div><div id="journal-person-list" class="easy-person-list"></div><button type="button" class="journal-quiet" data-manage-people>管理训练人</button><button type="button" id="easy-open-settings" class="journal-quiet" aria-label="软件设置与版本">软件设置</button>';
    document.body.append(peopleDialog);
    let residentIds=[],recentPeople=[];try{const saved=readConvenience()['recent-people'];if(Array.isArray(saved))recentPeople=saved.filter(v=>typeof v==='string').slice(0,30);}catch{}
    function showPeople(){if(savingSet||savingSport||pendingCount)return;renderPeopleList();if(!peopleDialog.open)peopleDialog.showModal();}
    function renderPeopleList(){
      const list=get('person-list');list.replaceChildren();
      const profiles=activeProfiles().slice().sort((a,b)=>{const rank=p=>p.id===profileId?-1:(recentPeople.indexOf(p.id)<0?100:recentPeople.indexOf(p.id));return rank(a)-rank(b);});
      for(const p of profiles){const button=rowButton(p.name,'choosePerson',p.id);button.setAttribute('aria-pressed',String(p.id===profileId));list.append(button);}
    }
    peopleDialog.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;if(b.hasAttribute('data-close-people'))peopleDialog.close();else if(b.id==='easy-open-settings'){peopleDialog.close();}else if(b.hasAttribute('data-manage-people')){peopleDialog.close();get('manage-profiles').click();}else if(b.dataset.choosePerson&&(b.dataset.choosePerson===profileId||switchTrainingPerson(b.dataset.choosePerson)))peopleDialog.close();});
    document.getElementById('easy-person-menu').addEventListener('click',showPeople);
    let pressTimer=null,longPressed=false;
    avatar.addEventListener('pointerdown',e=>{if(e.button!==0)return;longPressed=false;pressTimer=setTimeout(()=>{longPressed=true;showPeople();},500);});
    for(const type of ['pointerup','pointercancel','pointerleave'])avatar.addEventListener(type,()=>{clearTimeout(pressTimer);pressTimer=null;});
    avatar.addEventListener('contextmenu',e=>{e.preventDefault();clearTimeout(pressTimer);longPressed=true;showPeople();});
    avatar.addEventListener('click',()=>{if(longPressed){longPressed=false;return;}if(savingSet||savingSport||pendingCount)return;const profiles=activeProfiles();if(profiles.length===2&&!viewingArchived){switchTrainingPerson(profiles.find(p=>p.id!==profileId).id);}else showPeople();});
    document.getElementById('easy-finish-recording').addEventListener('click',()=>window.EasyProBack?.());
    document.body.append(get('profile-manager'));
    document.getElementById('easy-settings-scroll')?.prepend(get('sync'));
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

    const activeProfiles = (source = data) => source.profiles.filter(profile => profile.id !== self.id && !profile.archived);
    const person = () => data.profiles.find(profile => profile.id === profileId);
    const canRecord = () => Boolean(storageReadable&&person() && !viewingArchived && activeProfiles().some(profile => profile.id === profileId));
    const updateDock = () => { dock.hidden = pane !== 'log' || controls.entry.hidden; planStartDock.hidden = pane !== 'log' || !dock.hidden || !get('sport-entry').hidden || !planStartDock.childElementCount; };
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
      const actor=planProfile(id,source);
      if(!GymPlans.recordPlanTransition(actor,before,after,today))return;
      const byId=new Map(source.plans.filter(p=>p.profileId===id&&GymRecordCore.isPlanVersion(p)).map(p=>[p.id,p]));
      for(const version of actor.planVersions){
        const key='plan:'+id+':revision:'+version.from,prev=byId.get(key);
        if(prev&&JSON.stringify(prev.version)===JSON.stringify(version))continue;
        const item={...prev,entryType:'planVersion',id:key,profileId:id,version,updatedAt:newId()};
        source.plans=source.plans.filter(p=>planItemId(p)!==key);source.plans.push(item);
      }
    }
    const sportText = sport => {
      const parts = [sport.sportName];
      if (sport.durationMinutes != null) parts.push(`${sport.durationMinutes} 分钟`);
      if (sport.intensity && sportIntensityLabels[sport.intensity]) parts.push(sportIntensityLabels[sport.intensity]);
      if (sport.note) parts.push(sport.note);
      return parts.join(' · ');
    };
    const mirrorMeasurements = source => { try{if(localStorage.getItem(measurementsMigratedKey))localStorage.setItem(measurementsKey,JSON.stringify(source.bodyStats));}catch{window.dispatchEvent(new Event('easy-storage-warning'));} };
    const bodyKeys = ['weight', 'bodyFat','skeletalMuscle', 'chest', 'waist', 'hips'];
    const sameBodyValues = (first, second) => bodyKeys.every(key => (first?.[key] ?? null) === (second?.[key] ?? null));

    async function saveBodyEntry(targetProfileId, targetDay, values, expected) {
      const targetFeedback = get('measurements')?.querySelector('#measure-feedback') ?? controls.feedback;
      return persist(next => {
        if (!activeProfiles(next).some(p => p.id === targetProfileId)) throw new JournalError('训练人已归档，请核对后重试。');
        const index = next.bodyStats.findIndex(item => item.profileId === targetProfileId && item.day === targetDay);
        const current = index >= 0 ? next.bodyStats[index] : null;
        if (!sameBodyValues(current, expected)) {
          throw new JournalError('当天记录已在其他设备或标签页更改，请重新选择日期后再保存。');
        }
        if (index >= 0) next.bodyStats.splice(index, 1);
        if (values) {
          next.bodyStats.push({
            ...current,
            entryType: 'body',
            id: `body:${targetProfileId}:${targetDay}`,
            profileId: targetProfileId,
            day: targetDay,
            ...values,
            updatedAt: newId(),
          });
        }
      }, targetFeedback);
    }

    async function saveCustomDay(targetProfileId, weekday, dayPlan, targetFeedback = controls.feedback, expected) {
      return persist(next => {
        if (!activeProfiles(next).some(profile => profile.id === targetProfileId)) {
          throw new JournalError('请选择有效的训练人。');
        }
        if(expected!==undefined&&JSON.stringify(customDaysFor(targetProfileId,next)?.[weekday]??null)!==expected)throw new JournalError('当天计划已更新，请重新打开编辑。');
        const actor=next.profiles.find(p=>p.id===targetProfileId),before=GymPlans.getWeekPlan(actor,customDaysFor(targetProfileId,next)).days;
        const itemId = `plan:${targetProfileId}:${weekday}`;
        const legacy=next.plans.some(plan=>plan.profileId===targetProfileId&&plan.entryType!=='planDay'&&plan.days?.[weekday]);
        // A normal per-day template overrides an older bundled plan without touching other weekdays.
        const chosen=dayPlan??(legacy?GymPlans.getDayPlan(next.profiles.find(p=>p.id===targetProfileId),null,weekday):null);
        next.plans = next.plans.filter(plan => planItemId(plan) !== itemId);
        if (chosen) {
          next.plans.push({
            entryType: 'planDay',
            id: itemId,
            profileId: targetProfileId,
            weekday: Number(weekday),
            dayPlan:chosen,
            updatedAt: newId(),
          });
        }
        savePlanTransition(next,targetProfileId,before,GymPlans.getWeekPlan(actor,customDaysFor(targetProfileId,next)).days,localDate());
      }, targetFeedback);
    }

    async function resetCustomPlan(targetProfileId,expected) {
      return persist(next => {
        if (!activeProfiles(next).some(profile => profile.id === targetProfileId)) {
          throw new JournalError('请选择有效的训练人。');
        }
        if(expected!==undefined&&JSON.stringify(customDaysFor(targetProfileId,next))!==expected)throw new JournalError('周计划已更新，请核对后再恢复。');
        const actor=next.profiles.find(p=>p.id===targetProfileId),before=GymPlans.getWeekPlan(actor,customDaysFor(targetProfileId,next)).days;
        next.plans = next.plans.filter(plan => plan.profileId !== targetProfileId||GymRecordCore.isPlanVersion(plan));
        savePlanTransition(next,targetProfileId,before,GymPlans.getWeekPlan(actor,customDaysFor(targetProfileId,next)).days,localDate());
      });
    }

    // Daily and weekly views consume exactly the same raw/valid record projection.
    function progressFor(targetProfileId,date){
      const sets=indexedTraining().days.get(JSON.stringify([targetProfileId,date]))??emptyList;
      const sports=data.sports.filter(s=>s.profileId===targetProfileId&&s.day===date);
      const bodyLogged=data.bodyStats.some(b=>b.profileId===targetProfileId&&b.day===date);
      return GymRecordCore.trainingProgress(sets,sports,bodyLogged,mode=>Boolean(weightTypes[mode]?.field),id=>aliases.get(id)??id);
    }
    function weekProgressFor(targetProfileId,weekDates){
      return Object.fromEntries(Object.entries(weekDates).map(([dow,date])=>[dow,progressFor(targetProfileId,date)]));
    }


    // Health v2: local-only, independent of training sync.
    const health = (() => {
      const root = get('health');
      const key = 'gym-map-health-local-v1';
      const metrics = [
        ['energy','热量','kcal',10000,.1],['protein','蛋白质','g',1000,.1],
        ['carb','碳水','g',1500,.1],['fat','脂肪','g',1000,.1],
        ['water','饮水','ml',10000,1],['sleep','睡眠','小时',24,0.1],
        ['steps','步数','步',100000,1],['trainingMinutes','力量训练耗时','分钟',600,1],['vegetables','蔬菜','g',5000,1],
        ['fruit','水果','g',5000,1],['fiber','膳食纤维','g',150,0.1]
      ];
      const macros=metrics.slice(0,4);
      const el = id => root.querySelector('#health-' + id)||document.getElementById('health-'+id);
      root.innerHTML = `
        <section class="journal-card health-card">
          <div class="journal-card-head"><div><h2 id="journal-health-title" class="ep-visually-hidden">营养</h2><p class="journal-history-meta" id="health-person" hidden></p></div><span class="journal-badge">健康仅本机</span></div>
          <div class="health-date-line"><button type="button" class="journal-quiet" id="health-prev" aria-label="上一天">‹</button><input id="health-day" aria-label="健康记录日期" type="date"><button type="button" class="journal-quiet" id="health-next" aria-label="下一天">›</button><button type="button" class="journal-quiet" id="health-today">今天</button></div>
          
          
          <p id="health-activity-today" class="journal-history-meta" hidden></p>
          <div class="health-quick-nav" aria-label="身体记录" hidden><button type="button" class="journal-quiet" id="health-quick-body">记身体数据<span class="ep-chevron" aria-hidden="true"></span></button></div>
          <p id="health-error" class="journal-feedback" role="status"></p><div id="health-toast" class="health-toast" aria-hidden="true" hidden></div>
          <details id="health-settings"><summary>营养与个人目标</summary>
            <form id="health-profile" class="health-fields">
              <label>身高（cm）<input id="health-height" type="number" min="120" max="230" step="0.1" inputmode="decimal" required></label>
              <label>出生年份<input id="health-birth-year" type="number" min="1900" max="2100" step="1" inputmode="numeric" placeholder="用于估算年龄" required></label>
              <label>性别（代谢公式）<select id="health-sex" required><option value="">请选择</option><option value="m">男</option><option value="f">女</option></select></label>
              <label>参考体重（kg）<input id="health-weight" type="number" min="30" max="250" step="0.1" inputmode="decimal" placeholder="无身体记录时填写"></label>
              <label>体重来源<select id="health-weight-mode"><option value="auto">优先同步身体记录</option><option value="manual">使用手动参考体重</option></select></label>
              <p id="health-weight-source" class="journal-history-meta health-wide"></p>
              <label class="health-wide">日常活动<select id="health-activity"><option value="1.2">久坐、很少运动</option><option value="1.45">久坐工作＋规律健身</option><option value="1.6">日常活动较多＋规律健身</option><option value="1.75">高活动量</option></select></label>
              <label class="health-wide">当前目标<select id="health-goal"><option value="maintain">维持塑形</option><option value="cut">减脂保肌</option><option value="gain">增肌增重</option></select></label>
              <details class="health-wide health-advanced"><summary>高级目标设置</summary><div class="health-fields">
              <label hidden>步数目标<input id="health-steps-goal" type="number" min="1000" max="30000" step="100" inputmode="numeric" value="4000" required></label>
              <label>热量调整（kcal）<input id="health-offset" type="number" min="-500" max="500" step="50" placeholder="按目标默认"></label><label>脂肪供能比例（%）<input id="health-fat-percent" type="number" min="20" max="35" step="1" value="30" required></label><label>额外饮水（ml）<input id="health-extra-water" type="number" min="0" max="2000" step="50" inputmode="numeric" value="0" required></label>
              </div></details>
              <label class="health-wide health-check"><input id="health-adult" type="checkbox" required>确认适用于一般健康成年人的参考算法</label>
              <button class="journal-primary health-wide" type="submit">保存个人目标</button>
            </form>
            <p id="health-basis" class="journal-history-meta"></p><button type="button" class="journal-quiet" id="health-apply-today" hidden>将今日目标更新为当前设置</button><p class="journal-history-meta">热量为成人模型估算。特殊健康状况、妊娠及哺乳期不适用。</p>
          </details>
        </section>
        <section class="journal-card health-card" id="health-water-card">
          <div class="journal-card-head"><h3>饮水</h3><span class="journal-history-meta" id="health-day-note"></span></div>
          <div class="health-water"><div><div id="health-water-count" class="health-water-count">未记录</div><progress id="health-water-progress" class="health-progress" max="100" value="0" aria-label="基础饮水参考进度" hidden></progress></div><div class="health-water-actions">
            <button type="button" id="health-water-primary" data-water="555" class="journal-quiet">＋555 ml</button><button type="button" id="health-custom-water" data-water="0" class="journal-quiet" hidden></button><button type="button" id="health-undo" class="journal-quiet" hidden>撤销</button></div></div><details class="health-compact-detail" id="health-water-more"><summary>其他容量</summary><div class="health-water-actions health-water-presets"><button type="button" data-water="100" class="journal-quiet">＋100</button><button type="button" data-water="250" class="journal-quiet">＋250</button><button type="button" data-water="500" class="journal-quiet">＋500</button><button type="button" data-water="555" class="journal-quiet">＋555</button></div><form id="health-water-pref" class="health-inline-form"><label for="health-water-capacity">常用杯量（ml）</label><div><input id="health-water-capacity" type="number" min="1" max="2000" step="1" inputmode="numeric" placeholder="例如 350"><button type="submit" class="journal-quiet">记住</button></div></form></details>

        </section>
        <section class="journal-card health-card" id="health-food-card">
          <div class="journal-card-head"><h3>每日饮食</h3></div>
          <div id="health-summary" class="health-summary" aria-live="polite"></div><div id="health-recent-chips" class="health-recent-chips" aria-label="常吃"></div>
          <div id="health-meals"></div><button type="button" class="journal-quiet" id="health-undo-meal" disabled hidden>撤销餐食修改</button>
          
          <details id="health-food-details" class="health-add-food"><summary><span class="ep-text-action"><span aria-hidden="true" class="ep-plus"></span>＋ 其他食物</span></summary><div id="health-macros-extra" class="health-summary health-secondary-metrics" aria-label="其他营养指标"></div><details class="health-compact-detail" id="health-food-library"><summary>常用组合与昨日复用</summary><div class="health-fields"><button type="button" class="journal-quiet health-wide" id="health-copy-meals" hidden>复用昨日饮食</button><label>最近食物<select id="health-recent"><option value="">选择食物</option></select></label><label>收藏组合<select id="health-favorite"><option value="">选择组合</option></select></label><button type="button" class="journal-quiet" id="health-use-favorite">添加收藏组合</button><button type="button" class="journal-quiet" id="health-save-favorite">收藏当天组合</button></div></details><form id="health-food-form" class="health-fields">
            <label class="health-wide">名称<input id="health-food-name" maxlength="80" placeholder="如牛奶、鸡腿饭" required></label>
            <label>餐次<select id="health-food-meal"><option>早餐</option><option>午餐</option><option>晚餐</option><option>加餐</option></select></label>
            <label>计量基准<select id="health-food-unit"><option value="100g">每100克</option><option value="portion">每份</option><option value="bottle">每瓶</option><option value="scoop">每勺</option></select></label>
            <label><span id="health-food-quantity-label">实际克数</span><input id="health-food-quantity" type="number" min=".1" max="3000" step=".1" value="100" required inputmode="decimal"></label>
            <details id="health-food-nutrition" class="health-wide health-compact-detail" open><summary>营养数据</summary><div class="health-fields"><label class="health-wide">来源<select id="health-food-source"><option value="label">包装营养标签</option><option value="estimate">手动估算</option></select></label>
            ${macros.map(([id,label,unit,max])=>'<label>基准'+label+'（'+unit+'）<input id="health-food-'+id+'" type="number" min="0" max="'+max+'" step="any" inputmode="decimal"></label>').join('')}</div></details>
            <p id="health-food-preview" class="health-wide health-advice" aria-live="polite"></p>
            <button class="journal-primary" type="submit" id="health-food-save">添加</button><button class="journal-quiet" type="button" id="health-food-reset">清空</button>
          </form></details>
        </section>
        <details class="journal-card health-card" id="health-sleep-card"><summary id="health-sleep-summary">睡眠</summary><form id="health-quick-sleep" class="health-inline-form"><label for="health-sleep-hours">时长（小时）</label><div><input id="health-sleep-hours" type="number" min="0" max="24" step="0.1" inputmode="decimal" placeholder="如 7.5" required><button class="journal-primary" type="submit">保存</button></div></form><details class="health-compact-detail"><summary hidden>按入睡和起床时间计算</summary>
          <form id="health-sleep-form" hidden class="health-fields"><label>入睡<input id="health-bed" type="time" required></label><label>起床<input id="health-wake" type="time" required></label><label>夜间清醒（分钟）<input id="health-awake" type="number" min="0" max="600" step="1" value="0" required></label><button type="submit" class="journal-primary">计算并保存</button></form>
          </details><p class="journal-history-meta" id="health-sleep-details"></p></details>
        <section class="journal-card health-card health-more">
          <details id="health-manual-details"><summary>独立补充记录</summary><p class="journal-history-meta">与餐食分开累计，仅补充未逐餐记录的营养总量。</p><form id="health-log" class="health-fields">
            ${metrics.map(([id,label,unit,max,step]) => (id==='trainingMinutes'?'<label hidden style="display:none">':'<label>')+label+'（'+unit+'）<input id="health-log-'+id+'" type="number" min="0" max="'+max+'" step="'+step+'" inputmode="decimal" placeholder="未记录"><span class="health-field-target" id="health-target-'+id+'"></span></label>').join('')}
            <button class="journal-primary health-wide" type="submit">保存当天记录</button>
          </form>
          
          <button type="button" class="journal-quiet" id="health-delete-day">删除当天健康记录</button></details>
          <details class="health-compact-detail" id="health-review-details"><summary>健康趋势与复盘</summary><button type="button" id="health-body-link" class="journal-quiet" hidden>记录身体数据</button><div id="health-review"></div><div id="health-trend"></div><p class="journal-history-meta">体脂秤存在测量误差。缺失不补零；改变热量策略或训练量需要本人确认。</p><p class="journal-history-meta">异常胸痛、头晕、心悸或气短时停止训练并及时就医。</p></details>
          <details class="health-compact-detail" hidden><summary>最近7天记录</summary><div id="health-history"></div></details>
          <details class="health-compact-detail" id="health-legacy-backup"><summary>旧版健康备份兼容</summary><div class="journal-actions"><button type="button" class="journal-quiet" id="health-reload">重新读取</button><button type="button" class="journal-quiet" id="health-export">导出备份</button><button type="button" class="journal-quiet" id="health-import">导入备份</button><input type="file" id="health-import-file" accept=".json,application/json" hidden></div><p class="journal-history-meta">健康记录暂存本机。换手机或清理浏览器前，请导出备份；导入仅补充缺失日期，不覆盖已有记录。</p></details></section>`;
      const legacyBackup=el('legacy-backup');document.getElementById('easy-restore-panel').before(legacyBackup);
      const healthInsights=get('health-insights');healthInsights.append(el('sleep-card'),el('review-details'));
      el('settings').closest('.health-card').after(el('food-card'),el('water-card'));
      const nutritionSettings=node('details','ep-nutrition-settings');nutritionSettings.id='health-nutrition-settings';nutritionSettings.append(node('summary',null,'营养设置'),el('settings'),el('manual-details'));root.append(nutritionSettings);
      let active = '', healthDate = localDate(), state = {}, current = null, storageOk = true, waterUndo = null, lastToday='', mealUndo=null, editingFood=null;
      const waterUndos=new Map(),mealUndos=new Map();let quantityByUnit={},lastFoodUnit='100g';
      const healthDraftKey='easy-pro-health-drafts-v1';
      let savedDrafts={};try{savedDrafts=JSON.parse(localStorage.getItem(healthDraftKey)||'{}')||{};}catch{}
      let draftMaps=null;
      function persistHealthDrafts(){if(!draftMaps)return;try{localStorage.setItem(healthDraftKey,JSON.stringify(Object.fromEntries(Object.entries(draftMaps).map(([k,v])=>[k,[...v]]))));}catch{window.dispatchEvent(new Event('easy-storage-warning'));}}
      class HealthDraftMap extends Map {
        constructor(name){super();const rows=savedDrafts[name];if(Array.isArray(rows))for(const row of rows)if(Array.isArray(row)&&typeof row[0]==='string'&&row[1]&&typeof row[1]==='object')super.set(row[0],row[1]);}
        set(k,v){super.set(k,v);persistHealthDrafts();return this;}
        delete(k){const changed=super.delete(k);if(changed)persistHealthDrafts();return changed;}
      }
      const manualDrafts=new HealthDraftMap('manual'),foodDrafts=new HealthDraftMap('food'),profileDrafts=new HealthDraftMap('profile'),sleepDrafts=new HealthDraftMap('sleep');
      draftMaps={manual:manualDrafts,food:foodDrafts,profile:profileDrafts,sleep:sleepDrafts};
      const captureFields=form=>Array.from(form.querySelectorAll('input,select,textarea')).filter(x=>x.id).map(x=>[x.id,x.type==='checkbox'?x.checked:x.value]);
      const restoreFields=fields=>{if(!Array.isArray(fields))return;for(const row of fields){if(!Array.isArray(row)||typeof row[0]!=='string'||!row[0].startsWith('health-'))continue;const [id,v]=row,x=document.getElementById(id);if(x?.matches('#health-profile input,#health-profile select,#health-sleep-form input')){if(x.type==='checkbox')x.checked=Boolean(v);else x.value=String(v);}}};
      for(const ev of ['input','change']){el('profile').addEventListener(ev,()=>{if(active)profileDrafts.set(active,captureFields(el('profile')));});el('sleep-form').addEventListener(ev,()=>{if(active&&healthDate)sleepDrafts.set(manualKey(),captureFields(el('sleep-form')));});}
      const manualKey=()=>JSON.stringify([active,healthDate]);
      function rememberManual(id){if(!active||!healthDate)return;const draft=manualDrafts.get(manualKey())||{};draft[id]=el('log-'+id).value;manualDrafts.set(manualKey(),draft);}
      function forgetManual(id){const k=manualKey(),draft=manualDrafts.get(k);if(!draft)return;const next={...draft};delete next[id];if(!Object.keys(next).length)manualDrafts.delete(k);else manualDrafts.set(k,next);}
      const safe = n => typeof n === 'number' && Number.isFinite(n);
      const fmt = n => safe(n)?Math.round(n*10)/10 + '':'—';
      function load() {
        try {
          const raw=localStorage.getItem(key),parsed=raw?JSON.parse(raw):{};
          if(!parsed||Array.isArray(parsed)||typeof parsed!=='object')throw Error();
          for(let i=0;i<localStorage.length;i++){
            const k=localStorage.key(i);if(!k?.startsWith(key+':'))continue;
            const [kind,encoded,date]=k.slice(key.length+1).split(':'),id=decodeURIComponent(encoded||'');
            if(!id||!['profile','day','library'].includes(kind))continue;
            const v=JSON.parse(localStorage.getItem(k));
            if(!Object.prototype.hasOwnProperty.call(parsed,id))Object.defineProperty(parsed,id,{value:{profile:null,records:{}},enumerable:true,writable:true,configurable:true});
            const entry=parsed[id];entry.records??={};
            if(kind==='profile')entry.profile=v;
            else if(kind==='library')entry.library=v;
            else if(/^\d{4}-\d{2}-\d{2}$/.test(date||'')){if(v===null)delete entry.records[date];else entry.records[date]=v;}
          }
          storageOk=true;return parsed;
        }
        catch { storageOk = false; return {}; }
      }
      let toastTimer;
      function message(s,error=false){
        el('error').textContent=s;el('error').dataset.state=error?'error':'success';
        if(pane==='history')el('data-feedback').textContent=s;
        const toast=el('toast');clearTimeout(toastTimer);toast.textContent=s;toast.hidden=!s;toast.dataset.state=error?'error':'success';
        if(s)toastTimer=setTimeout(()=>{toast.hidden=true;},error?7000:2500);
      }
      function savePart(kind,expected,value,date){
        if(!storageOk||!active||person()?.id!==active||!canRecord()){message('当前无法保存，请重新读取档案。',true);return false;}
        try{
          const latest=load();if(!storageOk)throw Error();
          const existing=kind==='profile'?latest[active]?.profile:kind==='library'?latest[active]?.library:(latest[active]?.records||{})[date];
          if(JSON.stringify(existing??null)!==JSON.stringify(expected??null)){message('这项记录已在另一页面修改，请先重新读取。',true);return false;}
          const itemKey=key+':'+kind+':'+encodeURIComponent(active)+(kind==='day'?':'+date:'');
          localStorage.setItem(itemKey,JSON.stringify(value??null));state=load();return storageOk;
        }catch{message('保存失败，请检查浏览器存储空间。',true);return false;}
      }
      function profile() { return state[active]?.profile || null; }
      function records() { return state[active]?.records || {}; }
      const dayRow=()=>records()[healthDate]||null, meals=()=>Array.isArray(dayRow()?.meals)?dayRow().meals:[], library=()=>state[active]?.library||null;
      function weightInfo(p) {
        if (!p) return {value:null,label:'请先完成个人目标设置'};
        const rows = data.bodyStats.filter(b=>b.profileId===active && safe(b.weight)&&b.weight>=30&&b.weight<=250&&b.day<=localDate()).sort((a,b)=>b.day.localeCompare(a.day));
        if(p.weightMode!=='manual' && rows.length){const today=new Date(localDate()+'T12:00:00');today.setDate(today.getDate()-6);const recent=rows.filter(b=>b.day>=localDate(today));if(new Set(recent.map(b=>b.day)).size>=7){return {value:recent.reduce((a,b)=>a+b.weight,0)/recent.length,label:'近7日体重平均值'};}return {value:rows[0].weight,label:'身体记录 · '+rows[0].day};}
        return {value:safe(p.weight)?p.weight:null,label:'手动参考体重'};
      }
      function calculate(p,w) {
        if(!p || !p.adult || !safe(w)||w<30||w>250||!safe(p.height)||p.height<120||p.height>230||!['m','f'].includes(p.sex)||![1.2,1.45,1.6,1.75].includes(p.activity)||!['maintain','cut','gain'].includes(p.goal))return null;
        const age=Number(localDate().slice(0,4))-p.birthYear;
        if(!Number.isInteger(p.birthYear)||age<18||age>100)return null;
        const bmr=10*w+6.25*p.height-5*age+(p.sex==='m'?5:-161);
        const offset=safe(p.energyOffset)&&p.energyOffset>=-500&&p.energyOffset<=500?p.energyOffset:({maintain:0,cut:-200,gain:150}[p.goal]);
        const ratio=safe(p.fatPercent)&&p.fatPercent>=20&&p.fatPercent<=35?p.fatPercent/100:.30;
        const energy=Math.round((bmr*p.activity+offset)/50)*50;
        const protein=Math.round(w*1.8),fat=Math.round(energy*ratio/9),carb=Math.round((energy-4*protein-9*fat)/4);
        if(energy<1200||carb<0)return null;
        return {modelVersion:3,ageEstimate:age,energy,protein,carb,fat,bmi:Math.round(w/(p.height/100)**2*10)/10,maintenance:Math.round(bmr*p.activity),bmr:Math.round(bmr),water:(p.sex==='m'?1700:1500)+(p.extraWater||0),sleep:8,steps:p.steps||4000,vegetables:400,fruit:250,fiber:28,w:Math.round(w*10)/10,proteinLow:Math.round(w*1.6),proteinHigh:Math.round(w*2)};
      }
      function fillSettings() {
        // Never infer private measurements or sex from a person's name.
        const p=profile()||{};
        el('birth-year').max=String(Number(localDate().slice(0,4))-18);
        el('birth-year').min=String(Number(localDate().slice(0,4))-100);
        for(const [id,val] of Object.entries({height:p.height??'', 'birth-year':p.birthYear??'',sex:p.sex??'',weight:p.weight??'','weight-mode':p.weightMode||'auto',activity:p.activity||1.45,goal:p.goal||'maintain','steps-goal':p.steps||4000,'extra-water':p.extraWater??0,offset:p.energyOffset??'','fat-percent':p.fatPercent??30})) el(id).value=String(val);
        el('adult').checked=!!p.adult;
        el('settings').open=false;
      }
      function shiftDate(d,n){const t=new Date(d+'T12:00:00');t.setDate(t.getDate()+n);return localDate(t);}
      function rangeFor(id,t){if(!t)return null;if(id==='protein')return [t.proteinLow,t.proteinHigh];if(id==='sleep')return [7,9];if(['energy','carb','fat'].includes(id))return [Math.round(t[id]*.9),Math.round(t[id]*1.1)];if(id==='vegetables')return [300,500];if(id==='fruit')return [200,350];if(id==='fiber')return [25,30];return safe(t[id])?[t[id],t[id]]:null;}
      function renderTargets(){
        const info=weightInfo(profile());current=calculate(profile(),info.value);
        const todayRow=records()[localDate()];el('apply-today').hidden=!(current&&todayRow&&JSON.stringify(todayRow.target??null)!==JSON.stringify(current));
        el('weight-source').textContent=info.value==null?'请先填写参考体重或记录身体数据。':info.label+' · '+fmt(info.value)+' kg';
        el('basis').textContent=current?'当前依据：BMI '+fmt(current.bmi)+' · 基础代谢约 '+current.bmr+' kcal · 维持约 '+current.maintenance+' kcal · 目标 '+current.energy+' kcal。按出生年份估算年龄 '+current.ageEstimate+' 岁（生日误差最多1岁）及活动系数。':'可直接记录；按需填写出生年份等资料，计算个人参考目标。';
        const saved=records()[healthDate],target=saved?.target??(healthDate===localDate()?current:null),v=saved?.values||{},summary=el('summary'),extra=el('macros-extra'),focusMetric=summary.contains(document.activeElement)?document.activeElement.dataset.metric:null;summary.replaceChildren();extra.replaceChildren();
        const projection=GymRecordCore.mealProjection(meals());
        for(const [id,label,unit] of metrics.slice(0,6)){
          const value=v[id],r=rangeFor(id,target),item=node('button','health-metric health-metric-action');
          item.type='button';item.dataset.healthJump=id==='water'?'water-card':id==='sleep'?'sleep-card':'food-card';
          item.dataset.metric=id;item.dataset.empty=String(!safe(value));
          item.append(node('span','journal-history-meta',label),node('strong','health-number',safe(value)?fmt(value):'—'));if(safe(value))item.append(node('small','journal-history-meta',unit));if(projection[id]?.missing){const note=safe(saved?.nutritionOverride?.[id])?'手动总量 · 有未填餐食':projection[id].known>0?'已知 '+fmt(projection[id].known)+' '+unit+' · 未完整':'部分餐食未填';item.append(node('small','journal-history-meta',note));}
          if(r&&r.every(safe)){item.append(node('small','journal-history-meta','参考 '+(r[0]===r[1]?fmt(r[0]):fmt(r[0])+'–'+fmt(r[1]))+' '+unit));
          }else if(target)item.append(node('small','journal-history-meta','无当日目标'));if(!['water','sleep'].includes(id)){const goal=target?.[id];if(safe(goal)&&goal>0&&safe(value)){const bar=node('progress','health-macro-progress');bar.max=goal;bar.value=Math.min(value,goal);bar.setAttribute('aria-label',label+'参考目标进度');item.append(bar);}summary.append(item);}
          extra.hidden=true;
        }
        if(focusMetric)summary.querySelector('[data-metric="'+focusMetric+'"]')?.focus({preventScroll:true});
        for(const [id,,unit] of metrics){const r=rangeFor(id,target);el('target-'+id).textContent=r&&r.every(safe)?'参考 '+(r[0]===r[1]?fmt(r[0]):fmt(r[0])+'–'+fmt(r[1]))+' '+unit:'';}
        const d=healthDate||localDate(),plan=GymPlans.resolveDayPlan(planProfile(active),customDaysFor(active),d),sets=data.sets.filter(x=>x.profileId===active&&x.day===d),sports=data.sports.filter(x=>x.profileId===active&&x.day===d);
        el('activity-today').textContent=(d===localDate()?'今日计划：':'按当前周计划参考：')+plan.title+' · '+(sets.length?'已登记 '+sets.length+' 组':'暂无训练登记')+' · '+(safe(v.steps)?fmt(v.steps)+' 步':'步数未记录')+(sports.length?' · '+sports.map(x=>x.sportName).join('、'):'');
        const pg=el('water-progress');pg.hidden=!target||!safe(v.water);pg.max=target?.water||100;pg.value=Math.min(v.water||0,pg.max);
        el('next').disabled=d>=localDate();el('data-date').max=localDate();el('data-date').value=d;
        renderReview();
      }
      function renderReview(){
        const box=el('review');box.replaceChildren();const days=Array.from({length:14},(_,i)=>shiftDate(localDate(),-i)),recent=days.map(d=>records()[d]?.values||{});
        const average=id=>{const v=recent.map(r=>r[id]).filter(safe);return {n:v.length,mean:v.length?v.reduce((s,x)=>s+x,0)/v.length:null};};
        for(const [id,label,unit] of [['sleep','睡眠均值','小时'],['energy','登记热量均值','kcal'],['protein','登记蛋白均值','g'],['steps','步数均值','步']]){const z=average(id);box.append(node('p','health-review-line',label+' · '+(z.n?fmt(z.mean)+' '+unit:'—')+'（'+z.n+'/14 天）'));}
        const start=shiftDate(localDate(),-6),aerobicEntries=data.sports.filter(s=>s.profileId===active&&s.day>=start&&s.day<=localDate()&&['medium','high'].includes(s.intensity)&&safe(s.durationMinutes)&&/跑步|游泳|骑行|爬坡|羽毛球|网球|快走|有氧|椭圆|划船/.test(s.sportName));
        const aerobic=aerobicEntries.reduce((s,x)=>s+x.durationMinutes*(x.intensity==='high'?2:1),0);
        box.append(node('p','health-review-line','近7日中等强度等效有氧 · '+(aerobicEntries.length?fmt(aerobic)+' 分钟':'暂无符合条件的登记')+'；长期参考 150 分钟（高强度按2倍时长折算）'));
        const all=data.bodyStats.filter(x=>x.profileId===active&&x.day<=localDate()).sort((a,b)=>a.day.localeCompare(b.day));
        const weightMap=new Map(all.filter(x=>safe(x.weight)).map(x=>[x.day,x.weight]));
        const window=Array.from({length:28},(_,i)=>{const d=shiftDate(localDate(),i-27);return {day:d,value:weightMap.get(d)??null};});
        const last=window.slice(-7).map(x=>x.value).filter(safe),before=window.slice(-14,-7).map(x=>x.value).filter(safe);
        const reviewStart=shiftDate(localDate(),-13),split=shiftDate(localDate(),-6);
        const waist=all.filter(x=>x.day>=reviewStart&&safe(x.waist));
        const waistOld=waist.filter(x=>x.day<split),waistNew=waist.filter(x=>x.day>=split);
        const waistDelta=waistOld.length&&waistNew.length?waistNew.at(-1).waist-waistOld.at(-1).waist:null;
        box.append(node('p','health-review-line','两周腰围对比 · '+(safe(waistDelta)?(waistDelta>=0?'+':'')+fmt(waistDelta)+' cm（各周最近实测）':'数据不足')));
        const comparable=new Map();
        for(const s of data.sets){
          if(s.profileId!==active||s.day<reviewStart||s.day>localDate()||s.setType==='warmup'||!safe(s.weight)||!Number.isInteger(s.reps)||!s.equipmentId||s.mode==='assisted'||/估计|待确认|待核/.test(s.note??''))continue;
          const k=JSON.stringify([s.movementId,s.equipmentId,s.mode,s.reps,!!s.perSide]);
          const g=comparable.get(k)||{name:s.movementName||s.movementId,old:null,recent:null};
          const period=s.day<split?'old':'recent';
          if(g[period]===null||s.weight>g[period])g[period]=s.weight;
          comparable.set(k,g);
        }
        const paired=[...comparable.values()].filter(g=>g.old!==null&&g.recent!==null),up=paired.filter(g=>g.recent>g.old).length,down=paired.filter(g=>g.recent<g.old).length;
        box.append(node('p','health-review-line','可比较力量表现 · '+(paired.length?paired.length+' 个同器械/次数组合，提高 '+up+'、持平 '+(paired.length-up-down)+'、下降 '+down:'数据不足')));
        let advice='暂不调整策略：继续记录两周体重、饮食与睡眠。';
        if(last.length>=4&&before.length>=4&&average('energy').n>=10&&average('sleep').n>=7){
          const delta=last.reduce((s,x)=>s+x,0)/last.length-before.reduce((s,x)=>s+x,0)/before.length;
          const sleep=average('sleep').mean;
          advice='两段7日已记录体重均值差 '+(delta>=0?'+':'')+fmt(delta)+' kg。';
          if(sleep<7)advice+='睡眠均值偏短，优先改善恢复，不急于加量或减少热量。';
          else if(safe(waistDelta)&&waistDelta<0&&paired.length&&down===0&&profile()?.goal==='cut')advice+='腰围下降且可比较力量未下降，可考虑维持当前减脂策略。';
          else if(paired.length&&down>up)advice+='部分同条件力量下降，先核对恢复和实际训练负荷。';
          else advice+='结合腰围、同条件力量与恢复复核；数据不足时维持策略。';
          advice+=' 不自动改变目标。';
        }
        box.append(node('p','health-advice',advice));
        const trend=el('trend');trend.replaceChildren(node('h4',null,'体重 · 近28天（kg）'));
        const v=window.map(x=>x.value).filter(safe);
        if(v.length<2)trend.append(node('p','journal-history-meta','实测记录不足，暂无法绘制趋势。'));
        else{
          const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');svg.setAttribute('viewBox','0 0 320 116');svg.setAttribute('role','img');svg.setAttribute('aria-label','近28日实测体重及连续7日移动均值');svg.classList.add('health-chart');
          const lo=Math.min(...v)-.3,hi=Math.max(...v)+.3,x=i=>30+i*280/27,y=w=>90-(w-lo)*74/(hi-lo);
          const add=(tag,attr)=>{const e=document.createElementNS(ns,tag);for(const [k,z] of Object.entries(attr))e.setAttribute(k,String(z));svg.append(e);return e;};
          for(const w of [lo,hi]){add('line',{x1:30,y1:y(w),x2:310,y2:y(w),stroke:'var(--line)'});add('text',{x:1,y:y(w)+4,fill:'var(--muted)','font-size':9}).textContent=fmt(w);}
          let prev=null;for(let i=0;i<28;i++){if(safe(window[i].value))add('circle',{cx:x(i),cy:y(window[i].value),r:2.4,fill:'var(--muted)'});const w=window.slice(i-6,i+1).map(q=>q.value);if(i<6||w.length!==7||!w.every(safe)){prev=null;continue;}const p={x:x(i),y:y(w.reduce((s,z)=>s+z,0)/7)};if(prev)add('line',{x1:prev.x,y1:prev.y,x2:p.x,y2:p.y,stroke:'var(--accent)','stroke-width':2});add('circle',{cx:p.x,cy:p.y,r:2,fill:'var(--accent)'});prev=p;}
          add('text',{x:30,y:109,fill:'var(--muted)','font-size':10}).textContent=window[0].day.slice(5);add('text',{x:310,y:109,'text-anchor':'end',fill:'var(--muted)','font-size':10}).textContent=window[27].day.slice(5);trend.append(svg,node('p','journal-history-meta','灰点：实测；蓝绿色线：连续7日均值；缺失不连线。'));
        }
        for(const [id,label,unit] of [['bodyFat','体脂率','%'],['skeletalMuscle','骨骼肌量','kg'],['waist','腰围','cm']]){const values=all.filter(x=>x.day>=window[0].day&&safe(x[id]));trend.append(node('p','health-review-line',label+' · '+(values.length?fmt(values.at(-1)[id])+unit+'（'+values.at(-1).day+'）'+(values.length>1?'；首末差 '+fmt(values.at(-1)[id]-values[0][id])+unit:''):'未记录')));}
      }
      const waterPrefKey=()=>JSON.stringify(['water-capacity',active]);
      function renderWaterPref(){const amount=readConvenience()[waterPrefKey()],button=el('custom-water'),primary=el('water-primary');const valid=Number.isInteger(amount)&&amount>=1&&amount<=2000;const showCustom=valid&&![100,250,500,555].includes(amount);button.hidden=!showCustom;button.dataset.water=valid?String(amount):'0';button.textContent=valid?'＋'+amount+' ml':'';if(primary)primary.hidden=showCustom;el('water-capacity').value=valid?String(amount):'';}
      el('water-pref').addEventListener('submit',e=>{e.preventDefault();if(!active||person()?.id!==active||!canRecord())return;const field=el('water-capacity'),amount=field.value===''?null:field.valueAsNumber;if(amount!==null&&(!Number.isInteger(amount)||amount<1||amount>2000))return;if(writeConvenience(waterPrefKey(),amount)){renderWaterPref();message('常用容量已记住，尚未记录饮水。');}else message('容量设置未保存。',true);});
      function updateWater() { const raw=el('log-water').value,saved=dayRow()?.values?.water;el('water-count').textContent=raw===''?'— ml':raw+' ml'+(safe(saved)&&Number(raw)===saved?'':' · 未保存');el('undo').disabled=!waterUndo;el('undo').hidden=!waterUndo; }
      function loadDay() {const row=records()[healthDate]?.values||{};for(const [id] of metrics)el('log-'+id).value=safe(row[id])?String(row[id]):'';const draft=manualDrafts.get(manualKey());if(draft){for(const [id,value] of Object.entries(draft))el('log-'+id).value=value;el('manual-details').open=true;el('nutrition-settings').open=true;}waterUndo=waterUndos.get(manualKey())||null;mealUndo=mealUndos.get(manualKey())||null;el('sleep-hours').value=el('log-sleep').value;resetFood(false);restoreFood();const sd=dayRow()?.sleepDetails;el('bed').value=sd?.bed||'';el('wake').value=sd?.wake||'';el('awake').value=sd?.awake??0;restoreFields(sleepDrafts.get(manualKey()));renderMeals();renderSleep();el('day-note').textContent=healthDate===localDate()?'':healthDate+' · 历史补录';renderWaterPref();updateWater();renderTargets();}
      function history() {
        const target=el('history');target.replaceChildren();
        const start=new Date(localDate()+'T12:00:00');start.setDate(start.getDate()-6);
        const dates=Array.from({length:7},(_,i)=>shiftDate(localDate(),-i));
        for(const d of dates){const row=records()[d]?.values||{};const b=node('button','journal-quiet health-history-row');b.type='button';b.append(node('strong',null,d),node('span','journal-history-meta',[safe(row.energy)?row.energy+' kcal':'',safe(row.protein)?row.protein+'g 蛋白':'',safe(row.water)?row.water+'ml 水':'',safe(row.sleep)?row.sleep+'h 睡眠':''].filter(Boolean).join(' · ')||(Object.keys(row).length?'已记其他指标':'未记录')));b.addEventListener('click',()=>chooseHealthDate(d));target.append(b);}
      }
      function render({resetDate=false}={}) {
        const available=Boolean(person()&&canRecord());healthInsights.hidden=!available;
        if(!available){root.hidden=true;return;}
        root.hidden=pane!=='health';
        const id=person().id;
        if(id!==active){if(active)healthViews.set(active,healthDate);active=id;healthDate=localDate();state=load();lastToday=localDate();el('day').max=localDate();el('day').value=healthDate;el('person').textContent=person().name;fillSettings();restoreFields(profileDrafts.get(active));if(profileDrafts.has(active)){el('nutrition-settings').open=true;el('settings').open=true;}loadDay();history();if(!storageOk)message('本地记录无法读取，已暂停写入。',true);else message('');}
        else {el('day').max=localDate();el('person').textContent=person().name;if((resetDate&&healthDate!==localDate())||(healthDate===lastToday&&lastToday!==localDate())){healthDate=localDate();el('day').value=healthDate;loadDay();history();}lastToday=localDate();renderTargets();}
      }
      el('profile').addEventListener('submit',e=>{
        e.preventDefault();if(!active||!canRecord()||!storageOk)return;
        const p={height:el('height').valueAsNumber,birthYear:el('birth-year').valueAsNumber,sex:el('sex').value,weight:el('weight').value===''?null:el('weight').valueAsNumber,weightMode:el('weight-mode').value,activity:Number(el('activity').value),goal:el('goal').value,steps:el('steps-goal').valueAsNumber,extraWater:el('extra-water').valueAsNumber,energyOffset:el('offset').value===''?null:el('offset').valueAsNumber,fatPercent:el('fat-percent').valueAsNumber,adult:el('adult').checked};
        if(!calculate(p,weightInfo(p).value)){message('请补齐有效身体参数；当前组合不适用时请调整目标。',true);return;}
        if(!savePart('profile',profile(),p))return;profileDrafts.delete(active);renderTargets();const existing=records()[localDate()];el('settings').open=!!existing;message(existing?'个人目标已保存；今日原目标仍保留，可选择更新今日目标。':'个人目标已保存。');
      });
      el('apply-today').addEventListener('click',async()=>{const actor=active,date=localDate(),old=records()[date],target=current;if(!old||!target||!await window.EasyInteraction.confirm('更新今天的目标？实际记录不变，之前日期不受影响。'))return;if(active!==actor||localDate()!==date||JSON.stringify(records()[date])!==JSON.stringify(old)||JSON.stringify(current)!==JSON.stringify(target))return;if(savePart('day',old,{...old,target},date)){renderTargets();history();message('今日参考目标已更新。');}});
      function persistValues(values,extras={}){
        if(!active||!canRecord()||!storageOk)return false;
        const old=dayRow(), next={...old,...extras,values,target:old?.target??(healthDate===localDate()?current:null)};if((old?.values?.water??null)!==(values.water??null))next.waterRevision=newId();
        if(!savePart('day',old,Object.keys(values).length||next.meals?.length?next:null,healthDate))return false;
        history();renderTargets();renderSleep();return true;
      }
      el('log').addEventListener('submit',e=>{e.preventDefault();const values={};for(const [id] of metrics){const input=el('log-'+id);if(input.value!==''&&safe(input.valueAsNumber))values[id]=input.valueAsNumber;}
        let nutrition;try{nutrition=GymRecordCore.manualNutrition(dayRow(),values);}catch(error){message(error.message,true);return;}
        const details=values.sleep===dayRow()?.values?.sleep?dayRow()?.sleepDetails:null;
        if(persistValues(values,{...nutrition,sleepDetails:details})){manualDrafts.delete(manualKey());waterUndo=null;waterUndos.delete(manualKey());mealUndo=null;mealUndos.delete(manualKey());for(const [id] of macros)el('log-'+id).value=safe(values[id])?values[id]:'';el('sleep-hours').value=el('log-sleep').value;updateWater();renderMeals();message(healthDate+' 健康记录已保存。');}
      });
      root.querySelectorAll('[data-water]').forEach(b=>b.addEventListener('click',()=>{if(b.hidden)return;const field=el('log-water'),prev=field.value,prior=records()[healthDate]?.values||{};if(prev!==String(prior.water??'')&&!(safe(prior.water)&&field.valueAsNumber===prior.water)){message('请先处理未保存的饮水补录。',true);return;}const base=prior.water??0;if(!safe(base)||base<0||base+Number(b.dataset.water)>10000){message('请检查饮水记录。',true);return;}const next=base+Number(b.dataset.water);if(persistValues({...prior,water:next})){forgetManual('water');waterUndo={previous:prior.water??null,field:prev,expected:next,revision:dayRow()?.waterRevision};waterUndos.set(manualKey(),waterUndo);field.value=next;updateWater();renderMeals();window.EasyInteraction.success(el('water-count'),10);message(healthDate+' 饮水已记录。');}}));
      el('undo').addEventListener('click',()=>{if(!waterUndo)return;const row=dayRow();if(el('log-water').value!==String(row?.values?.water??'')&&el('log-water').valueAsNumber!==row?.values?.water){message('请先处理未保存的饮水补录。',true);return;}if(row?.values?.water!==waterUndo.expected||row?.waterRevision!==waterUndo.revision){waterUndo=null;waterUndos.delete(manualKey());updateWater();message('饮水已被修改，不能撤销旧记录。',true);return;}const values={...row.values};if(waterUndo.previous==null)delete values.water;else values.water=waterUndo.previous;if(persistValues(values)){el('log-water').value=waterUndo.field;forgetManual('water');waterUndo=null;waterUndos.delete(manualKey());updateWater();window.EasyInteraction.vibrate(10);message('已撤销上次快捷饮水。');}});
      for(const [id] of metrics)el('log-'+id).addEventListener('input',()=>rememberManual(id));
      el('log-sleep').addEventListener('input',()=>{el('sleep-hours').value=el('log-sleep').value;});
      el('sleep-hours').addEventListener('input',()=>{el('log-sleep').value=el('sleep-hours').value;rememberManual('sleep');});
      el('quick-sleep').addEventListener('submit',e=>{e.preventDefault();const sleep=el('sleep-hours').valueAsNumber;if(!safe(sleep)||sleep<0||sleep>24){message('请填写有效睡眠时长。',true);return;}const prev=dayRow();if(persistValues({...prev?.values,sleep},{sleepDetails:prev?.values?.sleep===sleep?prev?.sleepDetails:null})){forgetManual('sleep');el('log-sleep').value=String(sleep);updateWater();renderMeals();message(healthDate+' 睡眠已保存。');}});
      el('log-water').addEventListener('input',()=>{updateWater();});

      function totalMeals(items){return Object.fromEntries(Object.entries(GymRecordCore.mealProjection(items)).map(([id,p])=>[id,p.total]));}
      function mealSignature(row){return JSON.stringify([row?.meals||[],...macros.map(([id])=>row?.values?.[id]??null),row?.nutritionRemainder||{},row?.nutritionOverride||{}]);}
      async function updateMeals(list){
        const actor=active,date=healthDate,old=dayRow(),values=old?.values||{};
        if(!meals().length&&list.length&&macros.some(([id])=>safe(values[id])&&values[id]>0)&&!await window.EasyInteraction.confirm('当天已有手动营养汇总。本次餐食会额外累计；若汇总已包含这餐，请取消并先调整汇总，避免重复计算。继续添加？'))return false;
        if(active!==actor||healthDate!==date||JSON.stringify(dayRow())!==JSON.stringify(old))return false;
        for(const [id] of macros){const input=el('log-'+id),saved=values[id];if(input.value!==String(saved??'')&&!(safe(saved)&&input.valueAsNumber===saved)){message('先处理未保存的营养汇总，再修改餐食。',true);return false;}}
        let result;try{result=GymRecordCore.mealChange(old,list);}catch(error){message(error.message,true);return false;}
        const projection=GymRecordCore.mealProjection(list);
        if(Object.entries(result.values).some(([id,v])=>{const m=metrics.find(x=>x[0]===id);return m&&(!safe(v)||v<0||v>m[3]);})||macros.some(([id,,,max])=>projection[id].known>max)){message('累计营养值超出记录范围，请核对份量。',true);return false;}
        const {values:next,...nutrition}=result;
        if(!persistValues(next,{...nutrition,meals:list}))return false;
        mealUndo={previous:old,expected:mealSignature(dayRow())};mealUndos.set(manualKey(),mealUndo);
        for(const [id] of macros)el('log-'+id).value=safe(next[id])?String(next[id]):'';
        updateWater();renderMeals();return true;
      }
      function recentFoods(){
        const map=new Map();for(const d of Object.keys(records()).sort().reverse())for(const f of [...(records()[d]?.meals||[])].reverse()){
          const k=JSON.stringify([f.name,f.unit,f.base,f.source]);if(!map.has(k))map.set(k,f);if(map.size>=30)return [...map.values()];
        }return [...map.values()];
      }
      function quantityLabel(){el('food-quantity-label').textContent=({'100g':'实际克数',portion:'实际份数',bottle:'实际瓶数',scoop:'实际勺数'})[el('food-unit').value];}
      function previewFood(){
        const q=el('food-quantity').valueAsNumber,base=Object.fromEntries(macros.map(([id])=>[id,el('food-'+id).valueAsNumber]));
        if(!safe(q)||q<=0){el('food-preview').textContent='填写实际份量后自动计算；不知道的营养值可以留空。';return;}
        const v=totalMeals([{unit:el('food-unit').value,quantity:q,base}]);el('food-preview').textContent='本次约 '+fmt(v.energy)+' kcal · 蛋白 '+fmt(v.protein)+' g · 碳水 '+fmt(v.carb)+' g · 脂肪 '+fmt(v.fat)+' g（— 为未知）';
      }
      const foodFields=['food-name','food-meal','food-unit','food-source','food-quantity',...macros.map(([id])=>'food-'+id)];
      function suggestedMeal(){if(healthDate!==localDate())return '早餐';const h=new Date().getHours();return h<10?'早餐':h<14?'午餐':h<17?'加餐':h<21?'晚餐':'加餐';}
      function rememberFood(){if(!active||!healthDate)return;foodDrafts.set(manualKey(),{editingFood,fields:Object.fromEntries(foodFields.map(k=>[k,el(k).value])),nutrition:el('food-nutrition').open,quantityByUnit:{...quantityByUnit,[el('food-unit').value]:el('food-quantity').value}});}
      function restoreFood(){const d=foodDrafts.get(manualKey());el('food-details').open=!!d;if(!d)return;editingFood=d.editingFood;for(const [k,v] of Object.entries(d.fields))el(k).value=v;el('food-nutrition').open=d.nutrition;lastFoodUnit=el('food-unit').value;quantityByUnit={...(d.quantityByUnit||{}),[lastFoodUnit]:el('food-quantity').value};el('food-save').textContent=editingFood?'保存修改':'添加';quantityLabel();previewFood();}
      function resetFood(clear=true){if(clear)foodDrafts.delete(manualKey());editingFood=null;el('food-form').reset();lastFoodUnit=el('food-unit').value;quantityByUnit={[lastFoodUnit]:el('food-quantity').value};el('food-meal').value=suggestedMeal();el('food-save').textContent='添加';el('food-nutrition').open=true;quantityLabel();previewFood();}
      async function fillFood(f,edit=false){
        const actor=active,date=healthDate,key=manualKey(),draft=JSON.stringify(foodDrafts.get(key)??null);
        if(foodDrafts.has(key)&&!await window.EasyInteraction.confirm('替换当前未保存的餐食输入？取消可继续原草稿。'))return false;
        if(active!==actor||healthDate!==date||JSON.stringify(foodDrafts.get(key)??null)!==draft)return false;
        editingFood=edit?f.id:null;el('food-name').value=f.name;el('food-meal').value=edit?f.meal:el('food-details').open&&foodDrafts.has(manualKey())?el('food-meal').value:healthDate!==localDate()?f.meal:suggestedMeal();el('food-unit').value=f.unit;el('food-source').value=f.source;el('food-quantity').value=f.quantity;
        lastFoodUnit=f.unit;quantityByUnit={[f.unit]:String(f.quantity)};for(const [id] of macros)el('food-'+id).value=f.base[id]??'';quantityLabel();el('food-nutrition').open=false;previewFood();el('food-save').textContent=edit?'保存修改':'添加';el('food-details').open=true;rememberFood();return true;
      }
      function renderMeals(){
        const list=el('meals');list.replaceChildren();
        for(const meal of ['早餐','午餐','晚餐','加餐']){
          const group=meals().filter(f=>f.meal===meal),head=node('div','health-meal-head');const mealLabel=node('div','ep-meal-label');mealLabel.append(node('h4','health-meal-heading',meal),node('small','journal-history-meta',group.length?fmt(totalMeals(group).energy)+' kcal':'未记录'));head.append(mealLabel);const add=node('button','journal-quiet ep-meal-add');add.append(node('span','ep-plus'));add.type='button';add.setAttribute('aria-label','记录'+meal);add.addEventListener('click',async()=>{const key=manualKey(),draft=JSON.stringify(foodDrafts.get(key)??null);if(editingFood&&!await window.EasyInteraction.confirm('当前正在编辑餐食，是否放弃未保存的修改？'))return;if(manualKey()!==key||JSON.stringify(foodDrafts.get(key)??null)!==draft)return;if(editingFood||!foodDrafts.has(key))resetFood();el('food-meal').value=meal;el('food-details').open=true;rememberFood();window.EasyViewport.focus(el('food-name'));});head.append(add);list.append(head);
          for(const f of group){
            const wrap=node('div','health-meal-row'),left=node('div'),actions=node('div','journal-actions');
            left.append(node('strong',null,f.name),node('p','journal-history-meta',fmt(f.quantity)+' '+({'100g':'g',portion:'份',bottle:'瓶',scoop:'勺'}[f.unit]||'份')+' · '+fmt(totalMeals([f]).energy)+' kcal · '+(f.source==='estimate'?'估算':'标签')));
            for(const [label,fn] of [['编辑',()=>fillFood(f,true)],['删除',async()=>{if(await updateMeals(meals().filter(x=>x.id!==f.id)))message('餐食已删除，可撤销。');}]]){
              const btn=node('button','journal-quiet',label);btn.type='button';btn.addEventListener('click',fn);actions.append(btn);
            }wrap.append(left,actions);list.append(wrap);
          }
        }
        el('copy-meals').hidden=!(records()[shiftDate(healthDate,-1)]?.meals?.length);
        const recent=el('recent');recent.replaceChildren(new Option('选择食物',''));recentFoods().forEach((f,i)=>recent.add(new Option(f.name+' · '+({'100g':'每100g',portion:'每份',bottle:'每瓶',scoop:'每勺'}[f.unit]||''),String(i))));
        const fav=el('favorite');fav.replaceChildren(new Option('选择组合',''));(library()?.favorites||[]).forEach((f,i)=>fav.add(new Option(f.name,String(i))));
        const chips=el('recent-chips');chips.replaceChildren();const topFoods=recentFoods().slice(0,4);if(topFoods.length){chips.append(node('span','journal-history-meta ep-chips-label','常吃'));for(const f of topFoods){const btn=node('button','journal-quiet health-food-chip',f.name+' ＋');btn.type='button';btn.setAttribute('aria-label','添加 '+f.name);btn.addEventListener('click',async()=>{if(await fillFood(f))window.EasyViewport.focus(el('food-quantity'));});chips.append(btn);}}chips.hidden=!topFoods.length;
        el('undo-meal').disabled=!mealUndo;el('undo-meal').hidden=!mealUndo;
      }
      function renderSleep(){const row=dayRow(),d=row?.sleepDetails,s=row?.values?.sleep;el('sleep-summary').textContent=safe(s)?'睡眠 '+fmt(s)+'h':'睡眠';el('sleep-details').textContent=d?'入睡 '+d.bed+' · 起床 '+d.wake+' · 清醒 '+d.awake+' 分钟':'';}
      el('food-unit').addEventListener('change',()=>{const next=el('food-unit').value;quantityByUnit[lastFoodUnit]=el('food-quantity').value;lastFoodUnit=next;el('food-quantity').value=quantityByUnit[next]??'';quantityLabel();previewFood();rememberFood();});el('food-reset').addEventListener('click',async()=>{const key=manualKey(),draft=JSON.stringify(foodDrafts.get(key)??null);if(foodDrafts.has(key)&&!await window.EasyInteraction.confirm('清空当前未保存的餐食输入？'))return;if(manualKey()===key&&JSON.stringify(foodDrafts.get(key)??null)===draft)resetFood();});
      el('food-form').addEventListener('input',()=>{previewFood();rememberFood();});
      el('food-form').addEventListener('change',rememberFood);
      el('food-form').addEventListener('invalid',e=>{if(e.target.closest('#health-food-nutrition'))el('food-nutrition').open=true;},true);
      root.addEventListener('click',e=>{
        const btn=e.target.closest('[data-health-jump]');if(!btn||!root.contains(btn))return;
        const id=btn.dataset.healthJump;
        if(id==='food-card'){
          const detail=el('food-details');detail.open=true;
          // Open first, then reveal only the actual entry in the journal scroller. No keyboard on metric tap.
          window.EasyViewport.reveal(detail.querySelector(':scope > summary'),scroll);
        }else if(id==='sleep-card'){
          const detail=el('sleep-card');detail.open=true;window.EasyViewport.reveal(detail.querySelector(':scope > summary'),scroll);
        }else window.EasyViewport.reveal(el(id),scroll);
      });
      el('quick-body').addEventListener('click',()=>{showPane('measurements');measurements.render();});
      el('recent').addEventListener('change',async()=>{if(el('recent').value!==''){const f=recentFoods()[Number(el('recent').value)];el('recent').value='';if(f)await fillFood(f);}});
      el('food-form').addEventListener('submit',async e=>{
        e.preventDefault();if(el('food-save').disabled)return;const base=Object.fromEntries(macros.map(([id])=>[id,el('food-'+id).value===''?null:el('food-'+id).valueAsNumber]));
        const f={id:editingFood||newId(),name:el('food-name').value.trim(),meal:el('food-meal').value,source:el('food-source').value,unit:el('food-unit').value,quantity:el('food-quantity').valueAsNumber,base};
        if(!f.name||!safe(f.quantity)||f.quantity<=0||!Object.values(base).every(n=>n===null||safe(n)&&n>=0)){message('请检查食物名称、份量及营养标签。',true);return;}
        const list=meals();if(editingFood&&!list.some(x=>x.id===editingFood)){message('该餐食已不存在。',true);return;}
        const key=manualKey();el('food-save').disabled=true;try{if(await updateMeals(editingFood?list.map(x=>x.id===editingFood?{...x,...f}:x):[...list,f])&&manualKey()===key){resetFood();el('food-details').open=false;window.EasyInteraction.success(el('summary'),15);message('餐食已保存并累计。');}}finally{el('food-save').disabled=false;}
      });
      el('copy-meals').addEventListener('click',async()=>{const key=manualKey(),prior=mealSignature(dayRow()),prev=records()[shiftDate(healthDate,-1)]?.meals||[];if(!prev.length){message('昨日没有餐食记录。');return;}if(meals().length&&!await window.EasyInteraction.confirm('将昨日餐食追加到当天？'))return;if(manualKey()!==key||mealSignature(dayRow())!==prior)return;if(await updateMeals([...meals(),...prev.map(f=>({...f,id:newId()}))]))message('昨日餐食已复制。');});
      el('save-favorite').addEventListener('click',async()=>{if(!meals().length){message('先登记餐食。');return;}const key=manualKey(),old=library(),items=meals(),name=await window.EasyInteraction.prompt('收藏组合名称','常用餐食');if(!name?.trim()||manualKey()!==key||JSON.stringify(meals())!==JSON.stringify(items))return;const favorites=[...(old?.favorites||[]),{name:name.trim().slice(0,80),meals:items}].slice(-30);if(savePart('library',old,{favorites})){renderMeals();message('组合已收藏。');}});
      el('use-favorite').addEventListener('click',async()=>{if(el('favorite').value==='')return;const f=library()?.favorites?.[Number(el('favorite').value)];if(f&&await updateMeals([...meals(),...f.meals.map(x=>({...x,id:newId()}))]))message('收藏组合已添加。');});
      el('undo-meal').addEventListener('click',()=>{if(!mealUndo)return;if(macros.some(([id])=>el('log-'+id).value!==String(dayRow()?.values?.[id]??'')&&el('log-'+id).valueAsNumber!==dayRow()?.values?.[id])){message('请先处理未保存的营养补录。',true);return;}if(mealSignature(dayRow())!==mealUndo.expected){message('营养已被修改，不能撤销旧餐食。',true);return;}const prev=mealUndo.previous,values={...(dayRow()?.values||{})};for(const [id] of macros){if(safe(prev?.values?.[id]))values[id]=prev.values[id];else delete values[id];}if(persistValues(values,{meals:prev?.meals||[],nutritionRemainder:prev?.nutritionRemainder||{},nutritionOverride:prev?.nutritionOverride||{}})){mealUndo=null;mealUndos.delete(manualKey());for(const [id] of macros)el('log-'+id).value=safe(values[id])?String(values[id]):'';renderMeals();updateWater();message('已撤销餐食操作。');}});
      el('sleep-form').addEventListener('submit',e=>{e.preventDefault();const bed=el('bed').value,wake=el('wake').value,awake=el('awake').valueAsNumber,toMin=s=>{const [h,m]=s.split(':').map(Number);return h*60+m;};const duration=(toMin(wake)-toMin(bed)+1440)%1440-awake;
        if(!safe(duration)||duration<=0){message('请核对入睡、起床及清醒时间。',true);return;}
        const sleep=Math.round(duration/6)/10,values={...(dayRow()?.values||{}),sleep};
        if(persistValues(values,{sleepDetails:{bed,wake,awake}})){sleepDrafts.delete(manualKey());forgetManual('sleep');el('log-sleep').value=sleep;el('sleep-hours').value=String(sleep);updateWater();renderMeals();message(healthDate+' 睡眠已保存。');}
      });
      el('delete-day').addEventListener('click',async()=>{const key=manualKey(),old=dayRow(),date=healthDate;if(!old||!await window.EasyInteraction.confirm('仅删除 '+date+' 的健康记录？训练与身体数据不受影响。'))return;if(manualKey()!==key||JSON.stringify(dayRow())!==JSON.stringify(old))return;if(savePart('day',old,null,date)){waterUndos.delete(key);mealUndos.delete(key);manualDrafts.delete(manualKey());foodDrafts.delete(manualKey());sleepDrafts.delete(manualKey());loadDay();history();message('当天健康记录已删除。');}});

      el('reload').addEventListener('click',async()=>{const key=manualKey(),signature=()=>JSON.stringify([manualDrafts.get(key),foodDrafts.get(key),profileDrafts.get(active),sleepDrafts.get(key)]),before=signature();if((manualDrafts.has(key)||foodDrafts.has(key)||profileDrafts.has(active)||sleepDrafts.has(key))&&!await window.EasyInteraction.confirm('重新读取将放弃当前未保存的健康输入。继续？'))return;if(manualKey()!==key||signature()!==before)return;manualDrafts.delete(manualKey());foodDrafts.delete(manualKey());profileDrafts.delete(active);sleepDrafts.delete(manualKey());state=load();fillSettings();loadDay();history();message(storageOk?'已读取本机最新记录。':'读取失败，已保护原记录。',!storageOk);});
      const healthViews=new Map();
      function chooseHealthDate(d){if(!GymRecordCore.validDate(d)||d>localDate())return;healthDate=d;if(active)healthViews.set(active,d);el('day').value=d;loadDay();history();}
      GymCatalog.attachSwipe?.(root.querySelector('.health-date-line'),{canStart:e=>!e.target.closest('input'),canHorizontal:dx=>dx>0||healthDate<localDate(),onHorizontal:delta=>chooseHealthDate(shiftDate(healthDate,delta))});
      el('data-date').addEventListener('change',()=>{const d=el('data-date').value;if(!GymRecordCore.validDate(d)||d>localDate())el('data-date').value=healthDate;else chooseHealthDate(d);});el('data-today').addEventListener('click',()=>chooseHealthDate(localDate()));
      el('prev').addEventListener('click',()=>chooseHealthDate(shiftDate(healthDate,-1)));el('next').addEventListener('click',()=>chooseHealthDate(shiftDate(healthDate,1)));el('today').addEventListener('click',()=>chooseHealthDate(localDate()));
      el('body-link').addEventListener('click',()=>{showPane('measurements');measurements.render();});
      el('day').addEventListener('change',()=>{const d=el('day').value;if(!d||d>localDate()){el('day').value=healthDate;return;}chooseHealthDate(d);});
      function validateHealthBackup(b){
        const obj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
        if(!obj(b)||![1,2,3].includes(b.version)||!obj(b.records)||Object.keys(b.records).length>10000)throw Error('不支持的健康备份格式');
        for(const [date,row] of Object.entries(b.records)){
          if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||date>localDate()||!obj(row)||!obj(row.values))throw Error('备份日期或记录格式异常');
          const d=new Date(date+'T12:00:00');if(!Number.isFinite(d.getTime())||localDate(d)!==date)throw Error('无效日期');
          for(const [id,v] of Object.entries(row.values)){const m=metrics.find(x=>x[0]===id);if(!m||!safe(v)||v<0||v>m[3])throw Error('备份指标异常：'+id);}
          if(row.target!=null&&!obj(row.target))throw Error('备份目标格式异常');
          if(row.meals!=null){
            if(!Array.isArray(row.meals)||row.meals.length>1000)throw Error('餐食格式异常');
            const seen=new Set();for(const f of row.meals){if(!obj(f)||typeof f.id!=='string'||seen.has(f.id)||typeof f.name!=='string'||!f.name.trim()||f.name.length>80||!['100g','portion','bottle','scoop'].includes(f.unit)||!['早餐','午餐','晚餐','加餐'].includes(f.meal)||!safe(f.quantity)||f.quantity<=0||f.quantity>3000||!obj(f.base)||macros.some(([id,,,max])=>f.base[id]!=null&&(!safe(f.base[id])||f.base[id]<0||f.base[id]>max)))throw Error('餐食内容异常');seen.add(f.id);}
            const projected=GymRecordCore.mealProjection(row.meals);for(const [id] of macros){const v=row.values[id],q=projected[id];if(row.meals.length&&((!q.missing&&!safe(v))||(safe(v)&&v+.11<q.known)))throw Error('餐食与总量不一致');}
          }
          if(row.sleepDetails!=null&&(!obj(row.sleepDetails)||!/^\d{2}:\d{2}$/.test(row.sleepDetails.bed)||!/^\d{2}:\d{2}$/.test(row.sleepDetails.wake)||!safe(row.sleepDetails.awake)||row.sleepDetails.awake<0||row.sleepDetails.awake>600))throw Error('睡眠明细异常');
        }
        return b;
      }
      el('export').addEventListener('click',()=>{if(!active||!canRecord()||!storageOk)return;const a=document.createElement('a'),url=URL.createObjectURL(new Blob([JSON.stringify({version:3,profileId:active,profileName:person()?.name,profile:profile(),records:records(),library:library()},null,2)],{type:'application/json'}));a.href=url;a.download='health-'+localDate()+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);});
      el('import').addEventListener('click',()=>el('import-file').click());
      el('import-file').addEventListener('change',async()=>{
        const file=el('import-file').files?.[0],id=active;el('import-file').value='';if(!file||!id||!canRecord())return;
        let added=0,skipped=0;
        try{
          if(file.size>5000000)throw Error('备份超过5MB');
          const b=validateHealthBackup(JSON.parse(await file.text()));
          if(active!==id||person()?.id!==id)throw Error('训练人已切换，请重新导入');
          if(b.profileId&&b.profileId!==id)throw Error('备份属于另一档案，不能导入');
          if(!await window.EasyInteraction.confirm((b.profileId?'':'旧备份没有档案ID，请确认归属。')+'导入到 '+person().name+'？只补充未存在的日期；不会覆盖已有或已删除记录。'))return;
          const run=()=>{
            if(active!==id||person()?.id!==id||!canRecord())throw Error('档案已切换');
            const latest=load();if(!storageOk)throw Error('本地记录不可读');
            for(const [date,row] of Object.entries(b.records)){
              const k=key+':day:'+encodeURIComponent(id)+':'+date;
              if(Object.prototype.hasOwnProperty.call(latest[id]?.records||{},date)||localStorage.getItem(k)!==null){skipped++;continue;}
              localStorage.setItem(k,JSON.stringify(row));added++;
            }
          };
          if(navigator.locks?.request)await navigator.locks.request(key+':import:'+id,run);else run();
          state=load();loadDay();history();message('已补充 '+added+' 天，跳过 '+skipped+' 天。个人目标和收藏未改动。');
        }catch(e){if(active===id){state=load();loadDay();history();message('导入停止：'+(e?.message||'读取失败')+'；已补充 '+added+' 天，原记录未主动覆盖。',true);}}
      });
      return {render,purge(ids){try{const raw=localStorage.getItem(key);if(raw){const all=JSON.parse(raw);if(!all||typeof all!=='object'||Array.isArray(all))throw Error();for(const id of ids)delete all[id];localStorage.setItem(key,JSON.stringify(all));}for(const k of Object.keys(localStorage)){if(!k.startsWith(key+':'))continue;const encoded=k.slice(key.length+1).split(':')[1];if(ids.has(decodeURIComponent(encoded||'')))localStorage.removeItem(k);}for(const [kind,d] of Object.entries(draftMaps)){for(const k of d.keys()){let id=k;if(kind!=='profile'){try{id=JSON.parse(k)[0];}catch{continue;}}if(ids.has(id))d.delete(k);}}state=load();return storageOk;}catch{return false;}}, resetDate(){healthDate=localDate();if(active){el('day').value=healthDate;loadDay();history();}}, hasDrafts:()=>manualDrafts.size>0||foodDrafts.size>0||profileDrafts.size>0||sleepDrafts.size>0};
    })();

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
      weekProgress: weekProgressFor,
      canonicalMove: id=>aliases.get(id)??id,
      onApplyToday({actorId,today,sourceDate,day}) {
        if(isSaving()||!canRecord()||profileId!==actorId||today!==localDate()||!GymRecordCore.validDate(sourceDate)||!day||!Array.isArray(day.moves))return;
        if(!writeConvenience(dailyPlanKey(actorId,today),{sourceDate,day:JSON.parse(JSON.stringify(day))})){
          feedback('本机课表未能保存，请检查存储。',true);return;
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
    const pointOf = entry => points.get(pointIdOf(entry));
    const priorSets = () => (indexedTraining().moves.get(JSON.stringify([profileId,movementId]))??emptyList).filter(set=>set.day<journalDate);
    const samePoint = set => pointIdOf(set) === sourceId;
    const comparable = set => samePoint(set) && set.mode === controls.mode.value;
    const nextComparableIndex = () => activeSets().filter(comparable).length;
    function lastDaySets(sets) {
      const lastDay = sets.reduce((latest, set) => set.day > latest ? set.day : latest, '');
      return sets.filter(set => set.day === lastDay);
    }

    const matchesDayMove = (entry, target) => entry.day === target.day
      && entry.profileId === target.profileId && entry.movementId === target.movementId;

    function feedback(message, error = false, target = controls.feedback) {
      const formFeedback = target === controls.feedback;
      if (formFeedback) clearTimeout(statusTimer);
      target.textContent = message;
      target.dataset.state = message ? (error ? 'error' : 'success') : '';
      if (formFeedback && !error && message) {
        statusTimer = setTimeout(() => { target.textContent = ''; }, 4000);
      }
    }

    function refresh() {
      try {
        data = readData(aliases);storageReadable=true;
      } catch {
        storageReadable=false;feedback('无法读取本机训练记录。原始数据已保留，请备份后检查存储。', true);
      }
    }

    function persist(change, errorTarget = controls.feedback, exactOps = null) {
      const run = async () => {
        pendingCount++;
        controls['save-set'].disabled = true;
        let diffOps = [];
        const write = () => {
          const next = readData(aliases);
          const before = exactOps ? null : snapshotItems(next);
          change(next);
          diffOps = exactOps ? exactOps() : diffSnapshots(before, snapshotItems(next));
          commitLocal(next, diffOps);
          data = next;
          mirrorMeasurements(next);
          try{updateSyncUi();}catch{window.dispatchEvent(new Event('easy-storage-warning'));}
        };
        try {
          if (navigator.locks?.request) await navigator.locks.request(storageKey, write);
          else write();
          if (diffOps.length) void syncNow();
          return true;
        } catch (error) {
          feedback(error instanceof JournalError ? error.message : '未能保存。请检查浏览器存储设置后重试。', true, errorTarget);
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

    function appendOption(select, id, name) {
      const option = node('option', null, name);
      option.value = id;
      select.append(option);
    }

    function ensureSelectedProfile() {
      const selected = person();
      const profiles = activeProfiles();
      if (!selected || (!viewingArchived && !profiles.some(profile => profile.id === profileId))) {
        viewingArchived = false;
        const fallback = profiles[0]?.id ?? '';
        if (fallback === profileId) return false;
        profileId = fallback;
        return true;
      }
      return false;
    }

    function renderOptions() {
      const profiles = activeProfiles();
      avatar.textContent=person()?.name??'＋';
      avatar.setAttribute('aria-label','当前训练人 '+(person()?.name??'未选择')+'，点击快速切换，长按打开人员与设置');
      if(peopleDialog.open)renderPeopleList();
      const activeIds=new Set(profiles.map(p=>p.id));
      residentIds=residentIds.filter(id=>activeIds.has(id));
      if(!residentIds.length&&profileId&&activeIds.has(profileId))residentIds.push(profileId);
      for(const id of [...recentPeople,...profiles.map(p=>p.id)])if(residentIds.length<2&&activeIds.has(id)&&!residentIds.includes(id))residentIds.push(id);
      if(profileId&&activeIds.has(profileId)&&!residentIds.includes(profileId))residentIds[Math.min(1,residentIds.length)]=profileId;
      const signature = JSON.stringify([profileId, viewingArchived, residentIds, profiles.map(p => [p.id,p.name])]);
      if (controls.profile.dataset.signature === signature) return;
      controls.profile.dataset.signature = signature;
      controls.profile.replaceChildren();
      if (!profiles.length) {
        controls.profile.append(node('span', 'journal-history-meta', '请添加训练人'));
      } else if (profiles.length === 1 && !viewingArchived) {
        controls.profile.append(node('span','journal-single-person',profiles[0].name));
      } else {
        const resident=profiles.length<=2?profiles:residentIds.map(id=>profiles.find(p=>p.id===id)).filter(Boolean);
        for(const profile of resident){const button=rowButton(profile.name,'profileId',profile.id);button.title=profile.name;button.setAttribute('aria-pressed',String(profile.id===profileId));controls.profile.append(button);}
        if(profiles.length>2||viewingArchived){const more=node('button','journal-quiet','更多');more.type='button';more.setAttribute('aria-haspopup','dialog');more.addEventListener('click',showPeople);controls.profile.append(more);}
      }
    }

    function selectProfile(id) {
      viewingArchived = false;
      profileId = id;
      recentPeople=[id,...recentPeople.filter(x=>x!==id)].slice(0,30);writeConvenience('recent-people',recentPeople);
      try { localStorage.setItem(profileKey, id); } catch { /* Selection still works in this page. */ }
    }

    function profileHasHistory(source, id) {
      return source.sets.some(entry => entry.profileId === id)
        || source.activities.some(entry => entry.profileId === id)
        || source.sports.some(entry => entry.profileId === id)
        || source.bodyStats.some(entry => entry.profileId === id)
        || source.plans.some(entry => entry.profileId === id)
        || source.correctionBackups.some(entry => entry.profileId === id
          || entry.sets?.some(set => set.profileId === id));
    }

    function renderProfileManager() {
      const list = get('profile-list');
      list.replaceChildren();const inactive=get('inactive-list');inactive.replaceChildren();let inactiveCount=0;
      for (const profile of data.profiles) {
        const legacy = profile.id === self.id;
        const hasHistory = profileHasHistory(data, profile.id);
        if (legacy && !hasHistory) continue;
        const row = node('div', 'journal-profile-row');
        const identity=node('span','ep-person-identity');identity.append(node('span','ep-profile-avatar',legacy?'我':profile.name.slice(0,1)),node('strong',null,legacy?'我（旧记录）':profile.name+(profile.archived?'（已归档）':'')));row.append(identity);
        const actions = node('div', 'journal-actions');
        if (legacy || profile.archived) {
          actions.append(rowButton('查看历史', 'viewProfile', profile.id));
          if (!legacy) actions.append(rowButton('恢复', 'toggleProfile', profile.id));const del=rowButton('删除','deleteProfile',profile.id);del.classList.add('ep-delete-action');actions.append(del);
        } else {
          actions.append(rowButton('编辑档案', 'renameProfile', profile.id));
          actions.append(rowButton('归档', 'toggleProfile', profile.id));
        }
        if(legacy||profile.archived){row.append(actions);inactive.append(row);inactiveCount++;}else{const menu=node('details','ep-person-actions'),summary=node('summary',null,'⋯');summary.setAttribute('aria-label','管理 '+profile.name);menu.append(summary,actions);row.append(menu);list.append(row);}
      }
      get('inactive-profiles').hidden=!inactiveCount;
    }

    function changeProfileForm(id = '',show=false) {
      profileEditId = id;
      const profile = data.profiles.find(profile => profile.id === id);
      controls['profile-name'].value = profile?.name ?? '';
      get('profile-template').value = profile ? GymPlans.profileTemplateKey(profile) : 'balanced';window.EasyInteraction.choices(get('profile-template'));window.EasyInteraction.sync(get('profile-template'));controls['profile-form'].hidden=!(show||id);get('add-profile').hidden=show||Boolean(id);
      get('save-profile').textContent = id ? '保存档案' : '添加训练人';
      get('cancel-profile-rename').hidden = !(show||id);get('cancel-profile-rename').textContent='取消';
    }

    function renderPicker() {
      const query = controls['movement-search'].value.normalize('NFKC').toLowerCase().replace(/\s+/g, '');
      const recentSets = personEntries().slice().reverse().sort((first, second) => second.day.localeCompare(first.day));
      const recentIds = [...new Set(recentSets.map(set => set.movementId))];
      const performed = new Set(recentIds);
      const recent = recentIds.map(movement).filter(Boolean).slice(0, 6);
      const seenIds = new Set();
      const seenNames = new Set();
      const list = controls['picker-list'];
      list.replaceChildren();
      const equipmentMoves = items.filter(item => !item.isStation);
      const legacyStations = items.filter(item => item.isStation && !aliases.has(item.id) && performed.has(item.id));
      const groups = pickerPoint
        ? [['此处常用动作', linkedMoves.get(pickerPoint.id) ?? []]]
        : query
          ? [['搜索结果', [...recent, ...data.movements, ...presets, ...equipmentMoves, ...legacyStations]]]
          : [
              ['最近练过', recent],
              ['自定义动作', data.movements],
              ['常用动作', presets],
            ];
      for (const [label, group] of groups) {
        const matches = [];
        for (const item of group) {
          const canonicalId = aliases.get(item.id) ?? item.id;
          const nameKey = item.name.normalize('NFKC').toLowerCase().replace(/\s+/g, '');
          if (seenIds.has(canonicalId) || (nameKey && seenNames.has(nameKey))) continue;
          const searchable = `${item.name}${item.code ?? ''}`.normalize('NFKC').toLowerCase().replace(/\s+/g, '');
          if (!searchable.includes(query)) continue;
          seenIds.add(canonicalId);
          if (nameKey) seenNames.add(nameKey);
          matches.push(item);
        }
        if (!matches.length) continue;
        const section = node('section', 'journal-picker-group');
        section.append(node('h3', null, label));
        for (const item of matches) {
          const choice = node('button', 'journal-picker-choice', item.name);
          choice.type = 'button';
          choice.dataset.movementId = item.id;
          if (!pickerPoint) {
            const code = item.code ?? planPointFor(item.id)?.code;
            if (code) choice.append(node('small', null, code));
          }
          section.append(choice);
        }
        list.append(section);
      }
      if (!list.children.length) list.append(node('p', 'journal-empty', '没有找到动作，可以自定义一个。'));
    }

    function openPicker() {
      if(savingSet||savingSport||pendingCount)return;
      get('picker-heading').textContent = pickerPoint ? `${pickerPoint.name} · 选择动作` : '选择动作';
      controls['movement-search'].value = '';
      renderPicker();
      controls.picker.showModal();
    }

    // Use the existing equipment catalogue; never guess a location from a name.
    function planPointFor(id, preferredPoint = '', recordDay = journalDate, { fallbackFirst = false } = {}) {
      if (!id) return null;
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

    function chooseMovement(id, pointId, planId=undefined) {
      if(savingSet||savingSport||pendingCount)return;
      if(!movementId&&!recordReturn)recordReturn={profileId,pane,scroll:scroll.scrollTop};movementId = aliases.get(id) ?? id;
      const lastToday = todaySets().findLast(set => set.movementId === movementId);
      sourceId = pointId ?? (lastToday ? pointIdOf(lastToday) : planPointFor(id)?.id ?? pointIdOf({ movementId: id }));
      setPlanLink(planId);
      if (controls.picker.open) controls.picker.close();
      resetChoice();
      controls['entry-heading'].focus({ preventScroll: true });
      revealEntry();
    }

    // Explicit equipment rules take precedence; mixed stations can use movement rules.
    // Unknown physical equipment is not guessed from its name or silently reinterpreted.
    const modePreferenceKey=()=>JSON.stringify(['weighing',sourceId,movementId]);
    function fixedWeightMode(){return points.get(sourceId)?.weightMode??movement(movementId)?.mode??null;}
    function configuredWeightMode() {
      const fixed=fixedWeightMode(),saved=sourceId?readConvenience()[modePreferenceKey()]:null;
      return fixed??(Object.hasOwn(weightTypes,saved)?saved:null);
    }

    function updateWeightMode() {
      const type = weightTypes[controls.mode.value];
      controls['weight-field'].hidden = !type.field;
      controls.weight.disabled = !type.field;
      controls['weight-label'].textContent = type.field ?? '';
      if (!type.field) controls.weight.value = '';
      const configured = configuredWeightMode();
      const barAlternative = configured === 'plates' && /杠铃|史密斯/.test(movement(movementId)?.name ?? '');
      const options = get('mode-options');
      options.hidden = Boolean(fixedWeightMode() && configured === controls.mode.value && !barAlternative && !selectedSet);
      options.open = Boolean(selectedSet || (configured && configured !== controls.mode.value));
    }

    function showValueOrigin(message = '') {
      controls['value-origin'].textContent = message;
      controls['value-origin'].hidden = !message;
    }

    function populate(set, mode = points.get(sourceId)?.weightMode ?? movement(movementId)?.mode ?? 'total', origin = '') {
      controls.mode.value = Object.hasOwn(weightTypes,set?.mode) ? set.mode : Object.hasOwn(weightTypes,mode) ? mode : 'total';
      controls.weight.value = set?.weight ?? '';
      controls.reps.value = set?.reps ?? '';
      updateWeightMode();
      showValueOrigin(origin);
    }

    function freezeRecordContext(){recordContext=GymRecordCore.context(profileId,journalDate,backfillMode?'backfill':'normal',movementId,sourceId,selectedSet?.id||null,selectedSet?.updatedAt||null,currentPlanBinding());return recordContext;}
    function draftKey(ctx=recordContext) {
      // Preserve the established composite encoding for backward-compatible drafts.
      return GymRecordCore.draftKey(ctx);
    }

    function rememberDraft(origin = '') {
      if(!recordContext||savingSet||!recordContext.exerciseId)return;const key=draftKey();
      const next={mode:controls.mode.value,weight:controls.weight.value,reps:controls.reps.value};
      const before=drafts.get(key);if(!before||Object.keys(next).some(k=>next[k]!==before[k])){drafts.set(key,next);persistDrafts();}
      showValueOrigin(origin);
      renderRepeatSet();
    }

    function restoreDraft() {
      const draft = drafts.get(draftKey());
      if (draft) populate(draft, draft.mode, '已恢复未保存的输入');
    }

    function suggestSet(preferredMode) {
      freezeRecordContext();
      const previous=priorSets(),inUse=activeSets().filter(samePoint).at(-1);
      const mode=configuredWeightMode()??preferredMode??inUse?.mode??lastDaySets(previous.filter(samePoint)).at(-1)?.mode??'total';
      controls.mode.value=mode;
      const sameDay=activeSets().filter(comparable),prev=lastDaySets(previous.filter(comparable));
      const sample=sameDay.at(-1)??prev.at(-1);
      const timed = Boolean(movement(movementId)?.timed);
      populate(sample,mode);
      if (!timed) {
        const last=sameDay.findLast(s=>Number.isInteger(s.reps)&&s.reps>=1&&s.reps<=999)?.reps
          ?? (Number.isInteger(sample?.reps)&&sample.reps>=1&&sample.reps<=999 ? sample.reps : 12);
        controls.reps.value=String(last);
      }
    }

    function renderRepeatSet() {
      const repeat=get('repeat-set');
      const last=activeSets().filter(comparable).at(-1);
      const weighted=Boolean(weightTypes[controls.mode.value]?.field);
      const complete=last&&last.reps!=null&&(!weighted||last.weight!=null);
      const same=complete&&controls.reps.value!==''&&Number(controls.reps.value)===last.reps
        &&(!weighted||(controls.weight.value!==''&&Number(controls.weight.value)===last.weight));
      updateSaveLabel();
      repeat.hidden=!complete||Boolean(selectedSet)||same;
      if(last)repeat.textContent='沿用上一组 · '+setText(last);
    }

    function renderLast() {
      updateSaveLabel();
      renderRepeatSet();
      const past = priorSets();
      const comparableSets = lastDaySets(past.filter(comparable));
      const previous = comparableSets.length ? comparableSets : lastDaySets(past);
      controls.last.replaceChildren();
      controls.last.hidden = previous.length === 0 || Boolean(selectedSet);
      if (controls.last.hidden) return;
      const canReuse = comparableSets.length > 0;
      const nextIndex = nextComparableIndex();
      const reference = canReuse ? previous[nextIndex] : null;
      const title = !canReuse ? (sourceId ? '器材或计重方式不同' : '未选择器材')
        : reference ? `上次第 ${nextIndex + 1} 组` : `上次完成 ${previous.length} 组`;
      const heading = node('h4', null, title);
      const preview = node('div', 'journal-last-preview');
      const content = node('div');
      const origin = pointOf(reference ?? previous[0]);
      const dateAndPoint = `${dateLabel(previous[0].day)}${!canReuse && origin ? ` · ${origin.code}` : ''}`;
      content.append(heading, node('p', 'journal-last-value', reference ? setText(reference) : setText(previous.at(-1))),
        node('p', 'journal-last-origin', dateAndPoint));
      const reuse = (set, label, disclosure) => {
        const use = node('button', 'journal-quiet', '沿用');
        use.type = 'button';
        use.setAttribute('aria-label', label);
        use.addEventListener('click', () => {
          populate(set);
          rememberDraft('已沿用上次所选组的数值');
          if (disclosure) disclosure.open = false;
          feedback('已填入，可按实际调整。');
        });
        return use;
      };
      preview.append(content);
      controls.last.append(preview);
      if (previous.length === 1 && reference) return;

      const disclosure = node('details', 'journal-last-details');
      disclosure.append(node('summary', null, `查看全部（${previous.length} 组）`));
      const list = node('ol', 'journal-set-list journal-previous-list');
      previous.forEach((set, index) => {
        const row = node('li', 'journal-set');
        const origin = pointOf(set);
        const source = canReuse ? '' : ` · ${origin?.code ?? '未标点位'}`;
        row.append(node('span', null, `第 ${index + 1} 组 · ${setText(set)}${source}`));
        if (canReuse) row.append(reuse(set, `沿用上次第 ${index + 1} 组`, disclosure));
        list.append(row);
      });
      disclosure.append(list);
      controls.last.append(disclosure);
    }

    function groupSets(sets) {
      const groups = new Map();
      for (const set of sets) {
        if (!groups.has(set.movementId)) groups.set(set.movementId, []);
        groups.get(set.movementId).push(set);
      }
      return groups;
    }

    function dayGroups(setsForDay = todaySets()) {
      const groups = new Map();
      for (const [id, sets] of groupSets(setsForDay)) groups.set(id, { sets, sample: sets[0] });
      return groups;
    }

    function visibleHistoryGroups() {
      if (calendarMonth && !historyDate.startsWith(calendarMonth)) return [];
      return [...dayGroups(historySets())].filter(([id]) => !historyMove || historyMove === id);
    }

    function latestHistoryDate() {
      const latestSet = personEntries().reduce((latest, entry) => entry.day > latest ? entry.day : latest, '');
      const latestSport = personSports().reduce((latest, entry) => entry.day > latest ? entry.day : latest, '');
      return (latestSport > latestSet ? latestSport : latestSet) || localDate();
    }

    function shiftCalendarMonth(month, offset) {
      const [year, number] = month.split('-').map(Number);
      return localDate(new Date(year, number - 1 + offset, 1)).slice(0, 7);
    }

    function renderCalendar(entries, sports = []) {
      const today = localDate();
      const month = calendarMonth || historyDate.slice(0, 7);
      const [year, number] = month.split('-').map(Number);
      const [currentYear, currentMonth] = today.split('-').map(Number);
      const startYear = [...entries, ...sports].reduce((earliest, entry) => Math.min(earliest, Number(entry.day.slice(0, 4)) || earliest),
        Math.min(currentYear - 2, year));
      const yearControl = get('calendar-year');
      const monthControl = get('calendar-month');
      yearControl.replaceChildren();
      for (let option = currentYear; option >= startYear; option--) appendOption(yearControl, String(option), `${option} 年`);
      yearControl.value = String(year);
      monthControl.replaceChildren();
      const lastMonth = year === currentYear ? currentMonth : 12;
      for (let option = 1; option <= lastMonth; option++) appendOption(monthControl, String(option), `${option} 月`);
      monthControl.value = String(number);
      get('calendar-next').disabled = month >= today.slice(0, 7);
      const recordedSets = new Set(entries.filter(entry => entry.day.startsWith(month)).map(entry => entry.day));
      const recordedSports = new Set(sports.filter(entry => entry.day.startsWith(month)).map(entry => entry.day));
      const days = get('calendar-days');
      const focusedDay = days.contains(document.activeElement) && document.activeElement.dataset.calendarDay;
      days.replaceChildren();
      for (const weekday of '一二三四五六日') days.append(node('span', 'calendar-weekday', weekday));
      const start = (new Date(year, number - 1, 1).getDay() + 6) % 7;
      const count = new Date(year, number, 0).getDate();
      const tabDay = historyDate.startsWith(month) ? historyDate : today.startsWith(month) ? today : month + '-01';
      for (let index = 0; index < start; index++) days.append(node('span'));
      for (let index = 1; index <= count; index++) {
        const date = month + '-' + String(index).padStart(2, '0');
        const hasSets = recordedSets.has(date);
        const hasSports = recordedSports.has(date);
        const status = hasSets && hasSports ? 'both' : hasSets ? 'recorded' : hasSports ? 'sport' : 'empty';
        const button = rowButton(String(index), 'calendarDay', date);
        button.className = 'calendar-day';
        button.dataset.status = status;
        button.disabled = date > today;
        button.tabIndex = date === tabDay ? 0 : -1;
        button.setAttribute('aria-pressed', String(date === historyDate));
        const label = status === 'both' ? '有力量和其它运动'
          : status === 'recorded' ? '有组记录'
          : status === 'sport' ? '有其它运动'
          : '无记录';
        button.setAttribute('aria-label', `${dateLabel(date)}，${date === today ? '今天，' : ''}${label}`);
        if (status !== 'empty') {
          const markerText = status === 'both' ? '●◆' : status === 'recorded' ? '●' : '◆';
          const marker = node('span', 'calendar-marker', markerText);
          marker.setAttribute('aria-hidden', 'true');
          button.append(marker);
        }
        days.append(button);
      }
      if (focusedDay) days.querySelector(`[data-calendar-day="${focusedDay}"]`)?.focus({ preventScroll: true });
    }

    function setCalendarMonth(month, slideDir = 0) {
      if (!/^\d{4}-\d{2}$/.test(month) || month > localDate().slice(0, 7)) return;
      calendarMonth = month;
      renderHistory();
      GymCatalog.animateSlide?.(get('calendar-days'), slideDir);
    }

    function historyDays() {
      const setDays = personEntries()
        .filter(entry => !historyMove || entry.movementId === historyMove)
        .map(entry => entry.day);
      const sportDays = historyMove ? [] : personSports().map(entry => entry.day);
      return [...new Set([...setDays, ...sportDays])].sort();
    }

    function adjacentHistoryDay(delta) {
      const list = historyDays();
      return delta < 0 ? list.findLast(date => date < historyDate) : list.find(date => date > historyDate);
    }

    function stepHistoryDay(delta) {
      const target = adjacentHistoryDay(delta);
      if (!target) return;
      changeDate(target, false);
      GymCatalog.animateSlide?.(controls.history, delta);
    }

    get('calendar-prev').addEventListener('click', () => setCalendarMonth(shiftCalendarMonth(calendarMonth, -1), -1));
    get('calendar-next').addEventListener('click', () => setCalendarMonth(shiftCalendarMonth(calendarMonth, 1), 1));
    get('history-prev').addEventListener('click', () => stepHistoryDay(-1));
    get('history-next').addEventListener('click', () => stepHistoryDay(1));
    GymCatalog.attachSwipe?.(element.querySelector('.journal-calendar'), {
      surface: get('calendar-days'),
      canHorizontal: dx => dx > 0 || calendarMonth < localDate().slice(0, 7),
      onHorizontal: delta => setCalendarMonth(shiftCalendarMonth(calendarMonth, delta), delta),
    });
    GymCatalog.attachSwipe?.(element.querySelector('.journal-history-day'), {
      canStart: event => !event.target.closest('button, summary'),
      canHorizontal: dx => Boolean(adjacentHistoryDay(dx < 0 ? 1 : -1)),
      onHorizontal: stepHistoryDay,
    });
    GymCatalog.attachSwipe?.(controls.entry.querySelector('.journal-card-head'), {
      surface: controls.entry,
      canHorizontal(dx) {
        const ids = [...dayGroups().keys()];
        const index = ids.indexOf(movementId);
        return (dx < 0 && index >= 0 && index < ids.length - 1) || (dx > 0 && index > 0);
      },
      onHorizontal(delta) {
        const groups = dayGroups();
        const ids = [...groups.keys()];
        const nextId = ids[ids.indexOf(movementId) + delta];
        const group = nextId && groups.get(nextId);
        if (!group) return;
        chooseMovement(nextId, pointIdOf(group.sets.at(-1) ?? group.sample));
        GymCatalog.animateSlide?.(controls.entry, delta);
      },
    });
    const changeCalendarSelection = () => {
      const latest = localDate().slice(0, 7);
      const month = get('calendar-year').value + '-' + get('calendar-month').value.padStart(2, '0');
      setCalendarMonth(month > latest ? latest : month);
    };
    get('calendar-year').addEventListener('change', changeCalendarSelection);
    get('calendar-month').addEventListener('change', changeCalendarSelection);
    const daysControl = get('calendar-days');
    daysControl.addEventListener('click', event => {
      const button = event.target.closest('button[data-calendar-day]');
      if (button) changeDate(button.dataset.calendarDay, false);
    });
    daysControl.addEventListener('keydown', event => {
      const offsets = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
      const date = event.target.dataset.calendarDay;
      if (!date || !(event.key in offsets)) return;
      event.preventDefault();
      const [year, month, dayOfMonth] = date.split('-').map(Number);
      const next = localDate(new Date(year, month - 1, dayOfMonth + offsets[event.key]));
      if (next > localDate()) return;
      if (!next.startsWith(calendarMonth)) setCalendarMonth(next.slice(0, 7));
      const button = daysControl.querySelector(`[data-calendar-day="${next}"]`);
      if (!button) return;
      daysControl.querySelector('[tabindex="0"]')?.setAttribute('tabindex', '-1');
      button.tabIndex = 0;
      window.EasyViewport.focus(button);
    });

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
      if(panel.dataset.key!==key){panel.dataset.key=key;panel.open=false;get('seat').value=v.seat||'';get('backrest').value=v.backrest||'';get('machine-feedback').textContent='本机记忆 · 按人员及器械区分';}
      get('machine-summary').textContent=[v.seat?'座椅 '+v.seat:'',v.backrest?'靠背 / 其他 '+v.backrest:''].filter(Boolean).join(' · ')||'器械个人设置';
    }
    get('save-machine').addEventListener('click',()=>{
      if(!canRecord()||!sourceId||get('machine-settings').dataset.key!==setupKey())return;
      const seat=get('seat').value.trim(),backrest=get('backrest').value.trim();
      const input=get('weight-step'),step=input.value===''?null:input.valueAsNumber;
      if(!get('weight-step-row').hidden&&step!==null&&(!Number.isFinite(step)||step<.01||step>100)){get('machine-feedback').textContent='请填写实际重量步长（0.01–100 kg）';return;}
      const ok=writeConvenience(setupKey(),seat||backrest?{seat,backrest}:null)&& (get('weight-step-row').hidden||writeConvenience(machineStepKey(),step));
      get('machine-feedback').textContent=ok?'设置已保存到此设备':'保存失败，请检查本机存储';
      if(ok)renderMachineSettings();
    });
    function renderSource() {
      const possible = movementPoints(movementId);
      const point = points.get(sourceId);
      if (point) possible.set(point.id, point);
      const latestAtPoint = lastDaySets(priorSets()).findLast(set => pointOf(set));
      const recentPoint = latestAtPoint ? pointIdOf(latestAtPoint) : '';
      if (recentPoint) possible.set(recentPoint, points.get(recentPoint));
      const select = controls.source;
      // A single already-selected machine needs no dropdown; map/plan remain optional.
      const smart=!selectedSet&&!backfillMode&&journalDate===localDate()&&Boolean(movementId);
      controls['source-row'].hidden = Boolean(selectedSet) || smart || !possible.size || Boolean(point && possible.size===1);
      controls['source-label'].hidden = smart?false:!point || !controls['source-row'].hidden;
      controls['source-label'].textContent = smart?(point?point.code+' · '+point.name+' · 切换':'选择器械 · 地图'):point?point.code+' · '+point.name:'';
      controls['source-label'].disabled=Boolean(selectedSet);
      controls['source-label'].setAttribute('aria-label',point?`当前器材 ${point.code} ${point.name}，更换器材`:'器材');
      const signature=JSON.stringify([point?.id??'',recentPoint,[...possible].map(([id,p])=>[id,p.code,p.name])]);
      if(select.dataset.signature!==signature){
        select.dataset.signature=signature;
        select.replaceChildren();
        appendOption(select, '', '未选器材');
        const ordered=[...possible].sort(([a],[b])=>a===recentPoint?-1:b===recentPoint?1:0);
        for (const [id, place] of ordered) {
          appendOption(select, id, `${place.code} · ${place.name}${id === recentPoint ? '（上次）' : ''}`);
        }
      }
      select.value = point?.id ?? '';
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
      get('save-sport').textContent=historic?((sportContext.editingId?'修改 ':'补记到 ')+dateLabel(sportContext.day)+' · 保存'):(sportContext.editingId?'保存修改':'保存其它运动');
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

    // Day-only execution preferences are deliberately separate from saved weekly
    // templates, versioned history and actual set records (schema 1).
    const dailyPlanKey=(id=profileId,date=journalDate)=>JSON.stringify(['daily-plan-v1',id,date]);
    const dailyTargetKey=(id=profileId,date=journalDate,move='')=>JSON.stringify(['daily-target-v1',id,date,move]);
    const canonicalExercise=id=>aliases.get(id)??id;
    function executionPlan(id=profileId,date=journalDate,source=data){
      const saved=readConvenience(),applied=saved[dailyPlanKey(id,date)];
      const original=applied?.day&&Array.isArray(applied.day.moves)?applied.day:GymPlans.resolveDayPlan(planProfile(id,source),customDaysFor(id,source),date);
      return {...original,moves:(original.moves||[]).map(move=>{
        const target=saved[dailyTargetKey(id,date,canonicalExercise(move.id))];
        return Number.isInteger(target)&&target>0&&target<=99?{...move,targetSets:target}:{...move};
      }),appliedSource:applied?.sourceDate||null};
    }
    function setPlanLink(planId){planLink=planId===undefined?null:{actor:profileId,day:journalDate,move:movementId,point:sourceId,planId};}
    function currentPlanBinding(){return !selectedSet&&!backfillMode&&planLink&&planLink.actor===profileId&&planLink.day===journalDate&&planLink.move===movementId&&planLink.point===sourceId?planLink.planId:undefined;}
    const smartPrefKey=(id,actor=profileId,day=journalDate)=>JSON.stringify(['smart-equipment-v1',actor,day,canonicalExercise(id)]);
    const relation=(target,actual)=>GymPlans.smartCompatible(target,actual,canonicalExercise,id=>movement(id)?.name);
    function smartPlanMoves(source=data){const day=executionPlan(profileId,journalDate,source);return day.isFreeDay?[]:day.moves||[];}
    function smartContext(id=movementId,point=sourceId,fromPlan=false){
      if(!id||!canRecord()||selectedSet||backfillMode||journalDate!==localDate())return null;
      let actual=movement(id);if(!actual)return null;
      const planned=smartPlanMoves(),binding=fromPlan?canonicalExercise(id):currentPlanBinding();
      const target=binding===null?null:binding!==undefined?planned.find(m=>canonicalExercise(m.id)===binding):planned.find(m=>canonicalExercise(m.id)===canonicalExercise(id))||planned.find(m=>m.altId&&canonicalExercise(m.altId)===canonicalExercise(id));
      if(fromPlan&&target){const pref=readConvenience()[smartPrefKey(target.id)],other=pref&&linkedMoves.get(pref.pointId)?.find(m=>canonicalExercise(m.id)===pref.moveId);if(other&&relation(target,other)){actual=other;point=pref.pointId;}}
      const focus=target||actual,candidates={};
      for(const [pid,moves] of linkedMoves){if(pid===point){candidates[pid]='current';continue;}if(moves.some(m=>canonicalExercise(m.id)===canonicalExercise(actual.id)||canonicalExercise(m.id)===canonicalExercise(focus.id)))candidates[pid]='same';else if(moves.some(m=>relation(focus,m)))candidates[pid]='alternative';}
      return {actor:profileId,day:journalDate,planId:target?canonicalExercise(target.id):null,moveId:canonicalExercise(actual.id),pointId:point||'',name:focus.name,candidates};
    }
    function smartChoices(ctx,pointId,moveId){
      if(!ctx||ctx.actor!==profileId||ctx.day!==journalDate||journalDate!==localDate()||!canRecord()||isSaving()||selectedSet||backfillMode)return null;
      const actual=linkedMoves.get(pointId)?.find(m=>canonicalExercise(m.id)===canonicalExercise(moveId));if(!actual)return null;
      const planned=smartPlanMoves(),target=planned.find(m=>canonicalExercise(m.id)===ctx.planId),exact=planned.filter(m=>canonicalExercise(m.id)===canonicalExercise(actual.id));
      const matches=[...exact];if(target&&relation(target,actual)&&!matches.some(m=>canonicalExercise(m.id)===ctx.planId))matches.push(target);
      const unique=[...new Map(matches.map(m=>[canonicalExercise(m.id),{id:canonicalExercise(m.id),name:m.name}])).values()];
      return unique.length?unique:[{id:null,name:'加练 · '+actual.name}];
    }
    function openSmart(ctx,pointId,moveId,planId){
      refresh();const choices=smartChoices(ctx,pointId,moveId);if(!choices?.some(x=>x.id===planId))return false;
      if(pane!=='log')showPane('log');clearSportForm();pickerPoint=null;
      chooseMovement(moveId,pointId,planId);
      if(planId!==null)writeConvenience(smartPrefKey(planId),{moveId:canonicalExercise(moveId),pointId});
      return true;
    }
    function choosePlanned(id,point){
      const canonical=canonicalExercise(id),target=smartPlanMoves().find(m=>canonicalExercise(m.id)===canonical),pref=readConvenience()[smartPrefKey(canonical)];
      const actual=pref&&linkedMoves.get(pref.pointId)?.find(m=>canonicalExercise(m.id)===pref.moveId);
      if(!backfillMode&&journalDate===localDate()&&target&&actual&&relation(target,actual)){chooseMovement(actual.id,pref.pointId,canonical);return;}
      chooseMovement(id,planPointFor(id,point)?.id||undefined,!backfillMode&&journalDate===localDate()&&target?canonical:undefined);
    }
    function activeGoal(id=movementId){
      const day=executionPlan(),progress=progressFor(profileId,journalDate),canonical=canonicalExercise(id);
      const status=GymPlans.planStatus(day,progress,canonicalExercise);
      const binding=id===movementId?currentPlanBinding():undefined;
      const match=binding===null?null:binding!==undefined?status.moves.find(x=>canonicalExercise(x.move.id)===binding):status.moves.find(x=>canonicalExercise(x.move.id)===canonical)||status.moves.find(x=>x.move.altId&&canonicalExercise(x.move.altId)===canonical);
      if(match)return {id:canonicalExercise(match.move.id),target:match.target??3,done:match.done,actual:match.actual};
      const saved=readConvenience()[dailyTargetKey(profileId,journalDate,canonical)];
      if(Number.isInteger(saved)&&saved>0&&saved<=99){
        return {id:canonical,target:saved,done:progress.validSets.filter(s=>canonicalExercise(s.movementId)===canonical).length};
      }
      return null;
    }
    function addDailyGroup(id,point,open=false){
      if(isSaving()||!canRecord()||journalDate!==localDate()||backfillMode||!movement(id))return;
      const goal=activeGoal(id);
      if(!goal)return;
      const target=Math.min(99,Math.max(goal.target,goal.done)+1);
      if(target<=goal.target)return;
      if(!writeConvenience(dailyTargetKey(profileId,journalDate,goal.id),target)){feedback('加组目标未能保存。',true);return;}
      if(open)chooseMovement(id,point||undefined,id===movementId?currentPlanBinding():undefined);else renderLog();
    }
    const warmupTemplates = {
      upper: [
        ['泡沫轴·上背／胸侧', '30秒／每侧20秒'],
        ['弹力带·站姿划船', '15–20次'],
        ['首个动作·轻重量', '1–2组'],
      ],
      lower: [
        ['泡沫轴·臀腿肌群', '每侧30秒'],
        ['徒手深蹲／髋铰链', '10–12次'],
        ['首个动作·轻重量', '1–2组'],
      ],
      full: [
        ['泡沫轴·重点肌群', '每部位30秒'],
        ['动态关节活动', '10–12次'],
        ['首个动作·轻重量', '1–2组'],
      ],
    };
    function renderWarmup(day){
      const box=get('warmup');box.hidden=Boolean(day.isFreeDay||backfillMode||journalDate!==localDate()||movementId||sportContext||!canRecord());if(box.hidden)return;
      const descriptor=[day.title,day.category,...(day.moves||[]).map(m=>m.name)].join(' ');
      const lower=/臀|腿|倒蹬|提踵|深蹲|硬拉/.test(descriptor),upper=/胸|背|肩|臂|卧推|划船|下拉/.test(descriptor);
      const kind=upper&&!lower?'upper':lower&&!upper?'lower':'full';
      const key=JSON.stringify(['warmup-v1',profileId,journalDate]),done=readConvenience()[key]===true;
      if(box.dataset.key!==key){box.dataset.key=key;box.open=false;}
      box.dataset.done=String(done);
      get('warmup-summary').textContent='热身';
      const rows=warmupTemplates[kind].map(([move,dose])=>{const li=node('li','ep-warmup-row');li.append(node('span',null,move),node('small',null,dose));return li;});
      get('warmup-list').replaceChildren(...rows);
      const doneBtn=get('warmup-done');
      doneBtn.textContent=done?'✓ 已完成':'完成';doneBtn.setAttribute('aria-pressed',String(done));doneBtn.onclick=e=>{
        e.preventDefault();e.stopPropagation();
        if(isSaving()||!canRecord()||journalDate!==localDate()||box.dataset.key!==key)return;
        const nextDone=!done;
        if(!writeConvenience(key,nextDone?true:null)){feedback('热身打卡未能保存。',true);return;}
        if(nextDone)box.open=false;
        renderWarmup(executionPlan());
      };
    }
    function renderPlanBanner() {
      const banner = get('plan-banner');
      if (!banner) return;
      const expanded = banner.querySelector('.plan-today-details')?.open ?? false;const priorProgress=banner.querySelector('progress')?.value;
      const viewKey = JSON.stringify([profileId,journalDate]);
      const sameView=banner.dataset.viewKey===viewKey;const keepExpanded = sameView && expanded;
      banner.dataset.viewKey = viewKey;
      banner.replaceChildren();
      planStartDock.replaceChildren();
      planStartDock.hidden = true;
      const profile = person();
      if (!profile || !canRecord()) {
        get('today-title').hidden=true;get('warmup').hidden=true;
        banner.hidden = true;
        return;
      }
      const dow = GymPlans.weekdayNumber(journalDate);
      const dayPlan = executionPlan(profile.id,journalDate);
      renderWarmup(dayPlan);
      banner.hidden = false;
      if(dayPlan.appliedSource&&!movementId&&!backfillMode){const b=node('button','journal-quiet ep-applied-plan','已应用 '+GymPlans.dayNames[GymPlans.weekdayNumber(dayPlan.appliedSource)]+'课表 · 恢复今日原课表');b.type='button';b.dataset.clearApplied='1';banner.append(b);}
      const plannedMoves=dayPlan.isFreeDay?[]:(dayPlan.moves||[]);
      const title=get('today-title');title.textContent=GymPlans.displayTitle(dayPlan.title);title.hidden=Boolean(movementId||backfillMode||(plannedMoves.length));
      if(backfillMode&&!movementId){const head=node('div','plan-banner-head');head.append(node('span','plan-banner-title',title.textContent));banner.append(head);}
      const plannedIds=new Set(plannedMoves.flatMap(m=>[m.id,m.altId].filter(Boolean).map(id=>aliases.get(id)??id)));
      const planTargets=new Set(plannedMoves.map(m=>canonicalExercise(m.id)));
      const extras=[...dayGroups(todaySets().filter(s=>Object.hasOwn(s,'planMoveId')?!planTargets.has(s.planMoveId):!plannedIds.has(canonicalExercise(s.movementId))))];
      const appendExtras=list=>{for(const [id,group] of extras){
        const row=node('div','plan-move-row'),btn=rowButton('', 'resumeMove',id),goal=activeGoal(id),complete=Boolean(goal&&goal.done>=goal.target);row.dataset.complete=String(complete);
        btn.classList.add('plan-move-tile');btn.setAttribute('aria-pressed',String(id===movementId));const label=node('span','plan-move-label');label.append(node('strong',null,movementName(group.sample)),node('small',null,'加练'));btn.append(label,node('span','plan-move-count',goal?`${goal.done} / ${goal.target}`:`${group.sets.length} 组`),node('span',complete?'plan-move-mark':'ep-chevron',complete?'✓':''));row.append(btn);
        list.append(row);
      }};
      const sortRows=list=>{const rows=[...list.children];rows.sort((a,b)=>Number(a.dataset.complete==='true')-Number(b.dataset.complete==='true'));list.append(...rows);};
      if (plannedMoves.length) {
        const status=GymPlans.planStatus(dayPlan,progressFor(profileId,journalDate),id=>aliases.get(id)??id);
        const moves=status.moves.map(x=>({...x,planned:x.target}));
        const known=moves.every(x=>x.planned!==null&&x.planned>0);
        if(known){
          const total=moves.reduce((n,x)=>n+x.planned,0),done=moves.reduce((n,x)=>n+Math.min(x.done,x.planned),0);
          const bar=node('div','plan-today-progress');
          if(!movementId&&!backfillMode){
            const headRow=node('div','ep-today-head');
            headRow.append(node('strong','plan-banner-title',title.textContent),node('span','journal-history-meta',(status.complete?'✓ 已完成 · ':'')+done+' / '+total+' 组'));
            bar.append(headRow);
          }else{
            bar.append(node('span','journal-history-meta',(status.complete?'✓ 已完成 · ':'')+done+' / '+total+' 组'));
          }
          const p=node('progress');p.max=total;p.value=done;if(sameView&&Number.isFinite(priorProgress)&&priorProgress!==done&&!window.EasyInteraction.reduced()){const start=performance.now(),from=priorProgress;const tick=now=>{if(!p.isConnected)return;const t=Math.min(1,(now-start)/200);p.value=from+(done-from)*(1-(1-t)**3);if(t<1)requestAnimationFrame(tick);};p.value=from;requestAnimationFrame(tick);}p.setAttribute('aria-label','今日组数进度');bar.append(p);banner.append(bar);
        }else if(!movementId&&!backfillMode){title.hidden=false;}
        const next=moves.find(x=>x.planned!==null&&x.done<x.planned);
        const makeMove=x=>{
          const row=node('div','plan-move-row'),btn=node('button','journal-quiet plan-move-tile');
          btn.type='button';btn.dataset.planMove=x.move.id;
          if(x.move.pointId)btn.dataset.planPoint=x.move.pointId;
          btn.setAttribute('aria-pressed',String(movementId===(aliases.get(x.move.id)??x.move.id)||movementId===(aliases.get(x.move.altId)??x.move.altId)));
          const complete=x.planned!==null&&x.done>=x.planned;row.dataset.complete=String(complete);
          const check=node('span','plan-move-mark',complete?'✓':'');check.setAttribute('aria-hidden','true');
          const label=node('span','plan-move-label');let target=GymPlans.formatTarget(x.move);if(x.planned!==null)target=target.replace(/^\d+\s*组\s*[×xX·]?\s*/,'');if(x.move.altId)target=target.replace(/（可改[^（）]+）|\(可改[^()]+\)/g,'').trim();label.append(node('strong',null,x.move.name));if(target)label.append(node('small',null,target));const pref=!backfillMode&&journalDate===localDate()?readConvenience()[smartPrefKey(x.move.id)]:null;if(pref&&points.has(pref.pointId)&&linkedMoves.get(pref.pointId)?.some(m=>canonicalExercise(m.id)===pref.moveId&&relation(x.move,m))&&(pref.pointId!==x.move.pointId||pref.moveId!==canonicalExercise(x.move.id)))label.append(node('small',null,'今日使用 · '+points.get(pref.pointId).code+' '+(movement(pref.moveId)?.name||'')));if(x.actual!==x.done)label.append(node('small',null,'实记 '+x.actual+' 组'));
          const point=planPointFor(x.move.id,x.move.pointId,journalDate,{fallbackFirst:true});
          
          btn.append(label,node('span','plan-move-count',x.planned!==null?x.done+' / '+x.planned:x.actual+' 组'),check);if(!complete)check.classList.add('ep-chevron');
          if(complete){btn.setAttribute('aria-label',x.move.name+'，记录组数达到参考目标，'+x.done+'组');}
          row.append(btn);
          if(point){const map=node('button','journal-quiet plan-alternate plan-point-link');map.type='button';map.innerHTML='<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M20 10c0 6-8 11-8 11S4 16 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/></svg>';map.dataset.locateToday=x.move.id;map.dataset.locatePoint=point.id;map.setAttribute('aria-label','在地图查看'+x.move.name);map.title=point.code??point.name;row.append(map);}
          return row;
        };
        if(movementId){
          if(next&&next.move.id!==movementId&&next.move.altId!==movementId){const shortcut=node('button','journal-quiet plan-next-move plan-next-compact','下一项建议 · '+next.move.name);shortcut.type='button';shortcut.dataset.planMove=next.move.id;if(next.move.pointId)shortcut.dataset.planPoint=next.move.pointId;banner.append(shortcut);}
          const details=node('details','plan-today-details');details.open=keepExpanded;details.append(node('summary',null,'全部今日动作'));const list=node('div','plan-today-grid');for(const x of moves)list.append(makeMove(x));appendExtras(list);sortRows(list);details.append(list);banner.append(details);
        }else{const list=node('div','plan-today-grid');for(const x of moves)list.append(makeMove(x));appendExtras(list);sortRows(list);banner.append(list);}
      } else {banner.append(node('p','journal-history-meta',extras.length?'自由训练 · 已记录动作':'自由训练，按需添加运动。'));const list=node('div','plan-today-grid');appendExtras(list);sortRows(list);banner.append(list);}
    }

    function renderDaySports() {
      const box = get('day-sports');
      const sports = todaySports();
      box.replaceChildren();
      box.hidden = !sports.length;
      if (!sports.length) return;
      const head = node('div', 'journal-card-head');
      head.append(node('h3', null, '其它运动'), node('span', 'journal-badge', `${sports.length} 项`));
      box.append(head);
      const list = node('ul', 'journal-set-list');
      for (const sport of sports) {
        const row = node('li', 'journal-set');
        row.append(node('span', null, sportText(sport)));
        if (canRecord()) {
          const actions = node('div', 'journal-actions journal-set-actions');
          if (sportDeleteId === sport.id) {
            actions.append(
              rowButton('确认删除', 'confirmDeleteSport', sport.id),
              rowButton('取消', 'cancelDeleteSport', sport.id),
            );
          } else {
            actions.append(
              rowButton('编辑', 'editSport', sport.id),
              rowButton('删除', 'deleteSport', sport.id),
            );
          }
          row.append(actions);
        }
        list.append(row);
      }
      box.append(list);
    }

    function renderLog() {
      const sets = todaySets();
      const sportsToday = todaySports();
      const groups = dayGroups();
      const item = movement(movementId);
      const active = activeSets();
      const backfill=backfillMode;
      const writable = canRecord();
      get('heading').textContent = backfill ? '补记训练' : '今天训练';
      get('heading').hidden=!backfill;
      const sportNote = sportsToday.length ? ` · ${sportsToday.length} 项其它运动` : '';
      const hasRecords=Boolean(sets.length||sportsToday.length);
      const activeDayPlan=writable?executionPlan():null,hasPlannedList=Boolean(activeDayPlan&&!activeDayPlan.isFreeDay&&activeDayPlan.moves?.length);
      controls['log-date'].hidden=(!hasRecords&&!backfill)||(!backfill&&hasPlannedList&&!sportsToday.length);
      controls['log-date'].textContent = hasRecords ? `${backfill ? dateLabel(journalDate)+' · ' : ''}${groups.size} 个动作 · ${sets.length} 组${sportNote}` : (backfill ? dateLabel(journalDate) : '');
      controls['return-today'].hidden=!backfill;get('backfill-warning').hidden=!backfill;get('backfill-date').textContent=journalDate;
      get('pick-map').hidden = !backfill || !writable || Boolean(selectedSet);
      get('open-sport').disabled = !writable;
      get('quick-body').disabled = !writable;
      controls['open-picker'].disabled = !writable;
      controls['day-moves'].replaceChildren();
      controls['day-moves'].hidden = true;
      renderPlanBanner();
      renderDaySports();
      controls['empty-log'].hidden = writable;
      controls['empty-log'].textContent = storageReadable?'请先添加训练人。':'本机数据读取失败，已暂停记录，请检查备份与诊断。';
      controls.entry.hidden = !item || !writable;
      controls['set-form'].hidden = !item || !writable;
      updateDock();
      controls['entry-heading'].textContent = item?.name ?? '';
      renderSource();
      renderMachineSettings();
      const timed=Boolean(item?.timed);
      controls['reps-label'].textContent = timed?'持续时长（秒）':item?.perSide?'每侧次数':'次数';
      controls.reps.placeholder = timed ? '秒' : '12';
      for(const b of controls['set-form'].querySelectorAll('[data-adjust="reps"]'))b.setAttribute('aria-label',(b.dataset.direction==='1'?'增加':'减少')+(timed?'5秒':'次数'));
      controls['active-count'].textContent = '已记录 '+active.length+' 组';
      const goal=item&&writable?activeGoal(movementId):null;get('active-goal').textContent=goal&&!backfillMode?(currentPlanBinding()&&currentPlanBinding()!==canonicalExercise(movementId)?'归入 '+(movement(goal.id)?.name||'原计划')+' · '+goal.done+'/'+goal.target+' 组':'目标 '+goal.target+' 组'):'';get('add-one').hidden=!goal||backfillMode||Boolean(selectedSet)||goal.done<goal.target||goal.target>=99;
      get('alt-switch').hidden=true; // one map switch replaces the separate alternate button.
      element.dataset.recording=String(Boolean(item&&writable));
      controls['edit-label'].hidden = !selectedSet;
      controls['edit-label'].textContent = selectedSet ? `正在编辑第 ${active.findIndex(set => set.id === selectedSet.id) + 1} 组` : '';
      controls.undo.hidden = Boolean(selectedSet)||!lastSaved || !todaySets().some(set => set.id === lastSaved.id && set.updatedAt === lastSaved.updatedAt);
      updateSaveLabel();
      renderLast();

      const completed = controls.completed;
      completed.replaceChildren();
      completed.hidden = !active.length;
      if (!active.length) return;
      completed.append(node('h4', null, '本次已完成'));
      const list = node('ol', 'journal-set-list');
      active.forEach((set, index) => {
        const row = node('li', 'journal-set');
        row.append(node('span', null, `第 ${index + 1} 组 · ${setText(set)}`));
        const editButton = rowButton('编辑', 'edit', set.id);
        editButton.setAttribute('aria-label', `编辑第 ${index + 1} 组`);
        row.append(editButton);
        list.append(row);
      });
      completed.append(list);
    }

    const primaryMuscles={
      '坐姿腿弯举':'腘绳肌','俯卧腿弯举':'腘绳肌','坐姿腿屈伸':'股四头肌','倒蹬':'股四头肌','哈克深蹲':'股四头肌','腰带深蹲':'股四头肌','史密斯深蹲':'股四头肌','哑铃高脚杯深蹲':'股四头肌','器械提踵':'小腿','坐姿髋内收':'大腿内收肌','坐姿髋外展':'臀部外展肌','器械臀桥':'臀大肌','器械臀部推蹬':'臀大肌','臀部深蹲':'臀大肌','哑铃罗马尼亚硬拉':'腘绳肌','史密斯罗马尼亚硬拉':'腘绳肌','器械侧平举':'肩中束','绳索侧平举':'肩中束','哑铃侧平举':'肩中束','反向飞鸟':'肩后束','绳索面拉':'肩后束','器械推肩':'肩前束','坐姿哑铃推肩':'肩前束','杠铃推举':'肩前束','高位下拉':'背阔肌','宽握高位下拉':'背阔肌','引体向上':'背阔肌','辅助引体向上':'背阔肌','胸托划船':'上背部','坐姿绳索划船':'上背部','T 杠划船':'上背部','杠铃俯身划船':'上背部','单臂哑铃划船':'背部','器械弯举':'肘屈肌','杠铃弯举':'肘屈肌','哑铃弯举':'肘屈肌','哑铃锤式弯举':'肘屈肌','牧师凳弯举':'肘屈肌','绳索下压':'肱三头肌','器械过顶臂屈伸':'肱三头肌','哑铃颈后臂屈伸':'肱三头肌','死虫式':'核心','平板支撑':'核心','鸟狗式':'核心','核心训练':'核心','器械举腿':'核心'};
    function reportRange(){
      const now=localDate(),dates=GymPlans.currentWeekDates(now,localDate),choice=get('report-range').value;
      const shift=(d,n)=>{const [y,m,day]=d.split('-').map(Number);return localDate(new Date(y,m-1,day+n));};
      if(choice==='previous')return {start:shift(dates[1],-7),last:shift(dates[1],-1)};
      if(choice==='30')return {start:shift(now,-29),last:now};
      if(choice==='all')return {start:[...personSets(),...personSports()].reduce((d,s)=>s.day<d?s.day:d,now),last:now};
      if(choice==='custom'){const start=get('report-start').value,last=get('report-end').value;if(!start||!last||start>last||last>now)return null;return {start,last};}
      return {start:dates[1],last:now};
    }
    function makeWeekReport(){
      const range=reportRange();if(!range)return null;
      const {start,last}=range;
      const all=personSets(), sets=all.filter(s=>s.day>=start&&s.day<=last);
      const sports=personSports().filter(s=>s.day>=start&&s.day<=last);
      const days=new Set([...sets,...sports].map(x=>x.day)).size;
      const counts=new Map();
      let warm=0,formal=0,unknown=0;
      const eligible=s=>s.setType!=='warmup'&&Number.isFinite(s.weight)&&Number.isInteger(s.reps)&&s.reps>0&&pointIdOf(s)&&weightTypes[s.mode]?.field&&!/估计|待确认|待核/.test(s.note||'');
      const key=s=>JSON.stringify([s.movementId,pointIdOf(s),s.mode,s.reps,!!s.perSide]);
      const better=(s,b)=>!b||(s.mode==='assisted'?s.weight<b.weight:s.weight>b.weight);
      const old=new Map(),current=new Map();
      for(const s of all){if(!eligible(s)||s.day>last)continue;const k=key(s),map=s.day<start?old:current;if(better(s,map.get(k)))map.set(k,s);}
      for(const s of sets){
        if(s.setType==='warmup'){warm++;continue;}
        if(s.setType==='work')formal++;else unknown++;
        const name=movementName(s);const category=primaryMuscles[name]||GymCatalog.categoryNames[GymCatalog.movements[name]?.[0]]||'未分类';
        counts.set(category,(counts.get(category)||0)+1);
      }
      const improvements=[...current].filter(([k,s])=>old.has(k)&&better(s,old.get(k))).map(([k,s])=>({name:movementName(s),mode:weightTypes[s.mode].name,from:old.get(k).weight,to:s.weight,reps:s.reps,point:pointOf(s)?.code||'',assisted:s.mode==='assisted'}));
      const cats=[...counts].sort((a,b)=>b[1]-a[1]);
      return {days,sets,formal,unknown,warm,cats,improvements,start,last};
    }
    function renderDataOverview(){const box=get('data-overview');box.replaceChildren();const end=localDate(),start=GymPlans.currentWeekDates(end,localDate)[1],sets=personSets().filter(s=>s.day>=start&&s.day<=end),sports=personSports().filter(s=>s.day>=start&&s.day<=end),days=new Set([...sets,...sports].map(x=>x.day)).size;const weights=data.bodyStats.filter(x=>x.profileId===profileId&&x.day<=end&&Number.isFinite(x.weight)&&x.weight>0).sort((a,b)=>b.day.localeCompare(a.day));const rows=[['本周训练',days+' 天',sets.length+' 组'],['最新体重',weights.length?weights[0].weight+' kg':'—',weights.length?weights[0].day:'暂无实测']];for(const [label,value,detail] of rows){const weight=label==='最新体重',b=node(weight?'button':'div','easy-week-stat'+(weight?' ep-stat-link':''));if(weight){b.type='button';b.setAttribute('aria-label','查看或记录身体数据');b.addEventListener('click',()=>{showPane('measurements');measurements.render();});}b.append(node('span','journal-history-meta',label),node('strong',null,value),node('small','journal-history-meta',detail));box.append(b);}}
    function renderWeekReport(){
      const box=get('week-report-content'),r=makeWeekReport();box.replaceChildren();
      if(!r){box.append(node('p','journal-history-meta','请选择有效日期范围，结束日期不能晚于今天。'));return;}
      box.append(node('p','journal-history-meta',r.start+' — '+r.last+' · '+(person()?.name||'未选训练人')));
      const grid=node('div','easy-week-grid');
      for(const [label,value] of [['训练天数',r.days+' 天'],['训练组数',r.sets.length+' 组'],['重量进步',r.improvements.length+' 项']]){const b=node('div','easy-week-stat');b.append(node('span','journal-history-meta',label),node('strong',null,value));grid.append(b);}box.append(grid);
      // Show recorded groups without requiring an artificial warm-up/work classification.
      // Legacy types remain intact in exports and analysis semantics.
      for(const [category,n] of r.cats){const row=node('div','easy-muscle-row');const bar=node('progress');bar.max=Math.max(1,r.formal+r.unknown);bar.value=n;bar.setAttribute('aria-label',category+'记录组数');row.append(node('span',null,GymCatalog.categoryNames[category]||category),bar,node('span',null,n+'组'));box.append(row);}
      if(r.improvements.length){box.append(node('h4',null,'同条件重量进步'));for(const x of r.improvements)box.append(node('p','journal-history-meta',x.name+' '+x.point+' · '+x.mode+' '+x.from+' → '+x.to+'kg × '+x.reps+(x.assisted?'（助力降低）':'')));}
    }
    get('report-range').addEventListener('change',()=>{const custom=get('report-range').value==='custom';get('report-custom').hidden=!custom;if(custom){get('report-start').value||=GymPlans.currentWeekDates(localDate(),localDate)[1];get('report-end').value||=localDate();}renderWeekReport();});
    for(const id of ['report-start','report-end']){get(id).max=localDate();get(id).addEventListener('change',()=>{renderWeekReport();});}
    controls.history.addEventListener('toggle',e=>{const d=e.target;if(!d.matches?.('details[data-history-group]')||d.parentElement!==controls.history||!d.open)return;for(const x of controls.history.querySelectorAll(':scope > details[data-history-group][open]'))if(x!==d&&!x.querySelector('details[open],input:focus,textarea:focus,select:focus'))x.open=false;window.EasyInteraction.animate(d,[{opacity:.8},{opacity:1}],180);},true);
    function renderHistory() {
      const entries = personEntries();
      const sports = personSports();
      if (pane === 'history') {renderDataOverview();renderCalendar(entries, sports);renderWeekReport();health.render();}
      const availableMoves = new Map(entries.map(entry => [entry.movementId, movementName(entry)]));
      if (!availableMoves.has(historyMove)) historyMove = '';
      controls['history-movement'].replaceChildren();
      appendOption(controls['history-movement'], '', '全部动作');
      for (const [id, name] of availableMoves) appendOption(controls['history-movement'], id, name);
      controls['history-movement'].value = historyMove;
      controls['history-movement'].hidden = !availableMoves.size;
      const visibleGroups = visibleHistoryGroups();
      const dateSelected = !calendarMonth || historyDate.startsWith(calendarMonth);
      const sportsOnDay = dateSelected && !historyMove ? historySports() : [];
      const count = visibleGroups.reduce((total, [, group]) => total + group.sets.length, 0);
      const sportSummary = sportsOnDay.length ? ` · ${sportsOnDay.length} 项其它运动` : '';
      controls.summary.textContent = dateSelected
        ? `${dateLabel(historyDate)} · ${visibleGroups.length} 个动作 · ${count} 组${sportSummary}${historyMove ? ' · 当前筛选' : ''}`
        : '请选择日期';
      const openGroups=new Set([...controls.history.querySelectorAll('details[data-history-group][open]')].map(d=>d.dataset.historyGroup));
      controls.history.replaceChildren();
      if (dateSelected && !visibleGroups.length && !sportsOnDay.length) {
        const empty = historyMove ? '这一天没有这个动作的记录。' : '这一天还没有记录。';
        controls.history.append(node('p', 'journal-empty', empty));
      }
      for (const [id, group] of visibleGroups) {
        const section = node('details', 'journal-history-group history-fold');section.dataset.historyGroup=id;section.open=openGroups.has(id)||group.sets.some(s=>s.id===deleteId);
        const title=node('summary','history-fold-title');title.append(node('span','ep-list-name',movementName(group.sample)),node('span','ep-list-count',group.sets.length+' 组'));section.append(title);
        const heading = node('div', 'journal-history-group-head');
        const groupActions = node('div', 'history-action-menu');
        const actionList=node('div','journal-actions');actionList.append(rowButton('看趋势','showTrend',id),rowButton('更正记录','correctMovement',id));
        groupActions.append(actionList);heading.append(groupActions);
        const recordedPoints = new Set(group.sets.map(pointOf).filter(Boolean));
        const pointIds=new Set(group.sets.map(s=>pointOf(s)?.id??''));
        const sharedPoint=recordedPoints.size===1&&pointIds.size===1;
        const modes=new Set(group.sets.filter(s=>weightTypes[s.mode]?.field).map(s=>s.mode));const sharedMode=modes.size===1&&[...modes][0]!=='total'&&group.sets.every(s=>!weightTypes[s.mode]?.field||s.mode===[...modes][0]);
        const pointActions=node('div','history-point-actions');
        for (const point of recordedPoints){const b=rowButton(point.code,'locatePoint',point.id);b.classList.add('history-point-link');b.setAttribute('aria-label','地图定位 '+point.code);pointActions.append(b);}
        if(recordedPoints.size)heading.append(pointActions);
        section.append(heading);
        if(sharedMode)section.append(node('p','journal-history-meta history-weight-mode',weightTypes[[...modes][0]].name+'（kg）'));
        if (group.sets.length) {
          const list = node('ol', 'journal-set-list');
          group.sets.forEach((set, index) => {
            const row = node('li', 'journal-set');
            const point = pointOf(set);
            row.classList.add('journal-history-entry');
            const label=`第 ${index + 1} 组 · ${setText(set,sharedMode)}${point&&!sharedPoint ? ` · ${point.code}` : (!point&&recordedPoints.size?' · 未标器械':'')}`;
            const detail=node('details','journal-history-row-menu');detail.open=deleteId===set.id;
            detail.append(node('summary',null,label));
            const actions = node('div', 'journal-actions journal-set-actions');
            if (deleteId === set.id) {
              actions.append(rowButton('确认删除', 'confirmDelete', set.id), rowButton('取消', 'cancelDelete', set.id));
            } else {
              actions.append(rowButton('编辑', 'edit', set.id), rowButton('删除', 'delete', set.id));
            }
            if (canRecord()){detail.append(actions);row.append(detail);}else row.append(node('span',null,label));
            list.append(row);
          });
          section.append(list);
        }
        for (const backup of data.correctionBackups.filter(entry => matchesDayMove(entry, group.sample))) {
          const details = node('details', 'journal-correction-backup');
          details.append(node('summary', null, '查看更正前的输入（待核）'));
          const original = backup.sets[0];
          const profile = data.profiles.find(entry => entry.id === original.profileId);
          details.append(node('p', null, `${dateLabel(original.day)} · ${profile?.name ?? ''} · ${original.movementName}`));
          const list = node('ol', 'journal-set-list');
          backup.sets.forEach((set, index) => {
            list.append(node('li', 'journal-set', `第 ${index + 1} 组 · ${setText(set)}`));
          });
          details.append(list);
          section.append(details);
        }
        controls.history.append(section);
      }
      if (sportsOnDay.length) {
        const section = node('section', 'journal-history-group journal-history-sports');
        const heading = node('div', 'journal-history-group-head');
        heading.append(node('h3', null, `其它运动 · ${sportsOnDay.length} 项`));
        section.append(heading);
        const list = node('ul', 'journal-set-list');
        for (const sport of sportsOnDay) {
          const row = node('li', 'journal-set');
          row.append(node('span', null, sportText(sport)));
          if (canRecord()) {
            const actions = node('div', 'journal-actions journal-set-actions');
            if (sportDeleteId === sport.id) {
              actions.append(
                rowButton('确认删除', 'confirmDeleteSport', sport.id),
                rowButton('取消', 'cancelDeleteSport', sport.id),
              );
            } else {
              actions.append(
                rowButton('编辑', 'editSport', sport.id),
                rowButton('删除', 'deleteSport', sport.id),
              );
            }
            row.append(actions);
          }
          list.append(row);
        }
        section.append(list);
        controls.history.append(section);
      }
      const hasDayContent = visibleGroups.length > 0 || sportsOnDay.length > 0;
      const hasAnyContent = entries.length > 0 || sports.length > 0;
      controls['copy-day'].disabled = !hasDayContent;
      controls['export-day'].disabled = !hasDayContent;
      controls['export-all'].disabled = !hasAnyContent;
      controls['copy-day'].textContent = historyMove ? '复制筛选结果' : '复制当天记录';
      controls['export-day'].textContent = historyMove ? '导出筛选结果 CSV' : '导出当天 CSV';
      get('history-prev').disabled = !adjacentHistoryDay(-1);
      get('history-next').disabled = !adjacentHistoryDay(1);
      get('backfill').disabled = !dateSelected || !canRecord() || historyDate > localDate();get('backfill').textContent=count||sportsOnDay.length?'添加记录':'补记这一天';
    }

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
      if (pane === 'history') renderHistory();
      if (pane === 'plan') plans.render();
      if (pane === 'measurements') measurements.render();
      if (pane === 'health') health.render();
      element.dispatchEvent(new CustomEvent('journal-context'));
    }

    const viewPositions=new Map(),historyViews=new Map();
    const positionKey=(id=profileId,p=pane)=>JSON.stringify([id,p]);
    function showPane(next) {
      if (pane === next || savingSet || savingSport || pendingCount) return;
      viewPositions.set(positionKey(),scroll.scrollTop);
      saveTrainingContext();
      if(pane==='log'){if(journalDate===localDate()&&profileId)writeConvenience(contextKey(),{active:false});journalDate=localDate();backfillMode=false;selectedSet=null;recordContext=null;recordReturn=null;movementId='';sourceId='';residentIds=[];clearSportForm();}
      get('backfill-warning').hidden=true;
      pane = next;
      element.dataset.pane=pane;
      for (const [key, panel] of [['log', 'log'], ['plan', 'plan-panel'], ['history', 'history-panel'], ['measurements', 'measurements'], ['health', 'health']]) {
        get('show-' + key).setAttribute('aria-pressed', String(pane === key));
        get(panel).hidden = pane !== key;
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
      const point = points.get(sourceId);
      const label=[name,date,point?.code??'未标器械'].join(' · ');get('record-context').textContent=label;get('form-context').textContent=label;
      const action = selectedSet ? '保存修改' : `完成第 ${activeSets().length + 1} 组`;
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
      sourceId = pointIdOf(set);planLink=null;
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
      const possible = movementPoints(id);
      if (isSameMovement) {
        for (const pointId of correction.pointIds) {
          if (points.has(pointId)) possible.set(pointId, points.get(pointId));
        }
      }
      select.replaceChildren();
      appendOption(select, '', '未标点位');
      if (isSameMovement && correction.pointIds.size > 1) {
        appendOption(select, 'keep', '保留各组原点位');
      }
      for (const [pointId, point] of possible) appendOption(select, pointId, `${point.code} · ${point.name}`);
      if (isSameMovement) {
        select.value = correction.pointIds.size > 1 ? 'keep' : [...correction.pointIds][0] ?? '';
      } else {
        select.value = possible.size === 1 ? [...possible.keys()][0] : '';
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
      const saved = await persist(next => {
        if (!activeProfiles(next).some(profile => profile.id === destination.profileId)) {
          throw new JournalError('请选择有效的训练人。');
        }
        const entries = next.sets.filter(entry => matchesDayMove(entry, original));
        if (entries.length !== versions.size || entries.some(entry => !versions.has(entry.id) || versions.get(entry.id) !== entry.updatedAt)) {
          throw new JournalError('原记录已变化，请关闭后重新打开。');
        }
        const name = movement(destination.movementId)?.name ?? entries[0].movementName;
        const backups = next.correctionBackups.filter(backup => matchesDayMove(backup, original));
        for (const backup of backups) Object.assign(backup, destination);
        if (choice !== 'keep' && entries.length) {
          next.correctionBackups.push({ id: newId(), ...destination, sets: entries.map(set => ({ ...set })) });
        }
        for (const entry of entries) {
          const equipmentId = pointId === 'keep' ? pointIdOf(entry) : pointId;
          if(Object.hasOwn(entry,'planMoveId')&&(entry.profileId!==destination.profileId||entry.day!==destination.day||entry.movementId!==destination.movementId))entry.planMoveId=null;
          Object.assign(entry, destination, { movementName: name, equipmentId, updatedAt });
        }
        if (choice === 'reweigh') {
          for (const set of entries) {
            Object.assign(set, { mode: handling.mode, weight: null, perSide: handling.perSide });
          }
        }
      }, controls['correction-feedback']);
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
      if(!await window.EasyInteraction.confirm('永久删除 '+names.join('、')+' 的关联训练、体测、计划及本机健康记录？现用档案不受影响。云端删除将通过原同步机制提交。'))return;
      const owns=x=>chosen.has(x?.profileId);
      const saved=await persist(next=>{for(const id of chosen){if(id!==self.id&&!next.profiles.some(p=>p.id===id&&p.archived))throw new JournalError('档案状态已变化，未执行删除。');}next.profiles=next.profiles.filter(p=>p.id===self.id||!chosen.has(p.id));for(const k of ['sets','activities','sports','bodyStats','plans'])next[k]=next[k].filter(x=>!owns(x));next.correctionBackups=next.correctionBackups.filter(x=>!owns(x)&&!x.sets?.some(owns));if(Array.isArray(next._localTrash))next._localTrash=next._localTrash.filter(x=>!owns(x.set));},get('profile-feedback'));if(!saved)return;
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
      const saved = await persist(next => {
        const profile = next.profiles.find(entry => entry.id === toggleProfile && entry.id !== self.id);
        if (!profile) throw new JournalError('此档案已变动，请重新查看。');
        profile.archived = !profile.archived;
      }, get('profile-feedback'));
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
    controls['day-moves'].addEventListener('click', event => {
      const button = event.target.closest('button[data-resume-move]');
      if (!button) return;
      const id = button.dataset.resumeMove;
      const group = dayGroups().get(id);
      if (group) chooseMovement(id, pointIdOf(group.sets.at(-1) ?? group.sample));
    });
    controls['completed'].addEventListener('click', event => {
      const id = event.target.closest('button[data-edit]')?.dataset.edit;
      const set = activeSets().find(entry => entry.id === id);
      if (set) edit(set);
    });
    controls['show-log'].addEventListener('click', () => {
      if(isSaving())return;if(pane==='log'&&!viewingArchived&&!backfillMode&&!selectedSet)return;
      if (viewingArchived) selectProfile(activeProfiles()[0]?.id ?? '');
      showPane('log');
      journalDate=localDate();backfillMode=false;
      movementId='';sourceId='';
      resetChoice();
    });
    controls['return-today'].addEventListener('click', () => {
      finishRecording();
    });
    get('exit-backfill').addEventListener('click',()=>controls['return-today'].click());
    get('pick-map').addEventListener('click', () => {
      if (!canRecord() || journalDate > localDate()) return;
      element.dispatchEvent(new CustomEvent('pick-equipment', { detail: { day: journalDate===localDate()?'':journalDate } }));
    });
    controls['show-history'].addEventListener('click', () => {
      if (pane === 'history') return;
      const destination = historyDate || latestHistoryDate();
      saveTrainingContext();
      showPane('history');
      changeDate(destination, false);
    });
    get('show-plan').addEventListener('click', () => {
      if (pane === 'plan') return;
      showPane('plan');
      plans.render();
    });
    get('show-measurements').addEventListener('click', () => {
      if (pane === 'measurements') return;
      showPane('measurements');
      measurements.render();
    });
    get('show-health').addEventListener('click', () => {
      showPane('health');
      health.render();
    });
    get('open-sport').addEventListener('click', () => {if(controls.picker.open)controls.picker.close();openSportForm();});
    get('quick-body').addEventListener('click',()=>{showPane('measurements');measurements.render();});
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
      let saved;
      try { saved = await persist(next => {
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
      }, get('sport-feedback')); } finally {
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
        const saved = await persist(next => {
          const current = next.sports.find(item => item.id === id);
          if (!current || current.updatedAt !== sport.updatedAt) throw new JournalError('这条运动已变更，请重新查看。');
          next.sports = next.sports.filter(item => item.id !== id);
        });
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
      if(locateBtn){event.stopPropagation();const id=locateBtn.dataset.locateToday,point=locateBtn.dataset.locatePoint,ctx=smartContext(id,point,true);if(ctx)element.dispatchEvent(new CustomEvent('smart-equipment',{detail:ctx}));else locatePlanMove(id,point);return;}
      const moveBtn = event.target.closest('[data-plan-move]');
      if (moveBtn) {
        const id=moveBtn.dataset.planMove,point=moveBtn.dataset.planPoint || '';
        choosePlanned(id,point);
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
      const saved = await persist(next => {
        if (next.profiles.some(existing => existing.id !== id && existing.name === name)) throw new JournalError('这个训练人已存在。');
        if (editId) {
          const profile = activeProfiles(next).find(existing => existing.id === id);
          if (!profile) throw new JournalError('此档案已变动，请重新查看。');
          const before=GymPlans.getWeekPlan(profile,customDaysFor(id,next)).days;
          profile.name = name;
          profile.planTemplate = template;
          savePlanTransition(next,id,before,GymPlans.getWeekPlan(profile,customDaysFor(id,next)).days,localDate());
        } else next.profiles.push({ id, name, planTemplate: template });
      }, get('profile-feedback'));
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
      }, get('movement-feedback'));
      if (!saved) return;
      controls['movement-form'].reset();
      chooseMovement(item.id, pickerPoint?.id);
    });
    function switchTrainingPerson(id) {
      if (!id || id === profileId || savingSet || savingSport || pendingCount || !activeProfiles().some(p => p.id === id)) return false;
      const keepEntry = !element.hidden&&pane === 'log' && !controls.entry.hidden;
      viewPositions.set(positionKey(),scroll.scrollTop);historyViews.set(profileId,{historyDate,calendarMonth,historyMove});
      saveTrainingContext();
      const shared=keepEntry?{movementId,sourceId}:null;
      selectProfile(id);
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
    controls.profile.addEventListener('change', event => {
      if (event.target.matches('.journal-person-select') && !switchTrainingPerson(event.target.value)) {
        event.target.value = viewingArchived ? '' : profileId;
      }
    });
    controls['history-movement'].addEventListener('change', () => {
      historyMove = controls['history-movement'].value;
      controls['copy-fallback'].hidden = true;
      feedback('', false, controls['export-feedback']);
      renderHistory();
    });
    controls['source-label'].addEventListener('click',()=>{if(selectedSet||isSaving())return;const ctx=smartContext();if(ctx){element.dispatchEvent(new CustomEvent('smart-equipment',{detail:ctx}));return;}controls['source-label'].hidden=true;controls['source-row'].hidden=false;controls.source.focus({preventScroll:true});});
    controls.source.addEventListener('change', () => {
      if(savingSet||savingSport||pendingCount){controls.source.value=sourceId;return;}sourceId = controls.source.value;planLink=null;
      resetChoice();
      controls.source.focus({ preventScroll: true });
    });
    controls.mode.addEventListener('change', () => {
      controls.weight.value = '';
      if(!selectedSet&&sourceId&&!fixedWeightMode()&&Object.hasOwn(weightTypes,controls.mode.value)){
        if(!writeConvenience(modePreferenceKey(),controls.mode.value))feedback('计重偏好未能记忆，请检查存储。',true);
      }
      updateWeightMode();
      renderMachineSettings();
      rememberDraft();
      renderLast();
    });
    controls.weight.addEventListener('input', () => rememberDraft());
    controls.reps.addEventListener('input', () => rememberDraft());
    get('repeat-set').addEventListener('click',()=>{const last=activeSets().filter(comparable).at(-1);if(!last||selectedSet)return;populate(last);rememberDraft('已填入今天上一组的数值');renderLast();feedback('已沿用上一组，请核对实际表现后保存。');});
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
      const next=Math.min(Number(input.max),Math.max(Number(input.min),Math.round(value*100)/100));if(String(next)===input.value)return false;input.value=next;window.EasyInteraction.number(input,Math.sign(change));rememberDraft();return true;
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
      if(!oldSet&&ctx.planMoveId!==currentPlanBinding()){feedback('训练归属已变化，请重新打开动作。',true);return;}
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
      if(!oldSet&&Object.hasOwn(ctx,'planMoveId'))set.planMoveId=ctx.planMoveId;
      if(oldSet?.recordedAt)set.recordedAt=oldSet.recordedAt;
      else if(!oldSet&&ctx.mode==='normal')set.recordedAt=new Date().toISOString();
      if (oldSet?.note) set.note = oldSet.note;
      if (!oldSet && weightTypes[mode].field && set.weight === null) {
        feedback('请填写本组实际重量；空杆或自重请选择对应计重方式。', true);
        controls.weight.focus({ preventScroll: true });
        return;
      }
      if (!oldSet && set.reps === null) {
        feedback(item.timed ? '请填写实际持续秒数。' : '请填写实际次数（默认12次）。', true);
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
        if(!oldSet&&typeof set.planMoveId==='string'){const target=smartPlanMoves(next).find(m=>canonicalExercise(m.id)===set.planMoveId);if(!target||!relation(target,item))throw new JournalError('今日计划已变化，请重新选择训练动作。');}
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
      window.EasyInteraction.success(controls['save-set'],15);controls['save-set'].classList.add('ep-saved');setTimeout(()=>controls['save-set'].classList.remove('ep-saved'),500);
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
      render();revealEntry();
      let message=oldSet ? '✓ 修改已保存' : `✓ 第 ${activeSets().length} 组已保存`;
      if(!oldSet&&ctx.mode==='normal'&&ctx.localDate===localDate())try{message=window.EasyInteraction.delight(controls['save-set'],delight,set.day)||message;}catch{}
      feedback(message);
    });

    controls.undo.addEventListener('click', async () => {
      const set = lastSaved;
      if (!set||savingSet||savingSport||pendingCount) return;
      const saved = await deleteSet(set);
      if (!saved) return;
      if(readConvenience()[undoKey(set.profileId,set.day)]?.id===set.id)writeConvenience(undoKey(set.profileId,set.day),null);
      resetChoice();
      window.EasyInteraction.vibrate(10);feedback('已撤销上一组。');
      controls['save-set'].focus({ preventScroll: true });
    });

    function deleteSet(set, errorTarget) {
      return persist(next => {
        const index = next.sets.findIndex(entry => entry.id === set.id && entry.updatedAt === set.updatedAt);
        if (index < 0) throw new JournalError('这组记录已在其他页面更改，请重新查看。');
        const deleted=next.sets[index];
        next._localTrash=[...(Array.isArray(next._localTrash)?next._localTrash:[]).filter(x=>x?.set?.id!==deleted.id),{id:newId(),deletedAt:Date.now(),set:deleted}].filter(x=>Number.isFinite(x?.deletedAt)&&Date.now()-x.deletedAt<30*86400000).slice(-200);
        next.sets.splice(index, 1);
      }, errorTarget,()=>[GymRecordCore.setOperation(set,true)]);
    }

    function trendSeries(movementId) {
      const series = new Map();
      for (const set of personSets()) {
        if (set.movementId !== movementId || !weightTypes[set.mode]?.field || !Number.isFinite(set.weight)
            || set.setType==='warmup' || /估计|待确认|待核/.test(set.note ?? '')) continue;
        const point = pointOf(set);
        const key = JSON.stringify([pointIdOf(set), set.mode, set.reps ?? null, Boolean(set.perSide)]);
        if (!series.has(key)) series.set(key, { point, mode: set.mode, reps: set.reps, perSide: set.perSide, days: new Map() });
        const days = series.get(key).days;
        const previous = days.get(set.day);
        if (!previous || (set.mode === 'assisted' ? set.weight < previous.weight : set.weight > previous.weight)) {
          days.set(set.day, set);
        }
      }
      return [...series.values()].map(group => ({
        ...group,
        records: [...group.days.values()].sort((first, second) => first.day.localeCompare(second.day)),
        comparable: Boolean(group.point && Number.isInteger(group.reps)),
      })).sort((first, second) => Number(second.comparable) - Number(first.comparable)
        || second.records.length - first.records.length
        || second.records.at(-1).day.localeCompare(first.records.at(-1).day));
    }

    function drawTrend(records, { unit = 'kg', value = set => set.weight, connectMissing=true } = {}) {
      const canvas = node('canvas', 'journal-trend-chart');
      canvas.width = 600;
      canvas.height = 214;
      canvas.setAttribute('aria-hidden', 'true');
      const context = canvas.getContext('2d');
      if (!context) return canvas;
      const times = records.map(set => Date.parse(set.day));
      const span = times.at(-1) - times[0];
      const weights = records.map(value);
      const low = Math.min(...weights);
      const high = Math.max(...weights);
      const minimum = low === high ? Math.max(0, low - 1) : low;
      const maximum = low === high ? high + 1 : high;
      const coordinates = weights.map((weight, index) => [
        span ? 76 + (times[index] - times[0]) / span * 497 : 324,
        157 - (weight - minimum) / (maximum - minimum) * 125,
      ]);
      context.strokeStyle = '#dfe1e7';
      context.fillStyle = '#526774';
      context.font = '20px system-ui';
      context.textAlign = 'right';
      for (const [y, weight] of [[32, maximum], [157, minimum]]) {
        context.beginPath();
        context.moveTo(76, y);
        context.lineTo(573, y);
        context.stroke();
        context.fillText(String(Number(weight.toFixed(2))), 65, y + 7);
      }
      context.fillText(unit, 65, 17);
      context.textAlign = 'center';
      const axisDate = date => date.slice(5).replace('-', '/');
      context.fillText(axisDate(records[0].day), coordinates[0][0], 195);
      if (span) context.fillText(axisDate(records.at(-1).day), 563, 195);
      context.strokeStyle = '#005ac8';
      context.fillStyle = '#005ac8';
      context.lineWidth = 4;
      context.beginPath();
      coordinates.forEach(([x,y],index)=>index&&(connectMissing||times[index]-times[index-1]<=86400000)?context.lineTo(x,y):context.moveTo(x,y));
      context.stroke();
      for (const [x, y] of coordinates) {
        context.beginPath();
        context.arc(x, y, 5, 0, Math.PI * 2);
        context.fill();
      }
      return canvas;
    }

    let trendStep = null;

    function showTrend(id) {
      const sample = personEntries().find(entry => entry.movementId === id);
      if (!sample) return;
      const modal = get('trend');
      const content = get('trend-content');
      const timed=timedSet(sample);
      get('trend-title').textContent = movementName(sample)+(timed?' · 时长趋势':' · 重量趋势');
      content.replaceChildren();
      trendStep = null;
      if(timed){
        const days=new Map();for(const s of personEntries())if(s.movementId===id&&s.setType!=='warmup'&&Number.isInteger(s.reps)&&s.reps>0&&!/估计|待确认|待核/.test(s.note??'')){if(!days.has(s.day)||days.get(s.day).reps<s.reps)days.set(s.day,s);}
        const rows=[...days.values()].sort((a,b)=>a.day.localeCompare(b.day));
        if(!rows.length)content.append(node('p','journal-empty','暂无可用的时长记录。'));
        else{content.append(node('p','journal-trend-summary','最近 '+rows.at(-1).reps+' 秒 · 每日最长记录'),drawTrend(rows,{unit:'秒',value:s=>s.reps,connectMissing:false}));const list=node('ul','journal-set-list');for(const s of [...rows].reverse())list.append(node('li','journal-set',dateLabel(s.day)+' · '+setText(s)));content.append(list);}
        modal.showModal();return;
      }
      const series = trendSeries(id);
      if (!series.length) {
        content.append(node('p', 'journal-empty', '暂无可绘制的重量记录。待补和估算值可在当天明细查看。'));
        modal.showModal();
        return;
      }
      const filter = node('select');
      filter.setAttribute('aria-label', '选择器械、重量记法和次数');
      const plot = node('div');
      series.forEach((group, index) => {
        const reps = group.reps == null ? '次数未记' : `${group.reps} 次${group.perSide ? '／每侧' : ''}`;
        appendOption(filter, String(index), `${group.point?.code ?? '未标器械'} · ${weightTypes[group.mode].name} · ${reps}`);
      });
      const renderSeries = () => {
        const { records, comparable, reps, mode } = series[Number(filter.value)];
        const recent = records.at(-1);
        const previous = records.at(-2);
        let summary = '可比较记录不足。';
        if (previous && comparable) {
          const delta = Number((recent.weight - previous.weight).toFixed(2));
          summary = delta === 0 ? `同样做 ${reps} 次，${weightTypes[mode].name}与上次相同。`
            : `同样做 ${reps} 次，${weightTypes[mode].name}比上次${delta > 0 ? '多' : '少'} ${Math.abs(delta)} kg。`;
        } else if (!comparable) {
          summary = '器械或次数未标注，曲线仅供查看记录。';
        }
        const caption = mode === 'assisted' ? '每日最低助力 · 同次数下助力越低越难' : '每日最高记录重量';
        plot.replaceChildren(node('p', 'journal-trend-summary', summary), node('p', 'journal-history-meta', caption), drawTrend(records));
        const list = node('ul', 'journal-set-list');
        for (const set of [...records].reverse()) {
          list.append(node('li', 'journal-set', `${dateLabel(set.day)} · ${setText(set)}`));
        }
        plot.append(list);
      };
      filter.addEventListener('change', renderSeries);
      trendStep = {
        can(dx) {
          const index = Number(filter.value);
          return (dx < 0 && index < series.length - 1) || (dx > 0 && index > 0);
        },
        step(delta) {
          const nextIndex = Number(filter.value) + delta;
          if (nextIndex < 0 || nextIndex >= series.length) return;
          filter.value = String(nextIndex);
          renderSeries();
          GymCatalog.animateSlide?.(plot, delta);
        },
      };
      content.append(filter, plot);
      renderSeries();
      modal.showModal();
    }
    get('close-trend').addEventListener('click', () => get('trend').close());
    get('trend').addEventListener('close', () => { trendStep = null; });
    GymCatalog.attachSwipe?.(get('trend-content'), {
      canHorizontal: dx => trendStep?.can(dx) ?? false,
      onHorizontal: delta => trendStep?.step(delta),
    });

    controls.history.addEventListener('click', async event => {
      const button = event.target.closest('button');
      if (!button || isSaving()) return;
      if (button.dataset.showTrend) {
        showTrend(button.dataset.showTrend);
        return;
      }
      if (button.dataset.locatePoint) {
        element.dispatchEvent(new CustomEvent('locate-equipment', { detail: { id: button.dataset.locatePoint } }));
        return;
      }
      if (button.dataset.correctMovement) {
        openCorrection(button.dataset.correctMovement);
        return;
      }
      const sportId = button.dataset.editSport ?? button.dataset.deleteSport ?? button.dataset.confirmDeleteSport ?? button.dataset.cancelDeleteSport;
      if (sportId) {
        const sport = historySports().find(entry => entry.id === sportId);
        if (!sport || !canRecord()) return;
        if (button.dataset.editSport) {
          const target=sport.day;
          showPane('log');journalDate=target;backfillMode=target<localDate();
          openSportForm('', sport);
        } else if (button.dataset.confirmDeleteSport) {
          const saved = await persist(next => {
            const current=next.sports.find(entry=>entry.id===sportId);
            if(!current||current.updatedAt!==sport.updatedAt)throw new JournalError('这条运动已变更，请重新查看。');
            next.sports = next.sports.filter(entry => entry.id !== sportId);
          }, controls['export-feedback']);
          if (!saved) return;
          if(sportContext?.editingId===sportId){dropDraft(GymRecordCore.sportDraftKey(sportContext));clearSportForm();}
          sportDeleteId = null;
          render();
          feedback('已删除这条其它运动记录', false, controls['export-feedback']);
        } else {
          sportDeleteId = button.dataset.deleteSport ? sportId : null;
          renderHistory();
        }
        return;
      }
      const id = button.dataset.edit ?? button.dataset.delete ?? button.dataset.confirmDelete ?? button.dataset.cancelDelete;
      const set = historySets().find(entry => entry.id === id);
      if (!set || !canRecord()) return;
      if (button.dataset.edit) {
        edit(set);
      } else if (button.dataset.confirmDelete) {
        const saved = await deleteSet(set, controls['export-feedback']);
        if (!saved) return;
        if (selectedSet?.id === id) {
          stopEditing();
          suggestSet();
        }
        deleteId = null;
        render();
        feedback('已删除这一组', false, controls['export-feedback']);
      } else {
        deleteId = button.dataset.delete ? id : null;
        renderHistory();
        const focus=controls.history.querySelector(deleteId ? '[data-confirm-delete]' : `[data-delete="${id}"]`);
        const menu=focus?.closest('details');if(menu)menu.open=true;window.EasyViewport.focus(focus);
      }
    });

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
      feedback('已生成 CSV 文件', false, controls['export-feedback']);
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
        feedback('已复制，可以直接粘贴到聊天', false, controls['export-feedback']);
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
      try { return Boolean(localStorage.getItem(syncConfig.connectedKey)); } catch { return false; }
    };
    const readLastSeq = () => Number(readStorageJson(syncConfig.seqKey, 0)) || 0;
    function readLegacyQueue() {
      const raw=localStorage.getItem(syncConfig.queueKey), q=raw===null?{}:JSON.parse(raw);
      if(!q||typeof q!=='object'||Array.isArray(q))throw new JournalError('同步队列格式异常，已暂停写入。');
      return q;
    }
    function readSyncQueue(source=readData(aliases)){
      const q=source._syncOutbox??{};
      if(!q||typeof q!=='object'||Array.isArray(q))throw new JournalError('本地同步队列格式异常。');
      return {...readLegacyQueue(),...q};
    }
    const queueCount=()=>{try{return Object.keys(readSyncQueue()).length;}catch{return -1;}};
    function commitLocal(next,ops=[],queue=readSyncQueue(next)){
      const q={...queue};
      for(const op of ops)q[`${op.kind}:${op.item_id}`]={...op,ver:newId()};
      next._schemaVersion=1;
      if(Array.isArray(next._localTrash))next._localTrash=next._localTrash.filter(x=>Number.isFinite(x?.deletedAt)&&Date.now()-x.deletedAt<30*86400000).slice(-200);
      next._syncOutbox=q;
      localStorage.setItem(storageKey,JSON.stringify(next));
    }

    function formatSyncClock(date = new Date()) {
      return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
    }

    function updateSyncUi() {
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
      const badgeState=(label,state)=>{if(badge){badge.textContent=label;badge.dataset.state=state;badge.setAttribute('aria-label',label+'，查看训练与体测同步详情');}};
      if(pendingCount<0){status.textContent='同步队列无法读取 · 已保护原数据，请备份';status.dataset.state='error';badgeState('同步异常','error');return;}
      if (syncState === 'error') {
        message = pendingCount ? `训练与体测待上传 ${pendingCount} 项 · 已保存在此浏览器`
          : '训练与体测同步暂未完成';
        status.dataset.state = 'error';
      } else if (syncState === 'syncing') {
        message = pendingCount ? `训练与体测同步 ${pendingCount} 项…` : '训练与体测同步中…';
      } else if (syncState === 'synced' && !pendingCount) {
        message = syncTimeLabel ? `训练与体测云端已同步 · ${syncTimeLabel}` : '训练与体测云端已同步';
      } else {
        message = pendingCount ? `训练与体测待同步 ${pendingCount} 项` : '正在连接训练与体测云端…';
      }
      if (status.textContent !== message) status.textContent = message;
      if(navigator.onLine===false)badgeState(pendingCount?'离线待同步 '+pendingCount:'离线','offline');
      else if(syncState==='error')badgeState(pendingCount?'待同步 '+pendingCount:'同步失败','error');
      else if(syncState==='syncing')badgeState('同步中','syncing');
      else if(syncState==='synced'&&!pendingCount)badgeState('训练已同步','synced');
      else badgeState(pendingCount?'待同步 '+pendingCount:'同步未确认','pending');
    }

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
          commitLocal(next,[],latest);
          for(const [key,sent] of batch){
            if(latest[key]?.ver===sent.ver)delete latest[key];
            if(legacy[key]&&JSON.stringify(legacy[key])===JSON.stringify(legacyBefore[key]))delete legacy[key];
          }
          localStorage.setItem(syncConfig.queueKey,JSON.stringify(legacy));
          commitLocal(next,[],latest);data=next;
        };
        if(navigator.locks?.request)await navigator.locks.request(storageKey,acknowledge);else acknowledge();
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
          mirrorMeasurements(next);
          data = next;
        }
        if (serverSeq > readLastSeq()) localStorage.setItem(syncConfig.seqKey, String(serverSeq));
      };
      if (navigator.locks?.request) await navigator.locks.request(storageKey, runMerge);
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

    function preserveLegacyMeasurements(){
      if(localStorage.getItem(measurementsMigratedKey)||localStorage.getItem(legacyBackupKey)!==null)return;
      const raw=localStorage.getItem(measurementsKey)??'[]';
      if(!Array.isArray(JSON.parse(raw)))throw new JournalError('旧身体记录格式异常，原数据已保留。');
      localStorage.setItem(legacyBackupKey,raw);
    }
    async function backfillLegacyMeasurements(remoteItems){
      if(localStorage.getItem(measurementsMigratedKey))return;
      if(!Array.isArray(remoteItems))throw new JournalError('尚未完整读取云端，暂缓旧记录迁移。');
      const known=new Set(remoteItems.filter(item=>item.kind==='activity').map(item=>item.item_id));
      let migrated=0;
      const run=()=>{
        if(localStorage.getItem(measurementsMigratedKey))return;
        const rows=JSON.parse(localStorage.getItem(legacyBackupKey)??'[]');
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
      if(navigator.locks?.request)await navigator.locks.request(storageKey,run);else run();
      if(migrated)render();
    }

    function syncError(phase, error) {
      if (error.status === 401 || error.status === 403) return `${phase}被拒绝（HTTP ${error.status}）`;
      if (error.status) return `${phase}失败（HTTP ${error.status}）`;
      if (error.name === 'AbortError') return `${phase}超时`;
      if (error instanceof JournalError) return error.message;
      if (error instanceof DOMException) return '浏览器存储暂不可用';
      return `${phase}失败，暂时无法连接云端`;
    }

    async function performSync(interactive){
      if(queueCount()<0){syncState='error';syncErrors=['本机同步队列无法读取'];updateSyncUi();return;}
      if(navigator.onLine===false){syncState='error';syncErrors=['网络离线，记录保留在本机'];updateSyncUi();return;}
      const passcode=syncConfig.defaultPasscode,hasPending=queueCount()>0;
      if(interactive||(hasPending&&syncState!=='error')||syncState==='idle'){syncState='syncing';updateSyncUi();}
      const errors=[];
      let migrationNeeded=false,full=null;
      try{
        migrationNeeded=!localStorage.getItem(measurementsMigratedKey);
        const first=!readSyncConnected()&&readLastSeq()===0;
        if(migrationNeeded)preserveLegacyMeasurements();
        if(first||migrationNeeded){
          full=await gymRpc('gym_pull',{p_since_seq:0},passcode);
          await mergeRemoteResult(full,first);
          localStorage.setItem(syncConfig.connectedKey,'1');
        }
        if(migrationNeeded)await backfillLegacyMeasurements(full?.items);
      }catch(error){errors.push(syncError('读取或迁移',error));}
      if(!errors.length){
        const attempted=queueCount()>0;
        try{
          readSyncQueue();
          if(attempted)await flushSyncQueue(passcode);
          if(migrationNeeded){
            const finish=()=>{if(Object.keys(readSyncQueue()).length)return;localStorage.setItem(measurementsMigratedKey,'1');mirrorMeasurements(readData(aliases));};
            if(navigator.locks?.request)await navigator.locks.request(storageKey,finish);else finish();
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
          if (navigator.locks?.request) await navigator.locks.request(storageKey + ':network', () => performSync(nextInteractive));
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

    window.addEventListener('storage', event => {
      if (event.key === syncConfig.queueKey || event.key === syncConfig.connectedKey) updateSyncUi();
      if (event.key !== storageKey && event.key !== null) return;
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
      const savedProfile = localStorage.getItem(profileKey) ?? sessionStorage.getItem(profileKey);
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

    return {
      trashList(){return (Array.isArray(data._localTrash)?data._localTrash:[]).filter(x=>x?.set&&Date.now()-x.deletedAt<30*86400000).map(x=>({id:x.id,day:x.set.day,name:x.set.movementName||movement(x.set.movementId)?.name||'训练组',person:data.profiles.find(p=>p.id===x.set.profileId)?.name||'未找到人员',weight:x.set.weight,reps:x.set.reps,deletedAt:x.deletedAt})).reverse();},
      async restoreTrash(id){const ok=await persist(next=>{const entries=Array.isArray(next._localTrash)?next._localTrash:[];const entry=entries.find(x=>x.id===id);if(!entry||Date.now()-entry.deletedAt>=30*86400000)throw new JournalError('该记录已恢复或超过保留期');const s=entry.set;if(!activeProfiles(next).some(p=>p.id===s.profileId))throw new JournalError('原训练人不可用，请先恢复人员档案');if(next.sets.some(x=>x.id===s.id))throw new JournalError('原训练组已经存在，不重复恢复');if(!movement(s.movementId))throw new JournalError('原训练动作不可用，请先核对动作');next.sets.push({...s,id:newId(),updatedAt:newId()});next._localTrash=entries.filter(x=>x.id!==id);});if(ok)render();return ok;},
      smartChoices,openSmart,
      equipmentContext(pointId,moveId){
        const personName=person()?.name||'未选训练人';
        const id=aliases.get(moveId)??moveId;
        const point=points.get(pointId), fixed=point?.weightMode??movement(id)?.mode??null;
        const saved=fixed?null:readConvenience()[JSON.stringify(['weighing',pointId,id])];
        const mode=fixed??(Object.hasOwn(weightTypes,saved)?saved:null);
        const entries=personSets().filter(s=>pointIdOf(s)===pointId&&(!id||s.movementId===id)&&(!mode||s.mode===mode));
        const last=entries.reduce((best,s)=>!best||s.day>=best.day?s:best,null);
        return {personId:profileId,personName,modeConfirmed:Boolean(mode),mode:mode?weightTypes[mode]?.name:'计重方式待确认',last:last?dateLabel(last.day)+' · '+setText(last):''};
      },
      diagnostic(){return {queue:queueCount(),sync:syncState,lastSyncSuccess:lastSyncSuccess||null,failures:syncFailures,records:{profiles:data.profiles.length,sets:data.sets.length,sports:data.sports.length,bodyStats:data.bodyStats.length},schema:1};},
      updateBlocked() {
        // No automatic reload during writes, edits, unsaved training input, health/measurement entry or active rest.
        if(savingSet||savingSport||pendingCount||selectedSet||sportContext||(!element.hidden&&pane==='log'&&movementId)||backfillMode||health.hasDrafts()||measurements.hasDrafts())return true;
        // Health and measurement drafts are checked above; a clean form need not block updates.
        if(drafts.has(draftKey()))return true;
        if(get('machine-settings').open)return true;
        return false;
      },
      captureUpdateState() {saveTrainingContext();return {profileId,journalDate,backfillMode,pane,plan:plans.capture?.(),historyDate,calendarMonth,historyMove,reportRange:get('report-range').value,reportStart:get('report-start').value,reportEnd:get('report-end').value,scroll:scroll.scrollTop};},
      restoreUpdateState(s) {
        if(!s||!['log','history','plan','measurements','health'].includes(s.pane))return;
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
        }else if(s.pane==='plan'){plans.restore?.(s.plan);}else if(s.pane==='log'){journalDate=localDate();backfillMode=false;recordReturn=null;resetChoice();}
        render();requestAnimationFrame(()=>{scroll.scrollTop=Number(s.scroll)||0;});
      },
      finishRecording,
      navigationState(){
        const sport=Boolean(sportContext), strength=Boolean(movement(movementId));
        const recording=pane==='log'&&canRecord()&&(sport||strength);
        const date=journalDate===localDate()?'今天':dateLabel(journalDate);
        const context=[person()?.name??'训练人',date,...(sport?[]:[points.get(sourceId)?.code??'未标器械'])].join(' · ');
        return {pane,recording,context,journalDate,backfillMode};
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
          sourceId = record.id;planLink=null;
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
    navigationState(){return journal?.navigationState()??{pane:'log',recording:false,context:'',journalDate:null,backfillMode:false};},
    writing(){return journal?.writing()??false;},
    updateBlocked(){return journal?.updateBlocked()??true;},
    diagnostic(){return journal?.diagnostic()??null;},
    smartChoices(ctx,point,move){return journal?.smartChoices(ctx,point,move)??null;},
    openSmart(ctx,point,move,plan){return journal?.openSmart(ctx,point,move,plan)??false;},
    equipmentContext(pointId,moveId){return journal?.equipmentContext(pointId,moveId)??null;},
    trashList(){return journal?.trashList()??[];},
    restoreTrash(id){return journal?.restoreTrash(id)??Promise.resolve(false);},
    captureUpdateState(){return journal?.captureUpdateState();},
    restoreUpdateState(s){journal?.restoreUpdateState(s);},
  };
})();
