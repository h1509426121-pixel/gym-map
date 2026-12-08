import {readFileSync} from 'node:fs';
const read = p => readFileSync(new URL(p, import.meta.url), 'utf8');
const css=read('../src/styles.css').replace(/\/\*[\s\S]*?\*\//g,'');
const tokens=read('../src/typography.css');
const roles={"font-size":/^var\(--ep-[a-z-]+-size\)$|^inherit$/,"font-weight":/^var\(--ep-weight-[a-z-]+\)$|^inherit$/,"line-height":/^var\(--ep-leading-[a-z-]+\)$|^inherit$/,"letter-spacing":/^var\(--ep-tracking-[a-z-]+\)$|^inherit$/,"font-family":/^var\(--ep-font-family\)$|^inherit$/,"font":/^inherit$|^var\(--ep-diagnostic-font\)$/};
export function checkTypography(){
  const defined=new Set([...tokens.matchAll(/(--ep-[a-z-]+)\s*:/g)].map(m=>m[1]));
  for(const m of css.matchAll(/(?:^|[;{])\s*(font-size|font-weight|line-height|letter-spacing|font-family|font)\s*:\s*([^;}]+)/gm)){
    const value=m[2].trim().replace(/\s*!important$/,'');
    if(!roles[m[1]].test(value))throw new Error('Typography must use semantic tokens: '+m[1]+': '+value);
    for(const x of value.matchAll(/var\((--ep-[a-z-]+)\)/g))if(!defined.has(x[1]))throw new Error('Undefined typography token: '+x[1]);
  }
  if(/:root\s*\{[^}]*font-variant-numeric\s*:\s*tabular-nums/.test(css))throw new Error('Tabular numerals must be scoped to data.');
}
checkTypography();
