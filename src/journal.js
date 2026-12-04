(() => {
  const storageKey = 'gym-map-training-v1';
  const profileKey = 'gym-map-selected-trainee';
  const syncConfig = {
    url: 'https://imamiqvdqyhhxbzabnao.supabase.co',
    publishableKey: 'sb_publishable_fHXqlbBUM2WFbl2mHdja6w_AqmoT0bW',
    defaultPasscode: 'gym-frj3sy',
    connectedKey: 'gym-map-sync-connected-v1',
    seqKey: 'gym-map-sync-seq-v1',
    queueKey: 'gym-map-sync-queue-v1',
    pollMs: 4000,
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
    return [
      date.getFullYear(),
      String(date.getMonth() + 1).padStart(2, '0'),
      String(date.getDate()).padStart(2, '0'),
    ].join('-');
  }

  function dateLabel(date) {
    const [year, month, day] = date.split('-').map(Number);
    return year === new Date().getFullYear()
      ? `${month} 月 ${day} 日`
      : `${year} 年 ${month} 月 ${day} 日`;
  }

  function newId() {
    return globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  }

  function emptyData() {
    return { profiles: [self], movements: [], sets: [], activities: [], correctionBackups: [] };
  }

  function normalizeData(data, aliases) {
    if (!Array.isArray(data.profiles) || !Array.isArray(data.movements) || !Array.isArray(data.sets)) {
      throw new Error('无法读取此浏览器中的训练记录');
    }
    if (data.activities === undefined) data.activities = [];
    if (!Array.isArray(data.activities)) throw new Error('无法读取只记动作的训练记录');
    if (data.correctionBackups === undefined) data.correctionBackups = [];
    if (!Array.isArray(data.correctionBackups)) throw new Error('无法读取训练记录的更正备份');
    if (!data.profiles.some(profile => profile.id === self.id)) data.profiles.unshift(self);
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

  async function gymRpc(name, body, passcode) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), syncConfig.timeoutMs);
    try {
      const response = await fetch(`${syncConfig.url}/rest/v1/rpc/${name}`, {
        method: 'POST',
        headers: {
          apikey: syncConfig.publishableKey,
          'Content-Type': 'application/json',
          'x-gym-passcode': passcode,
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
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

  function setText(set) {
    const reps = set.reps === null ? '次数未记' : `${set.reps} 次${set.perSide ? '／每侧' : ''}`;
    const complete = set.reps !== null && (!weightTypes[set.mode].field || set.weight != null);
    return [`${weightText(set)}${complete ? ' × ' : ' · '}${reps}`, set.note].filter(Boolean).join(' · ');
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
    const drafts = new Map();
    let data = emptyData();
    let profileId = '';
    let viewingArchived = false;
    let day = localDate();
    let followsToday = true;
    let movementId = '';
    let sourceId = '';
    let pickerPoint = null;
    let historyMove = '';
    let historyDay = '';
    let calendarMonth = '';
    let correction = null;
    let pane = 'log';
    let selectedSet = null;
    let lastSaved = null;
    let deleteId = null;
    let profileEditId = '';
    let statusTimer;
    let pending = false;

    element.innerHTML = `
      <div class="journal-toolbar">
        <nav class="journal-tabs" aria-label="训练记录">
          <button id="journal-show-log" type="button" aria-pressed="true" aria-controls="journal-log">记训练</button>
          <button id="journal-show-history" type="button" aria-pressed="false" aria-controls="journal-history-panel">历史记录</button>
          <button id="journal-show-measurements" type="button" aria-pressed="false" aria-controls="journal-measurements">三围</button>
        </nav>
        <div class="journal-profile">
          <div id="journal-profile" class="journal-profile-choices" role="group" aria-label="训练人"></div>
          <button class="journal-quiet" type="button" id="journal-manage-profiles" aria-label="管理训练人" aria-haspopup="dialog">管理</button>
        </div>
      </div>
      <dialog class="journal-picker journal-profile-manager" id="journal-profile-manager" aria-labelledby="journal-profile-manager-title">
        <div class="journal-picker-head">
          <h2 id="journal-profile-manager-title">训练人</h2>
          <button class="journal-quiet" type="button" id="journal-close-profiles">关闭</button>
        </div>
        <div id="journal-profile-list"></div>
        <form class="journal-inline-form" id="journal-profile-form">
          <label for="journal-profile-name">训练人姓名</label>
          <input type="text" id="journal-profile-name" maxlength="24" required>
          <button class="journal-quiet" type="submit" id="journal-save-profile">添加训练人</button>
          <button class="journal-quiet" type="button" id="journal-cancel-profile-rename" hidden>取消改名</button>
        </form>
        <p class="journal-feedback" id="journal-profile-feedback" role="status"></p>
      </dialog>
      <section class="journal-sync" id="journal-sync" aria-label="云端同步">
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
        <div class="journal-day-head">
          <div>
            <h2 id="journal-heading">今天训练</h2>
            <p id="journal-log-date" class="journal-history-meta"></p>
          </div>
          <div class="journal-log-actions">
            <button class="journal-quiet" id="journal-return-today" type="button" hidden>回到今天</button>
            <button class="journal-quiet" id="journal-pick-map" type="button" hidden>从地图选器械</button>
            <button class="journal-quiet" id="journal-open-picker" type="button" aria-haspopup="dialog">＋ 选择动作</button>
          </div>
        </div>
        <div id="journal-day-moves" class="journal-day-moves" aria-label="当天已练动作" hidden></div>
        <section id="journal-entry" class="journal-card journal-entry" aria-labelledby="journal-entry-heading" hidden>
          <div class="journal-card-head">
            <div>
              <h3 id="journal-entry-heading" tabindex="-1"></h3>
              <p class="journal-history-meta" id="journal-source-label" hidden></p>
              <p class="journal-history-meta" id="journal-edit-label" hidden></p>
            </div>
            <span class="journal-badge" id="journal-active-count"></span>
          </div>
          <section class="journal-last" id="journal-last" aria-label="上次训练"></section>
          <form class="journal-form" id="journal-set-form" hidden>
            <div class="journal-setup">
              <div class="journal-mode-row" id="journal-source-row" hidden>
                <label for="journal-source">器材</label>
                <select id="journal-source"></select>
              </div>
              <div class="journal-mode-row">
                <label for="journal-mode">重量记法</label>
                <select id="journal-mode">
                  <option value="total">器械/总重</option>
                  <option value="plates">每边挂片</option>
                  <option value="dumbbell">每只哑铃</option>
                  <option value="assisted">助力重量</option>
                  <option value="bar">空杆</option>
                  <option value="body">自重</option>
                </select>
              </div>
            </div>
            <div class="journal-weights">
              <div class="journal-field" id="journal-weight-field">
                <label for="journal-weight"><span id="journal-weight-label">重量（kg）</span> <small>可留空</small></label>
                <div class="journal-plusminus">
                  <button type="button" aria-label="减轻重量" data-adjust="weight" data-direction="-1">−</button>
                  <input id="journal-weight" type="number" min="0" max="2000" step="0.01" inputmode="decimal" placeholder="—">
                  <button type="button" aria-label="增加重量" data-adjust="weight" data-direction="1">+</button>
                </div>
              </div>
              <div class="journal-field">
                <label for="journal-reps"><span id="journal-reps-label">次数</span> <small>可留空</small></label>
                <div class="journal-plusminus">
                  <button type="button" aria-label="减少次数" data-adjust="reps" data-direction="-1">−</button>
                  <input id="journal-reps" type="number" min="1" max="999" step="1" inputmode="numeric" placeholder="—">
                  <button type="button" aria-label="增加次数" data-adjust="reps" data-direction="1">+</button>
                </div>
              </div>
            </div>
            <div id="journal-actions-slot">
              <div id="journal-entry-dock" class="journal-entry-dock" hidden>
                <p class="journal-record-context" id="journal-record-context"></p>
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
            <button class="journal-quiet journal-mark-action" id="journal-mark-action" type="button" hidden>只记练过，组数待补</button>
          </form>
          <section id="journal-completed" class="journal-completed" aria-label="这个动作已完成的组" hidden></section>
        </section>
        <p id="journal-empty-log" class="journal-empty">选一个动作，就能开始记组。</p>
      </section>
      <section id="journal-history-panel" class="journal-card journal-history" aria-labelledby="journal-history-heading" hidden>
        <div class="journal-card-head">
          <div>
            <h2 id="journal-history-heading" tabindex="-1">历史记录</h2>
          </div>
        </div>
        <section class="journal-calendar" aria-label="训练月历">
          <div class="journal-calendar-head">
            <button class="journal-quiet" id="journal-calendar-prev" type="button" aria-label="上个月">‹</button>
            <div class="journal-calendar-selects">
              <select id="journal-calendar-year" aria-label="训练年份"></select>
              <select id="journal-calendar-month" aria-label="训练月份"></select>
            </div>
            <button class="journal-quiet" id="journal-calendar-next" type="button" aria-label="下个月">›</button>
          </div>
          <div id="journal-calendar-days" class="journal-calendar-days" role="group" aria-label="按日查看训练记录"></div>
          <p class="journal-calendar-legend"><span>● 有组记录</span><span>○ 组数待补</span><span>灰色 · 无记录</span></p>
        </section>
        <div class="journal-card-head journal-history-day">
          <p class="journal-history-meta" id="journal-summary" aria-live="polite"></p>
          <button class="journal-quiet" id="journal-backfill" type="button">补记这一天</button>
        </div>
        <div class="journal-history-filters">
          <select id="journal-history-movement" aria-label="按动作筛选历史" hidden></select>
        </div>
        <div id="journal-history"></div>
        <div class="journal-actions journal-export">
          <button class="journal-quiet" type="button" id="journal-copy-day">复制当天记录</button>
          <button class="journal-quiet" type="button" id="journal-export-day">导出当天 CSV</button>
          <button class="journal-quiet" type="button" id="journal-export-all">导出此人全部日期 CSV</button>
        </div>
        <p class="journal-feedback" role="status" id="journal-export-feedback" aria-live="polite"></p>
        <div class="journal-field" id="journal-copy-fallback" hidden>
          <label for="journal-copy-text">可手动复制当天记录</label>
          <textarea id="journal-copy-text" rows="5" readonly></textarea>
        </div>
      </section>
      <section id="journal-measurements" aria-labelledby="journal-measurements-title" hidden></section>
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
              <option value="archive">只保留已练动作</option>
              <option value="reweigh">保留组数和次数，重量待补</option>
            </select>
            <p class="journal-history-meta" id="journal-correction-handling-note"></p>
          </div>
          <button class="journal-primary" id="journal-save-correction" type="submit">保存更正</button>
          <p class="journal-feedback" id="journal-correction-feedback" role="status" aria-live="polite"></p>
        </form>
      </dialog>
      <p class="journal-device-note" id="journal-device-note">训练记录自动云端同步，并保留当前浏览器本地缓存</p>`;

    const scroll = node('div', 'journal-scroll');
    scroll.id = 'journal-scroll';
    scroll.append(...element.childNodes);
    element.append(scroll);

    const get = name => element.querySelector('#journal-' + name);
    const controls = Object.fromEntries([
      'profile', 'mode', 'weight', 'reps', 'last', 'history', 'feedback',
      'save-set', 'entry-heading', 'cancel-edit', 'set-form', 'profile-form', 'profile-name',
      'movement-form', 'movement-name', 'add-movement',
      'summary', 'active-count', 'weight-field', 'weight-label', 'copy-day', 'export-day',
      'export-all', 'export-feedback', 'copy-fallback', 'copy-text',
      'log', 'log-date', 'day-moves', 'entry', 'empty-log', 'edit-label', 'completed', 'undo',
      'history-panel', 'show-log', 'show-history', 'open-picker', 'picker', 'picker-list', 'movement-search',
      'source-label', 'source-row', 'source', 'value-origin', 'return-today', 'reps-label', 'mark-action',
      'history-movement', 'correction', 'correction-form', 'correction-profile', 'correction-date',
      'correction-move', 'correction-point', 'correction-handling', 'correction-feedback',
      'sync-status', 'sync-now', 'device-note',
    ].map(name => [name, get(name)]));
    const dock = get('entry-dock');
    const compact = window.matchMedia('(max-width: 41.99rem)');

    function updateKeyboardInset() {
      const viewport = window.visualViewport;
      const input = document.activeElement;
      const editing = input === controls.weight || input === controls.reps;
      const obstructed = compact.matches && editing && viewport?.scale === 1
        ? element.getBoundingClientRect().bottom - viewport.height - viewport.offsetTop : 0;
      // iOS can resize only the visual viewport when its keyboard opens.
      element.style.setProperty('--journal-keyboard-offset', obstructed > 80 ? `${obstructed}px` : '0px');
    }

    function placeRecordActions() {
      const destination = compact.matches ? element : get('actions-slot');
      if (dock.parentElement !== destination) destination.append(dock);
      updateKeyboardInset();
    }

    placeRecordActions();
    compact.addEventListener('change', placeRecordActions);
    window.visualViewport?.addEventListener('resize', updateKeyboardInset);
    window.visualViewport?.addEventListener('scroll', updateKeyboardInset);
    element.addEventListener('focusin', updateKeyboardInset);
    element.addEventListener('focusout', () => requestAnimationFrame(updateKeyboardInset));

    const activeProfiles = (source = data) => source.profiles.filter(profile => profile.id !== self.id && !profile.archived);
    const person = () => data.profiles.find(profile => profile.id === profileId);
    const canRecord = () => Boolean(person() && !viewingArchived && activeProfiles().some(profile => profile.id === profileId));
    const updateDock = () => { dock.hidden = pane !== 'log' || controls.entry.hidden; };
    const measurements = GymMeasurements.mount({
      element: get('measurements'), person, canRecord, localDate, dateLabel, drawChart: drawTrend,
    });
    const personSets = () => data.sets.filter(set => set.profileId === profileId);
    const personActivities = () => data.activities.filter(entry => entry.profileId === profileId);
    const personEntries = () => [...personSets(), ...personActivities()];
    const todaySets = () => personSets().filter(set => set.day === day);
    const activeSets = () => todaySets().filter(set => set.movementId === movementId);
    const movement = id => [...presets, ...items, ...data.movements].find(item => item.id === (aliases.get(id) ?? id));
    const movementName = set => movement(set.movementId)?.name ?? set.movementName;
    const pointIdOf = entry => entry.equipmentId
      ?? (entry.movementId.startsWith('equipment:') ? entry.movementId.slice('equipment:'.length) : '');
    const pointOf = entry => points.get(pointIdOf(entry));
    const priorSets = () => personSets().filter(set => set.movementId === movementId && set.day < day);
    const samePoint = set => pointIdOf(set) === sourceId;
    const comparable = set => samePoint(set) && set.mode === controls.mode.value;
    const nextComparableIndex = () => activeSets().filter(comparable).length;
    function lastDaySets(sets) {
      const lastDay = sets.reduce((latest, set) => set.day > latest ? set.day : latest, '');
      return sets.filter(set => set.day === lastDay);
    }

    const matchesDayMove = (entry, target) => entry.day === target.day
      && entry.profileId === target.profileId && entry.movementId === target.movementId;

    function removeRedundantActivity(next, target) {
      next.activities = next.activities.filter(entry => !matchesDayMove(entry, target));
    }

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
        data = readData(aliases);
      } catch {
        feedback('无法读取浏览器中的训练记录。请检查浏览器存储设置。', true);
      }
    }

    async function persist(change, errorTarget = controls.feedback) {
      if (pending) return false;
      pending = true;
      controls['save-set'].disabled = true;
      let diffOps = [];
      const write = () => {
        const next = readData(aliases);
        const before = snapshotItems(next);
        change(next);
        const after = snapshotItems(next);
        diffOps = diffSnapshots(before, after);
        localStorage.setItem(storageKey, JSON.stringify(next));
        data = next;
        if (diffOps.length) enqueueSyncOps(diffOps);
      };
      try {
        if (navigator.locks?.request) await navigator.locks.request(storageKey, write);
        else write();
        if (diffOps.length) void syncNow({ interactive: true });
        return true;
      } catch (error) {
        feedback(error instanceof JournalError ? error.message : '未能保存。请检查浏览器存储设置后重试。', true, errorTarget);
        return false;
      } finally {
        pending = false;
        controls['save-set'].disabled = false;
      }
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
      const focusedId = controls.profile.contains(document.activeElement) && document.activeElement.dataset.profileId;
      const buttons = profiles.map(profile => {
        const button = rowButton(profile.name, 'profileId', profile.id);
        button.setAttribute('aria-pressed', String(profile.id === profileId));
        return button;
      });
      controls.profile.replaceChildren(...buttons);
      if (!buttons.length) controls.profile.append(node('span', 'journal-history-meta', '暂无训练人'));
      buttons.find(button => button.dataset.profileId === focusedId)?.focus({ preventScroll: true });
    }

    function selectProfile(id) {
      viewingArchived = false;
      profileId = id;
      try { localStorage.setItem(profileKey, id); } catch { /* Selection still works in this page. */ }
    }

    function profileHasHistory(source, id) {
      return source.sets.some(entry => entry.profileId === id)
        || source.activities.some(entry => entry.profileId === id)
        || source.correctionBackups.some(entry => entry.profileId === id
          || entry.sets?.some(set => set.profileId === id));
    }

    function renderProfileManager() {
      const list = get('profile-list');
      list.replaceChildren();
      for (const profile of data.profiles) {
        const legacy = profile.id === self.id;
        const hasHistory = profileHasHistory(data, profile.id);
        if (legacy && !hasHistory) continue;
        const row = node('div', 'journal-profile-row');
        row.append(node('strong', null, legacy ? '我（旧记录）' : profile.name + (profile.archived ? '（已归档）' : '')));
        const actions = node('div', 'journal-actions');
        if (legacy || profile.archived) {
          actions.append(rowButton('查看历史', 'viewProfile', profile.id));
          if (!legacy) actions.append(rowButton('恢复', 'toggleProfile', profile.id));
        } else {
          actions.append(rowButton('改名', 'renameProfile', profile.id));
          actions.append(rowButton('归档', 'toggleProfile', profile.id));
        }
        row.append(actions);
        list.append(row);
      }
    }

    function changeProfileForm(id = '') {
      profileEditId = id;
      controls['profile-name'].value = data.profiles.find(profile => profile.id === id)?.name ?? '';
      get('save-profile').textContent = id ? '保存姓名' : '添加训练人';
      get('cancel-profile-rename').hidden = !id;
    }

    function renderPicker() {
      const query = controls['movement-search'].value.normalize('NFKC').toLowerCase().replace(/\s+/g, '');
      const recentSets = personEntries().reverse().sort((first, second) => second.day.localeCompare(first.day));
      const recentIds = [...new Set(recentSets.map(set => set.movementId))];
      const performed = new Set(recentIds);
      const recent = recentIds.map(movement).filter(Boolean).slice(0, 6);
      const seen = new Set();
      const list = controls['picker-list'];
      list.replaceChildren();
      const groups = pickerPoint ? [['此处常用动作', linkedMoves.get(pickerPoint.id)]] : [
        ['最近练过', recent],
        ['常用动作', presets],
        ['自定义动作', data.movements],
        ['地图器械', items.filter(item => !item.isStation)],
        ['旧点位记录', items.filter(item => item.isStation && !aliases.has(item.id) && performed.has(item.id))],
      ];
      for (const [label, group] of groups) {
        const matches = group.filter(item => !seen.has(item.id)
          && `${item.name}${item.code ?? ''}`.normalize('NFKC').toLowerCase().replace(/\s+/g, '').includes(query));
        if (!matches.length) continue;
        const section = node('section', 'journal-picker-group');
        section.append(node('h3', null, label));
        for (const item of matches) {
          seen.add(item.id);
          const choice = node('button', 'journal-picker-choice', item.name);
          choice.type = 'button';
          choice.dataset.movementId = item.id;
          if (item.code) choice.append(node('small', null, item.code));
          if (pickerPoint) {
            const practiced = performed.has(item.id);
            const status = node('small', practiced ? 'journal-move-practiced' : 'journal-move-unpracticed', practiced ? '练过' : '未练过');
            choice.append(status);
          }
          section.append(choice);
        }
        list.append(section);
      }
      if (!list.children.length) list.append(node('p', 'journal-empty', '没有找到动作，可以自定义一个。'));
    }

    function openPicker() {
      get('picker-heading').textContent = pickerPoint ? `${pickerPoint.name} · 选择动作` : '选择动作';
      controls['movement-search'].value = '';
      renderPicker();
      controls.picker.showModal();
    }

    function chooseMovement(id, pointId) {
      movementId = id;
      const lastToday = todaySets().findLast(set => set.movementId === id);
      sourceId = pointId ?? pointIdOf(lastToday ?? { movementId: id });
      if (controls.picker.open) controls.picker.close();
      resetChoice();
      controls['entry-heading'].focus({ preventScroll: true });
    }

    function updateWeightMode() {
      const type = weightTypes[controls.mode.value];
      controls['weight-field'].hidden = !type.field;
      controls.weight.disabled = !type.field;
      controls['weight-label'].textContent = type.field ?? '';
      if (!type.field) controls.weight.value = '';
    }

    function showValueOrigin(message = '') {
      controls['value-origin'].textContent = message;
      controls['value-origin'].hidden = !message;
    }

    function populate(set, mode = points.get(sourceId)?.weightMode ?? movement(movementId)?.mode ?? 'total', origin = '') {
      controls.mode.value = set?.mode ?? mode;
      controls.weight.value = set?.weight ?? '';
      controls.reps.value = set?.reps ?? '';
      updateWeightMode();
      showValueOrigin(origin);
    }

    function draftKey() {
      return JSON.stringify([profileId, day, movementId, sourceId, selectedSet?.id]);
    }

    function rememberDraft(origin = '') {
      drafts.set(draftKey(), {
        mode: controls.mode.value, weight: controls.weight.value, reps: controls.reps.value,
      });
      showValueOrigin(origin);
    }

    function restoreDraft() {
      const draft = drafts.get(draftKey());
      if (draft) populate(draft, draft.mode, '已恢复未保存的输入');
    }

    function suggestSet() {
      const previous = priorSets();
      const inUse = activeSets().filter(samePoint).at(-1);
      const pointMode = points.get(sourceId)?.weightMode;
      const mode = inUse?.mode ?? pointMode ?? movement(movementId)?.mode ?? lastDaySets(previous.filter(samePoint)).at(-1)?.mode ?? 'total';
      controls.mode.value = mode;
      const sameDay = activeSets().filter(comparable);
      const previousDay = lastDaySets(previous.filter(comparable));
      const previousSet = previousDay[sameDay.length];
      const sameDaySet = sameDay.at(-1);
      populate(previousSet ?? sameDaySet, mode, previousSet ? '已填入上次对应组的数值'
        : sameDaySet ? '已填入今天上一组的数值' : '');
    }

    function renderLast() {
      const past = priorSets();
      const comparableSets = lastDaySets(past.filter(comparable));
      const previous = comparableSets.length ? comparableSets : lastDaySets(past);
      controls.last.replaceChildren();
      controls.last.hidden = previous.length === 0 || Boolean(selectedSet);
      if (controls.last.hidden) return;
      const canReuse = comparableSets.length > 0;
      const nextIndex = nextComparableIndex();
      const reference = canReuse ? previous[nextIndex] : null;
      const title = !canReuse ? (sourceId ? '历史参考 · 器材或重量记法不同' : '历史参考 · 未选择器材')
        : reference ? `上次第 ${nextIndex + 1} 组` : `上次完成 ${previous.length} 组`;
      const heading = node('h4', null, title);
      const preview = node('div', 'journal-last-preview');
      const content = node('div');
      const origin = pointOf(reference ?? previous[0]);
      const dateAndPoint = `${dateLabel(previous[0].day)} · ${origin ? `${origin.code} ${origin.name}` : '未标点位'}`;
      content.append(heading, node('p', 'journal-last-value', reference ? setText(reference) : setText(previous[0])),
        node('p', 'journal-last-origin', dateAndPoint));
      const reuse = (set, label, disclosure) => {
        const use = node('button', 'journal-quiet', '沿用');
        use.type = 'button';
        use.setAttribute('aria-label', label);
        use.addEventListener('click', () => {
          populate(set);
          rememberDraft('已沿用上次所选组的数值');
          if (disclosure) disclosure.open = false;
          feedback('已填入，可以按这组实际重量和次数调整。');
        });
        return use;
      };
      preview.append(content);
      if (reference) {
        const use = reuse(reference, `沿用上次第 ${nextIndex + 1} 组`);
        use.id = 'journal-last-use';
        preview.append(use);
      }
      controls.last.append(preview);
      if (previous.length === 1 && reference) return;

      const disclosure = node('details', 'journal-last-details');
      disclosure.append(node('summary', null, '查看上次各组'));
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

    function dayGroups() {
      const groups = new Map();
      for (const [id, sets] of groupSets(todaySets())) groups.set(id, { sets, sample: sets[0] });
      for (const mark of personActivities().filter(entry => entry.day === day)) {
        if (!groups.has(mark.movementId)) groups.set(mark.movementId, { sets: [], sample: mark });
        const group = groups.get(mark.movementId);
        (group.marks ??= []).push(mark);
      }
      return groups;
    }

    function visibleHistoryGroups() {
      if (calendarMonth && !day.startsWith(calendarMonth)) return [];
      return [...dayGroups()].filter(([id]) => !historyMove || historyMove === id);
    }

    function latestHistoryDate() {
      return personEntries().reduce((latest, entry) => entry.day > latest ? entry.day : latest, '') || localDate();
    }

    function shiftCalendarMonth(month, offset) {
      const [year, number] = month.split('-').map(Number);
      return localDate(new Date(year, number - 1 + offset, 1)).slice(0, 7);
    }

    function renderCalendar(entries) {
      const today = localDate();
      const month = calendarMonth || day.slice(0, 7);
      const [year, number] = month.split('-').map(Number);
      const [currentYear, currentMonth] = today.split('-').map(Number);
      const startYear = entries.reduce((earliest, entry) => Math.min(earliest, Number(entry.day.slice(0, 4)) || earliest),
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
      const recorded = new Map();
      for (const entry of entries) {
        if (entry.day.startsWith(month) && !recorded.has(entry.day)) {
          recorded.set(entry.day, 'pending');
        }
      }
      for (const set of personSets()) {
        if (set.day.startsWith(month)) recorded.set(set.day, 'recorded');
      }
      const days = get('calendar-days');
      const focusedDay = days.contains(document.activeElement) && document.activeElement.dataset.calendarDay;
      days.replaceChildren();
      for (const weekday of '一二三四五六日') days.append(node('span', 'calendar-weekday', weekday));
      const start = (new Date(year, number - 1, 1).getDay() + 6) % 7;
      const count = new Date(year, number, 0).getDate();
      const tabDay = day.startsWith(month) ? day : today.startsWith(month) ? today : month + '-01';
      for (let index = 0; index < start; index++) days.append(node('span'));
      for (let index = 1; index <= count; index++) {
        const date = month + '-' + String(index).padStart(2, '0');
        const status = recorded.get(date);
        const button = rowButton(String(index), 'calendarDay', date);
        button.className = 'calendar-day';
        button.dataset.status = status ?? 'empty';
        button.disabled = date > today;
        button.tabIndex = date === tabDay ? 0 : -1;
        button.setAttribute('aria-pressed', String(date === day));
        const label = status === 'recorded' ? '有组记录' : status === 'pending' ? '组数待补' : '无记录';
        button.setAttribute('aria-label', `${dateLabel(date)}，${date === today ? '今天，' : ''}${label}`);
        if (status) button.append(node('span', 'calendar-marker', status === 'recorded' ? '●' : '○'));
        button.querySelector('.calendar-marker')?.setAttribute('aria-hidden', 'true');
        days.append(button);
      }
      if (focusedDay) days.querySelector(`[data-calendar-day="${focusedDay}"]`)?.focus({ preventScroll: true });
    }

    function setCalendarMonth(month) {
      if (!/^\d{4}-\d{2}$/.test(month) || month > localDate().slice(0, 7)) return;
      calendarMonth = month;
      renderHistory();
    }

    get('calendar-prev').addEventListener('click', () => setCalendarMonth(shiftCalendarMonth(calendarMonth, -1)));
    get('calendar-next').addEventListener('click', () => setCalendarMonth(shiftCalendarMonth(calendarMonth, 1)));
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
      button.focus();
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

    function renderSource() {
      const possible = movementPoints(movementId);
      const point = points.get(sourceId);
      if (point) possible.set(point.id, point);
      const latestAtPoint = lastDaySets(priorSets()).findLast(set => pointOf(set));
      const recentPoint = latestAtPoint ? pointIdOf(latestAtPoint) : '';
      if (recentPoint) possible.set(recentPoint, points.get(recentPoint));
      const select = controls.source;
      controls['source-row'].hidden = Boolean(selectedSet) || !possible.size;
      controls['source-label'].hidden = !point || !controls['source-row'].hidden;
      controls['source-label'].textContent = point ? `${point.code} · ${point.name}` : '';
      select.replaceChildren();
      appendOption(select, '', '未选器材');
      for (const [id, place] of possible) {
        appendOption(select, id, `${place.code} · ${place.name}${id === recentPoint ? '（上次）' : ''}`);
      }
      select.value = point?.id ?? '';
    }

    function renderLog() {
      const sets = todaySets();
      const groups = dayGroups();
      const item = movement(movementId);
      const active = activeSets();
      const backfill = day !== localDate();
      const writable = canRecord();
      get('heading').textContent = backfill ? '补记训练' : '今天训练';
      controls['log-date'].textContent = `${backfill ? '补记 · ' : ''}${dateLabel(day)} · ${groups.size} 个动作 · ${sets.length} 组`;
      controls['return-today'].hidden = !backfill;
      get('pick-map').hidden = !backfill || !writable || Boolean(selectedSet);
      controls['open-picker'].disabled = !writable;
      controls['day-moves'].replaceChildren();
      controls['day-moves'].hidden = !groups.size;
      for (const [id, group] of groups) {
        const count = group.sets.length ? `${group.sets.length} 组` : '已练';
        const jump = rowButton(`${movementName(group.sample)} · ${count}`, 'resumeMove', id);
        jump.setAttribute('aria-pressed', String(movementId === id));
        controls['day-moves'].append(jump);
      }
      controls['empty-log'].hidden = Boolean(item) && writable;
      controls['empty-log'].textContent = writable ? '选一个动作，就能开始记组。' : '请先选择或添加训练人。';
      controls.entry.hidden = !item || !writable;
      controls['set-form'].hidden = !item || !writable;
      updateDock();
      controls['entry-heading'].textContent = item?.name ?? '';
      renderSource();
      controls['reps-label'].textContent = item?.perSide ? '每侧次数' : '次数';
      controls['mark-action'].hidden = day > localDate() || Boolean(selectedSet) || groups.has(movementId);
      controls['active-count'].textContent = `已完成 ${active.length} 组`;
      controls['edit-label'].hidden = !selectedSet;
      controls['edit-label'].textContent = selectedSet ? `正在编辑第 ${active.findIndex(set => set.id === selectedSet.id) + 1} 组` : '';
      controls.undo.hidden = !lastSaved || !active.some(set => set.id === lastSaved.id && set.updatedAt === lastSaved.updatedAt);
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

    function renderHistory() {
      const entries = personEntries();
      if (pane === 'history') renderCalendar(entries);
      const availableMoves = new Map(entries.map(entry => [entry.movementId, movementName(entry)]));
      if (!availableMoves.has(historyMove)) historyMove = '';
      controls['history-movement'].replaceChildren();
      appendOption(controls['history-movement'], '', '全部动作');
      for (const [id, name] of availableMoves) appendOption(controls['history-movement'], id, name);
      controls['history-movement'].value = historyMove;
      controls['history-movement'].hidden = !availableMoves.size;
      const visibleGroups = visibleHistoryGroups();
      const count = visibleGroups.reduce((total, [, group]) => total + group.sets.length, 0);
      const setCount = !count && visibleGroups.length ? '组数待补' : `${count} 组`;
      const dateSelected = !calendarMonth || day.startsWith(calendarMonth);
      controls.summary.textContent = dateSelected
        ? `${dateLabel(day)} · ${person()?.name ?? '未选训练人'} · ${visibleGroups.length} 个动作 · ${setCount}${historyMove ? ' · 当前筛选' : ''}`
        : '请选择日期';
      controls.history.replaceChildren();
      if (dateSelected && !visibleGroups.length) {
        const empty = historyMove ? '这一天没有这个动作的记录。' : '这一天还没有记录。';
        controls.history.append(node('p', 'journal-empty', empty));
      }
      for (const [id, group] of visibleGroups) {
        const section = node('section', 'journal-history-group');
        const heading = node('div', 'journal-history-group-head');
        const suffix = group.sets.length ? `${group.sets.length} 组` : '已练 · 组数待补';
        const groupActions = node('div', 'journal-actions');
        groupActions.append(rowButton('看趋势', 'showTrend', id), rowButton('更正记录', 'correctMovement', id));
        heading.append(node('h3', null, `${movementName(group.sample)} · ${suffix}`), groupActions);
        section.append(heading);
        const marks = group.marks ?? [];
        const recordedPoints = new Set([...group.sets, ...marks].map(pointOf).filter(Boolean));
        for (const point of recordedPoints) section.append(rowButton(`地图定位 ${point.code}`, 'locatePoint', point.id));
        if (group.sets.length) {
          const list = node('ol', 'journal-set-list');
          group.sets.forEach((set, index) => {
            const row = node('li', 'journal-set');
            const point = pointOf(set);
            row.append(node('span', null, `第 ${index + 1} 组 · ${setText(set)}${point ? ` · ${point.code}` : ''}`));
            const actions = node('div', 'journal-actions journal-set-actions');
            if (deleteId === set.id) {
              actions.append(rowButton('确认删除', 'confirmDelete', set.id), rowButton('取消', 'cancelDelete', set.id));
            } else {
              actions.append(rowButton('编辑', 'edit', set.id), rowButton('删除', 'delete', set.id));
            }
            if (canRecord()) row.append(actions);
            list.append(row);
          });
          section.append(list);
        }
        for (const mark of marks) {
          if (!mark.note && group.sets.length) continue;
          if (mark.note) section.append(node('p', 'journal-history-meta', group.sets.length ? `补记备注 · ${mark.note}` : mark.note));
          const actions = node('div', 'journal-actions');
          if (deleteId === mark.id) {
            actions.append(rowButton('确认删除', 'confirmDelete', mark.id), rowButton('取消', 'cancelDelete', mark.id));
          } else {
            actions.append(rowButton('删除补记', 'delete', mark.id));
          }
          if (canRecord()) section.append(actions);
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
      controls['copy-day'].disabled = !visibleGroups.length;
      controls['export-day'].disabled = !visibleGroups.length;
      controls['export-all'].disabled = !entries.length;
      controls['copy-day'].textContent = historyMove ? '复制筛选结果' : '复制当天记录';
      controls['export-day'].textContent = historyMove ? '导出筛选结果 CSV' : '导出当天 CSV';
      get('backfill').disabled = !dateSelected || !canRecord() || day > localDate();
    }

    function render() {
      const firstHistory = pane === 'history' && !profileId;
      if (ensureSelectedProfile()) {
        selectedSet = null;
        lastSaved = null;
        if (firstHistory && profileId) {
          day = latestHistoryDate();
          historyDay = day;
          calendarMonth = day.slice(0, 7);
        }
        suggestSet();
        restoreDraft();
      }
      renderOptions();
      renderLog();
      renderHistory();
      measurements.render();
    }

    function showPane(next) {
      if (pane === next) return;
      pane = next;
      for (const [key, panel] of [['log', 'log'], ['history', 'history-panel'], ['measurements', 'measurements']]) {
        get('show-' + key).setAttribute('aria-pressed', String(pane === key));
        get(panel).hidden = pane !== key;
      }
      updateDock();
      scroll.scrollTop = 0;
    }

    function stopEditing() {
      selectedSet = null;
      updateSaveLabel();
      controls['cancel-edit'].hidden = true;
    }

    function updateSaveLabel() {
      const name = person()?.name ?? '训练人';
      const date = day === localDate() ? '今天' : dateLabel(day);
      const point = points.get(sourceId);
      get('record-context').textContent = [name, date, point?.code ?? '未标器械'].join(' · ');
      const action = selectedSet ? '保存修改' : `保存第 ${activeSets().length + 1} 组`;
      controls['save-set'].textContent = `为${name}${day === localDate() ? '' : `补记 ${date} `}${action}`;
    }

    function resetChoice() {
      deleteId = null;
      lastSaved = null;
      ensureSelectedProfile();
      stopEditing();
      suggestSet();
      restoreDraft();
      feedback('');
      feedback('', false, controls['export-feedback']);
      controls['copy-fallback'].hidden = true;
      render();
    }

    function changeDate(value, follow = !value) {
      followsToday = follow;
      day = value || localDate();
      if (pane === 'history') {
        historyDay = day;
        calendarMonth = day.slice(0, 7);
      }
      resetChoice();
    }

    function updateToday() {
      const today = localDate();
      if (!followsToday || selectedSet || day === today) return false;
      day = today;
      resetChoice();
      return true;
    }

    function edit(set) {
      selectedSet = set;
      movementId = set.movementId;
      sourceId = pointIdOf(set);
      deleteId = null;
      lastSaved = null;
      showPane('log');
      populate(set);
      restoreDraft();
      render();
      controls['cancel-edit'].hidden = false;
      feedback('');
      controls['entry-heading'].scrollIntoView({ block: 'nearest' });
      (controls.weight.disabled ? controls.reps : controls.weight).focus({ preventScroll: true });
    }

    function toggleForm(form, button, field, show) {
      form.hidden = !show;
      button.setAttribute('aria-expanded', String(show));
      if (show) field.focus();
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
      const sameReps = !movementChanged || correction.sets.every(set => set.reps === null || Boolean(set.perSide) === perSide);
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
      select.value = handling.changed ? 'archive' : 'keep';
      get('correction-handling-note').textContent = handling.changed
        ? '换动作或器材后，请核对重量记法。原组可存入更正备份。' : '';
    }

    function openCorrection(id) {
      const original = { day, profileId, movementId: id };
      const entries = personEntries().filter(entry => matchesDayMove(entry, original));
      if (!entries.length) return;
      correction = {
        original,
        versions: new Map(entries.map(entry => [entry.id, entry.updatedAt])),
        pointIds: new Set(entries.map(pointIdOf)),
        sets: dayGroups().get(id).sets,
      };
      const groups = correction.sets.length;
      const scope = groups ? `${groups} 组` : '已练 · 组数待补';
      get('correction-original').textContent = `${person().name} · ${dateLabel(day)} · ${movementName(entries[0])} · ${scope}`;
      get('correction-handling-row').hidden = !groups;
      controls['correction-handling'].value = 'keep';
      controls['correction-profile'].replaceChildren();
      for (const profile of activeProfiles()) appendOption(controls['correction-profile'], profile.id, profile.name);
      controls['correction-profile'].value = canRecord() ? profileId : '';
      controls['correction-date'].max = localDate();
      controls['correction-date'].value = day;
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
        const entries = [...next.sets, ...next.activities].filter(entry => matchesDayMove(entry, original));
        if (entries.length !== versions.size || entries.some(entry => !versions.has(entry.id) || versions.get(entry.id) !== entry.updatedAt)) {
          throw new JournalError('原记录已变化，请关闭后重新打开。');
        }
        const name = movement(destination.movementId)?.name ?? entries[0].movementName;
        const backups = next.correctionBackups.filter(backup => matchesDayMove(backup, original));
        for (const backup of backups) Object.assign(backup, destination);
        const originalSets = next.sets.filter(set => matchesDayMove(set, original));
        if (choice !== 'keep' && originalSets.length) {
          next.correctionBackups.push({ id: newId(), ...destination, sets: originalSets.map(set => ({ ...set })) });
        }
        if (choice === 'archive') {
          next.sets = next.sets.filter(set => !matchesDayMove(set, original));
          removeRedundantActivity(next, original);
          if (!next.activities.some(entry => matchesDayMove(entry, destination))) {
            next.activities.push({
              ...destination, movementName: name, id: newId(), updatedAt,
              equipmentId: pointId === 'keep' ? pointIdOf(originalSets[0]) : pointId,
            });
          }
          return;
        }
        for (const entry of entries) {
          const equipmentId = pointId === 'keep' ? pointIdOf(entry) : pointId;
          Object.assign(entry, destination, { movementName: name, equipmentId, updatedAt });
        }
        if (choice === 'reweigh') {
          for (const set of originalSets) {
            Object.assign(set, { mode: handling.mode, weight: null, perSide: handling.perSide });
          }
        }
        const first = next.activities.find(entry => matchesDayMove(entry, destination));
        next.activities = next.activities.filter(entry => !matchesDayMove(entry, destination) || entry === first);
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
    get('profile-list').addEventListener('click', async event => {
      const button = event.target.closest('button');
      if (!button) return;
      const { renameProfile, viewProfile, toggleProfile } = button.dataset;
      if (renameProfile) {
        changeProfileForm(renameProfile);
        controls['profile-name'].focus();
        return;
      }
      if (viewProfile) {
        get('profile-manager').close();
        viewingArchived = true;
        profileId = viewProfile;
        historyMove = '';
        showPane('history');
        changeDate(latestHistoryDate(), false);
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
      if (pane === 'log' && followsToday && !selectedSet) return;
      if (viewingArchived) selectProfile(activeProfiles()[0]?.id ?? '');
      showPane('log');
      changeDate(localDate(), true);
    });
    controls['return-today'].addEventListener('click', () => {
      changeDate(localDate(), true);
    });
    get('pick-map').addEventListener('click', () => {
      if (!canRecord() || day >= localDate()) return;
      element.dispatchEvent(new CustomEvent('pick-equipment', { detail: { day } }));
    });
    controls['show-history'].addEventListener('click', () => {
      if (pane === 'history') return;
      const destination = historyDay || latestHistoryDate();
      showPane('history');
      changeDate(destination, false);
    });
    get('show-measurements').addEventListener('click', () => {
      if (pane === 'measurements') return;
      showPane('measurements');
      measurements.render();
    });
    get('backfill').addEventListener('click', () => {
      if (!canRecord() || !day.startsWith(calendarMonth) || day > localDate()) return;
      followsToday = day === localDate();
      showPane('log');
      resetChoice();
      controls['open-picker'].focus();
    });
    controls['profile-form'].addEventListener('submit', async event => {
      event.preventDefault();
      const name = controls['profile-name'].value.trim();
      if (!name) return;
      const editId = profileEditId;
      const id = editId || newId();
      const saved = await persist(next => {
        if (next.profiles.some(existing => existing.id !== id && existing.name === name)) throw new JournalError('这个训练人已存在。');
        if (editId) {
          const profile = activeProfiles(next).find(existing => existing.id === id);
          if (!profile) throw new JournalError('此档案已变动，请重新查看。');
          profile.name = name;
        } else next.profiles.push({ id, name });
      }, get('profile-feedback'));
      if (!saved) return;
      if (!editId) selectProfile(id);
      changeProfileForm();
      renderProfileManager();
      resetChoice();
      feedback(editId ? '姓名已更新。' : '训练人已添加。', false, get('profile-feedback'));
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
    controls.profile.addEventListener('click', event => {
      const button = event.target.closest('button[data-profile-id]');
      if (!button || button.dataset.profileId === profileId) return;
      selectProfile(button.dataset.profileId);
      historyMove = '';
      resetChoice();
    });
    controls['history-movement'].addEventListener('change', () => {
      historyMove = controls['history-movement'].value;
      controls['copy-fallback'].hidden = true;
      feedback('', false, controls['export-feedback']);
      renderHistory();
    });
    controls.source.addEventListener('change', () => {
      sourceId = controls.source.value;
      resetChoice();
      controls.source.focus({ preventScroll: true });
    });
    controls.mode.addEventListener('change', () => {
      controls.weight.value = '';
      updateWeightMode();
      rememberDraft();
      renderLast();
    });
    controls.weight.addEventListener('input', () => rememberDraft());
    controls.reps.addEventListener('input', () => rememberDraft());
    controls['cancel-edit'].addEventListener('click', resetChoice);
    controls['mark-action'].addEventListener('click', async () => {
      const item = movement(movementId);
      if (!item || !canRecord() || day > localDate()) return;
      const entry = {
        id: newId(), day, profileId, movementId, movementName: item.name,
        equipmentId: sourceId, updatedAt: newId(),
      };
      const saved = await persist(next => {
        if (!activeProfiles(next).some(profile => profile.id === entry.profileId)) {
          throw new JournalError('训练人已归档或移除，请重新选择。');
        }
        if ([...next.sets, ...next.activities].some(existing => matchesDayMove(existing, entry))) {
          throw new JournalError('这一天已记录这个动作。');
        }
        next.activities.push(entry);
      });
      if (!saved) return;
      render();
      feedback('已补记这个动作，组数待补。');
    });
    controls['set-form'].addEventListener('click', event => {
      const button = event.target.closest('[data-adjust]');
      if (!button) return;
      const field = button.dataset.adjust;
      const input = controls[field];
      const step = field === 'reps' ? 1 : weightTypes[controls.mode.value].increment;
      const change = Number(button.dataset.direction) * step;
      const value = Number(input.value) + change;
      input.value = Math.min(Number(input.max), Math.max(Number(input.min), Math.round(value * 100) / 100));
      rememberDraft();
    });
    controls['set-form'].addEventListener('submit', async event => {
      event.preventDefault();
      if (updateToday()) {
        feedback('日期已切换到今天，请核对后再保存。', true);
        return;
      }
      if (day > localDate()) {
        feedback('训练日期不能晚于今天。', true);
        return;
      }
      const oldSet = selectedSet;
      const mode = controls.mode.value;
      const item = movement(movementId);
      if (!item || !canRecord()) return;
      const key = draftKey();
      const set = {
        id: oldSet?.id ?? newId(), day, profileId, movementId, movementName: item.name, mode,
        weight: weightTypes[mode].field && controls.weight.value ? controls.weight.valueAsNumber : null,
        reps: controls.reps.value ? controls.reps.valueAsNumber : null,
        equipmentId: sourceId, perSide: Boolean(item.perSide),
        updatedAt: newId(),
      };
      if (oldSet?.note) set.note = oldSet.note;
      if ((set.weight !== null && !Number.isFinite(set.weight))
          || (set.reps !== null && !Number.isInteger(set.reps))) return;
      if (weightTypes[mode].field && set.weight === null && set.reps === null && !oldSet) {
        feedback('重量或次数填一项就能保存。都不确定时，可以只记练过。', true);
        return;
      }
      const saved = await persist(next => {
        if (!activeProfiles(next).some(profile => profile.id === set.profileId)) {
          throw new JournalError('训练人已归档或移除，请重新选择。');
        }
        if (!oldSet) {
          next.sets.push(set);
          return;
        }
        const index = next.sets.findIndex(entry => entry.id === oldSet.id && entry.updatedAt === oldSet.updatedAt);
        if (index < 0) throw new JournalError('这组记录已在其他页面更改，请重新打开后编辑。');
        next.sets[index] = set;
      });
      if (!saved) return;
      drafts.delete(key);
      if (profileId !== set.profileId || day !== set.day || movementId !== set.movementId || sourceId !== set.equipmentId) {
        render();
        return;
      }
      stopEditing();
      lastSaved = oldSet ? null : set;
      suggestSet();
      render();
      feedback(oldSet ? '✓ 修改已保存' : `✓ 第 ${activeSets().length} 组已保存`);
    });

    controls.undo.addEventListener('click', async () => {
      const set = lastSaved;
      if (!set) return;
      const saved = await deleteSet(set);
      if (!saved) return;
      resetChoice();
      feedback('已撤销上一组。');
      controls['save-set'].focus({ preventScroll: true });
    });

    function deleteSet(set, errorTarget) {
      return persist(next => {
        const index = next.sets.findIndex(entry => entry.id === set.id && entry.updatedAt === set.updatedAt);
        if (index < 0) throw new JournalError('这组记录已在其他页面更改，请重新查看。');
        next.sets.splice(index, 1);
      }, errorTarget);
    }

    function trendSeries(movementId) {
      const series = new Map();
      for (const set of personSets()) {
        if (set.movementId !== movementId || !weightTypes[set.mode]?.field || !Number.isFinite(set.weight)
            || /估计|待确认|待核/.test(set.note ?? '')) continue;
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

    function drawTrend(records, { unit = 'kg', value = set => set.weight } = {}) {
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
      coordinates.forEach(([x, y], index) => index ? context.lineTo(x, y) : context.moveTo(x, y));
      context.stroke();
      for (const [x, y] of coordinates) {
        context.beginPath();
        context.arc(x, y, 5, 0, Math.PI * 2);
        context.fill();
      }
      return canvas;
    }

    function showTrend(id) {
      const sample = personEntries().find(entry => entry.movementId === id);
      if (!sample) return;
      const modal = get('trend');
      const content = get('trend-content');
      get('trend-title').textContent = `${movementName(sample)} · 重量趋势`;
      content.replaceChildren();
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
      content.append(filter, plot);
      renderSeries();
      modal.showModal();
    }
    get('close-trend').addEventListener('click', () => get('trend').close());

    controls.history.addEventListener('click', async event => {
      const button = event.target.closest('button');
      if (!button) return;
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
      const id = button.dataset.edit ?? button.dataset.delete ?? button.dataset.confirmDelete ?? button.dataset.cancelDelete;
      const set = todaySets().find(entry => entry.id === id);
      const mark = !set && personActivities().find(entry => entry.day === day && entry.id === id);
      if ((!set && !mark) || !canRecord()) return;
      if (button.dataset.edit) {
        if (set) edit(set);
      } else if (button.dataset.confirmDelete) {
        const saved = set ? await deleteSet(set, controls['export-feedback']) : await persist(next => {
          const index = next.activities.findIndex(entry => entry.id === mark.id && entry.updatedAt === mark.updatedAt);
          if (index < 0) throw new JournalError('这笔补记已在其他页面更改，请重新查看。');
          next.activities.splice(index, 1);
        }, controls['export-feedback']);
        if (!saved) return;
        if (selectedSet?.id === id) {
          stopEditing();
          suggestSet();
        }
        deleteId = null;
        render();
        feedback(set ? '已删除这一组' : '已删除这笔补记', false, controls['export-feedback']);
      } else {
        deleteId = button.dataset.delete ? id : null;
        renderHistory();
        controls.history.querySelector(deleteId ? '[data-confirm-delete]' : `[data-delete="${id}"]`)?.focus();
      }
    });

    function exportCsv(allDays) {
      const groups = visibleHistoryGroups();
      const sets = allDays ? personSets().sort((first, second) => first.day.localeCompare(second.day))
        : groups.flatMap(([, group]) => group.sets);
      const groupKey = entry => `${entry.day}|${entry.movementId}`;
      const included = new Set(sets.map(groupKey));
      const marks = (allDays ? personActivities() : groups.flatMap(([, group]) => group.marks ?? []))
        .filter(mark => mark.note || !included.has(groupKey(mark)));
      if (!sets.length && !marks.length) return;
      const counts = new Map();
      const rows = [['日期', '训练人', '动作', '组次', '计重方式', '公斤', '次数', '器械编号', '次数记法', '状态']];
      for (const set of sets) {
        const group = groupKey(set);
        const number = (counts.get(group) ?? 0) + 1;
        counts.set(group, number);
        rows.push([
          set.day, person().name, movementName(set), number, weightTypes[set.mode].name,
          set.weight, set.reps, pointOf(set)?.code ?? '', set.perSide ? '每侧' : '', set.note,
        ]);
      }
      for (const mark of marks) {
        const status = [included.has(groupKey(mark)) ? '补记备注' : '已练，组数待补', mark.note].filter(Boolean).join(' · ');
        rows.push([mark.day, person().name, movementName(mark), '', '', '', '', pointOf(mark)?.code ?? '', '', status]);
      }
      const csv = '\uFEFF' + rows.map(row => row.map(csvCell).join(',')).join('\r\n');
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
      const link = node('a');
      link.href = url;
      link.download = allDays ? '训练记录-全部日期.csv' : `训练记录-${day}${historyMove ? '-筛选' : ''}.csv`;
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
      if (!groups.length) return;
      const recap = [day + ' · ' + person().name + '的训练记录'];
      for (const [, group] of groups) {
        const title = movementName(group.sample);
        const notes = (group.marks ?? []).map(mark => mark.note).filter(Boolean);
        if (group.sets.length) {
          const sets = group.sets.map((set, index) => `第 ${index + 1} 组 ${setText(set)}`).join('\n');
          recap.push([`${title}（${group.sets.length} 组）`, sets, ...notes.map(note => `补记备注 · ${note}`)].join('\n'));
        } else {
          recap.push([`${title}（已练，组数待补）`, ...notes].join('\n'));
        }
      }
      const value = recap.join('\n\n');
      try {
        await navigator.clipboard.writeText(value);
        controls['copy-fallback'].hidden = true;
        feedback('已复制，可以直接粘贴到聊天', false, controls['export-feedback']);
      } catch {
        controls['copy-text'].value = value;
        controls['copy-fallback'].hidden = false;
        controls['copy-text'].focus();
        controls['copy-text'].select();
        feedback('请复制下方文字', false, controls['export-feedback']);
      }
    });

    let syncInFlight = null;
    let rerunSync = false;
    let rerunInteractive = false;
    let syncState = 'idle';
    let syncTimeLabel = '';
    let syncErrors = [];

    const readSyncConnected = () => {
      try { return Boolean(localStorage.getItem(syncConfig.connectedKey)); } catch { return false; }
    };
    const readLastSeq = () => Number(readStorageJson(syncConfig.seqKey, 0)) || 0;
    const readSyncQueue = () => {
      const stored = readStorageJson(syncConfig.queueKey, {});
      return stored && typeof stored === 'object' && !Array.isArray(stored) ? stored : {};
    };
    const queueCount = () => Object.keys(readSyncQueue()).length;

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
      if (syncState === 'error') {
        message = pendingCount ? `待上传 ${pendingCount} 项 · 已保存在此浏览器`
          : '云端同步暂未完成';
        status.dataset.state = 'error';
      } else if (syncState === 'syncing') {
        message = pendingCount ? `正在同步 ${pendingCount} 项…` : '正在同步…';
      } else if (syncState === 'synced' && !pendingCount) {
        message = syncTimeLabel ? `云端已同步 · ${syncTimeLabel}` : '云端已同步';
      } else {
        message = pendingCount ? `待同步 ${pendingCount} 项` : '正在连接云端同步…';
      }
      if (status.textContent !== message) status.textContent = message;
    }

    function enqueueSyncOps(ops) {
      if (!ops.length) return;
      const queue = readSyncQueue();
      for (const op of ops) {
        queue[`${op.kind}:${op.item_id}`] = { ...op, ver: newId() };
      }
      writeStorageValue(syncConfig.queueKey, queue);
      updateSyncUi();
    }

    function applyItemsToData(target, remoteItems, skipKeys) {
      const maps = {
        profile: new Map(target.profiles.filter(profile => profile.id !== self.id).map(profile => [profile.id, profile])),
        movement: new Map(target.movements.map(item => [item.id, item])),
        set: new Map(target.sets.map(set => [set.id, set])),
        activity: new Map(target.activities.map(entry => [entry.id, entry])),
        backup: new Map(target.correctionBackups.map(backup => [backupItemId(backup), backup])),
      };
      let changed = false;
      for (const item of remoteItems) {
        const key = `${item.kind}:${item.item_id}`;
        if (skipKeys.has(key)) continue;
        const map = maps[item.kind];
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
      target.correctionBackups = [...maps.backup.values()];
      normalizeData(target, aliases);
      return true;
    }

    async function flushSyncQueue(passcode) {
      while (true) {
        const queue = readSyncQueue();
        const entries = Object.entries(queue);
        if (!entries.length) break;
        const batch = entries.slice(0, 200);
        const payloadOps = batch.map(([, op]) => ({
          kind: op.kind,
          item_id: op.item_id,
          deleted: Boolean(op.deleted),
          payload: op.deleted ? {} : op.payload,
        }));
        await gymRpc('gym_push', { p_ops: payloadOps }, passcode);
        const acknowledge = () => {
          const latestQueue = readSyncQueue();
          for (const [key, sentOp] of batch) {
            if (latestQueue[key]?.ver === sentOp.ver) delete latestQueue[key];
          }
          localStorage.setItem(syncConfig.queueKey, JSON.stringify(latestQueue));
        };
        if (navigator.locks?.request) await navigator.locks.request(storageKey, acknowledge);
        else acknowledge();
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
        const next = readData(aliases);
        const queue = readSyncQueue();
        if (mergeLocalUnsynced) {
          const remoteKeys = new Set(remoteItems.filter(item => !item.deleted).map(item => `${item.kind}:${item.item_id}`));
          const uploadOps = [];
          for (const [key, entry] of snapshotItems(next)) {
            if (!remoteKeys.has(key) && !queue[key]) {
              uploadOps.push({ kind: entry.kind, item_id: entry.item_id, deleted: false, payload: entry.payload });
            }
          }
          if (uploadOps.length) enqueueSyncOps(uploadOps);
        }
        const skipKeys = new Set(Object.keys(readSyncQueue()));
        if (applyItemsToData(next, remoteItems, skipKeys)) {
          localStorage.setItem(storageKey, JSON.stringify(next));
          data = next;
          changed = true;
        }
      };
      if (navigator.locks?.request) await navigator.locks.request(storageKey, runMerge);
      else runMerge();
      if (serverSeq > readLastSeq()) writeStorageValue(syncConfig.seqKey, serverSeq);
      if (changed) {
        if (selectedSet && !data.sets.some(entry => entry.id === selectedSet.id)) {
          stopEditing();
          feedback('这组记录已被另一台设备删除。', true);
        }
        render();
      }
    }

    function syncError(phase, error) {
      if (error.status === 401 || error.status === 403) return `${phase}被拒绝（HTTP ${error.status}）`;
      if (error.status) return `${phase}失败（HTTP ${error.status}）`;
      if (error.name === 'AbortError') return `${phase}超时`;
      if (error instanceof JournalError) return error.message;
      if (error instanceof DOMException) return '浏览器存储暂不可用';
      return `${phase}失败，暂时无法连接云端`;
    }

    async function performSync(interactive) {
      const passcode = syncConfig.defaultPasscode;
      const hasPending = queueCount() > 0;
      if (interactive || (hasPending && syncState !== 'error') || syncState === 'idle') {
        syncState = 'syncing';
        updateSyncUi();
      }
      const errors = [];
      const firstSync = !readSyncConnected() && readLastSeq() === 0;
      if (firstSync) {
        try {
          const initial = await gymRpc('gym_pull', { p_since_seq: 0 }, passcode);
          await mergeRemoteResult(initial, true);
          writeStorageValue(syncConfig.connectedKey, '1');
        } catch (error) {
          errors.push(syncError('读取', error));
        }
      }
      if (!errors.length) {
        const attemptedUpload = queueCount() > 0;
        if (attemptedUpload) {
          try {
            await flushSyncQueue(passcode);
          } catch (error) {
            errors.push(syncError('上传', error));
          }
        }
        if (!firstSync || attemptedUpload) {
          try {
            const response = await gymRpc('gym_pull', { p_since_seq: readLastSeq() }, passcode);
            await mergeRemoteResult(response);
          } catch (error) {
            errors.push(syncError('读取', error));
          }
        }
      }
      syncErrors = errors;
      syncState = errors.length ? 'error' : 'synced';
      if (!errors.length) {
        syncTimeLabel = formatSyncClock();
      }
      updateSyncUi();
    }

    function syncNow({ interactive = false } = {}) {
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
          await performSync(nextInteractive);
          nextInteractive = rerunInteractive;
        } while (rerunSync);
      })().finally(() => {
        syncInFlight = null;
      });
      return syncInFlight;
    }

    controls['sync-now'].addEventListener('click', () => { void syncNow({ interactive: true }); });

    window.addEventListener('storage', event => {
      if (event.key === syncConfig.queueKey || event.key === syncConfig.connectedKey) updateSyncUi();
      if (event.key !== storageKey && event.key !== null) return;
      refresh();
      render();
    });
    window.addEventListener('online', () => { void syncNow(); });
    window.addEventListener('focus', () => { void syncNow(); });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        updateToday();
        void syncNow();
      }
    });
    setInterval(() => {
      if (document.visibilityState === 'visible') void syncNow();
    }, syncConfig.pollMs);
    refresh();
    try {
      const savedProfile = localStorage.getItem(profileKey) ?? sessionStorage.getItem(profileKey);
      if (data.profiles.some(profile => profile.id === savedProfile)) profileId = savedProfile;
    } catch { /* This page can still use the default selection. */ }
    ensureSelectedProfile();
    const recentSet = todaySets().at(-1);
    if (recentSet) {
      movementId = recentSet.movementId;
      sourceId = pointIdOf(recentSet);
    }
    suggestSet();
    render();
    updateSyncUi();
    void syncNow();

    return {
      open(record, moveId, recordDay) {
        refresh();
        if (record) {
          if (viewingArchived) selectProfile(activeProfiles()[0]?.id ?? '');
          const moves = linkedMoves.get(record.id) ?? [];
          pickerPoint = moves.length ? record : null;
          showPane('log');
          const today = localDate();
          day = recordDay && recordDay < today ? recordDay : today;
          followsToday = day === today;
          sourceId = record.id;
          movementId = moves.some(move => move.id === moveId) ? moveId
            : moves.length === 1 ? moves[0].id : moves.length > 1 ? '' : `equipment:${record.id}`;
          resetChoice();
          scroll.scrollTop = 0;
          if (!movementId && pickerPoint && canRecord()) openPicker();
          else controls['entry-heading'].focus({ preventScroll: true });
        } else {
          pickerPoint = null;
          if (pane === 'log' && !followsToday) changeDate(localDate(), true);
          else if (!updateToday()) render();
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
  };
})();
