import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {Script} from 'node:vm';
import {readSource,sourceIncludes} from '../scripts/source-bundle.mjs';
import Icons from '../src/icons.js';
const raw=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');

test('every fragment has one explicit owner and no orphan source modules',()=>{
  const listed=Object.values(sourceIncludes).flatMap(Object.values);
  assert.equal(new Set(listed).size,listed.length);
  for(const [entry,includes] of Object.entries(sourceIncludes)){
    for(const [marker,fragment] of Object.entries(includes)){
      assert.equal(raw(entry).split(marker).length,2,fragment);
      assert.ok(raw(fragment).endsWith('\n'));
    }
    assert.doesNotMatch(readSource(entry),/\/\* @ep-include:/);
  }
  for(const dir of ['src/styles','src/journal']){
    const actual=readdirSync(new URL('../'+dir+'/',import.meta.url)).map(n=>dir+'/'+n).sort();
    assert.deepEqual(listed.filter(p=>p.startsWith(dir+'/')).sort(),actual);
  }
});
test('assembled journal retains one valid browser scope and exact generated source',()=>{
  const js=readSource('src/journal.js').trimEnd();
  assert.doesNotThrow(()=>new Script(js));
  const page=raw('dist/index.html');
  assert.ok(page.includes(Icons.expand(js)),'built journal differs from assembled source');
});
test('assembled styles are the actual ordered stylesheet in the release',()=>{
  const css=Icons.expand(readSource('src/styles.css').trimEnd()).replace('/* ICON MASKS */',` :root{--ep-mask-chevron-right:${Icons.mask('chevron-right')};--ep-mask-chevron-down:${Icons.mask('chevron-down')}}`.trimStart());
  assert.ok(raw('dist/index.html').includes(css),'built stylesheet differs from assembled source');
});
