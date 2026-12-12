(() => {
  'use strict';
  const byId=id=>document.getElementById(id),journal=byId('journal'),mapPanel=byId('map-panel');
  const equipment=JSON.parse(byId('equipment-data').textContent).equipment.map(GymCatalog.annotate);
  const equipmentById=new Map(equipment.map(item=>[item.id,item]));
  const training={moves:item=>GymJournal.getSuggestedMoves(item),relation:(ctx,station,moveId)=>GymRecordCore.equipmentRelation(ctx,station,moveId),writing:()=>GymJournal.writing(),actor:()=>GymJournal.navigationState().profileId,today:()=>GymPlans.localDate(),switchContext:(...args)=>GymJournal.switchContext(...args),suggestions:()=>GymJournal.mapSuggestions(),context:(...args)=>GymJournal.equipmentContext(...args)};
  const picker=window.EasyMapPicker.create({equipment,training,onPick:({item,moveId,day})=>{if(GymJournal.writing())return false;setView(true,item,moveId,day);picker.clearDay();return true;},onReturn:returnFromMap,onContextChange:updateNavigation});
  GymJournal.mount({equipment:equipment.filter(item=>item.category!=='收纳'),element:journal});
  // Navigation has an explicit view and reads journal business state, not form visibility.
  let activeView='map';
  function currentNavigation(){
    const journalState=GymJournal.navigationState();
    return {...journalState,...GymRecordCore.navigationModel({...journalState,view:activeView})};
  }
  let settling=false;
  function updateNavigation() {
    if(settling)return;
    const {pane,visible,recording,training,primary,title,back,backfillMode,journalDate}=currentNavigation();
    const app=document.querySelector('.app');app.dataset.recording=String(recording);
    document.querySelector('.view-switch').hidden=recording;
    byId('journal-person-dock').hidden=!recording;
    byId('easy-person-avatar').hidden=recording||Boolean(window.EasyAccountScope?.enabled&&window.EasyAccountScope?.phase!=='local');byId('easy-open-settings').hidden=recording;
    byId('easy-finish-recording').hidden=!recording;
    byId('easy-training-tabs').hidden=!training||recording;byId('easy-training-today').setAttribute('aria-pressed',String(training&&pane==='log'));byId('view-map').hidden=!training||recording||!GymJournal.navigationState().hasMap;byId('easy-map-back').hidden=!back;
    app.dataset.primary=primary;
    byId('easy-page-title').textContent=activeView==='map'?(picker.state().switchReturn?'更换器械':'地图'):title;
    const iso=GymPlans.localDate(),date=GymPlans.shortDate(iso)+' · '+GymPlans.dayNames[GymPlans.weekdayNumber(iso)];
    // The three first-level pages share one top area: the same date line above the same title.
    byId('easy-page-subtitle').textContent=recording?(backfillMode?journalDate:''):!visible?'':date;
    byId('easy-page-subtitle').hidden=!byId('easy-page-subtitle').textContent;
    for(const [id,selected] of [['view-map',!visible],['view-recovery',visible&&pane==='recovery'],['view-journal',training||activeView==='map'],['view-plan',visible&&pane==='plan'],['view-data',visible&&['data','history','measurements','health'].includes(pane)]]) byId(id).setAttribute('aria-pressed',String(selected));
  }
  let mapOrigin=null;
  function setView(showJournal,item,moveId,recordDay,destination,restoreState){
    if(GymJournal.writing()||!showJournal&&!GymJournal.navigationState().hasMap)return;
    if(showJournal&&destination&&!item&&activeView==='journal'&&GymJournal.navigationState().pane===destination&&!(destination==='log'&&GymJournal.navigationState().backfillMode))return;
    if(!showJournal&&activeView==='journal'){mapOrigin=GymJournal.captureUpdateState();if(GymJournal.navigationState().recording||GymJournal.navigationState().backfillMode)GymJournal.finishRecording();}
    if(showJournal&&activeView==='map')picker.rememberBrowse();
    picker.hideOverlays();activeView=showJournal?'journal':'map';mapPanel.hidden=showJournal;journal.hidden=!showJournal;picker.setActive(!showJournal);
    if(showJournal){
      picker.clearScope();picker.clearTransient();if(!item)mapOrigin=null;
      // One navigation refresh per committed switch: the pane event fired inside the journal is redundant here.
      settling=true;
      try{
        if(restoreState)GymJournal.restoreUpdateState(restoreState);
        else{GymJournal.open(item,moveId,recordDay);if(destination)GymJournal.openPane(destination);}
      }finally{settling=false;}
    }
    updateNavigation();
  }
  journal.addEventListener('journal-pane',updateNavigation);
  journal.addEventListener('journal-context',()=>{
    const actor=GymJournal.navigationState().profileId,s=picker.state();
    if(activeView==='map'&&mapOrigin&&mapOrigin.profileId!==actor){const scoped=Boolean(s.switchContext||s.mapRecordDay);mapOrigin={pane:mapOrigin.pane,profileId:actor};picker.clearScope();if(scoped)picker.clearTransient();}
    else if(s.switchContext&&s.switchContext.profileId!==actor){picker.clearScope();picker.clearTransient();}
    updateNavigation();picker.refreshContext();
  });
  byId('view-map').addEventListener('click',()=>{if(!GymJournal.navigationState().hasMap)return;picker.clearScope();setView(false);picker.browse();updateNavigation();});
  function returnFromMap(){
    if(GymJournal.writing()||activeView!=='map')return false;
    const origin=mapOrigin,previous=picker.state().switchReturn;mapOrigin=null;picker.clearScope();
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
  byId('easy-training-today').addEventListener('click',()=>commitPage(()=>{picker.clearDay();setView(true,undefined,undefined,undefined,'log');}));
  byId('view-recovery').addEventListener('click',()=>commitPage(()=>{if(activeView==='journal'&&GymJournal.navigationState().pane==='recovery')return;picker.clearDay();setView(true,undefined,undefined,undefined,'recovery');}));
  byId('view-journal').addEventListener('click', () => commitPage(()=>{
    picker.clearDay();
    setView(true,undefined,undefined,undefined,'log');
  }));
  // One continuous page sequence for taps and swipes alike: 恢复 ↔ 今日训练 ↔ 周计划 ↔ 数据.
  const PAGE_ORDER=['view-recovery','easy-training-today','view-plan','view-data'];
  // Surfaces that own their own horizontal gesture, plus the navigation bars themselves. The week-plan
  // card pages its own dates; the header and the rest of the page stay a wide global navigation area.
  const LOCAL_GESTURES='#map,.details-heading,.details-sheet,.journal-calendar,.journal-history-day,.journal-card-head,.health-date-line,.journal-trend-content,.measure-chart,.plan-day-card,input,textarea,select,[contenteditable="true"]';
  const NAV_BARS='.view-switch,.easy-training-tabs,.easy-header-actions';
  function pageIndex(){
    const nav=currentNavigation();
    if(!nav.visible)return -1;
    if(nav.pane==='recovery')return 0;
    if(nav.pane==='log')return 1;
    if(nav.pane==='plan')return 2;
    if(['data','history','measurements','health'].includes(nav.pane))return 3;
    return -1;
  }
  function gestureOwner(delta){
    const index=pageIndex(),next=index+delta;
    if(index<0||next<0||next>=PAGE_ORDER.length)return null;
    return {kind:'page',delta};
  }
  // One transition for taps and swipes. The duration token is read once, so a committed switch never
  // forces a synchronous style or layout pass while the page animation is starting.
  const NAV_SHIFT=28,NAV_SHIFT_MAX=240;
  // 今日 ↔ 周计划 are two views inside the training area, not two primary destinations: the same
  // whole-page travel and fade reads as jumping to another module. They keep a short horizontal
  // continuity (smaller shift, no fade, shorter duration) and stay on the same gesture path.
  const INNER_SHIFT=10;
  let navigationMs=0,innerMs=0;
  function navigationDuration(){
    if(!navigationMs){
      const raw=getComputedStyle(document.documentElement).getPropertyValue('--ep-navigation').trim();
      navigationMs=/^\d+(?:\.\d+)?ms$/.test(raw)?parseFloat(raw):240;
    }
    return navigationMs;
  }
  function innerDuration(){
    if(!innerMs){
      const raw=getComputedStyle(document.documentElement).getPropertyValue('--ep-normal').trim();
      innerMs=/^\d+(?:\.\d+)?ms$/.test(raw)?parseFloat(raw):160;
    }
    return innerMs;
  }
  // One entry animation that starts from the offset the surface already shows. The release of a drag
  // keeps the dragged position, so the new pane continues the same movement instead of jumping to the
  // opposite side; a tap starts from the small entry shift and fades in as it arrives. The page heading
  // travels with the content, so a page change reads as one movement instead of a title that flips
  // while the body slides. The start state is written before the first paint, so a pane that needs a
  // long layout pass cannot land its first frame in mid-animation.
  const heading=document.querySelector('.easy-page-heading');
  let slideToken=0;
  function slide(from,isTap,inner){
    if(!from||!window.EasyInteraction||window.EasyInteraction.reduced?.())return;
    const token=++slideToken;
    const targets=[journal,heading].filter(Boolean);
    // Only a real page change fades in; an inner switch of the training area stays opaque.
    const fade=isTap&&!inner;
    const start=fade?{transform:'translateX('+from+'px)',opacity:.6}:{transform:'translateX('+from+'px)'};
    const end=fade?{transform:'none',opacity:1}:{transform:'none'};
    // The page change animates on the compositor: promote the two moving surfaces for the
    // transition only, so a large page does not repaint on every frame of the slide.
    for(const el of targets){el.style.willChange='transform,opacity';el.style.transform=start.transform;if(fade)el.style.opacity=start.opacity;}
    const settle=()=>{if(token===slideToken)for(const el of targets){el.style.transform='';el.style.opacity='';el.style.willChange='';}};
    requestAnimationFrame(()=>{
      if(token!==slideToken)return;
      let last=null;
      for(const el of targets)last=window.EasyInteraction.animate(el,[start,end],inner?innerDuration():navigationDuration());
      if(last?.finished)last.finished.then(settle,settle);else settle();
    });
  }
  // Taps and swipes share this path: the page changes once, and only an actual page change animates.
  // A swipe activates its destination through the same click handler, so nested commits never animate twice.
  let committing=0;
  function commitPage(activate,from){
    const before=pageIndex();
    committing++;
    try{activate();}finally{committing--;}
    const after=pageIndex();
    if(committing||after<0||after===before)return;
    const isTap=from===undefined;
    // 今日（1）↔ 周计划（2）stay inside the training area.
    const inner=before>=0&&Math.min(before,after)===1&&Math.max(before,after)===2;
    const shift=inner?INNER_SHIFT:NAV_SHIFT;
    slide(from??(after>before?shift:-shift),isTap,inner);
  }
  // The drag distance of the gesture that just committed, so the release continues the same single movement.
  let drag=null;
  const app=document.querySelector('.app');
  app.addEventListener('pointerdown',event=>{drag=event.isPrimary===false||event.pointerType==='mouse'?null:{id:event.pointerId,x:event.clientX,dx:0};},{capture:true,passive:true});
  app.addEventListener('pointermove',event=>{if(drag&&event.pointerId===drag.id)drag.dx=event.clientX-drag.x;},{capture:true,passive:true});
  GymCatalog.attachSwipe?.(app,{
    surface:journal,
    // The page heading travels with the content, so a drag reads as one page movement.
    companions:[heading],
    canStart:e=>!journal.hidden&&app.dataset.recording!=='true'&&!GymJournal.writing()&&!document.querySelector('dialog[open]')&&!e.target.closest(LOCAL_GESTURES)&&!e.target.closest(NAV_BARS)&&!document.activeElement?.matches('input,textarea,select,[contenteditable]'),
    canHorizontal:dx=>Boolean(gestureOwner(dx<0?1:-1)),
    onHorizontal:delta=>{
      const owner=gestureOwner(delta);if(!owner)return;
      // attachSwipe clears the drag transform before this callback runs, so carry the released offset
      // into the entry animation; the new pane then continues the gesture instead of restarting it.
      const released=Math.max(-NAV_SHIFT_MAX,Math.min(NAV_SHIFT_MAX,Math.round(drag?.dx||0)));
      commitPage(()=>byId(PAGE_ORDER[pageIndex()+delta]).click(),released||(delta>0?-NAV_SHIFT:NAV_SHIFT));
      drag=null;
    }
  });
  window.addEventListener('pointerup',()=>{drag=null;});
  window.addEventListener('pointercancel',()=>{drag=null;});
  byId('view-plan').addEventListener('click',()=>commitPage(()=>{picker.clearDay();setView(true,undefined,undefined,undefined,'plan');}));
  byId('view-data').addEventListener('click',()=>commitPage(()=>{if(activeView==='journal'&&GymJournal.navigationState().pane==='data')return;picker.clearDay();setView(true,undefined,undefined,undefined,'data');}));
  journal.addEventListener('pick-equipment',event=>{if(GymJournal.writing()||!GymJournal.navigationState().hasMap)return;setView(false);picker.locate(event.detail.day);updateNavigation();});
  journal.addEventListener('switch-equipment',event=>{if(!GymJournal.navigationState().hasMap)return;const {id,moveId,day}=event.detail,ctx=GymJournal.switchContext(moveId,id,day||GymPlans.localDate());if(!ctx||GymJournal.writing())return;setView(false);picker.switch(ctx,day);updateNavigation();});
  journal.addEventListener('locate-equipment',event=>{if(!equipmentById.has(event.detail.id)||GymJournal.writing()||!GymJournal.navigationState().hasMap)return;setView(false);picker.locate(event.detail.day,event.detail.id,event.detail.moveId);updateNavigation();});
  journal.addEventListener('filter-muscle',event=>{if(GymJournal.writing()||!GymJournal.navigationState().hasMap)return;setView(false);picker.filter(event.detail?.category??'');updateNavigation();});
  // The native shell can invoke the same single-step handler in a future signed APK.
  let lastBack=0;const openedDialogs=[];
  function syncDialogs(){for(let i=openedDialogs.length-1;i>=0;i--)if(!openedDialogs[i].open)openedDialogs.splice(i,1);for(const d of document.querySelectorAll('dialog[open]'))if(!openedDialogs.includes(d))openedDialogs.push(d);}
  new MutationObserver(syncDialogs).observe(document.body,{subtree:true,attributes:true,attributeFilter:['open'],childList:true});
  // Back follows the page hierarchy: data details return to 数据, the week plan returns to 今日训练,
  // and 恢复/训练/数据 are independent first-level pages that only exit at the root.
  window.EasyProBack=()=>{syncDialogs();if(GymJournal.writing())return true;const active=document.activeElement;if(active?.matches('input:not([type=checkbox]):not([type=radio]),textarea,[contenteditable=true]')){active.blur();lastBack=0;return true;}const top=openedDialogs.at(-1);if(top){if(typeof top.requestCloseSafely==='function')void top.requestCloseSafely();else top.close();lastBack=0;return true;}if(currentNavigation().recording){finishActiveRecording();return true;}if(journal.hidden&&picker.closeOverlay()){lastBack=0;return true;}if(journal.hidden){returnFromMap();return true;}const pane=GymJournal.navigationState().pane;if(pane==='measurements'){GymJournal.returnFromMeasurements();lastBack=0;return true;}if(pane==='history'||pane==='health'){byId('view-data').click();lastBack=0;return true;}if(pane==='plan'){byId('easy-training-today').click();lastBack=0;return true;}if(!['log','data','recovery'].includes(pane)){byId('view-journal').click();lastBack=0;return true;}if(Date.now()-lastBack<1800)return false;lastBack=Date.now();const toast=document.createElement('div');toast.className='health-toast';toast.setAttribute('role','status');toast.textContent='再按一次退出';document.body.append(toast);setTimeout(()=>toast.remove(),1700);return true;};
  document.addEventListener('backbutton',()=>{if(!window.EasyProBack())navigator.app?.exitApp?.();});
  function armBack(){try{if(!history.state?.epBackGuard)history.pushState({...history.state,epBackGuard:true},'',location.href);}catch{}}
  document.addEventListener('pointerdown',armBack,{once:true,capture:true});document.addEventListener('keydown',armBack,{once:true,capture:true});
  window.addEventListener('popstate',()=>{if(history.state?.epBackGuard)return;if(window.EasyProBack())armBack();else history.back();});
  setView(true,undefined,undefined,undefined,'log');
  window.EasyProUpdateView={
    capture(){return {map:activeView==='map',journal:GymJournal.captureUpdateState(),mapOrigin,...picker.capture()};},
    restore(s){if(!s)return;if(s.map&&GymJournal.navigationState().hasMap){setView(false);const actor=GymJournal.navigationState().profileId;if(s.mapOrigin?.profileId===actor)mapOrigin=s.mapOrigin;picker.restore(s,actor);}else GymJournal.restoreUpdateState(s.journal);updateNavigation();},
    // blocked(): a write in flight. soft(): persisted drafts or an active map gesture; only automatic updates wait.
    blocked(){return GymJournal.updateBlocked();},
    soft(){return picker.blocked()||GymJournal.updateSoftBlocked();}
  };
  try{const raw=sessionStorage.getItem('easy-pro-update-view');if(raw){sessionStorage.removeItem('easy-pro-update-view');window.EasyProUpdateView.restore(JSON.parse(raw));}}catch{}
})();
