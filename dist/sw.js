// Static shell only. Never cache personal data or API requests.
const VERSION='3.8.50',PREFIX='easy-pro-shell-',CACHE=PREFIX+VERSION,META='easy-pro-recovery-v1';
const ROOT=new URL('./',self.registration.scope),SHELL=new URL('index.html',ROOT).href,STATE=new URL('_ep-state',ROOT).href;
const ASSETS=['manifest.webmanifest','gym-icon-192.svg','gym-icon-512.svg'].map(p=>new URL(p,ROOT).href);
const valid=v=>typeof v==='string'&&/^\d+\.\d+\.\d+$/.test(v);
async function pageVersion(response){if(!response?.ok||!response.headers.get('content-type')?.includes('text/html'))return '';return (await response.clone().text()).match(/<meta\s+name="easy-pro-version"\s+content="([^"]+)"/)?.[1]||'';}
async function state(){try{return await (await (await caches.open(META)).match(STATE)).json();}catch{return {};}}
async function setState(s){await (await caches.open(META)).put(STATE,new Response(JSON.stringify(s),{headers:{'Content-Type':'application/json'}}));}
let transition=Promise.resolve();
function serialized(fn){const job=transition.then(fn,fn);transition=job.catch(()=>{});return job;}
async function cached(v){if(!valid(v)||!await caches.has(PREFIX+v))return null;return (await caches.open(PREFIX+v)).match(SHELL);}
async function checked(response,v,hash){
  if(await pageVersion(response)!==v||!hash||!/^[0-9a-f]{64}$/.test(hash))return false;
  const b=await response.clone().arrayBuffer();
  const got=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),x=>x.toString(16).padStart(2,'0')).join('');
  return got===hash;
}
async function download(v){
  const fresh=file=>{const u=new URL(file,ROOT);u.searchParams.set('_ep',String(Date.now()));return u;};
  const m=await fetch(fresh('version.json'),{cache:'no-store',signal:AbortSignal.timeout(20000)});
  if(!m.ok)throw Error('manifest');
  const info=await m.json();if(info.version!==v||info.schema!==1)throw Error('manifest version');
  const existing=await cached(v);
  if(existing&&await checked(existing,v,info.sha256))return existing;
  const r=await fetch(fresh('index.html'),{cache:'no-store',signal:AbortSignal.timeout(25000)});
  if(!await checked(r,v,info.sha256))throw Error('integrity');
  await (await caches.open(PREFIX+v)).put(SHELL,r.clone());return r;
}
async function fallback(s,exclude){
  for(const v of [s.good,s.previous,'3.0.0']){if(v!==exclude){const r=await cached(v);if(r&&await pageVersion(r)===v)return r;}}
  return null;
}
function safePage(){
  return new Response(`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Easy Pro 安全模式</title><style>body{background:#f3f5f9;color:#192334;font:16px system-ui;padding:24px;line-height:1.6}button{font:inherit;padding:12px;margin:8px 4px;border:1px solid #ccc;border-radius:8px}textarea{width:100%;height:45vh}</style><h1>Easy Pro 安全模式</h1><p>未找到可用程序版本。个人数据未被清除。请保留备份，不要卸载软件。</p><button id="backup" hidden>显示本机备份</button><button id="retry">重试最新网页</button><textarea id="out" readonly hidden></textarea><p id="status" role="status"></p><script>
const backup=document.querySelector('#backup'),status=document.querySelector('#status');
let accountMode=true;
try{const flag=new URL(location.href).searchParams.get('epaccount');accountMode=flag==='1'||(flag!=='0'&&localStorage.getItem('easy-pro-account-opt-in')==='1');}catch{}
if(accountMode)status.textContent='联网验证账户后，可在设置中导出个人备份。';
else{
  backup.hidden=false;
  backup.onclick=()=>{try{const values={};for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);if(k&&/^(gym-map-|easy-pro-)/.test(k)&&!/^easy-pro-account-(scope:|v2:)/.test(k))values[k]=localStorage.getItem(k)}const a=document.querySelector('#out');a.value=JSON.stringify({format:'easy-pro-device-backup',version:1,values},null,2);a.hidden=false;a.select()}catch{status.textContent='无法读取本机存储'}};
}
document.querySelector('#retry').onclick=async()=>{try{const r=await fetch('version.json',{cache:'no-store'}),m=await r.json();if(!/^\\d+\\.\\d+\\.\\d+$/.test(m.version))throw Error();const u=new URL(location.href);u.searchParams.delete('eprecover');u.searchParams.set('epv',m.version);u.searchParams.set('epforce','1');location.replace(u.href)}catch{status.textContent='网络或版本不可用，请保留原数据'}};
</script></html>`,{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}});
}
self.addEventListener('install',event=>event.waitUntil((async()=>{await download(VERSION);await (await caches.open(CACHE)).addAll(ASSETS.map(x=>new Request(x,{cache:'reload'})));await self.skipWaiting();})()));
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('message',event=>{
  const d=event.data;
  if(d?.type!=='ep-boot-ok'||!valid(d.version)||!event.source?.url||new URL(event.source.url).origin!==ROOT.origin)return;
  event.waitUntil(serialized(async()=>{
    const r=await cached(d.version);if(!r||await pageVersion(r)!==d.version)return;
    const s=await state();
    // Late acknowledgements from old pages cannot change the selected recovery state.
    if(s.good===d.version)return;
    if(s.pending&&s.pending!==d.version)return;
    if(s.good&&s.pending!==d.version)return;
    if(s.blocked===d.version&&s.pending!==d.version)return;
    const previous=s.good||s.previous||((await cached('3.0.0'))&&d.version!=='3.0.0'?'3.0.0':null);
    await setState({good:d.version,previous,blocked:s.blocked===d.version?null:s.blocked,pending:null});
    const keep=new Set([CACHE,PREFIX+d.version,PREFIX+previous]);
    for(const k of await caches.keys())if(k.startsWith(PREFIX)&&!keep.has(k))await caches.delete(k);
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
        if(r){const v=await pageVersion(r);await setState({good:v,previous:null,blocked:excluded,pending:null});return r;}
        await setState({good:null,previous:null,blocked:excluded,pending:null});return safePage();
      }
      if(!target){
        const r=await cached(s.good);if(r)return r;
        if(s.blocked===VERSION){return (await fallback(s,VERSION))||safePage();}
        const local=await cached(VERSION);
        if(local){if(s.pending!==VERSION)await setState({...s,pending:VERSION});return local;}
        const prior=await fallback(s);if(prior)return prior;
        try{const r=await download(VERSION);await setState({...s,pending:VERSION});return r;}catch{return safePage();}
      }
      if(!valid(target)||(s.blocked===target&&!force)){return (await fallback(s,target))||safePage();}
      try{const r=await download(target);await setState({...s,pending:target});return r;}catch{return (await fallback(s))||(await cached(VERSION))||safePage();}
    }));return;
  }
  if(ASSETS.includes(u.href))event.respondWith((async()=>{const c=await caches.open(CACHE),r=await c.match(request);return r||await fetch(request);})());
});
