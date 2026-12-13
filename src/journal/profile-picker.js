    function appendOption(select, id, name) {
      const option = node('option', null, name);
      option.value = id;
      select.append(option);
    }

    function ensureSelectedProfile() {
      const profiles = activeProfiles();
      // One account is one person: an active account always shows the person that
      // actually holds its records. Falling back to profiles[0] would select the
      // empty placeholder created at sign-up and hide the account's own history.
      if (accountActive()) {
        const owned = accountOwnedIds();
        // A profile that already holds this account's records always wins, even when
        // its profile row has not arrived yet: the records must stay visible.
        const withHistory = owned.find(id => profileHasHistory(data, id));
        const present = owned.find(id => profiles.some(profile => profile.id === id));
        const next = withHistory ?? present ?? '';
        if (profileId === next) return false;
        profileId = next;
        return true;
      }
      const selected = person();
      if (!selected || (!viewingArchived && !profiles.some(profile => profile.id === profileId))) {
        viewingArchived = false;
        const fallback = profiles[0]?.id ?? '';
        if (fallback === profileId) return false;
        profileId = fallback;
        return true;
      }
      return false;
    }

    function renderOptions() {
      const profiles = activeProfiles();
      if(person())avatar.textContent=Array.from(person().name.trim())[0]||'我';else window.EasyIcons.set(avatar,'plus');
      const personName=person()?.name||'未选择训练人';
      for(const id of ['easy-settings-person-current','easy-settings-person-home']){const target=document.getElementById(id);if(target)target.textContent=personName;}
      avatar.setAttribute('aria-label','当前训练人 '+(person()?.name??'未选择')+'，点击切换训练人');
      if(peopleDialog.open)renderPeopleList();
      const activeIds=new Set(profiles.map(p=>p.id));
      residentIds=residentIds.filter(id=>activeIds.has(id));
      if(!residentIds.length&&profileId&&activeIds.has(profileId))residentIds.push(profileId);
      for(const id of [...recentPeople,...profiles.map(p=>p.id)])if(residentIds.length<2&&activeIds.has(id)&&!residentIds.includes(id))residentIds.push(id);
      if(profileId&&activeIds.has(profileId)&&!residentIds.includes(profileId))residentIds[Math.min(1,residentIds.length)]=profileId;
      const locked = accountActive();
      const signature = JSON.stringify([profileId, viewingArchived, residentIds, profiles.map(p => [p.id,p.name]), locked]);
      if (controls.profile.dataset.signature === signature) return;
      controls.profile.dataset.signature = signature;
      controls.profile.replaceChildren();
      if (!profiles.length) {
        controls.profile.append(node('span', 'journal-history-meta', '请添加训练人'));
      } else if (locked) {
        // The account's own person is shown, never a switch or a manager entry.
        controls.profile.append(node('span','journal-single-person',person()?.name??profiles[0].name));
      } else if (profiles.length === 1 && !viewingArchived) {
        controls.profile.append(node('span','journal-single-person',profiles[0].name));
      } else {
        const resident=profiles.length<=2?profiles:residentIds.map(id=>profiles.find(p=>p.id===id)).filter(Boolean);
        for(const profile of resident){const button=rowButton(profile.name,'profileId',profile.id);button.title=profile.name;button.setAttribute('aria-pressed',String(profile.id===profileId));controls.profile.append(button);}
        if(profiles.length>2||viewingArchived){const more=node('button','journal-quiet','更多');more.type='button';more.setAttribute('aria-haspopup','dialog');more.addEventListener('click',showPeople);controls.profile.append(more);}
      }
    }

    function selectProfile(id) {
      viewingArchived = false;
      profileId = id;
      recentPeople=[id,...recentPeople.filter(x=>x!==id)].slice(0,30);writeConvenience('recent-people',recentPeople);
      try { localStorage.setItem(scoped(profileKey), id); } catch { /* Selection still works in this page. */ }
    }

    function profileHasHistory(source, id) {
      return source.sets.some(entry => entry.profileId === id)
        || source.activities.some(entry => entry.profileId === id)
        || source.sports.some(entry => entry.profileId === id)
        || source.bodyStats.some(entry => entry.profileId === id)
        || source.plans.some(entry => entry.profileId === id)
        || source.correctionBackups.some(entry => entry.profileId === id
          || entry.sets?.some(set => set.profileId === id));
    }

    function renderProfileManager() {
      const list = get('profile-list');
      list.replaceChildren();const inactive=get('inactive-list');inactive.replaceChildren();let inactiveCount=0;
      for (const profile of data.profiles) {
        const legacy = profile.id === self.id;
        const hasHistory = profileHasHistory(data, profile.id);
        if (legacy && !hasHistory) continue;
        const row = node('div', 'journal-profile-row');
        const identity=node('span','ep-person-identity');identity.append(node('span','ep-profile-avatar',legacy?'我':profile.name.slice(0,1)),node('strong',null,legacy?'我（旧记录）':profile.name+(profile.archived?'（已归档）':'')));row.append(identity);
        const actions = node('div', 'journal-actions');
        if (legacy || profile.archived) {
          actions.append(rowButton('查看历史', 'viewProfile', profile.id));
          if (!legacy) actions.append(rowButton('恢复', 'toggleProfile', profile.id));const del=rowButton('删除','deleteProfile',profile.id);del.classList.add('ep-delete-action');actions.append(del);
        } else {
          actions.append(rowButton('编辑', 'renameProfile', profile.id));
          actions.append(rowButton('归档', 'toggleProfile', profile.id));
        }
        if(legacy||profile.archived){row.append(actions);inactive.append(row);inactiveCount++;}else{const menu=node('details','ep-person-actions'),summary=node('summary');summary.append(window.EasyIcons.node('ellipsis'));summary.setAttribute('aria-label','管理 '+profile.name);menu.append(summary,actions);row.append(menu);list.append(row);}
      }
      get('inactive-profiles').hidden=!inactiveCount;
    }

    function changeProfileForm(id = '',show=false) {
      profileEditId = id;
      const profile = data.profiles.find(profile => profile.id === id);
      controls['profile-name'].value = profile?.name ?? '';
      get('profile-template').value = profile ? GymPlans.profileTemplateKey(profile) : 'balanced';window.EasyInteraction.choices(get('profile-template'));window.EasyInteraction.sync(get('profile-template'));controls['profile-form'].hidden=!(show||id);get('add-profile').hidden=show||Boolean(id);
      get('save-profile').textContent = id ? '保存' : '添加';
      get('cancel-profile-rename').hidden = !(show||id);get('cancel-profile-rename').textContent='取消';
    }

    // One selector for every entry point: search, body part, recent use and the
    // equipment a movement belongs to all live in this single list.
    let pickerPart = '';
    const PICKER_PARTS = ['胸', '背', '肩', '腿', '臀', '腹', '臂'];
    const partOf = item => window.GymCatalog?.movements?.[item.name]?.[0] ?? '';
    function renderPickerParts(list) {
      if (pickerPoint) return;
      const available = new Set([...data.movements, ...presets, ...items.filter(item => !item.isStation)].map(partOf).filter(Boolean));
      const offered = PICKER_PARTS.filter(part => available.has(part));
      if (offered.length < 2) return;
      const box = node('div', 'journal-picker-parts');
      box.setAttribute('role', 'group');
      box.setAttribute('aria-label', '按训练部位筛选');
      for (const part of ['', ...offered]) {
        const button = node('button', 'journal-quiet', part || '全部');
        button.type = 'button';
        button.dataset.pickerPart = part;
        button.setAttribute('aria-pressed', String(part === pickerPart));
        box.append(button);
      }
      list.append(box);
    }
    controls['picker-list'].addEventListener('click', event => {
      const button = event.target.closest('button[data-picker-part]');
      if (!button) return;
      pickerPart = button.dataset.pickerPart;
      renderPicker();
    });

    function renderPicker() {
      const query = controls['movement-search'].value.normalize('NFKC').toLowerCase().replace(/\s+/g, '');
      const recentSets = personEntries().slice().reverse().sort((first, second) => second.day.localeCompare(first.day));
      const recentIds = [...new Set(recentSets.map(set => set.movementId))];
      const performed = new Set(recentIds);
      const recent = recentIds.map(movement).filter(Boolean).slice(0, 6);
      const seenIds = new Set();
      const seenNames = new Set();
      const list = controls['picker-list'];
      list.replaceChildren();
      renderPickerParts(list);
      const equipmentMoves = items.filter(item => !item.isStation);
      const legacyStations = items.filter(item => item.isStation && !aliases.has(item.id) && performed.has(item.id));
      const groups = pickerPoint
        ? [['可用动作', linkedMoves.get(pickerPoint.id) ?? []]]
        : query
          ? [['搜索结果', [...recent, ...data.movements, ...presets, ...equipmentMoves, ...legacyStations]]]
          : [
              ['最近', recent],
              ['自定义动作', data.movements],
              ['常用动作', presets],
            ];
      for (const [label, group] of groups) {
        const matches = [];
        for (const item of group) {
          const canonicalId = aliases.get(item.id) ?? item.id;
          const nameKey = item.name.normalize('NFKC').toLowerCase().replace(/\s+/g, '');
          if (seenIds.has(canonicalId) || (nameKey && seenNames.has(nameKey))) continue;
          if (pickerPart && partOf(item) !== pickerPart) continue;
          const searchable = `${item.name}${item.code ?? ''}`.normalize('NFKC').toLowerCase().replace(/\s+/g, '');
          if (!searchable.includes(query)) continue;
          seenIds.add(canonicalId);
          if (nameKey) seenNames.add(nameKey);
          matches.push(item);
        }
        if (!matches.length) continue;
        const section = node('section', 'journal-picker-group');
        if(!query)section.append(node('h3', null, label));
        for (const item of matches) {
          const choice = node('button', 'journal-picker-choice', item.name);
          choice.type = 'button';
          choice.dataset.movementId = item.id;
          if (!pickerPoint) {
            // Internal equipment numbering stays out of the ordinary list.
            let maintenance = false;
            try { maintenance = localStorage.getItem('easy-pro-map-maintenance') === '1'; } catch {}
            const code = maintenance ? (item.code ?? planPointFor(item.id)?.code) : null;
            if (code) choice.append(node('small', null, code));
          }
          section.append(choice);
        }
        list.append(section);
      }
      if (!list.children.length) list.append(node('p', 'journal-empty', pickerPart ? '这个部位没有匹配的动作，换个部位或取消筛选。' : '没找到匹配的动作'));
    }

    function openPicker() {
      if(savingSet||savingSport||pendingCount)return;
      get('picker-heading').textContent = pickerPoint ? `${pickerPoint.name} · 选择动作` : '选择动作';
      controls['movement-search'].value = '';
      pickerPart = '';
      renderPicker();
      controls.picker.showModal();
    }

