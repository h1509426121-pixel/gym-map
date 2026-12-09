    // Explicit equipment rules take precedence; mixed stations can use movement rules.
    // Unknown physical equipment is not guessed from its name or silently reinterpreted.
    const modePreferenceKey=()=>JSON.stringify(['weighing',sourceId,movementId]);
    function fixedWeightMode(){return points.get(sourceId)?.weightMode??movement(movementId)?.mode??null;}
    function configuredWeightMode() {
      const fixed=fixedWeightMode(),saved=sourceId&&GymRecordCore.venueEquipment(sourceId)?.known!==false?readConvenience()[modePreferenceKey()]:null;
      return fixed??(Object.hasOwn(weightTypes,saved)?saved:null);
    }

    function updateWeightMode() {
      const type = weightTypes[controls.mode.value];
      controls['weight-field'].hidden = !type.field;
      controls.weight.disabled = !type.field;
      controls['weight-label'].textContent = type.field ?? '';
      if (!type.field) controls.weight.value = '';
      const configured = configuredWeightMode();
      const barAlternative = configured === 'plates' && /杠铃|史密斯/.test(movement(movementId)?.name ?? '');
      const options = get('mode-options');
      options.hidden = Boolean(fixedWeightMode() && configured === controls.mode.value && !barAlternative && !selectedSet);
      options.open = Boolean(selectedSet || (configured && configured !== controls.mode.value));
    }

    function showValueOrigin(message = '') {
      controls['value-origin'].textContent = message;
      controls['value-origin'].hidden = !message;
    }

    function populate(set, mode = points.get(sourceId)?.weightMode ?? movement(movementId)?.mode ?? 'total', origin = '') {
      controls.mode.value = Object.hasOwn(weightTypes,set?.mode) ? set.mode : Object.hasOwn(weightTypes,mode) ? mode : 'total';
      controls.weight.value = set?.weight ?? '';
      controls.reps.value = set?.reps ?? '';
      updateWeightMode();
      showValueOrigin(origin);
    }

    function freezeRecordContext(){recordContext=GymRecordCore.context(profileId,journalDate,backfillMode?'backfill':'normal',movementId,sourceId,selectedSet?.id||null,selectedSet?.updatedAt||null);return recordContext;}
    function draftKey(ctx=recordContext) {
      // Preserve the established composite encoding for backward-compatible drafts.
      return GymRecordCore.draftKey(ctx);
    }

    function rememberDraft(origin = '') {
      if(!recordContext||savingSet||!recordContext.exerciseId)return;const key=draftKey();
      const next={mode:controls.mode.value,weight:controls.weight.value,reps:controls.reps.value};
      const before=drafts.get(key);if(!before||Object.keys(next).some(k=>next[k]!==before[k])){drafts.set(key,next);persistDrafts();}
      showValueOrigin(origin);
      renderRepeatSet();
    }

    function restoreDraft() {
      const draft = drafts.get(draftKey());
      if (draft) populate(draft, draft.mode, '草稿已恢复');
    }

    // Missing equipment is not evidence of the same physical station. Bodyweight without a station is comparable.
    function recordingReference(past=priorSets()) {
      const exactHistory=sourceId||controls.mode.value==='body'?past.filter(comparable):[];
      return GymRecordCore.setReference(activeSets().filter(comparable),exactHistory);
    }

    function suggestSet(preferredMode) {
      freezeRecordContext();
      const previous=priorSets(),inUse=activeSets().filter(samePoint).at(-1);
      const mode=(Object.hasOwn(weightTypes,preferredMode)?preferredMode:null)??configuredWeightMode()??inUse?.mode??lastDaySets(previous.filter(samePoint)).at(-1)?.mode??'total';
      controls.mode.value=mode;
      const sameDay=activeSets().filter(comparable),ref=recordingReference(previous);
      const reliable=s=>s&&!/估计|待确认|待核|重量待补/.test(s.note||'');
      const prior=ref.aligned?.setType==='warmup'?null:ref.aligned;
      const candidate=ref.previous??prior;
      const sample=reliable(candidate)?candidate:null;
      const timed = Boolean(movement(movementId)?.timed);
      const validReps=s=>Number.isInteger(s?.reps)&&s.reps>=1&&s.reps<=999;
      const validWeight=s=>Number.isFinite(s?.weight)&&s.weight>=0&&s.weight<=2000;
      populate(sample?{...sample,weight:validWeight(sample)?sample.weight:null,reps:validReps(sample)?sample.reps:null}:null,mode);
      if (!timed) {
        const last=sameDay.findLast(s=>reliable(s)&&validReps(s))?.reps??(validReps(sample)?sample.reps:null);
        controls.reps.value=String(last??12);
        if(last===null)showValueOrigin('建议 12 次 · 按实际调整');
      }
    }

    function renderRepeatSet() {
      const repeat=get('repeat-set');
      const last=activeSets().filter(comparable).at(-1);
      const weighted=Boolean(weightTypes[controls.mode.value]?.field);
      const complete=last&&last.reps!=null&&(!weighted||last.weight!=null);
      const same=complete&&controls.reps.value!==''&&Number(controls.reps.value)===last.reps
        &&(!weighted||(controls.weight.value!==''&&Number(controls.weight.value)===last.weight));
      updateSaveLabel();
      repeat.hidden=!complete||Boolean(selectedSet)||same;
      if(last)repeat.textContent='沿用上一组 · '+setText(last);
    }

    function renderLast() {
      updateSaveLabel();
      renderRepeatSet();
      const past = priorSets();
      const ref=recordingReference(past);
      const canReuse=ref.rows.length>0;
      const previous=canReuse?ref.rows:lastDaySets(past);
      controls.last.replaceChildren();
      controls.last.hidden=!previous.length||Boolean(selectedSet);
      if (controls.last.hidden) return;
      // History is a separate comparison, not the source of an already recorded set.
      const sample=canReuse?ref.aligned:previous.at(-1);
      const origin=sample?pointOf(sample):null;
      const title=canReuse?(sample?'上次同条件第 '+ref.ordinal+' 组':'上次共 '+previous.length+' 组'):(sourceId?'器材或计重方式不同':controls.mode.value==='body'?'上次其他条件':'未选择器材');
      const preview=node('div','journal-last-preview');
      const content=node('div','journal-last-line');
      content.append(node('span','journal-last-origin',title),node('strong','journal-last-value',sample?(sample.setType==='warmup'?'热身 · ':sample.setType==='work'?'正式 · ':'')+setText(sample):'本组无对应记录'));
      if(!canReuse&&sample)content.append(node('small','journal-last-origin',dateLabel(sample.day)+(origin?' · '+origin.code:'')));
      preview.append(content);
      const reuse = (set, label, disclosure) => {
        const use = node('button', 'journal-quiet', '沿用');
        use.type = 'button';
        use.setAttribute('aria-label', label);
        use.addEventListener('click', () => {
          if(selectedSet||savingSet||!comparable(set)||!priorSets().some(s=>s.id===set.id&&s.updatedAt===set.updatedAt))return;
          populate(set);
          rememberDraft('沿用上次记录');
          if (disclosure) disclosure.open = false;
          feedback('');
        });
        return use;
      };
      const disclosure = node('details', 'journal-last-details');
      const summary=node('summary',null);summary.append(preview);disclosure.append(summary);
      const list = node('ol', 'journal-set-list journal-previous-list');
      previous.forEach((set, index) => {
        const row = node('li', 'journal-set');
        const origin = pointOf(set);
        const source = canReuse ? '' : ` · ${origin?.code ?? '未标点位'}`;
        row.append(node('span', null, `${canReuse?'同条件':''}第 ${index + 1} 组 · ${set.setType==='warmup'?'热身 · ':set.setType==='work'?'正式 · ':''}${setText(set)}${source}`));
        if (canReuse&&!/估计|待确认|待核|重量待补/.test(set.note||'')) row.append(reuse(set, `沿用上次同条件第 ${index + 1} 组`, disclosure));
        list.append(row);
      });
      disclosure.append(node('p','journal-history-meta',dateLabel(previous[0].day)+' · '+previous.length+' 组'),list);
      controls.last.append(disclosure);
    }

