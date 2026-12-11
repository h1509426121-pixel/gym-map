import test from 'node:test';
import assert from 'node:assert/strict';
import ui from '../src/sync-conflict-ui.js';

const record=(overrides={})=>({
  id:'["set","set-1"]',key:'["set","set-1"]',kind:'set',item_id:'set-1',status:'open',reason:'CONCURRENT_UPDATE',
  created_at:Date.UTC(2026,11,12,2,30),updated_at:Date.UTC(2026,11,12,2,30),base_seq:1,server_seq:2,stale:false,
  local:{available:true,kind:'set',item_id:'set-1',deleted:false,payload:{id:'set-1',movementName:'平板杠铃卧推',weight:60,reps:12},expected_seq:1},
  server:{available:true,kind:'set',item_id:'set-1',deleted:false,payload:{id:'set-1',movementName:'平板杠铃卧推',weight:65,reps:10},seq:2},
  resolution:null,...overrides
});

test('item labels follow the record kind and the activity id prefix',()=>{
  assert.equal(ui.itemLabel('set','set-1'),'训练组');
  assert.equal(ui.itemLabel('activity','body:p1:2026-12-12'),'身体记录');
  assert.equal(ui.itemLabel('activity','sport:s1'),'其他运动');
  assert.equal(ui.itemLabel('activity','plan:p1:1'),'训练计划');
  assert.equal(ui.itemLabel('activity','other-1'),'其他记录');
  assert.equal(ui.itemLabel('unknown-kind','x'),'unknown-kind');
});

test('a conflict title names the record from either preserved version',()=>{
  assert.equal(ui.conflictTitle(record()),'训练组 · 平板杠铃卧推');
  assert.equal(ui.conflictTitle(record({local:{available:true,deleted:true,payload:{}}})),'训练组 · 平板杠铃卧推');
  assert.equal(ui.conflictTitle(record({kind:'activity',item_id:'body:p1:2026-12-12',local:{available:true,deleted:false,payload:{day:'2026-12-12'}}})),'身体记录 · 2026-12-12');
  assert.equal(ui.conflictTitle(record({local:{available:false},server:{available:true,deleted:true,payload:{}}})),'训练组');
});

test('both versions render their own state and never invent missing data',()=>{
  const present=ui.versionView(record().local,'local');
  assert.equal(present.state,'present');
  assert.deepEqual(present.fields.map(f=>f.name),['记录编号','动作','重量','次数']);
  assert.equal(present.fields.find(f=>f.name==='重量').text,'60');
  const deleted=ui.versionView({available:true,deleted:true,payload:{}},'server');
  assert.deepEqual([deleted.state,deleted.fields.length,deleted.raw],[ 'deleted',0,'' ]);
  const absent=ui.versionView({available:false},'local');
  assert.equal(absent.state,'absent');
  assert.equal(ui.versionView(null,'local').state,'absent');
});

test('long values are shortened with an explicit note and raw data stays readable',()=>{
  assert.equal(ui.valueText(null),'空值');
  assert.equal(ui.valueText(undefined),'—');
  assert.equal(ui.valueText(false),'否');
  assert.equal(ui.valueText(12.5),'12.5');
  assert.equal(ui.valueText(''),'（空文本）');
  const long=ui.valueText('x'.repeat(500));
  assert.match(long,/^x{160}…（共 500 个字符）$/);
  const rows=ui.fieldRows({unknownField:1});
  assert.deepEqual(rows,[{name:'unknownField',text:'1'}]);
  const raw=ui.rawText({a:1});
  assert.equal(raw,'{\n  "a": 1\n}');
  assert.match(ui.rawText({a:'y'.repeat(30000)}),/仅显示前 20000 个字符；完整数据未被修改。$/);
});

test('a stale conflict offers no write, and a server tombstone blocks revival',()=>{
  const stale=ui.choiceAvailability(record({stale:true}));
  assert.deepEqual(stale.map(c=>c.disabled),[true,true,true,true]);
  assert.ok(stale.every(c=>c.hint.includes('刷新')));
  const tombstone=ui.choiceAvailability(record({server:{available:true,deleted:true,payload:{}}}));
  assert.deepEqual(tombstone.map(c=>c.disabled),[false,true,false,false]);
  assert.match(tombstone[1].hint,/不能用本机版本恢复它/);
});

test('choices describe what happens to each version before the user decides',()=>{
  const plain=ui.choiceAvailability(record());
  assert.deepEqual(plain.map(c=>c.id),['keep_both','keep_local','keep_server','retain']);
  assert.equal(plain[0].confirm,'');
  assert.ok(plain[1].confirm.includes('覆盖'));
  assert.ok(plain[2].confirm.includes('放弃'));
  const natural=ui.choiceAvailability(record({kind:'activity',item_id:'body:p1:2026-12-12',reason:'NATURAL_KEY'}));
  assert.match(natural[0].hint,/无法为本机版本另存新记录/);
  const localDelete=ui.choiceAvailability(record({local:{available:true,deleted:true,payload:{}}}));
  assert.match(localDelete[1].hint,/云端记录也会被删除/);
});

test('the result feedback states what was preserved after each choice',()=>{
  assert.equal(ui.resolutionText(record()),'');
  assert.match(ui.resolutionText(record({status:'resolved',resolution:{choice:'keep_both',at:1,result_item_id:'conflict:1',note:''}})),/另存为新记录/);
  assert.match(ui.resolutionText(record({status:'resolved',resolution:{choice:'keep_both',at:1,archived:true,note:''}})),/都留在这条冲突记录里/);
  assert.match(ui.resolutionText(record({status:'resolved',resolution:{choice:'keep_local',at:1,note:''}})),/云端版本仍留在这条冲突记录里/);
  assert.match(ui.resolutionText(record({status:'resolved',resolution:{choice:'keep_server',at:1,note:''}})),/本机版本仍留在这条冲突记录里/);
  const retained=ui.resolutionText(record({resolution:{choice:'retain',at:1,note:''}}));
  assert.match(retained,/未写入任何数据/);
});

test('the alert and the settings row only speak when something needs a decision',()=>{
  assert.equal(ui.noticeText(0),'');
  assert.equal(ui.noticeText(2),'有 2 条同步冲突待确认，本机与云端版本都已保留。');
  assert.equal(ui.rowValueText(2,1),'2 条待确认');
  assert.equal(ui.rowValueText(0,3),'已处理 3');
  assert.equal(ui.rowValueText(0,0),'');
});

test('meta text keeps the revisions that produced the conflict',()=>{
  const text=ui.metaText(record());
  assert.match(text,/本机基于修订 1 · 云端修订 2$/);
  assert.equal(ui.metaText({created_at:Number.NaN}),'发现于 时间未知');
});
