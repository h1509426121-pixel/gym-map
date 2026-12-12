import {readFileSync} from 'node:fs';import {test} from 'node:test';import assert from 'node:assert/strict';

// 身体数据总览的窄屏文字重叠：同一批设备读数的批次时间 / UTC / 设备来源只写一次，
// 每项指标下面只留日期。

const m=readFileSync('src/measurements.js','utf8');

test('a device metric shows its date only — no per-metric batch time or source',()=>{
  assert.match(m,/const source=hit\?\.source==='device'\?'':hit\?'手动记录':'';/,'设备指标下不再重复来源');
  assert.match(m,/const when=hit\?\(hit\.source==='device'\?dayOfDevice\(hit\):dateLabel\(hit\.day\)\):'';/,'设备指标下只留日期');
  assert.match(m,/const dayOfDevice=hit=>\{/);
  assert.doesNotMatch(m,/const when=hit\?\.source==='device'\?healthRecordedTimeLabel\(hit\.measuredAt\)/,'不再在每项下写完整时间戳');
});

test('the batch time, UTC and device source are written once, under the whole group',()=>{
  assert.match(m,/const deviceHits=Object\.values\(latest\)\.filter\(hit=>hit\?\.source==='device'\);/);
  assert.match(m,/const batchAt=deviceHits\.map\(hit=>hit\.measuredAt\)\.filter\(Boolean\)\.sort\(\)\.at\(-1\);/);
  assert.match(m,/const batchSource=deviceHits\.find\(hit=>hit\.deviceSource\)\?\.deviceSource\?\?null;/);
  assert.match(m,/batchAt\?healthRecordedTimeLabel\(batchAt\):''/,'批次时间（含 UTC）只在这里出现');
  assert.match(m,/\n        batchInfo,\n/,'批次说明并入整组下方的来源行');
});

test('a metric still shows its date when there is no source text',()=>{
  assert.match(m,/if\(source\|\|when\)\{/,'只有日期时也显示这一行');
  assert.match(m,/if\(when\)meta\.append\(node\('span','ep-nowrap',when\)\);/);
  assert.match(m,/if\(source\)meta\.append\(node\('span','ep-nowrap',source\)\);/);
});
