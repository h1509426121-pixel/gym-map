// Permanent gate: no browser test may reach the live data service. Every context that can load the
// app must install a catch-all route that only continues for its own fixture origin and terminates
// every other request, so a fixture can never read or write production records.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
import {join} from 'node:path';

const files=[...readdirSync('tests').filter(f=>f.endsWith('.mjs')),...readdirSync('tests/isolated').filter(f=>f.endsWith('.mjs')).map(f=>join('isolated',f))];
const browserTests=files.filter(f=>{const s=readFileSync(join('tests',f),'utf8');return /\.newContext\(/.test(s)&&/(chromium|webkit)\.launch\(/.test(s);});

test('every browser test blocks non-fixture origins',()=>{
  assert.ok(browserTests.length>=4,'expected the browser suites to be discovered');
  for(const file of browserTests){
    const source=readFileSync(join('tests',file),'utf8');
    assert.match(source,/\.route\('\*\*\/\*'/,file+' must install a catch-all request route');
    assert.match(source,/origin===|origin===ORIGIN|origin==='/,file+' must allow only its own fixture origin');
    assert.match(source,/route\.abort\(\)|route\.fulfill\(/,file+' must terminate every other request');
  }
});

test('no browser test can continue an external request',()=>{
  for(const file of browserTests){
    const source=readFileSync(join('tests',file),'utf8');
    const handlers=source.split(/\.route\('\*\*\/\*'/).slice(1);
    assert.ok(handlers.length>0,file+' has no catch-all handler');
    for(const handler of handlers){
      const body=handler.slice(0,1200);
      const first=body.indexOf('route.continue()');
      if(first<0)continue;
      const before=body.slice(0,first);
      assert.match(before,/origin===/,file+' continues a request before any origin guard');
    }
  }
});

test('the cross-version fixture never fulfils a production host',()=>{
  const source=readFileSync('tests/update-cross-version.mjs','utf8');
  assert.match(source,/if\(u\.origin===origin\)return route\.continue\(\);/,'fixture origin must be the only continued origin');
  assert.match(source,/return route\.abort\(\);/,'unknown external requests must be aborted');
  assert.match(source,/external/, 'the fixture must record every external attempt for the isolation assertion');
});
