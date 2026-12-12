// Stage three data semantics: what the manual nutrition form means, which source
// each trend point comes from, and where a handled health conflict can be read.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readSource} from '../scripts/source-bundle.mjs';

const journal=readSource('src/journal.js');

test('the manual nutrition form states that it takes the whole-day total',()=>{
  assert.match(journal,/这里填写的是当天总量（已包含上面记录的餐食），不是额外补充量；/);
  assert.doesNotMatch(journal,/与餐食分开累计/);
  // The meal part of the day is stated above the form, and the fields meals
  // never cover are named so nothing is counted twice or assumed.
  assert.match(journal,/id="health-manual-meals"/);
  assert.match(journal,/已记录餐食合计：/);
  assert.match(journal,/餐食只累计热量、蛋白质、碳水、脂肪；饮水、睡眠、步数、力量训练耗时、蔬菜、水果、膳食纤维在这里单独填写。/);
});

test('device weight points never join the manual average and never feed a target',()=>{
  // The review function has a local variable named window, so the global is
  // reached explicitly; reading it through the shadowed name would throw.
  assert.match(journal,/globalThis\.GymJournal\?\.deviceBodyRecords\?\.\(\)/);
  assert.match(journal,/设备值只作对照，不参与目标计算。/);
  assert.match(journal,/const w=window\.slice\(i-6,i\+1\)\.map\(q=>q\.value\);/);
  // The reference weight for a goal still comes from manual body records only.
  assert.match(journal,/const rows = data\.bodyStats\.filter\(b=>b\.profileId===active && safe\(b\.weight\)/);
});

test('a handled health conflict keeps both versions readable on the health page',()=>{
  assert.match(journal,/id="health-conflicts"/);
  assert.match(journal,/恢复为本天记录/);
  assert.match(journal,/savePart\('day',records\(\)\[day\]\?\?null,value,day\)/);
});

test('the trend chart draws a second series as points only',()=>{
  assert.match(journal,/const other=\(secondary\?\.records\?\?\[\]\)\.map/);
  assert.match(journal,/if\(other\.length\)\{/);
});
