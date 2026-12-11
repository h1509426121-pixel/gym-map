// Static shell only. Never cache personal data or API requests.
const VERSION='3.9.5',PREFIX='easy-pro-shell-',CACHE=PREFIX+VERSION,META='easy-pro-recovery-v1';
const ROOT=new URL('./',self.registration.scope),SHELL=new URL('index.html',ROOT).href,STATE=new URL('_ep-state',ROOT).href;
const ASSETS=['manifest.webmanifest','gym-icon-192.svg','gym-icon-512.svg'].map(p=>new URL(p,ROOT).href);
const valid=v=>typeof v==='string'&&/^\d+\.\d+\.\d+$/.test(v);
const compare=(a,b)=>{if(!valid(a)||!valid(b))return 0;const x=a.split('.').map(Number),y=b.split('.').map(Number);for(let i=0;i<3;i++)if(x[i]!==y[i])return x[i]>y[i]?1:-1;return 0;};
// AbortSignal.timeout is missing in older Safari and WebView builds; a plain controller keeps the same bound.
function deadline(ms){if(typeof AbortSignal!=='undefined'&&typeof AbortSignal.timeout==='function')return AbortSignal.timeout(ms);const c=new AbortController();setTimeout(()=>c.abort(),ms);return c.signal;}
const fresh=file=>{const u=new URL(file,ROOT);u.searchParams.set('_ep',String(Date.now()));return u;};
async function pageVersion(response){if(!response?.ok||!response.headers.get('content-type')?.includes('text/html'))return '';return (await response.clone().text()).match(/<meta\s+name="easy-pro-version"\s+content="([^"]+)"/)?.[1]||'';}
async function state(){try{return await (await (await caches.open(META)).match(STATE)).json();}catch{return {};}}
async function setState(s){await (await caches.open(META)).put(STATE,new Response(JSON.stringify(s),{headers:{'Content-Type':'application/json'}}));}
// Structured update status: additive to good/previous/pending/blocked so older pages keep working.
async function note(s,patch){const next={...s,update:{...(s.update||{}),...patch,at:Date.now()}};await setState(next);return next;}
async function broadcast(message){try{const all=await self.clients.matchAll({type:'window',includeUncontrolled:true});for(const c of all)c.postMessage(message);}catch{}}
let transition=Promise.resolve();
function serialized(fn){const job=transition.then(fn,fn);transition=job.catch(()=>{});return job;}
// One job per key: a page request and a worker install must never download the same release twice.
const running=new Map();
function once(key,job){if(!running.has(key)){const p=(async()=>{try{return await job();}finally{running.delete(key);}})();running.set(key,p);}return running.get(key);}
let manifestSeen=null;
async function manifest(){
  const now=Date.now();
  if(manifestSeen&&now-manifestSeen.at<5000)return manifestSeen.info;
  return once('manifest',async()=>{
    const m=await fetch(fresh('version.json'),{cache:'no-store',signal:deadline(20000)});
    if(!m.ok)throw Error('manifest');
    const info=await m.json();
    if(!valid(info?.version)||info.schema!==1||!/^[0-9a-f]{64}$/.test(info.sha256||''))throw Error('manifest version');
    manifestSeen={info,at:Date.now()};
    return info;
  });
}
async function cached(v){if(!valid(v)||!await caches.has(PREFIX+v))return null;return (await caches.open(PREFIX+v)).match(SHELL);}
async function checked(response,v,hash){
  if(await pageVersion(response)!==v||!hash||!/^[0-9a-f]{64}$/.test(hash))return false;
  const b=await response.clone().arrayBuffer();
  const got=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),x=>x.toString(16).padStart(2,'0')).join('');
  return got===hash;
}
async function download(v){
  const info=await manifest();
  if(info.version!==v)throw Error('manifest version');
  const existing=await cached(v);
  if(existing&&await checked(existing,v,info.sha256))return existing;
  await once('shell:'+v,async()=>{
    const again=await cached(v);
    if(again&&await checked(again,v,info.sha256))return;
    const r=await fetch(fresh('index.html'),{cache:'no-store',signal:deadline(60000)});
    if(!await checked(r,v,info.sha256))throw Error('integrity');
    await (await caches.open(PREFIX+v)).put(SHELL,r.clone());
  });
  const stored=await cached(v);
  if(!stored||await pageVersion(stored)!==v)throw Error('integrity');
  return stored;
}
async function fallback(s,exclude){
  for(const v of [s.good,s.previous,'3.0.0']){if(v!==exclude){const r=await cached(v);if(r&&await pageVersion(r)===v)return r;}}
  return null;
}
function safePage(){
  return new Response(`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Easy Pro 安全模式</title><style>body{background:#f3f5f9;color:#192334;font:16px system-ui;padding:24px;line-height:1.6}button{font:inherit;padding:12px;margin:8px 4px;border:1px solid #ccc;border-radius:8px}textarea{width:100%;height:45vh}</style><h1>Easy Pro 安全模式</h1><p>未找到可用程序版本。个人数据未被清除。请保留备份，不要卸载软件。</p><button id="backup">显示本机备份</button><button id="retry">重试最新网页</button><textarea id="out" readonly hidden></textarea><p id="status"></p><script>document.querySelector('#backup').onclick=()=>{try{const values={};for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);if(k&&/^(gym-map-|easy-pro-)/.test(k))values[k]=localStorage.getItem(k)}const a=document.querySelector('#out');a.value=JSON.stringify({format:'easy-pro-device-backup',version:1,values},null,2);a.hidden=false;a.select()}catch{document.querySelector('#status').textContent='无法读取本机存储'}};document.querySelector('#retry').onclick=async()=>{try{const r=await fetch('version.json',{cache:'no-store'}),m=await r.json();if(!/^\\d+\\.\\d+\\.\\d+$/.test(m.version))throw Error();const u=new URL(location.href);u.search='';u.searchParams.set('epv',m.version);u.searchParams.set('epforce','1');location.replace(u.href)}catch{document.querySelector('#status').textContent='网络或版本不可用，请保留原数据'}};</script></html>`,{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}});
}
// A slow or interrupted link must not keep the new worker from activating: the shell is fetched lazily
// on the next navigation instead, and the verified stable version stays available meanwhile.
self.addEventListener('install',event=>event.waitUntil((async()=>{
  try{await download(VERSION);}catch(error){const s=await state();await note(s,{phase:'failed',target:VERSION,stage:'install',reason:String(error?.message||'download')});await broadcast({type:'ep-update-status',phase:'failed',target:VERSION,stage:'install',reason:String(error?.message||'download')});}
  try{await (await caches.open(CACHE)).addAll(ASSETS.map(x=>new Request(x,{cache:'reload'})));}catch{}
  await self.skipWaiting();
})()));
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('message',event=>{
  const d=event.data;
  if(d?.type==='ep-update-request'){event.waitUntil((async()=>{const s=await state();try{event.source?.postMessage({type:'ep-update-state',worker:VERSION,state:s});}catch{}})());return;}
  if(d?.type!=='ep-boot-ok'||!valid(d.version)||!event.source?.url||new URL(event.source.url).origin!==ROOT.origin)return;
  event.waitUntil(serialized(async()=>{
    const r=await cached(d.version);if(!r||await pageVersion(r)!==d.version)return;
    const s=await state();
    // Late acknowledgements from old pages cannot change the selected recovery state.
    if(s.good===d.version){await setState({...s,update:{...(s.update||{}),phase:'success',target:d.version,lastOkAt:Date.now(),at:Date.now()}});return;}
    if(s.pending&&s.pending!==d.version)return;
    if(s.good&&s.pending!==d.version)return;
    if(s.blocked===d.version&&s.pending!==d.version)return;
    const previous=s.good||s.previous||((await cached('3.0.0'))&&d.version!=='3.0.0'?'3.0.0':null);
    await setState({good:d.version,previous,blocked:s.blocked===d.version?null:s.blocked,pending:null,update:{...(s.update||{}),phase:'success',target:d.version,reason:null,lastOkAt:Date.now(),at:Date.now()}});
    const keep=new Set([CACHE,PREFIX+d.version,PREFIX+previous]);
    for(const k of await caches.keys())if(k.startsWith(PREFIX)&&!keep.has(k))await caches.delete(k);
    await broadcast({type:'ep-update-status',phase:'success',target:d.version});
  }));
});
self.addEventListener('fetch',event=>{
  const request=event.request;if(request.method!=='GET')return;
  const u=new URL(request.url);if(u.origin!==ROOT.origin)return;
  if(request.mode==='navigate'&&(u.pathname===ROOT.pathname||u.pathname===new URL(SHELL).pathname)){
    event.respondWith(serialized(async()=>{
      let s=await state();const target=u.searchParams.get('epv'),recover=u.searchParams.get('eprecover'),force=u.searchParams.get('epforce')==='1';
      if(recover){
        const excluded=valid(recover)?recover:s.good||s.pending||VERSION;
        const r=await fallback(s,excluded);
        if(r){const v=await pageVersion(r);await setState({good:v,previous:null,blocked:excluded,pending:null,update:{...(s.update||{}),phase:'rollback',target:excluded,restored:v,reason:'recovery',at:Date.now()}});await broadcast({type:'ep-update-status',phase:'rollback',target:excluded,restored:v});return r;}
        await setState({good:null,previous:null,blocked:excluded,pending:null,update:{...(s.update||{}),phase:'failed',target:excluded,reason:'no-stable-version',at:Date.now()}});
        return safePage();
      }
      if(!target){
        const r=await cached(s.good);if(r)return r;
        if(s.blocked===VERSION){return (await fallback(s,VERSION))||safePage();}
        const local=await cached(VERSION);
        if(local){if(s.pending!==VERSION){await setState({...s,pending:VERSION,update:{...(s.update||{}),phase:'ready',target:VERSION,at:Date.now()}});}return local;}
        const prior=await fallback(s);if(prior)return prior;
        try{const r=await download(VERSION);await setState({...s,pending:VERSION,update:{...(s.update||{}),phase:'ready',target:VERSION,reason:null,at:Date.now()}});return r;}
        catch(error){await setState({...s,update:{...(s.update||{}),phase:'failed',target:VERSION,stage:'startup',reason:String(error?.message||'download'),at:Date.now()}});return safePage();}
      }
      // An explicit request may still be blocked; a lower version needs the separate recovery flow, never a silent downgrade.
      if(!valid(target)||(s.blocked===target&&!force)||(compare(target,s.good||VERSION)<0&&!force)){
        await setState({...s,update:{...(s.update||{}),phase:'blocked',target:String(target),at:Date.now()}});
        return (await fallback(s,target))||safePage();
      }
      const attempts=(s.update?.target===target?s.update.attempts||0:0)+1;
      s=await note(s,{phase:'downloading',target,attempts,reason:null,stage:null});
      await broadcast({type:'ep-update-status',phase:'downloading',target});
      try{
        const info=await manifest();
        const r=await download(target);
        await setState({...s,pending:target,update:{...s.update,phase:'installing',target,verified:info.sha256,reason:null,at:Date.now()}});
        await broadcast({type:'ep-update-status',phase:'installing',target,verified:info.sha256});
        return r;
      }catch(error){
        const reason=String(error?.message||'download');
        await setState({...s,update:{...s.update,phase:'failed',target,stage:'download',reason,at:Date.now()}});
        await broadcast({type:'ep-update-status',phase:'failed',target,stage:'download',reason});
        return (await fallback(s))||(await cached(VERSION))||safePage();
      }
    }));return;
  }
  if(ASSETS.includes(u.href))event.respondWith((async()=>{const c=await caches.open(CACHE),r=await c.match(request);return r||await fetch(request);})());
});
