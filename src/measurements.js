(() => {
  const storageKey = 'gym-map-measurements-v1';
  const fields = [
    ['chest', '胸围'],
    ['waist', '腰围'],
    ['hips', '臀围'],
  ];
  const valueFor = (entry, key) => entry?.[key] ?? null;

  function mount({ element, person, canRecord, localDate, dateLabel, drawChart }) {
    element.innerHTML = `
      <section class="journal-card measure-entry">
        <div class="journal-card-head">
          <div>
            <h2 id="journal-measurements-title" tabindex="-1">三围</h2>
            <p class="journal-history-meta" id="measure-person"></p>
          </div>
          <span class="journal-badge">仅保存在此浏览器</span>
        </div>
        <form class="journal-form" id="measure-form">
          <div class="journal-field">
            <label for="measure-date">测量日期</label>
            <input id="measure-date" type="date" required>
          </div>
          <div class="measure-values">
            ${fields.map(([id, name]) => `
              <div class="journal-field">
                <label for="measure-${id}">${name}（cm）</label>
                <input id="measure-${id}" type="number" min="0.1" max="999.9" step="0.1" inputmode="decimal" placeholder="—">
              </div>
            `).join('')}
          </div>
          <div class="journal-actions">
            <button class="journal-primary" id="measure-save" type="submit">保存三围</button>
            <button class="journal-quiet" id="measure-today" type="button" hidden>回到今天</button>
          </div>
        </form>
        <p class="journal-feedback" id="measure-feedback" role="status"></p>
      </section>
      <section class="journal-card measure-history">
        <div class="journal-card-head"><h3>三围变化</h3></div>
        <div class="measure-metrics journal-actions" role="group" aria-label="选择围度">
          ${fields.map(([id, name]) => `<button class="journal-quiet" type="button" data-metric="${id}" aria-pressed="false">${name}</button>`).join('')}
        </div>
        <div id="measure-chart" class="measure-chart"></div>
        <div class="journal-card-head">
          <h3>测量记录</h3>
          <button class="journal-quiet" id="measure-export" type="button">导出 CSV</button>
        </div>
        <div id="measure-list"></div>
      </section>`;

    const get = id => element.querySelector('#measure-' + id);
    const form = get('form');
    const date = get('date');
    const fieldsById = new Map(fields.map(([key]) => [key, get(key)]));
    let currentProfile = '';
    let metric = 'chest';
    let baseline = null;
    let deleteDay = '';
    let saving = false;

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
      const records = JSON.parse(localStorage.getItem(storageKey) ?? '[]');
      if (!Array.isArray(records)) throw new Error('三围数据无法读取。');
      return records;
    }

    function sameValues(first, second) {
      return fields.every(([key]) => valueFor(first, key) === valueFor(second, key));
    }

    function selectDay(day) {
      date.value = day;
      date.max = localDate();
      get('today').hidden = day === date.max;
      deleteDay = '';
      try {
        baseline = read().find(item => item.profileId === currentProfile && item.day === day) ?? null;
        for (const [key, field] of fieldsById) field.value = valueFor(baseline, key) ?? '';
        get('save').textContent = baseline ? '保存修改' : '保存三围';
        message('');
      } catch {
        baseline = null;
        for (const field of fieldsById.values()) field.value = '';
        message('当前浏览器的三围记录无法读取。', true);
      }
    }

    function updateRecords(records, profileId, day, values, expected) {
      const current = records.find(item => item.profileId === profileId && item.day === day) ?? null;
      if (!sameValues(current, expected)) throw new Error('当天记录已在另一标签页更改，请重新选择日期后再保存。');
      const remaining = records.filter(item => item !== current);
      if (values) remaining.push({ ...values, profileId, day });
      localStorage.setItem(storageKey, JSON.stringify(remaining));
    }

    async function write(day, values, expected) {
      if (saving || !currentProfile || !canRecord()) return;
      const profileId = currentProfile;
      saving = true;
      get('save').disabled = true;
      try {
        const update = () => {
          if (person()?.id !== profileId || !canRecord()) throw new Error('训练人已切换，请核对后重试。');
          updateRecords(read(), profileId, day, values, expected);
        };
        if (navigator.locks?.request) await navigator.locks.request(storageKey, update);
        else update();
        if (currentProfile === profileId) {
          selectDay(day);
          render();
          message(values ? '三围已保存在此浏览器。' : '已删除这一天的三围。');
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
        metric = 'chest';
        selectDay(localDate());
      }
      get('person').textContent = profile?.name ?? '请先选择训练人';
      form.hidden = !canRecord();
      date.max = localDate();
      let records = [];
      try {
        records = profileRecords();
      } catch {
        message('无法读取当前浏览器的三围记录。', true);
      }
      get('export').disabled = !records.length;
      const plot = get('chart');
      plot.replaceChildren();
      const readings = records.filter(item => item[metric] != null).slice().reverse();
      const name = fields.find(([key]) => key === metric)[1];
      const latest = readings.at(-1);
      for (const button of element.querySelectorAll('[data-metric]')) {
        button.setAttribute('aria-pressed', String(button.dataset.metric === metric));
      }
      if (latest) {
        const previous = readings.at(-2);
        const change = previous ? Number((latest[metric] - previous[metric]).toFixed(1)) : null;
        const difference = change === null ? '首次记录' : `较上次 ${change > 0 ? '+' : ''}${change} cm`;
        plot.append(node('p', 'journal-trend-summary', `${name} ${latest[metric]} cm · ${difference}`),
          node('p', 'journal-history-meta', `最近测量 · ${dateLabel(latest.day)}`),
          drawChart(readings, { unit: 'cm', value: item => item[metric] }));
      } else {
        plot.append(node('p', 'journal-empty', `暂无${name}记录。`));
      }

      const list = get('list');
      list.replaceChildren();
      if (!records.length) list.append(node('p', 'journal-empty', '还没有三围记录。可先填一项。'));
      for (const record of records) {
        const row = node('div', 'measure-row');
        row.append(node('strong', null, dateLabel(record.day)));
        const values = fields.filter(([key]) => record[key] != null)
          .map(([key, label]) => `${label} ${record[key]} cm`);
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
          if (deleteDay === record.day) actions.append(makeButton('确认删除', 'confirm'), makeButton('取消', 'cancel'));
          else actions.append(makeButton('删除', 'delete'));
          row.append(actions);
        }
        list.append(row);
      }
    }

    date.addEventListener('change', () => {
      if (date.value && date.value <= localDate()) selectDay(date.value);
      render();
    });
    get('today').addEventListener('click', () => selectDay(localDate()));
    form.addEventListener('submit', event => {
      event.preventDefault();
      if (!date.value || date.value > localDate()) return;
      const values = Object.fromEntries([...fieldsById].map(([key, field]) => [key, field.value ? field.valueAsNumber : null]));
      if (fields.every(([key]) => values[key] === null)) return message('请至少填写一项围度。', true);
      void write(date.value, values, baseline);
    });
    element.querySelector('.measure-metrics').addEventListener('click', event => {
      const button = event.target.closest('[data-metric]');
      if (button) {
        metric = button.dataset.metric;
        render();
      }
    });
    GymCatalog.attachSwipe?.(get('chart'), {
      canHorizontal(dx) {
        const idx = fields.findIndex(([key]) => key === metric);
        return (dx < 0 && idx < fields.length - 1) || (dx > 0 && idx > 0);
      },
      onHorizontal(delta) {
        const idx = fields.findIndex(([key]) => key === metric);
        const next = fields[idx + delta]?.[0];
        if (!next) return;
        metric = next;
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
        date.focus();
      } else if (action === 'confirm') {
        try {
          const record = profileRecords().find(item => item.day === day);
          if (record) void write(day, null, record);
        } catch {
          message('无法读取三围记录，请重试。', true);
        }
      } else {
        deleteDay = action === 'delete' ? day : '';
        render();
      }
    });
    get('export').addEventListener('click', () => {
      try {
        const rows = [['日期', ...fields.map(([, label]) => label + '（cm）')]];
        for (const item of profileRecords()) rows.push([item.day, ...fields.map(([key]) => item[key] ?? '')]);
        const content = '\uFEFF' + rows.map(row => row.join(',')).join('\r\n');
        const url = URL.createObjectURL(new Blob([content], { type: 'text/csv;charset=utf-8' }));
        const link = node('a');
        link.href = url;
        link.download = '三围记录.csv';
        element.append(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      } catch {
        message('无法导出三围记录。', true);
      }
    });
    window.addEventListener('storage', event => {
      if (event.key === storageKey && !element.hidden) render();
    });
    return { render };
  }

  window.GymMeasurements = { mount };
})();
