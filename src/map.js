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
  let switchContext=null, switchReturn=null;
  let mapIntent='browse',browseState=null;
  const suggestions=byId('map-suggestions');
  const station=item=>({id:item.id,category:item.category,moves:movesFor.get(item.id).map(m=>m.id)});
  const relation=(item,moveId,ctx=switchReturn)=>GymRecordCore.equipmentRelation(ctx,station(item),moveId);
  function switchValid(ctx){
    if(!ctx||ctx!==switchReturn||activeView!=='map'||GymJournal.writing()||GymJournal.navigationState().profileId!==ctx.profileId)return null;
    if(ctx.journalDate!==(mapRecordDay||GymPlans.localDate()))return null;
    const fresh=GymJournal.switchContext(ctx.moveId,ctx.id,ctx.journalDate);
    return fresh&&fresh.profileId===ctx.profileId?fresh:null;
  }
  function renderSuggestions(){
    const model=mapIntent==='browse'&&!mapRecordDay&&details.hidden?GymJournal.mapSuggestions():{items:[]};
    suggestions.hidden=!model.items.length;
    const signature=JSON.stringify(model);if(suggestions.dataset.signature===signature)return;
    suggestions.dataset.signature=signature;suggestions.replaceChildren();
    if(suggestions.hidden)return;
    const title=document.createElement('h3');title.textContent=model.title;suggestions.append(title);
    for(const x of model.items){
      const b=document.createElement('button');b.type='button';b.className='map-suggestion';b.dataset.equipmentId=x.id;b.dataset.moveId=x.moveId;
      const name=document.createElement('span');name.textContent=x.name;const meta=document.createElement('small');meta.textContent=[x.code,x.progress].filter(Boolean).join(' · ');
      b.append(name,meta);suggestions.append(b);
    }
  }
  function clearSwitch(){const had=Boolean(switchContext);switchContext=null;switchReturn=null;delete mapPanel.dataset.switching;for(const item of equipment)byId(item.id).classList.remove('ep-switch-current','ep-switch-same','ep-switch-alt','ep-switch-muted');if(had)chooseCategory(activeCategory);}
  function highlightSwitch(ctx){switchContext=ctx;if(!ctx)return;for(const item of equipment){const ids=movesFor.get(item.id).map(x=>x.id),same=ids.includes(ctx.moveId),alt=!same&&ids.some(id=>ctx.alternatives.includes(id));const g=byId(item.id);g.classList.toggle('ep-switch-current',item.id===ctx.id);g.classList.toggle('ep-switch-same',same);g.classList.toggle('ep-switch-alt',alt);g.classList.toggle('ep-switch-muted',!same&&!alt);}byId('map-filter-summary').hidden=false;byId('map-filter-count').textContent='';for(const [cls,label] of [['same','同动作'],['alt','备选']]){const legend=document.createElement('span');legend.className='ep-map-legend '+cls;legend.textContent=label;byId('map-filter-count').append(legend);}mapPanel.dataset.switching='true';}
  function selectSwitch(item,moveId,explicitAlternative=false){
    const ctx=switchReturn,fresh=switchValid(ctx),kind=fresh?relation(item,moveId,fresh):'unrelated';
    if(!fresh){showItem(item,0,moveId);byId('details-switch-note').hidden=false;byId('details-switch-note').textContent='训练人、日期或计划已变化，请返回训练后重新选择。';byId('record-equipment').hidden=true;return false;}
    if(kind==='unrelated'||kind==='alternative'&&!explicitAlternative)return false;
    if(kind==='current')return returnFromMap();
    const day=mapRecordDay;setView(true,item,moveId,day);setMapRecordDay();return true;
  }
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
    if (normalize(search.value)) {
      const items = queryEquipment(search.value);
      if (items.some(entry => entry.id === item.id)) return { label: '搜索', items };
    }
    if (activeCategory) {
      const items = categoryQueue(activeCategory);
      if (items.some(entry => entry.id === item.id)) return { label: activeCategory, items };
    }
    return { label: '全部', items: equipment.slice().sort(byCode) };
  }

  function createCamera() {
    const { x: left, y: top, width, height } = floorPlan.viewBox.baseVal;
    const maxZoom = 20;
    let zoom = 1, referenceFit=0;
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
      if(size.width<=0||size.height<=0)return;
      const scale = scaleFor(size);
      world.setAttribute('transform', `matrix(${scale} 0 0 ${scale} ${size.width / 2 - x * scale} ${size.height / 2 - y * scale})`);
      svg.dataset.detailLevel=scale/size.fit>=2.5?'near':'overview';
      svg.dataset.labelDensity=scale<.45?'compact':'full';
    }

    function scheduleRender() {
      if (!frame) frame = requestAnimationFrame(render);
    }

    function scaleFor(size){if(!referenceFit&&size.width>0&&size.height>0)referenceFit=size.fit;return (referenceFit||size.fit)*zoom;}
    function constrain(size) {
      if(size.width<=0||size.height<=0)return;
      const scale=scaleFor(size),margin=12;
      function axis(value,start,length,pixels){const half=Math.max(0,pixels/2-margin)/scale;return length<=half*2?start+length/2:clamp(value,start+half,start+length-half);}
      x=axis(x,left,width,size.width);y=axis(y,top,height,size.height);
    }

    new ResizeObserver(scheduleRender).observe(svg);
    return {
      capture: () => ({x,y,zoom,referenceFit}),
      restore(s) { if(!s||![s.x,s.y,s.zoom].every(Number.isFinite))return; x=s.x;y=s.y;zoom=clamp(s.zoom,1,maxZoom);referenceFit=Number.isFinite(s.referenceFit)&&s.referenceFit>0?s.referenceFit:0;scheduleRender(); },
      isReady: () => svg.clientWidth > 0 && svg.clientHeight > 0,
      toLocal(clientX, clientY) {
        const rect = svg.getBoundingClientRect();
        return { x: clientX - rect.left, y: clientY - rect.top };
      },
      panBy(dx, dy) {
        const size = viewport();
        const scale=scaleFor(size);
        x -= dx / scale;
        y -= dy / scale;
        constrain(size);
        scheduleRender();
      },
      zoomBetween(from, to, factor) {
        const size = viewport();
        const scale=scaleFor(size),next = clamp(zoom * factor, 1, maxZoom),nextScale=scale*next/zoom;
        x += (from.x - size.width / 2) / scale - (to.x - size.width / 2) / nextScale;
        y += (from.y - size.height / 2) / scale - (to.y - size.height / 2) / nextScale;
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
        const base=scaleFor(size)/zoom;
        const fitTarget = Math.min(size.width * .76 / bounds.width, size.height * .76 / bounds.height) / base;
        zoom = clamp(Math.min(fitTarget, Math.max(zoom, 3)), 1, maxZoom);
        x = bounds.x + bounds.width / 2;
        y = bounds.y + bounds.height / 2;
        scheduleRender();
      },
      ensureVisible(bounds){
        const size=viewport();if(size.width<=0||size.height<=0)return;
        const scale=scaleFor(size),cx=bounds.x+bounds.width/2,cy=bounds.y+bounds.height/2;
        const margin=20,dx=Math.max(0,size.width/2-margin)/scale,dy=Math.max(0,size.height/2-margin)/scale;
        if(cx<x-dx)x=cx+dx;else if(cx>x+dx)x=cx-dx;
        if(cy<y-dy)y=cy+dy;else if(cy>y+dy)y=cy-dy;
        scheduleRender();
      },
      reset() {
        const size=viewport();referenceFit=size.width>0&&size.height>0?size.fit:0;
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
    prev.hidden = !multiple || Boolean(switchContext);
    next.hidden = !multiple || Boolean(switchContext);
    prev.disabled = index <= 0;
    next.disabled = index < 0 || index >= items.length - 1;
  }

  function showItem(item, slideDirection = 0, preferredMove = '') {
    deselect();
    selectedGroup = byId(item.id);
    selectedGroup.classList.add('is-selected');
    selectedGroup.setAttribute('aria-pressed', 'true');
    for (const bounds of item.subBounds || [item.bounds]) {
      selection.append(svgElement('rect', { ...bounds, rx: 4, class: 'selection-outline' }));
    }
    byId('details-id').textContent = item.code;
    byId('details-title').textContent = GymCatalog.displayName(item);
    byId('details-name-status').hidden = item.nameStatus !== '待核';
    const storage = item.category === '收纳';
    let { visible, other } = categoryMovesFor(item);
    const all=movesFor.get(item.id),compatible=switchReturn?all.filter(move=>relation(item,move.id)!=='unrelated'):[];
    if(compatible.length){visible=compatible;other=all.filter(move=>!compatible.includes(move));}
    if(preferredMove&&!visible.some(m=>m.id===preferredMove)){const chosen=all.find(m=>m.id===preferredMove);if(chosen){visible=[chosen,...visible];other=other.filter(m=>m.id!==preferredMove);}}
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
    showMove(item, visible.find(m=>m.id===preferredMove)?.id||visible.find(m=>m.id===switchReturn?.moveId)?.id||visible[0]?.id);
    updateDetailsPager(item);
    details.hidden = false;renderSuggestions();
    requestAnimationFrame(()=>{if(!details.hidden&&selectedGroup?.id===item.id)camera.ensureVisible(item.bounds);});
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
    actionSummary.hidden = Boolean(move && (move.name === GymCatalog.displayName(item) || !byId('details-moves').hidden));
    byId('details-cue-text').textContent = instructions?.[2] ?? '';
    byId('details-more').hidden = storage || Boolean(switchContext);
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
    const kind=switchReturn?relation(item,selectedMoveId):'browse';
    const note=byId('details-switch-note');
    note.hidden=!switchReturn||kind==='current'||kind==='same';
    note.textContent=kind==='alternative'?'这是计划中的备选动作，原训练记录保留，重量按新动作独立填写。':kind==='unrelated'?'此器械不能直接替换当前动作，可返回后另选动作。':'';
    record.hidden=storage||Boolean(switchReturn&&kind==='unrelated');
    record.textContent=kind==='current'?'返回训练':kind==='same'?'使用此器械':kind==='alternative'?'确认改练 '+move.name:'记录训练';
    record.setAttribute('aria-label',record.textContent);
    renderRecordContext(item,selectedMoveId);
  }

  function renderRecordContext(item,moveId){
    const target=byId('details-record-context'), context=GymJournal.equipmentContext(item.id,moveId,mapRecordDay||GymPlans.localDate());
    target.dataset.profileId=context?.personId||'';
    const parts=context?.lastValue?[`上次 ${context.lastValue}`]:[];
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
      const moveNames = movesFor.get(item.id).map(move => move.name);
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

  function queryEquipment(query) {
    const matches=findEquipment(query);
    return activeCategory?matches.filter(item=>matchesCategory(item,activeCategory)):matches;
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
    name.textContent = GymCatalog.displayName(item);
    // The map and stable visible code already identify the location.
    button.append(number, name);
    if (item.nameStatus === '待核') {
      const status = document.createElement('small');
      status.className = 'result-status';
      status.textContent = '名称待核';
      button.append(status);
    }
    if(switchReturn){const kind=relation(item);if(kind==='alternative'||kind==='current'){const hint=document.createElement('small');hint.textContent=kind==='current'?'当前':'备选';button.append(hint);}}
    if (activeCategory && item.category !== activeCategory) {
      const related = document.createElement('small');
      related.textContent = '关联动作'; // keep classification in the accessible description only
      button.setAttribute('aria-description',related.textContent);
    }
    row.append(button);
    searchResults.append(row);
  }

  function hideSearchResults() {
    searchResults.hidden = true;

  }

  function showSearchResults(showCategory = false) {
    searchResults.replaceChildren();
    if (!showCategory && !normalize(search.value)) {hideSearchResults();setFilters(true);return;}
    setFilters(false);
    searchResults.hidden = false;
    searchResults.scrollTop = 0;
    let matches = normalize(search.value) ? queryEquipment(search.value) : activeCategory ? categoryQueue(activeCategory) : equipment.slice().sort(byCode);
    if(switchReturn){const rank={current:0,same:1,alternative:2,unrelated:3};matches=matches.slice().sort((a,b)=>rank[relation(a)]-rank[relation(b)]);}
    if (!matches.length) {
      const row = document.createElement('li');
      row.className = 'no-results';
      row.textContent = activeCategory ? '当前部位无匹配结果，可取消筛选后再查找' : '无搜索结果';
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
        canTap = false;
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
      const tap=canTap&&pointers.size===0&&camera.isReady();
      canTap=false;
      if(tap)onTap(pointer.target);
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

  const allFilter=document.createElement('button');
  allFilter.type='button';allFilter.dataset.category='';allFilter.textContent='全部';allFilter.setAttribute('aria-pressed','true');categoryFilters.append(allFilter);
  const filterToggle=byId('map-filter-toggle');
  function setFilters(open){categoryFilters.hidden=!open;filterToggle.setAttribute('aria-expanded',String(open));}
  filterToggle.addEventListener('click',()=>{if(!categoryFilters.hidden){setFilters(false);return;}hideSearchResults();search.blur();setFilters(true);});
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
      ? `${GymCatalog.categoryNames[category]} · ${primaryCount+relatedCount} 台` : '';
    filterToggle.dataset.active=String(Boolean(category));
    filterToggle.setAttribute('aria-label',category?'按部位筛选，当前'+(GymCatalog.categoryNames[category]||category):'按部位筛选');
    if(switchContext)highlightSwitch(switchContext);
  }

  function locate(item) {
    hideSearchResults();setFilters(false);
    search.blur();
    showItem(item);
    camera.focus(item.bounds);
    window.EasyViewport.focus(byId('details-title'),{scroll:false});
  }

  function activateEquipment(target) {
    const group = target.closest(equipmentSelector);
    const item = group && equipmentById.get(group.id);
    if (item) {
      hideSearchResults();
      setFilters(false);
      if(switchReturn){const kind=relation(item);if(kind==='same'||kind==='current'){selectSwitch(item,switchReturn.moveId);return;}}
      showItem(item);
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
    if (!event.isComposing) showSearchResults();
  });
  search.addEventListener('compositionend', () => showSearchResults());
  search.addEventListener('focus', () => showSearchResults());
  searchForm.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !event.isComposing) {hideSearchResults();setFilters(false);}
  });
  searchForm.addEventListener('submit', event => {
    event.preventDefault();
    const matches = queryEquipment(search.value);
    if (matches.length === 1) {if(switchContext){activateEquipment(byId(matches[0].id));}else locate(matches[0]);}
    else showSearchResults();
  });
  searchResults.addEventListener('click', event => {
    const result = event.target.closest('.result');
    if(result){const item=equipmentById.get(result.dataset.equipmentId);if(switchContext){activateEquipment(byId(item.id));}else locate(item);}
  });
  categoryFilters.addEventListener('click', event => {
    const button = event.target.closest('button[data-category]');
    if (!button) return;
    // Choosing a category is a fresh lookup; subsequent typing narrows it.
    search.value='';chooseCategory(button.dataset.category);setFilters(false);search.blur();
    showSearchResults(true);
  });
  searchResults.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    hideSearchResults();
    window.EasyViewport.focus(filterToggle);
  });
  document.addEventListener('pointerdown', event => {
    if (!event.target.closest('.map-search')) {hideSearchResults();setFilters(false);}
  });
  function closeDetails() {
    details.hidden = true;
    selectedGroup?.focus({ preventScroll: true });
    deselect();renderSuggestions();
  }
  byId('close-details').addEventListener('click', closeDetails);
  byId('zoom-in').addEventListener('click', () => camera.zoomBy(1.5));
  byId('zoom-out').addEventListener('click', () => camera.zoomBy(1 / 1.5));
  reset.addEventListener('click', () => camera.reset());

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
    const {pane,visible,recording,training,primary,title,back,backfillMode,journalDate}=currentNavigation();
    const app=document.querySelector('.app');app.dataset.recording=String(recording);
    document.querySelector('.view-switch').hidden=recording;
    byId('journal-person-dock').hidden=!recording;
    byId('easy-person-avatar').hidden=recording;byId('easy-person-menu').hidden=recording;
    byId('easy-finish-recording').hidden=!recording;
    byId('easy-training-tabs').hidden=!training||recording;byId('easy-training-today').setAttribute('aria-pressed',String(training&&pane==='log'));byId('view-map').hidden=!training||recording;byId('easy-map-back').hidden=!back;
    app.dataset.primary=primary;
    byId('easy-page-title').textContent=activeView==='map'&&switchReturn?'更换器械':title;
    const iso=GymPlans.localDate(),date=GymPlans.shortDate(iso)+' · '+GymPlans.dayNames[GymPlans.weekdayNumber(iso)];
    byId('easy-page-subtitle').textContent=recording?(backfillMode?journalDate:''):!visible?'':training?date:'';
    byId('easy-page-subtitle').hidden=!byId('easy-page-subtitle').textContent;
    for(const [id,selected] of [['view-map',!visible],['view-journal',training],['view-plan',visible&&pane==='plan'],['view-data',visible&&['history','measurements'].includes(pane)],['view-health',visible&&pane==='health']]) byId(id).setAttribute('aria-pressed',String(selected));
  }
  let mapOrigin=null;const mapPointers=new Set();
  function captureBrowse(){return {camera:camera.capture(),category:activeCategory,search:search.value,selectedId:details.hidden?'':selectedGroup?.id,moveId:selectedMoveId,results:!searchResults.hidden,filters:!categoryFilters.hidden};}
  function clearMapTransient() {
    hideSearchResults();setFilters(false);details.hidden=true;deselect();selectedMoveId='';search.value='';chooseCategory('');suggestions.hidden=true;mapIntent='browse';
  }
  function restoreBrowse(){
    clearMapTransient();
    if(browseState){const s=browseState;chooseCategory(s.category||'');search.value=s.search||'';
      const item=equipmentById.get(s.selectedId);if(item)showItem(item,0,s.moveId);
      renderSuggestions();camera.restore(s.camera);if(s.results)showSearchResults(true);else if(s.filters)setFilters(true);
    }else{renderSuggestions();camera.reset();}
  }
  function setView(showJournal, item, moveId, recordDay, destination, restoreState) {
    if(GymJournal.writing())return;
    if(showJournal&&destination&&!item&&activeView==='journal'&&GymJournal.navigationState().pane===destination&&!(destination==='log'&&GymJournal.navigationState().backfillMode))return;
    if(!showJournal&&activeView==='journal'){mapOrigin=GymJournal.captureUpdateState();if(GymJournal.navigationState().recording||GymJournal.navigationState().backfillMode)GymJournal.finishRecording();}
    if(showJournal&&activeView==='map'&&mapIntent==='browse'&&!mapRecordDay&&!switchReturn)browseState=captureBrowse();
    hideSearchResults();setFilters(false);
    activeView=showJournal?'journal':'map';
    mapPanel.hidden=showJournal;
    journal.hidden=!showJournal;
    if(showJournal){
      clearSwitch();clearMapTransient();
      if(!item)mapOrigin=null;
      if(restoreState)GymJournal.restoreUpdateState(restoreState);
      else {GymJournal.open(item,moveId,recordDay);if(destination)byId('journal-show-'+destination).click();}
    }
    updateNavigation();
  }
  journal.addEventListener('journal-pane',updateNavigation);
  journal.addEventListener('journal-context',()=>{const actor=GymJournal.navigationState().profileId;if(activeView==='map'&&mapOrigin&&mapOrigin.profileId!==actor){const scoped=Boolean(switchContext||mapRecordDay);mapOrigin={pane:mapOrigin.pane,profileId:actor};clearSwitch();setMapRecordDay();if(scoped)clearMapTransient();}else if(switchContext&&switchContext.profileId!==actor){clearSwitch();setMapRecordDay();clearMapTransient();}updateNavigation();if(selectedGroup&&!details.hidden)renderRecordContext(equipmentById.get(selectedGroup.id),selectedMoveId);if(activeView==='map')renderSuggestions();});
  byId('view-map').addEventListener('click', () => {
    clearSwitch();setFilters(false);setMapRecordDay();
    setView(false);restoreBrowse();
  });
  function returnFromMap(){
    if(GymJournal.writing()||activeView!=='map')return false;
    const origin=mapOrigin,previous=switchReturn;mapOrigin=null;clearSwitch();setMapRecordDay();
    if(previous){setView(true,undefined,undefined,undefined,'log');GymJournal.resumeSwitch(previous);}
    else if(origin)setView(true,undefined,undefined,undefined,undefined,origin);
    else setView(true,undefined,undefined,undefined,'log');
    lastBack=0;return true;
  }
  function finishActiveRecording(){
    if(GymJournal.writing()||!currentNavigation().recording)return false;
    const origin=mapOrigin;mapOrigin=null;
    if(!GymJournal.finishRecording())return false;
    if(origin&&origin.profileId===GymJournal.navigationState().profileId)GymJournal.restoreUpdateState(origin);
    lastBack=0;return true;
  }
  byId('easy-map-back').addEventListener('click',returnFromMap);
  byId('easy-finish-recording').addEventListener('click',finishActiveRecording);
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
    if(switchReturn){clearSwitch();mapIntent='browse';details.hidden=true;deselect();}
    setMapRecordDay();renderSuggestions();updateNavigation();
    window.EasyViewport.focus(search);
  });
  journal.addEventListener('pick-equipment', event => {
    clearSwitch();clearMapTransient();mapIntent='locate';setMapRecordDay(event.detail.day);
    setView(false);
    window.EasyViewport.focus(search,{scroll:false});
  });
  journal.addEventListener('switch-equipment',event=>{const {id,moveId,day}=event.detail,ctx=GymJournal.switchContext(moveId,id,day||GymPlans.localDate());if(!ctx||GymJournal.writing())return;clearSwitch();clearMapTransient();mapIntent='switch';setMapRecordDay(day);setView(false);switchReturn={...ctx,day};highlightSwitch(ctx);camera.reset();updateNavigation();renderSuggestions();});
  journal.addEventListener('locate-equipment', event => {
    const item = equipmentById.get(event.detail.id);
    if (!item) return;
    clearSwitch();clearMapTransient();mapIntent='locate';
    setMapRecordDay(event.detail.day || '');
    setView(false);
    showItem(item,0,event.detail.moveId);camera.focus(item.bounds);
  });
  journal.addEventListener('filter-muscle', event => {
    const category = event.detail?.category ?? '';
    clearSwitch();clearMapTransient();mapIntent='browse';setMapRecordDay();
    chooseCategory(category);
    setView(false);renderSuggestions();camera.reset();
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
    const item=equipmentById.get(selectedGroup.id);
    if(switchReturn){selectSwitch(item,selectedMoveId,true);return;}
    if(!item||item.category==='收纳')return;
    const recordDay=mapRecordDay;
    setView(true,item,selectedMoveId,recordDay);setMapRecordDay();
  });
  byId('details-moves').addEventListener('click', event => {
    const button = event.target.closest('button[data-move-id]');
    if (button && selectedGroup) {const item=equipmentById.get(selectedGroup.id);showMove(item,button.dataset.moveId);}
  });
  suggestions.addEventListener('click',event=>{const b=event.target.closest('button[data-equipment-id]'),item=b&&equipmentById.get(b.dataset.equipmentId);if(!item)return;hideSearchResults();setFilters(false);showItem(item,0,b.dataset.moveId);camera.focus(item.bounds);});
  // The native shell can invoke the same single-step handler in a future signed APK.
  let lastBack=0;const openedDialogs=[];
  function syncDialogs(){for(let i=openedDialogs.length-1;i>=0;i--)if(!openedDialogs[i].open)openedDialogs.splice(i,1);for(const d of document.querySelectorAll('dialog[open]'))if(!openedDialogs.includes(d))openedDialogs.push(d);}
  new MutationObserver(syncDialogs).observe(document.body,{subtree:true,attributes:true,attributeFilter:['open'],childList:true});
  window.EasyProBack=()=>{syncDialogs();if(GymJournal.writing())return true;const active=document.activeElement;if(active?.matches('input:not([type=checkbox]):not([type=radio]),textarea,[contenteditable=true]')){active.blur();lastBack=0;return true;}const top=openedDialogs.at(-1);if(top){if(typeof top.requestCloseSafely==='function')void top.requestCloseSafely();else top.close();lastBack=0;return true;}if(currentNavigation().recording){finishActiveRecording();return true;}if(journal.hidden&&!searchResults.hidden){hideSearchResults();lastBack=0;return true;}if(journal.hidden&&!categoryFilters.hidden){setFilters(false);lastBack=0;return true;}if(journal.hidden&&!details.hidden){closeDetails();lastBack=0;return true;}if(journal.hidden){returnFromMap();return true;}if(GymJournal.navigationState().pane==='measurements'){GymJournal.returnFromMeasurements();lastBack=0;return true;}if(GymJournal.navigationState().pane!=='log'){byId('view-journal').click();lastBack=0;return true;}if(Date.now()-lastBack<1800)return false;lastBack=Date.now();const toast=document.createElement('div');toast.className='health-toast';toast.setAttribute('role','status');toast.textContent='再按一次退出';document.body.append(toast);setTimeout(()=>toast.remove(),1700);return true;};
  document.addEventListener('backbutton',()=>{if(!window.EasyProBack())navigator.app?.exitApp?.();});
  function armBack(){try{if(!history.state?.epBackGuard)history.pushState({...history.state,epBackGuard:true},'',location.href);}catch{}}
  document.addEventListener('pointerdown',armBack,{once:true,capture:true});document.addEventListener('keydown',armBack,{once:true,capture:true});
  window.addEventListener('popstate',()=>{if(history.state?.epBackGuard)return;if(window.EasyProBack())armBack();else history.back();});
  setView(true,undefined,undefined,undefined,'log');
  window.EasyProUpdateView={
    capture(){return {map:activeView==='map',journal:GymJournal.captureUpdateState(),mapOrigin,mapRecordDay,mapIntent,browseState,switchReturn,switchContext,category:activeCategory,search:search.value,selectedId:details.hidden?'':selectedGroup?.id,selectedMoveId,camera:camera.capture()};},
    restore(s){
      if(!s)return;
      if(s.map){
        setView(false);const actor=GymJournal.navigationState().profileId;
        if(s.mapOrigin?.profileId===actor)mapOrigin=s.mapOrigin;
        if(s.journal?.profileId===actor){
          setMapRecordDay(s.mapRecordDay&&s.mapRecordDay<GymPlans.localDate()?s.mapRecordDay:'');
          if(typeof s.category==='string'&&categories.includes(s.category))chooseCategory(s.category);
          if(typeof s.search==='string')search.value=s.search;
          browseState=s.browseState||null;mapIntent=s.mapIntent==='locate'?'locate':'browse';
          if(s.switchReturn?.profileId===actor&&s.switchReturn.journalDate===(mapRecordDay||GymPlans.localDate())){switchReturn=s.switchReturn;const fresh=switchValid(switchReturn);if(fresh){mapIntent='switch';highlightSwitch(fresh);}else switchReturn=null;}
          const item=equipmentById.get(s.selectedId);if(item)showItem(item,0,s.selectedMoveId);
          camera.restore(s.camera);renderSuggestions();
        }
      }else GymJournal.restoreUpdateState(s.journal);
      updateNavigation();
    },
    blocked(){return mapPointers.size>0||GymJournal.updateBlocked();}
  };
  try{const raw=sessionStorage.getItem('easy-pro-update-view');if(raw){sessionStorage.removeItem('easy-pro-update-view');window.EasyProUpdateView.restore(JSON.parse(raw));}}catch{}
})();
