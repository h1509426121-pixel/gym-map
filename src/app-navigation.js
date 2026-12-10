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
  function updateNavigation() {
    const {pane,visible,recording,training,primary,title,back,backfillMode,journalDate}=currentNavigation();
    const app=document.querySelector('.app');app.dataset.recording=String(recording);
    document.querySelector('.view-switch').hidden=recording;
    byId('journal-person-dock').hidden=!recording||Boolean(window.EasyAccountScope?.enabled);
    byId('easy-person-avatar').hidden=recording;byId('easy-person-menu').hidden=recording;
    byId('easy-finish-recording').hidden=!recording;
    byId('easy-training-tabs').hidden=!training||recording;byId('easy-training-today').setAttribute('aria-pressed',String(training&&pane==='log'));byId('view-map').hidden=!training||recording||!GymJournal.navigationState().hasMap;byId('easy-map-back').hidden=!back;
    app.dataset.primary=primary;
    byId('easy-page-title').textContent=activeView==='map'?(picker.state().switchReturn?'更换器械':'地图'):title;
    const iso=GymPlans.localDate(),date=GymPlans.shortDate(iso)+' · '+GymPlans.dayNames[GymPlans.weekdayNumber(iso)];
    byId('easy-page-subtitle').textContent=recording?(backfillMode?journalDate:''):!visible?'':training?date:'';
    byId('easy-page-subtitle').hidden=!byId('easy-page-subtitle').textContent;
    for(const [id,selected] of [['view-map',!visible],['view-journal',training],['view-plan',visible&&pane==='plan'],['view-data',visible&&['history','measurements','health'].includes(pane)],['view-health',visible&&pane==='health']]) byId(id).setAttribute('aria-pressed',String(selected));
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
      if(restoreState)GymJournal.restoreUpdateState(restoreState);
      else{GymJournal.open(item,moveId,recordDay);if(destination)byId('journal-show-'+destination).click();}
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
  byId('easy-training-today').addEventListener('click',()=>{picker.clearDay();setView(true,undefined,undefined,undefined,'log');});
  byId('view-journal').addEventListener('click', () => {
    picker.clearDay();
    setView(true,undefined,undefined,undefined,'log');
  });
  const primaryIds=[...document.querySelectorAll('.view-switch > button')].map(b=>b.id);
  const swipeOrder=()=>{const nav=currentNavigation();if(nav.training)return ['easy-training-today','view-plan'];return primaryIds;};
  const swipeIndex=()=>{const nav=currentNavigation();if(nav.training)return nav.pane==='plan'?1:0;return primaryIds.indexOf(nav.selectedTab);};
  GymCatalog.attachSwipe?.(document.querySelector('.main'),{surface:journal,canStart:e=>!journal.hidden&&document.querySelector('.app').dataset.recording!=='true'&&!GymJournal.writing()&&!document.querySelector('dialog[open]')&&!e.target.closest('button,a,summary,input,textarea,select,[contenteditable],.journal-calendar,.journal-history-day,.plan-week-strip,.health-date-line,.journal-trend-content,.measure-chart,.details-moves,.journal-entry,.journal-sport-entry')&&!document.activeElement?.matches('input,textarea,select,[contenteditable]'),canHorizontal:dx=>{const order=swipeOrder(),idx=swipeIndex(),next=idx+(dx<0?1:-1);return next>=0&&next<order.length;},onHorizontal:delta=>{const order=swipeOrder(),next=swipeIndex()+delta;if(next>=0&&next<order.length){byId(order[next]).click();GymCatalog.animateSlide?.(journal,delta);}}});
  byId('view-plan').addEventListener('click',()=>{picker.clearDay();setView(true,undefined,undefined,undefined,'plan');});
  byId('view-data').addEventListener('click',()=>{if(activeView==='journal'&&GymJournal.navigationState().pane==='history')return;picker.clearDay();setView(true,undefined,undefined,undefined,'history');});
  byId('view-health').addEventListener('click',()=>{
    byId('easy-settings-dialog').close();picker.clearDay();
    setView(true,undefined,undefined,undefined,'health');
  });
  journal.addEventListener('pick-equipment',event=>{if(GymJournal.writing()||!GymJournal.navigationState().hasMap)return;setView(false);picker.locate(event.detail.day);updateNavigation();});
  journal.addEventListener('switch-equipment',event=>{if(!GymJournal.navigationState().hasMap)return;const {id,moveId,day}=event.detail,ctx=GymJournal.switchContext(moveId,id,day||GymPlans.localDate());if(!ctx||GymJournal.writing())return;setView(false);picker.switch(ctx,day);updateNavigation();});
  journal.addEventListener('locate-equipment',event=>{if(!equipmentById.has(event.detail.id)||GymJournal.writing()||!GymJournal.navigationState().hasMap)return;setView(false);picker.locate(event.detail.day,event.detail.id,event.detail.moveId);updateNavigation();});
  journal.addEventListener('filter-muscle',event=>{if(GymJournal.writing()||!GymJournal.navigationState().hasMap)return;setView(false);picker.filter(event.detail?.category??'');updateNavigation();});
  // The native shell can invoke the same single-step handler in a future signed APK.
  let lastBack=0;const openedDialogs=[];
  function syncDialogs(){for(let i=openedDialogs.length-1;i>=0;i--)if(!openedDialogs[i].open)openedDialogs.splice(i,1);for(const d of document.querySelectorAll('dialog[open]'))if(!openedDialogs.includes(d))openedDialogs.push(d);}
  new MutationObserver(syncDialogs).observe(document.body,{subtree:true,attributes:true,attributeFilter:['open'],childList:true});
  window.EasyProBack=()=>{syncDialogs();if(GymJournal.writing())return true;const active=document.activeElement;if(active?.matches('input:not([type=checkbox]):not([type=radio]),textarea,[contenteditable=true]')){active.blur();lastBack=0;return true;}const top=openedDialogs.at(-1);if(top){if(typeof top.requestCloseSafely==='function')void top.requestCloseSafely();else top.close();lastBack=0;return true;}if(currentNavigation().recording){finishActiveRecording();return true;}if(journal.hidden&&picker.closeOverlay()){lastBack=0;return true;}if(journal.hidden){returnFromMap();return true;}if(GymJournal.navigationState().pane==='measurements'){GymJournal.returnFromMeasurements();lastBack=0;return true;}if(GymJournal.navigationState().pane!=='log'){byId('view-journal').click();lastBack=0;return true;}if(Date.now()-lastBack<1800)return false;lastBack=Date.now();const toast=document.createElement('div');toast.className='health-toast';toast.setAttribute('role','status');toast.textContent='再按一次退出';document.body.append(toast);setTimeout(()=>toast.remove(),1700);return true;};
  document.addEventListener('backbutton',()=>{if(!window.EasyProBack())navigator.app?.exitApp?.();});
  function armBack(){try{if(!history.state?.epBackGuard)history.pushState({...history.state,epBackGuard:true},'',location.href);}catch{}}
  document.addEventListener('pointerdown',armBack,{once:true,capture:true});document.addEventListener('keydown',armBack,{once:true,capture:true});
  window.addEventListener('popstate',()=>{if(history.state?.epBackGuard)return;if(window.EasyProBack())armBack();else history.back();});
  setView(true,undefined,undefined,undefined,'log');
  const scope=window.EasyAccountScope;
  let pendingUpdateView=null;
  window.EasyProUpdateView={
    capture(){return {owner:scope?.owner||null,map:activeView==='map',journal:GymJournal.captureUpdateState(),mapOrigin,...picker.capture()};},
    restore(s){
      if(!s||(scope?.enabled&&(!scope.owner||scope.owner!==s.owner))||(!scope?.enabled&&s.owner))return;
      if(s.map&&GymJournal.navigationState().hasMap){setView(false);const actor=GymJournal.navigationState().profileId;if(s.mapOrigin?.profileId===actor)mapOrigin=s.mapOrigin;picker.restore(s,actor);}else GymJournal.restoreUpdateState(s.journal);
      updateNavigation();
    },
    blocked(){return picker.blocked()||GymJournal.updateBlocked();}
  };
  try{
    const raw=sessionStorage.getItem('easy-pro-update-view');
    if(raw){
      sessionStorage.removeItem('easy-pro-update-view');
      const snapshot=JSON.parse(raw);
      if(scope?.enabled&&!scope.owner&&snapshot?.owner)pendingUpdateView=snapshot;
      else window.EasyProUpdateView.restore(snapshot);
    }
  }catch{}
  if(scope?.enabled)scope.onChange(owner=>{
    mapOrigin=null;picker.clearScope();picker.clearTransient();picker.hideOverlays();lastBack=0;
    for(const dialog of document.querySelectorAll('dialog[open]'))dialog.close();
    setView(true,undefined,undefined,undefined,'log');
    if(owner&&pendingUpdateView){
      const snapshot=pendingUpdateView;pendingUpdateView=null;
      window.EasyProUpdateView.restore(snapshot);
    }
  });
})();
