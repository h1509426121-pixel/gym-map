import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const css=readFileSync(new URL('../src/styles.css',import.meta.url),'utf8');
test('one canonical visual token system, no retired aliases',()=>{
  const tokens={'title-size':'1.625rem','section-size':'1.125rem','body-size':'1rem','meta-size':'.8125rem','tap':'44px','primary-tap':'48px','fast':'120ms','normal':'150ms','disclosure':'180ms'};
  for(const [name,value] of Object.entries(tokens)){
    const matches=[...css.matchAll(new RegExp('--ep-'+name+'\\s*:\\s*([^;}]+)','g'))];
    assert.equal(matches.length,1,name+' must have exactly one definition');
    assert.equal(matches[0][1].trim(),value,name);
  }
  assert.doesNotMatch(css,/--ep-(?:space-[1-4]|radius|text|secondary|title|panel)(?![\w-])/);
});
test('high-frequency controls consume the shared touch target token',()=>{
  for(const selector of ['.ep-warmup-btn','.ep-alt-switch','#journal-source-label','.measure-metric-select']){
    const definitions=css.split('\n').filter(line=>line.trimStart().startsWith(selector+'{'));
    assert.equal(definitions.length,1,selector+' base rule must be unique');
    const rule=definitions[0].split('}')[0];
    assert.ok(rule.includes('min-height:var(--ep-tap)'),selector);
  }
  assert.match(css,/\.details-footer #record-equipment\s*\{[^}]*min-height:\s*var\(--ep-primary-tap\)/);
});
