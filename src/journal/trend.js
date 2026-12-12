    function trendSeries(movementId) {
      const series = new Map();
      for (const set of personSets()) {
        if (set.movementId !== movementId || set.day>localDate() || !weightTypes[set.mode]?.field || !Number.isFinite(set.weight)
            || set.setType==='warmup' || /估计|待确认|待核|重量待补/.test(set.note ?? '')) continue;
        const point = set.equipmentId?pointOf(set):null;
        const key = JSON.stringify([set.equipmentId||null, set.mode, set.reps ?? null, Boolean(set.perSide)]);
        if (!series.has(key)) series.set(key, { point, mode: set.mode, reps: set.reps, perSide: set.perSide, days: new Map() });
        const days = series.get(key).days;
        const previous = days.get(set.day);
        if (!previous || (set.mode === 'assisted' ? set.weight < previous.weight : set.weight > previous.weight)) {
          days.set(set.day, set);
        }
      }
      return [...series.values()].map(group => ({
        ...group,
        records: [...group.days.values()].sort((first, second) => first.day.localeCompare(second.day)),
        comparable: Boolean(group.point && [...group.days.values()].every(s=>GymRecordCore.growthEligible(s))),
      })).sort((first, second) => Number(second.comparable) - Number(first.comparable)
        || second.records.length - first.records.length
        || second.records.at(-1).day.localeCompare(first.records.at(-1).day));
    }

    // 同条件最佳只陈述已记录的事实：助力越低越难，其余取最高；条件未确认时只说「记录中…」，不称为个人最佳。
    function bestRecord(records, value, lower = false) {
      return records.reduce((top, set) => (lower ? value(set) < value(top) : value(set) > value(top)) ? set : top, records[0]);
    }

    function drawTrend(records, { unit = 'kg', value = set => set.weight, connectMissing=true, connect=true, secondary = null } = {}) {
      const canvas=node('canvas','journal-trend-chart');
      canvas.setAttribute('aria-hidden','true');
      const times=records.map(set=>Date.parse(set.day)),weights=records.map(value);
      // A second series is drawn as points only: it never joins the first line
      // and never replaces a value of the same day.
      const other=(secondary?.records??[]).map(row=>({day:row.day,time:Date.parse(row.day),weight:secondary.value(row)}))
        .filter(row=>Number.isFinite(row.time)&&Number.isFinite(row.weight));
      const ordered=[...records.map((set,index)=>({day:set.day,time:times[index]})),...other].filter(row=>Number.isFinite(row.time)).sort((a,b)=>a.time-b.time);
      const start=ordered[0]?.time??0,end=ordered.at(-1)?.time??0,span=end-start;
      const allWeights=[...weights,...other.map(row=>row.weight)];
      const low=Math.min(...allWeights),high=Math.max(...allWeights),minimum=low===high?Math.max(0,low-1):low,maximum=low===high?high+1:high;
      epObserveChart(canvas,()=>{
        const {width,axis,family,root}=epChartMetrics(canvas,320),height=Math.max(118,Math.ceil(axis*9)),dpr=Math.max(1,Math.min(3,window.devicePixelRatio||1));
        canvas.width=Math.round(width*dpr);canvas.height=Math.round(height*dpr);
        const context=canvas.getContext('2d');if(!context)return;
        context.setTransform(dpr,0,0,dpr,0,0);context.font=axis+'px '+family;
        const muted=root.getPropertyValue('--muted').trim()||'#5c6b7f',line=root.getPropertyValue('--line').trim()||'#dfe1e7',accent=root.getPropertyValue('--accent-link').trim()||'#3156c9';
        const labels=[String(Number(maximum.toFixed(2))),String(Number(minimum.toFixed(2))),unit];
        const left=Math.min(width*.45,Math.ceil(Math.max(...labels.map(t=>context.measureText(t).width)))+9),right=width-8,top=axis*1.65,bottom=height-axis*2;
        const xOf=time=>span?left+(time-start)/span*(right-left):(left+right)/2,yOf=weight=>bottom-(weight-minimum)/(maximum-minimum)*(bottom-top);
        const coordinates=weights.map((weight,index)=>[xOf(times[index]),yOf(weight)]);
        context.strokeStyle=line;context.fillStyle=muted;context.textAlign='right';
        for(const [y,weight] of [[top,maximum],[bottom,minimum]]){context.beginPath();context.moveTo(left,y);context.lineTo(right,y);context.stroke();context.fillText(String(Number(weight.toFixed(2))),left-6,y+axis*.32);}
        context.fillText(unit,left-6,axis*.95);
        const axisDate=date=>date.slice(5).replace('-','/');
        context.textAlign='left';context.fillText(axisDate(ordered[0]?.day??records[0].day),0,height-axis*.3);
        if(span){context.textAlign='right';context.fillText(axisDate(ordered.at(-1)?.day??records.at(-1).day),right,height-axis*.3);}
        context.strokeStyle=accent;context.fillStyle=accent;context.lineWidth=2;
        context.beginPath();coordinates.forEach(([x,y],index)=>index&&connect&&(connectMissing||times[index]-times[index-1]<=86400000)?context.lineTo(x,y):context.moveTo(x,y));context.stroke();
        for(const [x,y] of coordinates){context.beginPath();context.arc(x,y,2.5,0,Math.PI*2);context.fill();}
        if(other.length){
          context.strokeStyle=muted;context.lineWidth=1.5;
          for(const row of other){context.beginPath();context.arc(xOf(row.time),yOf(row.weight),2.5,0,Math.PI*2);context.stroke();}
        }
      });
      return canvas;
    }

    // Bodyweight movements have no weight to compare: show the reps trend instead.
    // Unknown values stay unknown and nothing is invented.
    function repsSeries(movementId) {
      const groups = new Map();
      for (const set of personEntries()) {
        if (set.movementId !== movementId || set.day > localDate() || set.setType === 'warmup' || !Number.isInteger(set.reps) || set.reps < 1
            || /估计|待确认|待核|重量待补/.test(set.note ?? '')) continue;
        if (weightTypes[set.mode]?.field && Number.isFinite(set.weight)) continue;
        const key = GymRecordCore.growthKey(set, canonicalExercise);
        if (!groups.has(key)) groups.set(key, { sample: set, days: new Map() });
        const days = groups.get(key).days;
        if (!days.has(set.day) || days.get(set.day).reps < set.reps) days.set(set.day, set);
      }
      return [...groups.values()]
        .map(group => ({ ...group, rows: [...group.days.values()].sort((a, b) => a.day.localeCompare(b.day)) }))
        .sort((a, b) => b.rows.at(-1).day.localeCompare(a.rows.at(-1).day));
    }

    let trendStep = null;

    function showTrend(id) {
      const sample = personEntries().find(entry => entry.movementId === id);
      if (!sample) return;
      const modal = get('trend');
      const content = get('trend-content');
      const timed=timedSet(sample);
      get('trend-title').textContent = movementName(sample)+(timed?' · 时长趋势':' · 重量趋势');
      content.replaceChildren();
      trendStep = null;
      if(timed){
        const groups=new Map();for(const s of personEntries())if(s.movementId===id&&s.day<=localDate()&&s.setType!=='warmup'&&Number.isInteger(s.reps)&&s.reps>0&&!/估计|待确认|待核|重量待补/.test(s.note??'')){
          const key=GymRecordCore.growthKey(s,canonicalExercise);if(!groups.has(key))groups.set(key,{sample:s,days:new Map()});const days=groups.get(key).days;if(!days.has(s.day)||days.get(s.day).reps<s.reps)days.set(s.day,s);
        }
        const series=[...groups.values()].map(g=>({...g,rows:[...g.days.values()].sort((a,b)=>a.day.localeCompare(b.day))})).sort((a,b)=>b.rows.at(-1).day.localeCompare(a.rows.at(-1).day));
        if(!series.length)content.append(node('p','journal-empty','还没有时长记录'));
        else{const filter=node('select'),plot=node('div');filter.setAttribute('aria-label','选择时长记录条件');series.forEach((g,i)=>appendOption(filter,String(i),(pointOf(g.sample)?.code??'未标器械')+' · '+(weightTypes[g.sample.mode]?.name??'未知计重')+(g.sample.perSide?' · 每侧':'')));
          const render=()=>{const {rows}=series[Number(filter.value)];const comparable=rows.every(s=>GymRecordCore.growthEligible(s,{timed:true}));const best=bestRecord(rows,s=>s.reps);plot.replaceChildren(node('p','journal-trend-summary','最近 '+rows.at(-1).reps+' 秒 · '+(comparable?'同条件每日最长记录':'条件未确认，仅查看记录')),node('p','journal-history-meta',(comparable?'个人最佳':'记录中最长')+' · '+best.reps+' 秒 · '+dateLabel(best.day)),drawTrend(rows,{unit:'秒',value:s=>s.reps,connectMissing:false,connect:comparable}));const list=node('ul','journal-set-list');for(const s of [...rows].reverse())list.append(node('li','journal-set',dateLabel(s.day)+' · '+setText(s)));plot.append(list);};
          if(series.length>1){filter.addEventListener('change',render);content.append(filter);}content.append(plot);render();}

        modal.showModal();return;
      }
      const series = trendSeries(id);
      if (!series.length) {
        const reps = repsSeries(id);
        if (!reps.length) {
          content.append(node('p', 'journal-empty', '还没有可用的重量或次数记录；待补和估算值在历史里能看到。'));
          modal.showModal();
          return;
        }
        get('trend-title').textContent = movementName(sample) + ' · 次数趋势';
        const repsFilter = node('select'), repsPlot = node('div');
        repsFilter.setAttribute('aria-label', '选择次数记录条件');
        reps.forEach((group, index) => appendOption(repsFilter, String(index),
          (pointOf(group.sample)?.code ?? '未标器械') + ' · ' + (weightTypes[group.sample.mode]?.name ?? '自重') + (group.sample.perSide ? ' · 每侧' : '')));
        const renderReps = () => {
          const { rows } = reps[Number(repsFilter.value)];
          const best = bestRecord(rows, s => s.reps);
          repsPlot.replaceChildren(
            node('p', 'journal-trend-summary', '最近 ' + rows.at(-1).reps + ' 次 · ' + (rows.length < 2 ? '样本不足，暂不比较进步' : '仅查看记录，无可比重量依据，暂不比较进步')),
            node('p', 'journal-history-meta', '记录中最多 · ' + best.reps + ' 次 · ' + dateLabel(best.day)),
            drawTrend(rows, { unit: '次', value: s => s.reps, connectMissing: false, connect: false }));
          const list = node('ul', 'journal-set-list');
          for (const set of [...rows].reverse()) list.append(node('li', 'journal-set', dateLabel(set.day) + ' · ' + setText(set)));
          repsPlot.append(list);
        };
        if (reps.length > 1) { repsFilter.addEventListener('change', renderReps); content.append(repsFilter); }
        content.append(repsPlot);
        renderReps();
        modal.showModal();
        return;
      }
      const filter = node('select');
      filter.setAttribute('aria-label', '选择器械、重量记法和次数');
      const plot = node('div');
      series.forEach((group, index) => {
        const reps = group.reps == null ? '次数未记' : `${group.reps} 次${group.perSide ? '／每侧' : ''}`;
        appendOption(filter, String(index), `${group.point?.code ?? '未标器械'} · ${weightTypes[group.mode].name} · ${reps}`);
      });
      const renderSeries = () => {
        const { records, comparable, reps, mode } = series[Number(filter.value)];
        const recent = records.at(-1);
        const previous = records.at(-2);
        let summary = '没有更多能对比的记录了。';
        if (previous && comparable) {
          const delta = Number((recent.weight - previous.weight).toFixed(2));
          summary = delta === 0 ? `同样做 ${reps} 次，${weightTypes[mode].name}与上次相同。`
            : `同样做 ${reps} 次，${weightTypes[mode].name}比上次${delta > 0 ? '多' : '少'} ${Math.abs(delta)} kg。`;
        } else if (!comparable) {
          summary = '条件未确认，仅显示原始记录点，不比较进步。';
        }
        const caption = mode === 'assisted' ? '每日最低助力 · 同次数下助力越低越难' : '每日最高记录重量';
        const best = bestRecord(records, set => set.weight, mode === 'assisted');
        const bestLine = mode === 'assisted'
          ? `${comparable ? '个人最佳 · 最低助力' : '记录中最低助力'} ${best.weight} kg`
          : `${comparable ? '个人最佳' : '记录中最高'} · ${weightText(best)}`;
        plot.replaceChildren(node('p', 'journal-trend-summary', summary), node('p', 'journal-history-meta', bestLine + ' · ' + dateLabel(best.day)), node('p', 'journal-history-meta', caption), drawTrend(records,{connect:comparable}));
        const list = node('ul', 'journal-set-list');
        for (const set of [...records].reverse()) {
          list.append(node('li', 'journal-set', `${dateLabel(set.day)} · ${setText(set)}`));
        }
        plot.append(list);
      };
      filter.addEventListener('change', renderSeries);
      trendStep = {
        can(dx) {
          const index = Number(filter.value);
          return (dx < 0 && index < series.length - 1) || (dx > 0 && index > 0);
        },
        step(delta) {
          const nextIndex = Number(filter.value) + delta;
          if (nextIndex < 0 || nextIndex >= series.length) return;
          filter.value = String(nextIndex);
          renderSeries();
          GymCatalog.animateSlide?.(plot, delta);
        },
      };
      content.append(filter, plot);
      renderSeries();
      modal.showModal();
    }
    get('close-trend').addEventListener('click', () => get('trend').close());
    get('trend').addEventListener('close', () => { trendStep = null; });
    GymCatalog.attachSwipe?.(get('trend-content'), {
      canHorizontal: dx => trendStep?.can(dx) ?? false,
      onHorizontal: delta => trendStep?.step(delta),
    });

    controls.history.addEventListener('click', async event => {
      const button = event.target.closest('button');
      if (!button || isSaving()) return;
      if (button.dataset.showTrend) {
        showTrend(button.dataset.showTrend);
        return;
      }
      if (button.dataset.locatePoint) {
        // Locating a recorded point keeps the movement whose history is on screen.
        const group = button.closest('[data-history-group]')?.dataset.historyGroup ?? '';
        element.dispatchEvent(new CustomEvent('locate-equipment', { detail: { id: button.dataset.locatePoint, moveId: group } }));
        return;
      }
      if (button.dataset.correctMovement) {
        openCorrection(button.dataset.correctMovement);
        return;
      }
      const sportId = button.dataset.editSport ?? button.dataset.deleteSport ?? button.dataset.confirmDeleteSport ?? button.dataset.cancelDeleteSport;
      if (sportId) {
        const sport = historySports().find(entry => entry.id === sportId);
        if (!sport || !canRecord()) return;
        if (button.dataset.editSport) {
          const target=sport.day;
          showPane('log');journalDate=target;backfillMode=target<localDate();
          openSportForm('', sport);
        } else if (button.dataset.confirmDeleteSport) {
          const saved = await persist(next => {
            const current=next.sports.find(entry=>entry.id===sportId);
            if(!current||current.updatedAt!==sport.updatedAt)throw new JournalError('这条运动已变更，请重新查看。');
            pushTrash(next, { sport: current });
            next.sports = next.sports.filter(entry => entry.id !== sportId);
          }, controls['export-feedback']);
          if (!saved) return;
          if(sportContext?.editingId===sportId){dropDraft(GymRecordCore.sportDraftKey(sportContext));clearSportForm();}
          sportDeleteId = null;
          render();
          feedback('已删除这条其它运动记录', false, controls['export-feedback']);
        } else {
          sportDeleteId = button.dataset.deleteSport ? sportId : null;
          renderHistory();
        }
        return;
      }
      const id = button.dataset.edit ?? button.dataset.delete ?? button.dataset.confirmDelete ?? button.dataset.cancelDelete;
      const set = historySets().find(entry => entry.id === id);
      if (!set || !canRecord()) return;
      if (button.dataset.edit) {
        edit(set);
      } else if (button.dataset.confirmDelete) {
        const saved = await deleteSet(set, controls['export-feedback']);
        if (!saved) return;
        if (selectedSet?.id === id) {
          stopEditing();
          suggestSet();
        }
        deleteId = null;
        render();
        feedback('已删除', false, controls['export-feedback']);
      } else {
        deleteId = button.dataset.delete ? id : null;
        renderHistory();
        const focus=controls.history.querySelector(deleteId ? '[data-confirm-delete]' : `[data-delete="${id}"]`);
        const menu=focus?.closest('details');if(menu)menu.open=true;window.EasyViewport.focus(focus);
      }
    });

