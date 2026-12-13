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
        <button type="button" class="journal-quiet measure-clear" data-clear="${field.key}" aria-pressed="false" hidden>清除此项</button>
      </div>`;

    element.innerHTML = `
      <div class="ep-back-row"><button type="button" class="journal-quiet" id="measure-back-data">@@icon:chevron-left:action@@ 返回数据</button></div><div class="measure-mode-switch" role="group" aria-label="身体数据记录方式" hidden>
        <button class="journal-quiet" id="measure-mode-manual" type="button" aria-pressed="true">手动补录</button>
        <button class="journal-quiet" id="measure-mode-device" type="button" aria-pressed="false">设备数据</button>
      </div>
      <p class="journal-history-meta" id="measure-device-gate-note" role="status" hidden></p>
      <div id="measure-manual-panel">
      <section class="journal-card measure-entry">
        <div class="journal-card-head">
          <div>
            <h2 id="journal-measurements-title" class="ep-visually-hidden" tabindex="-1">身体数据</h2>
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
        <details class="measure-conflicts" id="measure-conflicts" hidden><summary class="measure-row-title">冲突版本</summary><p class="journal-history-meta">同一天出现两份记录时，两版都保留在这里；恢复其中一版不会删除另一版。</p><div id="measure-conflict-list"></div></details>
      </section>
      </div>
      <section class="journal-card measure-device-card" id="measure-device-panel" hidden>
        <div class="journal-card-head">
          <h3>小米健康</h3>
          <span class="journal-badge" id="measure-device-badge" role="status"></span>
        </div>
        <div class="journal-actions measure-device-actions">
          <button class="journal-quiet" id="measure-device-refresh" type="button">刷新云端数据</button>
          <button class="journal-quiet" id="measure-device-revoke" type="button" hidden>取消本机授权</button>
        </div>
        <p class="journal-history-meta" id="measure-device-auth-note" role="status"></p>
        <div id="measure-device-bound" hidden>
          <p class="journal-history-meta measure-device-last-sync" id="measure-device-last-sync"></p>
          <p class="journal-history-meta measure-device-provenance" id="measure-device-provenance"></p>
          <details class="measure-device-provenance-more" id="measure-device-provenance-more"><summary>来源详情</summary><p class="journal-history-meta" id="measure-device-provenance-detail"></p></details>
          <div class="measure-device-section">
            <div class="journal-card-head"><h4>最近一次体成分</h4><span class="journal-history-meta" id="measure-device-body-date"></span></div>
            <div class="measure-device-grid">
              <div class="measure-device-metric"><span>体重</span><div><strong id="measure-device-weight">—</strong><small>kg</small></div></div>
              <div class="measure-device-metric"><span>体脂率</span><div><strong id="measure-device-fat">—</strong><small>%</small></div></div>
              <div class="measure-device-metric"><span>骨骼肌量</span><div><strong id="measure-device-skeletal">—</strong><small>kg</small></div></div>
              <div class="measure-device-metric"><span>脂肪量</span><div><strong id="measure-device-muscle">—</strong><small>kg</small></div></div>
            </div>
            <p class="journal-history-meta" id="measure-device-missing-note" hidden></p>
          </div>
          <details class="measure-device-more" id="measure-device-more">
            <summary>更多设备指标</summary>
            <div class="measure-device-grid">
              <div class="measure-device-metric"><span>BMI</span><div><strong id="measure-device-bmi">—</strong></div></div>
              <div class="measure-device-metric"><span>肌肉率</span><div><strong id="measure-device-muscle-rate">—</strong><small>%</small></div></div>
              <div class="measure-device-metric"><span>肌肉量</span><div><strong id="measure-device-muscle-mass">—</strong><small>kg</small></div></div>
              <div class="measure-device-metric"><span>骨量</span><div><strong id="measure-device-bone">—</strong><small>kg</small></div></div>
              <div class="measure-device-metric"><span>内脏脂肪</span><div><strong id="measure-device-visceral">—</strong><small>级</small></div></div>
              <div class="measure-device-metric"><span>基础代谢</span><div><strong id="measure-device-basal">—</strong><small>kcal</small></div></div>
              <div class="measure-device-metric"><span>身体评分</span><div><strong id="measure-device-score">—</strong></div></div>
              <div class="measure-device-metric"><span>腰臀比</span><div><strong id="measure-device-whr">—</strong></div></div>
              <div class="measure-device-metric"><span>步数</span><div><strong id="measure-device-steps">—</strong></div></div>
            </div>
            <p class="journal-history-meta">设备未提供的指标显示为 —，不做换算或估算。</p>
          </details>
          <!-- Sleep, recovery and the trend stay folded: the first screen keeps the authorization,
               the last update and the latest body composition. -->
          <details class="measure-device-rest" id="measure-device-rest">
            <summary>睡眠、恢复与体重趋势</summary>
            <div class="measure-device-section">
              <div class="journal-card-head"><h4>最近睡眠与恢复</h4><span class="journal-history-meta" id="measure-device-sleep-date"></span></div>
              <div class="measure-device-grid">
                <div class="measure-device-metric"><span>睡眠时长</span><div><strong id="measure-device-sleep-total">—</strong></div></div>
                <div class="measure-device-metric"><span>睡眠评分</span><div><strong id="measure-device-sleep-score">—</strong><small>/ 100</small></div></div>
                <div class="measure-device-metric"><span>静息心率</span><div><strong id="measure-device-resting">—</strong><small>bpm</small></div></div>
              </div>
              <p class="journal-history-meta" id="measure-device-sleep-detail"></p>
            </div>
            <div class="measure-device-section">
              <div class="journal-card-head"><h4>体重趋势</h4><span class="journal-history-meta">近 30 天</span></div>
              <div class="measure-device-chart-wrap">
                <canvas id="measure-device-weight-chart" class="measure-device-weight-chart" role="img" aria-label="近 30 天体重趋势折线图"></canvas>
                <p class="journal-history-meta" id="measure-device-chart-note"></p>
                <p class="journal-empty" id="measure-device-chart-empty" hidden>有两次以上设备测量后显示趋势。</p>
              </div>
            </div>
          </details>
          <details class="measure-device-history">
            <summary>查看近期设备记录</summary>
            <div id="measure-device-history-list"></div>
          </details>
        </div>
      </section>`;

    const get = id => document.getElementById('measure-' + id);
    get('back-data').addEventListener('click',()=>window.GymJournal?.openPane?.('data'));
    const form = get('form');
    const date = get('date');
    const quick = get('quick');
    const entry = form.closest('.measure-entry');
    const entryHead = entry.querySelector('.journal-card-head');
    const entrySlot = document.createComment('measurement entry');
    entry.before(entrySlot);
    const quickButton = document.getElementById('ep-body-record');
    const fieldsById = new Map(fields.map(field => [field.key, get(field.key)]));
    const scoped = k => (window.EasyAccountScope ? window.EasyAccountScope.key(k) : k);
    let healthMode = 'manual', preferDevice = false;
    const actor = () => person()?.id || '';
    const accountMode = () => Boolean(window.EasyAccountScope?.enabled);
    // Only a verified, active account uses the account paths; local mode keeps
    // the historical device binding and storage.
    const accountActive = () => Boolean(window.EasyAccountScope?.account);
    const accountCurrent = () => window.EasyAccountAccess?.current() ?? null;
    const emptyHealth = () => ({ body: [], daily: [], lastSyncAt: null });
    const hasRecords = () => Boolean(healthData.body.length || healthData.daily.length);
    const accountCacheKey = owner => window.EasyAccountScope.keyFor(owner, 'easypro_health_device_snapshot_v1');
    let healthData = emptyHealth();
    let healthState = 'unauthorized', cachedAt = null, lastRead = 0;
    // The last failure is kept verbatim so the panel can show the real reason.
    let healthError = '';
    // A failed read must not silence the next attempt: the success clock and the
    // attempt clock are separate, and a transient failure schedules a bounded retry.
    let lastAttempt = 0, readFailures = 0, retryTimer = null, showAllDeviceHistory = false;
    const retryDelay = () => Math.min(300000, 15000 * 2 ** Math.max(0, readFailures - 1));
    function clearRetry(){ if (retryTimer) { clearTimeout(retryTimer); retryTimer = null; } }
    function scheduleRetry(){
      if (retryTimer || navigator.onLine === false || !context) return;
      retryTimer = setTimeout(() => { retryTimer = null; if (context && navigator.onLine !== false) void refreshDeviceHealth(); }, retryDelay());
    }
    let context = null, request = null, grant = null, expiryTimer = null;
    let publishedStatus = '';
    // A cancelled authorization keeps the panel visible with its explanation, so
    // the user can always re-authorize from the same place.
    let revoked = false;
    let healthChartObserver = null;
    let healthThemeObserver = null;

    const healthDateString = (offsetDays = 0) => new Date(Date.now() + 8 * 3600000 - offsetDays * 86400000).toISOString().slice(0, 10);
    const healthSleepText = minutes => {
      const value = Number(minutes);
      if (!Number.isFinite(value) || value <= 0) return '—';
      return Math.floor(value / 60) + '小时' + Math.round(value % 60) + '分';
    };
    function healthTimeLabel(value) {
      if (!value) return '还没有记录';
      if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return dateLabel(value);
      const date = new Date(value);
      if (Number.isNaN(date.getTime())) return String(value);
      const day = [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
      return dateLabel(day) + ' ' + String(date.getHours()).padStart(2, '0') + ':' + String(date.getMinutes()).padStart(2, '0');
    }
    // The stored instant is shown exactly as recorded. The viewer's own
    // rendering is added only when it would land on a different calendar day,
    // so a timezone difference can never silently move a measurement's date.
    function healthRecordedTimeLabel(value) {
      if (!value) return '还没有记录';
      if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return dateLabel(value);
      const match = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})(?::(\d{2}))?(?:\.\d+)?\s*(Z|[+-]\d{2}:?\d{2})?$/.exec(String(value).trim());
      if (!match) return healthTimeLabel(value);
      const offset = match[4] === 'Z' ? 'UTC+00:00' : match[4] ? 'UTC' + match[4].replace(/^([+-]\d{2})(\d{2})$/, '$1:$2') : '无时区标记';
      const label = dateLabel(match[1]) + ' ' + match[2] + (match[3] ? ':' + match[3] : '') + '（' + offset + '）';
      const local = new Date(value);
      if (Number.isNaN(local.getTime())) return label;
      const localDay = [local.getFullYear(), String(local.getMonth() + 1).padStart(2, '0'), String(local.getDate()).padStart(2, '0')].join('-');
      return localDay === match[1] ? label : label + ' · 本机时区显示为 ' + dateLabel(localDay);
    }
    const healthSourceLabels = { xiaomi_scale: '小米体脂秤', xiaomi_band: '小米手环', mi_fitness_cloud: '小米运动健康' };
    // The card states where the numbers came from in one short line; the raw
    // identifiers stay available in the collapsed detail instead of filling the page.
    function healthProvenanceSummary(body, daily) {
      const source = body?.source ?? daily?.source ?? null;
      return '来源：' + (source ? (healthSourceLabels[source] ?? source) : '未知（历史记录）');
    }
    function healthProvenanceText(body, daily) {
      const source = body?.source ?? daily?.source ?? null;
      const parts = [source ? '来源：' + (healthSourceLabels[source] ?? source) + '（' + source + '）' : '来源：未知（历史记录）'];
      if (body?.device) parts.push('设备：' + body.device);
      if (body?.sourceRecordId) parts.push('原始记录：' + body.sourceRecordId);
      if (body?.timePrecision) parts.push('时间精度：' + body.timePrecision);
      return parts.join(' · ');
    }
    // Device rows keep every field the cloud returns, including provenance.
    // Nothing is derived here: a value the device did not provide stays null,
    // and a missing source is reported as unknown instead of being assumed.
    function normalizeHealthPayload(raw) {
      const payload = Array.isArray(raw) ? raw[0] : raw;
      const rawBody = Array.isArray(payload?.body_measurements) ? payload.body_measurements : [];
      const rawDaily = Array.isArray(payload?.daily_summaries) ? payload.daily_summaries : [];
      const num = (value, digits = 1) => value === null || value === undefined || value === '' || !Number.isFinite(Number(value))
        ? null : Number(Number(value).toFixed(digits));
      const text = value => (typeof value === 'string' && value.trim() !== '' ? value.trim() : null);
      // The collector that actually writes these rows labels them mi_fitness_cloud;
      // the two device-specific labels are the older contract and stay accepted.
      const knownSource = value => (value === 'xiaomi_scale' || value === 'xiaomi_band' || value === 'mi_fitness_cloud' ? value : null);
      // The cloud key is (owner, measured_at); a repeated import must not be shown twice.
      const bodyByTime = new Map();
      for (const record of rawBody) {
        const measuredAt = text(record?.measured_at);
        if (!measuredAt) continue;
        const row = {
          measuredAt,
          source: knownSource(text(record?.source)),
          sourceRecordId: text(record?.source_record_id),
          device: text(record?.device),
          deviceId: text(record?.device_id),
          recordedTimezone: text(record?.recorded_timezone),
          units: record?.units && typeof record.units === 'object' && !Array.isArray(record.units) ? record.units : null,
          timePrecision: text(record?.time_precision),
          updatedAt: text(record?.updated_at),
          weight: num(record?.weight_kg),
          bodyFatPct: num(record?.body_fat_pct),
          skeletalMuscle: num(record?.skeletal_muscle_mass_kg),
          muscleMass: num(record?.muscle_mass_kg),
          fatMass: num(record?.fat_mass_kg),
          bmi: num(record?.bmi),
          muscleRate: num(record?.muscle_rate_pct),
          boneMass: num(record?.bone_mass_kg),
          visceralFat: num(record?.visceral_fat_level, 0),
          basalMetabolism: num(record?.basal_metabolism_kcal, 0),
          bodyScore: num(record?.body_score, 0),
          whr: num(record?.whr, 2),
          raw: record,
        };
        const previous = bodyByTime.get(measuredAt);
        if (!previous || String(row.updatedAt ?? '') > String(previous.updatedAt ?? '')) bodyByTime.set(measuredAt, row);
      }
      const body = [...bodyByTime.values()].sort((a, b) => (Date.parse(b.measuredAt) || 0) - (Date.parse(a.measuredAt) || 0));
      const dailyByDate = new Map();
      for (const record of rawDaily) {
        const date = text(record?.summary_date);
        if (!date) continue;
        const row = {
          date,
          source: knownSource(text(record?.source)),
          updatedAt: text(record?.updated_at),
          sleepMin: num(record?.sleep_minutes, 0),
          sleepDeepMin: num(record?.sleep_deep_minutes, 0),
          sleepLightMin: num(record?.sleep_light_minutes, 0),
          sleepRemMin: num(record?.sleep_rem_minutes, 0),
          sleepAwakeMin: num(record?.sleep_awake_minutes, 0),
          sleepScore: num(record?.sleep_score, 0),
          restingHr: num(record?.resting_hr_bpm, 0),
          steps: num(record?.steps, 0),
          raw: record,
        };
        const previous = dailyByDate.get(date);
        if (!previous || String(row.updatedAt ?? '') > String(previous.updatedAt ?? '')) dailyByDate.set(date, row);
      }
      const daily = [...dailyByDate.values()].sort((a, b) => String(b.date).localeCompare(String(a.date)));
      return {
        body,
        daily,
        lastSyncAt: payload?.last_sync_at || null,
      };
    }
    const HEALTH_WINDOW_DAYS = 90;
    // The authenticated account and its server-confirmed training profile are
    // independent of the owner of the historical Xiaomi rows.
    function healthContext() {
      const profile = actor();
      if (!profile || !canRecord() || !accountActive()) return null;
      const account = accountCurrent();
      if (account?.owner && account.owner === window.EasyAccountScope.owner && account.profileId === profile)
        return { kind:'account', profile, owner:account.owner, epoch:account.epoch };
      return null;
    }
    const sameContext = (a,b) => a?.kind === b?.kind && a?.profile === b?.profile && a?.owner === b?.owner && a?.epoch === b?.epoch;
    const matchesGrant = next => next?.kind === 'account' && sameContext(grant?.context,next);
    const grantIsCurrent = () => matchesGrant(context) && grant.until > Date.now();
    const validTime = value => typeof value === 'string' && Number.isFinite(Date.parse(value));
    const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
    const validDevicePayload = (payload, owner) => payload?.ok === true && payload.owner_id === owner &&
      payload.binding === 'bound' && typeof payload.health_owner_id === 'string' && uuid.test(payload.health_owner_id) &&
      (payload.last_sync_at == null || validTime(payload.last_sync_at)) &&
      Array.isArray(payload.body_measurements) && payload.body_measurements.every(row => validTime(row?.measured_at) && Number.isFinite(row.weight_kg) && row.weight_kg > 0) &&
      Array.isArray(payload.daily_summaries) && payload.daily_summaries.every(row => typeof row?.summary_date === 'string' && window.GymRecordCore.validDate(row.summary_date));

    function readDeviceCache() {
      healthData = emptyHealth();cachedAt = null;
      try {
        if (grantIsCurrent()) {
          const saved = JSON.parse(localStorage.getItem(accountCacheKey(context.owner)) || 'null');
          if (saved?.profile !== context.profile || !Number.isFinite(saved.cachedAt) || saved.cachedAt <= 0 || saved.cachedAt > Date.now() ||
            !validDevicePayload(saved.payload,context.owner) || saved.payload.health_owner_id !== grant.healthOwner) return;
          healthData = normalizeHealthPayload(saved.payload);
          cachedAt = saved.cachedAt;
        }
      } catch { /* A damaged or unavailable snapshot cannot authorize or display data. */ }
    }

    function clearGrant() {
      clearTimeout(expiryTimer);
      grant = null;
    }
    // 「取消本机授权」是这台设备上的停读开关，必须按账户记住：只存在内存里的话，
    // 切回数据页或刷新页面就会自动再读一遍，设备数据又回到总览，与确认文案矛盾。
    const REVOKED_KEY = 'easypro_health_revoked_v1';
    const revokedKey = () => window.EasyAccountScope?.keyFor?.(accountCurrent()?.owner, REVOKED_KEY) ?? REVOKED_KEY;
    const readRevoked = () => { try { return localStorage.getItem(revokedKey()) === '1'; } catch { return false; } };
    const writeRevoked = value => { try { if (value) localStorage.setItem(revokedKey(), '1'); else localStorage.removeItem(revokedKey()); } catch {} };
    function resetHealthContext(next) {
      const pending = request;
      request = null;
      pending?.controller.abort();
      const account = accountCurrent();
      if (grant && (grant.context.owner !== account?.owner || grant.context.epoch !== account.epoch)) clearGrant();
      context = next;
      revoked = readRevoked();
      lastRead = 0; lastAttempt = 0; readFailures = 0; clearRetry();
      healthData = emptyHealth();cachedAt = null;
      healthError = '';
      healthState = next ? (revoked ? 'revoked' : 'idle') : 'unauthorized';
      if (navigator.onLine === false && !revoked) readDeviceCache();
      if (navigator.onLine === false && next && !revoked) healthState = offlineState();
    }
    function offlineState() {
      if (matchesGrant(context) && !grantIsCurrent()) return 'expired';
      return hasRecords() ? 'offline-cache' : 'failed';
    }
    const deviceLabels = {
      unauthorized:'无授权',idle:'',unbound:'未绑定',loading:'正在读取',connected:'已连接',
      empty:'暂无记录','offline-cache':'离线缓存',expired:'授权过期',failed:'读取失败',revoked:'已取消本机授权',
    };
    // Every authorization state explains the next step. Binding and unbinding a
    // device is a server-side decision, so the app never pretends to own it.
    const authNotes = {
      unauthorized:'未登录账户，无法读取小米设备数据。登录后由服务端决定该账户是否已绑定设备；手动记录不受影响。',
      unbound:'账户尚未绑定设备。绑定由账户管理员在服务端完成，完成后点击「刷新云端数据」。',
      expired:'授权已过期。点击「刷新云端数据」重新授权读取；手动记录与历史设备数据不会被删除。',
      failed:'读取失败，可稍后重试。本机缓存与手动记录不受影响。',
      'offline-cache':'当前离线，显示的是本机上次读取的缓存。',
      empty:'已授权，设备还没有记录。',
      revoked:'已在这台设备上取消显示设备数据；云端历史与手动记录都没有被删除。点击「刷新云端数据」可重新读取。',
    };
    // A missing or refused interface must read as unavailable, never as data.
    function healthErrorText(error) {
      const code = error?.code;
      if (code === 'SYNC_FAILED') return '设备数据暂不可用：服务未开通该接口或暂时连不上，稍后再试。（SYNC_FAILED）';
      if (code === 'SESSION_REQUIRED' || code === 'SESSION_CHANGED') return '读取被拒绝：登录状态或设备数据授权已失效，请重新登录后再读取设备数据。';
      if (code === 'OWNER_MISMATCH') return '读取被拒绝：账户与设备数据归属不一致。';
      if (error?.name === 'AbortError' || error?.name === 'TimeoutError') return '读取超时：设备数据暂不可用，稍后再试。';
      if (error instanceof TypeError) return '设备数据暂不可用：网络没有连上，稍后再试。';
      return String(error?.message || error || '未知错误');
    }
    // Why the device entry is not offered. It never hides a failure behind "no data".
    function gateText(state, error) {
      if (!context) return '小米设备数据需要登录账户后读取；本机模式不读取设备数据。';
      if (state === 'unbound') return '账户尚未绑定设备。绑定由账户管理员在服务端完成；手动记录不受影响。';
      if (navigator.onLine === false) return '当前离线，无法读取设备数据。';
      if (error) return '设备数据读取失败：' + error;
      return '正在读取设备数据…';
    }
    function deviceStatus() {
      const same = sameContext(context,healthContext());
      const visible = same && (matchesGrant(context) || revoked);
      const state = same ? healthState : 'unauthorized';
      const stale = state === 'offline-cache' || state === 'failed';
      const time = stale && cachedAt ? new Date(cachedAt).toISOString() : healthData.lastSyncAt;
      const syncText = visible && time ? healthTimeLabel(time) : '';
      return {state,label:deviceLabels[state],visible,lastSyncAt:visible?healthData.lastSyncAt:null,syncText,error:healthError,gateText:visible?'':gateText(state,healthError)};
    }
    function expireDeviceGrant(activeGrant) {
      if (grant !== activeGrant || !sameContext(context,activeGrant.context)) return;
      request?.controller.abort();
      request = null;
      healthData = emptyHealth();cachedAt = null;
      healthState = 'expired';
      syncOverview(false);
    }
    function rememberDeviceGrant(start,payload) {
      clearGrant();
      grant = {context:start,healthOwner:payload.health_owner_id,until:accountCurrent()?.expiresAt ?? 0};
      const activeGrant = grant;
      if (grant.until > 0) expiryTimer = setTimeout(() => expireDeviceGrant(activeGrant),Math.max(0,grant.until-Date.now()));
    }
    function applyAccountRead(start,payload) {
      if (payload?.ok === true && payload.owner_id === start.owner && payload.binding === 'unbound') {
        clearGrant();
        healthData = emptyHealth();cachedAt = null;healthState = 'unbound';
        return;
      }
      if (!validDevicePayload(payload,start.owner)) {
        throw Object.assign(new Error('无效的设备读取结果'),{code:'OWNER_MISMATCH'});
      }
      rememberDeviceGrant(start,payload);
      revoked = false;
      writeRevoked(false);
      healthData = normalizeHealthPayload(payload);
      cachedAt = Date.now();
      try { localStorage.setItem(accountCacheKey(start.owner),JSON.stringify({profile:start.profile,cachedAt,payload})); }
      catch { /* The verified online response can still be displayed. */ }
      healthState = hasRecords() ? 'connected' : 'empty';
    }
    function setHealthText(id, value) {
      const target = get(id);
      if (target) target.textContent = value == null || value === '' ? '—' : String(value);
    }
    function renderDeviceHistory() {
      const list = get('device-history-list');
      if (!list) return;
      list.replaceChildren();
      const sourceText = record => (record.source ? (healthSourceLabels[record.source] ?? record.source) : '来源未知');
      // The recorded zone is part of the measurement, so it is shown when the server returns it.
      const zoneText = record => (record.recordedTimezone ? ' · 记录时区 ' + record.recordedTimezone : '');
      const moreButton = (total, shown, label) => {
        if (total <= shown && !showAllDeviceHistory) return;
        const more = node('button', 'journal-quiet', showAllDeviceHistory ? '收起' : '显示全部 ' + total + ' 条' + label);
        more.type = 'button';
        more.addEventListener('click', () => { showAllDeviceHistory = !showAllDeviceHistory; renderDeviceHistory(); });
        list.append(more);
      };
      if (healthData.body.length) {
        list.append(node('h4', 'measure-device-history-title', '体成分'));
        const rows = showAllDeviceHistory ? healthData.body : healthData.body.slice(0, 10);
        for (const record of rows) {
          const values = [
            record.weight == null ? null : '体重 ' + record.weight + ' kg',
            record.bodyFatPct == null ? null : '体脂 ' + record.bodyFatPct + '%',
            record.skeletalMuscle == null ? null : '骨骼肌 ' + record.skeletalMuscle + ' kg',
            record.muscleMass == null ? null : '肌肉量 ' + record.muscleMass + ' kg',
            record.fatMass == null ? null : '脂肪量 ' + record.fatMass + ' kg',
            record.bmi == null ? null : 'BMI ' + record.bmi,
            record.visceralFat == null ? null : '内脏脂肪 ' + record.visceralFat + ' 级',
          ].filter(Boolean);
          const device = record.device ? ' · 设备 ' + record.device + (record.deviceId ? '（' + record.deviceId + '）' : '') : (record.deviceId ? ' · 设备 ' + record.deviceId : '');
          list.append(node('div', 'measure-device-row', healthRecordedTimeLabel(record.measuredAt) + ' · ' + sourceText(record) + device + zoneText(record) + ' · ' + (values.length ? values.join(' · ') : '无数值')));
        }
        moreButton(healthData.body.length, 10, '体成分');
      }
      if (healthData.daily.length) {
        list.append(node('h4', 'measure-device-history-title', '睡眠与心率'));
        const dailyRows = showAllDeviceHistory ? healthData.daily : healthData.daily.slice(0, 7);
        for (const record of dailyRows) {
          const values = [
            '睡眠 ' + healthSleepText(record.sleepMin),
            '深睡 ' + (record.sleepDeepMin == null ? '—' : record.sleepDeepMin + ' 分钟'),
            '浅睡 ' + (record.sleepLightMin == null ? '—' : record.sleepLightMin + ' 分钟'),
            record.sleepRemMin == null ? null : 'REM ' + record.sleepRemMin + ' 分钟',
            record.sleepAwakeMin == null ? null : '清醒 ' + record.sleepAwakeMin + ' 分钟',
            '评分 ' + (record.sleepScore == null ? '—' : record.sleepScore),
            '静息 ' + (record.restingHr == null ? '—' : record.restingHr + ' bpm'),
            record.steps == null ? null : '步数 ' + record.steps,
          ].filter(Boolean);
          list.append(node('div', 'measure-device-row', dateLabel(record.date) + ' · ' + sourceText(record) + zoneText(record) + ' · ' + values.join(' · ')));
        }
        moreButton(healthData.daily.length, 7, '睡眠与心率');
      }
      if (!healthData.body.length && !healthData.daily.length) {
        list.append(node('p', 'journal-empty', '还没有设备记录，手动记录不受影响。'));
      }
    }
    function drawHealthWeightTrend() {
      const canvas = get('device-weight-chart');
      if (!canvas || element.hidden || healthMode !== 'device') return;
      const records = healthData.body.filter(record => Number.isFinite(record.weight)).slice(0, 14).reverse();
      const empty = get('device-chart-empty');
      const note = get('device-chart-note');
      canvas.hidden = records.length < 2;
      empty.hidden = records.length >= 2;
      if (note) note.textContent = '';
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
      const accent = rootStyle.getPropertyValue('--accent-link').trim() || rootStyle.getPropertyValue('--accent').trim() || '#4773fb';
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
      // The range is stated in text under the chart; drawing it over the plot only added clutter.
      const range = '最低 ' + minimum.toFixed(1) + ' kg · 最高 ' + maximum.toFixed(1) + ' kg';
      if (note) note.textContent = range;
      canvas.setAttribute('aria-label', '近 30 天体重趋势折线图 · ' + range);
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
      const status = deviceStatus();
      const allowed = status.visible && hasRecords();
      healthMode = status.visible && preferDevice ? 'device' : 'manual';
      get('mode-manual').parentElement.hidden = !status.visible;
      get('mode-manual').setAttribute('aria-pressed',String(healthMode === 'manual'));
      get('mode-device').setAttribute('aria-pressed',String(healthMode === 'device'));
      get('manual-panel').hidden = healthMode !== 'manual';
      get('device-panel').hidden = healthMode !== 'device';
      get('device-bound').hidden = !allowed;
      get('device-badge').textContent = status.visible ? status.label : '';
      get('device-refresh').disabled = status.state === 'loading' || navigator.onLine === false;
      const authNote = get('device-auth-note');
      if (authNote) {
        const reason = status.visible && status.error ? ' 原因：' + status.error : '';
        authNote.textContent = status.visible ? (authNotes[status.state] ?? '') + reason : '';
        authNote.hidden = !authNote.textContent;
      }
      const gateNote = get('device-gate-note');
      if (gateNote) {
        gateNote.textContent = status.gateText;
        gateNote.hidden = !status.gateText;
      }
      const revokeButton = get('device-revoke');
      if (revokeButton) revokeButton.hidden = !(status.visible && (status.state === 'connected' || status.state === 'empty' || status.state === 'offline-cache'));
      const signature = JSON.stringify(status);
      if (signature !== publishedStatus) {
        publishedStatus = signature;
        window.dispatchEvent(new Event('easy-device-health'));
      }
      if(!allowed){for(const id of ['weight','fat','skeletal','muscle','bmi','muscle-rate','muscle-mass','bone','visceral','basal','score','whr','steps','sleep-total','sleep-detail','sleep-score','resting','body-date','sleep-date','last-sync','provenance','provenance-detail'])setHealthText('device-'+id,'—');const note=get('device-missing-note');if(note){note.hidden=true;note.textContent='';}const range=get('device-chart-note');if(range)range.textContent='';get('device-history-list').replaceChildren();const canvas=get('device-weight-chart');canvas.getContext('2d')?.clearRect(0,0,canvas.width,canvas.height);return;}
      // The most recent record that actually carries a body-composition value.
      const body = healthData.body.find(row => row.weight !== null || row.bodyFatPct !== null || row.skeletalMuscle !== null || row.muscleMass !== null || row.fatMass !== null) ?? null;
      const latestDaily = healthData.daily[0] ?? null;
      const sleep = healthData.daily.find(record => record.sleepMin != null && record.sleepMin > 0) || healthData.daily[0] || null;
      const resting = healthData.daily.find(record => record.restingHr != null) || sleep;
      setHealthText('device-weight', body?.weight);
      setHealthText('device-fat', body?.bodyFatPct);
      setHealthText('device-skeletal', body?.skeletalMuscle);
      setHealthText('device-muscle', body?.fatMass);
      setHealthText('device-bmi', body?.bmi);
      setHealthText('device-muscle-rate', body?.muscleRate);
      setHealthText('device-muscle-mass', body?.muscleMass);
      setHealthText('device-bone', body?.boneMass);
      setHealthText('device-visceral', body?.visceralFat);
      setHealthText('device-basal', body?.basalMetabolism);
      setHealthText('device-score', body?.bodyScore);
      setHealthText('device-whr', body?.whr);
      setHealthText('device-steps', latestDaily?.steps);
      setHealthText('device-body-date', body ? healthRecordedTimeLabel(body.measuredAt) : '还没有测量');
      setHealthText('device-provenance', healthProvenanceSummary(body, latestDaily));
      setHealthText('device-provenance-detail', healthProvenanceText(body, latestDaily));
      const missing = body ? [['体重','weight'],['体脂率','bodyFatPct'],['骨骼肌量','skeletalMuscle'],['脂肪量','fatMass']].filter(([,key]) => body[key] === null).map(([label]) => label) : [];
      const missingNote = get('device-missing-note');
      if (missingNote) { missingNote.hidden = missing.length === 0; missingNote.textContent = missing.length ? '设备未提供：' + missing.join('、') + '（不做换算或估算）' : ''; }
      setHealthText('device-sleep-total', sleep ? healthSleepText(sleep.sleepMin) : '—');
      setHealthText('device-sleep-detail', sleep ? ['深睡 ' + (sleep.sleepDeepMin == null ? '—' : sleep.sleepDeepMin + ' 分钟'), '浅睡 ' + (sleep.sleepLightMin == null ? '—' : sleep.sleepLightMin + ' 分钟'), sleep.sleepRemMin == null ? null : 'REM ' + sleep.sleepRemMin + ' 分钟', sleep.sleepAwakeMin == null ? null : '清醒 ' + sleep.sleepAwakeMin + ' 分钟'].filter(Boolean).join(' · ') : '还没有睡眠记录');
      setHealthText('device-sleep-score', sleep?.sleepScore);
      setHealthText('device-resting', resting?.restingHr);
      setHealthText('device-sleep-date', sleep ? dateLabel(sleep.date) : '还没有记录');
      setHealthText('device-last-sync', status.syncText ? '最近同步 ' + status.syncText : null);
      renderDeviceHistory();
      drawHealthWeightTrend();
    }
    async function refreshDeviceHealth({ explicit = false } = {}) {
      // 停读期间不自动读取；只有用户明确点「刷新云端数据」才恢复读取。
      if (revoked && !explicit) { lastRead = Date.now(); return; }
      if (revoked && explicit) { revoked = false; writeRevoked(false); }
      const start = context;
      if (!start || request || !sameContext(start,healthContext()) || navigator.onLine === false) return;
      const controller = new AbortController();
      const pending = {controller};
      request = pending;
      const current = () => request === pending && sameContext(start,healthContext());
      const timer = setTimeout(() => controller.abort(),20000);
      const aborted = new Promise((_,reject) => controller.signal.addEventListener('abort',() => reject(controller.signal.reason),{once:true}));
      healthState = 'loading';
      syncOverview(false);
      let succeeded = false, retryable = true;
      try {
        // The imported history is 90 days; reading less would hide most of it.
        const read = window.EasyAccountAccess.readHealth({p_from:healthDateString(HEALTH_WINDOW_DAYS-1),p_to:healthDateString(),p_limit:500},controller.signal);
        const next = await Promise.race([aborted,read]);
        if (!current()) return;
        succeeded = true;
        healthError = '';
        applyAccountRead(start,next);
      } catch (error) {
        if (!current()) return;
        // The real reason stays on screen: a missing interface, a rejected
        // session or a refused read must never look like "no data".
        healthError = healthErrorText(error);
        if (error?.code === 'SESSION_REQUIRED' || error?.code === 'SESSION_CHANGED' || error?.code === 'OWNER_MISMATCH') retryable = false;
        if (error?.code === 'SESSION_REQUIRED' || error?.code === 'SESSION_CHANGED') {
          if (matchesGrant(start)) {
            clearTimeout(expiryTimer);
            grant.until = 0;
          }
          healthData = emptyHealth();cachedAt = null;
          healthState = 'expired';
        } else {
          if (error?.code === 'OWNER_MISMATCH' || !grantIsCurrent()) {
            clearGrant();
            healthData = emptyHealth();cachedAt = null;
          }
          healthState = 'failed';
        }
      } finally {
        clearTimeout(timer);
        if (current()) {
          request = null;
          if (succeeded) { lastRead = Date.now(); readFailures = 0; clearRetry(); }
          else {
            lastAttempt = Date.now();
            if (retryable) { readFailures = Math.min(readFailures + 1, 6); scheduleRetry(); }
          }
          syncOverview(false);
        }
      }
    }
    function setMeasurementMode(next) {
      preferDevice = next === 'device';
      syncOverview();
    }

    // Read-only device values for one body metric, keyed by the day of the
    // stored timestamp. Only metrics the scale actually reports are mapped;
    // the others stay unknown instead of being estimated.
    const deviceMetricKey = { weight: 'weight', bodyFat: 'bodyFatPct', skeletalMuscle: 'skeletalMuscle' };
    function deviceRowsFor(key) {
      if (!deviceMetricKey[key] || !deviceStatus().visible || !hasRecords()) return [];
      return healthData.body
        .filter(record => GymRecordCore.bodyMetricValue(record[deviceMetricKey[key]]) !== null)
        .map(record => ({ day: record.measuredAt.slice(0, 10), value: GymRecordCore.bodyMetricValue(record[deviceMetricKey[key]]), measuredAt: record.measuredAt, source: record.source, device: record.device, deviceId: record.deviceId, recordedTimezone: record.recordedTimezone }))
        .sort((first, second) => first.day.localeCompare(second.day));
    }
    function deviceBodyRecords() {
      if (!deviceStatus().visible || !hasRecords()) return [];
      return healthData.body.map(record => ({ measuredAt: record.measuredAt, source: record.source, device: record.device, deviceId: record.deviceId, recordedTimezone: record.recordedTimezone, weight: record.weight, bodyFatPct: record.bodyFatPct, skeletalMuscle: record.skeletalMuscle, muscleMass: record.muscleMass, fatMass: record.fatMass }));
    }
    // A day edited on two devices keeps both versions here after the conflict
    // is handled, so either one can still be read and written back.
    let conflictSignature = '';
    const bodyVersionText = payload => {
      const values = fields.filter(field => typeof payload?.[field.key] === 'number').map(field => `${field.label} ${payload[field.key]} ${field.unit}`);
      return values.join(' · ') || '无数值';
    };
    async function renderConflictVersions() {
      const host = get('conflicts'), list = get('conflict-list');
      if (!host || !list) return;
      const api = window.EasySyncConflicts;
      if (!api || !window.EasyAccountScope?.account || !currentProfile) { host.hidden = true; list.replaceChildren(); conflictSignature = ''; return; }
      const prefix = 'body:' + currentProfile + ':';
      let summaries = [];
      try { summaries = (await api.list()).filter(item => item.kind === 'activity' && String(item.item_id).startsWith(prefix)); }
      catch { host.hidden = true; return; }
      host.hidden = !summaries.length;
      const signature = JSON.stringify([currentProfile, summaries.map(item => [item.id, item.status, item.updated_at, item.archived ?? false])]);
      if (signature === conflictSignature) return;
      conflictSignature = signature;
      list.replaceChildren();
      for (const summary of summaries) {
        let detail;
        try { detail = await api.get(summary.id); } catch { continue; }
        const day = String(summary.item_id).slice(prefix.length);
        const row = node('div', 'measure-conflict-row');
        row.append(node('p', 'measure-row-title', dateLabel(day) + ' · ' + (summary.status === 'open' ? '待处理' : '已处理')));
        for (const [side, label] of [['local', '本机版本'], ['server', '云端版本']]) {
          const snap = detail[side];
          if (!snap?.available) continue;
          row.append(node('p', 'journal-history-meta', label + '：' + (snap.deleted ? '已删除' : bodyVersionText(snap.payload))));
          if (summary.status !== 'open' && !snap.deleted && fields.some(field => typeof snap.payload?.[field.key] === 'number')) {
            const button = node('button', 'journal-quiet', '恢复为本天记录');
            button.type = 'button';
            button.dataset.conflictRestore = side;
            button.addEventListener('click', () => { void restoreConflictVersion(day, snap.payload); });
            row.append(button);
          }
        }
        if (summary.status === 'open') row.append(node('p', 'journal-history-meta', '请先在设置 › 同步 里处理这条冲突。'));
        list.append(row);
      }
    }
    // The chosen version is written back as a new revision of that day. The
    // decided versions stay in the conflict record, so the other side is still
    // readable afterwards.
    async function restoreConflictVersion(day, payload) {
      if (saving || !canRecord()) return;
      if (dirty) return message('先保存或放弃当前修改，再恢复冲突版本。', true);
      if (!await window.EasyInteraction.confirm('用这一版作为 ' + dateLabel(day) + ' 的记录？另一版仍保留在冲突版本里。')) return;
      const profileId = currentProfile, epoch = window.EasyAccountScope?.epoch;
      if (currentProfile !== profileId || window.EasyAccountScope?.stale(epoch)) return;
      let current;
      try { current = read().find(item => item.profileId === profileId && item.day === day) ?? null; }
      catch { return message('无法读取身体数据记录，请重试。', true); }
      const values = Object.fromEntries(fields.map(field => [field.key, typeof payload?.[field.key] === 'number' ? payload[field.key] : null]));
      if (!await write(day, values, current, { message: '已恢复为 ' + dateLabel(day) + ' 的记录。' })) return;
      conflictSignature = '';
      void renderConflictVersions();
    }

    let currentProfile = '';
    let metric = 'weight';
    let baseline = null;
    let dirty = false;
    let deleteDay = '';
    let saving = false;
    const draftStorage=reg?.measureDrafts||'easy-pro-measure-drafts-v1';
    let draftDay='', draftScope, quickOwner;
    const drafts=new Map();
    function syncDraftScope() {
      const key = window.EasyAccountScope?.locked && !window.EasyAccountScope?.provisional ? null : scoped(draftStorage);
      if (key === draftScope) return;
      draftScope = key;
      drafts.clear();
      currentProfile = '';deleteDay = '';date.value = '';
      syncInputsFromRecord(null);
      message('');
      for (const id of ['chart','list']) get(id).replaceChildren();
      if (!key) return;
      try {
        for (const [id,draft] of window.GymRecordCore.readDraftRows(JSON.parse(localStorage.getItem(key) || '[]'))) drafts.set(id,draft);
      } catch {}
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
      syncDraftScope();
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

    // Reads may show the account's own cache while the identity is still being confirmed;
    // every write keeps using scoped(), which stays in the quarantine namespace until verified.
    const scopedRead = k => (window.EasyAccountScope?.readKey ? window.EasyAccountScope.readKey(k) : scoped(k));
    function read() {
      if (readAll) return readAll();
      const records = JSON.parse(localStorage.getItem(scopedRead(measureStorageKey)) ?? '[]');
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
    // 空输入默认保留原值（防止误删整项）；点「清除此项」才会在保存时把这一项写成空，
    // 再点一次撤销。这样用户能修正误录，也不会因为清空输入框而意外丢掉某一项。
    const clearedKeys = new Set();
    function syncClearButtons() {
      for (const [key, input] of fieldsById) {
        const button = form.querySelector(`[data-clear="${key}"]`);
        if (!button) continue;
        const marked = clearedKeys.has(key);
        button.hidden = valueFor(baseline, key) == null && !marked;
        button.textContent = marked ? '撤销清除' : '清除此项';
        button.setAttribute('aria-pressed', String(marked));
        input.placeholder = marked ? '保存后清除' : '—';
      }
    }
    function syncInputsFromRecord(record) {
      baseline = record;
      dirty = false;
      clearedKeys.clear();
      get('discard').hidden=true;
      for (const [key, input] of fieldsById) input.value = valueFor(baseline, key) ?? '';
      get('more').open = extraFields.some(f => valueFor(baseline, f.key) != null);
      get('save').textContent = baseline ? '保存修改' : '保存';
      syncClearButtons();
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
          syncClearButtons();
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

    async function write(day, values, expected, options = {}) {
      if (saving || !currentProfile || !canRecord()) return false;
      const profileId = currentProfile;
      const epoch=window.EasyAccountScope?.epoch;
      const stillCurrent=()=>person()?.id===profileId&&window.EasyAccountScope?.epoch===epoch;
      const startedQuick=quickOwner;
      saving = true;
      get('save').disabled = true;
      try {
        if (writeEntry) {
          const ok = await writeEntry(profileId, day, values, expected);
          if (!ok) return false;
        } else {
          const update = () => {
            if (!stillCurrent() || !canRecord()) throw new Error('训练人已切换，请核对后重试。');
            updateRecords(read(), profileId, day, values, expected);
          };
          if (navigator.locks?.request) await navigator.locks.request(measureStorageKey, update);
          else update();
        }
        if (!stillCurrent()) return false;
        if(values)clearDraft(profileId,day);
        if (currentProfile === profileId && draftDay===day) {
          selectDay(day);
          render();
          if (startedQuick && startedQuick===quickOwner) {
            closeQuick();
            syncOverview(false);
            if (options.message) message(options.message);
          } else message(options.message ?? (values ? '已保存' : '已删除'));
        }
        return true;
      } catch (error) {
        if (stillCurrent()) message(error instanceof DOMException ? '保存失败，请检查浏览器存储设置。' : error.message, true);
        return false;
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
      syncDraftScope();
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
      const deviceRows = deviceRowsFor(activeField.key);
      const plotted = readings.length > 1 || deviceRows.length > 1 || (readings.length >= 1 && deviceRows.length >= 1);
      get('history').hidden=!records.length;const start=get('start');start.hidden=Boolean(records.length)||!canRecord();start.replaceChildren();if(!start.hidden)start.append(window.EasyPresentation.state(node,{kind:'first',title:'记录此刻'}));
      get('metric-select').value = activeField.key;
      if (latest) {
        const previous = readings.at(-2);
        const change = previous ? Number((latest[activeField.key] - previous[activeField.key]).toFixed(1)) : null;
        const difference = change === null ? '首次记录' : `较上次 ${change > 0 ? '+' : ''}${change} ${activeField.unit}`;
        plot.append(
          node('p', 'journal-trend-summary', `${activeField.label} ${latest[activeField.key]} ${activeField.unit} · ${difference}`),
          node('p', 'journal-history-meta', `最近测量 · ${dateLabel(latest.day)}`),
          ...(plotted ? [drawChart(readings, { unit: activeField.unit, value: item => item[activeField.key], connectMissing: false, secondary: deviceRows.length ? { records: deviceRows, value: row => row.value } : null })] : []),
        );
      } else if (deviceRows.length) {
        plot.append(node('p', 'journal-empty', `还没有手动${activeField.label}记录；设备记录见下方来源对照。`));
      } else {
        plot.append(node('p', 'journal-empty', `还没有${activeField.label}记录。`));
      }
      if (deviceRows.length) {
        // One line for both sources: the manual series is joined, every device
        // reading stays its own point, and a day with both keeps both values.
        plot.append(node('p', 'journal-history-meta', '线：手动记录 · 灰点：设备记录（同一天并存，不互相覆盖）。'));
        const sourceRows = GymRecordCore.bodySourceRows(records, healthData.body, currentProfile, activeField.key).slice(0, 10);
        const list = node('ul', 'journal-set-list');
        for (const row of sourceRows) {
          const manualText = row.manual === null ? '手动未记录' : `手动 ${row.manual} ${activeField.unit}`;
          const deviceText = row.device.length
            ? '设备 ' + row.device.map(hit => `${hit.value} ${activeField.unit}（${hit.source ? (healthSourceLabels[hit.source] ?? hit.source) : '来源未知'}）`).join('、')
            : '设备未记录';
          list.append(node('li', 'journal-set', `${dateLabel(row.day)} · ${manualText} · ${deviceText}`));
        }
        plot.append(node('p', 'journal-history-meta', '来源对照（按日期，最多 10 天）'), list);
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
      void renderConflictVersions();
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
    form.addEventListener('click', event => {
      const button = event.target.closest('[data-clear]');
      if (!button || !canRecord()) return;
      const key = button.dataset.clear;
      const input = fieldsById.get(key);
      if (!input) return;
      if (clearedKeys.has(key)) { clearedKeys.delete(key); input.value = valueFor(baseline, key) ?? ''; }
      else { clearedKeys.add(key); input.value = ''; }
      dirty = true;
      get('discard').hidden = false;
      syncClearButtons();
    });
    // 标记清除后又手动填了值：按填写的值保存，取消清除标记。
    form.addEventListener('input', event => {
      const input = event.target;
      if (!(input instanceof HTMLInputElement)) return;
      const key = [...fieldsById].find(([, el]) => el === input)?.[0];
      if (key && clearedKeys.has(key) && input.value.trim() !== '') { clearedKeys.delete(key); syncClearButtons(); }
    });
    form.addEventListener('submit', event => {
      event.preventDefault();
      if (!date.value || date.value > localDate()) return;
      const values = {};
      for (const field of fields) {
        const input = fieldsById.get(field.key);
        const text = input.value.trim();
        if (!text) {
          values[field.key] = clearedKeys.has(field.key) ? null : valueFor(baseline,field.key);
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
    get('device-refresh').addEventListener('click', () => { void refreshDeviceHealth({ explicit: true }); });
    // Cancelling the local authorization drops only this device's grant and its
    // cached device snapshot. Manual records, synced records and the cloud rows
    // are never touched, so history stays intact and a later read re-authorizes.
    get('device-revoke')?.addEventListener('click', async () => {
      if (!await window.EasyInteraction?.confirm?.('取消本机授权后，这台设备将不再显示设备数据；手动记录与云端历史不会被删除。确定取消？')) return;
      const start = context;
      request?.controller.abort();
      request = null;
      clearGrant();
      try {
        if (start?.kind === 'account') localStorage.removeItem(accountCacheKey(start.owner));
      } catch {}
      healthData = emptyHealth(); cachedAt = null;
      healthError = '';
      healthState = 'revoked';
      revoked = true;
      writeRevoked(true);
      lastRead = 0;
      syncOverview(false);
    });
    window.addEventListener('easy-account-access-change', () => {
      if (healthState === 'expired' && accountCurrent()?.expiresAt > Date.now()) lastRead = 0;
      syncOverview();
    });
    window.addEventListener('online', () => {
      lastRead = 0; lastAttempt = 0; readFailures = 0; clearRetry();
      syncOverview();
    });
    window.addEventListener('offline', () => {
      if (context) {
        resetHealthContext(healthContext());
        syncOverview(false);
      }
    });
    window.addEventListener('easy-sync-conflict', () => { void renderConflictVersions(); });
    function drawOverviewTrend(manual,device){
      const canvas=document.getElementById('ep-body-trend'),note=document.getElementById('ep-body-trend-note'),axis=document.getElementById('ep-body-trend-axis'),from=document.getElementById('ep-body-trend-from'),to=document.getElementById('ep-body-trend-to');if(!canvas)return;
      const cutoff=Date.now()-31*86400000;
      const pointOf=(rows,timeOf)=>rows.map(row=>({t:timeOf(row),w:GymRecordCore.bodyMetricValue(row.weight)}))
        .filter(point=>Number.isFinite(point.t)&&point.t>=cutoff&&point.w!==null).sort((a,b)=>a.t-b.t).slice(-30);
      const manualPoints=pointOf(manual,row=>Date.parse(row.day));
      const devicePoints=pointOf(device,row=>Date.parse(row.measuredAt));
      const points=[...manualPoints,...devicePoints].sort((a,b)=>a.t-b.t);
      const shown=points.length>=2;canvas.hidden=!shown;if(note){note.hidden=!shown;if(!shown)note.textContent='';}
      if(axis)axis.hidden=!shown;
      const ctx=canvas.getContext('2d');if(!ctx)return;ctx.clearRect(0,0,canvas.width,canvas.height);if(!shown||!canvas.getClientRects().length)return;
      const width=Math.max(120,canvas.clientWidth),height=72,ratio=Math.min(3,window.devicePixelRatio||1);canvas.width=Math.round(width*ratio);canvas.height=Math.round(height*ratio);ctx.setTransform(ratio,0,0,ratio,0,0);
      const lo=Math.min(...points.map(x=>x.w)),hi=Math.max(...points.map(x=>x.w)),span=Math.max(1,hi-lo),start=points[0].t,end=points.at(-1).t;
      const root=getComputedStyle(document.documentElement);
      const padX=6,top=10,bottom=height-6;
      const xOf=t=>padX+(width-padX*2)*(end===start?0.5:(t-start)/(end-start)),yOf=w=>bottom-(w-lo)/span*(bottom-top);
      const guide=root.getPropertyValue('--border-subtle').trim()||'#e5e5ea';
      const accent=root.getPropertyValue('--accent-link').trim()||'#0059c6';
      const surface=root.getPropertyValue('--surface').trim()||'#fff';
      // One quiet axis line; the range and extremes stay in the caption instead of drawn text.
      ctx.strokeStyle=guide;ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(padX,bottom+0.5);ctx.lineTo(width-padX,bottom+0.5);ctx.stroke();
      // The device series is the continuous one: a line plus a very light fill under it.
      if(devicePoints.length>=2){
        ctx.save();ctx.beginPath();devicePoints.forEach((p,i)=>{const x=xOf(p.t),y=yOf(p.w);if(i)ctx.lineTo(x,y);else ctx.moveTo(x,y);});
        ctx.lineTo(xOf(devicePoints.at(-1).t),bottom);ctx.lineTo(xOf(devicePoints[0].t),bottom);ctx.closePath();
        ctx.globalAlpha=0.1;ctx.fillStyle=accent;ctx.fill();ctx.restore();
      }
      const line=(rows,dashed)=>{
        if(rows.length<2)return;
        ctx.save();ctx.strokeStyle=accent;ctx.lineWidth=1.8;ctx.lineCap='round';ctx.lineJoin='round';if(dashed)ctx.setLineDash([3,3]);
        ctx.beginPath();rows.forEach((p,i)=>{const x=xOf(p.t),y=yOf(p.w);if(i)ctx.lineTo(x,y);else ctx.moveTo(x,y);});ctx.stroke();ctx.restore();
      };
      line(devicePoints,false);
      // The manual series never pretends to be continuous: it is dashed and hollow.
      line(manualPoints,true);
      const latest=points.at(-1);
      ctx.fillStyle=accent;for(const p of devicePoints){ctx.beginPath();ctx.arc(xOf(p.t),yOf(p.w),p===latest?3.4:2,0,Math.PI*2);ctx.fill();}
      for(const p of manualPoints){ctx.beginPath();ctx.arc(xOf(p.t),yOf(p.w),p===latest?3.4:2.2,0,Math.PI*2);ctx.fillStyle=surface;ctx.fill();ctx.lineWidth=1.6;ctx.strokeStyle=accent;ctx.stroke();}
      const sources=devicePoints.length?' · 手动 '+manualPoints.length+' 次 · 设备 '+devicePoints.length+' 次':'';
      const caption='近 30 天体重趋势'+sources+' · 最低 '+lo.toFixed(1)+' kg · 最高 '+hi.toFixed(1)+' kg';
      if(note)note.textContent=caption;
      canvas.setAttribute('aria-label',caption);
      // The two ends of the time axis are stated under the plot, where they never overlap a point.
      if(from&&to){const dayOf=t=>dateLabel(localDate(new Date(t)));from.textContent=dayOf(points[0].t);to.textContent=dayOf(points.at(-1).t);}
    }
    function syncOverview(refresh=true){
      syncDraftScope();
      const next = healthContext();
      if (!sameContext(context,next)) resetHealthContext(next);
      if(quickOwner&&(quickOwner.profile!==person()?.id||quickOwner.epoch!==window.EasyAccountScope?.epoch||!canRecord()))closeQuick();
      quickButton.hidden=!canRecord();
      const bodyBox=document.getElementById('ep-body-metrics'),sleepBox=document.getElementById('ep-body-health-metrics'),source=document.getElementById('ep-body-source');if(!bodyBox||!sleepBox)return;
      const status = deviceStatus();
      const allowed = status.visible && hasRecords(),profileId=actor(),device=allowed?healthData.body:[];
      let manual=[];
      try{if(profileId)manual=read().filter(row=>row.profileId===profileId&&GymRecordCore.validDate(row.day));}catch{}
      const latest=GymRecordCore.latestBodyMetrics(manual,device,profileId,localDate);
      bodyBox.replaceChildren();sleepBox.replaceChildren();
      const metric=(box,label,value)=>{
        const item=node('div','ep-data-metric');
        item.append(node('span','journal-history-meta',label),node('strong',null,value));
        box.append(item);
      };
      const bodyFields=[...fields,{key:'muscleMass',label:'肌肉量',unit:'kg'},{key:'fatMass',label:'脂肪量',unit:'kg'}];
      // One measurement is one batch: device fields share a batch only when the recorded
      // instant, source and device match, manual fields only when they come from the same day.
      // The batch states its time and source once on its own line, so a narrow column never
      // has to hold a long timestamp underneath every single value.
      const batches=new Map(),unrecorded=[];
      for(const {key,label,unit,group} of bodyFields){
        const hit=latest[key];
        if(!hit){if(group==='body')unrecorded.push({label,unit});continue;}
        const batchKey=hit.source==='device'
          ? JSON.stringify(['device',hit.measuredAt,hit.deviceSource,hit.deviceId])
          : JSON.stringify(['manual',hit.day]);
        if(!batches.has(batchKey))batches.set(batchKey,{
          hit,
          source:hit.source==='device'
            ? (hit.deviceSource ? (healthSourceLabels[hit.deviceSource] ?? hit.deviceSource) : '设备（来源未知）')
            : '手动记录',
          entries:[],
        });
        batches.get(batchKey).entries.push({label,unit,hit});
      }
      const timeOf=hit=>Date.parse(hit.source==='device'?hit.measuredAt:hit.day)||0;
      for(const batch of [...batches.values()].sort((a,b)=>timeOf(b.hit)-timeOf(a.hit))){
        const section=node('div','ep-data-batch');
        const meta=node('p','journal-history-meta ep-data-batch-meta');
        meta.append(
          node('span',null,batch.hit.source==='device'?healthRecordedTimeLabel(batch.hit.measuredAt):dateLabel(batch.hit.day)),
          node('span',null,batch.source),
        );
        const grid=node('div','ep-data-batch-grid');
        for(const entry of batch.entries)metric(grid,entry.label,window.EasyPresentation.quantity(entry.hit.value,entry.unit));
        section.append(meta,grid);
        bodyBox.append(section);
      }
      if(unrecorded.length){
        const section=node('div','ep-data-batch'),grid=node('div','ep-data-batch-grid');
        for(const entry of unrecorded)metric(grid,entry.label,'未记录');
        section.append(grid);
        bodyBox.append(section);
      }
      drawOverviewTrend(manual,device);
      const sleep=allowed?healthData.daily.find(x=>x.sleepMin>0):null,heart=allowed?healthData.daily.find(x=>x.restingHr!=null):null;
      const showDevice=sleep||heart||Object.values(latest).some(hit=>hit.source==='device');
      source.textContent=showDevice?[
        navigator.onLine===false?'离线缓存':status.state==='failed'?'上次缓存':'',
        healthData.lastSyncAt?'更新 '+healthTimeLabel(healthData.lastSyncAt):'',
      ].filter(Boolean).join(' · '):'';
      source.hidden=!source.textContent;
      if(sleep)metric(sleepBox,'睡眠 · '+dateLabel(sleep.date),healthSleepText(sleep.sleepMin));
      if(heart)metric(sleepBox,'静息心率 · '+dateLabel(heart.date),window.EasyPresentation.quantity(heart.restingHr,'bpm'));
      sleepBox.hidden=!sleep&&!heart;
      renderDevice();
      const due=!lastRead||Date.now()-lastRead>300000;
      const retryDue=readFailures>0&&Date.now()-lastAttempt>retryDelay();
      if(refresh && context && (due||retryDue)) void refreshDeviceHealth();
    }
    document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')syncOverview();});
    return {syncOverview,deviceStatus,deviceBodyRecords,openQuick,openPreferred:()=>setMeasurementMode('device'),render, setDay: selectDay, captureDate:()=>draftDay, hasDrafts: () => dirty || saving || Boolean(deleteDay), writing: () => saving };
  }

  window.GymMeasurements = { mount, fields };
})();
