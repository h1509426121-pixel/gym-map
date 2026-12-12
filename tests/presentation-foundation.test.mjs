import {readFileSync} from 'node:fs';import {test} from 'node:test';import assert from 'node:assert/strict';import vm from 'node:vm';
const src=readFileSync('src/index.html','utf8'),begin=src.indexOf('window.EasyPresentation=(()=>{'),end=src.indexOf('window.EasyInteraction=(()=>{',begin);const scope={window:{}};vm.runInNewContext(src.slice(begin,end),scope);const p=scope.window.EasyPresentation;
test('day presentation uses factual state not inferred rest',()=>{assert.equal(p.dayState({rest:true}).title,'今日休息');assert.equal(p.dayState({}).title,'今日无计划');assert.equal(p.dayState({rest:true,sports:1}).detail,'1 项其他运动');assert.equal(p.dayState({actions:2,sets:5}).detail,'2 个动作 · 5 组');});
test('an unrecorded rest or free day keeps one calm sub-line under the factual title',()=>{assert.equal(p.dayState({rest:true}).detail,'今天没有固定训练安排，按状态选择训练或休息');assert.equal(p.dayState({}).detail,'没排计划，想练就练，想歇就歇');assert.equal(p.dayState({rest:true,actions:1}).detail,'1 个动作');});
test('a day without a plan shows one status line, never a card',()=>{const j=readFileSync('src/journal/daily-execution.js','utf8');assert.match(j,/EasyPresentation\.statusLine/);assert.doesNotMatch(j,/EasyPresentation\.state\(node,model\)/);assert.match(readFileSync('src/index.html','utf8'),/function statusLine/);});
test('format preserves unknown and zero',()=>{assert.equal(p.quantity(null,'kg'),'—');assert.equal(p.quantity(0,'kg'),'0 kg');assert.equal(p.quantity(42.5,'kg'),'42.5 kg');assert.equal(p.groups(4,4),'4/4 组');assert.equal(p.duration(7.5),'7小时30分钟');assert.equal(p.duration(0),'0分钟');});
test('fixed completion slot and no duplicate free day status',()=>{const j=readFileSync('src/journal/daily-execution.js','utf8'),css=readFileSync('src/styles/feature-layout.css','utf8');assert.doesNotMatch(j,/自由安排 · 可休息/);assert.match(j,/if\(extras.length\)\{const list/);assert.equal((j.match(/node\('span','ep-completion-slot'\)/g)||[]).length,2);assert.match(css,/grid-template-columns:minmax\(0,1fr\) minmax\(44px,auto\) 20px/);});
test('secondary data pages share one back row and never repeat the page title',()=>{const j=readFileSync('src/journal.js','utf8'),m=readFileSync('src/measurements.js','utf8'),n=readFileSync('src/journal/nutrition.js','utf8'),css=readFileSync('src/styles/design-system.css','utf8');for(const s of [j,m,n])assert.match(s,/class="ep-back-row"/);assert.match(css,/\.ep-back-row \{/);assert.match(j,/id="journal-history-heading" class="ep-visually-hidden"/);assert.match(m,/id="journal-measurements-title" class="ep-visually-hidden"/);assert.doesNotMatch(j,/journal-history-topbar|ep-data-history-heading/);assert.doesNotMatch(j,/aria-hidden="true">›/);});
test('narrow week strip and settings switches keep the shared touch target',()=>{const base=readFileSync('src/styles/journal-base.css','utf8'),shared=readFileSync('src/styles/shared-components.css','utf8');assert.match(base,/@media \(max-width: 359px\) \{\s*\.plan-week-strip \{ grid-template-columns: repeat\(4, minmax\(0, 1fr\)\); \}/);assert.match(shared,/#easy-haptic,#easy-delight\{[^}]*min-height:44px/);});
test('settings keeps one page for appearance and feedback and one for about and privacy',()=>{
  const html=readFileSync('src/index.html','utf8'),settings=readFileSync('src/app-settings.js','utf8');
  assert.doesNotMatch(html,/data-settings-(?:open|page)="(?:feedback|privacy)"/);
  assert.match(html,/data-settings-open="appearance"/);assert.match(html,/data-settings-open="about"/);
  assert.match(settings,/appearance:'外观与反馈'/);assert.match(settings,/about:'关于与隐私'/);
});
test('a body measurement states time and source on separate lines on a narrow screen',()=>{
  const css=readFileSync('src/styles/recovery.css','utf8');
  assert.match(css,/\.ep-data-batch-meta \{[^}]*word-break: keep-all/);
  assert.match(css,/@media \(max-width: 380px\) \{[\s\S]*?\.ep-data-batch-meta \{ flex-direction: column; gap: 0; \}/);
});
test('local mode offers no cloud block on the sync page',()=>{
  const html=readFileSync('src/index.html','utf8'),settings=readFileSync('src/app-settings.js','utf8'),journal=readFileSync('src/journal.js','utf8');
  assert.match(html,/id="easy-settings-conflict-group"/);assert.match(html,/id="easy-cloud-trash-block"/);
  assert.match(settings,/block\.hidden=!accountMode\(\)/);
  assert.match(journal,/syncHeading\.hidden=true/);
});
test('device details keep the last update above the folded sleep and trend block',()=>{
  const m=readFileSync('src/measurements.js','utf8');
  const bound=m.indexOf('id="measure-device-bound"'),rest=m.indexOf('id="measure-device-rest"'),sync=m.indexOf('id="measure-device-last-sync"');
  assert.ok(bound>=0&&rest>bound&&sync>bound&&sync<rest,'the last update belongs to the first screen');
});
test('the trend names the best recorded set under one condition and the report counts reps as recorded',()=>{
  const trend=readFileSync('src/journal/trend.js','utf8'),report=readFileSync('src/journal/history-report.js','utf8'),css=readFileSync('src/styles/journal-base.css','utf8');
  // 最佳只在同一条件内取已记录的事实；条件未确认时只说「记录中…」，不称为个人最佳，也不跨条件比较。
  assert.match(trend,/function bestRecord\(records, value, lower = false\)/);
  assert.match(trend,/\(comparable\?'个人最佳':'记录中最长'\)/);
  assert.match(trend,/'记录中最多 · ' \+ best\.reps \+ ' 次 · '/);
  assert.match(trend,/\$\{comparable \? '个人最佳 · 最低助力' : '记录中最低助力'\} \$\{best\.weight\} kg/);
  assert.match(trend,/\$\{comparable \? '个人最佳' : '记录中最高'\} · \$\{weightText\(best\)\}/);
  // 训练量不推断负荷：不乘重量、不把每侧翻倍、不把计时秒数当次数。
  assert.match(report,/Number\.isInteger\(s\.reps\)&&s\.reps>0&&s\.reps<=999\)\{reps\+=s\.reps;if\(s\.perSide\)perSide\+\+;\}/);
  assert.match(report,/if\(timedSet\(s\)\)\{timed\+\+;continue;\}/);
  assert.match(report,/\['总次数',r\.reps\+' 次'\]/);
  assert.doesNotMatch(report,/reps\+=s\.reps\*2/);
  // 四个统计格两列排布，窄屏与大字号都不溢出。
  assert.match(css,/\.easy-week-grid\{display:grid;grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
});
