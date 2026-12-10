(() => {
  const storageKey = 'gym-map-measurements-v1';
  const fields = [
    { key: 'weight', label: '体重', unit: 'kg', group: 'body', min: 1, max: 300 },
    { key: 'bodyFat', label: '体脂率', unit: '%', group: 'body', min: 1, max: 70 },
    { key: 'skeletalMuscle', label: '骨骼肌量', unit: 'kg', group: 'body', min: 1, max: 120 },
    { key: 'chest', label: '胸围', unit: 'cm', group: 'girth', min: 1, max: 300 },
    { key: 'waist', label: '腰围', unit: 'cm', group: 'girth', min: 1, max: 300 },
    { key: 'hips', label: '臀围', unit: 'cm', group: 'girth', min: 1, max: 300 },
  ];
  const valueFor = (entry, key) => entry?.[key] ?? null;

  function mount({ element, person, canRecord, localDate, dateLabel, drawChart, readAll, writeEntry }) {
    const reg = window.GymRecordCore?.storageRegistry;
    const measureStorageKey = reg?.measurements || storageKey;
    const coreFields = fields.filter(field => field.key === 'weight' || field.key === 'bodyFat');
    const extraFields = fields.filter(field => field.key !== 'weight' && field.key !== 'bodyFat');
    const fieldHtml = field => `
      <div class="journal-field">
        <label for="measure-${field.key}">${field.label}（${field.unit}）</label>
        <input id="measure-${field.key}" type="number" min="${field.min}" max="${field.max}" step="0.1" inputmode="decimal" placeholder="—">
      </div>`;

    element.innerHTML = `
      <button type="button" class="journal-quiet" id="measure-back-data">返回数据</button><div class="measure-mode-switch" role="group" aria-label="身体数据记录方式">
        <button class="journal-quiet" id="measure-mode-manual" type="button" aria-pressed="true">手动补录</button>
        <button class="journal-quiet" id="measure-mode-device" type="button" aria-pressed="false">身体趋势</button>
      </div>
      <div id="measure-manual-panel">
      <section class="journal-card measure-entry">
        <div class="journal-card-head">
          <div>
            <h2 id="journal-measurements-title" tabindex="-1">身体数据</h2>
            <p class="journal-history-meta" id="measure-person" hidden></p>
          </div>
          <span class="journal-badge" id="measure-sync-badge">${writeEntry ? '本机保存' : '仅存本机'}</span>
        </div>
        <div id="measure-start" hidden></div><form class="journal-form" id="measure-form">
          <div class="journal-field">
            <label for="measure-date">日期</label>
            <input id="measure-date" type="date" required>
          </div>
          <div class="measure-body-grid">${coreFields.map(fieldHtml).join('')}</div>
          <details class="measure-more" id="measure-more">
            <summary>更多指标</summary>
            <div class="measure-values">${extraFields.map(fieldHtml).join('')}</div>
          </details>
          <div class="journal-actions">
            <button class="journal-primary" id="measure-save" type="submit">保存</button>
            <button class="journal-quiet" id="measure-discard" type="button" hidden>放弃草稿</button>
            <button class="journal-quiet" id="measure-today" type="button" hidden>回到今天</button>
          </div>
        </form>
        <p class="journal-feedback" id="measure-feedback" role="status"></p>
      </section>
      <section class="journal-card measure-history" id="measure-history">
        <div class="journal-card-head">
          <h3>趋势</h3>
          <select id="measure-metric-select" class="measure-metric-select" aria-label="选择身体指标">
            ${fields.map(field => `<option value="${field.key}">${field.label}</option>`).join('')}
          </select>
        </div>
        <div id="measure-chart" class="measure-chart"></div>
        <div class="journal-card-head">
          <h3>历史</h3>
          <button class="journal-quiet" id="measure-export" type="button">导出</button>
        </div>
        <div id="measure-list"></div>
      </section>
      </div>
      <section class="journal-card measure-device-card" id="measure-device-panel" hidden>
        <div class="journal-card-head">
          <div>
            <h3>小米健康</h3>
            <p class="journal-history-meta">体脂秤与手环数据 · 只读展示</p>
          </div>
          <span class="journal-badge" id="measure-device-badge">未绑定</span>
        </div>
        <div id="measure-device-unbound">
          <p class="journal-history-meta">输入健康口令，连接体脂秤与手环的云端记录。</p>
          <form class="journal-form" id="measure-device-bind-form">
            <div class="journal-field">
              <label for="measure-device-code">独立健康口令</label>
              <input id="measure-device-code" type="password" minlength="24" autocomplete="current-password" placeholder="输入至少 24 位健康口令" required>
            </div>
            <button class="journal-primary" id="measure-device-bind" type="submit">验证并绑定</button>
          </form>
          <p class="journal-history-meta">口令仅保存在本机，解绑时清除。旧版绑定需重新验证一次。</p>
          <p class="journal-feedback" id="measure-device-form-feedback" role="status"></p>
        </div>
        <div id="measure-device-bound" hidden>
          <div class="journal-actions measure-device-actions">
            <button class="journal-quiet" id="measure-device-refresh" type="button">刷新云端数据</button>
            <button class="journal-quiet" id="measure-device-unbind" type="button">解绑并清除口令</button>
          </div>
          <p class="journal-feedback" id="measure-device-feedback" role="status"></p>
          <div class="measure-device-section">
            <div class="journal-card-head"><h4>最近一次体成分</h4><span class="journal-history-meta" id="measure-device-body-date"></span></div>
            <div class="measure-device-grid">
              <div class="measure-device-metric"><span>体重</span><div><strong id="measure-device-weight">—</strong><small>kg</small></div></div>
              <div class="measure-device-metric"><span>体脂率</span><div><strong id="measure-device-fat">—</strong><small>%</small></div></div>
              <div class="measure-device-metric"><span>骨骼肌</span><div><strong id="measure-device-skeletal">—</strong><small>kg</small></div></div>
              <div class="measure-device-metric"><span>脂肪量</span><div><strong id="measure-device-muscle">—</strong><small>kg</small></div></div>
            </div>
          </div>
          <div class="measure-device-section">
            <div class="journal-card-head"><h4>最近睡眠与恢复</h4><span class="journal-history-meta" id="measure-device-sleep-date"></span></div>
            <div class="measure-device-grid">
              <div class="measure-device-metric"><span>睡眠时长</span><div><strong id="measure-device-sleep-total">—</strong></div><small id="measure-device-sleep-detail">深睡 — · 浅睡 —</small></div>
              <div class="measure-device-metric"><span>睡眠评分</span><div><strong id="measure-device-sleep-score">—</strong><small>/ 100</small></div></div>
              <div class="measure-device-metric"><span>静息心率</span><div><strong id="measure-device-resting">—</strong><small>bpm</small></div></div>
            </div>
          </div>
          <div class="measure-device-section">
            <div class="journal-card-head"><h4>体重趋势</h4><span class="journal-history-meta">近 30 天</span></div>
            <div class="measure-device-chart-wrap">
              <canvas id="measure-device-weight-chart" class="measure-device-weight-chart" role="img" aria-label="近 30 天体重趋势折线图"></canvas>
              <p class="journal-empty" id="measure-device-chart-empty" hidden>有两次以上设备测量后显示趋势。</p>
            </div>
          </div>
          <details class="measure-device-history">
            <summary>查看近期设备记录</summary>
            <div id="measure-device-history-list"></div>
          </details>
          <p class="journal-history-meta measure-device-last-sync" id="measure-device-last-sync"></p>
        </div>
      </section>`;

    const get = id => document.getElementById('measure-' + id);
    const healthSettings = document.getElementById('easy-health-settings');
    healthSettings.append(get('device-badge'),get('device-unbound'),get('device-bound').querySelector('.measure-device-actions'),get('device-feedback'));
    get('back-data').addEventListener('click',()=>document.getElementById('journal-show-history').click());
    const form = get('form');
    const date = get('date');
    const fieldsById = new Map(fields.map(field => [field.key, get(field.key)]));
    const healthConfig = Object.freeze({
      supabaseUrl: 'https://imamiqvdqyhhxbzabnao.supabase.co',
      supabasePublishableKey: 'sb_publishable_fHXqlbBUM2WFbl2mHdja6w_AqmoT0bW',
      persistCode: true,
    });
    const scoped = k => (window.EasyAccountScope ? window.EasyAccountScope.key(k) : k);
    const healthKeys = {
      syncCode: 'easypro_health_sync_code_v1',
      cache: 'easypro_health_cloud_cache_v1',
      mode: 'easypro_health_mode_v1',
      owner: 'easypro_health_owner_v1',
    };
    const accountMode = Boolean(window.EasyAccountScope?.enabled);
    let healthMode = 'manual';
    let healthPassword = '', healthOwner = '', healthEpoch = 0, lastRead = 0;
    const actor = () => person()?.id || '';
    let observedAccess = null, activeAccount = null;
    const accountCurrent = () => {
      const current = window.EasyAccountAccess?.current();
      const owner = current?.owner?.toLowerCase();
      return current?.state === 'authenticated' && owner && owner === window.EasyAccountScope.owner
        ? { owner, epoch: current.epoch } : null;
    };
    const authorized = () => accountMode
      ? Boolean(healthOwner && accountCurrent()?.owner === healthOwner)
      : Boolean(healthPassword && healthOwner && healthOwner === actor() && canRecord());
    const accountCacheKey = owner => healthKeys.cache + ':' + owner;
    const emptyHealth = () => ({ body: [], daily: [], lastSyncAt: null });
    let healthData = emptyHealth();
    let healthCacheAvailable = false;
    let healthLoading = false;
    let healthLoaded = false;
    let healthFeedback = '';
    let healthChartObserver = null;
    let healthThemeObserver = null;
    function restoreHealthCache(key) {
      healthData = emptyHealth();
      healthCacheAvailable = false;
      if (!healthOwner) return;
      try {
        const cached = JSON.parse(localStorage.getItem(key) || 'null');
        const records = rows => Array.isArray(rows) && rows.every(row => row && typeof row === 'object');
        if (cached?.owner !== healthOwner || !records(cached.body) || !records(cached.daily)) return;
        healthData = { body: cached.body, daily: cached.daily, lastSyncAt: cached.lastSyncAt || null };
        healthCacheAvailable = true;
      } catch {}
    }
    function restoreLegacyHealth() {
      try {
        healthOwner = localStorage.getItem(scoped(healthKeys.owner)) || '';
        healthPassword = healthConfig.persistCode && healthOwner ? localStorage.getItem(scoped(healthKeys.syncCode)) || '' : '';
      } catch { healthOwner = ''; healthPassword = ''; }
      restoreHealthCache(scoped(healthKeys.cache));
    }
    if (!accountMode) restoreLegacyHealth();
    else {
      get('device-unbound').remove();
      get('device-unbind').remove();
      document.getElementById('easy-health-owner').hidden = true;
    }

    const healthNum = (value, digits = 1) => value === null || value === undefined || value === '' || !Number.isFinite(Number(value))
      ? null : Number(Number(value).toFixed(digits));
    const healthDateString = (offsetDays = 0) => new Date(Date.now() + 8 * 3600000 - offsetDays * 86400000).toISOString().slice(0, 10);
    const healthSleepText = minutes => {
      const value = Number(minutes);
      if (!Number.isFinite(value) || value <= 0) return '—';
      return Math.floor(value / 60) + '小时' + Math.round(value % 60) + '分';
    };
    function healthTimeLabel(value) {
      if (!value) return '暂无记录';
      if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return dateLabel(value);
      const date = new Date(value);
      if (Number.isNaN(date.getTime())) return String(value);
      const day = [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
      return dateLabel(day) + ' ' + String(date.getHours()).padStart(2, '0') + ':' + String(date.getMinutes()).padStart(2, '0');
    }
    function normalizeHealthPayload(raw) {
      const payload = Array.isArray(raw) ? raw[0] : raw;
      const rawBody = Array.isArray(payload?.body_measurements) ? payload.body_measurements : [];
      const rawDaily = Array.isArray(payload?.daily_summaries) ? payload.daily_summaries : [];
      const body = rawBody.map(record => ({
        measuredAt: record.measured_at,
        weight: healthNum(record.weight_kg),
        bodyFatPct: healthNum(record.body_fat_pct),
        skeletalMuscle: healthNum(record.skeletal_muscle_mass_kg),
        muscleMass: healthNum(record.muscle_mass_kg),
        fatMass: healthNum(record.fat_mass_kg) ?? (healthNum(record.weight_kg) != null && healthNum(record.body_fat_pct) != null ? Math.round(Number(record.weight_kg)*Number(record.body_fat_pct))/100 : null),
      })).filter(record => record.weight !== null)
        .sort((a, b) => new Date(b.measuredAt) - new Date(a.measuredAt));
      const daily = rawDaily.map(record => ({
        date: record.summary_date,
        sleepMin: healthNum(record.sleep_minutes, 0),
        sleepDeepMin: healthNum(record.sleep_deep_minutes, 0),
        sleepLightMin: healthNum(record.sleep_light_minutes, 0),
        sleepScore: healthNum(record.sleep_score, 0),
        restingHr: healthNum(record.resting_hr_bpm, 0),
      })).sort((a, b) => String(b.date).localeCompare(String(a.date)));
      return {
        body,
        daily,
        lastSyncAt: payload?.last_sync_at || null,
      };
    }
    async function callHealthRead(password, days = 30, limit = 60) {
      if (accountMode) throw new Error('账户模式不可使用独立健康口令。');
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 12000);
      try {
        const resp = await fetch(healthConfig.supabaseUrl.replace(/\/$/, '') + '/rest/v1/rpc/health_read', {
          method: 'POST',
          signal: controller.signal,
          headers: {
            apikey: healthConfig.supabasePublishableKey,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            p_health_password: password,
            p_from: healthDateString(days),
            p_to: healthDateString(0),
            p_limit: limit,
          }),
        });
        const data = await resp.json().catch(() => null);
        if (controller.signal.aborted) throw new Error('请求超时，请重试。');
        if (!resp.ok) throw new Error(data?.message || '请求失败（HTTP ' + resp.status + '）');
        const payload = Array.isArray(data) ? data[0] : data;
        if (payload?.ok !== true) {
          const error = payload?.error;
          if (error === 'INVALID_ARGUMENTS') throw new Error('健康口令至少需要 24 位，或日期参数无效。');
          if (error === 'HEALTH_AUTH_FAILED') throw new Error('健康口令错误，或尝试次数过多已暂时锁定。');
          if (error === 'HEALTH_ACCESS_NOT_CONFIGURED') throw new Error('数据库尚未完成健康口令初始化。');
          throw new Error(error || '健康数据读取失败。');
        }
        return normalizeHealthPayload(data);
      } catch (error) {
        if (controller.signal.aborted) throw new Error('健康数据请求超时，请重试。');
        throw error;
      } finally {
        clearTimeout(timer);
      }
    }
    // Reads only the signed-in account's own data through the unified account session.
    async function readAccountHealth(owner) {
      let timer;
      try {
        const timeout = new Promise((_, reject) => {
          timer = setTimeout(() => reject(new Error('健康数据读取超时。')), 15000);
        });
        const payload = await Promise.race([
          timeout,
          window.EasyAccountAccess.readHealth({
            p_from: healthDateString(29), p_to: healthDateString(), p_limit: 500,
          }),
        ]);
        if (!payload?.ok || payload.owner_id?.toLowerCase() !== owner ||
            !Array.isArray(payload.body_measurements) || !Array.isArray(payload.daily_summaries)) {
          throw new Error('无法验证账户健康数据。');
        }
        return normalizeHealthPayload(payload);
      } finally {
        clearTimeout(timer);
      }
    }

    function syncAccountHealth() {
      const next = accountCurrent();
      const previous = activeAccount;
      if (previous?.owner === next?.owner && previous?.epoch === next?.epoch) return;
      activeAccount = next;
      healthEpoch++;
      healthOwner = next?.owner || '';
      healthLoading = false;
      healthLoaded = false;
      healthFeedback = '';
      lastRead = 0;
      if (!next && previous && window.EasyAccountAccess?.current()?.state !== 'switching') {
        try { localStorage.removeItem(accountCacheKey(previous.owner)); } catch {}
      }
      restoreHealthCache(accountCacheKey(healthOwner));
      restoreDraftScope();
      if (!next && healthMode === 'device') setMeasurementMode('manual');
      render();
      syncOverview(false);
      if (next) void refreshDeviceHealth();
    }

    function observeAccountHealth() {
      const access = window.EasyAccountAccess;
      if (access && access !== observedAccess) {
        observedAccess = access;
        access.onChange(syncAccountHealth);
      }
      syncAccountHealth();
    }

    function persistHealthCache() {
      try {
        const key = accountMode ? accountCacheKey(healthOwner) : scoped(healthKeys.cache);
        localStorage.setItem(key, JSON.stringify({...healthData, owner:healthOwner}));
        healthCacheAvailable = true;
        return true;
      } catch {
        healthCacheAvailable = false;
        return false;
      }
    }
    function setHealthText(id, value) {
      const target = get(id);
      if (target) target.textContent = value == null || value === '' ? '—' : String(value);
    }
    function renderDeviceHistory() {
      const list = get('device-history-list');
      if (!list) return;
      list.replaceChildren();
      if (healthData.body.length) {
        list.append(node('h4', 'measure-device-history-title', '体成分'));
        for (const record of healthData.body.slice(0, 10)) {
          const values = [
            record.weight == null ? null : '体重 ' + record.weight + ' kg',
            record.bodyFatPct == null ? null : '体脂 ' + record.bodyFatPct + '%',
            record.skeletalMuscle == null ? null : '骨骼肌 ' + record.skeletalMuscle + ' kg',
            record.muscleMass == null ? null : '肌肉量 ' + record.muscleMass + ' kg',
          ].filter(Boolean);
          list.append(node('div', 'measure-device-row', healthTimeLabel(record.measuredAt) + ' · ' + values.join(' · ')));
        }
      }
      if (healthData.daily.length) {
        list.append(node('h4', 'measure-device-history-title', '睡眠与心率'));
        for (const record of healthData.daily.slice(0, 7)) {
          const values = [
            '睡眠 ' + healthSleepText(record.sleepMin),
            '深睡 ' + (record.sleepDeepMin == null ? '—' : record.sleepDeepMin + ' 分钟'),
            '浅睡 ' + (record.sleepLightMin == null ? '—' : record.sleepLightMin + ' 分钟'),
            '评分 ' + (record.sleepScore == null ? '—' : record.sleepScore),
            '静息 ' + (record.restingHr == null ? '—' : record.restingHr + ' bpm'),
          ];
          list.append(node('div', 'measure-device-row', dateLabel(record.date) + ' · ' + values.join(' · ')));
        }
      }
      if (!healthData.body.length && !healthData.daily.length) {
        list.append(node('p', 'journal-empty', '暂无设备记录。手动记录不受影响。'));
      }
    }
    function drawHealthWeightTrend() {
      const canvas = get('device-weight-chart');
      if (!canvas || element.hidden || healthMode !== 'device') return;
      const records = healthData.body.filter(record => Number.isFinite(record.weight)).slice(0, 14).reverse();
      const empty = get('device-chart-empty');
      canvas.hidden = records.length < 2;
      empty.hidden = records.length >= 2;
      if (records.length < 2) return;
      const bounds = canvas.getBoundingClientRect();
      const width = Math.max(160, Math.round(bounds.width || canvas.parentElement?.clientWidth || 320));
      const height = 116;
      const ratio = Math.max(1, Math.min(3, window.devicePixelRatio || 1));
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      const context = canvas.getContext('2d');
      if (!context) return;
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      context.clearRect(0, 0, width, height);
      const rootStyle = getComputedStyle(document.documentElement);
      const canvasStyle = getComputedStyle(canvas);
      const accent = rootStyle.getPropertyValue('--accent-link').trim() || rootStyle.getPropertyValue('--accent').trim() || '#4773fb';
      const muted = rootStyle.getPropertyValue('--muted').trim() || '#626670';
      const grid = rootStyle.getPropertyValue('--line').trim() || '#dfe1e7';
      const values = records.map(record => record.weight);
      const minimum = Math.min(...values);
      const maximum = Math.max(...values);
      const span = maximum - minimum || 1;
      const left = 16, right = width - 16, top = 16, bottom = height - 18;
      context.strokeStyle = grid;
      context.lineWidth = 1;
      context.beginPath();
      for (let i = 0; i < 3; i++) {
        const y = top + (bottom - top) * i / 2;
        context.moveTo(left, y);
        context.lineTo(right, y);
      }
      context.stroke();
      const points = values.map((value, index) => ({
        x: left + (right - left) * index / Math.max(1, values.length - 1),
        y: bottom - ((value - minimum) / span) * (bottom - top),
      }));
      context.strokeStyle = accent;
      context.lineWidth = 2.2;
      context.lineCap = 'round';
      context.lineJoin = 'round';
      context.beginPath();
      points.forEach((point, index) => index ? context.lineTo(point.x, point.y) : context.moveTo(point.x, point.y));
      context.stroke();
      context.fillStyle = accent;
      for (const point of points) {
        context.beginPath();
        context.arc(point.x, point.y, 3, 0, Math.PI * 2);
        context.fill();
      }
      context.fillStyle = muted;
      context.font = canvasStyle.fontSize + ' ' + canvasStyle.fontFamily;
      context.textAlign = 'left';
      context.fillText(maximum.toFixed(1) + ' kg', left, 11);
      context.textAlign = 'right';
      context.fillText(minimum.toFixed(1) + ' kg', right, height - 2);
      if (!healthChartObserver && typeof ResizeObserver === 'function' && canvas.parentElement) {
        healthChartObserver = new ResizeObserver(() => drawHealthWeightTrend());
        healthChartObserver.observe(canvas.parentElement);
      }
      if (!healthThemeObserver && typeof MutationObserver === 'function') {
        healthThemeObserver = new MutationObserver(() => drawHealthWeightTrend());
        healthThemeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
      }
    }
    function renderDevice() {
      const unbound = get('device-unbound');
      const bound = get('device-bound');
      const allowed = authorized();
      const other = !accountMode && Boolean(healthOwner && healthOwner !== actor());
      if (unbound) {
        unbound.hidden = allowed || other || !canRecord();
        document.getElementById('easy-health-owner').textContent = other ? '已连接其他训练人。请切换至对应训练人管理。'
          : allowed ? '已连接 · ' + (person()?.name || '') : '连接后自动读取身体与睡眠数据。';
      }
      bound.hidden = !allowed;
      get('device-refresh').parentElement.hidden = !allowed;
      get('mode-manual').parentElement.hidden = !allowed;
      const disconnected = accountMode ? '登录后读取' : other ? '未连接当前训练人' : '未绑定';
      get('device-badge').textContent = !allowed ? disconnected : healthLoading ? '正在更新'
        : navigator.onLine === false ? (healthCacheAvailable ? '离线缓存' : '离线') : accountMode ? '当前账户' : '已绑定';
      get('device-refresh').disabled = healthLoading || (accountMode && navigator.onLine === false);
      get('device-feedback').textContent = other ? '' : healthFeedback;
      get('device-feedback').dataset.state = healthFeedback.includes('失败') || healthFeedback.includes('错误') ? 'error' : '';
      if (unbound) {
        get('device-form-feedback').textContent = other ? '' : healthFeedback;
        get('device-form-feedback').dataset.state = get('device-feedback').dataset.state;
      }
      if(!allowed){for(const id of ['weight','fat','skeletal','muscle','sleep-total','sleep-detail','sleep-score','resting','body-date','sleep-date','last-sync'])setHealthText('device-'+id,'—');get('device-history-list').replaceChildren();const canvas=get('device-weight-chart');canvas.getContext('2d')?.clearRect(0,0,canvas.width,canvas.height);return;}
      const body = healthData.body[0] || null;
      const sleep = healthData.daily.find(record => record.sleepMin != null && record.sleepMin > 0) || healthData.daily[0] || null;
      const resting = healthData.daily.find(record => record.restingHr != null) || sleep;
      setHealthText('device-weight', body?.weight);
      setHealthText('device-fat', body?.bodyFatPct);
      setHealthText('device-skeletal', body?.skeletalMuscle);
      setHealthText('device-muscle', body?.fatMass);
      setHealthText('device-body-date', body ? healthTimeLabel(body.measuredAt) : '暂无测量');
      setHealthText('device-sleep-total', sleep ? healthSleepText(sleep.sleepMin) : '—');
      setHealthText('device-sleep-detail', sleep ? '深睡 ' + (sleep.sleepDeepMin == null ? '—' : sleep.sleepDeepMin + ' 分钟') + ' · 浅睡 ' + (sleep.sleepLightMin == null ? '—' : sleep.sleepLightMin + ' 分钟') : '暂无睡眠记录');
      setHealthText('device-sleep-score', sleep?.sleepScore);
      setHealthText('device-resting', resting?.restingHr);
      setHealthText('device-sleep-date', sleep ? dateLabel(sleep.date) : '暂无记录');
      setHealthText('device-last-sync', healthData.lastSyncAt ? '云端同步 · ' + healthTimeLabel(healthData.lastSyncAt) : healthCacheAvailable ? '当前显示本机缓存' : '尚无设备记录');
      renderDeviceHistory();
      drawHealthWeightTrend();
    }
    async function refreshDeviceHealth() {
      if (!authorized() || healthLoading || (accountMode && navigator.onLine === false)) return;
      const session = activeAccount;
      const epoch=healthEpoch, owner=healthOwner, password=healthPassword;
      const isCurrent = () => epoch === healthEpoch && owner === healthOwner && authorized() &&
        (!accountMode || accountCurrent()?.epoch === session?.epoch);
      healthLoading = true;
      lastRead = Date.now();
      healthFeedback = accountMode ? '' : healthCacheAvailable ? '正在更新云端数据…' : '正在读取云端数据…';
      renderDevice();
      try {
        const next = accountMode ? await readAccountHealth(owner) : await callHealthRead(password, 30, 60);
        if (!isCurrent()) return;
        healthData=next;lastRead=Date.now();healthLoaded=true;
        healthFeedback = persistHealthCache()
          ? accountMode ? '' : '已刷新为云端最新数据。'
          : '数据已更新，但本机缓存写入失败。';
      } catch (error) {
        if (!isCurrent()) return;
        lastRead=Date.now();healthLoaded = true;
        const detail = accountMode ? '请稍后重试。' : error?.message || '请稍后重试。';
        healthFeedback = healthCacheAvailable
          ? '刷新失败，已保留上次缓存。' + detail
          : '读取失败，手动记录仍可继续使用。' + detail;
      } finally {
        if (epoch === healthEpoch) {
          healthLoading = false;
          if (accountMode && !isCurrent()) syncAccountHealth();
          else syncOverview(false);
        }
      }
    }
    function setMeasurementMode(next) {
      healthMode = next === 'device' && authorized() ? 'device' : 'manual';
      get('mode-manual').setAttribute('aria-pressed', String(healthMode === 'manual'));
      get('mode-device').setAttribute('aria-pressed', String(healthMode === 'device'));
      get('manual-panel').hidden = healthMode !== 'manual';
      get('device-panel').hidden = healthMode !== 'device';
      if (!accountMode) {
        try { localStorage.setItem(scoped(healthKeys.mode), healthMode); } catch {}
      }
      if (healthMode === 'device') {
        renderDevice();
        if(authorized()&&!healthLoaded&&!healthLoading)void refreshDeviceHealth();
      }
    }

    let currentProfile = '';
    let metric = 'weight';
    let baseline = null;
    let dirty = false;
    let deleteDay = '';
    let saving = false;
    const draftStorage=reg?.measureDrafts||'easy-pro-measure-drafts-v1';
    let draftDay='';
    const drafts=new Map();
    let activeDraftKey = null;
    function restoreDraftScope() {
      const nextKey = accountMode && !accountCurrent() ? null : scoped(draftStorage);
      if (activeDraftKey === nextKey) return;
      activeDraftKey = nextKey;
      drafts.clear();
      currentProfile = '';
      draftDay = '';
      date.value = '';
      syncInputsFromRecord(null);
      if (!nextKey) return;
      try {
        const rows = JSON.parse(localStorage.getItem(nextKey) || '[]');
        if (Array.isArray(rows)) for (const row of rows) {
          if (Array.isArray(row) && row.length === 2 && typeof row[0] === 'string' && row[1] && typeof row[1] === 'object') {
            drafts.set(row[0], row[1]);
          }
        }
      } catch {}
    }
    if (!accountMode) restoreDraftScope();
    const draftId=(id=currentProfile,day=draftDay)=>JSON.stringify([id,day]);
    function persistDrafts(){if(!activeDraftKey)return;try{localStorage.setItem(activeDraftKey,JSON.stringify([...drafts]));}catch{window.dispatchEvent(new Event('easy-storage-warning'));message('身体草稿暂存在当前页面，无法写入本机。',true);}}
    function clearDraft(id,day){if(drafts.delete(draftId(id,day)))persistDrafts();}
    function rememberDraft(){if(!currentProfile||!draftDay)return;drafts.set(draftId(),{baseline,values:Object.fromEntries([...fieldsById].map(([k,v])=>[k,v.value]))});persistDrafts();}

    function node(tag, className, text) {
      const item = document.createElement(tag);
      if (className) item.className = className;
      if (text !== undefined) item.textContent = text;
      return item;
    }

    function message(text, error = false) {
      get('feedback').textContent = text;
      get('feedback').dataset.state = error ? 'error' : 'success';
    }

    function read() {
      if (readAll) return readAll();
      const records = JSON.parse(localStorage.getItem(scoped(measureStorageKey)) ?? '[]');
      if (!Array.isArray(records)) throw new Error('身体数据无法读取。');
      return records;
    }

    function sameValues(first, second) {
      return fields.every(field => valueFor(first, field.key) === valueFor(second, field.key));
    }

    const metricStorage = reg?.measureMetric || 'easy-pro-measure-metric-v1';
    function readSavedMetric(id) {
      try {
        const m = JSON.parse(localStorage.getItem(scoped(metricStorage)) || '{}')[id];
        return fields.some(f => f.key === m) ? m : 'weight';
      } catch { return 'weight'; }
    }
    function writeSavedMetric(id, m) {
      try {
        const map = JSON.parse(localStorage.getItem(scoped(metricStorage)) || '{}') || {};
        map[id] = m;
        localStorage.setItem(scoped(metricStorage), JSON.stringify(map));
      } catch {}
    }
    function syncInputsFromRecord(record) {
      baseline = record;
      dirty = false;
      get('discard').hidden=true;
      for (const [key, input] of fieldsById) input.value = valueFor(baseline, key) ?? '';
      get('more').open = extraFields.some(f => valueFor(baseline, f.key) != null);
      get('save').textContent = baseline ? '保存修改' : '保存';
    }

    function selectDay(day) {
      draftDay=day;
      date.value = day;
      date.max = localDate();
      get('today').hidden = day === date.max;
      deleteDay = '';
      try {
        const match = read().find(item => item.profileId === currentProfile && item.day === day) ?? null;
        syncInputsFromRecord(match);
        const d=drafts.get(draftId());
        if(d&&d.values&&typeof d.values==='object'){
          baseline=d.baseline??null;dirty=true;get('discard').hidden=false;
          for(const [k,input] of fieldsById)if(typeof d.values[k]==='string')input.value=d.values[k];
          if (extraFields.some(f => typeof d.values[f.key] === 'string' && d.values[f.key] !== '')) get('more').open = true;
          message('已恢复未保存的身体数据。');
        }else message('');
      } catch {
        syncInputsFromRecord(null);
        message('当前浏览器的身体数据无法读取。', true);
      }
    }

    function updateRecords(records, profileId, day, values, expected) {
      const current = records.find(item => item.profileId === profileId && item.day === day) ?? null;
      if (!sameValues(current, expected)) throw new Error('当天记录已在其他设备或标签页更改，请重新选择日期后再保存。');
      const remaining = records.filter(item => item !== current);
      if (values) remaining.push({ ...values, profileId, day });
      localStorage.setItem(scoped(measureStorageKey), JSON.stringify(remaining));
    }

    async function write(day, values, expected) {
      if (saving || !currentProfile || !canRecord()) return;
      const profileId = currentProfile;
      const epoch = healthEpoch;
      saving = true;
      get('save').disabled = true;
      try {
        if (writeEntry) {
          const ok = await writeEntry(profileId, day, values, expected);
          if (!ok) return;
        } else {
          const update = () => {
            if ((accountMode && epoch !== healthEpoch) || person()?.id !== profileId || !canRecord()) throw new Error('训练人已切换，请核对后重试。');
            updateRecords(read(), profileId, day, values, expected);
          };
          if (navigator.locks?.request) await navigator.locks.request(measureStorageKey, update);
          else update();
        }
        if (accountMode && epoch !== healthEpoch) return;
        if(values)clearDraft(profileId,day);
        if (currentProfile === profileId && draftDay===day) {
          selectDay(day);
          render();
          message(values ? '已保存' : '已删除');
        }
      } catch (error) {
        if (!accountMode || epoch === healthEpoch) message(error instanceof DOMException ? '保存失败，请检查浏览器存储设置。' : error.message, true);
      } finally {
        saving = false;
        get('save').disabled = !canRecord();
      }
    }

    function profileRecords() {
      return read().filter(item => item.profileId === currentProfile)
        .sort((first, second) => second.day.localeCompare(first.day));
    }

    function render() {
      if (element.hidden) return;
      const profile = person();
      const profileId = profile?.id ?? '';
      if (profileId !== currentProfile || !date.value) {
        currentProfile = profileId;
        metric = readSavedMetric(profileId);
        selectDay(localDate());
      } else if (!dirty) {
        const latestMatch = read().find(item => item.profileId === currentProfile && item.day === date.value) ?? null;
        if (!sameValues(latestMatch, baseline)) syncInputsFromRecord(latestMatch);
      }
      get('person').textContent = profile?.name ?? '请先选择训练人';
      if(healthMode==='device'&&!authorized())setMeasurementMode('manual');
      renderDevice();
      form.hidden = !canRecord();
      date.max = localDate();
      let records = [];
      try {
        records = profileRecords();
      } catch {
        message('无法读取身体数据记录。', true);
      }
      get('export').disabled = !records.length;
      const plot = get('chart');
      plot.replaceChildren();
      const activeField = fields.find(field => field.key === metric) ?? fields[0];
      const readings = records.filter(item => item[activeField.key] != null).slice().reverse();
      const latest = readings.at(-1);
      get('history').hidden=!records.length;const start=get('start');start.hidden=Boolean(records.length)||!canRecord();start.replaceChildren();if(!start.hidden)start.append(window.EasyPresentation.state(node,{kind:'first',title:'记录此刻',detail:'从今天开始，观察自己的变化。'}));
      get('metric-select').value = activeField.key;
      if (latest) {
        const previous = readings.at(-2);
        const change = previous ? Number((latest[activeField.key] - previous[activeField.key]).toFixed(1)) : null;
        const difference = change === null ? '首次记录' : `较上次 ${change > 0 ? '+' : ''}${change} ${activeField.unit}`;
        plot.append(
          node('p', 'journal-trend-summary', `${activeField.label} ${latest[activeField.key]} ${activeField.unit} · ${difference}`),
          node('p', 'journal-history-meta', `最近测量 · ${dateLabel(latest.day)}`),
          ...(readings.length>1?[drawChart(readings, { unit: activeField.unit, value: item => item[activeField.key], connectMissing: false })]:[]),
        );
      } else {
        plot.append(node('p', 'journal-empty', `暂无${activeField.label}记录。`));
      }

      const list = get('list');
      list.replaceChildren();
      // Empty history is hidden; the existing measurement form is the sole entry.
      for (const record of records) {
        const row = node('details', 'measure-row');row.open=deleteDay===record.day;
        row.append(node('summary', 'measure-row-title', dateLabel(record.day)));
        const values = fields.filter(field => record[field.key] != null)
          .map(field => `${field.label} ${record[field.key]} ${field.unit}`);
        row.append(node('span', 'journal-history-meta', values.join(' · ')));
        if (canRecord()) {
          const actions = node('div', 'journal-actions');
          const makeButton = (text, action) => {
            const button = node('button', 'journal-quiet', text);
            button.type = 'button';
            button.dataset.action = action;
            button.dataset.day = record.day;
            return button;
          };
          actions.append(makeButton('编辑', 'edit'));
          if (deleteDay === record.day) actions.append(makeButton('取消', 'cancel'), makeButton('确认删除', 'confirm'));
          else actions.append(makeButton('删除', 'delete'));
          row.append(actions);
        }
        list.append(row);
      }
    }

    form.addEventListener('input', event => {
      if (fieldsById.has(event.target.id?.replace('measure-', ''))){dirty=true;get('discard').hidden=false;rememberDraft();}
    });
    date.addEventListener('change', () => {
      if (date.value && date.value <= localDate()) selectDay(date.value);
      render();
    });
    get('discard').addEventListener('click',async()=>{const id=currentProfile,day=draftDay,key=draftId(),before=JSON.stringify(drafts.get(key));if(!dirty||!await window.EasyInteraction.confirm('放弃当前未保存的身体数据？'))return;if(currentProfile!==id||draftDay!==day||JSON.stringify(drafts.get(key))!==before)return;clearDraft(id,day);selectDay(day);render();});
    get('today').addEventListener('click', () => {
      selectDay(localDate());
      render();
    });
    form.addEventListener('submit', event => {
      event.preventDefault();
      if (!date.value || date.value > localDate()) return;
      const values = {};
      for (const field of fields) {
        const input = fieldsById.get(field.key);
        const text = input.value.trim();
        if (!text) {
          values[field.key] = null;
          continue;
        }
        const parsed = Number(text);
        if (!Number.isFinite(parsed) || parsed < field.min || parsed > field.max) {
          return message(`${field.label}范围应在 ${field.min}～${field.max} ${field.unit} 之间。`, true);
        }
        values[field.key] = Math.round(parsed * 10) / 10;
      }
      if (fields.every(field => values[field.key] === null)) return message('请至少填写一项身体数据。', true);
      void write(date.value, values, baseline);
    });
    get('metric-select').addEventListener('change', event => {
      metric = event.target.value;
      if (currentProfile) writeSavedMetric(currentProfile, metric);
      render();
    });
    GymCatalog.attachSwipe?.(get('chart'), {
      canHorizontal(dx) {
        const idx = fields.findIndex(field => field.key === metric);
        return (dx < 0 && idx < fields.length - 1) || (dx > 0 && idx > 0);
      },
      onHorizontal(delta) {
        const idx = fields.findIndex(field => field.key === metric);
        const next = fields[idx + delta]?.key;
        if (!next) return;
        metric = next;
        if (currentProfile) writeSavedMetric(currentProfile, metric);
        render();
        GymCatalog.animateSlide?.(get('chart'), delta);
      },
    });
    get('list').addEventListener('click', event => {
      const button = event.target.closest('[data-action]');
      if (!button || !canRecord()) return;
      const { action, day } = button.dataset;
      if (action === 'edit') {
        selectDay(day);
        window.EasyViewport.focus(date);
      } else if (action === 'confirm') {
        try {
          const record = profileRecords().find(item => item.day === day);
          if (record) void write(day, null, record);
        } catch {
          message('无法读取身体数据记录，请重试。', true);
        }
      } else {
        deleteDay = action === 'delete' ? day : '';
        render();
      }
    });
    get('export').addEventListener('click', () => {
      try {
        const rows = [['日期', ...fields.map(field => `${field.label}（${field.unit}）`)]];
        for (const item of profileRecords()) rows.push([item.day, ...fields.map(field => item[field.key] ?? '')]);
        const content = '\uFEFF' + rows.map(row => row.join(',')).join('\r\n');
        const url = URL.createObjectURL(new Blob([content], { type: 'text/csv;charset=utf-8' }));
        const link = node('a');
        link.href = url;
        link.download = '身体数据记录.csv';
        element.append(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      } catch {
        message('无法导出身体数据记录。', true);
      }
    });
    window.addEventListener('storage', event => {
      if (event.key === storageKey && !element.hidden) render();
    });

    get('mode-manual').addEventListener('click', () => setMeasurementMode('manual'));
    get('mode-device').addEventListener('click', () => setMeasurementMode('device'));
    get('device-bind-form')?.addEventListener('submit', async event => {
      event.preventDefault();
      const input = get('device-code');
      const button = get('device-bind');
      const password=input.value.trim(),owner=actor(),epoch=healthEpoch;
      if(!owner||!canRecord()||(healthOwner&&healthOwner!==owner))return;
      if (password.length < 24) {
        healthFeedback = '健康口令至少需要 24 位。';
        renderDevice();
        return;
      }
      button.disabled = true;
      button.textContent = '验证中…';
      healthFeedback = '正在验证独立健康口令…';
      renderDevice();
      try {
        const latest = await callHealthRead(password, 30, 60);
        if(epoch!==healthEpoch||actor()!==owner||!canRecord())return;
        if (healthConfig.persistCode) {
          try {localStorage.setItem(scoped(healthKeys.owner),owner);localStorage.setItem(scoped(healthKeys.syncCode), password);}
          catch { throw new Error('验证成功，但本机无法保存口令。请检查浏览器存储权限后重试。'); }
        }
        healthOwner=owner;healthEpoch++;healthPassword=password;
        healthData=latest;lastRead=Date.now();
        healthLoaded = true;
        healthFeedback = persistHealthCache() ? '已绑定并读取最新设备数据。' : '已绑定并读取数据，但本机缓存写入失败。';
        input.value = '';
        setMeasurementMode('device');syncOverview(false);
      } catch (error) {
        healthFeedback = error?.message || '口令验证失败，请重试。';
        renderDevice();
      } finally {
        button.disabled = false;
        button.textContent = '验证并绑定';
      }
    });
    get('device-refresh').addEventListener('click', () => { void refreshDeviceHealth(); });
    get('device-unbind')?.addEventListener('click', async () => {
      if(!authorized())return;const owner=healthOwner;
      if(window.EasyInteraction?.confirm&&!await window.EasyInteraction.confirm('解绑小米健康并清除本机保存的口令与设备缓存？'))return;
      if(!authorized()||owner!==healthOwner)return;
      healthEpoch++;healthOwner='';healthPassword='';lastRead=0;
      healthData = { body: [], daily: [], lastSyncAt: null };
      healthCacheAvailable = false;
      healthLoaded = false;
      let cleared = true;
      try {
        localStorage.removeItem(scoped(healthKeys.syncCode));
        localStorage.removeItem(scoped(healthKeys.owner));
        localStorage.removeItem(scoped(healthKeys.cache));
        cleared = localStorage.getItem(scoped(healthKeys.syncCode)) === null && localStorage.getItem(scoped(healthKeys.cache)) === null;
      } catch { cleared = false; }
      healthFeedback = cleared ? '已解绑，口令与本机设备缓存已清除。' : '当前页面已锁定，但本机存储清理未能确认。';
      setMeasurementMode('manual');renderDevice();syncOverview(false);
    });
    window.addEventListener('online', () => {
      if(authorized())void refreshDeviceHealth();
    });
    if (accountMode) window.addEventListener('offline', () => syncOverview(false));
    window.addEventListener('storage', event => {
      if (accountMode) {
        if (authorized() && (event.key === accountCacheKey(healthOwner) || event.key === null)) {
          restoreHealthCache(accountCacheKey(healthOwner));
          syncOverview(false);
        }
        return;
      }
      if(event.key===healthKeys.syncCode||event.key===healthKeys.cache||event.key===healthKeys.owner||event.key===null){
        healthEpoch++;
        restoreLegacyHealth();
        healthLoading = false;
        healthLoaded = false;
        lastRead = 0;
        syncOverview();
      }
    });
    function drawOverviewTrend(useManual,allowed){
      const canvas=document.getElementById('ep-body-trend');if(!canvas)return;let points=[];
      try{const rows=useManual?read().filter(x=>x.profileId===actor()).map(x=>({date:x.day,weight:x.weight})):allowed?healthData.body.map(x=>({date:x.measuredAt,weight:x.weight})):[];const cutoff=Date.now()-31*86400000;points=rows.map(x=>({t:Date.parse(x.date),w:x.weight})).filter(x=>Number.isFinite(x.t)&&x.t>=cutoff&&Number.isFinite(x.w)).sort((a,b)=>a.t-b.t).slice(-30);}catch{}
      const ctx=canvas.getContext('2d');canvas.hidden=points.length<2;if(!ctx)return;ctx.clearRect(0,0,canvas.width,canvas.height);if(canvas.hidden||!canvas.getClientRects().length)return;
      const width=Math.max(120,canvas.clientWidth),height=52,ratio=Math.min(3,window.devicePixelRatio||1);canvas.width=Math.round(width*ratio);canvas.height=Math.round(height*ratio);ctx.setTransform(ratio,0,0,ratio,0,0);
      const lo=Math.min(...points.map(x=>x.w)),hi=Math.max(...points.map(x=>x.w)),span=Math.max(1,hi-lo),start=points[0].t,end=points.at(-1).t;ctx.strokeStyle=getComputedStyle(document.documentElement).getPropertyValue('--accent-link').trim();ctx.lineWidth=1.8;ctx.lineCap='round';ctx.lineJoin='round';ctx.beginPath();points.forEach((p,i)=>{const x=4+(width-8)*(end===start?i/Math.max(1,points.length-1):(p.t-start)/(end-start)),y=height/2+(hi+lo-2*p.w)/2/span*(height-12);if(i)ctx.lineTo(x,y);else ctx.moveTo(x,y);});ctx.stroke();
    }
    function syncOverview(refresh=true){
      const bodyBox=document.getElementById('ep-body-metrics'),sleepBox=document.getElementById('ep-recovery-metrics'),source=document.getElementById('ep-body-source');if(!bodyBox||!sleepBox)return;
      const allowed=authorized(),device=allowed?healthData.body[0]:null;
      let manual=null;try{manual=actor()?read().filter(x=>x.profileId===actor()&&(x.weight!=null||x.bodyFat!=null||x.skeletalMuscle!=null)).sort((a,b)=>b.day.localeCompare(a.day))[0]:null;}catch{}
      const manualNewer=manual&&(!device||manual.day>String(device.measuredAt).slice(0,10)),body=manualNewer?manual:device;
      bodyBox.replaceChildren();sleepBox.replaceChildren();
      const metric=(box,label,value,unit)=>{if(value==null)return;const item=node('div','ep-data-metric');item.append(node('span','journal-history-meta',label),node('strong',null,String(value)+(unit?' '+unit:'')));box.append(item);};
      if(body){metric(bodyBox,'体重',body.weight,'kg');metric(bodyBox,'体脂率',manualNewer?body.bodyFat:body.bodyFatPct,'%');metric(bodyBox,'骨骼肌',body.skeletalMuscle,'kg');if(!manualNewer)metric(bodyBox,'脂肪量',body.fatMass,'kg');}
      drawOverviewTrend(manualNewer,allowed);
      source.textContent=body?(manualNewer?'手动记录 · '+dateLabel(body.day):'小米体脂秤 · '+healthTimeLabel(body.measuredAt)+(navigator.onLine===false?' · 离线缓存':healthFeedback.includes('失败')?' · 上次缓存':'')):'暂无身体记录';
      const sleep=allowed?healthData.daily.find(x=>x.sleepMin>0):null,heart=allowed?healthData.daily.find(x=>x.restingHr!=null):null;
      if(sleep)metric(sleepBox,'睡眠 · '+dateLabel(sleep.date),healthSleepText(sleep.sleepMin),'');if(heart)metric(sleepBox,'静息心率 · '+dateLabel(heart.date),heart.restingHr,'bpm');
      if (!sleep && !heart) {
        if (accountMode) sleepBox.append(node('p', 'journal-history-meta', allowed ? '暂无设备恢复记录' : '登录后查看设备数据'));
        else {
          const hint=node('button','journal-quiet',allowed?'暂无设备恢复记录':'连接小米健康');
          hint.type='button';hint.disabled=allowed;hint.addEventListener('click',()=>{document.getElementById('easy-open-settings').click();window.EasyViewport.reveal(healthSettings,document.getElementById('easy-settings-scroll'),'start');});
          sleepBox.append(hint);
        }
      }
      renderDevice();if(refresh&&allowed&&Date.now()-lastRead>300000&&!healthLoading)void refreshDeviceHealth();
    }
    document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')syncOverview();});
    if (accountMode) {
      // Journal can mount before the deferred account entry publishes its interface.
      window.EasyAccountScope.onChange(() => queueMicrotask(observeAccountHealth));
      document.addEventListener('DOMContentLoaded', observeAccountHealth, { once: true });
      observeAccountHealth();
    }
    setMeasurementMode(authorized()?'device':'manual');
    return {syncOverview,openPreferred:()=>setMeasurementMode(authorized()?'device':'manual'),render, setDay: selectDay, captureDate:()=>draftDay, hasDrafts: () => dirty || saving || Boolean(deleteDay) };
  }

  window.GymMeasurements = { mount, fields };
})();
