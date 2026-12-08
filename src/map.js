(() => {
  'use strict';

  const byId = id => document.getElementById(id);
  const svg = byId('map');
  const world = byId('map-world');
  const floorPlan = document.querySelector('#floor-plan > svg');
  const selection = byId('map-selection');
  const categoryOutline = byId('map-category-outline');
  const search = byId('search');
  const searchForm = byId('search-form');
  const searchResults = byId('search-results');
  const details = byId('details');
  const reset = byId('reset-map');
  const data = JSON.parse(byId('equipment-data').textContent);
  const equipment = data.equipment.map(GymCatalog.annotate);
  const equipmentById = new Map(equipment.map(item => [item.id, item]));
  const movesFor = new Map(equipment.map(item => [item.id, GymJournal.getSuggestedMoves(item)]));
  const categories = ['胸', '背', '肩', '腿', '臀', '腹', '臂', '综合', '自由', '收纳', '待核'];
  const categoryFilters = byId('category-filters');
  const mapPanel = byId('map-panel');
  const journal = byId('journal');
  const equipmentSelector = '.equipment[data-code]';
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const normalize = value => value.normalize('NFKC').toLowerCase().replace(/\s+/g, '');
  let selectedGroup = null;
  let activeCategory = '';
  let selectedMoveId = '';
  let mapRecordDay = '';
  let smart=null;
  const byCode = (first, second) => first.code.localeCompare(second.code, 'zh-CN', { numeric: true });
  const categoryLookup = new Map();
  for (const cat of categories) {
    categoryLookup.set(normalize(cat), cat);
    if (GymCatalog.categoryNames[cat]) categoryLookup.set(normalize(GymCatalog.categoryNames[cat]), cat);
  }
  const matchesCategory = (item, category) => item.category === category
    || movesFor.get(item.id).some(move => GymCatalog.movements[move.name]?.[0] === category);
  const categoryQueue = category => equipment
    .filter(item => matchesCategory(item, category))
    .sort((first, second) => Number(second.category === category) - Number(first.category === category) || byCode(first, second));

  function categoryMovesFor(item, category = activeCategory) {
    const allMoves = movesFor.get(item.id);
    if (!category) return { visible: allMoves, other: [] };
    const matching = allMoves.filter(move => GymCatalog.movements[move.name]?.[0] === category);
    if (!matching.length) return { visible: allMoves, other: [] };
    return {
      visible: matching,
      other: allMoves.filter(move => GymCatalog.movements[move.name]?.[0] !== category),
    };
  }

  function browseContext(item) {
    if (activeCategory) {
      const items = categoryQueue(activeCategory);
      if (items.some(entry => entry.id === item.id)) return { label: activeCategory, items };
    }
    if (normalize(search.value)) {
      const items = findEquipment(search.value);
      if (items.some(entry => entry.id === item.id)) return { label: '搜索', items };
    }
    return { label: '全部', items: equipment.slice().sort(byCode) };
  }

  function createCamera() {
    const { x: left, y: top, width, height } = floorPlan.viewBox.baseVal;
    const maxZoom = 20;
    let zoom = 1;
    let x = left + width / 2;
    let y = top + height / 2;
    let frame = 0;

    function viewport() {
      const rect = svg.getBoundingClientRect();
      const gutter = Math.min(8, rect.height / 16);
      const fit = Math.max(.001, Math.min((rect.width - 12) / width, (rect.height - gutter * 2) / height));
      return { width: rect.width, height: rect.height, fit };
    }

    function render() {
      frame = 0;
      const size = viewport();
      const scale = size.fit * zoom;
      world.setAttribute('transform', `matrix(${scale} 0 0 ${scale} ${size.width / 2 - x * scale} ${size.height / 2 - y * scale})`);
    }

    function scheduleRender() {
      if (!frame) frame = requestAnimationFrame(render);
    }

    function constrain(size) {
      const scale = size.fit * zoom;
      const visibleMargin = 30;
      x = clamp(x, left - Math.max(0, size.width / 2 - visibleMargin) / scale,
        left + width + Math.max(0, size.width / 2 - visibleMargin) / scale);
      y = clamp(y, top - Math.max(0, size.height / 2 - visibleMargin) / scale,
        top + height + Math.max(0, size.height / 2 - visibleMargin) / scale);
    }

    new ResizeObserver(scheduleRender).observe(svg);
    return {
      isReady: () => svg.clientWidth > 0 && svg.clientHeight > 0,
      toLocal(clientX, clientY) {
        const rect = svg.getBoundingClientRect();
        return { x: clientX - rect.left, y: clientY - rect.top };
      },
      panBy(dx, dy) {
        const size = viewport();
        x -= dx / (size.fit * zoom);
        y -= dy / (size.fit * zoom);
        constrain(size);
        scheduleRender();
      },
      zoomBetween(from, to, factor) {
        const size = viewport();
        const next = clamp(zoom * factor, 1, maxZoom);
        x += (from.x - size.width / 2) / (size.fit * zoom) - (to.x - size.width / 2) / (size.fit * next);
        y += (from.y - size.height / 2) / (size.fit * zoom) - (to.y - size.height / 2) / (size.fit * next);
        zoom = next;
        constrain(size);
        scheduleRender();
      },
      zoomBy(factor) {
        const size = viewport();
        const center = { x: size.width / 2, y: size.height / 2 };
        this.zoomBetween(center, center, factor);
      },
      focus(bounds) {
        const size = viewport();
        const fitTarget = Math.min(size.width * .76 / bounds.width, size.height * .76 / bounds.height) / size.fit;
        zoom = clamp(Math.min(fitTarget, Math.max(zoom, 4)), 1, maxZoom);
        x = bounds.x + bounds.width / 2;
        y = bounds.y + bounds.height / 2;
        scheduleRender();
      },
      reset() {
        zoom = 1;
        x = left + width / 2;
        y = top + height / 2;
        scheduleRender();
      }
    };
  }

  function svgElement(tag, attributes) {
    const element = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
    return element;
  }

  function deselect() {
    if (!selectedGroup) return;
    selectedGroup.classList.remove('is-selected');
    selectedGroup.setAttribute('aria-pressed', 'false');
    selectedGroup = null;
    selection.replaceChildren();
  }

  function updateDetailsPager(item) {
    const { items } = browseContext(item);
    const index = items.findIndex(entry => entry.id === item.id);
    const multiple = items.length > 1 && index >= 0;
    const prev = byId('details-prev');
    const next = byId('details-next');
    prev.hidden = !multiple;
    next.hidden = !multiple;
    prev.disabled = index <= 0;
    next.disabled = index < 0 || index >= items.length - 1;
  }

  function showItem(item, slideDirection = 0) {
    deselect();
    selectedGroup = byId(item.id);
    selectedGroup.classList.add('is-selected');
    selectedGroup.setAttribute('aria-pressed', 'true');
    for (const bounds of item.subBounds || [item.bounds]) {
      selection.append(svgElement('rect', { ...bounds, rx: 4, class: 'selection-outline' }));
    }
    byId('details-id').textContent = `编号 ${item.code}`;
    const scope = byId('details-scope');
    scope.hidden = !(activeCategory && item.category !== activeCategory);
    scope.textContent = scope.hidden ? '' : '关联动作';
    byId('details-title').textContent = item.name;
    byId('details-location').textContent = GymCatalog.location(item);
    byId('details-name-status').hidden = item.nameStatus !== '待核';
    const storage = item.category === '收纳';
    const { visible, other } = categoryMovesFor(item);
    byId('details-usage').hidden = !storage;
    byId('details-muscles').textContent = item.muscleNote || item.primaryMuscles.join('、') || '按所选动作而定';
    byId('details-more').open = false;
    const otherSection = byId('details-other-moves');
    otherSection.hidden = storage || !other.length;
    if (!otherSection.hidden) {
      byId('details-other-moves-text').textContent = other
        .map(move => `${move.name}（${GymCatalog.movements[move.name]?.[0] ?? '其它'}）`)
        .join('、');
    }
    const moveButtons = byId('details-moves');
    moveButtons.replaceChildren();
    moveButtons.hidden = storage || visible.length < 2;
    for (const move of visible) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'journal-quiet';
      button.dataset.moveId = move.id;
      button.textContent = move.name;
      moveButtons.append(button);
    }
    showMove(item, visible[0]?.id);
    updateDetailsPager(item);
    details.hidden = false;
    const content = details.querySelector('.details-content');
    content.scrollTop = 0;
    GymCatalog.animateSlide?.(content, slideDirection);
  }

  function stepEquipment(delta) {
    if (!selectedGroup) return;
    const current = equipmentById.get(selectedGroup.id);
    if (!current) return;
    const { items } = browseContext(current);
    const index = items.findIndex(entry => entry.id === current.id);
    const target = items[index + delta];
    if (!target) return;
    showItem(target, delta);
    camera.focus(target.bounds);
  }

  function showMove(item, moveId) {
    const move = movesFor.get(item.id).find(candidate => candidate.id === moveId);
    selectedMoveId = move?.id ?? '';
    for (const button of byId('details-moves').children) {
      button.setAttribute('aria-pressed', String(button.dataset.moveId === selectedMoveId));
    }
    const guide = byId('details-guide');
    const storage = item.category === '收纳';
    const instructions = move && GymCatalog.movements[move.name];
    byId('details-cue').hidden = storage;
    const actionSummary = byId('details-action-summary');
    actionSummary.textContent = move?.name ?? '动作待补';
    actionSummary.hidden = Boolean(move && (move.name === item.name || !byId('details-moves').hidden));
    byId('details-cue-text').textContent = instructions?.[2] ?? '';
    byId('details-more').hidden = storage;
    guide.replaceChildren();
    guide.hidden = !instructions;
    const rows = instructions ? [['调整', instructions[1]], ['留意', instructions[3]]] : [];
    for (const [label, value] of rows) {
      const term = document.createElement('dt');
      const description = document.createElement('dd');
      term.textContent = label;
      description.textContent = value;
      guide.append(term, description);
    }
    const record = byId('record-equipment');
    record.hidden = storage;
    record.textContent = '记录训练';
    record.setAttribute('aria-label', move ? `记录${move.name}` : '记录训练');
    renderRecordContext(item,selectedMoveId);
  }

  function renderRecordContext(item,moveId){
    const target=byId('details-record-context'), context=GymJournal.equipmentContext(item.id,moveId);
    target.dataset.profileId=context?.personId||'';
    const parts=context?[context.modeConfirmed?'':context.mode,context.last?`上次 ${context.last}`:''].filter(Boolean):[];
    target.hidden=!parts.length||item.category==='收纳';
    target.textContent=parts.join(' · ');
  }
  function findEquipment(query) {
    const tokens = query.normalize('NFKC').toLowerCase().trim().split(/\s+/).filter(Boolean);
    if (!tokens.length) return [];
    const key = tokens.join('');
    if (tokens.length === 1 && categoryLookup.has(key)) {
      return categoryQueue(categoryLookup.get(key));
    }
    const exact = [];
    const primaryCat = [];
    const partial = [];
    for (const item of equipment) {
      const aliases = [item.code, item.displayCode, ...(item.legacyCodes ?? []), item.name].map(normalize);
      const moveNames = GymJournal.getSuggestedMoves(item).map(move => move.name);
      const context = [
        ...aliases,
        ...item.searchTerms,
        ...item.primaryMuscles,
        item.muscleNote || '',
        item.actionName || '',
        GymCatalog.location(item),
        ...moveNames,
      ].map(normalize).join(' ');
      if (tokens.length === 1 && aliases.includes(key)) exact.push(item);
      else if (tokens.every(token => context.includes(token))) {
        if (tokens.length === 1 && (normalize(item.category) === key || normalize(item.code).startsWith(key))) {
          primaryCat.push(item);
        } else {
          partial.push(item);
        }
      }
    }
    return exact.concat(primaryCat.sort(byCode), partial);
  }

  function appendResultItem(item) {
    const row = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'result';
    button.dataset.equipmentId = item.id;
    const number = document.createElement('span');
    number.className = 'result-id';
    number.textContent = item.code;
    const name = document.createElement('span');
    name.className = 'result-name';
    name.textContent = item.name;
    const location = document.createElement('span');
    location.className = 'result-location';
    location.textContent = GymCatalog.location(item);
    name.append(location);
    button.append(number, name);
    if (item.nameStatus === '待核') {
      const status = document.createElement('small');
      status.className = 'result-status';
      status.textContent = '名称待核';
      button.append(status);
    }
    if (activeCategory && item.category !== activeCategory) {
      const related = document.createElement('small');
      related.textContent = '关联动作';
      button.append(related);
    }
    row.append(button);
    searchResults.append(row);
  }

  function hideSearchResults() {
    searchResults.hidden = true;
    byId('map-filter-list').setAttribute('aria-expanded', 'false');
  }

  function showSearchResults(showCategory = false) {
    searchResults.replaceChildren();
    if (!showCategory && !normalize(search.value)) return hideSearchResults();
    searchResults.hidden = false;
    searchResults.scrollTop = 0;
    byId('map-filter-list').setAttribute('aria-expanded', String(showCategory));
    const matches = showCategory ? smart?equipment.filter(x=>smart.candidates[x.id]).sort((a,b)=>['current','same','alternative'].indexOf(smart.candidates[a.id])-['current','same','alternative'].indexOf(smart.candidates[b.id])||byCode(a,b)):categoryQueue(activeCategory) : findEquipment(search.value);
    if (!matches.length) {
      const row = document.createElement('li');
      row.className = 'no-results';
      row.textContent = '未找到匹配的器械';
      searchResults.append(row);
      return;
    }
    for (const item of matches) appendResultItem(item);
  }

  function attachMapGestures(svg, camera, onTap) {
    const pointers = new Map();
    const tapTolerance = 7;
    let canTap = false;

    function localPoint(event) {
      return camera.toLocal(event.clientX, event.clientY);
    }

    function distance(first, second) {
      return Math.hypot(first.x - second.x, first.y - second.y);
    }

    function midpoint(first, second) {
      return { x: (first.x + second.x) / 2, y: (first.y + second.y) / 2 };
    }

    function movePointer(event) {
      const pointer = pointers.get(event.pointerId);
      if (!pointer || !camera.isReady()) return;

      const previous = pointer.point;
      const next = localPoint(event);
      if (previous.x === next.x && previous.y === next.y) return;

      if (pointers.size > 1) {
        const [first, second] = pointers.values();
        const from = midpoint(first.point, second.point);
        const startDistance = Math.max(1, distance(first.point, second.point));
        pointer.point = next;
        if (pointer === first || pointer === second) {
          const to = midpoint(first.point, second.point);
          const endDistance = Math.max(1, distance(first.point, second.point));
          camera.zoomBetween(from, to, endDistance / startDistance);
        }
        return;
      }

      pointer.point = next;
      if (canTap && distance(pointer.start, next) < tapTolerance) return;
      const from = canTap ? pointer.start : previous;
      canTap = false;
      camera.panBy(next.x - from.x, next.y - from.y);
    }

    svg.addEventListener('pointerdown', event => {
      if (event.button !== 0 || !camera.isReady()) return;

      const point = localPoint(event);
      canTap = pointers.size === 0;
      pointers.set(event.pointerId, { point, start: point, target: event.target });
      try {
        svg.setPointerCapture(event.pointerId);
      } catch (error) {
        if (error.name !== 'NotFoundError') throw error;
      }
    });

    svg.addEventListener('pointermove', movePointer);
    svg.addEventListener('pointerup', event => {
      const pointer = pointers.get(event.pointerId);
      if (!pointer) return;
      movePointer(event);
      pointers.delete(event.pointerId);
      if (canTap && camera.isReady()) onTap(pointer.target);
    });

    function cancelPointer(event) {
      if (pointers.delete(event.pointerId)) canTap = false;
    }

    svg.addEventListener('pointercancel', cancelPointer);
    svg.addEventListener('lostpointercapture', cancelPointer);

    svg.addEventListener('wheel', event => {
      if (!camera.isReady() || event.deltaY === 0) return;
      event.preventDefault();
      let pixels = event.deltaY;
      if (event.deltaMode === 1) pixels *= 16;
      if (event.deltaMode === 2) pixels *= svg.clientHeight;
      const step = Math.max(-160, Math.min(160, pixels));
      const point = localPoint(event);
      camera.zoomBetween(point, point, Math.exp(-step * 0.002));
    }, { passive: false });
  }

  const { x, y, width, height } = floorPlan.viewBox.baseVal;
  for (const [key, value] of Object.entries({ x, y, width, height })) {
    floorPlan.setAttribute(key, value);
  }
  floorPlan.setAttribute('role', 'group');
  for (const item of equipment) {
    const group = byId(item.id);
    group.setAttribute('aria-pressed', 'false');
    GymCatalog.labelSvg(group, item);
  }
  GymCatalog.labelFloor(floorPlan);
  const camera = createCamera();
  camera.reset();

  for (const category of categories) {
    if (!equipment.some(item => matchesCategory(item, category))) continue;
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.category = category;
    button.textContent = category;
    button.setAttribute('aria-pressed', 'false');
    categoryFilters.append(button);
  }

  function chooseCategory(category) {
    activeCategory = category;
    let relatedCount = 0;
    let primaryCount = 0;
    const outlines = document.createDocumentFragment();
    for (const button of categoryFilters.children) {
      button.setAttribute('aria-pressed', String(button.dataset.category === category));
    }
    for (const item of equipment) {
      const group = byId(item.id);
      const match = category && matchesCategory(item, category);
      const related = match && item.category !== category;
      group.classList.toggle('category-match', Boolean(match));
      group.classList.toggle('category-related', Boolean(related));
      group.classList.toggle('category-muted', Boolean(category && !match));
      if (!match) continue;
      if (related) relatedCount++;
      else primaryCount++;
      for (const bounds of item.subBounds || [item.bounds]) {
        outlines.append(svgElement('rect', { ...bounds, rx: 4, class: related ? 'category-outline related-outline' : 'category-outline' }));
      }
    }
    categoryOutline.replaceChildren(outlines);
    byId('map-filter-summary').hidden = !category;
    byId('map-filter-count').textContent = category
      ? `${GymCatalog.categoryNames[category]} ${primaryCount+relatedCount} 个相关点位${relatedCount ? `（含 ${relatedCount} 个关联点位）` : ''}` : '';
  }

  function clearSmart(){if(!smart)return;smart=null;categoryFilters.hidden=false;chooseCategory('');}
  function paintSmart(){
    if(!smart)return;categoryFilters.hidden=true;
    const outlines=document.createDocumentFragment();
    for(const item of equipment){const kind=smart.candidates[item.id],group=byId(item.id);group.classList.toggle('category-muted',!kind);group.classList.toggle('category-match',Boolean(kind));group.classList.toggle('category-related',kind==='alternative');if(kind)for(const bounds of item.subBounds||[item.bounds])outlines.append(svgElement('rect',{...bounds,rx:4,class:'category-outline '+(kind==='alternative'?'smart-alternative':kind==='current'?'smart-current':'')}));}
    categoryOutline.replaceChildren(outlines);byId('map-filter-summary').hidden=false;byId('map-filter-count').textContent=smart.name+' · 同动作 / 平替';
  }
  function openSmartMap(ctx){
    if(GymJournal.writing()||!ctx)return;
    clearSmart();setMapRecordDay();search.value='';hideSearchResults();search.blur();chooseCategory('');smart=ctx;setView(false);paintSmart();camera.reset();
    const item=equipmentById.get(ctx.pointId);if(item){showItem(item);if(movesFor.get(item.id).some(m=>m.id===ctx.moveId))showMove(item,ctx.moveId);details.hidden=true;}else{details.hidden=true;deselect();}
    camera.reset();
  }
  function chooseSmart(item,moveId){
    const session=smart;if(!session||GymJournal.writing()||!item||item.category==='收纳')return;
    const moves=movesFor.get(item.id)||[];
    if(!moveId){if(moves.length===1)moveId=moves[0].id;else{showItem(item);return;}}
    const choices=GymJournal.smartChoices(session,item.id,moveId);
    if(!choices?.length){byId('map-filter-count').textContent='训练上下文已变化，请返回重新选择';return;}
    const enter=planId=>{if(smart!==session)return;setView(true,item,moveId,'',undefined,{ctx:session,planId});};
    if(choices.length===1){enter(choices[0].id);return;}
    const d=document.createElement('dialog');d.className='ep-choice-dialog';d.setAttribute('aria-label','归入哪个计划');const head=document.createElement('div');head.className='ep-dialog-head';const h=document.createElement('h2');h.textContent='归入哪个计划';const cancel=document.createElement('button');cancel.type='button';cancel.className='ep-icon-button';cancel.textContent='×';cancel.setAttribute('aria-label','取消');cancel.onclick=()=>d.close();head.append(h,cancel);const list=document.createElement('div');list.className='ep-choice-list';
    for(const choice of choices){const b=document.createElement('button');b.type='button';b.className='ep-choice-option';b.textContent=choice.name;b.onclick=()=>{d.close();enter(choice.id);};list.append(b);}d.append(head,list);document.body.append(d);d.addEventListener('close',()=>d.remove(),{once:true});d.showModal();
  }
  function locate(item) {
    hideSearchResults();
    search.blur();
    showItem(item);
    camera.focus(item.bounds);
    byId('details-title').focus({ preventScroll: true });
  }

  function activateEquipment(target) {
    const group = target.closest(equipmentSelector);
    const item = group && equipmentById.get(group.id);
    if (item) {
      hideSearchResults();
      if(smart&&item.category!=='收纳')chooseSmart(item);else showItem(item);
    }
  }

  attachMapGestures(svg, camera, activateEquipment);
  svg.addEventListener('click', event => {
    if (event.detail === 0) activateEquipment(event.target);
  });
  svg.addEventListener('keydown', event => {
    if (event.target.matches(equipmentSelector) && (event.key === 'Enter' || event.key === ' ')) {
      event.preventDefault();
      activateEquipment(event.target);
    }
  });
  search.addEventListener('input', event => {
    if (activeCategory) chooseCategory('');
    if (!event.isComposing) showSearchResults();
  });
  search.addEventListener('compositionend', () => showSearchResults());
  search.addEventListener('focus', () => showSearchResults());
  searchForm.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !event.isComposing) hideSearchResults();
  });
  searchForm.addEventListener('submit', event => {
    event.preventDefault();
    const matches = findEquipment(search.value);
    if (matches.length === 1){if(smart&&matches[0].category!=='收纳')chooseSmart(matches[0]);else locate(matches[0]);}
    else showSearchResults();
  });
  searchResults.addEventListener('click', event => {
    const result = event.target.closest('.result');
    if (result){const item=equipmentById.get(result.dataset.equipmentId);if(smart&&item?.category!=='收纳')chooseSmart(item);else locate(item);}
  });
  categoryFilters.addEventListener('click', event => {
    const button = event.target.closest('button[data-category]');
    if (!button) return;
    chooseCategory(button.dataset.category === activeCategory ? '' : button.dataset.category);
    search.value = '';
    hideSearchResults();
    details.hidden = true;
    deselect();
    if (activeCategory) camera.reset();
  });
  const filterList = byId('map-filter-list');
  filterList.addEventListener('click', () => {
    if (searchResults.hidden) showSearchResults(true);
    else hideSearchResults();
  });
  searchResults.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    const fromFilter = filterList.getAttribute('aria-expanded') === 'true';
    hideSearchResults();
    window.EasyViewport.focus(fromFilter ? filterList : search);
  });
  document.addEventListener('pointerdown', event => {
    if (!searchForm.contains(event.target) && !searchResults.contains(event.target)
        && !filterList.contains(event.target)) hideSearchResults();
  });
  function closeDetails() {
    details.hidden = true;
    selectedGroup?.focus({ preventScroll: true });
    deselect();
  }
  byId('close-details').addEventListener('click', closeDetails);
  byId('zoom-in').addEventListener('click', () => camera.zoomBy(1.5));
  byId('zoom-out').addEventListener('click', () => camera.zoomBy(1 / 1.5));
  reset.addEventListener('click', () => {
    details.hidden = true;
    hideSearchResults();
    deselect();
    camera.reset();
  });

  GymJournal.mount({ equipment: equipment.filter(item => item.category !== '收纳'), element: journal });
  function setMapRecordDay(day = '') {
    mapRecordDay = day;
    byId('map-backfill').hidden = !day;
    byId('map-backfill-date').textContent = day ? `为 ${day} 补记 · 请选择器械` : '';
  }

  // Navigation has an explicit view and reads journal business state, not form visibility.
  let activeView='map';
  function currentNavigation(){
    const journalState=GymJournal.navigationState();
    return {...journalState,...GymRecordCore.navigationModel({...journalState,view:activeView})};
  }
  function updateNavigation() {
    const {pane,visible,recording,training,primary,title,back,context}=currentNavigation();
    const app=document.querySelector('.app');app.dataset.recording=String(recording);
    document.querySelector('.view-switch').hidden=recording;
    byId('journal-person-dock').hidden=!recording;
    byId('easy-person-avatar').hidden=recording;byId('easy-person-menu').hidden=recording;
    byId('easy-finish-recording').hidden=!recording;
    byId('easy-training-tabs').hidden=!training||recording;byId('easy-training-today').setAttribute('aria-pressed',String(training&&pane==='log'));byId('view-map').hidden=!training||recording||pane==='plan';byId('easy-map-back').hidden=!back;
    app.dataset.primary=primary;
    byId('easy-page-title').textContent=title;
    const iso=GymPlans.localDate(),date=GymPlans.shortDate(iso)+' · '+GymPlans.dayNames[GymPlans.weekdayNumber(iso)];
    byId('easy-page-subtitle').textContent=recording?context:!visible?'健身房 · 二楼':training?date:'';
    for(const [id,selected] of [['view-map',!visible],['view-journal',training],['view-plan',visible&&pane==='plan'],['view-data',visible&&['history','measurements'].includes(pane)],['view-health',visible&&pane==='health']]) byId(id).setAttribute('aria-pressed',String(selected));
  }
  let mapOrigin=null;const mapPointers=new Set();
  function setView(showJournal, item, moveId, recordDay, destination, smartSelection=null) {
    if(GymJournal.writing())return;
    if(showJournal&&destination&&!item&&activeView==='journal'&&GymJournal.navigationState().pane===destination&&!(destination==='log'&&GymJournal.navigationState().backfillMode))return;
    if(!showJournal&&activeView==='journal'){mapOrigin=GymJournal.captureUpdateState();if(!smart&&(GymJournal.navigationState().recording||GymJournal.navigationState().backfillMode))GymJournal.finishRecording();}
    hideSearchResults();
    activeView=showJournal?'journal':'map';
    mapPanel.hidden=showJournal;
    journal.hidden=!showJournal;
    if(showJournal){
      if(!item)mapOrigin=null;
      if(smartSelection){if(!GymJournal.openSmart(smartSelection.ctx,item.id,moveId,smartSelection.planId)){activeView='map';mapPanel.hidden=false;journal.hidden=true;byId('map-filter-count').textContent='训练上下文已变化，请返回重新选择';updateNavigation();return;}mapOrigin=null;}else GymJournal.open(item,moveId,recordDay);
      clearSmart();
      if(destination)byId('journal-show-'+destination).click();
    }
    updateNavigation();
  }
  journal.addEventListener('journal-pane',updateNavigation);
  journal.addEventListener('journal-context',()=>{updateNavigation();if(selectedGroup&&!details.hidden)renderRecordContext(equipmentById.get(selectedGroup.id),selectedMoveId);});
  byId('view-map').addEventListener('click', () => {
    setMapRecordDay();
    setView(false);
  });
  function returnFromMap(){const origin=mapOrigin,wasSmart=Boolean(smart);mapOrigin=null;setMapRecordDay();closeDetails();setView(true,undefined,undefined,undefined,origin?.pane||'log');if(origin&&!wasSmart)GymJournal.restoreUpdateState(origin);}
  byId('easy-map-back').addEventListener('click',()=>window.EasyProBack?.());
  byId('easy-training-today').addEventListener('click',()=>{setMapRecordDay();setView(true,undefined,undefined,undefined,'log');});
  byId('view-journal').addEventListener('click', () => {
    setMapRecordDay();
    setView(true,undefined,undefined,undefined,'log');
  });
  const primaryIds=[...document.querySelectorAll('.view-switch > button')].map(b=>b.id);
  const swipeOrder=()=>{const nav=currentNavigation();if(nav.training)return ['easy-training-today','view-plan'];return primaryIds;};
  const swipeIndex=()=>{const nav=currentNavigation();if(nav.training)return nav.pane==='plan'?1:0;return primaryIds.indexOf(nav.selectedTab);};
  GymCatalog.attachSwipe?.(document.querySelector('.main'),{surface:journal,canStart:e=>!journal.hidden&&document.querySelector('.app').dataset.recording!=='true'&&!GymJournal.writing()&&!document.querySelector('dialog[open]')&&!e.target.closest('button,a,summary,input,textarea,select,[contenteditable],.journal-calendar,.journal-history-day,.plan-week-strip,.health-date-line,.journal-trend-content,.measure-chart,.details-moves,.journal-entry,.journal-sport-entry')&&!document.activeElement?.matches('input,textarea,select,[contenteditable]'),canHorizontal:dx=>{const order=swipeOrder(),idx=swipeIndex(),next=idx+(dx<0?1:-1);return next>=0&&next<order.length;},onHorizontal:delta=>{const order=swipeOrder(),next=swipeIndex()+delta;if(next>=0&&next<order.length){byId(order[next]).click();GymCatalog.animateSlide?.(journal,delta);}}});
  svg.addEventListener('pointerdown',e=>mapPointers.add(e.pointerId));for(const ev of ['pointerup','pointercancel','lostpointercapture'])window.addEventListener(ev,e=>mapPointers.delete(e.pointerId),true);window.addEventListener('blur',()=>mapPointers.clear());document.addEventListener('visibilitychange',()=>{if(document.hidden)mapPointers.clear();});
  byId('view-plan').addEventListener('click',()=>{setMapRecordDay();setView(true,undefined,undefined,undefined,'plan');});
  byId('view-data').addEventListener('click',()=>{if(activeView==='journal'&&['history','measurements'].includes(GymJournal.navigationState().pane))return;setMapRecordDay();setView(true,undefined,undefined,undefined,'history');});
  byId('view-health').addEventListener('click',()=>{
    setMapRecordDay();
    setView(true,undefined,undefined,undefined,'health');
  });
  byId('map-cancel-backfill').addEventListener('click', () => {
    setMapRecordDay();
    window.EasyViewport.focus(search);
  });
  journal.addEventListener('smart-equipment',event=>openSmartMap(event.detail));
  journal.addEventListener('pick-equipment', event => {
    clearSmart();
    setMapRecordDay(event.detail.day);
    deselect();
    details.hidden = true;
    setView(false);
    search.focus({ preventScroll: true });
  });
  journal.addEventListener('locate-equipment', event => {
    clearSmart();
    const item = equipmentById.get(event.detail.id);
    if (!item) return;
    setMapRecordDay(event.detail.day || '');
    chooseCategory('');
    setView(false);
    locate(item);
    if (event.detail.moveId && movesFor.get(item.id).some(move => move.id === event.detail.moveId)) {
      showMove(item, event.detail.moveId);
    }
  });
  journal.addEventListener('filter-muscle', event => {
    clearSmart();
    const category = event.detail?.category ?? '';
    setMapRecordDay();
    deselect();
    details.hidden = true;
    chooseCategory(category);
    setView(false);
    camera.reset();
  });
  byId('details-prev').addEventListener('click', () => stepEquipment(-1));
  byId('details-next').addEventListener('click', () => stepEquipment(1));
  details.addEventListener('keydown', event => {
    if (event.key === 'ArrowLeft') stepEquipment(-1);
    else if (event.key === 'ArrowRight') stepEquipment(1);
  });

  (() => {
    const content = details.querySelector('.details-content');
    const heading = details.querySelector('.details-heading');
    GymCatalog.attachSwipe?.(heading, {
      surface: content,
      canStart(event) {
        return !event.target.closest('button,a,summary,input,textarea,select,[contenteditable]');
      },
      canHorizontal(dx) {
        const current = selectedGroup && equipmentById.get(selectedGroup.id);
        const { items } = current ? browseContext(current) : { items: [] };
        const index = current ? items.findIndex(entry => entry.id === current.id) : -1;
        return (dx > 0 && index > 0) || (dx < 0 && index >= 0 && index < items.length - 1);
      },
      onHorizontal: stepEquipment,
    });
  })();

  byId('record-equipment').addEventListener('click', () => {
    if (!selectedGroup) return;
    if(smart){chooseSmart(equipmentById.get(selectedGroup.id),selectedMoveId);return;}
    const recordDay = mapRecordDay;
    setMapRecordDay();
    setView(true, equipmentById.get(selectedGroup.id), selectedMoveId, recordDay);
  });
  byId('details-moves').addEventListener('click', event => {
    const button = event.target.closest('button[data-move-id]');
    if (button && selectedGroup){const item=equipmentById.get(selectedGroup.id);if(smart)chooseSmart(item,button.dataset.moveId);else showMove(item,button.dataset.moveId);}
  });
  // The native shell can invoke the same single-step handler in a future signed APK.
  let lastBack=0;const openedDialogs=[];
  function syncDialogs(){for(let i=openedDialogs.length-1;i>=0;i--)if(!openedDialogs[i].open)openedDialogs.splice(i,1);for(const d of document.querySelectorAll('dialog[open]'))if(!openedDialogs.includes(d))openedDialogs.push(d);}
  new MutationObserver(syncDialogs).observe(document.body,{subtree:true,attributes:true,attributeFilter:['open'],childList:true});
  window.EasyProBack=()=>{syncDialogs();if(GymJournal.writing())return true;const active=document.activeElement;if(active?.matches('input:not([type=checkbox]):not([type=radio]),textarea,[contenteditable=true]')){active.blur();lastBack=0;return true;}const top=openedDialogs.at(-1);if(top){top.close();lastBack=0;return true;}if(currentNavigation().recording){GymJournal.finishRecording();if(mapOrigin){const origin=mapOrigin;mapOrigin=null;GymJournal.restoreUpdateState(origin);}lastBack=0;return true;}if(journal.hidden&&!searchResults.hidden){hideSearchResults();lastBack=0;return true;}if(journal.hidden&&!details.hidden){closeDetails();lastBack=0;return true;}if(journal.hidden){returnFromMap();lastBack=0;return true;}if(GymJournal.navigationState().pane==='measurements'){setView(true,undefined,undefined,undefined,'history');lastBack=0;return true;}if(GymJournal.navigationState().pane!=='log'){byId('view-journal').click();lastBack=0;return true;}if(Date.now()-lastBack<1800)return false;lastBack=Date.now();const toast=document.createElement('div');toast.className='health-toast';toast.setAttribute('role','status');toast.textContent='再按一次退出';document.body.append(toast);setTimeout(()=>toast.remove(),1700);return true;};
  document.addEventListener('backbutton',()=>{if(!window.EasyProBack())navigator.app?.exitApp?.();});
  function armBack(){try{if(!history.state?.epBackGuard)history.pushState({...history.state,epBackGuard:true},'',location.href);}catch{}}
  document.addEventListener('pointerdown',armBack,{once:true,capture:true});document.addEventListener('keydown',armBack,{once:true,capture:true});
  window.addEventListener('popstate',()=>{if(history.state?.epBackGuard)return;if(window.EasyProBack())armBack();else history.back();});
  setView(true,undefined,undefined,undefined,'log');
  window.EasyProUpdateView={
    capture(){return {map:activeView==='map',journal:GymJournal.captureUpdateState()};},
    restore(s){if(!s)return;if(s.map)setView(false);else GymJournal.restoreUpdateState(s.journal);updateNavigation();},
    blocked(){return mapPointers.size>0||GymJournal.updateBlocked();}
  };
  try{const raw=sessionStorage.getItem('easy-pro-update-view');if(raw){sessionStorage.removeItem('easy-pro-update-view');window.EasyProUpdateView.restore(JSON.parse(raw));}}catch{}
})();
