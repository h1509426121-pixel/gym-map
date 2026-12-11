import {readFileSync,readdirSync,statSync} from 'node:fs';
import {readSource} from './source-bundle.mjs';

// Typography gate. src/styles/typography-roles.css is the sole owner of every
// font-size / font-weight / line-height / letter-spacing / font-family / font
// declaration; docs/design/typography-roles.json registers each rule, the
// documented exceptions and the dynamic (JavaScript) font writes.
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const TYPO=['font-size','font-weight','line-height','letter-spacing','font-family','font'];
const ROLE_PROPS=['font-size','font-weight','line-height','letter-spacing'];
const ROLE_TOKEN={'font-size':r=>`--ep-role-${r}-size`,'font-weight':r=>`--ep-weight-role-${r}`,'line-height':r=>`--ep-leading-role-${r}`,'letter-spacing':()=>'--ep-tracking-normal'};
const MARKER='/* Typography role bindings — sole owner of every typography declaration; see docs/design/typography-roles.json. */';

function parse(source){
  const src=source.replace(/\/\*[\s\S]*?\*\//g,'');
  const rules=[],stack=[];let buf='';
  for(let i=0;i<src.length;i++){
    const ch=src[i];
    if(ch==='"'||ch==="'"){const q=ch;let j=i+1;while(j<src.length&&src[j]!==q){if(src[j]==='\\')j++;j++;}buf+=src.slice(i,j+1);i=j;continue;}
    if(ch==='{'){const head=buf.trim();buf='';stack.push(head.startsWith('@')?{at:head}:{sel:head,decls:[]});continue;}
    if(ch===';'){const top=stack[stack.length-1];if(top?.decls&&buf.trim()){const m=/^([a-z-]+)\s*:\s*([\s\S]+)$/.exec(buf.trim());if(m)top.decls.push({prop:m[1],value:m[2].trim()});}buf='';continue;}
    if(ch==='}'){
      const top=stack[stack.length-1];
      if(top?.decls&&buf.trim()){const m=/^([a-z-]+)\s*:\s*([\s\S]+)$/.exec(buf.trim());if(m)top.decls.push({prop:m[1],value:m[2].trim()});}
      buf='';const done=stack.pop();
      if(done?.decls)rules.push({sel:done.sel,at:stack.filter(s=>s.at).map(s=>s.at).join(' '),decls:done.decls});
      continue;
    }
    buf+=ch;
  }
  return rules;
}
const norm=s=>s.replace(/\s+/g,'').replace(/['"]/g,'');
const ruleText=b=>{
  const selectors=b.selectors.join(',');
  const declarations=b.role
    ?ROLE_PROPS.filter(p=>b.properties.includes(p)).map(p=>`${p}:var(${ROLE_TOKEN[p](b.role)})`)
    :TYPO.filter(p=>Object.hasOwn(b.declarations,p)).map(p=>`${p}:${b.declarations[p]}`);
  const rule=selectors+'{'+declarations.join(';')+'}';
  return b.context?b.context+'{'+rule+'}':rule;
};
function* walk(dir){
  for(const name of readdirSync(dir)){
    const path=new URL(name,dir);
    if(statSync(path).isDirectory())yield* walk(new URL(name+'/',dir));
    else if(/\.(?:js|mjs)$/.test(name))yield path;
  }
}

export function checkTypography(){
  const tokens=read('src/typography.css');
  const defined=new Set([...tokens.matchAll(/(--ep-[a-z-]+)\s*:/g)].map(m=>m[1]));
  const registry=JSON.parse(read('docs/design/typography-roles.json'));
  if(!Array.isArray(registry.bindings)||!registry.bindings.length)throw new Error('Typography registry is empty');

  // 1. the role file is exactly the registry, in cascade order.
  const roleSource=read('src/styles/typography-roles.css');
  if(roleSource.split(MARKER).length!==2)throw new Error('Missing unique typography role block');
  if(!readSource('src/styles.css').includes(roleSource.trimEnd()))throw new Error('Typography role block is not part of the assembled stylesheet');
  const actual=parse(roleSource).filter(r=>r.decls.some(d=>TYPO.includes(d.prop))).map(r=>(r.at?r.at+'{':'')+r.sel+'{'+TYPO.filter(p=>r.decls.some(d=>d.prop===p)).map(p=>p+':'+r.decls.find(d=>d.prop===p).value).join(';')+'}'+(r.at?'}':''));
  const expected=registry.bindings.map(ruleText);
  if(actual.length!==expected.length)throw new Error(`Typography role block has ${actual.length} rules, the registry declares ${expected.length}`);
  for(let i=0;i<expected.length;i++)if(actual[i]!==expected[i])throw new Error(`Typography rule ${i+1} differs from the registry: ${actual[i]} / ${expected[i]}`);

  // 2. every role and every exception token exists.
  for(const b of registry.bindings){
    if(b.role){
      if(!b.properties?.length)throw new Error('Typography role binding needs properties: '+b.selectors.join(','));
      for(const p of b.properties)if(!ROLE_PROPS.includes(p))throw new Error('Unsupported role property: '+p);
      for(const p of ['font-size','font-weight','line-height'])if(!defined.has(ROLE_TOKEN[p](b.role)))throw new Error('Undefined typography role token: '+ROLE_TOKEN[p](b.role));
      continue;
    }
    if(!b.reason)throw new Error('Typography exception needs a reason: '+b.selectors.join(','));
    for(const [p,v] of Object.entries(b.declarations)){
      if(!TYPO.includes(p))throw new Error('Unsupported typography property: '+p);
      if(v==='inherit')continue;
      const m=/^var\((--ep-[a-z-]+)\)$/.exec(v);
      if(!m||!defined.has(m[1]))throw new Error('Typography exception must use a defined token: '+p+': '+v);
      if(p==='font-family'&&m[1]!=='--ep-font-family')throw new Error('font-family must use --ep-font-family: '+b.selectors.join(','));
      if(p==='font'&&m[1]!=='--ep-diagnostic-font')throw new Error('font shorthand must use --ep-diagnostic-font: '+b.selectors.join(','));
      if(ROLE_PROPS.includes(p)&&!b.coordinate)throw new Error('Only coordinate typography may bypass a role: '+p+' in '+b.selectors.join(','));
    }
  }

  // 3. no typography declaration outside the role file, and no duplicate declaration.
  const dir=new URL('../src/styles/',import.meta.url);
  for(const name of readdirSync(dir)){
    if(!name.endsWith('.css')||name==='typography-roles.css')continue;
    for(const r of parse(readFileSync(new URL(name,dir),'utf8')))for(const d of r.decls)if(TYPO.includes(d.prop))throw new Error('Typography must live in typography-roles.css: src/styles/'+name+' '+r.sel+'{'+d.prop+'}');
  }
  const seen=new Map();
  for(const r of parse(roleSource))for(const s of r.sel.split(','))for(const d of r.decls){
    if(!TYPO.includes(d.prop))continue;
    const key=norm(r.at)+'|'+norm(s)+'|'+d.prop;
    if(seen.has(key))throw new Error('Duplicate typography declaration: '+r.sel+'{'+d.prop+'}');
    seen.set(key,r.sel);
  }

  // 4. inline styles in the document.
  const html=read('src/index.html');
  for(const m of html.matchAll(/\sstyle\s*=\s*"([^"]*)"/g))for(const r of parse('x{'+m[1]+'}'))for(const d of r.decls)if(TYPO.includes(d.prop))throw new Error('Inline font style must use the role table: '+m[1]);
  for(const m of html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g))for(const r of parse(m[1]))for(const d of r.decls)if(TYPO.includes(d.prop))throw new Error('Inline font declaration must use the role table: '+r.sel+'{'+d.prop+'}');

  // 5. dynamic font writes in src JavaScript must be registered.
  const writes=[/\.(?:fontSize|fontWeight|fontFamily|lineHeight|letterSpacing|font)\s*=[^=]/,/setProperty\(\s*['"](?:font-size|font-weight|font-family|font|line-height|letter-spacing)['"]/,/['"](?:font-size|font-weight|font-family|font|line-height|letter-spacing)['"]\s*:/,/\.cssText\s*=[^;]*font/];
  const dynamic=registry.dynamic||[];
  for(const file of walk(new URL('../src/',import.meta.url))){
    const relative=file.pathname.slice(new URL('../',import.meta.url).pathname.length);
    if(relative.startsWith('src/vendor/'))continue;
    const lines=readFileSync(file,'utf8').split('\n');
    lines.forEach((line,index)=>{
      for(const pattern of writes){
        if(!pattern.test(line))continue;
        if(!dynamic.some(d=>d.file===relative&&new RegExp(d.match).test(line)))throw new Error(`Unregistered dynamic font write: ${relative}:${index+1} ${line.trim()}`);
      }
    });
  }

  // 6. retained guards.
  const css=readSource('src/styles.css').replace(/\/\*[\s\S]*?\*\//g,'');
  if(/(?:^|[{}])\s*(?:html|body|:root)\s*\{[^}]*font-variant-numeric\s*:\s*tabular-nums/m.test(css))throw new Error('Tabular numerals must be scoped to data.');
  const svg=read('floorplan.svg');
  for(const m of svg.matchAll(/<text\b([^>]*)>/g))if(!/data-map-text-role="(?:code|area|name|structure|auxiliary)"/.test(m[1]))throw new Error('Unclassified map label');
  const journal=readSource('src/journal.js');
  if(/context\.font\s*=\s*['"]\d+px/.test(journal)||/'font-size':\s*(?:9|10)\b/.test(journal))throw new Error('Hard-coded chart font');
}
checkTypography();
