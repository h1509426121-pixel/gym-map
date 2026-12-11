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
    const coreFields = fields.filter(field => field.group === 'body');
    const extraFields = fields.filter(field => field.group === 'girth');
    const fieldHtml = field => `
      <div class="journal-field">
        <label for="measure-${field.key}">${field.label}（${field.unit}）</label>
        <input id="measure-${field.key}" type="number" min="${field.min}" max="${field.max}" step="0.1" inputmode="decimal" placeholder="—">
      </div>`;

    element.innerHTML = `
      <button type="button" class="journal-quiet" id="measure-back-data">返回数据</button><div class="measure-mode-switch" role="group" aria-label="身体数据记录方式">
        <button class="journal-quiet" id="measure-mode-manual" type="button" aria-pressed="true">手动补录</button>
        <button class="journal-quiet" id="measure-mode-device" type="button" aria-pressed="false">设备数据</button>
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
      <section class="journal-card measure-device-card" id="measure-device-panel">
        <div class="journal-card-head">
          <div>
            <h3>小米健康</h3>
            <p class="journal-history-meta" id="easy-health-owner"></p>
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
              <div class="measure-device-metric"><span>骨骼肌量</span><div><strong id="measure-device-skeletal">—</strong><small>kg</small></div></div>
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
    get('back-data').addEventListener('click',()=>window.GymJournal?.openPane?.('history'));
    const form = get('form');
    const date = get('date');
    const quick = get('quick');
    const entry = form.closest('.measure-entry');
    const entryHead = entry.querySelector('.journal-card-head');
    const entrySlot = document.createComment('measurement entry');
    entry.before(entrySlot);
    const quickButton = document.getElementById('ep-body-record');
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
    let healthMode = 'manual';
    let healthPassword = '', healthOwner = '', healthEpoch = 0, lastRead = 0;
    const actor = () => person()?.id || '';
    const authorized = () => Boolean(healthPassword && healthOwner && healthOwner === actor() && canRecord());
    // Unified account mode. The entry may mount after this module, so it is resolved
    // on every use instead of being captured once.
    const accountAccess = () => window.EasyAccountAccess ?? null;
    const accountMode = () => Boolean(window.EasyAccountScope) && Boolean(accountAccess());
    const accountCurrent = () => { const access = accountAccess(); try { return access ? access.current() : null; } catch { return null; } };
    const accountCacheKey = owner => 'easypro_health_cloud_cache_v1:' + owner;
    let healthData = { body: [], daily: [], lastSyncAt: null };
    let healthCacheAvailable = false;
    let healthLoading = false;
    let healthLoaded = false;
    let healthFeedback = '';
    let healthChartObserver = null;
    let healthThemeObserver = null;
    try {
      if (localStorage.getItem(scoped(healthKeys.mode)) === 'device') healthMode = 'device';
      healthOwner = localStorage.getItem(scoped(healthKeys.owner)) || '';
      if (healthConfig.persistCode && healthOwner) healthPassword = localStorage.getItem(scoped(healthKeys.syncCode)) || '';
      const cached = JSON.parse(localStorage.getItem(scoped(healthKeys.cache)) || 'null');
      if (healthOwner && cached?.owner === healthOwner && Array.isArray(cached.body) && Array.isArray(cached.daily)) {
        healthData = {
          body: cached.body,
          daily: cached.daily,
          lastSyncAt: cached.lastSyncAt || null,
        };
        healthCacheAvailable = true;
      }
    } catch {}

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
        if (data?.ok !== true && payload?.ok !== true) {
          const err = payload?.error || data?.error;
          if (err === 'INVALID_ARGUMENTS') throw new Error('健康口令至少需要 24 位，或日期参数无效。');
          if (err === 'HEALTH_AUTH_FAILED') throw new Error('健康口令错误，或尝试次数过多已暂时锁定。');
          if (err === 'HEALTH_ACCESS_NOT_CONFIGURED') throw new Error('数据库尚未完成健康口令初始化。');
          throw new Error(err || '健康数据读取失败。');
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
    async function readAccountHealth(days = 30, limit = 500) {
      const access = accountAccess();
      const start = accountCurrent();
      if (!access || !start?.owner || start.state !== 'authenticated') return null;
      const to = localDate(), from = localDate(new Date(Date.now() - (days - 1) * 86400000));
      const payload = await access.readHealth({ p_from: from, p_to: to, p_limit: limit });
      const now = accountCurrent();
      // A response for another owner, or produced before an account change, is refused.
      if (!payload?.ok || payload.owner_id !== start.owner) return null;
      if (!now || now.owner !== start.owner || now.epoch !== start.epoch) return null;
      const normalized = normalizeHealthPayload([payload]);
      healthOwner = start.owner;
      healthData = normalized;
      healthCacheAvailable = true;
      try { localStorage.setItem(accountCacheKey(start.owner), JSON.stringify({ ...normalized, owner: start.owner })); }
      catch { healthCacheAvailable = false; }
      return normalized;
    }

    function clearAccountHealth() {
      healthData = { body: [], daily: [], lastSyncAt: null };
      healthOwner = '';
      healthCacheAvailable = false;
      healthLoading = false;
    }

    function persistHealthCache() {
      try {
        localStorage.setItem(scoped(healthKeys.cache), JSON.stringify({...healthData, owner:healthOwner}));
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
      const allowed=authorized(),other=Boolean(healthOwner&&healthOwner!==actor());
      unbound.hidden=allowed||other||!canRecord();bound.hidden=!allowed;get('device-refresh').parentElement.hidden=!allowed;get('mode-manual').parentElement.hidden=!allowed;
      get('device-panel').hidden=allowed&&healthMode!=='device';
      document.getElementById('easy-health-owner').textContent=other?'已连接其他训练人。请切换至对应训练人管理。':allowed?'已连接 · '+(person()?.name||''):'连接后自动读取身体与睡眠数据。';
      get('device-badge').textContent = !allowed ? (other ? '未连接当前训练人' : '未绑定') : healthLoading ? '正在更新' : navigator.onLine === false ? (healthCacheAvailable ? '离线缓存' : '离线') : '已绑定';
      get('device-refresh').disabled = healthLoading;
      get('device-feedback').textContent = other ? '' : healthFeedback;
      get('device-form-feedback').textContent = other ? '' : healthFeedback;
      get('device-feedback').dataset.state = healthFeedback.includes('失败') || healthFeedback.includes('错误') ? 'error' : '';
      get('device-form-feedback').dataset.state = healthFeedback.includes('失败') || healthFeedback.includes('错误') ? 'error' : '';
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
      if (accountMode()) {
        const start = accountCurrent();
        if (!start?.owner || start.state !== 'authenticated') { clearAccountHealth(); renderDevice(); return; }
        if (healthLoading) return;
        healthLoading = true;
        try {
          const next = await readAccountHealth();
          const now = accountCurrent();
          // A stale request must not touch the new account's loading state or data.
          if (next && now && now.owner === start.owner && now.epoch === start.epoch) {
            healthFeedback = '已刷新为云端最新数据。';
          } else if (!next) {
            healthFeedback = '暂时无法刷新，显示上次数据。';
          }
        } catch { healthFeedback = '暂时无法刷新，显示上次数据。'; }
        finally {
          const now = accountCurrent();
          if (!now || (now.owner === start.owner && now.epoch === start.epoch)) healthLoading = false;
        }
        renderDevice();
        return;
      }
      if (!authorized() || healthLoading) return;
      const epoch=healthEpoch, owner=healthOwner, password=healthPassword;
      healthLoading = true;
      healthFeedback = healthCacheAvailable ? '正在更新云端数据…' : '正在读取云端数据…';
      renderDevice();
      try {
        const next=await callHealthRead(password,30,60);
        if(epoch!==healthEpoch||owner!==healthOwner||!authorized())return;
        healthData=next;lastRead=Date.now();healthLoaded=true;
        healthFeedback = persistHealthCache() ? '已刷新为云端最新数据。' : '数据已更新，但本机缓存写入失败。';
      } catch (error) {
        if(epoch!==healthEpoch||owner!==healthOwner||!authorized())return;
        lastRead=Date.now();healthLoaded = true;
        healthFeedback = healthCacheAvailable
          ? '刷新失败，已保留上次缓存。' + (error?.message || '请稍后重试。')
          : '读取失败，手动记录仍可继续使用。' + (error?.message || '请稍后重试。');
      } finally {
        healthLoading = false;
        renderDevice();syncOverview(false);
      }
    }
    function setMeasurementMode(next) {
      healthMode = next === 'device' && authorized() ? 'device' : 'manual';
      get('mode-manual').setAttribute('aria-pressed', String(healthMode === 'manual'));
      get('mode-device').setAttribute('aria-pressed', String(healthMode === 'device'));
      get('manual-panel').hidden = healthMode !== 'manual';
      get('device-panel').hidden = authorized() && healthMode !== 'device';
      try { localStorage.setItem(scoped(healthKeys.mode), healthMode); } catch {}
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
    let draftDay='', draftKey, quickOwner;
    let drafts=new Map();
    function loadDraftScope() {
      const key=scoped(draftStorage);
      if (key===draftKey) return;
      draftKey=key;
      currentProfile='';
      drafts=new Map();
      try { drafts=window.GymRecordCore.readDraftRows(JSON.parse(localStorage.getItem(key)||'[]')); } catch {}
    }
    const draftId=(id=currentProfile,day=draftDay)=>JSON.stringify([id,day]);
    function persistDrafts(){try{localStorage.setItem(scoped(draftStorage),JSON.stringify([...drafts]));}catch{window.dispatchEvent(new Event('easy-storage-warning'));message('身体草稿暂存在当前页面，无法写入本机。',true);}}
    function clearDraft(id,day){if(drafts.delete(draftId(id,day)))persistDrafts();}
    function rememberDraft(){if(!currentProfile||!draftDay)return;drafts.set(draftId(),{baseline,values:Object.fromEntries([...fieldsById].map(([k,v])=>[k,v.value]))});persistDrafts();}
    function closeQuick() {
      if (quick.open) quick.close();
      entrySlot.after(entry);
      entryHead.hidden=false;
      quickOwner=null;
    }
    quick.requestCloseSafely=()=>{if(!saving)closeQuick();};
    quick.addEventListener('cancel',event=>{event.preventDefault();quick.requestCloseSafely();});
    quick.addEventListener('close',()=>{if(!quick.open)closeQuick();});
    get('quick-close').addEventListener('click',quick.requestCloseSafely);
    function openQuick() {
      if (quick.open || saving || !canRecord()) return;
      loadDraftScope();
      const profile=person();
      currentProfile=profile.id;
      metric=readSavedMetric(profile.id);
      selectDay(localDate());
      quickOwner={profile:profile.id,epoch:window.EasyAccountScope?.epoch};
      get('quick-person').textContent=profile.name;
      entryHead.hidden=true;
      get('start').hidden=true;
      form.hidden=false;
      quick.append(entry);
      quick.showModal();
      window.EasyViewport.schedule();
    }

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
      const epoch=window.EasyAccountScope?.epoch;
      const stillCurrent=()=>person()?.id===profileId&&window.EasyAccountScope?.epoch===epoch;
      const startedQuick=quickOwner;
      saving = true;
      get('save').disabled = true;
      try {
        if (writeEntry) {
          const ok = await writeEntry(profileId, day, values, expected);
          if (!ok) return;
        } else {
          const update = () => {
            if (!stillCurrent() || !canRecord()) throw new Error('训练人已切换，请核对后重试。');
            updateRecords(read(), profileId, day, values, expected);
          };
          if (navigator.locks?.request) await navigator.locks.request(measureStorageKey, update);
          else update();
        }
        if (!stillCurrent()) return;
        if(values)clearDraft(profileId,day);
        if (currentProfile === profileId && draftDay===day) {
          selectDay(day);
          render();
          if (startedQuick && startedQuick===quickOwner) {
            closeQuick();
            syncOverview(false);
          } else message(values ? '已保存' : '已删除');
        }
      } catch (error) {
        if (stillCurrent()) message(error instanceof DOMException ? '保存失败，请检查浏览器存储设置。' : error.message, true);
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
      loadDraftScope();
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
      get('history').hidden=!records.length;const start=get('start');start.hidden=Boolean(records.length)||!canRecord();start.replaceChildren();if(!start.hidden)start.append(window.EasyPresentation.state(node,{kind:'first',title:'记录此刻'}));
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
          values[field.key] = valueFor(baseline,field.key);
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
    get('device-bind-form').addEventListener('submit', async event => {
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
    get('device-unbind').addEventListener('click', async () => {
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
    window.addEventListener('storage', event => {
      if(event.key===healthKeys.syncCode||event.key===healthKeys.cache||event.key===healthKeys.owner||event.key===null){
        try {
          healthEpoch++;healthOwner=localStorage.getItem(scoped(healthKeys.owner))||'';
          healthPassword=healthConfig.persistCode&&healthOwner?localStorage.getItem(scoped(healthKeys.syncCode))||'':'';
          const cached = JSON.parse(localStorage.getItem(scoped(healthKeys.cache)) || 'null');
          if(healthOwner&&cached?.owner===healthOwner&&Array.isArray(cached.body)&&Array.isArray(cached.daily)){
            healthData = { body: cached.body, daily: cached.daily, lastSyncAt: cached.lastSyncAt || null };
            healthCacheAvailable = true;
          } else {
            healthData = { body: [], daily: [], lastSyncAt: null };
            healthCacheAvailable = false;
          }
          healthLoaded=false;lastRead=0;
          renderDevice();syncOverview();
        } catch {}
      }
    });
    function drawOverviewTrend(rows,source){
      const canvas=document.getElementById('ep-body-trend');if(!canvas)return;
      const cutoff=Date.now()-31*86400000;
      const points=rows.map(row=>({t:Date.parse(source==='manual'?row.day:row.measuredAt),w:GymRecordCore.bodyMetricValue(row.weight)}))
        .filter(point=>point.t>=cutoff&&point.w!==null).sort((a,b)=>a.t-b.t).slice(-30);
      const ctx=canvas.getContext('2d');canvas.hidden=points.length<2;if(!ctx)return;ctx.clearRect(0,0,canvas.width,canvas.height);if(canvas.hidden||!canvas.getClientRects().length)return;
      const width=Math.max(120,canvas.clientWidth),height=52,ratio=Math.min(3,window.devicePixelRatio||1);canvas.width=Math.round(width*ratio);canvas.height=Math.round(height*ratio);ctx.setTransform(ratio,0,0,ratio,0,0);
      const lo=Math.min(...points.map(x=>x.w)),hi=Math.max(...points.map(x=>x.w)),span=Math.max(1,hi-lo),start=points[0].t,end=points.at(-1).t;ctx.strokeStyle=getComputedStyle(document.documentElement).getPropertyValue('--accent-link').trim();ctx.lineWidth=1.8;ctx.lineCap='round';ctx.lineJoin='round';ctx.beginPath();points.forEach((p,i)=>{const x=4+(width-8)*(end===start?i/Math.max(1,points.length-1):(p.t-start)/(end-start)),y=height/2+(hi+lo-2*p.w)/2/span*(height-12);if(i)ctx.lineTo(x,y);else ctx.moveTo(x,y);});ctx.stroke();
    }
    function syncOverview(refresh=true){
      loadDraftScope();
      if(quickOwner&&(quickOwner.profile!==person()?.id||quickOwner.epoch!==window.EasyAccountScope?.epoch||!canRecord()))closeQuick();
      quickButton.hidden=!canRecord();
      const bodyBox=document.getElementById('ep-body-metrics'),sleepBox=document.getElementById('ep-body-health-metrics'),source=document.getElementById('ep-body-source');if(!bodyBox||!sleepBox)return;
      const allowed=authorized(),profileId=actor(),device=allowed?healthData.body:[];
      let manual=[];
      try{if(profileId)manual=read().filter(row=>row.profileId===profileId&&GymRecordCore.validDate(row.day));}catch{}
      const latest=GymRecordCore.latestBodyMetrics(manual,device,profileId,localDate);
      bodyBox.replaceChildren();sleepBox.replaceChildren();
      const metric=(box,label,value,detail)=>{
        const item=node('div','ep-data-metric');
        item.append(node('span','journal-history-meta',label),node('strong',null,value));
        if(detail)item.append(node('small','journal-history-meta',detail));
        box.append(item);
      };
      const bodyFields=[...fields,{key:'muscleMass',label:'肌肉量',unit:'kg'},{key:'fatMass',label:'脂肪量',unit:'kg'}];
      for(const {key,label,unit,group} of bodyFields){
        const hit=latest[key];
        if(!hit&&group!=='body')continue;
        const detail=hit?.source==='device'?'小米体脂秤 · '+healthTimeLabel(hit.measuredAt):
          hit?'手动记录 · '+dateLabel(hit.day):'';
        metric(bodyBox,label,hit?window.EasyPresentation.quantity(hit.value,unit):'未记录',detail);
      }
      const weightSource=latest.weight?.source;
      drawOverviewTrend(weightSource==='manual'?manual:weightSource==='device'?device:[],weightSource);
      const sleep=allowed?healthData.daily.find(x=>x.sleepMin>0):null,heart=allowed?healthData.daily.find(x=>x.restingHr!=null):null;
      const showDevice=sleep||heart||Object.values(latest).some(hit=>hit.source==='device');
      source.textContent=showDevice?[
        navigator.onLine===false?'离线缓存':healthFeedback.includes('失败')?'上次缓存':'',
        healthData.lastSyncAt?'更新 '+healthTimeLabel(healthData.lastSyncAt):'',
      ].filter(Boolean).join(' · '):'';
      source.hidden=!source.textContent;
      if(sleep)metric(sleepBox,'睡眠 · '+dateLabel(sleep.date),healthSleepText(sleep.sleepMin));
      if(heart)metric(sleepBox,'静息心率 · '+dateLabel(heart.date),window.EasyPresentation.quantity(heart.restingHr,'bpm'));
      sleepBox.hidden=!sleep&&!heart;
      renderDevice();if(refresh&&allowed&&Date.now()-lastRead>300000&&!healthLoading)void refreshDeviceHealth();
    }
    document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')syncOverview();});
    setMeasurementMode(authorized()?'device':'manual');
    return {syncOverview,openQuick,openPreferred:()=>setMeasurementMode(authorized()?'device':'manual'),render, setDay: selectDay, captureDate:()=>draftDay, hasDrafts: () => dirty || saving || Boolean(deleteDay), writing: () => saving };
  }

  window.GymMeasurements = { mount, fields };
})();
