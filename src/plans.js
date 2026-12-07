(() => {
  const dayNames = ['', '周一', '周二', '周三', '周四', '周五', '周六', '周日'];
  const shortDayNames = ['', '一', '二', '三', '四', '五', '六', '日'];
  const categoryOptions = ['胸', '背', '肩', '腿', '臀', '腹', '臂', '综合', '休息'];

  function cloneDays(days) {
    return Object.fromEntries(
      Object.entries(days).map(([key, item]) => [key, {
        ...item,
        moves: (item.moves ?? []).map(move => ({ ...move })),
      }]),
    );
  }

  function profileTemplateKey(profile) {
    const name = profile?.name?.trim() ?? '';
    if (name.includes('玉')) return 'yu';
    if (name.includes('何')) return 'he';
    return 'balanced';
  }

  const templates = {
    he: {
      insightTitle: '上周训练分析与优化（何 · 11/30–12/06）',
      insights: [
        '上周一腿只做了 5 组后半途转去卧推，周二紧接着又推胸，且周四推肩后周五立刻再次卧推+推肩，肩胸连续负荷偏重。',
        '优化后：周一专注下肢不夹卧推；周二胸+三头与周五肩隔开 72 小时恢复；周四专攻背+二头，周末安排球类有氧与称重打卡。',
      ],
      days: {
        1: {
          title: '下肢力量 + 核心',
          category: '腿',
          note: '接续周一练腿习惯并补足完整容量，不穿插卧推，让明天胸日推得更稳。',
          moves: [
            { id: 'preset:leg-press', name: '倒蹬', target: '4 组 · 60–80 kg × 10–12 次' },
            { id: 'preset:leg-extension', name: '坐姿腿屈伸', target: '3 组 · 12–15 次' },
            { id: 'equipment:eq-41', name: '俯卧腿弯举', target: '3 组 · 10–12 次' },
            { id: 'equipment:eq-09', name: '器械举腿', target: '3 组 · 12–15 次' },
          ],
          sportSuggestion: '',
          bodyCheck: false,
        },
        2: {
          title: '胸 + 三头肌',
          category: '胸',
          note: '周二把平板推、夹胸与臂屈伸一次练透，周五再练肩可充分错峰恢复。',
          moves: [
            { id: 'preset:bench-press', name: '平板杠铃卧推', target: '4 组 · 30–50 kg × 8–10 次' },
            { id: 'preset:pec-deck-fly', name: '器械夹胸', target: '3 组 · 35–40 kg × 10–12 次' },
            { id: 'preset:dumbbell-incline-press', name: '上斜哑铃卧推', target: '3 组 · 10–12 次' },
            { id: 'preset:dumbbell-extension', name: '哑铃颈后臂屈伸', target: '3 组 · 10–12 kg × 12 次' },
          ],
          sportSuggestion: '',
          bodyCheck: false,
        },
        3: {
          title: '其它运动 / 主动恢复',
          category: '休息',
          note: '周中给关节与神经系统减压，打一场羽毛球/网球或做拉伸放松都很合适。',
          moves: [],
          sportSuggestion: '羽毛球',
          bodyCheck: false,
        },
        4: {
          title: '背 + 二头肌',
          category: '背',
          note: '延续周四练背好状态，加入坐姿划船补厚度，接弯举顺手完成拉力链条。',
          moves: [
            { id: 'preset:lat-pulldown', name: '高位下拉', target: '4 组 · 20–23.5 kg × 10–12 次' },
            { id: 'preset:chest-supported-row', name: '胸托划船', target: '4 组 · 每侧 10–20 kg × 10–12 次' },
            { id: 'preset:seated-cable-row', name: '坐姿绳索划船', target: '3 组 · 12 次' },
            { id: 'preset:barbell-curl', name: '杠铃弯举', target: '3 组 · 15–20 kg × 10–12 次' },
            { id: 'preset:hammer-curl', name: '哑铃锤式弯举', target: '3 组 · 每只 8 kg × 12 次' },
          ],
          sportSuggestion: '',
          bodyCheck: false,
        },
        5: {
          title: '肩部立体 + 后束',
          category: '肩',
          note: '把上周四的推肩和上周五的反向飞鸟合到周五专攻，前中后束一次均衡。',
          moves: [
            { id: 'preset:dumbbell-shoulder-press', name: '坐姿哑铃推肩', target: '4 组 · 每只 10–15 kg × 10–12 次' },
            { id: 'preset:cable-lateral-raise', name: '绳索侧平举', target: '4 组 · 12–15 次' },
            { id: 'preset:machine-reverse-fly', name: '反向飞鸟', target: '3 组 · 25–35 kg × 12–15 次' },
            { id: 'preset:face-pull', name: '绳索面拉', target: '3 组 · 15 次' },
          ],
          sportSuggestion: '',
          bodyCheck: false,
        },
        6: {
          title: '球类运动 / 自由补练',
          category: '综合',
          note: '优先约网球或羽毛球提升心肺；若不去打球可回健身房补 2–3 个臀腿或核心动作。',
          moves: [],
          sportSuggestion: '网球',
          bodyCheck: false,
        },
        7: {
          title: '完全休息 + 身体打卡',
          category: '休息',
          note: '周日好好休息超量恢复，建议早起空腹称重并更新一次体脂率与三围曲线。',
          moves: [],
          sportSuggestion: '',
          bodyCheck: true,
        },
      },
    },
    yu: {
      insightTitle: '上周训练分析与优化（玉 · 11/30–12/06）',
      insights: [
        '上周四一次性叠加了背+肩+8组臀桥+8组腿屈伸，总量偏重；而周五又在推肩次日连续做卧推与推肩，上下肢分布不够均匀。',
        '优化后：把臀桥与腿屈伸前移到周一专攻臀腿；周二轻推胸与三头；周三普拉提舒缓；周四精简练背每项 3–4 组；周五雕琢肩与臀中肌。',
      ],
      days: {
        1: {
          title: '臀腿塑形主练日',
          category: '臀',
          note: '把周四分担过来的臀桥与腿屈伸放在周一专攻，精力集中、线条效率更高。',
          moves: [
            { id: 'equipment:eq-16', name: '器械臀桥', target: '4 组 · 12–15 次' },
            { id: 'preset:leg-press', name: '倒蹬', target: '4 组 · 40–60 kg × 10–12 次' },
            { id: 'preset:leg-extension', name: '坐姿腿屈伸', target: '3 组 · 15–20 kg × 12–15 次' },
            { id: 'preset:hip-abduction', name: '坐姿髋外展', target: '3 组 · 15 次' },
          ],
          sportSuggestion: '',
          bodyCheck: false,
        },
        2: {
          title: '胸部体态 + 三头收紧',
          category: '胸',
          note: '中等负荷完成上肢推力与夹胸，和周五肩日保持 72 小时恢复间隔。',
          moves: [
            { id: 'preset:bench-press', name: '平板杠铃卧推', target: '3 组 · 空杆／每侧 2.5 kg × 10–12 次' },
            { id: 'preset:cable-fly', name: '飞鸟夹胸', target: '3 组 · 10–15 kg × 12–15 次' },
            { id: 'preset:dumbbell-extension', name: '哑铃颈后臂屈伸', target: '3 组 · 每只 6 kg × 12 次' },
          ],
          sportSuggestion: '',
          bodyCheck: false,
        },
        3: {
          title: '普拉提 / 核心与柔韧',
          category: '休息',
          note: '周中安排一节普拉提或瑜伽，提升核心控制与体态延展，不给肩肘额外压力。',
          moves: [],
          sportSuggestion: '普拉提',
          bodyCheck: false,
        },
        4: {
          title: '背部线条 + 手臂',
          category: '背',
          note: '聚焦上背与肩胛稳定，每项控在 3–4 组标准质量，不再堆出 8–12 组疲劳组。',
          moves: [
            { id: 'preset:lat-pulldown', name: '高位下拉', target: '4 组 · 9.5–20 kg × 10–12 次' },
            { id: 'preset:chest-supported-row', name: '胸托划船', target: '3 组 · 每侧 5–10 kg × 12 次' },
            { id: 'preset:seated-cable-row', name: '坐姿绳索划船', target: '3 组 · 6–13 kg × 12 次' },
            { id: 'preset:barbell-curl', name: '弯举（哑铃/固定杠铃）', target: '3 组 · 4–8 kg × 12 次' },
          ],
          sportSuggestion: '',
          bodyCheck: false,
        },
        5: {
          title: '肩部改善 + 臀外展',
          category: '肩',
          note: '结合上周五成效不错的反向飞鸟与器械推肩，打造圆肩改善与饱满侧束。',
          moves: [
            { id: 'equipment:eq-11', name: '器械推肩', target: '3 组 · 8–12 kg × 12 次' },
            { id: 'preset:machine-lateral-raise', name: '器械侧平举', target: '3 组 · 12–15 次' },
            { id: 'preset:machine-reverse-fly', name: '反向飞鸟', target: '3 组 · 10–15 kg × 12–15 次' },
            { id: 'preset:hip-abduction', name: '坐姿髋外展', target: '3 组 · 15–20 次' },
          ],
          sportSuggestion: '',
          bodyCheck: false,
        },
        6: {
          title: '羽毛球 / 网球 / 户外',
          category: '综合',
          note: '和同伴打球或做轻松有氧 45–60 分钟，顺手记入“其它运动”。',
          moves: [],
          sportSuggestion: '羽毛球',
          bodyCheck: false,
        },
        7: {
          title: '休息恢复 + 身体数据',
          category: '休息',
          note: '周日好好睡眠休息，早起记录一次体重、体脂率与胸/腰/臀围度变化。',
          moves: [],
          sportSuggestion: '',
          bodyCheck: true,
        },
      },
    },
    balanced: {
      insightTitle: '周一到周日均衡训练推荐',
      insights: [
        '推（胸/肩）、拉（背）、下肢（臀腿）错开排布，中间穿插其它运动与恢复日。',
      ],
      days: {
        1: {
          title: '下肢力量 + 臀腿',
          category: '腿',
          note: '深蹲或倒蹬搭配腿屈伸与腿弯举，夯实下肢基础力量。',
          moves: [
            { id: 'preset:leg-press', name: '倒蹬', target: '4 组 × 10–12 次' },
            { id: 'preset:leg-extension', name: '坐姿腿屈伸', target: '3 组 × 12–15 次' },
            { id: 'equipment:eq-41', name: '俯卧腿弯举', target: '3 组 × 12 次' },
          ],
          sportSuggestion: '',
          bodyCheck: false,
        },
        2: {
          title: '胸 + 三头',
          category: '胸',
          note: '复合推胸动作搭配夹胸与臂屈伸。',
          moves: [
            { id: 'preset:bench-press', name: '平板杠铃卧推', target: '4 组 × 8–12 次' },
            { id: 'preset:pec-deck-fly', name: '器械夹胸', target: '3 组 × 12 次' },
            { id: 'preset:triceps-pushdown', name: '绳索下压', target: '3 组 × 12–15 次' },
          ],
          sportSuggestion: '',
          bodyCheck: false,
        },
        3: {
          title: '其它运动 / 普拉提',
          category: '休息',
          note: '安排球类、普拉提、游泳或拉伸恢复。',
          moves: [],
          sportSuggestion: '普拉提',
          bodyCheck: false,
        },
        4: {
          title: '背 + 二头',
          category: '背',
          note: '垂直下拉配合水平划船，最后收尾弯举。',
          moves: [
            { id: 'preset:lat-pulldown', name: '高位下拉', target: '4 组 × 10–12 次' },
            { id: 'preset:chest-supported-row', name: '胸托划船', target: '3 组 × 10–12 次' },
            { id: 'preset:barbell-curl', name: '杠铃弯举', target: '3 组 × 10–12 次' },
          ],
          sportSuggestion: '',
          bodyCheck: false,
        },
        5: {
          title: '肩 + 后束 + 核心',
          category: '肩',
          note: '推肩配侧平举与反向飞鸟，立体练全肩部三束。',
          moves: [
            { id: 'preset:dumbbell-shoulder-press', name: '坐姿哑铃推肩', target: '4 组 × 10–12 次' },
            { id: 'preset:cable-lateral-raise', name: '绳索侧平举', target: '3 组 × 12–15 次' },
            { id: 'preset:machine-reverse-fly', name: '反向飞鸟', target: '3 组 × 12–15 次' },
          ],
          sportSuggestion: '',
          bodyCheck: false,
        },
        6: {
          title: '球类 / 户外有氧',
          category: '综合',
          note: '羽毛球、网球或慢跑，提升心肺耐力。',
          moves: [],
          sportSuggestion: '羽毛球',
          bodyCheck: false,
        },
        7: {
          title: '休息 + 身体打卡',
          category: '休息',
          note: '充分休息并记录本周体重、体脂率与三围。',
          moves: [],
          sportSuggestion: '',
          bodyCheck: true,
        },
      },
    },
  };

  function weekdayNumber(isoDay) {
    const [year, month, date] = isoDay.split('-').map(Number);
    const jsDay = new Date(year, month - 1, date).getDay();
    return jsDay === 0 ? 7 : jsDay;
  }

  function currentWeekDates(todayIso, localDate) {
    const [year, month, date] = todayIso.split('-').map(Number);
    const dow = weekdayNumber(todayIso);
    const dates = {};
    for (let w = 1; w <= 7; w++) {
      dates[w] = localDate(new Date(year, month - 1, date + (w - dow)));
    }
    return dates;
  }

  function getTemplate(profile) {
    return templates[profileTemplateKey(profile)] ?? templates.balanced;
  }

  function getWeekPlan(profile, customPlan) {
    const base = getTemplate(profile);
    const days = cloneDays(base.days);
    if (customPlan?.days && typeof customPlan.days === 'object') {
      for (let w = 1; w <= 7; w++) {
        const override = customPlan.days[String(w)] ?? customPlan.days[w];
        if (override && typeof override === 'object') {
          days[w] = {
            title: String(override.title ?? days[w].title),
            category: String(override.category ?? days[w].category),
            note: String(override.note ?? ''),
            moves: Array.isArray(override.moves) ? override.moves.map(m => ({ ...m })) : days[w].moves,
            sportSuggestion: String(override.sportSuggestion ?? ''),
            bodyCheck: Boolean(override.bodyCheck),
          };
        }
      }
    }
    return {
      isCustom: Boolean(customPlan),
      insightTitle: base.insightTitle,
      insights: base.insights,
      days,
    };
  }

  function getDayPlan(profile, customPlan, weekday) {
    const week = getWeekPlan(profile, customPlan);
    return {
      weekday,
      dayName: dayNames[weekday] ?? '今天',
      ...(week.days[weekday] ?? week.days[1]),
    };
  }

  function mount({
    element,
    person,
    canRecord,
    localDate,
    dateLabel,
    allMovements,
    readCustomPlan,
    saveCustomPlan,
    weekProgress,
    onStartMove,
    onOpenSport,
    onOpenBody,
    onShowMapCategory,
  }) {
    element.innerHTML = `
      <details class="journal-card plan-insight" id="plan-insight">
        <summary id="plan-insight-title"></summary>
        <ul class="plan-insight-list" id="plan-insight-list"></ul>
      </details>
      <section class="journal-card plan-day-card" aria-labelledby="plan-day-title">
        <div class="plan-week-strip" id="plan-week-strip" role="tablist" aria-label="选择星期"></div>
        <div id="plan-day-body" class="plan-day-body">
          <div class="journal-card-head plan-day-head">
            <div>
              <p class="journal-history-meta" id="plan-day-meta"></p>
              <h2 id="plan-day-title" tabindex="-1"></h2>
            </div>
            <div class="journal-actions">
              <button class="journal-quiet" type="button" id="plan-map-category" hidden>看地图器械</button>
              <button class="journal-quiet" type="button" id="plan-edit-day">编辑</button>
            </div>
          </div>
          <p class="plan-day-note" id="plan-day-note"></p>
          <div id="plan-day-progress" class="plan-day-progress" hidden></div>
          <div id="plan-moves-list" class="plan-moves-list"></div>
          <div id="plan-quick-actions" class="journal-actions plan-quick-actions"></div>
        </div>
      </section>
      <section class="journal-card plan-overview-card" aria-labelledby="plan-overview-heading">
        <div class="journal-card-head">
          <div>
            <h3 id="plan-overview-heading">周一到周日一览</h3>
            <p class="journal-history-meta" id="plan-overview-meta"></p>
          </div>
          <button class="journal-quiet" type="button" id="plan-reset-template" hidden>恢复推荐模板</button>
        </div>
        <div id="plan-overview-list" class="plan-overview-list"></div>
      </section>
      <dialog class="journal-picker journal-plan-dialog" id="plan-editor" aria-labelledby="plan-editor-title">
        <div class="journal-picker-head">
          <h2 id="plan-editor-title">编辑当天计划</h2>
          <button class="journal-quiet" type="button" id="plan-close-editor">关闭</button>
        </div>
        <form class="journal-form" id="plan-editor-form">
          <div class="measure-body-grid">
            <div class="journal-field">
              <label for="plan-edit-title">今日主题</label>
              <input id="plan-edit-title" type="text" maxlength="32" required>
            </div>
            <div class="journal-field">
              <label for="plan-edit-category">主练部位</label>
              <select id="plan-edit-category">
                ${categoryOptions.map(c => `<option value="${c}">${c === '休息' ? '休息 / 其它运动' : c}</option>`).join('')}
              </select>
            </div>
          </div>
          <div class="journal-field">
            <label for="plan-edit-note">优化提示 / 安排说明 <small>选填</small></label>
            <textarea id="plan-edit-note" rows="2" maxlength="140"></textarea>
          </div>
          <div class="journal-field">
            <label for="plan-edit-add-move">添加计划动作</label>
            <div class="journal-inline-form plan-add-move-row">
              <select id="plan-edit-add-move"></select>
              <button class="journal-quiet" type="button" id="plan-edit-add-btn">添加</button>
            </div>
          </div>
          <div id="plan-edit-moves" class="plan-edit-moves"></div>
          <div class="measure-body-grid">
            <div class="journal-field">
              <label for="plan-edit-sport">推荐其它运动 <small>选填</small></label>
              <input id="plan-edit-sport" type="text" maxlength="24" placeholder="如：羽毛球 / 网球 / 普拉提">
            </div>
            <label class="plan-check-label">
              <input id="plan-edit-bodycheck" type="checkbox"> 提醒记录体重 / 体脂 / 三围
            </label>
          </div>
          <div class="journal-actions">
            <button class="journal-primary" type="submit" id="plan-save-day">保存并同步计划</button>
          </div>
          <p class="journal-feedback" id="plan-editor-feedback" role="status"></p>
        </form>
      </dialog>`;

    const get = id => element.querySelector('#' + id);
    let selectedWeekday = weekdayNumber(localDate());
    let editingMoves = [];
    let saving = false;

    function node(tag, className, text) {
      const item = document.createElement(tag);
      if (className) item.className = className;
      if (text !== undefined) item.textContent = text;
      return item;
    }

    function stepDay(delta) {
      const next = selectedWeekday + delta;
      if (next < 1 || next > 7) return;
      selectedWeekday = next;
      render();
      GymCatalog.animateSlide?.(get('plan-day-body'), delta);
    }

    function formatProgressText(progress) {
      if (!progress) return '';
      const parts = [];
      if (progress.setCount) parts.push(`已完成 ${progress.moveCount} 动作 ${progress.setCount} 组`);
      if (progress.sportNames?.length) parts.push(progress.sportNames.join('、'));
      if (progress.bodyLogged) parts.push('已记身体数据');
      return parts.join(' · ');
    }

    function renderEditMoves() {
      const container = get('plan-edit-moves');
      container.replaceChildren();
      if (!editingMoves.length) {
        container.append(node('p', 'journal-empty', '当天未选具体力量动作（可设为休息日或其它运动）。'));
        return;
      }
      editingMoves.forEach((move, idx) => {
        const row = node('div', 'plan-edit-move-row');
        row.append(node('strong', null, move.name));
        const target = node('input');
        target.type = 'text';
        target.maxLength = 40;
        target.placeholder = '目标组数/重量（如 4组 · 10-12次）';
        target.value = move.target ?? '';
        target.dataset.editMoveIdx = String(idx);
        const del = node('button', 'journal-quiet', '移除');
        del.type = 'button';
        del.dataset.removeMoveIdx = String(idx);
        row.append(target, del);
        container.append(row);
      });
    }

    function openEditor() {
      const profile = person();
      if (!profile || !canRecord()) return;
      const customPlan = readCustomPlan(profile.id);
      const dayPlan = getDayPlan(profile, customPlan, selectedWeekday);
      get('plan-editor-title').textContent = `${profile.name} · 编辑${dayNames[selectedWeekday]}计划`;
      get('plan-edit-title').value = dayPlan.title;
      get('plan-edit-category').value = categoryOptions.includes(dayPlan.category) ? dayPlan.category : '综合';
      get('plan-edit-note').value = dayPlan.note ?? '';
      get('plan-edit-sport').value = dayPlan.sportSuggestion ?? '';
      get('plan-edit-bodycheck').checked = Boolean(dayPlan.bodyCheck);
      get('plan-editor-feedback').textContent = '';

      const moveSelect = get('plan-edit-add-move');
      moveSelect.replaceChildren();
      const seen = new Set();
      for (const item of allMovements()) {
        if (seen.has(item.id)) continue;
        seen.add(item.id);
        const opt = node('option', null, item.code ? `${item.code} · ${item.name}` : item.name);
        opt.value = item.id;
        moveSelect.append(opt);
      }

      editingMoves = dayPlan.moves.map(m => ({ ...m }));
      renderEditMoves();
      get('plan-editor').showModal();
    }

    function render() {
      if (element.hidden) return;
      const profile = person();
      const todayIso = localDate();
      const todayDow = weekdayNumber(todayIso);
      const weekDates = currentWeekDates(todayIso, localDate);
      const customPlan = profile ? readCustomPlan(profile.id) : null;
      const week = getWeekPlan(profile, customPlan);
      const progressByDow = profile ? weekProgress(profile.id, weekDates) : {};

      get('plan-insight-title').textContent = week.insightTitle;
      const insightList = get('plan-insight-list');
      insightList.replaceChildren();
      for (const line of week.insights) insightList.append(node('li', null, line));

      const strip = get('plan-week-strip');
      strip.replaceChildren();
      for (let w = 1; w <= 7; w++) {
        const prog = progressByDow[w];
        const done = Boolean(prog && (prog.setCount || prog.sportNames?.length || prog.bodyLogged));
        const btn = node('button', 'plan-week-tab');
        btn.type = 'button';
        btn.setAttribute('role', 'tab');
        btn.dataset.weekday = String(w);
        btn.setAttribute('aria-selected', String(w === selectedWeekday));
        btn.dataset.today = String(w === todayDow);
        btn.dataset.done = String(done);
        btn.append(node('span', 'plan-week-char', shortDayNames[w]));
        btn.append(node('small', 'plan-week-sub', w === todayDow ? '今天' : (done ? '✓' : week.days[w].category)));
        strip.append(btn);
      }

      const active = week.days[selectedWeekday];
      const activeDate = weekDates[selectedWeekday];
      const isToday = selectedWeekday === todayDow;
      get('plan-day-meta').textContent = `${dayNames[selectedWeekday]} · ${dateLabel(activeDate)}${isToday ? ' · 今天' : ''}`;
      get('plan-day-title').textContent = active.title;
      get('plan-day-note').textContent = active.note ?? '';
      get('plan-day-note').hidden = !active.note;

      const mapBtn = get('plan-map-category');
      const mappable = active.category && active.category !== '休息';
      mapBtn.hidden = !mappable;
      if (mappable) mapBtn.textContent = `地图高亮·${active.category}`;
      get('plan-edit-day').disabled = !canRecord();

      const progressLine = formatProgressText(progressByDow[selectedWeekday]);
      const progBox = get('plan-day-progress');
      progBox.hidden = !progressLine;
      progBox.textContent = progressLine ? `本周${dayNames[selectedWeekday]}已打卡：${progressLine}` : '';

      const movesBox = get('plan-moves-list');
      movesBox.replaceChildren();
      for (const move of active.moves) {
        const card = node('div', 'plan-move-item');
        const info = node('div', 'plan-move-info');
        info.append(node('strong', null, move.name));
        if (move.target) info.append(node('p', 'journal-history-meta', move.target));
        card.append(info);
        if (canRecord()) {
          const btn = node('button', 'journal-quiet', '去记这组');
          btn.type = 'button';
          btn.dataset.startMove = move.id;
          if (move.pointId) btn.dataset.startPoint = move.pointId;
          card.append(btn);
        }
        movesBox.append(card);
      }
      if (!active.moves.length && !active.sportSuggestion && !active.bodyCheck) {
        movesBox.append(node('p', 'journal-empty', '当天可自由休息或补充弱项，点击“编辑”可加入动作。'));
      }

      const quickBox = get('plan-quick-actions');
      quickBox.replaceChildren();
      if (active.sportSuggestion && canRecord()) {
        const btn = node('button', 'journal-primary', `去记其它运动（建议：${active.sportSuggestion}）`);
        btn.type = 'button';
        btn.dataset.startSport = active.sportSuggestion;
        quickBox.append(btn);
      } else if (canRecord()) {
        const btn = node('button', 'journal-quiet', '＋ 记其它运动');
        btn.type = 'button';
        btn.dataset.startSport = '';
        quickBox.append(btn);
      }
      if (active.bodyCheck) {
        const btn = node('button', active.sportSuggestion ? 'journal-quiet' : 'journal-primary', '去记体重 / 体脂 / 三围');
        btn.type = 'button';
        btn.dataset.openBody = '1';
        quickBox.append(btn);
      }

      get('plan-overview-meta').textContent = `${profile?.name ?? '当前训练人'} · ${week.isCustom ? '已自定义并同步云端' : '智能优化模板（可按天修改）'}`;
      get('plan-reset-template').hidden = !week.isCustom || !canRecord();
      const overview = get('plan-overview-list');
      overview.replaceChildren();
      for (let w = 1; w <= 7; w++) {
        const row = node('button', 'plan-overview-row');
        row.type = 'button';
        row.dataset.weekday = String(w);
        row.setAttribute('aria-pressed', String(w === selectedWeekday));
        const prog = progressByDow[w];
        const done = Boolean(prog && (prog.setCount || prog.sportNames?.length || prog.bodyLogged));
        const left = node('span', 'plan-overview-day', `${dayNames[w]}${w === todayDow ? '·今' : ''}`);
        const middle = node('span', 'plan-overview-title', week.days[w].title);
        const rightText = done ? '✓ 已练' : week.days[w].category;
        const right = node('span', done ? 'plan-overview-tag is-done' : 'plan-overview-tag', rightText);
        row.append(left, middle, right);
        overview.append(row);
      }
    }

    get('plan-week-strip').addEventListener('click', event => {
      const btn = event.target.closest('[data-weekday]');
      if (!btn) return;
      const next = Number(btn.dataset.weekday);
      const delta = next > selectedWeekday ? 1 : next < selectedWeekday ? -1 : 0;
      selectedWeekday = next;
      render();
      GymCatalog.animateSlide?.(get('plan-day-body'), delta);
    });
    get('plan-overview-list').addEventListener('click', event => {
      const btn = event.target.closest('[data-weekday]');
      if (!btn) return;
      selectedWeekday = Number(btn.dataset.weekday);
      render();
      get('plan-day-title').focus({ preventScroll: true });
    });
    GymCatalog.attachSwipe?.(get('plan-day-body'), {
      canStart: event => !event.target.closest('button, a, input, select'),
      canHorizontal: dx => (dx < 0 && selectedWeekday < 7) || (dx > 0 && selectedWeekday > 1),
      onHorizontal: stepDay,
    });
    get('plan-map-category').addEventListener('click', () => {
      const week = getWeekPlan(person(), person() ? readCustomPlan(person().id) : null);
      const category = week.days[selectedWeekday]?.category;
      if (category && category !== '休息') onShowMapCategory(category);
    });
    get('plan-day-body').addEventListener('click', event => {
      const moveBtn = event.target.closest('[data-start-move]');
      if (moveBtn) {
        onStartMove(moveBtn.dataset.startMove, moveBtn.dataset.startPoint || '');
        return;
      }
      const sportBtn = event.target.closest('[data-start-sport]');
      if (sportBtn) {
        onOpenSport(sportBtn.dataset.startSport);
        return;
      }
      if (event.target.closest('[data-open-body]')) {
        onOpenBody();
      }
    });
    get('plan-edit-day').addEventListener('click', openEditor);
    get('plan-close-editor').addEventListener('click', () => get('plan-editor').close());
    get('plan-edit-add-btn').addEventListener('click', () => {
      const select = get('plan-edit-add-move');
      const id = select.value;
      const item = allMovements().find(entry => entry.id === id);
      if (!item) return;
      editingMoves.push({ id: item.id, name: item.name, target: '3 组 × 10–12 次' });
      renderEditMoves();
    });
    get('plan-edit-moves').addEventListener('input', event => {
      const idx = event.target.dataset.editMoveIdx;
      if (idx != null && editingMoves[idx]) editingMoves[idx].target = event.target.value;
    });
    get('plan-edit-moves').addEventListener('click', event => {
      const idx = event.target.dataset.removeMoveIdx;
      if (idx == null) return;
      editingMoves.splice(Number(idx), 1);
      renderEditMoves();
    });
    get('plan-editor-form').addEventListener('submit', async event => {
      event.preventDefault();
      if (saving) return;
      const profile = person();
      if (!profile || !canRecord()) return;
      saving = true;
      get('plan-save-day').disabled = true;
      const week = getWeekPlan(profile, readCustomPlan(profile.id));
      week.days[selectedWeekday] = {
        title: get('plan-edit-title').value.trim(),
        category: get('plan-edit-category').value,
        note: get('plan-edit-note').value.trim(),
        moves: editingMoves.map(m => ({ ...m, target: m.target.trim() })),
        sportSuggestion: get('plan-edit-sport').value.trim(),
        bodyCheck: get('plan-edit-bodycheck').checked,
      };
      const ok = await saveCustomPlan(profile.id, week.days, get('plan-editor-feedback'));
      saving = false;
      get('plan-save-day').disabled = false;
      if (ok) {
        get('plan-editor').close();
        render();
      }
    });
    get('plan-reset-template').addEventListener('click', async () => {
      const profile = person();
      if (!profile || !canRecord() || saving) return;
      saving = true;
      await saveCustomPlan(profile.id, null);
      saving = false;
      render();
    });

    return { render };
  }

  window.GymPlans = { mount, getDayPlan, weekdayNumber, currentWeekDates, dayNames };
})();
