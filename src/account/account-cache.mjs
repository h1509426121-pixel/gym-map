// Isolated staging adapter. Do not mount in the legacy journal or import legacy
// localStorage. The host must lock its UI on auth changes and before logout.
// No credentials or tokens are persisted by this adapter.
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const kinds=new Set(['profile','movement','set','activity','backup','health','measurement']);
const prefix='easy-pro-account-v2:';
const clone=value=>JSON.parse(JSON.stringify(value));
const fail=code=>Object.assign(new Error(code),{code});
const integer=n=>Number.isSafeInteger(n)&&n>=0;
const keyOf=(kind,id)=>JSON.stringify([kind,id]);
function assertOwner(owner){if(typeof owner!=='string'||!UUID.test(owner))throw fail('INVALID_OWNER');return owner.toLowerCase();}
function validateItem(item){
  if(!item||!kinds.has(item.kind)||typeof item.item_id!=='string'||!item.item_id.length||item.item_id.length>250||typeof item.deleted!=='boolean')throw fail('INVALID_ITEM');
  if(!item.deleted&&(!item.payload||typeof item.payload!=='object'||Array.isArray(item.payload)||Object.hasOwn(item.payload,'owner_id')||Object.hasOwn(item.payload,'user_id')))throw fail('INVALID_PAYLOAD');
}
function empty(owner){return {schema:1,owner_id:owner,cursor:0,rows:{},pending:{}};}
function readState(storage,key,owner){
  const raw=storage.getItem(key);
  if(raw===null)return empty(owner);
  let s;try{s=JSON.parse(raw);}catch{throw fail('CACHE_UNREADABLE');}
  if(!s||s.schema!==1||s.owner_id!==owner||!integer(s.cursor)||!s.rows||Array.isArray(s.rows)||typeof s.rows!=='object'||!s.pending||Array.isArray(s.pending)||typeof s.pending!=='object')throw fail('CACHE_UNREADABLE');
  for(const [k,row] of Object.entries(s.rows)){
    validateItem(row);if(k!==keyOf(row.kind,row.item_id)||!integer(row.seq)||row.seq===0)throw fail('CACHE_UNREADABLE');
  }
  for(const [k,op] of Object.entries(s.pending)){
    validateItem(op);if(k!==keyOf(op.kind,op.item_id)||!integer(op.expected_seq)||(op.attempted!==undefined&&typeof op.attempted!=='boolean'))throw fail('CACHE_UNREADABLE');
    if(op.journal_version!==undefined&&typeof op.journal_version!=='string')throw fail('CACHE_UNREADABLE');
    if(op.lineage!==undefined&&typeof op.lineage!=='string')throw fail('CACHE_UNREADABLE');
  }
  if(s.acknowledged!==undefined){
    if(!s.acknowledged||Array.isArray(s.acknowledged)||typeof s.acknowledged!=='object')throw fail('CACHE_UNREADABLE');
    for(const [key,ack] of Object.entries(s.acknowledged)){
      let pair;try{pair=JSON.parse(key);}catch{throw fail('CACHE_UNREADABLE');}
      if(!Array.isArray(pair)||pair.length!==2||!kinds.has(pair[0])||typeof pair[1]!=='string'||
        (typeof ack!=='string'&&(!ack||typeof ack.version!=='string'||!integer(ack.seq)||
          (ack.lineage!==undefined&&typeof ack.lineage!=='string'))))
        throw fail('CACHE_UNREADABLE');
    }
  }
  return s;
}
// Pin the exact access token to the RPC. A changing SDK session must never
// cause an operation prepared for A to be submitted with B's credentials.
export function createPinnedAccountTransport({url,publishableKey,auth,fetcher=fetch}){
  const origin=new URL(url);
  if(origin.protocol!=='https:'||origin.username||origin.password||origin.pathname!=='/'||origin.search||origin.hash)throw fail('INVALID_API_ORIGIN');
  if(typeof publishableKey!=='string'||!publishableKey)throw fail('INVALID_API_KEY');
  return async function transport(owner,method,args,signal){
    owner=assertOwner(owner);
    if(!['easy_v2_pull','easy_v2_push','easy_v2_health_read','easy_v2_legacy_upgrade'].includes(method))throw fail('INVALID_METHOD');
    signal?.throwIfAborted();
    const sessionResult=await auth.getSession();
    if(sessionResult.error)throw sessionResult.error;
    const session=sessionResult.data?.session;
    if(!session||session.user?.id?.toLowerCase()!==owner||typeof session.access_token!=='string')throw fail('SESSION_CHANGED');
    const token=session.access_token;
    const identity=await auth.getUser(token);
    if(identity.error){
      if([401,403].includes(identity.error.status)||identity.error.code==='session_not_found')throw fail('SESSION_REQUIRED');
      throw identity.error;
    }
    if(identity.data?.user?.id?.toLowerCase()!==owner)throw fail('SESSION_CHANGED');
    const response=await fetcher(new URL('/rest/v1/rpc/'+method,origin),{
      method:'POST',headers:{apikey:publishableKey,Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(args),cache:'no-store',
      signal:signal?AbortSignal.any([signal,AbortSignal.timeout(20000)]):AbortSignal.timeout(20000)
    });
    if(!response.ok){let code='SYNC_FAILED';try{const e=await response.json();if(e.code==='40001')code='SYNC_CONFLICT';else if(String(e.message??'').includes('CURSOR_RESET_REQUIRED'))code='CURSOR_RESET_REQUIRED';else if(response.status===401||response.status===403)code='SESSION_REQUIRED';}catch{}throw fail(code);}
    const result=await response.json();
    if(result?.owner_id!==owner)throw fail('OWNER_MISMATCH');
    return result;
  };
}
// Each write stores rows, pending operations and pull cursor together. A quota
// error must reject the operation; never acknowledge an unpersisted local write.
// Cross-tab writes require Web Locks (or an explicitly supplied equivalent).
export function createAccountCache({owner,storage,transport,locks=globalThis.navigator?.locks}){
  owner=assertOwner(owner);
  if(!storage||typeof transport!=='function'||typeof locks?.request!=='function')throw fail('SAFE_STORAGE_UNAVAILABLE');
  const key=prefix+owner;
  let active=true;
  const check=()=>{if(!active)throw fail('SESSION_CHANGED');};
  const locked=fn=>locks.request(key,{mode:'exclusive'},async()=>{check();return fn();});
  const load=()=>readState(storage,key,owner);
  function save(s){check();storage.setItem(key,JSON.stringify(s));}
  function rememberAcknowledgement(state,key,version,seq,lineage){
    if(version)(state.acknowledged??={})[key]={version,seq,lineage};
  }
  function snapshot(s){
    const rows={...s.rows};
    for(const [k,op] of Object.entries(s.pending))rows[k]={...op,seq:s.rows[k]?.seq??0};
    return {owner_id:owner,cursor:s.cursor,pending:Object.keys(s.pending).length,items:clone(Object.values(rows).filter(x=>!x.deleted))};
  }
  return Object.freeze({
    owner,
    inspect:()=>locked(()=>snapshot(load())),
    // Read-only view of the confirmed rows and the exact pending operations.
    // Used by the business layer to merge server state without inventing a
    // second queue: the cache stays the only owner of expected_seq.
    read:()=>locked(()=>{const s=load();return {cursor:s.cursor,rows:clone(s.rows),pending:clone(s.pending)};}),
    pendingKeys:()=>locked(()=>Object.keys(load().pending).map(key=>{const [kind,item_id]=JSON.parse(key);return `${kind}:${item_id}`;})),
    acknowledgements:()=>locked(()=>Object.fromEntries(Object.entries(load().acknowledged??{}).map(([key,ack])=>{
      const [kind,itemId]=JSON.parse(key);
      return [`${kind}:${itemId}`,typeof ack==='string'?{version:ack}:ack];
    }))),
    // Drop one pending operation without touching confirmed rows. Only the
    // conflict resolver uses this after duplicating a local version.
    discard:(kind,item_id)=>locked(()=>{
      if(!kinds.has(kind)||typeof item_id!=='string')throw fail('INVALID_ITEM');
      const s=load(),k=keyOf(kind,item_id);
      if(s.pending[k]){delete s.pending[k];save(s);}
      return snapshot(s);
    }),
    stage:(item,journalVersion,revision)=>locked(()=>{
      validateItem(item);const s=load(),k=keyOf(item.kind,item.item_id),existing=s.pending[k],base=s.rows[k];
      const ack=s.acknowledged?.[k];
      if(journalVersion&&(ack?.version??ack)===journalVersion)return {...snapshot(s),alreadyAcknowledged:true};
      if(revision&&(!integer(revision.baseSeq)||typeof revision.lineage!=='string'))throw fail('INVALID_REVISION');
      // A timed-out request may have committed on the server. Keep its exact
      // operation until the server acknowledges an idempotent retry; never
      // cancel an uncertain create or overwrite its original revision.
      if(existing?.attempted)throw fail('SYNC_PENDING_RETRY');
      if(item.deleted&&!base&&!existing)throw fail('UNKNOWN_DELETE');
      if(item.deleted&&!base&&existing){
        delete s.pending[k];rememberAcknowledgement(s,k,journalVersion,0);save(s);
        return {...snapshot(s),alreadyAcknowledged:true};
      }
      s.pending[k]={kind:item.kind,item_id:item.item_id,deleted:item.deleted,payload:item.deleted?{}:clone(item.payload),expected_seq:revision?.baseSeq??existing?.expected_seq??base?.seq??0};
      if(journalVersion)s.pending[k].journal_version=journalVersion;
      if(revision)s.pending[k].lineage=revision.lineage;
      save(s);return snapshot(s);
    }),
    pull:()=>locked(async()=>{
      let s=load(),pages=0,reset=false;
      while(true){
        let r;
        try{r=await transport(owner,'easy_v2_pull',{p_since:s.cursor,p_limit:100});}
        catch(error){
          if(error?.code==='CURSOR_RESET_REQUIRED'&&!reset){reset=true;s.cursor=0;save(s);continue;}
          throw error;
        }
        check();
        if(r?.owner_id!==owner||!integer(r.server_seq)||r.server_seq<s.cursor||typeof r.has_more!=='boolean'||!Array.isArray(r.items)||r.items.length>100)throw fail('INVALID_PULL');
        let last=s.cursor;
        for(const row of r.items){
          validateItem(row);
          if(!integer(row.seq)||row.seq<=last)throw fail('INVALID_PULL');
          last=row.seq;const k=keyOf(row.kind,row.item_id);
          s.rows[k]=clone(row);
          // Keep the user's uncommitted overlay and its ORIGINAL revision.
          // A conflicting edit is never silently rebased onto the new server row.
        }
        if(last!==r.server_seq||(r.has_more&&last===s.cursor))throw fail('INVALID_PULL');
        s.cursor=r.server_seq;save(s);
        if(!r.has_more)return snapshot(s);
        if(++pages>=50)throw fail('PULL_PAGE_LIMIT');
      }
    }),
    push:()=>locked(async()=>{
      const s=load(),ops=[],wireOps=[];
      const encoder=new TextEncoder();
      let bytes=0;
      for(const pending of Object.values(s.pending).slice(0,100)){
        const {attempted,journal_version,lineage,...wire}=pending;
        const size=encoder.encode(JSON.stringify(wire)).length;
        if(ops.length&&bytes+size>450000)break;
        ops.push(pending);wireOps.push(wire);bytes+=size;
      }
      if(!ops.length)return snapshot(s);
      // Persist delivery uncertainty BEFORE dispatch, including across reloads.
      // An unsuccessful persistence must prevent the outbound request.
      for(const op of ops)op.attempted=true;
      save(s);
      const r=await transport(owner,'easy_v2_push',{p_ops:clone(wireOps)});check();
      if(r?.owner_id!==owner||!Array.isArray(r.applied)||r.applied.length!==ops.length)throw fail('INVALID_PUSH');
      const ack=new Map();
      for(const a of r.applied){
        if(!a||!kinds.has(a.kind)||typeof a.item_id!=='string'||!integer(a.seq)||a.seq===0)throw fail('INVALID_PUSH');
        const k=keyOf(a.kind,a.item_id);if(ack.has(k))throw fail('INVALID_PUSH');ack.set(k,a.seq);
      }
      for(const op of ops){
        const k=keyOf(op.kind,op.item_id),seq=ack.get(k);
        if(!seq||seq<op.expected_seq)throw fail('INVALID_PUSH');
        s.rows[k]={kind:op.kind,item_id:op.item_id,payload:op.payload,deleted:op.deleted,seq};delete s.pending[k];
        rememberAcknowledgement(s,k,op.journal_version,seq,op.lineage);
      }
      // Never advance the pull cursor on push; earlier unseen rows still matter.
      save(s);return snapshot(s);
    }),
    invalidate(){active=false;},
    clearForLogout:()=>locked(()=>{
      const s=load();
      if(Object.keys(s.pending).length)throw fail('UNSYNCED_CHANGES');
      storage.removeItem(key);active=false;
    })
  });
}
