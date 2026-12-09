import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import Icons from '../src/icons.js';
import {readSource} from '../scripts/source-bundle.mjs';
const read=p=>p.startsWith('src/')?readSource(p):readFileSync(new URL('../'+p,import.meta.url),'utf8');
const html=read('dist/index.html');
test('one offline icon family, known roles and locked navigation shapes',()=>{
 assert.equal(Icons.version,'0.456.0');
 assert.deepEqual(Icons.sizes,{detail:16,action:20,nav:24});
 assert.equal(Object.keys(Icons.paths).length,30);
 assert.equal(Icons.paths.utensils,'<path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2" /><path d="M7 2v20" /><path d="M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7" />');
 assert.equal(Icons.paths['chart-no-axes-column-increasing'],'<line x1="12" x2="12" y1="20" y2="10" /><line x1="18" x2="18" y1="20" y2="4" /><line x1="6" x2="6" y1="20" y2="16" />');
 assert.equal(Icons.paths.training,'<rect x="4" y="5.5" width="4" height="13" rx="1.7" /><rect x="16" y="5.5" width="4" height="13" rx="1.7" /><path d="M8 12h8M2 12h2M20 12h2" />');
 for(const name of Object.keys(Icons.paths)){
   const svg=Icons.markup(name);
   assert.match(svg,/viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"/);
   assert.doesNotMatch(Icons.paths[name],/<(?:svg|script|image|foreignObject)|\b(?:style|transform|href|on\w+)=/i);
 }
 assert.throws(()=>Icons.markup('unknown'));assert.throws(()=>Icons.markup('plus','huge'));
 assert.ok(read('licenses/lucide.txt').includes('Lucide Contributors'));
});
test('source uses registered icons, not duplicate hand-drawn interface SVGs or standalone glyphs',()=>{
 for(const p of ['src/index.html','src/journal.js','src/plans.js','src/map.js','src/measurements.js','src/app-settings.js']){
   const s=read(p);
   for(const m of s.matchAll(/@@icon:([a-z0-9-]+):(detail|action|nav)(?::search-icon)?@@/g))assert.ok(Object.hasOwn(Icons.paths,m[1]),p+' '+m[1]);
   // The floorplan and data-driven recovery map are functional SVG canvases, not icon artwork.
   assert.doesNotMatch(s,/<svg\b(?![^>]*\bid="(?:map|easy-recovery-map)")/i,p);
   assert.doesNotMatch(s,/<button\b[^>]*>\s*[×‹›↔⋯✓+＋−]\s*<\/button>/,p);
 }
 assert.match(read('src/index.html'),/<svg\b[^>]*\bid="easy-recovery-map"/i);
 assert.doesNotMatch(html,/@@icon:[a-z0-9-]+:/);
 for(const [id,name] of [['view-health','utensils'],['view-journal','training'],['view-data','chart-no-axes-column-increasing']]){
   const start=html.indexOf('id="'+id+'"');assert.ok(start>=0);const end=html.indexOf('</button>',start);assert.ok(html.slice(start,end).includes(Icons.markup(name,'nav')),id);
 }
 const css=read('src/styles.css');
 assert.match(css,/\.ep-food-menu>summary::after\{display:none;content:none\}/);
 assert.doesNotMatch(css,/\.ep-plus::|\.ep-select-chevron\{|\.plan-move-mark\{/);
 for(const [n,v] of Object.entries(Icons.sizes))assert.equal((css.match(new RegExp('--ep-icon-'+n+':'+v+'px','g'))||[]).length,1);
 assert.ok(html.includes(Icons.mask('chevron-down')));
 assert.equal(read('docs/icon-reference.html'),Icons.reference());
});
