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
      </section>`;

    const get = id => element.querySelector('#measure-' + id);
    const form = get('form');
    const date = get('date');
    const fieldsById = new Map(fields.map(field => [field.key, get(field.key)]));
    let currentProfile = '';
    let metric = 'weight';
    let baseline = null;
    let dirty = false;
    let deleteDay = '';
    let saving = false;
    const draftStorage=reg?.measureDrafts||'easy-pro-measure-drafts-v1';
    let draftDay='';
    const drafts=new Map();
    try{const rows=JSON.parse(localStorage.getItem(draftStorage)||'[]');if(Array.isArray(rows))for(const row of rows)if(Array.isArray(row)&&row.length===2&&typeof row[0]==='string'&&row[1]&&typeof row[1]==='object')drafts.set(row[0],row[1]);}catch{}
    const draftId=(id=currentProfile,day=draftDay)=>JSON.stringify([id,day]);
    function persistDrafts(){try{localStorage.setItem(draftStorage,JSON.stringify([...drafts]));}catch{window.dispatchEvent(new Event('easy-storage-warning'));message('身体草稿暂存在当前页面，无法写入本机。',true);}}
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
      const records = JSON.parse(localStorage.getItem(measureStorageKey) ?? '[]');
      if (!Array.isArray(records)) throw new Error('身体数据无法读取。');
      return records;
    }

    function sameValues(first, second) {
      return fields.every(field => valueFor(first, field.key) === valueFor(second, field.key));
    }

    const metricStorage = reg?.measureMetric || 'easy-pro-measure-metric-v1';
    function readSavedMetric(id) {
      try {
        const m = JSON.parse(localStorage.getItem(metricStorage) || '{}')[id];
        return fields.some(f => f.key === m) ? m : 'weight';
      } catch { return 'weight'; }
    }
    function writeSavedMetric(id, m) {
      try {
        const map = JSON.parse(localStorage.getItem(metricStorage) || '{}') || {};
        map[id] = m;
        localStorage.setItem(metricStorage, JSON.stringify(map));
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
      localStorage.setItem(measureStorageKey, JSON.stringify(remaining));
    }

    async function write(day, values, expected) {
      if (saving || !currentProfile || !canRecord()) return;
      const profileId = currentProfile;
      saving = true;
      get('save').disabled = true;
      try {
        if (writeEntry) {
          const ok = await writeEntry(profileId, day, values, expected);
          if (!ok) return;
        } else {
          const update = () => {
            if (person()?.id !== profileId || !canRecord()) throw new Error('训练人已切换，请核对后重试。');
            updateRecords(read(), profileId, day, values, expected);
          };
          if (navigator.locks?.request) await navigator.locks.request(measureStorageKey, update);
          else update();
        }
        if(values)clearDraft(profileId,day);
        if (currentProfile === profileId && draftDay===day) {
          selectDay(day);
          render();
          message(values ? '已保存' : '已删除');
        }
      } catch (error) {
        message(error instanceof DOMException ? '保存失败，请检查浏览器存储设置。' : error.message, true);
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
    return { render, setDay: selectDay, captureDate:()=>draftDay, hasDrafts: () => dirty || saving || Boolean(deleteDay) };
  }

  window.GymMeasurements = { mount, fields };
})();
