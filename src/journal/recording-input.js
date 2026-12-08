    // Explicit equipment rules take precedence; mixed stations can use movement rules.
    // Unknown physical equipment is not guessed from its name or silently reinterpreted.
    const modePreferenceKey=()=>JSON.stringify(['weighing',sourceId,movementId]);
    function fixedWeightMode(){return points.get(sourceId)?.weightMode??movement(movementId)?.mode??null;}
    function configuredWeightMode() {
      const fixed=fixedWeightMode(),saved=sourceId?readConvenience()[modePreferenceKey()]:null;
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

    let valueOriginTimer;
    function showValueOrigin(message = '') {
      controls['value-origin'].textContent = message;
      controls['value-origin'].hidden = !message;clearTimeout(valueOriginTimer);if(message)valueOriginTimer=setTimeout(()=>{controls['value-origin'].hidden=true;},1800);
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
      if (draft) populate(draft, draft.mode, '已恢复未保存的输入');
    }

    function suggestSet(preferredMode) {
      freezeRecordContext();
      const previous=priorSets(),inUse=activeSets().filter(samePoint).at(-1);
      const mode=configuredWeightMode()??preferredMode??inUse?.mode??lastDaySets(previous.filter(samePoint)).at(-1)?.mode??'total';
      controls.mode.value=mode;
      const sameDay=activeSets().filter(comparable),prev=lastDaySets(previous.filter(comparable));
      const sample=sameDay.at(-1)??prev.at(-1);
      const timed = Boolean(movement(movementId)?.timed);
      populate(sample,mode);
      if (!timed) {
        const last=sameDay.findLast(s=>Number.isInteger(s.reps)&&s.reps>=1&&s.reps<=999)?.reps
          ?? (Number.isInteger(sample?.reps)&&sample.reps>=1&&sample.reps<=999 ? sample.reps : 12);
        controls.reps.value=String(last);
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
      const comparableSets = lastDaySets(past.filter(comparable));
      const recentToday=activeSets().filter(comparable).at(-1);
      const previous = comparableSets.length ? comparableSets : lastDaySets(past);
      controls.last.replaceChildren();
      controls.last.hidden = (!previous.length&&!recentToday) || Boolean(selectedSet);
      if (controls.last.hidden) return;
      const canReuse = comparableSets.length > 0;
      // Match suggestSet: today’s comparable last set, then the latest comparable historical set.
      const sample=recentToday??previous.at(-1);
      const origin=pointOf(sample);
      const title=recentToday?'上一组':canReuse?'上次记录':(sourceId?'器材或计重方式不同':'未选择器材');
      const preview=node('div','journal-last-preview');
      const content=node('div','journal-last-line');
      content.append(node('span','journal-last-origin',title),node('strong','journal-last-value',setText(sample)));
      if(!recentToday&&!canReuse)content.append(node('small','journal-last-origin',dateLabel(sample.day)+(origin?' · '+origin.code:'')));
      preview.append(content);
      const reuse = (set, label, disclosure) => {
        const use = node('button', 'journal-quiet', '沿用');
        use.type = 'button';
        use.setAttribute('aria-label', label);
        use.addEventListener('click', () => {
          populate(set);
          rememberDraft('已沿用上次所选组的数值');
          if (disclosure) disclosure.open = false;
          feedback('已填入，可按实际调整。');
        });
        return use;
      };
      if(!previous.length){controls.last.append(preview);return;}
      const disclosure = node('details', 'journal-last-details');
      const summary=node('summary',null);summary.append(preview);disclosure.append(summary);
      const list = node('ol', 'journal-set-list journal-previous-list');
      previous.forEach((set, index) => {
        const row = node('li', 'journal-set');
        const origin = pointOf(set);
        const source = canReuse ? '' : ` · ${origin?.code ?? '未标点位'}`;
        row.append(node('span', null, `第 ${index + 1} 组 · ${setText(set)}${source}`));
        if (canReuse) row.append(reuse(set, `沿用上次第 ${index + 1} 组`, disclosure));
        list.append(row);
      });
      disclosure.append(node('p','journal-history-meta',dateLabel(previous[0].day)+' · '+previous.length+' 组'),list);
      controls.last.append(disclosure);
    }

