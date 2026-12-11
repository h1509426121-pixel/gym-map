import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {readSource} from '../scripts/source-bundle.mjs';
const css=readSource('src/styles.css');
const typography=readFileSync(new URL('../src/typography.css',import.meta.url),'utf8');
const combined=css+'\n'+typography;
test('one canonical visual token system, no retired aliases',()=>{
  const tokens={'title-size':'1.75rem','section-size':'1.125rem','body-size':'1rem','meta-size':'0.8125rem','small-size':'0.75rem','action-size':'0.875rem','metric-small-size':'1.25rem','metric-medium-size':'1.5rem','metric-large-size':'2rem','weight-regular':'400','weight-medium':'500','weight-semibold':'600','weight-bold':'700','leading-single':'1','leading-tight':'1.2','leading-compact':'1.35','leading-body':'1.5','leading-relaxed':'1.6','tracking-normal':'0','tap':'44px','primary-tap':'48px','fast':'100ms','normal':'180ms','disclosure':'180ms','navigation':'240ms','milestone':'480ms'};
  for(const [name,value] of Object.entries(tokens)){
    const matches=[...combined.matchAll(new RegExp('--ep-'+name+'\\s*:\\s*([^;}]+)','g'))];
    assert.equal(matches.length,1,name+' must have exactly one definition');
    assert.equal(matches[0][1].trim(),value,name);
    if(/(?:size|weight|leading|tracking)(?:-|$)/.test(name))assert.match(typography,new RegExp('--ep-'+name+'\\s*:'));
  }
  assert.doesNotMatch(combined,/--ep-(?:space-[1-4]|radius|text|secondary|title|panel)(?![\w-])/);
});
test('high-frequency controls consume the shared touch target token',()=>{
  for(const selector of ['.ep-alt-switch','#journal-source-label','.measure-metric-select']){
    const definitions=css.split('\n').filter(line=>line.trimStart().startsWith(selector+'{'));
    assert.equal(definitions.length,1,selector+' base rule must be unique');
    const rule=definitions[0].split('}')[0];
    assert.ok(rule.includes('min-height:var(--ep-tap)'),selector);
  }
  assert.match(css,/\.details-footer #record-equipment\s*\{[^}]*min-height:\s*var\(--ep-primary-tap\)/);
});

test('typography guard rejects raw or undefined declarations in the main stylesheet',async()=>{ await import('../scripts/check-typography.mjs'); });

test('retired legacy stylesheets never return',()=>{
  assert.doesNotMatch(readFileSync(new URL('../src/styles.css',import.meta.url),'utf8'),/legacy/);
  for(const name of ['daily-legacy.css','scheme-c-legacy.css'])assert.equal(existsSync(new URL('../src/styles/'+name,import.meta.url)),false,name);
  assert.match(css,/\.journal-quiet\{font-size:var\(--ep-role-action-size\)/,'secondary buttons take the action role');
});

test('semantic roles, independent SVG labels and chart typography',()=>{const roles=JSON.parse(readFileSync(new URL('../docs/design/typography-roles.json',import.meta.url),'utf8'));assert.ok(Object.keys(roles).length>=20);assert.doesNotMatch(css,/body\s*\{[^}]*font-variant-numeric\s*:\s*tabular-nums/);const floor=readFileSync(new URL('../floorplan.svg',import.meta.url),'utf8');assert.equal([...floor.matchAll(/<text\b/g)].length,[...floor.matchAll(/<text data-map-text-role=/g)].length);assert.match(css,/html\[data-ep-large-type=true\]/);});
