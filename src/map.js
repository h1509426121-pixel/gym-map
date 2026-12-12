(() => {
  'use strict';

  // Geometry is in world units; labels are in CSS pixels.
  const MAP_STYLE=Object.freeze({margin:6,nearWidth:116,stationWidth:48,tapSlop:7,maxZoom:20});
  // Legacy typography helper for compatibility; live labels use name-only layout.
  function stationTypography(width,height,nameUnits,codeUnits,maxName=14,maxCode=12,inline=false){
    const pad=Math.min(4,width*.07,height*.09),w=Math.max(.01,width-2*pad),h=Math.max(.01,height-2*pad);
    const n=Math.max(.1,nameUnits),c=Math.max(.1,codeUnits);
    if(inline){
      const font=Math.min(maxName,maxCode,h/1.15,w/(n+c+.8));
      return {name:font,code:font,gap:font*.8,inline:true};
    }
    const name=Math.min(maxName,w/n,h/2.35);
    const code=Math.min(maxCode,w/c,name*.87,h/2.35);
    return {name,code,gap:Math.min(name*.18,Math.max(0,h-(name+code)*1.12)),inline:false};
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
  function wholeFloorFit(w,h,fw,fh,padding=4){return Math.max(.001,Math.min((w-2*padding)/fw,(h-2*padding)/fh));}
  function levelFor(scale,typicalWidth=100){const px=scale*typicalWidth;return px>=MAP_STYLE.nearWidth?'near':px>=MAP_STYLE.stationWidth?'browse':'overview';}
  // Phone-first schematic: presentation geometry only, never persisted to training history.
  const PORTRAIT_FLOOR=Object.freeze({width:390,height:592});
  const PORTRAIT_STATIONS=Object.freeze(Object.fromEntries([["eq-09",8,8,28,74,"腹部","举腿"],["eq-08",39,8,27,74,"胸托","划船"],["eq-07",69,8,27,74,"二头","弯举"],["eq-12",99,8,26,74,"提踵"],["eq-03d",128,8,26,149,"绳索","引体"],["eq-13",157,8,25,74,"胸托","划船"],["eq-14",185,8,25,74,"辅助","引体"],["eq-15",225,8,24,74,"坐姿","腿弯举"],["eq-17",252,8,24,74,"坐姿","推胸"],["eq-21",279,8,24,74,"内收","外展"],["eq-22",306,8,24,74,"分动","下拉"],["eq-24",333,8,24,74,"宽握","下拉"],["eq-25",360,8,24,74,"T杠","划船"],["eq-10",8,87,30,70,"红色","推胸"],["eq-10b",41,87,29,70,"挂片","划船"],["eq-11",73,87,29,70,"推肩"],["eq-41",8,178,31,108,"俯卧","腿弯举"],["eq-42",42,178,31,108,"胸托","划船"],["eq-43",76,178,31,108,"坐姿","推胸"],["eq-02",110,178,29,108,"过顶","臂屈伸"],["eq-03",142,178,68,27,"综合训练器"],["eq-03b",142,208,32,37,"绳索","划船"],["eq-03a-2",178,208,32,37,"高位","下拉"],["eq-03a-1",160,249,32,37,"高位","下拉"],["eq-16",225,178,30,108,"臀桥"],["eq-18",258,178,30,108,"臀部","深蹲"],["eq-23",291,178,30,108,"前置","下拉"],["eq-26",324,178,29,108,"臀部","推蹬"],["eq-27",356,178,28,108,"绳索","划船"],["eq-20",42,308,31,93,"龙门架"],["eq-01",76,308,31,93,"分动","下拉"],["eq-04",110,308,31,93,"站姿","侧平举"],["eq-05",144,308,31,93,"夹胸","飞鸟"],["eq-06",178,308,32,93,"坐姿","侧平举"],["eq-38",225,308,21,93,"腰带","深蹲"],["eq-37",249,308,21,93,"哈克","深蹲"],["eq-35",273,308,21,93,"挂片","夹胸"],["eq-34",297,308,21,93,"坐姿","推胸"],["eq-29",321,308,21,93,"室内","卧推"],["eq-r01",345,308,16,93,"杠铃","杆"],["eq-28",364,308,20,93,"靠墙","卧推"],["eq-33a",225,423,34,54,"平板凳"],["eq-33b",262,423,34,54,"牧师凳"],["eq-33c",299,423,36,54,"调节凳"],["eq-36",197,489,30,91,"二头","弯举"],["eq-31",230,516,75,64,"哑铃区"],["eq-32",308,489,24,91,"固定","杠铃"],["eq-30b",335,489,23,91,"史密","斯架"],["eq-30a",361,489,23,91,"史密","斯架"]].map(([id,x,y,width,height,...lines])=>[id,Object.freeze({bounds:Object.freeze({x,y,width,height}),lines:Object.freeze(lines)})])));
  const MAP_PRESENTATION=Object.freeze({'eq-33a':'on-demand','eq-33b':'on-demand','eq-33c':'on-demand','eq-30a':'smith','eq-30b':'smith','eq-r01':'bar-rack','eq-32':'fixed-bar'});
  const presentationType=id=>MAP_PRESENTATION[id]||'label';
  const stationVisible=(id,requested=false)=>presentationType(id)!=='on-demand'||requested;
  function nameTypography(width,height,lineUnits,maxName){const pad=Math.min(2,width*.08,height*.08);return Math.max(.01,Math.min(maxName,(width-2*pad)/Math.max(.1,...lineUnits),(height-2*pad)/(lineUnits.length*1.25)));}
  function portraitStation(item){const p=PORTRAIT_STATIONS[item.id];return p?{...item,bounds:p.bounds,subBounds:undefined}:item;}
  function stationNameLines(id){return PORTRAIT_STATIONS[id]?.lines||[];}
  function hitStation(items,point,scale,slop=5){
    if(!point||!(scale>0))return null;
    const candidates=items.map(item=>{const b=item.bounds;return {item,d:Math.hypot(Math.max(b.x-point.x,0,point.x-b.x-b.width),Math.max(b.y-point.y,0,point.y-b.y-b.height))*scale};}).filter(x=>x.d<=slop).sort((a,b)=>a.d-b.d);
    if(!candidates.length||candidates[1]&&candidates[1].d-candidates[0].d<2)return null;
    return candidates[0].item;
  }
  function create({equipment:sourceEquipment,training,onPick,onReturn,onContextChange}) {
  const equipment=sourceEquipment.map(portraitStation);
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
  let pendingIds=new Set();
  const labelLayer=byId('map-labels'),controls=byId('map-controls');
  const equipmentSelector = '.equipment[data-code]';
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const normalize = value => value.normalize('NFKC').toLowerCase().replace(/\s+/g, '');
  let selectedGroup = null;
  let activeCategory = '';
  let selectedMoveId = '';
  // A station with several movements only records a movement that was actually chosen.
  let moveChosen = false;
  let moveChoiceCount = 0;
  let mapRecordDay = '';
  let switchContext=null, switchReturn=null;
  let mapIntent='browse',browseState=null;
  const isTodayLocate=()=>mapIntent==='locate'&&(!mapRecordDay||mapRecordDay===training.today());
  const sameNameCount=item=>equipment.filter(e=>GymCatalog.displayName(e)===GymCatalog.displayName(item)).length;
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
    const model=active&&isTodayLocate()?training.suggestions():{items:[]};
    pendingIds=new Set((model.pendingIds||[]));
    const visible=details.hidden&&model.title==='今日待练'?model.items.slice(0,1):[];
    suggestions.hidden=!visible.length;
    syncVisualStates();
    const signature=JSON.stringify({model,visible});if(suggestions.dataset.signature===signature)return;
    suggestions.dataset.signature=signature;suggestions.replaceChildren();
    if(suggestions.hidden)return;
    const title=document.createElement('h3');title.textContent='下一项';suggestions.append(title);
    for(const x of visible){
      const b=document.createElement('button');b.type='button';b.className='map-suggestion';b.dataset.equipmentId=x.id;b.dataset.moveId=x.moveId;
      const name=document.createElement('span');name.textContent=x.name;const meta=document.createElement('small');meta.textContent=x.progress||'';
      b.append(name,meta);suggestions.append(b);
    }
  }
  function syncVisualStates(){
    const searching=!searchResults.hidden&&Boolean(normalize(search.value));
    const searchIds=new Set(searching?queryEquipment(search.value).map(item=>item.id):[]);
    for(const item of equipment){
      const group=byId(item.id),match=activeCategory?matchesCategory(item,activeCategory):null;
      let sw=null;
      if(switchContext){const ids=movesFor.get(item.id).map(x=>x.id);sw=item.id===switchContext.id?'current':ids.includes(switchContext.moveId)?'same':ids.some(id=>switchContext.alternatives.includes(id))?'alt':'muted';}
      const state=visualState(group===selectedGroup,sw,searching?searchIds.has(item.id):match);
      const pending=isTodayLocate()&&!switchContext&&!searching&&!activeCategory&&pendingIds.has(item.id);
      const visible=stationVisible(item.id,['selected','match','current','same','alt'].includes(state)||pending);
      group.dataset.mapState=state;group.dataset.mapPending=String(pending);
      group.dataset.mapVisible=String(visible);group.setAttribute('tabindex',visible?'0':'-1');
      if(visible)group.removeAttribute('aria-hidden');else group.setAttribute('aria-hidden','true');
    }
    camera.requestRender();
  }
  function clearSwitch(){const had=Boolean(switchContext);switchContext=null;switchReturn=null;delete mapPanel.dataset.switching;for(const item of equipment)byId(item.id).classList.remove('ep-switch-current','ep-switch-same','ep-switch-alt','ep-switch-muted');if(had)chooseCategory(activeCategory);else syncVisualStates();}
  function highlightSwitch(ctx){switchContext=ctx;if(!ctx)return;for(const item of equipment){const ids=movesFor.get(item.id).map(x=>x.id),same=ids.includes(ctx.moveId),alt=!same&&ids.some(id=>ctx.alternatives.includes(id));const g=byId(item.id);g.classList.toggle('ep-switch-current',item.id===ctx.id);g.classList.toggle('ep-switch-same',same);g.classList.toggle('ep-switch-alt',alt);g.classList.toggle('ep-switch-muted',!same&&!alt);}byId('map-filter-summary').hidden=false;byId('map-filter-count').textContent='';byId('map-filter-list').hidden=true;for(const [cls,label] of [['same','同动作'],['alt','备选']]){const legend=document.createElement('span');legend.className='ep-map-legend '+cls;legend.textContent=label;byId('map-filter-count').append(legend);}mapPanel.dataset.switching='true';syncVisualStates();}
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
  // Names are authored for the schematic; zoom reveals the complete catalog name.
  // Full catalog names and stable IDs remain in details, search and accessibility.
  const labelMeasure=document.createElement('canvas').getContext('2d'),labelWidths=new Map();
  let lastLabelKey='',labelFontKey='';
  function renderLabels(size,scale,x,y){
    const level=levelFor(scale,typicalWidth);
    if(svg.dataset.detailLevel!==level)svg.dataset.detailLevel=level;
    const root=getComputedStyle(document.documentElement),unit=parseFloat(root.fontSize)||16,family=root.getPropertyValue('--ep-font-family').trim()||'system-ui',fontKey=unit+'|'+family;
    if(fontKey!==labelFontKey){labelWidths.clear();labelFontKey=fontKey;}
    function units(text,weight){
      const key=weight+'|'+text;
      if(!labelWidths.has(key)){
        if(labelMeasure)labelMeasure.font=weight+' 100px '+family;
        labelWidths.set(key,Math.max(.1,(labelMeasure?.measureText(text).width??text.length*100)/100));
      }
      return labelWidths.get(key);
    }
    const project=(wx,wy)=>({x:size.width/2+(wx-x)*scale,y:size.height/2+(wy-y)*scale});
    const labels=[];
    for(const item of equipment){
      const group=byId(item.id),state=group.dataset.mapState||'normal',b=item.bounds,type=presentationType(item.id);
      const show=group.dataset.mapVisible!=='false'&&(type==='label'||type==='on-demand'||state==='selected'||(state==='match'&&level!=='overview'));
      group.dataset.mapLabelVisible=String(show);
      if(!show)continue;
      const point=project(b.x+b.width/2,b.y+b.height/2),w=b.width*scale,h=b.height*scale;
      if(point.x+w/2<0||point.x-w/2>size.width||point.y+h/2<0||point.y-h/2>size.height)continue;
      const full=GymCatalog.displayName(item),short=stationNameLines(item.id);
      const maxName=level==='overview'?Math.min(unit*.5,8):unit*.875;
      const fullFits=level!=='overview'&&units(full,400)*maxName<=w-4&&h>=maxName*1.5;
      const lines=fullFits?[full]:short.length?short:[full];
      const name=nameTypography(w,h,lines.map(line=>units(line,400)),maxName);
      labels.push({id:item.id,lines,state,...point,name});
    }
    const key=JSON.stringify(labels);
    if(key===lastLabelKey)return;lastLabelKey=key;
    const fragment=document.createDocumentFragment();
    for(const c of labels){
      const group=svgElement('g',{'data-map-label-id':c.id,'data-map-label-role':c.state==='selected'?'selected':'station','data-map-label-state':c.state,transform:'translate('+c.x+' '+c.y+')'});
      const lineHeight=c.name*1.25,total=c.lines.length*lineHeight;
      const label=svgElement('text',{'data-map-line':'name','font-size':c.name,'text-anchor':'middle','dominant-baseline':'central'});
      c.lines.forEach((line,i)=>{const t=svgElement('tspan',{x:0,y:-total/2+lineHeight*(i+.5)});t.textContent=line;label.append(t);});
      group.append(label);fragment.append(group);
    }
    labelLayer.replaceChildren(fragment);svg.dataset.renderer='ready';
  }
  function createCamera(){
    const {x:left,y:top,width,height}=floorPlan.viewBox.baseVal;
    let zoom=1,referenceFit=0,lastWidth=0,lastHeight=0,x=left+width/2,y=top+height/2,frame=0,pendingBounds=null;
    const clampZoom=z=>clamp(z,1,MAP_STYLE.maxZoom);
    function viewport(){
      const rect=svg.getBoundingClientRect(),c=controls.getBoundingClientRect();
      const control=c.width>0&&c.height>0?{left:c.left-rect.left-4,right:c.right-rect.left+4,top:c.top-rect.top-4,bottom:c.bottom-rect.top+4}:null;
      return {width:rect.width,height:rect.height,fit:wholeFloorFit(rect.width,rect.height,width,height),control};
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
        // Overview follows the viewport; a zoomed camera keeps its world scale.
        if(!referenceFit||zoom<=1.001)referenceFit=size.fit;
        constrain(size);
        lastWidth=size.width;lastHeight=size.height;
      }
      if(pendingBounds){const bounds=pendingBounds;pendingBounds=null;keepVisible(bounds,size);}
      const scale=scaleFor(size);
      svg.dataset.zoomed=String(zoom>1.001);controls.hidden=zoom<=1.001;
      world.setAttribute('transform','matrix('+scale+' 0 0 '+scale+' '+(size.width/2-x*scale)+' '+(size.height/2-y*scale)+')');
      renderLabels(size,scale,x,y);
    }
    function requestRender(){if(active&&!frame)frame=requestAnimationFrame(render);}
    const observer=new ResizeObserver(requestRender),themeObserver=new MutationObserver(requestRender);
    return {
      setActive(value){if(value){observer.observe(svg);themeObserver.observe(document.documentElement,{attributes:true,attributeFilter:['data-theme','data-ep-large-type','style']});requestRender();}else{observer.disconnect();themeObserver.disconnect();if(frame)cancelAnimationFrame(frame);frame=0;pendingBounds=null;}},
      requestRender,
      capture:()=>({x,y,zoom,referenceFit}),
      restore(s){if(!s||![s.x,s.y,s.zoom].every(Number.isFinite))return;pendingBounds=null;x=s.x;y=s.y;zoom=clampZoom(s.zoom);referenceFit=Number.isFinite(s.referenceFit)&&s.referenceFit>0?s.referenceFit:0;requestRender();},
      isReady:()=>active&&svg.clientWidth>0&&svg.clientHeight>0,
      toLocal(clientX,clientY){const r=svg.getBoundingClientRect();return{x:clientX-r.left,y:clientY-r.top};},
      nearby(point){const s=viewport(),scale=scaleFor(s);return hitStation(equipment.filter(item=>byId(item.id).dataset.mapVisible!=='false'),{x:x+(point.x-s.width/2)/scale,y:y+(point.y-s.height/2)/scale},scale);},
      panBy(dx,dy){pendingBounds=null;const size=viewport(),scale=scaleFor(size);x-=dx/scale;y-=dy/scale;constrain(size);requestRender();},
      zoomBetween(from,to,factor){pendingBounds=null;const size=viewport(),scale=scaleFor(size),next=clampZoom(zoom*factor),nextScale=scale*next/zoom;x+=(from.x-size.width/2)/scale-(to.x-size.width/2)/nextScale;y+=(from.y-size.height/2)/scale-(to.y-size.height/2)/nextScale;zoom=next;constrain(size);requestRender();},
      zoomBy(factor){const s=viewport(),center={x:s.width/2,y:s.height/2};this.zoomBetween(center,center,factor);},
      focus(bounds){const size=viewport();if(size.width<=0||size.height<=0)return;const base=scaleFor(size)/zoom,safe=safeArea(size),fitTarget=Math.min((safe.right-safe.left)*.92/bounds.width,(safe.bottom-safe.top)*.92/bounds.height)/base;zoom=clampZoom(Math.min(fitTarget,Math.max(zoom,3)));x=bounds.x+bounds.width/2;y=bounds.y+bounds.height/2;keepVisible(bounds,size);requestRender();},
      ensureVisible(bounds){pendingBounds=bounds;requestRender();},
      cancelVisibility(){pendingBounds=null;},
      reset(){pendingBounds=null;const s=viewport();referenceFit=s.width>0&&s.height>0?s.fit:0;zoom=1;x=left+width/2;y=top+height/2;requestRender();}
    };
  }

  function svgElement(tag, attributes) {
    const element = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
    return element;
  }

  function deselect() {
    if (!selectedGroup) return;
    camera.cancelVisibility();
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
    const pager=multiple&&!switchContext&&Boolean(activeCategory||normalize(search.value));
    prev.hidden = !pager;
    next.hidden = !pager;
    prev.disabled = index <= 0;
    next.disabled = index < 0 || index >= items.length - 1;
  }

  function showItem(item, slideDirection = 0, preferredMove = '', restoreCamera = false) {
    deselect();
    selectedGroup = byId(item.id);
    selectedGroup.classList.add('is-selected');
    selectedGroup.setAttribute('aria-pressed', 'true');
    syncVisualStates();
    for (const bounds of item.subBounds || [item.bounds]) {
      selection.append(svgElement('rect', { ...bounds, rx: 4, class: 'selection-outline' }));
    }
    byId('details-id').textContent = item.code;
    byId('details-id').hidden = sameNameCount(item)<2;
    byId('details-title').textContent = GymCatalog.displayName(item);
    // The catalogue is a schematic: say so where the user reads the machine, without adding new layout rows.
    const unverifiedName=item.nameStatus==='待核',schematic=item.locationStatus==='示意位置，未实测';
    const statusChip=byId('details-name-status');
    statusChip.hidden=!(unverifiedName||schematic);
    statusChip.textContent=[unverifiedName?'名称未核实':'',schematic?'位置为示意':''].filter(Boolean).join(' · ');
    statusChip.title='器械位置来自示意坐标，未实测；名称与计重方式以现场为准。';
    const storage = item.category === '收纳';
    let { visible, other } = categoryMovesFor(item);
    const all=movesFor.get(item.id),compatible=switchReturn?all.filter(move=>relation(item,move.id)!=='unrelated'):[];
    if(compatible.length){visible=compatible;other=all.filter(move=>!compatible.includes(move));}
    const preferred = all.some(move => move.id === preferredMove) ? preferredMove : '';
    if(preferred&&!visible.some(m=>m.id===preferred)){const chosen=all.find(m=>m.id===preferred);if(chosen){visible=[chosen,...visible];other=other.filter(m=>m.id!==preferred);}}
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
    // Several movements on one station: the search hit, the training context or the
    // user's own tap decides what is recorded. An unnamed default is never written.
    moveChoiceCount = storage ? 0 : visible.length;
    moveChosen = Boolean(switchReturn) || moveChoiceCount < 2 || Boolean(preferred);
    const current = visible.find(m=>m.id===preferred)?.id || visible.find(m=>m.id===switchReturn?.moveId)?.id || (moveChosen ? visible[0]?.id : '');
    showMove(item, current);
    updateDetailsPager(item);
    details.hidden = false;renderSuggestions();
    if(!restoreCamera)camera.ensureVisible(item.bounds);
    const content = details.querySelector('.details-content');
    content.scrollTop = 0;
    GymCatalog.animateSlide?.(content, slideDirection);
  }

  function stepEquipment(delta) {
    if (!selectedGroup||switchContext||(!activeCategory&&!normalize(search.value))) return;
    const current = equipmentById.get(selectedGroup.id);
    if (!current) return;
    const { items } = browseContext(current);
    const index = items.findIndex(entry => entry.id === current.id);
    const target = items[index + delta];
    if (!target) return;
    showItem(target, delta, matchedMoveId(target));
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
    byId('details-cue').hidden = storage || (!move && moveChoiceCount > 1);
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
    // The action that writes a record names the movement it will save; an unnamed default never records.
    const needsChoice=!switchReturn&&moveChoiceCount>1&&!moveChosen;
    record.disabled=needsChoice;
    record.textContent=kind==='current'?'返回训练':kind==='same'?'使用此器械':kind==='alternative'?'确认改练 '+move.name:needsChoice?'请先选择动作':move?.name?'记录「'+move.name+'」':'记录训练';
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

  // 搜索词命中这个器械上的动作时记住它：选中器械后默认就是这个动作，而不是器械的默认动作，
  // 否则搜「反向飞鸟」却会记成器械夹胸。只有唯一命中才带意图；命中多个时由用户自己选。
  function matchedMoveId(item) {
    const tokens = search.value.normalize('NFKC').toLowerCase().trim().split(/\s+/).filter(Boolean);
    if (!tokens.length) return '';
    const hits = (movesFor.get(item.id) || []).filter(move => { const name = normalize(move.name); return tokens.every(token => name.includes(token)); });
    return hits.length === 1 ? hits[0].id : '';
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
    button.append(name);
    if(sameNameCount(item)>1)button.append(number);
    const hitMove = matchedMoveId(item);
    if (hitMove) {
      button.dataset.moveId = hitMove;
      const hint = document.createElement('small');
      hint.textContent = '动作：' + ((movesFor.get(item.id) || []).find(move => move.id === hitMove)?.name ?? '');
      button.append(hint);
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
    const wasOpen=!searchResults.hidden;searchResults.hidden=true;
    if(wasOpen)syncVisualStates();
  }

  function showSearchResults(showCategory = false) {
    searchResults.replaceChildren();
    if (!showCategory && !normalize(search.value)) {const recent=mapIntent==='browse'&&!activeCategory&&!mapRecordDay?training.suggestions():{items:[]};const items=recent.title==='最近使用'?recent.items.map(x=>equipmentById.get(x.id)).filter(Boolean):[];if(!items.length){hideSearchResults();return;}setFilters(false);searchResults.hidden=false;searchResults.scrollTop=0;for(const item of items)appendResultItem(item);return;}
    setFilters(false);
    searchResults.hidden = false;
    searchResults.scrollTop = 0;
    let matches = normalize(search.value) ? queryEquipment(search.value) : activeCategory ? categoryQueue(activeCategory) : equipment.slice().sort(byCode);
    if(switchReturn){const rank={current:0,same:1,alternative:2,unrelated:3};matches=matches.slice().sort((a,b)=>rank[relation(a)]-rank[relation(b)]);}
    if (!matches.length) {
      const row = document.createElement('li');
      row.className = 'no-results';
      row.textContent = activeCategory ? '这个部位没有匹配的器械，取消筛选再找找' : '没搜到，换个词试试';
      searchResults.append(row);syncVisualStates();
      return;
    }
    for (const item of matches) appendResultItem(item);
    syncVisualStates();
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
      if(tap)onTap(pointer.target,pointer.point);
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

  // Preserve the source drawing; replace only its rendered equipment footprints.
  floorPlan.setAttribute('viewBox','0 0 '+PORTRAIT_FLOOR.width+' '+PORTRAIT_FLOOR.height);
  const backdrop=floorPlan.querySelector(':scope > rect');
  backdrop?.setAttribute('width',PORTRAIT_FLOOR.width);backdrop?.setAttribute('height',PORTRAIT_FLOOR.height);
  const orientation=byId('map-orientation');orientation.replaceChildren();
  for(const b of [{x:92,y:423,width:90,height:48},{x:92,y:481,width:90,height:99}]){
    orientation.append(svgElement('rect',{...b,rx:4}));
    for(let i=10;i<b.height-4;i+=16)orientation.append(svgElement('path',{d:'M'+(b.x+5)+' '+(b.y+i)+' H'+(b.x+b.width-5),'stroke-width':.7}));
  }
  const { x, y, width, height } = floorPlan.viewBox.baseVal;
  for (const [key, value] of Object.entries({ x, y, width, height })) {
    floorPlan.setAttribute(key, value);
  }
  floorPlan.setAttribute('role', 'group');
  for (const item of equipment) {
    const group = byId(item.id);
    group.setAttribute('aria-pressed', 'false');
    const title=group.querySelector(':scope > title');
    const b=item.bounds,type=presentationType(item.id);
    group.dataset.mapPresentation=type;
    group.replaceChildren(...(title?[title]:[]),svgElement('rect',{...b,rx:3,'data-map-footprint':'true'}));
    if(['smith','bar-rack','fixed-bar'].includes(type)){
      const x=b.x,y=b.y,w=b.width,h=b.height,c=x+w/2,mid=y+h/2;
      const d=type==='smith'?`M${x+w*.24} ${y+h*.15} V${y+h*.85} M${x+w*.76} ${y+h*.15} V${y+h*.85} M${x+w*.12} ${mid} H${x+w*.88} M${x+w*.15} ${mid-4} v8 M${x+w*.85} ${mid-4} v8`:type==='bar-rack'?`M${c} ${y+h*.15} V${y+h*.85} M${x+w*.25} ${y+h*.23} H${x+w*.75} M${x+w*.25} ${y+h*.77} H${x+w*.75}`:[.2,.4,.6,.8].map(t=>`M${x+w*.23} ${y+h*t} H${x+w*.77}`).join(' ');
      group.append(svgElement('path',{d,'data-map-symbol':'true',fill:'none','stroke-linecap':'round','stroke-linejoin':'round','vector-effect':'non-scaling-stroke','aria-hidden':'true'}));
    }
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
    byId('map-filter-list').hidden = !category||Boolean(switchContext);
    byId('map-filter-count').textContent = '';
    filterToggle.dataset.active=String(Boolean(category));
    filterToggle.setAttribute('aria-label',category?'按部位筛选，当前'+(GymCatalog.categoryNames[category]||category):'按部位筛选');
    if(switchContext)highlightSwitch(switchContext);else syncVisualStates();
  }

  function locate(item, moveId = '') {
    hideSearchResults();setFilters(false);
    search.blur();
    showItem(item, 0, moveId);
    camera.focus(item.bounds);
    window.EasyViewport.focus(byId('details-title'),{scroll:false});
  }

  function activateEquipment(target,point) {
    const group = target.closest(equipmentSelector);
    const item = group?equipmentById.get(group.id):point?camera.nearby(point):null;
    if (item) {
      hideSearchResults();
      setFilters(false);
      if(switchReturn){const kind=relation(item);if(kind==='same'||kind==='current'){selectSwitch(item,switchReturn.moveId);return;}}
      showItem(item,0,matchedMoveId(item));
    }else if(point&&!details.hidden)closeDetails();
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
    if (matches.length === 1) {if(switchContext){activateEquipment(byId(matches[0].id));}else locate(matches[0],matchedMoveId(matches[0]));}
    else showSearchResults();
  });
  searchResults.addEventListener('click', event => {
    const result = event.target.closest('.result');
    if(result){const item=equipmentById.get(result.dataset.equipmentId);if(switchContext){activateEquipment(byId(item.id));}else locate(item,result.dataset.moveId||'');}
  });
  categoryFilters.addEventListener('click', event => {
    const button = event.target.closest('button[data-category]');
    if (!button) return;
    // Choosing a category is a fresh lookup; subsequent typing narrows it.
    search.value='';chooseCategory(button.dataset.category);setFilters(false);search.blur();
    hideSearchResults();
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
    if(selectedGroup&&presentationType(selectedGroup.id)!=='on-demand')selectedGroup.focus({preventScroll:true});
    else if(selectedGroup)window.EasyViewport.focus(filterToggle,{scroll:false});
    deselect();renderSuggestions();
  }
  byId('close-details').addEventListener('click', closeDetails);
  byId('map-zoom-start').addEventListener('click',()=>{setFilters(false);hideSearchResults();camera.zoomBy(1.5);});
  byId('map-filter-list').addEventListener('click',()=>showSearchResults(true));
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
    mapIntent='browse';pendingIds.clear();hideSearchResults();setFilters(false);details.hidden=true;deselect();selectedMoveId='';search.value='';chooseCategory('');suggestions.hidden=true;
  }
  function restoreBrowse(){
    clearMapTransient();
    if(browseState){const s=browseState;chooseCategory(s.category||'');search.value=s.search||'';
      const item=equipmentById.get(s.selectedId);if(item)showItem(item,0,s.moveId,true);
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
        if(switchContext||(!activeCategory&&!normalize(search.value)))return false;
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
    if(!item||item.category==='收纳'||(moveChoiceCount>1&&!moveChosen))return;
    const recordDay=mapRecordDay;
    onPick({item,moveId:selectedMoveId,day:recordDay});
  });
  byId('details-moves').addEventListener('click', event => {
    const button = event.target.closest('button[data-move-id]');
    if (button && selectedGroup) {const item=equipmentById.get(selectedGroup.id);moveChosen=true;showMove(item,button.dataset.moveId);}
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
    locate(day,id,moveId){clearSwitch();clearMapTransient();mapIntent='locate';setMapRecordDay(day||'');const item=equipmentById.get(id);if(item){showItem(item,0,moveId);camera.focus(item.bounds);}else {renderSuggestions();camera.reset();if(!isTodayLocate())window.EasyViewport.focus(search,{scroll:false});}},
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
      const item=equipmentById.get(s.selectedId);if(item)showItem(item,0,s.selectedMoveId,true);
      camera.restore(s.camera);renderSuggestions();
    }
  });
  }
  window.EasyMapPicker=Object.freeze({create,stationTypography,fitBounds,visualState,levelFor,portraitStation,stationNameLines,hitStation,wholeFloorFit,PORTRAIT_FLOOR,presentationType,stationVisible,nameTypography});
})();
