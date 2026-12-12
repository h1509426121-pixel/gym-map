    // Day-only execution preferences are deliberately separate from saved weekly
    // templates, versioned history and actual set records (schema 1).
    const dailyPlanKey=(id=profileId,date=journalDate)=>JSON.stringify(['daily-plan-v1',id,date]);
    const dailyTargetKey=(id=profileId,date=journalDate,move='')=>JSON.stringify(['daily-target-v1',id,date,move]);
    const canonicalExercise=id=>aliases.get(id)??id;
    function executionPlan(id=profileId,date=journalDate,source=data){
      const saved=readConvenience(),applied=saved[dailyPlanKey(id,date)];
      const original=applied?.day&&Array.isArray(applied.day.moves)?applied.day:GymPlans.resolveDayPlan(planProfile(id,source),customDaysFor(id,source),date);
      return {...original,moves:(original.moves||[]).map(move=>{
        const target=saved[dailyTargetKey(id,date,canonicalExercise(move.id))];
        return Number.isInteger(target)&&target>0&&target<=99?{...move,targetSets:target}:{...move};
      }),appliedSource:applied?.sourceDate||null};
    }
    function activeGoal(id=movementId){
      const day=executionPlan(),progress=progressFor(profileId,journalDate),canonical=canonicalExercise(id);
      const status=GymPlans.planStatus(day,progress,canonicalExercise);
      const match=status.moves.find(x=>canonicalExercise(x.move.id)===canonical)||status.moves.find(x=>x.move.altId&&canonicalExercise(x.move.altId)===canonical);
      if(match)return {id:canonicalExercise(match.move.id),target:match.target,done:match.done,actual:match.actual};
      const saved=readConvenience()[dailyTargetKey(profileId,journalDate,canonical)];
      if(Number.isInteger(saved)&&saved>0&&saved<=99){
        const actual=progress.validSets.filter(s=>canonicalExercise(s.movementId)===canonical).length;
        return {id:canonical,target:saved,done:Math.min(saved,actual),actual};
      }
      return null;
    }
    function addDailyGroup(id,point,open=false){
      if(isSaving()||!canRecord()||journalDate!==localDate()||backfillMode||!movement(id))return;
      const goal=activeGoal(id);
      if(!goal||goal.target===null)return;
      const target=Math.min(99,Math.max(goal.target,goal.done)+1);
      if(target<=goal.target)return;
      if(!writeConvenience(dailyTargetKey(profileId,journalDate,goal.id),target)){feedback('加组目标没存上，检查一下存储。',true);return;}
      if(open)chooseMovement(id,point||undefined);else renderLog();
    }
    function renderPlanBanner() {
      const banner = get('plan-banner');
      if (!banner) return;
      const expanded = banner.querySelector('.plan-today-details')?.open ?? false;const priorProgress=banner.querySelector('progress')?.value;
      const viewKey = JSON.stringify([profileId,journalDate]);
      const sameView=banner.dataset.viewKey===viewKey;const keepExpanded = sameView && expanded;
      banner.dataset.viewKey = viewKey;
      banner.replaceChildren();delete banner.dataset.presentation;
      const profile = person();
      if (!profile || !canRecord()) {
        get('today-title').hidden=true;
        banner.hidden = true;
        return;
      }
      const dow = GymPlans.weekdayNumber(journalDate);
      const dayPlan = executionPlan(profile.id,journalDate);
      banner.hidden = false;
      if(dayPlan.appliedSource&&!movementId&&!backfillMode){const b=node('button','journal-quiet ep-applied-plan','已应用 '+GymPlans.dayNames[GymPlans.weekdayNumber(dayPlan.appliedSource)]+'课表 · 恢复今日原课表');b.type='button';b.dataset.clearApplied='1';banner.append(b);}
      const plannedMoves=dayPlan.isFreeDay?[]:(dayPlan.moves||[]);
      const title=get('today-title');title.textContent=GymPlans.displayTitle(dayPlan.title);title.hidden=Boolean(movementId||backfillMode||(plannedMoves.length));
      if(backfillMode&&!movementId){const head=node('div','plan-banner-head');head.append(node('span','plan-banner-title',title.textContent));banner.append(head);}
      const plannedIds=new Set(plannedMoves.flatMap(m=>[m.id,m.altId].filter(Boolean).map(id=>aliases.get(id)??id)));
      const extras=[...dayGroups()].filter(([id])=>!plannedIds.has(aliases.get(id)??id));
      const appendExtras=list=>{for(const [id,group] of extras){
        const row=node('div','plan-move-row'),btn=rowButton('', 'resumeMove',id),goal=activeGoal(id),known=Boolean(goal&&goal.target!==null),complete=known&&goal.done>=goal.target;row.dataset.complete=String(complete);
        btn.classList.add('plan-move-tile');btn.setAttribute('aria-pressed',String(id===movementId));const label=node('span','plan-move-label');label.append(node('strong',null,movementName(group.sample)));if(plannedMoves.length)label.append(node('small',null,'额外训练'));const logged=group.sets.map(s=>setText(s));if(logged.length)label.append(node('small','plan-move-sets',logged.slice(0,8).join(' · ')+(logged.length>8?' · …':'')));btn.append(label,node('span','plan-move-count',known?`${goal.actual}/${goal.target}`:`${group.sets.length} 组`));const mark=node('span','ep-completion-slot');mark.setAttribute('aria-hidden','true');if(complete)mark.append(window.EasyIcons.node('check','detail'));btn.append(mark);row.append(btn);
        list.append(row);
      }};
      if (plannedMoves.length) {
        const status=GymPlans.planStatus(dayPlan,progressFor(profileId,journalDate),id=>aliases.get(id)??id);
        const moves=status.moves.map(x=>({...x,planned:x.target}));
        // Unfinished work first: completed movements sink to the bottom, keeping their own order.
        const isDone=x=>x.planned!==null&&x.done>=x.planned;
        const ordered=[...moves.filter(x=>!isDone(x)),...moves.filter(isDone)];
        const known=moves.every(x=>x.planned!==null&&x.planned>0);
        if(known){
          const total=moves.reduce((n,x)=>n+x.planned,0),done=moves.reduce((n,x)=>n+Math.min(x.done,x.planned),0);
          const bar=node('div','plan-today-progress');
          if(!movementId&&!backfillMode){
            const headRow=node('div','ep-today-head');
            headRow.append(node('strong','plan-banner-title',status.complete?'计划已完成':title.textContent));
            bar.append(headRow);
          }
          const p=node('progress');p.max=total;p.value=done;if(sameView&&Number.isFinite(priorProgress)&&priorProgress!==done&&!window.EasyInteraction.reduced()){const start=performance.now(),from=priorProgress,duration=window.EasyInteraction.motion('state');const tick=now=>{if(!p.isConnected)return;const t=Math.min(1,(now-start)/duration);p.value=from+(done-from)*(1-(1-t)**3);if(t<1)requestAnimationFrame(tick);};p.value=from;requestAnimationFrame(tick);}p.setAttribute('aria-label','今日组数进度 '+done+' / '+total+' 组');bar.append(p);banner.append(bar);
        }else if(!movementId&&!backfillMode){title.hidden=false;}
        const makeMove=x=>{
          const row=node('div','plan-move-row'),btn=node('button','journal-quiet plan-move-tile');
          btn.type='button';btn.dataset.planMove=x.move.id;
          if(x.move.pointId)btn.dataset.planPoint=x.move.pointId;
          btn.setAttribute('aria-pressed',String(movementId===(aliases.get(x.move.id)??x.move.id)||movementId===(aliases.get(x.move.altId)??x.move.altId)));
          const complete=x.planned!==null&&x.done>=x.planned;row.dataset.complete=String(complete);
          const check=complete?window.EasyIcons.node('check','detail'):null;
          const label=node('span','plan-move-label');let target=GymPlans.formatTarget(x.move);if(x.planned!==null)target=target.replace(/^\d+\s*组\s*[×xX·]?\s*/,'');if(x.move.altId)target=target.replace(/（可改[^（）]+）|\(可改[^()]+\)/g,'').trim();label.append(node('strong',null,x.move.name));if(target)label.append(node('small',null,target));
          const point=planPointFor(x.move.id,x.move.pointId,journalDate,{fallbackFirst:true});
          // Today's actual sets stay visible on the day view, so a finished session can be read without entering a mode.
          const logged=todaySets().filter(s=>canonicalExercise(s.movementId)===canonicalExercise(x.move.id)).map(s=>setText(s));if(logged.length)label.append(node('small','plan-move-sets',logged.slice(0,8).join(' · ')+(logged.length>8?' · …':'')));
          
          btn.append(label,node('span','plan-move-count',x.planned!==null?x.actual+'/'+x.planned:x.actual+' 组'));const mark=node('span','ep-completion-slot');mark.setAttribute('aria-hidden','true');if(check)mark.append(check);btn.append(mark);
          if(complete){btn.setAttribute('aria-label',x.move.name+'，记录组数达到参考目标，'+x.actual+'组');}
          row.append(btn);
          if(point){const map=node('button','journal-quiet plan-alternate plan-point-link');map.type='button';window.EasyIcons.set(map,'map-pin');map.dataset.locateToday=x.move.id;map.dataset.locatePoint=point.id;map.setAttribute('aria-label','在地图查看'+x.move.name);map.title=point.code??point.name;row.append(map);}
          return row;
        };
        if(movementId){
          // The map and existing today list are the only action-switch entries.
          const details=node('details','plan-today-details');details.open=keepExpanded;details.append(node('summary',null,'今日动作'));const list=node('div','plan-today-grid');for(const x of ordered)list.append(makeMove(x));appendExtras(list);details.append(list);banner.append(details);
        }else{const list=node('div','plan-today-grid');for(const x of ordered)list.append(makeMove(x));appendExtras(list);banner.append(list);}
      } else {
        if(!movementId&&!backfillMode){title.hidden=true;const model=window.EasyPresentation.dayState({rest:dayPlan.category==='休息',actions:extras.length,sets:todaySets().length,sports:todaySports().length});banner.dataset.presentation=model.kind;banner.append(window.EasyPresentation.statusLine(node,model));}
        if(extras.length){const list=node('div','plan-today-grid');appendExtras(list);banner.append(list);}
        if(!banner.children.length)banner.hidden=true;
      }
    }

    function renderDaySports() {
      const box = get('day-sports');
      const sports = todaySports();
      box.replaceChildren();
      box.hidden = !sports.length;
      if (!sports.length) return;
      const head = node('div', 'journal-card-head');
      head.append(node('h3', null, '其他运动'));
      box.append(head);
      const list = node('ul', 'journal-set-list');
      for (const sport of sports) {
        const row = node('li', 'journal-set');
        row.append(node('span', null, sportText(sport)));
        if (canRecord()) {
          const actions = node('div', 'journal-actions journal-set-actions');
          if (sportDeleteId === sport.id) {
            actions.append(
              rowButton('确认删除', 'confirmDeleteSport', sport.id),
              rowButton('取消', 'cancelDeleteSport', sport.id),
            );
          } else {
            actions.append(
              rowButton('编辑', 'editSport', sport.id),
              rowButton('删除', 'deleteSport', sport.id),
            );
          }
          if(sportDeleteId===sport.id)row.append(actions);else{const menu=node('details','ep-food-menu ep-sport-menu');const summary=node('summary');summary.setAttribute('aria-label','管理 '+sport.sportName);summary.append(window.EasyIcons.node('ellipsis'));menu.append(summary,actions);row.append(menu);}
        }
        list.append(row);
      }
      box.append(list);
    }

    function renderLog() {
      const item = movement(movementId);
      const active = activeSets();
      const backfill=backfillMode;
      const writable = canRecord();
      get('heading').textContent = backfill ? '补记训练' : '今天训练';
      get('heading').hidden=!backfill;
      get('backfill-warning').hidden=!backfill;get('backfill-date').textContent=journalDate;
      get('pick-map').hidden = Boolean(venueId()) || !backfill || !writable || Boolean(selectedSet);
      get('open-sport').disabled = !writable;
      controls['open-picker'].disabled = !writable;
      renderPlanBanner();
      renderDaySports();
      // 身份确认期间（冷启动、切换账户、离线无法验证）读不到档案 ≠ 没有训练人：
      // 这时不能显示真实空状态，也不能让人以为历史被清空。
      const scope=window.EasyAccountScope;
      const verifying=accountPending();
      const unverified=scope?.boot==='unverified';
      const emptyLog=controls['empty-log'];emptyLog.hidden = writable;
      if(!writable){
        emptyLog.replaceChildren();
        if(!storageReadable){
          emptyLog.append(node('span',null,'本机训练记录读不出来，记录已暂停。先到设置里导出备份，再看系统诊断。'));
        }else if(verifying){
          // 只读预览已经拿到这个账号自己的缓存时，记录是看得见的：这时要说「只能查看」，
          // 不能说「记录暂时不可用」，否则和页面上正在显示的历史互相矛盾。
          const preview=Boolean(person());
          emptyLog.append(node('span',null,unverified
            ? (preview?'暂时无法确认账户数据：现在只能查看历史，暂时不能记录。':'暂时无法确认账户数据，历史记录仍保存在这台设备上。')
            : (preview?'正在确认账户数据：现在只能查看，暂时不能记录。':'正在确认账户数据，记录暂时不可用；历史记录没有被清除。')));
          // 确认失败（而不是还在进行中）时给一个安全的重试入口：此时没有可写内容。
          if(unverified){
            const retry=node('button','journal-quiet','重试');
            retry.type='button';
            retry.addEventListener('click',()=>location.reload());
            emptyLog.append(retry);
          }
        }else{
          // The first thing a new device can do is create a person; make that the primary action.
          emptyLog.append(node('span',null,accountActive()?'这个账户还没有训练档案。':'请先添加训练人。'));
          if(!accountActive()){
            const create=node('button','journal-primary ep-first-person','创建训练人');
            create.type='button';
            create.addEventListener('click',()=>{if(isSaving())return;changeProfileForm('',true);renderProfileManager();feedback('',false,get('profile-feedback'));get('profile-manager').showModal();window.EasyViewport.focus(controls['profile-name']);});
            emptyLog.append(create);
          }
        }
      }
      controls.entry.hidden = !item || !writable;
      controls['set-form'].hidden = !item || !writable;
      updateDock();
      controls['entry-heading'].textContent = item?.name ?? '';
      renderSource();
      renderMachineSettings();
      const timed=Boolean(item?.timed);
      controls['reps-label'].textContent = timed?'持续时长（秒）':item?.perSide?'每侧次数':'次数';
      controls.reps.placeholder = timed ? '秒' : '12';
      for(const b of controls['set-form'].querySelectorAll('[data-adjust="reps"]'))b.setAttribute('aria-label',(b.dataset.direction==='1'?'增加':'减少')+(timed?'5秒':'次数'));
      controls['active-count'].textContent = active.length?'已记录 '+active.length+' 组':'';
      // A plan without a target for this movement shows what was recorded, never an invented "1/3".
      const goal=item&&writable?activeGoal(movementId):null;const showGoal=Boolean(goal&&goal.target!==null&&!backfillMode);if(showGoal)controls['active-count'].textContent=goal.actual+'/'+goal.target+' 组';controls['active-count'].hidden=!showGoal&&!active.length;get('add-one').hidden=!showGoal||Boolean(selectedSet)||goal.done<goal.target||goal.target>=99;
      const altBtn = get('alt-switch');
      if (altBtn) {
        let altTarget = null;
        if (item && writable && !selectedSet) {
          const ep = executionPlan(), canonicalId = canonicalExercise(item.id);
          const planned = (ep.isFreeDay ? [] : (ep.moves || []));
          const asMain = planned.find(m => canonicalExercise(m.id) === canonicalId && m.altId);
          const asAlt = !asMain && planned.find(m => m.altId && canonicalExercise(m.altId) === canonicalId);
          if (asMain) altTarget = { id: asMain.altId, label: '替换动作 · ' + (asMain.altName || movement(asMain.altId)?.name || '替代动作').replace(/^(?:换用|改练|换|改)/, '') };
          else if (asAlt) altTarget = { id: asAlt.id, label: '替换动作 · ' + asAlt.name };
        }
        altBtn.hidden = Boolean(movementPoints(movementId).size) || !altTarget;
        if (altTarget) {
          altBtn.textContent = altTarget.label;
          altBtn.dataset.altTarget = altTarget.id;
        }
      }
      element.dataset.recording=String(Boolean(item&&writable));
      controls['edit-label'].hidden = !selectedSet;
      controls['edit-label'].textContent = selectedSet ? `正在编辑第 ${active.findIndex(set => set.id === selectedSet.id) + 1} 组` : '';
      // Undo belongs to the movement on screen: after switching movement it is hidden,
      // and it always names the movement and the set it will remove.
      const undoSet=lastSaved&&lastSaved.movementId===movementId?todaySets().find(set=>set.id===lastSaved.id&&set.updatedAt===lastSaved.updatedAt):null;
      controls.undo.hidden = Boolean(selectedSet)||!undoSet;
      if(undoSet){
        const ordinal=todaySets().filter(set=>set.movementId===movementId).findIndex(set=>set.id===undoSet.id)+1;
        const label=`撤销「${item?.name??undoSet.movementName??'本动作'}」第 ${ordinal} 组`;
        controls.undo.textContent=label;
        controls.undo.setAttribute('aria-label',label);
      }
      updateSaveLabel();
      renderLast();

      const completed = controls.completed;
      completed.replaceChildren();
      completed.hidden = !active.length;
      if (!active.length) return;
      completed.append(node('h4', null, '已记录'));
      const list = node('ol', 'journal-set-list');
      active.forEach((set, index) => {
        const row = node('li', 'journal-set');
        row.append(node('span', null, `第 ${index + 1} 组 · ${setText(set)}`));
        const editButton = rowButton('编辑', 'edit', set.id);
        editButton.setAttribute('aria-label', `编辑第 ${index + 1} 组`);
        row.append(editButton);
        list.append(row);
      });
      completed.append(list);
    }

    const primaryMuscles={
      '坐姿腿弯举':'腘绳肌','俯卧腿弯举':'腘绳肌','坐姿腿屈伸':'股四头肌','倒蹬':'股四头肌','哈克深蹲':'股四头肌','腰带深蹲':'股四头肌','史密斯深蹲':'股四头肌','哑铃高脚杯深蹲':'股四头肌','器械提踵':'小腿','坐姿髋内收':'大腿内收肌','坐姿髋外展':'臀部外展肌','器械臀桥':'臀大肌','器械臀部推蹬':'臀大肌','臀部深蹲':'臀大肌','哑铃罗马尼亚硬拉':'腘绳肌','史密斯罗马尼亚硬拉':'腘绳肌','器械侧平举':'肩中束','绳索侧平举':'肩中束','哑铃侧平举':'肩中束','反向飞鸟':'肩后束','绳索面拉':'肩后束','器械推肩':'肩前束','坐姿哑铃推肩':'肩前束','杠铃推举':'肩前束','高位下拉':'背阔肌','宽握高位下拉':'背阔肌','引体向上':'背阔肌','辅助引体向上':'背阔肌','胸托划船':'上背部','坐姿绳索划船':'上背部','T 杠划船':'上背部','杠铃俯身划船':'上背部','单臂哑铃划船':'背部','器械弯举':'肘屈肌','杠铃弯举':'肘屈肌','哑铃弯举':'肘屈肌','哑铃锤式弯举':'肘屈肌','牧师凳弯举':'肘屈肌','绳索下压':'肱三头肌','器械过顶臂屈伸':'肱三头肌','哑铃颈后臂屈伸':'肱三头肌','死虫式':'核心','平板支撑':'核心','鸟狗式':'核心','核心训练':'核心','器械举腿':'核心'};
