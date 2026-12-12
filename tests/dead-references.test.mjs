// Keeps the stylesheet honest: an id selector must still have an owner in the markup, the scripts or
// the floorplan. It catches the leftovers that accumulate when a page or a control is retired.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync,statSync} from 'node:fs';
import {join} from 'node:path';

const read=p=>readFileSync(p,'utf8');
const walk=(dir,out=[])=>{for(const name of readdirSync(dir)){const p=join(dir,name);statSync(p).isDirectory()?walk(p,out):out.push(p);}return out;};

test('every id selector in the stylesheet still has an owner',()=>{
  const css=walk('src/styles').filter(f=>f.endsWith('.css')).map(read).join('\n');
  const corpus=[read('dist/index.html'),read('floorplan.svg'),...walk('src').filter(f=>/\.(js|html)$/.test(f)).map(read)].join('\n');
  // A hex colour is not an id; anything else that starts with a letter is treated as one.
  const ids=[...new Set([...css.matchAll(/#([a-zA-Z][\w-]{3,})\b/g)].map(m=>m[1]))].filter(id=>!/^[0-9a-f]{3,8}$/i.test(id));
  const orphans=ids.filter(id=>!new RegExp(`id="${id}"`).test(corpus)&&!new RegExp(`['"\`]${id}['"\`]`).test(corpus));
  assert.deepEqual(orphans,[],'styles reference ids that no markup or script provides: '+orphans.join(', '));
});

test('the retired navigation and page ids stay retired',()=>{
  const html=read('dist/index.html');
  for(const legacy of ['view-health','easy-person-menu','ep-recovery-summary','ep-recovery-label','plan-map-category','journal-history-date'])
    assert.ok(!html.includes(`id="${legacy}"`),legacy+' must not come back');
});
test('the unmounted account panel stays removed',()=>{
  const service=read('src/account/account-service.mjs');
  assert.doesNotMatch(service,/mountAccountPanel/,'the panel was never mounted');
  assert.doesNotMatch(service,/capacityStatus/,'its only helper had no other caller');
  // The server RPCs still exist; what must not come back is a client surface that offers them.
  for(const file of walk('src').filter(f=>/\.(js|mjs|html)$/.test(f)))
    assert.doesNotMatch(read(file),/代记邀请|训练伙伴/,file+' must not offer cross-account recording');
});
test('the health scope badge states where the records actually live',()=>{
  const nutrition=read('src/journal/nutrition.js');
  assert.match(nutrition,/id="health-scope-badge"/);
  assert.match(nutrition,/scopeBadge\.textContent\s*=\s*accountActive\(\)\s*\?/);
  assert.match(nutrition,/健康随账户同步/);
  assert.match(nutrition,/健康仅本机/);
});
