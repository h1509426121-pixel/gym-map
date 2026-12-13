    function reportRange(){
      const now=localDate(),dates=GymPlans.currentWeekDates(now,localDate),choice=get('report-range').value;
      const shift=(d,n)=>{const [y,m,day]=d.split('-').map(Number);return localDate(new Date(y,m-1,day+n));};
      if(choice==='previous')return {start:shift(dates[1],-7),last:shift(dates[1],-1)};
      if(choice==='30')return {start:shift(now,-29),last:now};
      if(choice==='90')return {start:shift(now,-89),last:now};
      if(choice==='all')return {start:[...personSets(),...personSports()].reduce((d,s)=>s.day<d?s.day:d,now),last:now};
      if(choice==='custom'){const start=get('report-start').value,last=get('report-end').value;if(!start||!last||start>last||last>now)return null;return {start,last};}
      return {start:dates[1],last:now};
    }
    function makeWeekReport(){
      const range=reportRange();if(!range)return null;
      const {start,last}=range;
      const all=personSets(), sets=all.filter(s=>s.day>=start&&s.day<=last);
      const sports=personSports().filter(s=>s.day>=start&&s.day<=last);
      const days=new Set([...sets,...sports].map(x=>x.day)).size;
      let warm=0,formal=0,unknown=0;
      const improvements=GymRecordCore.growthSummary(all,{start,end:last,canonical:canonicalExercise,isTimed:timedSet});
      for(const s of sets){
        if(s.setType==='warmup'){warm++;continue;}
        if(s.setType==='work')formal++;else unknown++;
      }
      return {days,sets,formal,unknown,warm,improvements,start,last};
    }
    function growthLabel(g){const s=g.set,point=pointOf(s)?.code,condition=g.type==='duration'?'':g.type==='reps'?' · 同重量 '+g.basis+(s.mode==='plates'?' kg/侧':s.mode==='dumbbell'?' kg/只':' kg'):' · 同 '+g.basis+' 次'+(s.perSide?'/侧':'');return movementName(s)+(point?' · '+point:'')+' · '+(g.type==='assistance'?'助力 ':g.type==='duration'?'时长 ':g.type==='reps'?'次数 ':'重量 ')+g.from+' → '+g.to+g.unit+condition;}
    let overviewSnapshot=null,overviewKey='',reportSnapshot=null,reportKey='',movementFilterSignature='';
    function renderDataOverview(){
      const key=JSON.stringify([profileId,localDate(),venueId(),venueList().map(v=>[v.id,v.name])]);if(overviewSnapshot===data&&overviewKey===key)return;overviewSnapshot=data;overviewKey=key;
      const box=get('data-overview');box.replaceChildren();const end=localDate(),start=GymPlans.currentWeekDates(end,localDate)[1],all=personSets().filter(s=>s.day<=end),allSports=personSports().filter(s=>s.day<=end),sets=all.filter(s=>s.day>=start),sports=allSports.filter(s=>s.day>=start),days=(a,b)=>new Set([...a,...b].map(x=>x.day)).size;
      for(const [label,value,detail] of [['本周训练',days(sets,sports)+' 天',sets.length+' 组'],['累计训练',days(all,allSports)+' 天',all.length+' 组']]){const b=node('div','easy-week-stat');b.append(node('span','journal-history-meta',label),node('strong',null,value),node('small','journal-history-meta',detail));box.append(b);}
      const empty=get('data-empty');
      if(empty){
        const nothing=!all.length&&!allSports.length;
        empty.hidden=!nothing;
        if(nothing)empty.textContent=person()?'今天还没有训练记录。记完第一组，这里会显示本周与累计训练。':'还没有训练人，先在训练页添加训练人。';
      }
      // One daily line for the things that are otherwise spread over four pages.
      const summary=get('health-summary');
      if(summary){
        const today=end,dayValues=data._manualHealth?.[manualHealthId(profileId,'day',today)]?.payload?.value?.values??{};
        const todaySets=all.filter(s=>s.day===today).length,todaySports=allSports.filter(s=>s.day===today).length;
        const latestBody=[...data.bodyStats].filter(b=>b.profileId===profileId&&b.day<=end&&Number.isFinite(b.weight)).sort((a,b)=>b.day.localeCompare(a.day))[0];
        const rows=[
          ['训练',todaySets?todaySets+' 组':'未记录',todaySports?'其它运动 '+todaySports+' 项':''],
          ['体重',latestBody?latestBody.weight+' kg':'未记录',latestBody?dateLabel(latestBody.day):'记录体重后显示变化'],
          ['饮水',Number.isFinite(dayValues.water)?dayValues.water+' ml':'未记录',''],
          ['睡眠',Number.isFinite(dayValues.sleep)?dayValues.sleep+' 小时':'未记录',''],
        ];
        summary.replaceChildren(node('h3',null,'今日健康摘要'));
        for(const [label,value,detail] of rows){
          const line=node('div','ep-data-progress');
          line.append(node('span',null,label),node('strong',null,[value,detail].filter(Boolean).join(' · ')));
          summary.append(line);
        }
      }
      const [yy,mm,dd]=end.split('-').map(Number),recentStart=localDate(new Date(yy,mm-1,dd-29)),growth=GymRecordCore.growthSummary(all,{start:recentStart,end,canonical:canonicalExercise,isTimed:timedSet});
      // Recent progress is its own section between the overview and the body data.
      const progress=get('data-progress');progress.replaceChildren();progress.append(node('h3',null,'近期进步 · 近30天'));
      if(growth.length){for(const row of growth.slice(0,3)){const line=node('div','ep-data-progress');line.append(node('span',null,movementName(row.set)),node('strong',null,(row.type==='assistance'?'−':'+')+Math.abs(Number((row.to-row.from).toFixed(2)))+row.unit));progress.append(line);}}
      else progress.append(node('p','journal-history-meta',days(all,allSports)<3?'完成 3 次训练后，这里会出现进步趋势。':'近 30 天还没有可比较的进步记录。'));
      measurements.syncOverview();
    }
    function renderWeekReport(){
      const key=JSON.stringify([profileId,person()?.name,localDate(),reportRange(),venueId(),venueList().map(v=>[v.id,v.name])]);if(reportSnapshot===data&&reportKey===key)return;reportSnapshot=data;reportKey=key;
      const box=get('week-report-content'),r=makeWeekReport();box.replaceChildren();
      if(!r){box.append(node('p','journal-history-meta','请选择有效日期范围，结束日期不能晚于今天。'));return;}
      box.append(node('p','journal-history-meta',r.start+' — '+r.last+' · '+(person()?.name||'未选训练人')));
      const grid=node('div','easy-week-grid');
      for(const [label,value] of [['训练天数',r.days+' 天'],['训练组数',r.sets.length+' 组'],['进步项目',r.improvements.length+' 项']]){const b=node('div','easy-week-stat');b.append(node('span','journal-history-meta',label),node('strong',null,value));grid.append(b);}box.append(grid);
      if(r.improvements.length){box.append(node('h4',null,'同条件进步'));for(const x of r.improvements)box.append(node('p','journal-history-meta',growthLabel(x)));}
    }
    get('report-range').addEventListener('change',()=>{const custom=get('report-range').value==='custom';get('report-custom').hidden=!custom;if(custom){get('report-start').value||=GymPlans.currentWeekDates(localDate(),localDate)[1];get('report-end').value||=localDate();}renderWeekReport();});
    for(const id of ['report-start','report-end']){get(id).max=localDate();get(id).addEventListener('change',()=>{renderWeekReport();});}
    controls.history.addEventListener('toggle',e=>{const d=e.target;if(!d.matches?.('details[data-history-group]')||d.parentElement!==controls.history||!d.open)return;for(const x of controls.history.querySelectorAll(':scope > details[data-history-group][open]'))if(x!==d&&!x.querySelector('details[open],input:focus,textarea:focus,select:focus'))x.open=false;window.EasyInteraction.animate(d,[{opacity:.8},{opacity:1}],180);},true);
    function renderHistory() {
      const entries = personEntries();
      const sports = personSports();
      if(pane==='data'){renderDataOverview();renderWeekReport();health.render();return;}
      if(pane==='history')renderCalendar(entries,sports);
      const availableMoves = new Map(entries.map(entry => [entry.movementId, movementName(entry)]));
      if (!availableMoves.has(historyMove)) historyMove = '';
      const filterSignature=JSON.stringify([profileId,[...availableMoves]]);if(filterSignature!==movementFilterSignature){
        movementFilterSignature=filterSignature;controls['history-movement'].replaceChildren();
        appendOption(controls['history-movement'], '', '全部动作');
        for (const [id, name] of availableMoves) appendOption(controls['history-movement'], id, name);
      }
      controls['history-movement'].value = historyMove;
      controls['history-movement'].hidden = !availableMoves.size;
      const visibleGroups = visibleHistoryGroups();
      const dateSelected = !calendarMonth || historyDate.startsWith(calendarMonth);
      const sportsOnDay = dateSelected && !historyMove ? historySports() : [];
      const count = visibleGroups.reduce((total, [, group]) => total + group.sets.length, 0);
      const sportSummary = sportsOnDay.length ? `${sportsOnDay.length} 项其他运动` : '';
      controls.summary.textContent = dateSelected
        ? [dateLabel(historyDate),count?`${visibleGroups.length} 个动作 · ${count} 组`:'',sportSummary,historyMove?'当前筛选':''].filter(Boolean).join(' · ')
        : '请选择日期';
      const openGroups=new Set([...controls.history.querySelectorAll('details[data-history-group][open]')].map(d=>d.dataset.historyGroup));
      controls.history.replaceChildren();
      if (dateSelected && !visibleGroups.length && !sportsOnDay.length) {
        const empty = historyMove ? '没有匹配记录' : '这一天还是白的，没有记录。';
        controls.history.append(node('p', 'journal-empty', empty));if(historyMove){const clear=node('button','journal-quiet','清除筛选');clear.type='button';clear.addEventListener('click',()=>{controls['history-movement'].value='';controls['history-movement'].dispatchEvent(new Event('change',{bubbles:true}));});controls.history.append(clear);}
      }
      for (const [id, group] of visibleGroups) {
        const section = node('details', 'journal-history-group history-fold');section.dataset.historyGroup=id;section.open=openGroups.has(id)||group.sets.some(s=>s.id===deleteId);
        const title=node('summary','history-fold-title');title.append(node('span','ep-list-name',movementName(group.sample)),node('span','ep-list-count',group.sets.length+' 组'));section.append(title);
        const heading = node('div', 'journal-history-group-head');
        const groupActions = node('div', 'history-action-menu');
        const actionList=node('div','journal-actions');actionList.append(rowButton('趋势','showTrend',id),rowButton('更正','correctMovement',id));
        groupActions.append(actionList);heading.append(groupActions);
        const recordedPoints = new Set(new Map(group.sets.map(pointOf).filter(Boolean).map(p=>[p.id,p])).values());
        const pointIds=new Set(group.sets.map(s=>pointOf(s)?.id??''));
        const sharedPoint=recordedPoints.size===1&&pointIds.size===1;
        const modes=new Set(group.sets.filter(s=>weightTypes[s.mode]?.field).map(s=>s.mode));const sharedMode=modes.size===1&&[...modes][0]!=='total'&&group.sets.every(s=>!weightTypes[s.mode]?.field||s.mode===[...modes][0]);
        const pointActions=node('div','history-point-actions');
        for (const point of recordedPoints){if(point.external||venueId()){pointActions.append(node('span','journal-history-meta',point.code));continue;}const b=rowButton(point.code,'locatePoint',point.id);b.classList.add('history-point-link');b.setAttribute('aria-label','地图定位 '+point.code);pointActions.append(b);}
        if(recordedPoints.size)heading.append(pointActions);
        section.append(heading);
        if(sharedMode)section.append(node('p','journal-history-meta history-weight-mode',weightTypes[[...modes][0]].name+'（kg）'));
        if (group.sets.length) {
          const list = node('ol', 'journal-set-list');
          group.sets.forEach((set, index) => {
            const row = node('li', 'journal-set');
            const point = pointOf(set);
            row.classList.add('journal-history-entry');
            const label=`第 ${index + 1} 组 · ${setText(set,sharedMode)}${point&&!sharedPoint ? ` · ${point.code}` : (!point&&recordedPoints.size?' · 未标器械':'')}`;
            const detail=node('details','journal-history-row-menu');detail.open=deleteId===set.id;
            detail.append(node('summary',null,label));
            const actions = node('div', 'journal-actions journal-set-actions');
            if (deleteId === set.id) {
              actions.append(rowButton('确认删除', 'confirmDelete', set.id), rowButton('取消', 'cancelDelete', set.id));
            } else {
              actions.append(rowButton('编辑', 'edit', set.id), rowButton('删除', 'delete', set.id));
            }
            if (canRecord()){detail.append(actions);row.append(detail);}else row.append(node('span',null,label));
            list.append(row);
          });
          section.append(list);
        }
        for (const backup of data.correctionBackups.filter(entry => matchesDayMove(entry, group.sample))) {
          const details = node('details', 'journal-correction-backup');
          details.append(node('summary', null, '原始记录（待核）'));
          const original = backup.sets[0];
          const profile = data.profiles.find(entry => entry.id === original.profileId);
          details.append(node('p', null, `${dateLabel(original.day)} · ${profile?.name ?? ''} · ${original.movementName}`));
          const list = node('ol', 'journal-set-list');
          backup.sets.forEach((set, index) => {
            list.append(node('li', 'journal-set', `第 ${index + 1} 组 · ${setText(set)}`));
          });
          details.append(list);
          section.append(details);
        }
        controls.history.append(section);
      }
      if (sportsOnDay.length) {
        const section = node('section', 'journal-history-group journal-history-sports');
        const heading = node('div', 'journal-history-group-head');
        heading.append(node('h3', null, `其它运动 · ${sportsOnDay.length} 项`));
        section.append(heading);
        const list = node('ul', 'journal-set-list');
        for (const sport of sportsOnDay) {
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
            row.append(actions);
          }
          list.append(row);
        }
        section.append(list);
        controls.history.append(section);
      }
      const hasDayContent = visibleGroups.length > 0 || sportsOnDay.length > 0;
      const hasAnyContent = entries.length > 0 || sports.length > 0;
      controls['copy-day'].disabled = !hasDayContent;
      controls['export-day'].disabled = !hasDayContent;
      controls['export-all'].disabled = !hasAnyContent;
      controls['copy-day'].textContent = historyMove ? '复制筛选结果' : '复制当天记录';
      controls['export-day'].textContent = historyMove ? '导出筛选结果 CSV' : '导出当天 CSV';
      get('history-prev').disabled = !adjacentHistoryDay(-1);
      get('history-next').disabled = !adjacentHistoryDay(1);
      get('backfill').disabled = !dateSelected || !canRecord() || historyDate > localDate();get('backfill').textContent='添加记录';
    }

