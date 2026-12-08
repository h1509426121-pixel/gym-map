import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {checkTypography} from '../scripts/check-typography.mjs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('typography has one token owner and no ad hoc interface CSS styles',()=>{
 const css=read('src/styles.css'),tokens=read('src/typography.css');
 checkTypography(css,tokens);
 assert.ok(read('dist/index.html').includes(tokens.trimEnd()));
 assert.match(css,/font-family:\s*var\(--ep-font-family\)/);
 assert.match(tokens,/--ep-body-size:1rem/);
 assert.match(tokens,/--ep-title-size:1.75rem/);
 assert.match(css,/font-variant-numeric:tabular-nums/);
 for(const invalid of ['.x{font-size:.79rem}', '.x{font-weight:635}', '.x{line-height:1.25}', '.x{letter-spacing:-.04em}', '.x{font-family:Arial}', '.x{font:12px sans-serif}', ':root{--ep-body-size:2rem}', '.x{font-size:var(--ep-missing-size)}'])assert.throws(()=>checkTypography(invalid,tokens));
});
