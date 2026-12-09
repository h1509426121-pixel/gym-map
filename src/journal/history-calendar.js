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
        button.dataset.status = status;if(date===today)button.setAttribute('aria-current','date');
        button.disabled = date > today;
        button.tabIndex = date === tabDay ? 0 : -1;
        button.setAttribute('aria-pressed', String(date === historyDate));
        const label = status === 'both' ? '有力量和其他运动'
          : status === 'recorded' ? '有组记录'
          : status === 'sport' ? '有其他运动'
          : '无记录';
        button.setAttribute('aria-label', `${dateLabel(date)}，${date === today ? '今天，' : ''}${label}`);
        const marker = node('span', 'calendar-marker');marker.setAttribute('aria-hidden','true');if(hasSets)marker.append(node('i','ep-calendar-dot'));if(hasSports)marker.append(node('i','ep-calendar-diamond'));button.append(marker);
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

