import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
const source=readFileSync('src/index.html','utf8');
const begin=source.indexOf('window.EasyInteraction=(()=>{'),end=source.indexOf('\n})();',begin)+6;
const css=readFileSync('src/styles/shared-components.css','utf8');
const journal=readFileSync('src/journal.js','utf8');
const script=source.slice(begin,end);
test('motion tokens and ordinary save feedback remain restrained',()=>{
 assert.ok(begin>=0&&end>begin);
 assert.doesNotMatch(script,/Math\.random|lastSurprise|ordinarySaves/);
 for(const [token,value] of [['fast',100],['normal',180],['navigation',240],['milestone',480]])assert.match(css,new RegExp('--ep-'+token+':'+value+'ms'));
 assert.doesNotMatch(css,/journal-save-set\.ep-saved/);assert.doesNotMatch(journal,/classList\.add\('ep-saved'\)/);
 assert.match(css,/\.plan-today-progress progress::-webkit-progress-value\{transition:none\}/);
});
test('reduced-motion delivery merges true events, suppresses repeat, and respects profile keys',()=>{
 const storage=new Map(),vibrations=[];
 const window={matchMedia:()=>({matches:true,addEventListener(){}}),addEventListener(){}};
 const ctx={window,document:{visibilityState:'visible',addEventListener(){}},navigator:{vibrate:x=>vibrations.push(x)},localStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v)},clearTimeout(){},setTimeout(){},getComputedStyle:()=>({getPropertyValue:()=>''})};
 vm.runInNewContext(script,ctx);
 const d=window.EasyInteraction.delight;
 const day='2026-12-09',events=[{key:'a:day',kind:'day',message:'计划已完成'},{key:'a:record',kind:'record',message:'新纪录'}];
 assert.equal(d(null,[],day),'');
 assert.equal(d(null,events,day),'计划已完成 · 新纪录');
 assert.equal(d(null,events,day),'');
 assert.equal(d(null,[{key:'b:day',kind:'day',message:'计划已完成'}],day),'计划已完成');
 assert.equal(vibrations.length,4);
 storage.set('easy-pro-haptic','off');d(null,[],day);assert.equal(vibrations.length,4);
});
test('empty and device copy names the real state instead of a cloud that does not exist',()=>{
  const recovery=readFileSync('src/recovery-ui.js','utf8'),entry=readFileSync('src/account-entry.js','utf8');
  assert.match(recovery,/function emptySummary\(\)/);
  assert.match(recovery,/请先添加训练人，恢复估算只读取当前训练人的记录。/);
  assert.doesNotMatch(recovery,/请先选择训练人。恢复估算只读取当前训练人的记录。/);
  assert.match(entry,/仅这台设备/);
});
