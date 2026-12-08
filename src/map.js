(() => {
  'use strict';

  // Geometry is in world units; labels are in CSS pixels.
  const MAP_STYLE=Object.freeze({margin:8,nearWidth:116,stationWidth:48,tapSlop:7,maxZoom:20,labelGap:4});
  const overlaps=(a,b,gap=0)=>a.left<b.right+gap&&a.right+gap>b.left&&a.top<b.bottom+gap&&a.bottom+gap>b.top;
  function labelLayout(candidates,viewport,blocked=[]){
    const accepted=[];
    for(const c of candidates.slice().sort((a,b)=>b.priority-a.priority||a.id.localeCompare(b.id))){
      if(![c.x,c.y,c.width,c.height].every(Number.isFinite)||c.width<=0||c.height<=0)continue;
      for(const dy of (c.priority>=90?[0,-c.height-4,c.height+4]:[0])){
        const r={left:c.x-c.width/2,right:c.x+c.width/2,top:c.y+dy-c.height/2,bottom:c.y+dy+c.height/2};
        if(r.left<viewport.left||r.right>viewport.right||r.top<viewport.top||r.bottom>viewport.bottom)continue;
        if(blocked.some(b=>overlaps(r,b,MAP_STYLE.labelGap))||accepted.some(b=>overlaps(r,b,MAP_STYLE.labelGap)))continue;
        accepted.push({...c,...r,y:c.y+dy});break;
      }
    }
    return accepted;
  }
  function fitBounds(center,scale,bounds,viewport,safe){
    const roomX=safe.right-safe.left,roomY=safe.bottom-safe.top;
    if(!(scale>0&&roomX>0&&roomY>0&&bounds.width>0&&bounds.height>0))return {...center,scale};
    const nextScale=Math.min(scale,roomX/bounds.width,roomY/bounds.height);
    const left=viewport.width/2+(bounds.x-center.x)*nextScale,right=left+bounds.width*nextScale;
    const top=viewport.height/2+(bounds.y-center.y)*nextScale,bottom=top+bounds.height*nextScale;
    const dx=left<safe.left?safe.left-left:right>safe.right?safe.right-right:0;
    const dy=top<safe.top?safe.top-top:bottom>safe.bottom?safe.bottom-bottom:0;
    return {x:center.x-dx/nextScale,y:center.y-dy/nextScale,scale:nextScale};
  }
  function visualState(selected,sw,categoryMatch){return selected?'selected':sw||(categoryMatch===null?'normal':categoryMatch?'match':'muted');}
  function levelFor(scale,typicalWidth=100){const px=scale*typicalWidth;return px>=MAP_STYLE.nearWidth?'near':px>=MAP_STYLE.stationWidth?'browse':'overview';}
  function create({equipment,training,onPick,onReturn,onContextChange}) {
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
  const equipmentById = new Map(equipment.map(item => [item.id, item]));
  const movesFor = new Map(equipment.map(item => [item.id, training.moves(item)]));
  const categories = ['胸', '背', '肩', '腿', '臀', '腹', '臂', '综合', '自由', '收纳', '待核'];
  const categoryFilters = byId('category-filters');
  const mapPanel = byId('map-panel');
  let active=false;
  const labelLayer=byId('map-labels'),controls=byId('map-controls');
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
  const relation=(item,moveId,ctx=switchReturn)=>training.relation(ctx,station(item),moveId);
  function switchValid(ctx){
    if(!ctx||ctx!==switchReturn||!active||training.writing()||training.actor()!==ctx.profileId)return null;
    if(ctx.journalDate!==(mapRecordDay||training.today()))return null;
    const fresh=training.switchContext(ctx.moveId,ctx.id,ctx.journalDate);
    return fresh&&fresh.profileId===ctx.profileId?fresh:null;
  }
  function renderSuggestions(){
    const model=active&&mapIntent==='browse'&&!mapRecordDay&&details.hidden?training.suggestions():{items:[]};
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
  function syncVisualStates(){
    for(const item of equipment){
      const group=byId(item.id),match=activeCategory?matchesCategory(item,activeCategory):null;
      let sw=null;
      if(switchContext){const ids=movesFor.get(item.id).map(x=>x.id);sw=item.id===switchContext.id?'current':ids.includes(switchContext.moveId)?'same':ids.some(id=>switchContext.alternatives.includes(id))?'alt':'muted';}
      group.dataset.mapState=visualState(group===selectedGroup,sw,match);
    }
    camera.requestRender();
  }
  function clearSwitch(){const had=Boolean(switchContext);switchContext=null;switchReturn=null;delete mapPanel.dataset.switching;for(const item of equipment)byId(item.id).classList.remove('ep-switch-current','ep-switch-same','ep-switch-alt','ep-switch-muted');if(had)chooseCategory(activeCategory);else syncVisualStates();}
  function highlightSwitch(ctx){switchContext=ctx;if(!ctx)return;for(const item of equipment){const ids=movesFor.get(item.id).map(x=>x.id),same=ids.includes(ctx.moveId),alt=!same&&ids.some(id=>ctx.alternatives.includes(id));const g=byId(item.id);g.classList.toggle('ep-switch-current',item.id===ctx.id);g.classList.toggle('ep-switch-same',same);g.classList.toggle('ep-switch-alt',alt);g.classList.toggle('ep-switch-muted',!same&&!alt);}byId('map-filter-summary').hidden=false;byId('map-filter-count').textContent='';for(const [cls,label] of [['same','同动作'],['alt','备选']]){const legend=document.createElement('span');legend.className='ep-map-legend '+cls;legend.textContent=label;byId('map-filter-count').append(legend);}mapPanel.dataset.switching='true';syncVisualStates();}
  function selectSwitch(item,moveId,explicitAlternative=false){
    const ctx=switchReturn,fresh=switchValid(ctx),kind=fresh?relation(item,moveId,fresh):'unrelated';
    if(!fresh){showItem(item,0,moveId);byId('details-switch-note').hidden=false;byId('details-switch-note').textContent='训练人、日期或计划已变化，请返回训练后重新选择。';byId('record-equipment').hidden=true;return false;}
    if(kind==='unrelated'||kind==='alternative'&&!explicitAlternative)return false;
    if(kind==='current')return onReturn();
    return onPick({item,moveId,day:mapRecordDay});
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

  const typicalWidth=equipment.map(e=>e.bounds.width).sort((a,b)=>a-b)[Math.floor(equipment.length/2)]||100;
  const zones=new Map();
  for(const item of equipment){
    if(!item.zone)continue;
    const b=item.bounds,z=zones.get(item.zone)||{left:Infinity,top:Infinity,right:-Infinity,bottom:-Infinity};
    z.left=Math.min(z.left,b.x);z.top=Math.min(z.top,b.y);z.right=Math.max(z.right,b.x+b.width);z.bottom=Math.max(z.bottom,b.y+b.height);zones.set(item.zone,z);
  }
  const labelMeasure=document.createElement('canvas').getContext('2d'),labelWidths=new Map();
  let lastLabelKey='',labelFontKey='';
  function renderLabels(size,scale,x,y){
    const level=levelFor(scale,typicalWidth);
    if(svg.dataset.detailLevel!==level)svg.dataset.detailLevel=level;
    const root=getComputedStyle(document.documentElement),unit=parseFloat(root.fontSize)||16,family=root.getPropertyValue('--ep-font-family').trim()||'system-ui',fontKey=unit+'|'+family;
    if(fontKey!==labelFontKey){labelWidths.clear();labelFontKey=fontKey;}
    const project=(wx,wy)=>({x:size.width/2+(wx-x)*scale,y:size.height/2+(wy-y)*scale});
    const candidates=[];
    function candidate(id,text,role,priority,wx,wy,available=Infinity){
      const font=unit*(role==='zone'?.875:role==='code'?.75:.8125),point=project(wx,wy),weight=role==='selected'||role==='zone'?600:500,key=weight+'|'+font+'|'+text;
      if(!labelWidths.has(key)){if(labelMeasure)labelMeasure.font=weight+' '+font+'px '+family;labelWidths.set(key,Math.ceil(labelMeasure?.measureText(text).width??text.length*font)+8);}
      const width=labelWidths.get(key),height=Math.ceil(font*1.35)+6;
      if(width>available||point.x+width/2<0||point.x-width/2>size.width||point.y+height/2<0||point.y-height/2>size.height)return false;
      candidates.push({id,text,role,priority,font,width,height,...point});return true;
    }
    if(level==='overview'&&!activeCategory&&!switchContext){
      for(const [zone,b] of zones)candidate('zone-'+zone,zone+'区','zone',40,(b.left+b.right)/2,(b.top+b.bottom)/2);
    }
    for(const item of equipment){
      const group=byId(item.id),state=group.dataset.mapState||'normal',chosen=group===selectedGroup,b=item.bounds;
      if(state==='muted'&&!chosen)continue;
      const important=chosen||['match','same','alt','current'].includes(state);
      if(!important&&level==='overview')continue;
      if(item.category==='收纳'&&!chosen&&level!=='near')continue;
      const name=GymCatalog.displayName(item),cx=b.x+b.width/2,cy=b.y+b.height/2,room=b.width*scale;
      const priority=chosen?100:state==='current'?85:state==='same'?80:state==='match'?75:state==='alt'?70:50;
      const hasName=candidate(item.id,name,chosen?'selected':'name',priority,cx,cy,chosen?size.width-16:Math.max(0,room+12));
      if(!hasName&&important)candidate(item.id,item.code,chosen?'selected':'code',priority,cx,cy,chosen?size.width-16:room+12);
      if(hasName&&level==='near'&&room>=MAP_STYLE.nearWidth)candidate(item.id+'-code',item.code,'code',priority-15,cx,cy+(unit*.8125*1.35+10)/scale,room-4);
    }
    const accepted=labelLayout(candidates,{left:MAP_STYLE.margin,top:MAP_STYLE.margin,right:size.width-MAP_STYLE.margin,bottom:size.height-MAP_STYLE.margin},size.control?[size.control]:[]);
    const key=JSON.stringify(accepted.map(c=>[c.id,c.text,c.role,c.font,Math.round(c.x*2)/2,Math.round(c.y*2)/2,c.width,c.height]));
    if(key===lastLabelKey)return;lastLabelKey=key;
    const fragment=document.createDocumentFragment();
    for(const c of accepted){
      const group=svgElement('g',{'data-map-label-id':c.id,'data-map-label-role':c.role});
      if(c.role==='selected'||c.role==='zone')group.append(svgElement('rect',{x:c.left,y:c.top,width:c.width,height:c.height,rx:5,class:'map-label-backdrop'}));
      const label=svgElement('text',{x:c.x,y:c.y,'font-size':c.font,'text-anchor':'middle','dominant-baseline':'central'});label.textContent=c.text;group.append(label);fragment.append(group);
    }
    labelLayer.replaceChildren(fragment);svg.dataset.renderer='ready';
  }
  function createCamera(){
    const {x:left,y:top,width,height}=floorPlan.viewBox.baseVal;
    let zoom=1,referenceFit=0,lastWidth=0,lastHeight=0,x=left+width/2,y=top+height/2,frame=0;
    const clampZoom=z=>clamp(z,1,MAP_STYLE.maxZoom);
    function viewport(){
      const rect=svg.getBoundingClientRect(),c=controls.getBoundingClientRect(),gutter=Math.min(8,rect.height/16);
      const control=c.width>0&&c.height>0?{left:c.left-rect.left-4,right:c.right-rect.left+4,top:c.top-rect.top-4,bottom:c.bottom-rect.top+4}:null;
      return {width:rect.width,height:rect.height,fit:Math.max(.001,Math.min((rect.width-12)/width,(rect.height-gutter*2)/height)),control};
    }
    function safeArea(size){
      const bottom=size.control?Math.max(MAP_STYLE.margin+1,Math.min(size.height-MAP_STYLE.margin,size.control.top)):size.height-MAP_STYLE.margin;
      return {left:MAP_STYLE.margin,right:Math.max(MAP_STYLE.margin+1,size.width-MAP_STYLE.margin),top:MAP_STYLE.margin,bottom};
    }
    function scaleFor(size){if(!referenceFit&&size.width>0&&size.height>0)referenceFit=size.fit;return (referenceFit||size.fit)*zoom;}
    function constrain(size){
      if(size.width<=0||size.height<=0)return;
      const scale=scaleFor(size);
      function axis(value,start,length,pixels){const half=Math.max(0,pixels/2-12)/scale;return length<=half*2?start+length/2:clamp(value,start+half,start+length-half);}
      x=axis(x,left,width,size.width);y=axis(y,top,height,size.height);
    }
    function keepVisible(bounds,size){
      if(!bounds||size.width<=0||size.height<=0)return;
      const result=fitBounds({x,y},scaleFor(size),bounds,size,safeArea(size));
      if(result.scale<scaleFor(size))zoom=clampZoom(result.scale/(referenceFit||size.fit));
      const adjusted=fitBounds({x,y},scaleFor(size),bounds,size,safeArea(size));
      x=adjusted.x;y=adjusted.y;
    }
    function render(){
      frame=0;if(!active)return;
      const size=viewport();if(size.width<=0||size.height<=0)return;
      const resized=Math.abs(size.width-lastWidth)>.5||Math.abs(size.height-lastHeight)>.5;
      if(resized){
        if(!referenceFit||Math.abs(size.width-lastWidth)>.5||zoom===1)referenceFit=size.fit;
        constrain(size);
        if(selectedGroup&&!details.hidden)keepVisible(equipmentById.get(selectedGroup.id)?.bounds,size);
        lastWidth=size.width;lastHeight=size.height;
      }
      const scale=scaleFor(size);
      world.setAttribute('transform','matrix('+scale+' 0 0 '+scale+' '+(size.width/2-x*scale)+' '+(size.height/2-y*scale)+')');
      renderLabels(size,scale,x,y);
    }
    function requestRender(){if(active&&!frame)frame=requestAnimationFrame(render);}
    const observer=new ResizeObserver(requestRender),themeObserver=new MutationObserver(requestRender);
    return {
      setActive(value){if(value){observer.observe(svg);themeObserver.observe(document.documentElement,{attributes:true,attributeFilter:['data-theme','data-ep-large-type','style']});requestRender();}else{observer.disconnect();themeObserver.disconnect();if(frame)cancelAnimationFrame(frame);frame=0;}},
      requestRender,
      capture:()=>({x,y,zoom,referenceFit}),
      restore(s){if(!s||![s.x,s.y,s.zoom].every(Number.isFinite))return;x=s.x;y=s.y;zoom=clampZoom(s.zoom);referenceFit=Number.isFinite(s.referenceFit)&&s.referenceFit>0?s.referenceFit:0;requestRender();},
      isReady:()=>active&&svg.clientWidth>0&&svg.clientHeight>0,
      toLocal(clientX,clientY){const r=svg.getBoundingClientRect();return{x:clientX-r.left,y:clientY-r.top};},
      panBy(dx,dy){const size=viewport(),scale=scaleFor(size);x-=dx/scale;y-=dy/scale;constrain(size);requestRender();},
      zoomBetween(from,to,factor){const size=viewport(),scale=scaleFor(size),next=clampZoom(zoom*factor),nextScale=scale*next/zoom;x+=(from.x-size.width/2)/scale-(to.x-size.width/2)/nextScale;y+=(from.y-size.height/2)/scale-(to.y-size.height/2)/nextScale;zoom=next;constrain(size);requestRender();},
      zoomBy(factor){const s=viewport(),center={x:s.width/2,y:s.height/2};this.zoomBetween(center,center,factor);},
      focus(bounds){const size=viewport();if(size.width<=0||size.height<=0)return;const base=scaleFor(size)/zoom,safe=safeArea(size),fitTarget=Math.min((safe.right-safe.left)*.92/bounds.width,(safe.bottom-safe.top)*.92/bounds.height)/base;zoom=clampZoom(Math.min(fitTarget,Math.max(zoom,3)));x=bounds.x+bounds.width/2;y=bounds.y+bounds.height/2;keepVisible(bounds,size);requestRender();},
      ensureVisible(bounds){const size=viewport();keepVisible(bounds,size);requestRender();},
      reset(){const s=viewport();referenceFit=s.width>0&&s.height>0?s.fit:0;zoom=1;x=left+width/2;y=top+height/2;requestRender();}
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
    syncVisualStates();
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
    syncVisualStates();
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
    requestAnimationFrame(()=>{if(active&&!details.hidden&&selectedGroup?.id===item.id)camera.ensureVisible(item.bounds);});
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
    const target=byId('details-record-context'), context=training.context(item.id,moveId,mapRecordDay||training.today());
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
    const tapTolerance = MAP_STYLE.tapSlop;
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
    const resetPointers=()=>{pointers.clear();canTap=false;};
    window.addEventListener('blur',resetPointers);
    document.addEventListener('visibilitychange',()=>{if(document.hidden)resetPointers();});
    return {blocked:()=>pointers.size>0,reset:resetPointers};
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
  syncVisualStates();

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
    if(switchContext)highlightSwitch(switchContext);else syncVisualStates();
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

  const gestures=attachMapGestures(svg, camera, activateEquipment);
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
    if (active&&!event.target.closest('.map-search')) {hideSearchResults();setFilters(false);}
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

  function setMapRecordDay(day = '') {
    mapRecordDay = day;
    byId('map-backfill').hidden = !day;
    byId('map-backfill-date').textContent = day ? `为 ${day} 补记 · 请选择器械` : '';
  }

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
    onPick({item,moveId:selectedMoveId,day:recordDay});
  });
  byId('details-moves').addEventListener('click', event => {
    const button = event.target.closest('button[data-move-id]');
    if (button && selectedGroup) {const item=equipmentById.get(selectedGroup.id);showMove(item,button.dataset.moveId);}
  });
  suggestions.addEventListener('click',event=>{const b=event.target.closest('button[data-equipment-id]'),item=b&&equipmentById.get(b.dataset.equipmentId);if(!item)return;hideSearchResults();setFilters(false);showItem(item,0,b.dataset.moveId);camera.focus(item.bounds);});
  byId('map-cancel-backfill').addEventListener('click',()=>{
    if(switchReturn){clearSwitch();mapIntent='browse';details.hidden=true;deselect();}
    setMapRecordDay();renderSuggestions();onContextChange();window.EasyViewport.focus(search);
  });
  return Object.freeze({
    setActive(value){active=Boolean(value);if(!active)gestures.reset();camera.setActive(active);},
    state:()=>({mapRecordDay,mapIntent,switchReturn,switchContext}),
    blocked:()=>gestures.blocked(),
    clearScope(){clearSwitch();setMapRecordDay();},
    clearDay(){setMapRecordDay();},
    hideOverlays(){hideSearchResults();setFilters(false);},
    closeOverlay(){if(!searchResults.hidden){hideSearchResults();return true;}if(!categoryFilters.hidden){setFilters(false);return true;}if(!details.hidden){closeDetails();return true;}return false;},
    rememberBrowse(){if(active&&mapIntent==='browse'&&!mapRecordDay&&!switchReturn)browseState=captureBrowse();},
    clearTransient:clearMapTransient,
    browse(){clearSwitch();setMapRecordDay();restoreBrowse();},
    locate(day,id,moveId){clearSwitch();clearMapTransient();mapIntent='locate';setMapRecordDay(day||'');const item=equipmentById.get(id);if(item){showItem(item,0,moveId);camera.focus(item.bounds);}else window.EasyViewport.focus(search,{scroll:false});},
    switch(ctx,day){clearSwitch();clearMapTransient();mapIntent='switch';setMapRecordDay(day);switchReturn={...ctx,day};highlightSwitch(ctx);camera.reset();renderSuggestions();},
    filter(category){clearSwitch();clearMapTransient();setMapRecordDay();chooseCategory(category);renderSuggestions();camera.reset();},
    refreshContext(){if(selectedGroup&&!details.hidden)renderRecordContext(equipmentById.get(selectedGroup.id),selectedMoveId);if(active)renderSuggestions();},
    capture(){return {mapRecordDay,mapIntent,browseState,switchReturn,switchContext,category:activeCategory,search:search.value,selectedId:details.hidden?'':selectedGroup?.id,selectedMoveId,camera:camera.capture()};},
    restore(s,actor){
      if(s.journal?.profileId!==actor)return;
      setMapRecordDay(s.mapRecordDay&&s.mapRecordDay<training.today()?s.mapRecordDay:'');
      if(typeof s.category==='string'&&categories.includes(s.category))chooseCategory(s.category);
      if(typeof s.search==='string')search.value=s.search;
      browseState=s.browseState||null;mapIntent=s.mapIntent==='locate'?'locate':'browse';
      if(s.switchReturn?.profileId===actor&&s.switchReturn.journalDate===(mapRecordDay||training.today())){switchReturn=s.switchReturn;const fresh=switchValid(switchReturn);if(fresh){mapIntent='switch';highlightSwitch(fresh);}else switchReturn=null;}
      const item=equipmentById.get(s.selectedId);if(item)showItem(item,0,s.selectedMoveId);
      camera.restore(s.camera);renderSuggestions();
    }
  });
  }
  window.EasyMapPicker=Object.freeze({create,labelLayout,fitBounds,visualState,levelFor});
})();
