// Cache the static app shell only. Personal data and API calls are never cached here.
const CACHE='easy-pro-shell-3.0.0';
const ROOT=new URL('./',self.registration.scope);
const SHELL=new URL('index.html',ROOT).href;
const ASSETS=['index.html','manifest.webmanifest','gym-icon-192.svg','gym-icon-512.svg'].map(p=>new URL(p,ROOT).href);
const VERSION='3.0.0';
async function pageVersion(response){
  if(!response?.ok||!response.headers.get('content-type')?.includes('text/html'))return '';
  const html=await response.clone().text();
  return html.match(/<meta\s+name="easy-pro-version"\s+content="([^"]+)"/)?.[1]||'';
}
self.addEventListener('install',event=>event.waitUntil((async()=>{
  const c=await caches.open(CACHE);
  const response=await fetch(SHELL,{cache:'reload'});
  if(await pageVersion(response)!==VERSION)throw Error('Incomplete deployment: keep previous worker and shell');
  await c.put(SHELL,response);
  await c.addAll(ASSETS.filter(x=>x!==SHELL).map(x=>new Request(x,{cache:'reload'})));
  await self.skipWaiting();
})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  for(const k of await caches.keys())if(k.startsWith('easy-pro-shell-')&&k!==CACHE)await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('fetch',event=>{
  const request=event.request;
  if(request.method!=='GET')return;
  const url=new URL(request.url);
  if(url.origin!==ROOT.origin)return;
  if(request.mode==='navigate'&&(url.pathname===ROOT.pathname||url.pathname===new URL(SHELL).pathname)){
    event.respondWith((async()=>{
      const c=await caches.open(CACHE),cached=await c.match(SHELL),target=url.searchParams.get('epv');
      // Normal startup renders local content immediately; the UI checks for updates independently.
      if(!target&&cached)return cached;
      // Explicit updates must bypass the cache and verify the requested version.
      try{
        const response=await fetch(request,{cache:'no-store',signal:AbortSignal.timeout(5000)});
        const received=await pageVersion(response);
        if(received&&(!target||received===target)){await c.put(SHELL,response.clone());return response;}
        return cached||response;
      }catch{return cached||Response.error();}
    })());return;
  }
  if(ASSETS.includes(url.href)&&url.href!==SHELL)event.respondWith((async()=>{const cached=await caches.match(request);if(cached)return cached;try{return await fetch(request);}catch{return Response.error();}})());
});
