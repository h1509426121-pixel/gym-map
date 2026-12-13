    const health = (() => {
      const root = get('health');
      const key = storageReg.health;
      const metrics = [
        ['energy','热量','kcal',10000,.1],['protein','蛋白质','g',1000,.1],
        ['carb','碳水','g',1500,.1],['fat','脂肪','g',1000,.1],
        ['water','饮水','ml',10000,1],['sleep','睡眠','小时',24,0.1],
        ['steps','步数','步',100000,1],['trainingMinutes','力量训练耗时','分钟',600,1],['vegetables','蔬菜','g',5000,1],
        ['fruit','水果','g',5000,1],['fiber','膳食纤维','g',150,0.1]
      ];
      const macros=metrics.slice(0,4);
      const el = id => root.querySelector('#health-' + id)||document.getElementById('health-'+id);
      root.innerHTML = `
        <div class="ep-back-row"><button type="button" class="journal-quiet" id="health-back-data">@@icon:chevron-left:action@@ 返回数据</button></div>
        <div class="health-toolbar" id="health-toolbar">
          <div class="health-toolbar-head"><h2 id="journal-health-title" class="ep-visually-hidden">营养</h2><p class="journal-history-meta" id="health-person" hidden></p><span class="journal-history-meta">记录日期</span><span class="journal-badge" id="health-scope-badge">健康仅本机</span></div>
          <div class="health-date-line"><button type="button" class="journal-quiet" id="health-prev" aria-label="上一天">@@icon:chevron-left:action@@</button><input id="health-day" aria-label="健康记录日期" type="date"><button type="button" class="journal-quiet" id="health-next" aria-label="下一天">@@icon:chevron-right:action@@</button><button type="button" class="journal-quiet" id="health-today">今天</button></div>
          
          
          <p id="health-activity-today" class="journal-history-meta" hidden></p>
          <div class="health-quick-nav" aria-label="身体记录" hidden><button type="button" class="journal-quiet" id="health-quick-body">记身体数据@@icon:chevron-right:detail@@</button></div>
          <p id="health-error" class="ep-visually-hidden" role="status"></p><div id="health-toast" class="health-toast" aria-hidden="true" hidden></div>
          <details id="health-settings"><summary>个人目标</summary>
            <form id="health-profile" class="health-fields">
              <label>身高（cm）<input id="health-height" type="number" min="120" max="230" step="0.1" inputmode="decimal" required></label>
              <label>出生年份<input id="health-birth-year" type="number" min="1900" max="2100" step="1" inputmode="numeric" placeholder="用于估算年龄" required></label>
              <label>性别（代谢公式）<select id="health-sex" required><option value="">请选择</option><option value="m">男</option><option value="f">女</option></select></label>
              <label>参考体重（kg）<input id="health-weight" type="number" min="30" max="250" step="0.1" inputmode="decimal" placeholder="无身体记录时填写"></label>
              <label>体重来源<select id="health-weight-mode"><option value="auto">优先同步身体记录</option><option value="manual">使用手动参考体重</option></select></label>
              <p id="health-weight-source" class="journal-history-meta health-wide"></p>
              <label class="health-wide">日常活动<select id="health-activity"><option value="1.2">久坐、很少运动</option><option value="1.45">久坐工作＋规律健身</option><option value="1.6">日常活动较多＋规律健身</option><option value="1.75">高活动量</option></select></label>
              <label class="health-wide">当前目标<select id="health-goal"><option value="maintain">维持塑形</option><option value="cut">减脂保肌</option><option value="gain">增肌增重</option></select></label>
              <details class="health-wide health-advanced"><summary>高级设置</summary><div class="health-fields">
              <label hidden>步数目标<input id="health-steps-goal" type="number" min="1000" max="30000" step="100" inputmode="numeric" value="4000" required></label>
              <label>热量调整（kcal）<input id="health-offset" type="number" min="-500" max="500" step="50" placeholder="按目标默认"></label><label>脂肪供能比例（%）<input id="health-fat-percent" type="number" min="20" max="35" step="1" value="30" required></label><label>额外饮水（ml）<input id="health-extra-water" type="number" min="0" max="2000" step="50" inputmode="numeric" value="0" required></label>
              </div></details>
              <label class="health-wide health-check"><input id="health-adult" type="checkbox" required>确认适用于一般健康成年人的参考算法</label>
              <button class="journal-primary health-wide" type="submit">保存个人目标</button>
            </form>
            <p id="health-basis" class="journal-history-meta"></p><button type="button" class="journal-quiet" id="health-apply-today" hidden>将今日目标更新为当前设置</button><p class="journal-history-meta">热量为成人模型估算。特殊健康状况、妊娠及哺乳期不适用。</p>
          </details>
        </div>
        <section class="journal-card health-card" id="health-water-card">
          <div class="journal-card-head"><h3>饮水</h3><span class="journal-history-meta" id="health-day-note"></span></div>
          <div class="health-water"><div><div id="health-water-count" class="health-water-count">未记录</div><progress id="health-water-progress" class="health-progress" max="100" value="0" aria-label="基础饮水参考进度" hidden></progress></div><div class="health-water-actions">
            <button type="button" id="health-water-primary" data-water="555" class="journal-quiet">＋555 ml</button><button type="button" id="health-custom-water" data-water="0" class="journal-quiet" hidden></button><button type="button" id="health-undo" class="journal-quiet" hidden>撤销</button></div></div><details class="health-compact-detail" id="health-water-more"><summary>其他容量</summary><div class="health-water-actions health-water-presets"><button type="button" data-water="100" class="journal-quiet">＋100</button><button type="button" data-water="250" class="journal-quiet">＋250</button><button type="button" data-water="500" class="journal-quiet">＋500</button><button type="button" data-water="555" class="journal-quiet">＋555</button></div><form id="health-water-pref" class="health-inline-form"><label for="health-water-capacity">常用杯量（ml）</label><div><input id="health-water-capacity" type="number" min="1" max="2000" step="1" inputmode="numeric" placeholder="例如 350"><button type="submit" class="journal-quiet">保存</button></div></form></details>

        </section>
        <section class="journal-card health-card" id="health-food-card">
          <div class="journal-card-head"><h3>饮食</h3></div>
          <p id="health-reference-note" class="journal-history-meta" hidden>参考值按记录日期显示</p><div id="health-summary" class="health-summary" aria-live="polite"></div>
          <div id="health-meals"></div><button type="button" class="journal-quiet" id="health-undo-meal" disabled hidden >撤销</button>
          
          <details id="health-food-details" class="health-add-food"><summary><span class="ep-text-action">@@icon:plus:detail@@添加食物</span></summary><div id="health-recent-chips" class="health-recent-chips" aria-label="常吃"></div><div id="health-macros-extra" class="health-summary health-secondary-metrics" aria-label="其他营养指标"></div><details class="health-compact-detail" id="health-food-library"><summary>常用食物与组合</summary><div class="health-fields"><button type="button" class="journal-quiet health-wide" id="health-copy-meals" hidden>复用昨日饮食</button><label>最近食物<select id="health-recent"><option value="">选择食物</option></select></label><label>收藏组合<select id="health-favorite"><option value="">选择组合</option></select></label><button type="button" class="journal-quiet" id="health-use-favorite">添加收藏组合</button><button type="button" class="journal-quiet" id="health-save-favorite">收藏当天组合</button></div></details><form id="health-food-form" class="health-fields">
            <label class="health-wide">名称<input id="health-food-name" maxlength="80" placeholder="如牛奶、鸡腿饭" required></label>
            <label>餐次<select id="health-food-meal"><option>早餐</option><option>午餐</option><option>晚餐</option><option>加餐</option></select></label>
            <label>计量单位<select id="health-food-unit"><option value="100g">每100克</option><option value="portion">每份</option><option value="bottle">每瓶</option><option value="scoop">每勺</option></select></label>
            <label><span id="health-food-quantity-label">实际克数</span><input id="health-food-quantity" type="number" min=".1" max="3000" step=".1" value="100" required inputmode="decimal"></label>
            <details id="health-food-nutrition" class="health-wide health-compact-detail" open><summary>营养数据</summary><div class="health-fields"><label class="health-wide">来源<select id="health-food-source"><option value="label">营养标签</option><option value="estimate">手动估算</option></select></label>
            ${macros.map(([id,label,unit,max])=>'<label>基准'+label+'（'+unit+'）<input id="health-food-'+id+'" type="number" min="0" max="'+max+'" step="any" inputmode="decimal"></label>').join('')}</div></details>
            <p id="health-food-preview" class="health-wide health-advice" aria-live="polite"></p>
            <button class="journal-primary" type="submit" id="health-food-save">添加</button><button class="journal-quiet" type="button" id="health-food-reset">清空</button>
          </form></details>
        </section>
        <details class="journal-card health-card" id="health-sleep-card"><summary id="health-sleep-summary">睡眠</summary><form id="health-quick-sleep" class="health-inline-form"><label for="health-sleep-hours">时长（小时）</label><div><input id="health-sleep-hours" type="number" min="0" max="24" step="0.1" inputmode="decimal" placeholder="如 7.5" required><button class="journal-primary" type="submit">保存</button></div></form><details class="health-compact-detail"><summary hidden>按入睡和起床时间计算</summary>
          <form id="health-sleep-form" hidden class="health-fields"><label>入睡<input id="health-bed" type="time" required></label><label>起床<input id="health-wake" type="time" required></label><label>夜间清醒（分钟）<input id="health-awake" type="number" min="0" max="600" step="1" value="0" required></label><button type="submit" class="journal-primary">计算并保存</button></form>
          </details><p class="journal-history-meta" id="health-sleep-details"></p></details>
        <section class="journal-card health-card health-more">
          <details id="health-manual-details"><summary>补记营养</summary><p class="journal-history-meta">这里填写的是当天总量（已包含上面记录的餐食），不是额外补充量；留空的项只累计已记录的餐食。</p><p class="journal-history-meta">餐食只累计热量、蛋白质、碳水、脂肪；饮水、睡眠、步数、力量训练耗时、蔬菜、水果、膳食纤维在这里单独填写。</p><p id="health-manual-meals" class="journal-history-meta"></p><form id="health-log" class="health-fields">
            ${metrics.map(([id,label,unit,max,step]) => (id==='trainingMinutes'?'<label hidden style="display:none">':'<label>')+label+'（'+unit+'）<input id="health-log-'+id+'" type="number" min="0" max="'+max+'" step="'+step+'" inputmode="decimal" placeholder="未记录"><span class="health-field-target" id="health-target-'+id+'"></span></label>').join('')}
            <button class="journal-primary health-wide" type="submit">保存当天记录</button>
          </form>
          
          <button type="button" class="journal-quiet" id="health-delete-day">删除当天健康记录</button></details>
          <details class="health-compact-detail" id="health-review-details"><summary>健康趋势</summary><button type="button" id="health-body-link" class="journal-quiet" hidden>记录身体数据</button><div id="health-review"></div><div id="health-trend"></div><p class="journal-history-meta">体脂秤存在测量误差。缺失不补零；改变热量策略或训练量需要本人确认。</p><p class="journal-history-meta">异常胸痛、头晕、心悸或气短时停止训练并及时就医。</p></details>
          <details class="health-compact-detail" id="health-conflicts" hidden><summary>冲突版本</summary><p class="journal-history-meta">同一天出现两份健康记录时，两版都保留在这里；恢复其中一版不会删除另一版。</p><div id="health-conflict-list"></div></details>
          <details class="health-compact-detail" hidden><summary>最近7天记录</summary><div id="health-history"></div></details>
          <details class="health-compact-detail" id="health-legacy-backup"><summary>旧版健康备份兼容</summary><div class="journal-actions"><button type="button" class="journal-quiet" id="health-reload">重新读取</button><button type="button" class="journal-quiet" id="health-export">导出备份</button><button type="button" class="journal-quiet" id="health-import">导入备份</button><input type="file" id="health-import-file" accept=".json,application/json" hidden></div><p class="journal-history-meta">健康记录暂存本机。换手机或清理浏览器前，请导出备份；导入仅补充缺失日期，不覆盖已有记录。</p></details></section>`;
      const legacyBackup=el('legacy-backup'),backupAdvanced=document.querySelector('#easy-settings-page-backup .easy-advanced-copy .ep-detail-body');if(backupAdvanced)backupAdvanced.append(legacyBackup);
      const healthInsights=get('health-insights');healthInsights.append(el('sleep-card'),el('review-details'));
      el('toolbar').after(el('food-card'),el('water-card'));
      const nutritionSettings=node('details','ep-nutrition-settings');nutritionSettings.id='health-nutrition-settings';nutritionSettings.append(node('summary',null,'营养设置'),el('settings'),el('manual-details'));
      const healthMore=node('div','ep-list ep-health-more');healthMore.append(healthInsights,nutritionSettings);root.append(healthMore);
      let active = '', healthDate = localDate(), state = {}, current = null, storageOk = true, waterUndo = null, lastToday='', mealUndo=null, editingFood=null;
      const waterUndos=new Map(),mealUndos=new Map();let quantityByUnit={},lastFoodUnit='100g';
      let healthDraftKey;
      let draftMaps=null;
      function persistHealthDrafts(){if(!healthDraftKey||healthDraftKey!==scoped(storageReg.healthDrafts)||(accountLocked()&&!provisional()))return;try{localStorage.setItem(healthDraftKey,JSON.stringify(Object.fromEntries(Object.entries(draftMaps).map(([k,v])=>[k,[...v]]))));}catch{window.dispatchEvent(new Event('easy-storage-warning'));}}
      class HealthDraftMap extends Map {
        load(rows){super.clear();if(Array.isArray(rows))for(const row of rows)if(Array.isArray(row)&&typeof row[0]==='string'&&row[1]&&typeof row[1]==='object')super.set(row[0],row[1]);}
        set(k,v){super.set(k,v);persistHealthDrafts();return this;}
        delete(k){const changed=super.delete(k);if(changed)persistHealthDrafts();return changed;}
      }
      const manualDrafts=new HealthDraftMap(),foodDrafts=new HealthDraftMap(),profileDrafts=new HealthDraftMap(),sleepDrafts=new HealthDraftMap();
      draftMaps={manual:manualDrafts,food:foodDrafts,profile:profileDrafts,sleep:sleepDrafts};
      function loadDraftScope(){
        const draftKey=accountLocked()&&!provisional()?null:scoped(storageReg.healthDrafts);
        if(draftKey===healthDraftKey)return;
        healthDraftKey=draftKey;
        let saved={};
        try{if(draftKey)saved=JSON.parse(localStorage.getItem(draftKey)||'{}')??{};}catch{}
        for(const [kind,drafts] of Object.entries(draftMaps))drafts.load(saved[kind]);
        active='';state={};waterUndos.clear();mealUndos.clear();waterUndo=null;mealUndo=null;
      }
      loadDraftScope();
      const captureFields=form=>Array.from(form.querySelectorAll('input,select,textarea')).filter(x=>x.id).map(x=>[x.id,x.type==='checkbox'?x.checked:x.value]);
      const restoreFields=fields=>{if(!Array.isArray(fields))return;for(const row of fields){if(!Array.isArray(row)||typeof row[0]!=='string'||!row[0].startsWith('health-'))continue;const [id,v]=row,x=document.getElementById(id);if(x?.matches('#health-profile input,#health-profile select,#health-sleep-form input')){if(x.type==='checkbox')x.checked=Boolean(v);else x.value=String(v);}}};
      for(const ev of ['input','change']){el('profile').addEventListener(ev,()=>{if(active)profileDrafts.set(active,captureFields(el('profile')));});el('sleep-form').addEventListener(ev,()=>{if(active&&healthDate)sleepDrafts.set(manualKey(),captureFields(el('sleep-form')));});}
      const manualKey=()=>JSON.stringify([active,healthDate]);
      function rememberManual(id){if(!active||!healthDate)return;const draft=manualDrafts.get(manualKey())||{};draft[id]=el('log-'+id).value;manualDrafts.set(manualKey(),draft);}
      function forgetManual(id){const k=manualKey(),draft=manualDrafts.get(k);if(!draft)return;const next={...draft};delete next[id];if(!Object.keys(next).length)manualDrafts.delete(k);else manualDrafts.set(k,next);}
      const safe = n => typeof n === 'number' && Number.isFinite(n);
      const fmt = n => safe(n)?Math.round(n*10)/10 + '':'—';
      function load() {
        try {
          if(accountActive()){
            const projected=Object.create(null);
            for(const [id,row] of Object.entries(data._manualHealth??{})){
              if(!manualHealthRecord(id,row?.payload))throw Error();
              const {profileId,part,day,value}=row.payload;
              const entry=projected[profileId]??={profile:null,library:null,records:{}};
              if(part==='day'){if(value!==null)entry.records[day]=value;}
              else entry[part]=value;
            }
            storageOk=true;
            return projected;
          }
          const raw=localStorage.getItem(key),parsed=raw?JSON.parse(raw):{};
          if(!parsed||Array.isArray(parsed)||typeof parsed!=='object')throw Error();
          for(let i=0;i<localStorage.length;i++){
            const k=localStorage.key(i);if(!k?.startsWith(key+':'))continue;
            const [kind,encoded,date]=k.slice(key.length+1).split(':'),id=decodeURIComponent(encoded||'');
            if(!id||!['profile','day','library'].includes(kind))continue;
            const v=JSON.parse(localStorage.getItem(k));
            if(!Object.prototype.hasOwnProperty.call(parsed,id))Object.defineProperty(parsed,id,{value:{profile:null,records:{}},enumerable:true,writable:true,configurable:true});
            const entry=parsed[id];entry.records??={};
            if(kind==='profile')entry.profile=v;
            else if(kind==='library')entry.library=v;
            else if(/^\d{4}-\d{2}-\d{2}$/.test(date||'')){if(v===null)delete entry.records[date];else entry.records[date]=v;}
          }
          storageOk=true;return parsed;
        }
        catch { storageOk = false; return {}; }
      }
      let toastTimer;
      function message(s,error=false){
        el('error').textContent=s;el('error').dataset.state=error?'error':'success';
        const dataFeedback=el('data-feedback');dataFeedback.textContent=pane==='history'?s:'';
        const toast=el('toast');clearTimeout(toastTimer);toast.textContent=s;toast.hidden=!s||pane!=='health';toast.dataset.state=error?'error':'success';
        if(s&&pane==='health')toastTimer=setTimeout(()=>{toast.hidden=true;},error?7000:2500);
      }
      async function savePart(kind,expected,value,date){
        if(!storageOk||!active||person()?.id!==active||!canRecord()){message('当前无法保存，请重新读取档案。',true);return false;}
        if(accountActive()){
          const actor=active,selectedDay=healthDate,started=window.EasyAccountScope.epoch,ops=[];
          const itemId=manualHealthId(actor,kind,date);
          const revision=data._manualHealth?.[itemId]?.seq??0;
          const key=manualKey();
          const draftSignature=()=>JSON.stringify([profileDrafts.get(actor),manualDrafts.get(key),foodDrafts.get(key),sleepDrafts.get(key)]);
          const submittedDraft=draftSignature();
          const sameContext=()=>!window.EasyAccountScope.stale(started)&&person()?.id===actor&&active===actor&&canRecord()&&
            (kind!=='day'||healthDate===selectedDay);
          const saved=await persist(next=>{
            if(!sameContext())throw new JournalError('训练人或日期已变化，请核对后重试。');
            const row=next._manualHealth?.[itemId];
            if((row?.seq??0)!==revision||JSON.stringify(row?.payload?.value??null)!==JSON.stringify(expected??null))
              throw new JournalError('这项记录已在另一页面修改，请先重新读取。');
            writeManualHealth(next,actor,kind,date,value,ops);
          },el('error'),()=>ops);
          if(!saved){
            if(sameContext())message(el('error').textContent,true);
            return false;
          }
          if(!sameContext())return false;
          state=load();
          if(draftSignature()!==submittedDraft){message('已保存先前内容，新输入仍为草稿。');return false;}
          return storageOk;
        }
        try{
          const latest=load();if(!storageOk)throw Error();
          const existing=kind==='profile'?latest[active]?.profile:kind==='library'?latest[active]?.library:(latest[active]?.records||{})[date];
          if(JSON.stringify(existing??null)!==JSON.stringify(expected??null)){message('这项记录已在另一页面修改，请先重新读取。',true);return false;}
          const itemKey=key+':'+kind+':'+encodeURIComponent(active)+(kind==='day'?':'+date:'');
          localStorage.setItem(itemKey,JSON.stringify(value??null));state=load();return storageOk;
        }catch{message('保存失败，请检查浏览器存储空间。',true);return false;}
      }
      function profile() { return state[active]?.profile || null; }
      function records() { return state[active]?.records || {}; }
      const dayRow=()=>records()[healthDate]||null, meals=()=>Array.isArray(dayRow()?.meals)?dayRow().meals:[], library=()=>state[active]?.library||null;
      function weightInfo(p) {
        if (!p) return {value:null,label:'请先完成个人目标设置'};
        const rows = data.bodyStats.filter(b=>b.profileId===active && safe(b.weight)&&b.weight>=30&&b.weight<=250&&b.day<=localDate()).sort((a,b)=>b.day.localeCompare(a.day));
        if(p.weightMode!=='manual' && rows.length){const today=new Date(localDate()+'T12:00:00');today.setDate(today.getDate()-6);const recent=rows.filter(b=>b.day>=localDate(today));if(new Set(recent.map(b=>b.day)).size>=7){return {value:recent.reduce((a,b)=>a+b.weight,0)/recent.length,label:'近7日体重平均值'};}return {value:rows[0].weight,label:'身体记录 · '+rows[0].day};}
        return {value:safe(p.weight)?p.weight:null,label:'手动参考体重'};
      }
      function calculate(p,w) {
        if(!p || !p.adult || !safe(w)||w<30||w>250||!safe(p.height)||p.height<120||p.height>230||!['m','f'].includes(p.sex)||![1.2,1.45,1.6,1.75].includes(p.activity)||!['maintain','cut','gain'].includes(p.goal))return null;
        const age=Number(localDate().slice(0,4))-p.birthYear;
        if(!Number.isInteger(p.birthYear)||age<18||age>100)return null;
        const bmr=10*w+6.25*p.height-5*age+(p.sex==='m'?5:-161);
        const offset=safe(p.energyOffset)&&p.energyOffset>=-500&&p.energyOffset<=500?p.energyOffset:({maintain:0,cut:-200,gain:150}[p.goal]);
        const ratio=safe(p.fatPercent)&&p.fatPercent>=20&&p.fatPercent<=35?p.fatPercent/100:.30;
        const energy=Math.round((bmr*p.activity+offset)/50)*50;
        const protein=Math.round(w*1.8),fat=Math.round(energy*ratio/9),carb=Math.round((energy-4*protein-9*fat)/4);
        if(energy<1200||carb<0)return null;
        return {modelVersion:3,ageEstimate:age,energy,protein,carb,fat,bmi:Math.round(w/(p.height/100)**2*10)/10,maintenance:Math.round(bmr*p.activity),bmr:Math.round(bmr),water:(p.sex==='m'?1700:1500)+(p.extraWater||0),sleep:8,steps:p.steps||4000,vegetables:400,fruit:250,fiber:28,w:Math.round(w*10)/10,proteinLow:Math.round(w*1.6),proteinHigh:Math.round(w*2)};
      }
      function fillSettings() {
        // Never infer private measurements or sex from a person's name.
        const p=profile()||{};
        el('birth-year').max=String(Number(localDate().slice(0,4))-18);
        el('birth-year').min=String(Number(localDate().slice(0,4))-100);
        for(const [id,val] of Object.entries({height:p.height??'', 'birth-year':p.birthYear??'',sex:p.sex??'',weight:p.weight??'','weight-mode':p.weightMode||'auto',activity:p.activity||1.45,goal:p.goal||'maintain','steps-goal':p.steps||4000,'extra-water':p.extraWater??0,offset:p.energyOffset??'','fat-percent':p.fatPercent??30})) el(id).value=String(val);
        el('adult').checked=!!p.adult;
        el('settings').open=false;
      }
      function shiftDate(d,n){const t=new Date(d+'T12:00:00');t.setDate(t.getDate()+n);return localDate(t);}
      function rangeFor(id,t){if(!t)return null;if(id==='protein')return [t.proteinLow,t.proteinHigh];if(id==='sleep')return [7,9];if(['energy','carb','fat'].includes(id))return [Math.round(t[id]*.9),Math.round(t[id]*1.1)];if(id==='vegetables')return [300,500];if(id==='fruit')return [200,350];if(id==='fiber')return [25,30];return safe(t[id])?[t[id],t[id]]:null;}
      let metricSignature='',reviewSignature='',mealRenderSignature='';
      function renderTargets(){
        const info=weightInfo(profile());current=calculate(profile(),info.value);
        const todayRow=records()[localDate()];el('apply-today').hidden=!(current&&todayRow&&JSON.stringify(todayRow.target??null)!==JSON.stringify(current));
        el('weight-source').textContent=info.value==null?'请先填写参考体重或记录身体数据。':info.label+' · '+fmt(info.value)+' kg';
        el('basis').textContent=current?'当前依据：BMI '+fmt(current.bmi)+' · 基础代谢约 '+current.bmr+' kcal · 维持约 '+current.maintenance+' kcal · 目标 '+current.energy+' kcal。按出生年份估算年龄 '+current.ageEstimate+' 岁（生日误差最多1岁）及活动系数。':'可直接记录；按需填写出生年份等资料，计算个人参考目标。';
        const saved=records()[healthDate],target=saved?.target??(healthDate===localDate()?current:null),v=saved?.values||{},summary=el('summary'),extra=el('macros-extra');
        const projection=GymRecordCore.mealProjection(meals()),signature=JSON.stringify([active,healthDate,target,v,projection,saved?.nutritionOverride]);
        if(metricSignature!==signature){
        metricSignature=signature;const focusMetric=summary.contains(document.activeElement)?document.activeElement.dataset.metric:null;summary.replaceChildren();extra.replaceChildren();
        el('reference-note').hidden=!metrics.slice(0,6).some(([id])=>rangeFor(id,target)?.every(safe));
        for(const [id,label,unit] of metrics.slice(0,6)){
          const value=v[id],r=rangeFor(id,target),item=node('button','health-metric health-metric-action');
          item.type='button';item.dataset.healthJump=id==='water'?'water-card':id==='sleep'?'sleep-card':'food-card';
          item.dataset.metric=id;item.dataset.empty=String(!safe(value));
          item.append(node('span','journal-history-meta',label));const valueLine=node('span','ep-metric-value');valueLine.append(node('strong','health-number',safe(value)?fmt(value):'—'));if(safe(value))valueLine.append(node('small','journal-history-meta',unit==='ml'?'mL':unit));item.append(valueLine);if(projection[id]?.missing){const note=safe(saved?.nutritionOverride?.[id])?'手动总量 · 有未填餐食':projection[id].known>0?'已知 '+fmt(projection[id].known)+' '+unit+' · 未完整':'部分餐食未填';item.append(node('small','journal-history-meta',note));}
          if(r&&r.every(safe)){item.append(node('small','journal-history-meta',(r[0]===r[1]?fmt(r[0]):fmt(r[0])+'–'+fmt(r[1]))+' '+(unit==='ml'?'mL':unit)));
          }if(!['water','sleep'].includes(id)){const goal=target?.[id];if(safe(goal)&&goal>0&&safe(value)){const bar=node('progress','health-macro-progress');bar.max=goal;bar.value=Math.min(value,goal);bar.setAttribute('aria-label',label+'参考目标进度');item.append(bar);}summary.append(item);}
          extra.hidden=true;
        }
        if(focusMetric)summary.querySelector('[data-metric="'+focusMetric+'"]')?.focus({preventScroll:true});
        }
        for(const [id,,unit] of metrics){const r=rangeFor(id,target);el('target-'+id).textContent=r&&r.every(safe)?'参考 '+(r[0]===r[1]?fmt(r[0]):fmt(r[0])+'–'+fmt(r[1]))+' '+unit:'';}
        // 「补记营养」填的是当天总量：把已记录的餐食合计写在表单上方，避免重复记账或误以为总量被覆盖。
        const mealLine=el('manual-meals');
        if(mealLine){
          const list=meals(),projection=GymRecordCore.mealProjection(list);
          const parts=macros.map(([id,label,unit])=>projection[id]?.known>0?label+' '+fmt(projection[id].known)+' '+unit:null).filter(Boolean);
          mealLine.textContent=list.length?('已记录餐食合计：'+parts.join(' · ')+'。这里填的总量不能低于它。'):'还没有记录餐食。';
        }
        const d=healthDate||localDate(),plan=GymPlans.resolveDayPlan(planProfile(active),customDaysFor(active),d),sets=data.sets.filter(x=>x.profileId===active&&x.day===d),sports=data.sports.filter(x=>x.profileId===active&&x.day===d);
        el('activity-today').hidden=true;el('activity-today').textContent=(d===localDate()?'今日计划：':'按当前周计划参考：')+plan.title+' · '+(sets.length?'已登记 '+sets.length+' 组':'还没登记训练')+' · '+(safe(v.steps)?fmt(v.steps)+' 步':'步数没记')+(sports.length?' · '+sports.map(x=>x.sportName).join('、'):'');
        const pg=el('water-progress');pg.hidden=!target||!safe(v.water);pg.max=target?.water||100;pg.value=Math.min(v.water||0,pg.max);
        el('next').disabled=d>=localDate();el('data-date').max=localDate();el('data-date').value=d;
        renderReview();
      }
      function renderReview(){
        const box=el('review'),today=localDate(),days=Array.from({length:14},(_,i)=>shiftDate(today,-i)),recent=days.map(d=>records()[d]?.values||{}),start28=shiftDate(today,-27);
        // Device readings of the authorized account and trainee are shown as
        // their own points; the day is the date of the stored timestamp.
        const deviceWeights=new Map();
        for(const row of (globalThis.GymJournal?.deviceBodyRecords?.()??[])){
          const day=String(row.measuredAt??'').slice(0,10);
          if(GymRecordCore.validDate(day)&&safe(row.weight)&&!deviceWeights.has(day))deviceWeights.set(day,row.weight);
        }
        const signature=JSON.stringify([active,today,recent,profile()?.goal,data.bodyStats.filter(x=>x.profileId===active&&x.day>=start28&&x.day<=today),data.sports.filter(x=>x.profileId===active&&x.day>=days.at(-1)&&x.day<=today),data.sets.filter(x=>x.profileId===active&&x.day>=days.at(-1)&&x.day<=today),[...deviceWeights]]);
        if(signature===reviewSignature)return;reviewSignature=signature;box.replaceChildren();
        const average=id=>{const v=recent.map(r=>r[id]).filter(safe);return {n:v.length,mean:v.length?v.reduce((s,x)=>s+x,0)/v.length:null};};
        for(const [id,label,unit] of [['sleep','睡眠均值','小时'],['energy','登记热量均值','kcal'],['protein','登记蛋白均值','g'],['steps','步数均值','步']]){const z=average(id);box.append(node('p','health-review-line',label+' · '+(z.n?fmt(z.mean)+' '+unit:'—')+'（'+z.n+'/14 天）'));}
        const all=data.bodyStats.filter(x=>x.profileId===active&&x.day<=localDate()).sort((a,b)=>a.day.localeCompare(b.day));
        const weightMap=new Map(all.filter(x=>safe(x.weight)).map(x=>[x.day,x.weight]));
        const window=Array.from({length:28},(_,i)=>{const d=shiftDate(localDate(),i-27);return {day:d,value:weightMap.get(d)??null,device:deviceWeights.get(d)??null};});
        const reviewStart=shiftDate(localDate(),-13),split=shiftDate(localDate(),-6);
        const waist=all.filter(x=>x.day>=reviewStart&&safe(x.waist));
        const waistOld=waist.filter(x=>x.day<split),waistNew=waist.filter(x=>x.day>=split);
        const waistDelta=waistOld.length&&waistNew.length?waistNew.at(-1).waist-waistOld.at(-1).waist:null;
        box.append(node('p','health-review-line','两周腰围对比 · '+(safe(waistDelta)?(waistDelta>=0?'+':'')+fmt(waistDelta)+' cm（各周最近实测）':'数据不足')));
        const comparable=new Map();
        for(const s of data.sets){
          if(s.profileId!==active||s.day<reviewStart||s.day>localDate()||!GymRecordCore.growthEligible(s)||s.mode==='assisted')continue;
          const k=JSON.stringify([GymRecordCore.growthKey(s,canonicalExercise),s.reps]);
          const g=comparable.get(k)||{name:s.movementName||s.movementId,old:null,recent:null};
          const period=s.day<split?'old':'recent';
          if(g[period]===null||s.weight>g[period])g[period]=s.weight;
          comparable.set(k,g);
        }
        const paired=[...comparable.values()].filter(g=>g.old!==null&&g.recent!==null),up=paired.filter(g=>g.recent>g.old).length,down=paired.filter(g=>g.recent<g.old).length;
        box.append(node('p','health-review-line','可比较力量表现 · '+(paired.length?paired.length+' 个同器械/次数组合，提高 '+up+'、持平 '+(paired.length-up-down)+'、下降 '+down:'数据不足')));
        // Facts only. This product never generates training or diet advice from logged data.
        const trend=el('trend');trend.replaceChildren(node('h4',null,'体重 · 近28天（kg）'));
        const v=window.map(x=>x.value).filter(safe),deviceShown=window.some(x=>safe(x.device));
        if(v.length<2&&!deviceShown)trend.append(node('p','journal-history-meta',v.length?'再记录一次，即可查看趋势。':'记录实测体重后查看趋势。'));
        else{
          const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');svg.setAttribute('role','img');svg.setAttribute('aria-label',deviceShown?'近28日手动与设备体重及手动连续7日移动均值':'近28日实测体重及连续7日移动均值');svg.classList.add('health-chart');
          const shown=window.flatMap(x=>[x.value,x.device]).filter(safe),lo=Math.min(...shown)-.3,hi=Math.max(...shown)+.3;
          trend.append(svg,node('p','journal-history-meta',deviceShown?'灰点：手动实测；空心点：设备；蓝绿色线：手动连续7日均值；缺失不连线。设备值只作对照，不参与目标计算。':'灰点：实测；蓝绿色线：连续7日均值；缺失不连线。'));
          epObserveChart(svg,()=>{
            const {width,axis}=epChartMetrics(svg),height=Math.max(116,Math.ceil(axis*9)),left=Math.min(width*.44,Math.max(axis*4,42)),right=width-8,top=axis+4,bottom=height-axis*2.1;
            svg.setAttribute('viewBox','0 0 '+width+' '+height);svg.setAttribute('width',String(width));svg.setAttribute('height',String(height));svg.replaceChildren();
            const x=i=>left+i*(right-left)/27,y=w=>bottom-(w-lo)*(bottom-top)/(hi-lo);
            const add=(tag,attr)=>{const e=document.createElementNS(ns,tag);for(const [k,z] of Object.entries(attr))e.setAttribute(k,String(z));svg.append(e);return e;};
            for(const w of [lo,hi]){add('line',{x1:left,y1:y(w),x2:right,y2:y(w),stroke:'var(--line)'});add('text',{x:left-6,y:y(w)+axis*.32,fill:'var(--muted)','text-anchor':'end'}).textContent=fmt(w);}
            let prev=null;for(let i=0;i<28;i++){if(safe(window[i].value))add('circle',{cx:x(i),cy:y(window[i].value),r:2.4,fill:'var(--muted)'});if(safe(window[i].device))add('circle',{cx:x(i),cy:y(window[i].device),r:2.4,fill:'none',stroke:'var(--muted)','stroke-width':1.2});const w=window.slice(i-6,i+1).map(q=>q.value);if(i<6||w.length!==7||!w.every(safe)){prev=null;continue;}const p={x:x(i),y:y(w.reduce((s,z)=>s+z,0)/7)};if(prev)add('line',{x1:prev.x,y1:prev.y,x2:p.x,y2:p.y,stroke:'var(--accent)','stroke-width':2});add('circle',{cx:p.x,cy:p.y,r:2,fill:'var(--accent)'});prev=p;}
            add('text',{x:0,y:height-axis*.35,fill:'var(--muted)'}).textContent=window[0].day.slice(5);add('text',{x:right,y:height-axis*.35,'text-anchor':'end',fill:'var(--muted)'}).textContent=window[27].day.slice(5);
          });
        }
        for(const [id,label,unit] of [['bodyFat','体脂率','%'],['skeletalMuscle','骨骼肌量','kg'],['waist','腰围','cm']]){const values=all.filter(x=>x.day>=window[0].day&&safe(x[id]));trend.append(node('p','health-review-line',label+' · '+(values.length?fmt(values.at(-1)[id])+unit+'（'+values.at(-1).day+'）'+(values.length>1?'；首末差 '+fmt(values.at(-1)[id]-values[0][id])+unit:''):'未记录')));}
      }
      const waterPrefKey=()=>JSON.stringify(['water-capacity',active]);
      function renderWaterPref(){const amount=readConvenience()[waterPrefKey()],button=el('custom-water'),primary=el('water-primary');const valid=Number.isInteger(amount)&&amount>=1&&amount<=2000,capacity=valid?amount:555,showCustom=valid&&![100,250,500,555].includes(amount);button.hidden=!showCustom;button.dataset.water=showCustom?String(capacity):'0';button.textContent=showCustom?'＋'+capacity+' mL':'';primary.hidden=showCustom;primary.dataset.water=showCustom?'0':String(capacity);primary.textContent='＋'+capacity+' mL';for(const b of el('water-more').querySelectorAll('button[data-water]'))b.hidden=Number(b.dataset.water)===capacity;el('water-capacity').value=valid?String(amount):'';}
      el('water-pref').addEventListener('submit',e=>{e.preventDefault();if(!active||person()?.id!==active||!canRecord())return;const field=el('water-capacity'),amount=field.value===''?null:field.valueAsNumber;if(amount!==null&&(!Number.isInteger(amount)||amount<1||amount>2000))return;if(writeConvenience(waterPrefKey(),amount)){renderWaterPref();message('容量已保存（未记饮水）');}else message('容量设置未保存。',true);});
      function updateWater() { const raw=el('log-water').value,saved=dayRow()?.values?.water;el('water-count').textContent=raw===''?'未记录':window.EasyPresentation.quantity(Number(raw),'mL')+(safe(saved)&&Number(raw)===saved?'':' · 未保存');el('water-count').dataset.empty=String(raw==='');el('undo').disabled=!waterUndo;el('undo').hidden=!waterUndo; }
      function loadDay() {const row=records()[healthDate]?.values||{};for(const [id] of metrics)el('log-'+id).value=safe(row[id])?String(row[id]):'';const draft=manualDrafts.get(manualKey());if(draft){for(const [id,value] of Object.entries(draft))el('log-'+id).value=value;el('manual-details').open=true;el('nutrition-settings').open=true;}waterUndo=waterUndos.get(manualKey())||null;mealUndo=mealUndos.get(manualKey())||null;el('sleep-hours').value=el('log-sleep').value;resetFood(false);restoreFood();const sd=dayRow()?.sleepDetails;el('bed').value=sd?.bed||'';el('wake').value=sd?.wake||'';el('awake').value=sd?.awake??0;restoreFields(sleepDrafts.get(manualKey()));renderMeals();renderSleep();el('day-note').textContent=healthDate===localDate()?'':healthDate+' · 历史补录';renderWaterPref();updateWater();renderTargets();}
      function history() {
        const target=el('history');target.replaceChildren();
        const start=new Date(localDate()+'T12:00:00');start.setDate(start.getDate()-6);
        const dates=Array.from({length:7},(_,i)=>shiftDate(localDate(),-i));
        for(const d of dates){const row=records()[d]?.values||{};const b=node('button','journal-quiet health-history-row');b.type='button';b.append(node('strong',null,d),node('span','journal-history-meta',[safe(row.energy)?row.energy+' kcal':'',safe(row.protein)?row.protein+'g 蛋白':'',safe(row.water)?row.water+'ml 水':'',safe(row.sleep)?row.sleep+'h 睡眠':''].filter(Boolean).join(' · ')||(Object.keys(row).length?'已记其他指标':'未记录')));b.addEventListener('click',()=>chooseHealthDate(d));target.append(b);}
      }
      // A day edited on two devices keeps both versions here after the conflict
      // is handled, so either one can still be read and written back.
      let conflictSignature='';
      const healthVersionText=payload=>{
        const saved=payload?.value?.values||{};
        const parts=metrics.filter(([id])=>safe(saved[id])).map(([id,label,unit])=>label+' '+saved[id]+' '+unit);
        const count=Array.isArray(payload?.value?.meals)?payload.value.meals.length:0;
        return (parts.join(' · ')||'无数值')+(count?' · 餐食 '+count+' 条':'');
      };
      async function renderConflictVersions(){
        const host=el('conflicts'),box=el('conflict-list');
        if(!host||!box)return;
        const api=window.EasySyncConflicts;
        if(!api||!accountActive()||!active){host.hidden=true;box.replaceChildren();conflictSignature='';return;}
        const prefix='manual:day:'+active+':';
        let summaries=[];
        try{summaries=(await api.list()).filter(item=>item.kind==='health'&&String(item.item_id).startsWith(prefix));}catch{host.hidden=true;return;}
        host.hidden=!summaries.length;
        const signature=JSON.stringify([active,summaries.map(item=>[item.id,item.status,item.updated_at,item.archived??false])]);
        if(signature===conflictSignature)return;
        conflictSignature=signature;
        box.replaceChildren();
        for(const summary of summaries){
          let detail;try{detail=await api.get(summary.id);}catch{continue;}
          const day=String(summary.item_id).slice(prefix.length);
          const row=node('div','health-conflict-row');
          row.append(node('p','health-review-line',day+' · '+(summary.status==='open'?'待处理':'已处理')));
          for(const [side,label] of [['local','本机版本'],['server','云端版本']]){
            const snap=detail[side];
            if(!snap?.available)continue;
            row.append(node('p','journal-history-meta',label+'：'+(snap.deleted?'已删除':healthVersionText(snap.payload))));
            if(summary.status!=='open'&&!snap.deleted&&snap.payload?.part==='day'&&snap.payload.value&&typeof snap.payload.value==='object'){
              const button=node('button','journal-quiet','恢复为本天记录');button.type='button';button.dataset.conflictRestore=side;
              button.addEventListener('click',()=>{void restoreConflictVersion(day,snap.payload.value);});
              row.append(button);
            }
          }
          if(summary.status==='open')row.append(node('p','journal-history-meta','请先在设置 › 同步 里处理这条冲突。'));
          box.append(row);
        }
      }
      // The chosen version is written back as a new revision of that day. The
      // decided versions stay in the conflict record, so the other side is still
      // readable afterwards.
      async function restoreConflictVersion(day,value){
        if(!active||!canRecord())return;
        if(!await window.EasyInteraction.confirm('用这一版作为 '+day+' 的记录？另一版仍保留在冲突版本里。'))return;
        const actor=active,epoch=window.EasyAccountScope?.epoch;
        if(window.EasyAccountScope?.stale(epoch)||active!==actor)return;
        if(await savePart('day',records()[day]??null,value,day)){conflictSignature='';loadDay();history();await renderConflictVersions();message('已恢复为 '+day+' 的记录。');}
      }
      window.addEventListener('easy-sync-conflict',()=>{void renderConflictVersions();});
      function render({resetDate=false}={}) {
        loadDraftScope();
        // The badge must tell the truth about where the records live: an account syncs them.
        const scopeBadge=el('scope-badge');if(scopeBadge)scopeBadge.textContent=accountActive()?'健康随账户同步':'健康仅本机';
        const available=Boolean(person()&&canRecord());healthInsights.hidden=!available;if(pane!=='health'){el('toast').hidden=true;clearTimeout(toastTimer);}
        if(!available){root.hidden=true;void renderConflictVersions();return;}
        root.hidden=pane!=='health';
        const id=person().id;
        if(id!==active){if(active)healthViews.set(active,healthDate);active=id;healthDate=localDate();state=load();lastToday=localDate();el('day').max=localDate();el('day').value=healthDate;el('person').textContent=person().name;fillSettings();restoreFields(profileDrafts.get(active));if(profileDrafts.has(active)){el('nutrition-settings').open=true;el('settings').open=true;}loadDay();history();if(!storageOk)message('本地记录无法读取，已暂停写入。',true);else message('');}
        else {
          el('day').max=localDate();el('person').textContent=person().name;
          const previous=state[active];
          if(accountActive())state=load();
          const changed=JSON.stringify(previous??null)!==JSON.stringify(state[active]??null);
          if((resetDate&&healthDate!==localDate())||(healthDate===lastToday&&lastToday!==localDate())){healthDate=localDate();el('day').value=healthDate;loadDay();history();}
          else if(changed){fillSettings();restoreFields(profileDrafts.get(active));loadDay();history();}
          lastToday=localDate();renderTargets();
        }
        void renderConflictVersions();
      }
      el('profile').addEventListener('submit',async e=>{
        e.preventDefault();if(!active||!canRecord()||!storageOk)return;
        const p={height:el('height').valueAsNumber,birthYear:el('birth-year').valueAsNumber,sex:el('sex').value,weight:el('weight').value===''?null:el('weight').valueAsNumber,weightMode:el('weight-mode').value,activity:Number(el('activity').value),goal:el('goal').value,steps:el('steps-goal').valueAsNumber,extraWater:el('extra-water').valueAsNumber,energyOffset:el('offset').value===''?null:el('offset').valueAsNumber,fatPercent:el('fat-percent').valueAsNumber,adult:el('adult').checked};
        if(!calculate(p,weightInfo(p).value)){message('请补齐有效身体参数；当前组合不适用时请调整目标。',true);return;}
        if(!await savePart('profile',profile(),p))return;profileDrafts.delete(active);renderTargets();const existing=records()[localDate()];el('settings').open=!!existing;message(existing?'个人目标已保存；今日原目标仍保留，可选择更新今日目标。':'个人目标已保存。');
      });
      el('apply-today').addEventListener('click',async()=>{const actor=active,date=localDate(),old=records()[date],target=current;if(!old||!target||!await window.EasyInteraction.confirm('更新今天的目标？实际记录不变，之前日期不受影响。'))return;if(active!==actor||localDate()!==date||JSON.stringify(records()[date])!==JSON.stringify(old)||JSON.stringify(current)!==JSON.stringify(target))return;if(await savePart('day',old,{...old,target},date)){renderTargets();history();message('今日参考目标已更新。');}});
      async function persistValues(values,extras={}){
        if(!active||!canRecord()||!storageOk)return false;
        const old=dayRow(), next={...old,...extras,values,target:old?.target??(healthDate===localDate()?current:null)};if((old?.values?.water??null)!==(values.water??null))next.waterRevision=newId();
        if(!await savePart('day',old,Object.keys(values).length||next.meals?.length?next:null,healthDate))return false;
        history();renderTargets();renderSleep();return true;
      }
      el('log').addEventListener('submit',async e=>{e.preventDefault();const values={};for(const [id] of metrics){const input=el('log-'+id);if(input.value!==''&&safe(input.valueAsNumber))values[id]=input.valueAsNumber;}
        let nutrition;try{nutrition=GymRecordCore.manualNutrition(dayRow(),values);}catch(error){message(error.message,true);return;}
        const details=values.sleep===dayRow()?.values?.sleep?dayRow()?.sleepDetails:null;
        if(await persistValues(values,{...nutrition,sleepDetails:details})){manualDrafts.delete(manualKey());waterUndo=null;waterUndos.delete(manualKey());mealUndo=null;mealUndos.delete(manualKey());for(const [id] of macros)el('log-'+id).value=safe(values[id])?values[id]:'';el('sleep-hours').value=el('log-sleep').value;updateWater();renderMeals();message((healthDate===localDate()?'':healthDate+' ')+'健康记录已保存');}
      });
      root.querySelectorAll('[data-water]').forEach(b=>b.addEventListener('click',async()=>{if(b.hidden)return;const field=el('log-water'),prev=field.value,prior=records()[healthDate]?.values||{};if(prev!==String(prior.water??'')&&!(safe(prior.water)&&field.valueAsNumber===prior.water)){message('请先处理未保存的饮水补录。',true);return;}const base=prior.water??0;if(!safe(base)||base<0||base+Number(b.dataset.water)>10000){message('请检查饮水记录。',true);return;}const next=base+Number(b.dataset.water);if(await persistValues({...prior,water:next})){forgetManual('water');waterUndo={previous:prior.water??null,field:prev,expected:next,revision:dayRow()?.waterRevision};waterUndos.set(manualKey(),waterUndo);field.value=next;updateWater();window.EasyInteraction.success(el('water-count'),10);message('');}}));
      el('undo').addEventListener('click',async()=>{if(!waterUndo)return;const undo=waterUndo,row=dayRow();if(el('log-water').value!==String(row?.values?.water??'')&&el('log-water').valueAsNumber!==row?.values?.water){message('请先处理未保存的饮水补录。',true);return;}if(row?.values?.water!==undo.expected||row?.waterRevision!==undo.revision){waterUndo=null;waterUndos.delete(manualKey());updateWater();message('饮水已被修改，不能撤销旧记录。',true);return;}const values={...row.values};if(undo.previous==null)delete values.water;else values.water=undo.previous;if(await persistValues(values)){el('log-water').value=undo.field;forgetManual('water');waterUndo=null;waterUndos.delete(manualKey());updateWater();window.EasyInteraction.vibrate(10);message('已撤销饮水记录');}});
      for(const [id] of metrics)el('log-'+id).addEventListener('input',()=>rememberManual(id));
      el('log-sleep').addEventListener('input',()=>{el('sleep-hours').value=el('log-sleep').value;});
      el('sleep-hours').addEventListener('input',()=>{el('log-sleep').value=el('sleep-hours').value;rememberManual('sleep');});
      el('quick-sleep').addEventListener('submit',async e=>{e.preventDefault();const sleep=el('sleep-hours').valueAsNumber;if(!safe(sleep)||sleep<0||sleep>24){message('请填写有效睡眠时长。',true);return;}const prev=dayRow();if(await persistValues({...prev?.values,sleep},{sleepDetails:prev?.values?.sleep===sleep?prev?.sleepDetails:null})){forgetManual('sleep');el('log-sleep').value=String(sleep);updateWater();renderMeals();message((healthDate===localDate()?'':healthDate+' ')+'睡眠记录已保存');}});
      el('log-water').addEventListener('input',()=>{updateWater();});

      function totalMeals(items){return Object.fromEntries(Object.entries(GymRecordCore.mealProjection(items)).map(([id,p])=>[id,p.total]));}
      function mealSignature(row){return JSON.stringify([row?.meals||[],...macros.map(([id])=>row?.values?.[id]??null),row?.nutritionRemainder||{},row?.nutritionOverride||{}]);}
      async function updateMeals(list){
        const actor=active,date=healthDate,old=dayRow(),values=old?.values||{};
        if(!meals().length&&list.length&&macros.some(([id])=>safe(values[id])&&values[id]>0)&&!await window.EasyInteraction.confirm('当天已有手动营养汇总。本次餐食会额外累计；若汇总已包含这餐，请取消并先调整汇总，避免重复计算。继续添加？'))return false;
        if(active!==actor||healthDate!==date||JSON.stringify(dayRow())!==JSON.stringify(old))return false;
        for(const [id] of macros){const input=el('log-'+id),saved=values[id];if(input.value!==String(saved??'')&&!(safe(saved)&&input.valueAsNumber===saved)){message('先处理未保存的营养汇总，再修改餐食。',true);return false;}}
        let result;try{result=GymRecordCore.mealChange(old,list);}catch(error){message(error.message,true);return false;}
        const projection=GymRecordCore.mealProjection(list);
        if(Object.entries(result.values).some(([id,v])=>{const m=metrics.find(x=>x[0]===id);return m&&(!safe(v)||v<0||v>m[3]);})||macros.some(([id,,,max])=>projection[id].known>max)){message('累计营养值超出记录范围，请核对份量。',true);return false;}
        const {values:next,...nutrition}=result;
        if(!await persistValues(next,{...nutrition,meals:list}))return false;
        mealUndo={previous:old,expected:mealSignature(dayRow())};mealUndos.set(manualKey(),mealUndo);
        for(const [id] of macros)el('log-'+id).value=safe(next[id])?String(next[id]):'';
        updateWater();renderMeals();return true;
      }
      function recentFoods(){
        const map=new Map();for(const d of Object.keys(records()).sort().reverse())for(const f of [...(records()[d]?.meals||[])].reverse()){
          const k=JSON.stringify([f.name,f.unit,f.base,f.source]);if(!map.has(k))map.set(k,f);if(map.size>=30)return [...map.values()];
        }return [...map.values()];
      }
      function quantityLabel(){el('food-quantity-label').textContent=({'100g':'克数',portion:'份数',bottle:'瓶数',scoop:'勺数'})[el('food-unit').value];}
      function previewFood(){
        const q=el('food-quantity').valueAsNumber,base=Object.fromEntries(macros.map(([id])=>[id,el('food-'+id).valueAsNumber]));
        if(!safe(q)||q<=0){el('food-preview').textContent='填写实际份量后自动计算；不知道的营养值可以留空。';return;}
        const v=totalMeals([{unit:el('food-unit').value,quantity:q,base}]);el('food-preview').textContent='本次约 '+fmt(v.energy)+' kcal · 蛋白 '+fmt(v.protein)+' g · 碳水 '+fmt(v.carb)+' g · 脂肪 '+fmt(v.fat)+' g（— 为未知）';
      }
      const foodFields=['food-name','food-meal','food-unit','food-source','food-quantity',...macros.map(([id])=>'food-'+id)];
      function suggestedMeal(){if(healthDate!==localDate())return '早餐';const h=new Date().getHours();return h<10?'早餐':h<14?'午餐':h<17?'加餐':h<21?'晚餐':'加餐';}
      function rememberFood(){if(!active||!healthDate)return;foodDrafts.set(manualKey(),{editingFood,fields:Object.fromEntries(foodFields.map(k=>[k,el(k).value])),nutrition:el('food-nutrition').open,quantityByUnit:{...quantityByUnit,[el('food-unit').value]:el('food-quantity').value}});}
      function restoreFood(){const d=foodDrafts.get(manualKey());el('food-details').open=!!d;if(!d)return;editingFood=d.editingFood;for(const [k,v] of Object.entries(d.fields))el(k).value=v;el('food-nutrition').open=d.nutrition;lastFoodUnit=el('food-unit').value;quantityByUnit={...(d.quantityByUnit||{}),[lastFoodUnit]:el('food-quantity').value};el('food-save').textContent=editingFood?'保存修改':'添加';quantityLabel();previewFood();}
      function resetFood(clear=true){if(clear)foodDrafts.delete(manualKey());editingFood=null;el('food-form').reset();lastFoodUnit=el('food-unit').value;quantityByUnit={[lastFoodUnit]:el('food-quantity').value};el('food-meal').value=suggestedMeal();el('food-save').textContent='添加';el('food-nutrition').open=true;quantityLabel();previewFood();}
      async function fillFood(f,edit=false){
        const actor=active,date=healthDate,key=manualKey(),draft=JSON.stringify(foodDrafts.get(key)??null);
        if(foodDrafts.has(key)&&!await window.EasyInteraction.confirm('替换当前未保存的餐食输入？取消可继续原草稿。'))return false;
        if(active!==actor||healthDate!==date||JSON.stringify(foodDrafts.get(key)??null)!==draft)return false;
        editingFood=edit?f.id:null;el('food-name').value=f.name;el('food-meal').value=edit?f.meal:el('food-details').open&&foodDrafts.has(manualKey())?el('food-meal').value:healthDate!==localDate()?f.meal:suggestedMeal();el('food-unit').value=f.unit;el('food-source').value=f.source;el('food-quantity').value=f.quantity;
        lastFoodUnit=f.unit;quantityByUnit={[f.unit]:String(f.quantity)};for(const [id] of macros)el('food-'+id).value=f.base[id]??'';quantityLabel();el('food-nutrition').open=false;previewFood();el('food-save').textContent=edit?'保存修改':'添加';el('food-details').open=true;rememberFood();return true;
      }
      function renderMeals(){
        const list=el('meals'),recentItems=recentFoods(),favorites=library()?.favorites||[],canCopy=Boolean(records()[shiftDate(healthDate,-1)]?.meals?.length);
        const signature=JSON.stringify([active,healthDate,meals(),recentItems,favorites,canCopy,Boolean(mealUndo)]);
        if(signature===mealRenderSignature)return;mealRenderSignature=signature;list.replaceChildren();
        for(const meal of ['早餐','午餐','晚餐','加餐']){
          const group=meals().filter(f=>f.meal===meal),head=node('div','health-meal-head');const mealLabel=node('div','ep-meal-label');mealLabel.append(node('h4','health-meal-heading',meal));if(group.length)mealLabel.append(node('small','journal-history-meta',fmt(totalMeals(group).energy)+' kcal'));head.append(mealLabel);const add=node('button','journal-quiet ep-meal-add');add.append(window.EasyIcons.node('plus'));add.type='button';add.setAttribute('aria-label','记录'+meal);add.addEventListener('click',async()=>{const key=manualKey(),draft=JSON.stringify(foodDrafts.get(key)??null);if(editingFood&&!await window.EasyInteraction.confirm('当前正在编辑餐食，是否放弃未保存的修改？'))return;if(manualKey()!==key||JSON.stringify(foodDrafts.get(key)??null)!==draft)return;if(editingFood||!foodDrafts.has(key))resetFood();el('food-meal').value=meal;el('food-details').open=true;rememberFood();window.EasyViewport.focus(el('food-name'));});head.append(add);list.append(head);
          for(const f of group){
            const wrap=node('div','health-meal-row'),left=node('div'),actions=node('div','journal-actions');
            left.append(node('strong',null,f.name),node('p','journal-history-meta',fmt(f.quantity)+' '+({'100g':'g',portion:'份',bottle:'瓶',scoop:'勺'}[f.unit]||'份')+' · '+fmt(totalMeals([f]).energy)+' kcal'+(f.source==='estimate'?' · 估算':'')));
            for(const [label,fn] of [['编辑',()=>fillFood(f,true)],['删除',async()=>{if(await updateMeals(meals().filter(x=>x.id!==f.id)))message('餐食已删除，可撤销。');}]]){
              const btn=node('button','journal-quiet',label);btn.type='button';btn.addEventListener('click',fn);actions.append(btn);
            }const menu=node('details','ep-food-menu');const summary=node('summary');summary.append(window.EasyIcons.node('ellipsis'));summary.setAttribute('aria-label','管理 '+f.name);menu.append(summary,actions);wrap.append(left,menu);list.append(wrap);
          }
        }
        el('copy-meals').hidden=!canCopy;
        const recent=el('recent');recent.replaceChildren(new Option('选择食物',''));recentItems.forEach((f,i)=>recent.add(new Option(f.name+' · '+({'100g':'每100g',portion:'每份',bottle:'每瓶',scoop:'每勺'}[f.unit]||''),String(i))));
        const fav=el('favorite');fav.replaceChildren(new Option('选择组合',''));favorites.forEach((f,i)=>fav.add(new Option(f.name,String(i))));
        const chips=el('recent-chips');chips.replaceChildren();const topFoods=recentItems.slice(0,4);if(topFoods.length){for(const f of topFoods){const btn=node('button','journal-quiet health-food-chip',f.name);btn.type='button';btn.setAttribute('aria-label','添加 '+f.name);btn.addEventListener('click',async()=>{if(await fillFood(f))window.EasyViewport.focus(el('food-quantity'));});chips.append(btn);}}chips.hidden=!topFoods.length;
        el('undo-meal').disabled=!mealUndo;el('undo-meal').hidden=!mealUndo;
      }
      function renderSleep(){const row=dayRow(),d=row?.sleepDetails,s=row?.values?.sleep;el('sleep-summary').textContent=safe(s)?'睡眠 '+window.EasyPresentation.duration(s):'睡眠';el('sleep-details').textContent=d?'入睡 '+d.bed+' · 起床 '+d.wake+' · 清醒 '+d.awake+' 分钟':'';}
      el('food-unit').addEventListener('change',()=>{const next=el('food-unit').value;quantityByUnit[lastFoodUnit]=el('food-quantity').value;lastFoodUnit=next;el('food-quantity').value=quantityByUnit[next]??'';quantityLabel();previewFood();rememberFood();});el('food-reset').addEventListener('click',async()=>{const key=manualKey(),draft=JSON.stringify(foodDrafts.get(key)??null);if(foodDrafts.has(key)&&!await window.EasyInteraction.confirm('清空当前未保存的餐食输入？'))return;if(manualKey()===key&&JSON.stringify(foodDrafts.get(key)??null)===draft)resetFood();});
      el('food-form').addEventListener('input',()=>{previewFood();rememberFood();});
      el('food-form').addEventListener('change',rememberFood);
      el('food-form').addEventListener('invalid',e=>{if(e.target.closest('#health-food-nutrition'))el('food-nutrition').open=true;},true);
      root.addEventListener('click',e=>{
        const btn=e.target.closest('[data-health-jump]');if(!btn||!root.contains(btn))return;
        const id=btn.dataset.healthJump;
        if(id==='food-card'){
          const detail=el('food-details');detail.open=true;
          // Open first, then reveal only the actual entry in the journal scroller. No keyboard on metric tap.
          window.EasyViewport.reveal(detail.querySelector(':scope > summary'),scroll);
        }else if(id==='sleep-card'){
          const detail=el('sleep-card');detail.open=true;window.EasyViewport.reveal(detail.querySelector(':scope > summary'),scroll);
        }else window.EasyViewport.reveal(el(id),scroll);
      });
      el('quick-body').addEventListener('click',()=>{showPane('measurements');measurements.render();});
      el('back-data').addEventListener('click',()=>window.GymJournal?.openPane?.('data'));
      el('recent').addEventListener('change',async()=>{if(el('recent').value!==''){const f=recentFoods()[Number(el('recent').value)];el('recent').value='';if(f)await fillFood(f);}});
      el('food-form').addEventListener('submit',async e=>{
        e.preventDefault();if(el('food-save').disabled)return;const base=Object.fromEntries(macros.map(([id])=>[id,el('food-'+id).value===''?null:el('food-'+id).valueAsNumber]));
        const f={id:editingFood||newId(),name:el('food-name').value.trim(),meal:el('food-meal').value,source:el('food-source').value,unit:el('food-unit').value,quantity:el('food-quantity').valueAsNumber,base};
        if(!f.name||!safe(f.quantity)||f.quantity<=0||!Object.values(base).every(n=>n===null||safe(n)&&n>=0)){message('请检查食物名称、份量及营养标签。',true);return;}
        const list=meals();if(editingFood&&!list.some(x=>x.id===editingFood)){message('该餐食已不存在。',true);return;}
        const key=manualKey();el('food-save').disabled=true;try{if(await updateMeals(editingFood?list.map(x=>x.id===editingFood?{...x,...f}:x):[...list,f])&&manualKey()===key){resetFood();el('food-details').open=false;window.EasyInteraction.success(el('summary'),15);message('餐食已保存并累计。');}}finally{el('food-save').disabled=false;}
      });
      el('copy-meals').addEventListener('click',async()=>{const key=manualKey(),prior=mealSignature(dayRow()),prev=records()[shiftDate(healthDate,-1)]?.meals||[];if(!prev.length){message('昨日没有餐食记录。');return;}if(meals().length&&!await window.EasyInteraction.confirm('将昨日餐食追加到当天？'))return;if(manualKey()!==key||mealSignature(dayRow())!==prior)return;if(await updateMeals([...meals(),...prev.map(f=>({...f,id:newId()}))]))message('昨日餐食已复制。');});
      el('save-favorite').addEventListener('click',async()=>{
        if(!meals().length){message('先登记餐食。');return;}
        const key=manualKey(),epoch=window.EasyAccountScope?.epoch,old=library(),items=meals();
        const name=await window.EasyInteraction.prompt('收藏组合名称','常用餐食');
        if(!name?.trim()||window.EasyAccountScope?.stale(epoch)||manualKey()!==key||JSON.stringify(meals())!==JSON.stringify(items))return;
        const favorites=[...(old?.favorites||[]),{name:name.trim().slice(0,80),meals:items}].slice(-30);
        if(await savePart('library',old,{favorites})){renderMeals();message('组合已收藏。');}
      });
      el('use-favorite').addEventListener('click',async()=>{if(el('favorite').value==='')return;const f=library()?.favorites?.[Number(el('favorite').value)];if(f&&await updateMeals([...meals(),...f.meals.map(x=>({...x,id:newId()}))]))message('收藏组合已添加。');});
      el('undo-meal').addEventListener('click',async()=>{if(!mealUndo)return;if(macros.some(([id])=>el('log-'+id).value!==String(dayRow()?.values?.[id]??'')&&el('log-'+id).valueAsNumber!==dayRow()?.values?.[id])){message('请先处理未保存的营养补录。',true);return;}if(mealSignature(dayRow())!==mealUndo.expected){message('营养已被修改，不能撤销旧餐食。',true);return;}const prev=mealUndo.previous,values={...(dayRow()?.values||{})};for(const [id] of macros){if(safe(prev?.values?.[id]))values[id]=prev.values[id];else delete values[id];}if(await persistValues(values,{meals:prev?.meals||[],nutritionRemainder:prev?.nutritionRemainder||{},nutritionOverride:prev?.nutritionOverride||{}})){mealUndo=null;mealUndos.delete(manualKey());for(const [id] of macros)el('log-'+id).value=safe(values[id])?String(values[id]):'';renderMeals();updateWater();message('已撤销餐食操作。');}});
      el('sleep-form').addEventListener('submit',async e=>{e.preventDefault();const bed=el('bed').value,wake=el('wake').value,awake=el('awake').valueAsNumber,toMin=s=>{const [h,m]=s.split(':').map(Number);return h*60+m;};const duration=(toMin(wake)-toMin(bed)+1440)%1440-awake;
        if(!safe(duration)||duration<=0){message('请核对入睡、起床及清醒时间。',true);return;}
        const sleep=Math.round(duration/6)/10,values={...(dayRow()?.values||{}),sleep};
        if(await persistValues(values,{sleepDetails:{bed,wake,awake}})){sleepDrafts.delete(manualKey());forgetManual('sleep');el('log-sleep').value=sleep;el('sleep-hours').value=String(sleep);updateWater();renderMeals();message((healthDate===localDate()?'':healthDate+' ')+'睡眠记录已保存');}
      });
      el('delete-day').addEventListener('click',async()=>{
        const key=manualKey(),epoch=window.EasyAccountScope?.epoch,old=dayRow(),date=healthDate;
        if(!old||!await window.EasyInteraction.confirm('仅删除 '+date+' 的健康记录？训练与身体数据不受影响。'))return;
        if(window.EasyAccountScope?.stale(epoch)||manualKey()!==key||JSON.stringify(dayRow())!==JSON.stringify(old))return;
        if(await savePart('day',old,null,date)){
          waterUndos.delete(key);mealUndos.delete(key);manualDrafts.delete(key);foodDrafts.delete(key);sleepDrafts.delete(key);
          loadDay();history();message('当天健康记录已删除。');
        }
      });

      el('reload').addEventListener('click',async()=>{const key=manualKey(),signature=()=>JSON.stringify([manualDrafts.get(key),foodDrafts.get(key),profileDrafts.get(active),sleepDrafts.get(key)]),before=signature();if((manualDrafts.has(key)||foodDrafts.has(key)||profileDrafts.has(active)||sleepDrafts.has(key))&&!await window.EasyInteraction.confirm('重新读取将放弃当前未保存的健康输入。继续？'))return;if(manualKey()!==key||signature()!==before)return;manualDrafts.delete(manualKey());foodDrafts.delete(manualKey());profileDrafts.delete(active);sleepDrafts.delete(manualKey());state=load();fillSettings();loadDay();history();message(storageOk?'已读取本机最新记录。':'读取失败，已保护原记录。',!storageOk);});
      const healthViews=new Map();
      function chooseHealthDate(d){if(!GymRecordCore.validDate(d)||d>localDate())return;healthDate=d;if(active)healthViews.set(active,d);el('day').value=d;loadDay();history();}
      GymCatalog.attachSwipe?.(root.querySelector('.health-date-line'),{canStart:e=>!e.target.closest('input'),canHorizontal:dx=>dx>0||healthDate<localDate(),onHorizontal:delta=>chooseHealthDate(shiftDate(healthDate,delta))});
      el('data-date').addEventListener('change',()=>{const d=el('data-date').value;if(!GymRecordCore.validDate(d)||d>localDate())el('data-date').value=healthDate;else chooseHealthDate(d);});el('data-today').addEventListener('click',()=>chooseHealthDate(localDate()));
      el('prev').addEventListener('click',()=>chooseHealthDate(shiftDate(healthDate,-1)));el('next').addEventListener('click',()=>chooseHealthDate(shiftDate(healthDate,1)));el('today').addEventListener('click',()=>chooseHealthDate(localDate()));
      el('body-link').addEventListener('click',()=>{showPane('measurements');measurements.render();});
      el('day').addEventListener('change',()=>{const d=el('day').value;if(!d||d>localDate()){el('day').value=healthDate;return;}chooseHealthDate(d);});
      function validateHealthBackup(b){
        const obj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
        if(!obj(b)||![1,2,3].includes(b.version)||!obj(b.records)||Object.keys(b.records).length>10000)throw Error('不支持的健康备份格式');
        for(const [date,row] of Object.entries(b.records)){
          if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||date>localDate()||!obj(row)||!obj(row.values))throw Error('备份日期或记录格式异常');
          const d=new Date(date+'T12:00:00');if(!Number.isFinite(d.getTime())||localDate(d)!==date)throw Error('无效日期');
          for(const [id,v] of Object.entries(row.values)){const m=metrics.find(x=>x[0]===id);if(!m||!safe(v)||v<0||v>m[3])throw Error('备份指标异常：'+id);}
          if(row.target!=null&&!obj(row.target))throw Error('备份目标格式异常');
          if(row.meals!=null){
            if(!Array.isArray(row.meals)||row.meals.length>1000)throw Error('餐食格式异常');
            const seen=new Set();for(const f of row.meals){if(!obj(f)||typeof f.id!=='string'||seen.has(f.id)||typeof f.name!=='string'||!f.name.trim()||f.name.length>80||!['100g','portion','bottle','scoop'].includes(f.unit)||!['早餐','午餐','晚餐','加餐'].includes(f.meal)||!safe(f.quantity)||f.quantity<=0||f.quantity>3000||!obj(f.base)||macros.some(([id,,,max])=>f.base[id]!=null&&(!safe(f.base[id])||f.base[id]<0||f.base[id]>max)))throw Error('餐食内容异常');seen.add(f.id);}
            const projected=GymRecordCore.mealProjection(row.meals);for(const [id] of macros){const v=row.values[id],q=projected[id];if(row.meals.length&&((!q.missing&&!safe(v))||(safe(v)&&v+.11<q.known)))throw Error('餐食与总量不一致');}
          }
          if(row.sleepDetails!=null&&(!obj(row.sleepDetails)||!/^\d{2}:\d{2}$/.test(row.sleepDetails.bed)||!/^\d{2}:\d{2}$/.test(row.sleepDetails.wake)||!safe(row.sleepDetails.awake)||row.sleepDetails.awake<0||row.sleepDetails.awake>600))throw Error('睡眠明细异常');
        }
        return b;
      }
      el('export').addEventListener('click',()=>{if(!active||!canRecord()||!storageOk)return;const a=document.createElement('a'),url=URL.createObjectURL(new Blob([JSON.stringify({version:3,profileId:active,profileName:person()?.name,profile:profile(),records:records(),library:library()},null,2)],{type:'application/json'}));a.href=url;a.download='health-'+localDate()+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);});
      el('import').hidden=accountActive();
      if(accountActive())legacyBackup.querySelector('p').textContent='旧版健康备份需要先核对归属，再随账户认领导入。可导出当前训练人的健康记录。';
      el('import').addEventListener('click',()=>{if(!accountActive())el('import-file').click();});
      el('import-file').addEventListener('change',async()=>{
        const file=el('import-file').files?.[0],id=active;el('import-file').value='';if(accountActive()||!file||!id||!canRecord())return;
        let added=0,skipped=0;
        try{
          if(file.size>5000000)throw Error('备份超过5MB');
          const b=validateHealthBackup(JSON.parse(await file.text()));
          if(active!==id||person()?.id!==id)throw Error('训练人已切换，请重新导入');
          if(b.profileId&&b.profileId!==id)throw Error('备份属于另一档案，不能导入');
          if(!await window.EasyInteraction.confirm((b.profileId?'':'旧备份没有档案ID，请确认归属。')+'导入到 '+person().name+'？只补充未存在的日期；不会覆盖已有或已删除记录。'))return;
          const run=()=>{
            if(active!==id||person()?.id!==id||!canRecord())throw Error('档案已切换');
            const latest=load();if(!storageOk)throw Error('本地记录不可读');
            for(const [date,row] of Object.entries(b.records)){
              const k=key+':day:'+encodeURIComponent(id)+':'+date;
              if(Object.prototype.hasOwnProperty.call(latest[id]?.records||{},date)||localStorage.getItem(k)!==null){skipped++;continue;}
              localStorage.setItem(k,JSON.stringify(row));added++;
            }
          };
          if(navigator.locks?.request)await navigator.locks.request(key+':import:'+id,run);else run();
          state=load();loadDay();history();message('已补充 '+added+' 天，跳过 '+skipped+' 天。个人目标和收藏未改动。');
        }catch(e){if(active===id){state=load();loadDay();history();message('导入停止：'+(e?.message||'读取失败')+'；已补充 '+added+' 天，原记录未主动覆盖。',true);}}
      });
      function purge(ids){
        try{
          if(!accountActive()){
            const raw=localStorage.getItem(key);
            if(raw){const all=JSON.parse(raw);if(!all||typeof all!=='object'||Array.isArray(all))throw Error();for(const id of ids)delete all[id];localStorage.setItem(key,JSON.stringify(all));}
            for(const k of Object.keys(localStorage)){
              if(!k.startsWith(key+':'))continue;
              const encoded=k.slice(key.length+1).split(':')[1];
              if(ids.has(decodeURIComponent(encoded||'')))localStorage.removeItem(k);
            }
          }
          for(const [kind,drafts] of Object.entries(draftMaps))for(const k of drafts.keys()){
            let id=k;
            if(kind!=='profile'){try{id=JSON.parse(k)[0];}catch{continue;}}
            if(ids.has(id))drafts.delete(k);
          }
          state=load();return storageOk;
        }catch{return false;}
      }
      return {render,resetScope:loadDraftScope,captureDate:()=>healthDate,restoreDate:chooseHealthDate,purge, resetDate(){healthDate=localDate();if(active){el('day').value=healthDate;loadDay();history();}}, hasDrafts:()=>manualDrafts.size>0||foodDrafts.size>0||profileDrafts.size>0||sleepDrafts.size>0};
    })();
