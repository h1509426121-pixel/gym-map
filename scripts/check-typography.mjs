// Shared build gate for interface CSS; map geometry and emergency boot are separate.
export function checkTypography(css,tokens){
 const clean=s=>s.replace(/\/\*[\s\S]*?\*\//g,'');
 const declared=new Set([...clean(tokens).matchAll(/(--ep-[\w-]+)\s*:/g)].map(m=>m[1]));
 const source=clean(css);
 const props={
  'font-size':/^var\(--ep-(?:type-marker|[\w-]+-size)\)$|^inherit$/,
  'font-weight':/^var\(--ep-weight-(?:regular|medium|semibold|bold)\)$|^inherit$/,
  'line-height':/^var\(--ep-leading-[\w-]+\)$|^inherit$|^normal$/,
  'letter-spacing':/^var\(--ep-tracking-(?:normal|number)\)$|^normal$|^inherit$/,
  'font-family':/^var\(--ep-font-family\)$|^monospace$|^inherit$/,
  'font':/^inherit$/
 };
 for(const [p,rule] of Object.entries(props)){
  const rx=new RegExp('(?<![-\\w])'+p+'\\s*:\\s*([^;}]+)','g');
  for(const m of source.matchAll(rx)){
   const value=m[1].trim();
   if(!rule.test(value))throw Error('Typography: '+p+' uses '+value);
   const token=value.match(/^var\((--ep-[\w-]+)\)$/)?.[1];
   if(token&&!declared.has(token))throw Error('Typography: missing token '+token);
  }
 }
 for(const name of declared)if(new RegExp('(?<![\\w-])'+name+'\\s*:').test(source))throw Error('Typography: duplicate owner '+name);
 if(/:root\s*\{\s*font-variant-numeric\s*:\s*tabular-nums/.test(source))throw Error('Typography: tabular numbers must be scoped');
}
