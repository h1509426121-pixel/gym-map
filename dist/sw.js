// Static shell only. Never cache personal data or API requests.
const VERSION='3.1.0',PREFIX='easy-pro-shell-',CACHE=PREFIX+VERSION,META='easy-pro-recovery-v1';
const ROOT=new URL('./',self.registration.scope),SHELL=new URL('index.html',ROOT).href,STATE=new URL('_ep-state',ROOT).href;
const ASSETS=['manifest.webmanifest','gym-icon-192.svg','gym-icon-512.svg'].map(p=>new URL(p,ROOT).href);
const valid=v=>typeof v==='string'&&/^\d+\.\d+\.\d+$/.test(v);
async function pageVersion(response){if(!response?.ok||!response.headers.get('content-type')?.includes('text/html'))return '';return (await response.clone().text()).match(/<meta\s+name="easy-pro-version"\s+content="([^"]+)"/)?.[1]||'';}
async function state(){try{return await (await (await caches.open(META)).match(STATE)).json();}catch{return {};}}
async function setState(s){await (await caches.open(META)).put(STATE,new Response(JSON.stringify(s),{headers:{'Content-Type':'application/json'}}));}
async function cached(v){if(!valid(v))return null;return (await caches.open(PREFIX+v)).match(SHELL);}
async function checked(response,v,hash){
  if(await pageVersion(response)!==v)return false;
  if(!hash||!/^[0-9a-f]{64}$/.test(hash))return false;
  const b=await response.clone().arrayBuffer();
  const got=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),x=>x.toString(16).padStart(2,'0')).join('');
  return got===hash;
}
async function download(request,v){
  const m=await fetch(new URL('version.json',ROOT),{cache:'no-store',signal:AbortSignal.timeout(5000)});
  if(!m.ok)throw Error('manifest');
  const info=await m.json();if(info.version!==v||info.schema!==1)throw Error('manifest version');
  const r=await fetch(request,{cache:'no-store',signal:AbortSignal.timeout(5000)});
  if(!await checked(r,v,info.sha256))throw Error('integrity');
  await (await caches.open(PREFIX+v)).put(SHELL,r.clone());return r;
}
async function fallback(s,exclude){
  for(const v of [s.good,s.previous]){if(v!==exclude){const r=await cached(v);if(r&&await pageVersion(r)===v)return r;}}
  // Legacy 3.0 cache was not boot-acknowledged but is compatible with schema 1.
  const legacy=await cached('3.0.0');if(exclude!=='3.0.0'&&legacy&&await pageVersion(legacy)==='3.0.0')return legacy;
  return null;
}
self.addEventListener('install',event=>event.waitUntil((async()=>{
  await download(SHELL,VERSION);
  await (await caches.open(CACHE)).addAll(ASSETS.map(x=>new Request(x,{cache:'reload'})));
  await self.skipWaiting();
})()));
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('message',event=>{
  const d=event.data;
  if(d?.type!=='ep-boot-ok'||!valid(d.version)||!event.source?.url||new URL(event.source.url).origin!==ROOT.origin)return;
  event.waitUntil((async()=>{
    const r=await cached(d.version);if(!r||await pageVersion(r)!==d.version)return;
    const s=await state();
    if(s.good!==d.version){const old=s.good;await setState({good:d.version,previous:old||s.previous||((await cached('3.0.0'))&&d.version!=='3.0.0'?'3.0.0':null),blocked:s.blocked===d.version?null:s.blocked});}
    const next=await state(),keep=new Set([CACHE,PREFIX+next.good,PREFIX+next.previous]);
    for(const k of await caches.keys())if(k.startsWith(PREFIX)&&!keep.has(k))await caches.delete(k);
  })());
});
self.addEventListener('fetch',event=>{
  const request=event.request;if(request.method!=='GET')return;
  const u=new URL(request.url);if(u.origin!==ROOT.origin)return;
  if(request.mode==='navigate'&&(u.pathname===ROOT.pathname||u.pathname===new URL(SHELL).pathname)){
    event.respondWith((async()=>{
      const s=await state(),target=u.searchParams.get('epv'),recover=u.searchParams.has('eprecover');
      if(recover){const excluded=s.good||target||VERSION;const r=await fallback(s,excluded);if(r){const v=await pageVersion(r);await setState({good:v,previous:null,blocked:excluded});return r;}const local=await cached(VERSION);return local||Response.error();}
      if(!target){
        const r=await cached(s.good);if(r)return r;
        const local=await cached(VERSION);if(local)return local;
        const prior=await fallback(s);if(prior)return prior;
        try{return await download(SHELL,VERSION);}catch{return Response.error();}
      }
      if(s.blocked===target){const r=await fallback(s,target);if(r)return r;}
      try{return await download(SHELL,target);}catch{return (await fallback(s))||(await cached(VERSION))||Response.error();}
    })());return;
  }
  if(ASSETS.includes(u.href))event.respondWith((async()=>{const c=await caches.open(CACHE),r=await c.match(request);return r||await fetch(request);})());
});
