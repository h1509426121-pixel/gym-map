import {readFileSync} from 'node:fs';
import {readSource} from './source-bundle.mjs';
const read = p => readFileSync(new URL(p, import.meta.url), 'utf8');
const css=readSource('src/styles.css').replace(/\/\*[\s\S]*?\*\//g,'');
const tokens=read('../src/typography.css');
// Every font declaration must resolve through a semantic role token; raw scale tokens are no longer accepted.
const roles={"font-size":/^var\(--ep-role-[a-z-]+-size\)$|^inherit$/,"font-weight":/^var\(--ep-weight-role-[a-z-]+\)$|^inherit$/,"line-height":/^var\(--ep-leading-role-[a-z-]+\)$|^inherit$/,"letter-spacing":/^var\(--ep-tracking-[a-z-]+\)$|^inherit$/,"font-family":/^var\(--ep-font-family\)$|^inherit$/,"font":/^inherit$|^var\(--ep-diagnostic-font\)$/};
export function checkTypography(){
  const defined=new Set([...tokens.matchAll(/(--ep-[a-z-]+)\s*:/g)].map(m=>m[1]));
  for(const m of css.matchAll(/(?:^|[;{])\s*(font-size|font-weight|line-height|letter-spacing|font-family|font)\s*:\s*([^;}]+)/gm)){
    const value=m[2].trim().replace(/\s*!important$/,'');
    if(!roles[m[1]].test(value))throw new Error('Typography must use semantic role tokens: '+m[1]+': '+value);
    for(const x of value.matchAll(/var\((--ep-[a-z-]+)\)/g))if(!defined.has(x[1]))throw new Error('Undefined typography token: '+x[1]);
  }
  if(/(?:^|[{}])\s*(?:html|body|:root)\s*\{[^}]*font-variant-numeric\s*:\s*tabular-nums/m.test(css))throw new Error('Tabular numerals must be scoped to data.');
}
checkTypography();

const bindings=JSON.parse(read('../docs/design/typography-roles.json'));
const roleMarker='/* Typography role bindings — sole owner of the migrated selectors. */';
const source=readSource('src/styles.css');
if(source.split(roleMarker).length!==2)throw new Error('Missing unique typography role block');
const block=source.split(roleMarker)[1].split('/* Selected controls')[0];
for(const [role,selectors] of Object.entries(bindings)){
  const expected=selectors.join(',')+'{font-size:var(--ep-role-'+role+'-size);font-weight:var(--ep-weight-role-'+role+');line-height:var(--ep-leading-role-'+role+');letter-spacing:var(--ep-tracking-normal)}';
  if(!block.includes(expected))throw new Error('Missing typography role binding: '+role);
}
// Every binding added after the documented roles must still apply one complete role (size, weight, leading, tracking).
for(const m of block.matchAll(/([^{}]+)\{([^{}]*)\}/g)){
  const props=[...m[2].matchAll(/(?:^|[;])\s*(font-size|font-weight|line-height|letter-spacing)\s*:/g)].map(x=>x[1]);
  if(props.length&&props.length!==4)throw new Error('Incomplete typography role binding: '+m[1].trim());
}

const svg=read('../floorplan.svg');
for(const m of svg.matchAll(/<text\b([^>]*)>/g))if(!/data-map-text-role="(?:code|area|name|structure|auxiliary)"/.test(m[1]))throw new Error('Unclassified map label');
const journal=readSource('src/journal.js');
if(/context\.font\s*=\s*['"]\d+px/.test(journal)||/'font-size':\s*(?:9|10)\b/.test(journal))throw new Error('Hard-coded chart font');
