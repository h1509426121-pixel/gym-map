(() => {
  'use strict';

  const byId = id => document.getElementById(id);
  const svg = byId('map');
  const world = byId('map-world');
  const floorPlan = document.querySelector('#floor-plan > svg');
  const selection = byId('map-selection');
  const search = byId('search');
  const searchForm = byId('search-form');
  const searchResults = byId('search-results');
  const details = byId('details');
  const reset = byId('reset-map');
  const data = JSON.parse(byId('equipment-data').textContent);
  const equipment = data.equipment.map(GymCatalog.annotate);
  const equipmentById = new Map(equipment.map(item => [item.id, item]));
  const categories = ['胸', '背', '肩', '腿', '臀', '腹', '臂', '综合', '自由', '收纳', '待核'];
  const categoryFilters = byId('category-filters');
  const mapPanel = byId('map-panel');
  const journal = byId('journal');
  const equipmentSelector = '.equipment[data-code]';
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const normalize = value => value.normalize('NFKC').toLowerCase().replace(/\s+/g, '');
  let selectedGroup = null;
  let activeCategory = '';

  function createCamera() {
    const { x: left, y: top, width, height } = floorPlan.viewBox.baseVal;
    const maxZoom = 20;
    let zoom = 1;
    let x = left + width / 2;
    let y = top + height / 2;
    let frame = 0;

    function viewport() {
      const rect = svg.getBoundingClientRect();
      const gutter = Math.min(20, rect.height / 8);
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

  function showItem(item) {
    deselect();
    selectedGroup = byId(item.id);
    selectedGroup.classList.add('is-selected');
    selectedGroup.setAttribute('aria-pressed', 'true');
    for (const bounds of item.subBounds || [item.bounds]) {
      selection.append(svgElement('rect', { ...bounds, rx: 4, class: 'selection-outline' }));
    }
    byId('details-id').textContent = `编号 ${item.code}`;
    byId('details-title').textContent = item.name;
    byId('details-name-status').hidden = item.nameStatus !== '待核';
    const suggestedMoves = GymJournal.getSuggestedMoves(item);
    const storage = item.category === '收纳';
    const descriptionLabel = byId('details-training-label');
    const description = byId('details-muscles');
    descriptionLabel.textContent = storage ? '用途' : '训练部位';
    description.textContent = storage ? '存放空杠'
      : item.muscleNote || item.primaryMuscles.join('、') || '按所选动作而定';
    byId('details-actions').hidden = storage;
    const actionNames = suggestedMoves.slice(0, 4).map(move => move.name).join('、');
    byId('details-action-summary').textContent = suggestedMoves.length > 4
      ? `${actionNames}等 ${suggestedMoves.length} 个`
      : actionNames || '待核';
    const moveButtons = byId('details-moves');
    moveButtons.replaceChildren();
    moveButtons.hidden = suggestedMoves.length !== 2;
    if (!moveButtons.hidden) {
      for (const move of suggestedMoves) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'primary-button';
        button.dataset.moveId = move.id;
        button.textContent = move.name;
        moveButtons.append(button);
      }
    }
    const recordButton = byId('record-equipment');
    recordButton.hidden = storage || !moveButtons.hidden;
    recordButton.textContent = suggestedMoves.length === 1 ? `记录${suggestedMoves[0].name}`
      : suggestedMoves.length > 2 ? `选择动作（${suggestedMoves.length}）` : '记录训练';
    details.hidden = false;
  }

  function findEquipment(query) {
    const tokens = query.normalize('NFKC').toLowerCase().trim().split(/\s+/).filter(Boolean);
    if (!tokens.length) return [];
    const key = tokens.join('');
    const exact = [];
    const primaryCat = [];
    const secondaryCat = [];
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
        ...moveNames,
      ].map(normalize).join(' ');
      if (tokens.length === 1 && aliases.includes(key)) exact.push(item);
      else if (tokens.every(token => context.includes(token))) {
        if (tokens.length === 1 && (normalize(item.category) === key || normalize(item.code).startsWith(key))) {
          primaryCat.push(item);
        } else if (tokens.length === 1 && item.searchTerms.map(normalize).includes(key)) {
          secondaryCat.push(item);
        } else {
          partial.push(item);
        }
      }
    }
    const byCode = (first, second) => first.code.localeCompare(second.code, 'zh-CN', { numeric: true });
    return exact.concat(primaryCat.sort(byCode), secondaryCat.sort(byCode), partial);
  }

  function appendResultItem(item, secondaryCategory = '') {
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
    button.append(number, name);
    if (secondaryCategory) {
      const tag = document.createElement('small');
      tag.className = 'result-secondary';
      tag.textContent = `兼练${secondaryCategory}`;
      button.append(tag);
    }
    if (item.nameStatus === '待核') {
      const status = document.createElement('small');
      status.className = 'result-status';
      status.textContent = '名称待核';
      button.append(status);
    }
    row.append(button);
    searchResults.append(row);
  }

  function showSearchResults() {
    searchResults.replaceChildren();
    searchResults.hidden = !activeCategory && !normalize(search.value);
    if (searchResults.hidden) return;
    if (activeCategory) {
      const byCode = (first, second) => first.code.localeCompare(second.code, 'zh-CN', { numeric: true });
      const primary = equipment.filter(item => item.category === activeCategory).sort(byCode);
      const secondary = equipment.filter(item => item.category !== activeCategory && item.searchTerms.includes(activeCategory)).sort(byCode);
      if (!primary.length && !secondary.length) {
        const row = document.createElement('li');
        row.className = 'no-results';
        row.textContent = '未找到匹配的器械';
        searchResults.append(row);
        return;
      }
      for (const item of primary) appendResultItem(item);
      if (secondary.length) {
        const divider = document.createElement('li');
        divider.className = 'results-divider';
        divider.textContent = `也可练${GymCatalog.categoryNames?.[activeCategory] ?? activeCategory}（其他编号器械）`;
        searchResults.append(divider);
        for (const item of secondary) appendResultItem(item, activeCategory);
      }
      return;
    }
    const matches = findEquipment(search.value);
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
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.category = category;
    button.textContent = category;
    button.setAttribute('aria-pressed', 'false');
    categoryFilters.append(button);
  }

  function chooseCategory(category) {
    activeCategory = category;
    for (const button of categoryFilters.children) {
      button.setAttribute('aria-pressed', String(button.dataset.category === category));
    }
  }

  function locate(item) {
    searchResults.hidden = true;
    if (activeCategory) chooseCategory('');
    search.blur();
    showItem(item);
    camera.focus(item.bounds);
    byId('details-title').focus({ preventScroll: true });
  }

  function activateEquipment(target) {
    const group = target.closest(equipmentSelector);
    const item = group && equipmentById.get(group.id);
    if (item) showItem(item);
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
  search.addEventListener('compositionend', showSearchResults);
  search.addEventListener('focus', showSearchResults);
  searchForm.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !event.isComposing) searchResults.hidden = true;
  });
  searchForm.addEventListener('submit', event => {
    event.preventDefault();
    const [item] = findEquipment(search.value);
    if (item) locate(item);
    else showSearchResults();
  });
  searchResults.addEventListener('click', event => {
    const result = event.target.closest('.result');
    if (result) locate(equipmentById.get(result.dataset.equipmentId));
  });
  categoryFilters.addEventListener('click', event => {
    const button = event.target.closest('button[data-category]');
    if (!button) return;
    chooseCategory(button.dataset.category === activeCategory ? '' : button.dataset.category);
    search.value = '';
    showSearchResults();
  });
  document.addEventListener('pointerdown', event => {
    if (!searchForm.contains(event.target) && !categoryFilters.contains(event.target) && !searchResults.contains(event.target)) {
      searchResults.hidden = true;
      if (activeCategory) chooseCategory('');
    }
  });
  byId('close-details').addEventListener('click', () => {
    details.hidden = true;
    selectedGroup?.focus({ preventScroll: true });
  });
  byId('zoom-in').addEventListener('click', () => camera.zoomBy(1.5));
  byId('zoom-out').addEventListener('click', () => camera.zoomBy(1 / 1.5));
  reset.addEventListener('click', () => {
    details.hidden = true;
    searchResults.hidden = true;
    search.value = '';
    chooseCategory('');
    deselect();
    camera.reset();
  });

  GymJournal.mount({ equipment: equipment.filter(item => item.category !== '收纳'), element: journal });
  function setView(showJournal, item, moveId) {
    byId('view-map').setAttribute('aria-pressed', String(!showJournal));
    byId('view-journal').setAttribute('aria-pressed', String(showJournal));
    searchResults.hidden = true;
    mapPanel.hidden = showJournal;
    journal.hidden = !showJournal;
    if (showJournal) GymJournal.open(item, moveId);
  }
  byId('view-map').addEventListener('click', () => setView(false));
  byId('view-journal').addEventListener('click', () => setView(true));
  byId('record-equipment').addEventListener('click', () => {
    if (selectedGroup) setView(true, equipmentById.get(selectedGroup.id));
  });
  byId('details-moves').addEventListener('click', event => {
    const button = event.target.closest('button[data-move-id]');
    if (button && selectedGroup) setView(true, equipmentById.get(selectedGroup.id), button.dataset.moveId);
  });
})();
