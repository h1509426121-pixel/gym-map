// Cache only the public, static application shell, never API calls or personal records.
const CACHE='easy-pro-shell-2.3.0';
const ROOT=new URL('./',self.registration.scope);
const SHELL=new URL('index.html',ROOT).href;
const ASSETS=['index.html','manifest.webmanifest','gym-icon-192.svg','gym-icon-512.svg'].map(p=>new URL(p,ROOT).href);
self.addEventListener('install',event=>event.waitUntil((async()=>{const c=await caches.open(CACHE);await c.addAll(ASSETS);await self.skipWaiting();})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{for(const k of await caches.keys())if(k.startsWith('easy-pro-shell-')&&k!==CACHE)await caches.delete(k);await self.clients.claim();})()));
self.addEventListener('fetch',event=>{
  const request=event.request;
  if(request.method!=='GET')return;
  const url=new URL(request.url);
  if(url.origin!==ROOT.origin)return;
  if(request.mode==='navigate'&&(url.pathname===ROOT.pathname||url.pathname===new URL(SHELL).pathname)){
    event.respondWith((async()=>{const c=await caches.open(CACHE);try{const response=await fetch(request,{cache:'no-cache',signal:AbortSignal.timeout(3500)});if(response.ok&&response.headers.get('content-type')?.includes('text/html')){await c.put(SHELL,response.clone());return response;}const cached=await c.match(SHELL);return cached||response;}catch{const cached=await c.match(SHELL);return cached||Response.error();}})());return;
  }
  if(ASSETS.includes(url.href)&&url.href!==SHELL)event.respondWith((async()=>{try{const response=await fetch(request);if(response.ok)return response;}catch{}return (await caches.match(request))||Response.error();})());
});
