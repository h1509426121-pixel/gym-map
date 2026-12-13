// Isolated staging adapter. Do not mount in the legacy journal or import legacy
// localStorage. The host must lock its UI on auth changes and before logout.
// No credentials or tokens are persisted by this adapter.
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const kinds=new Set(['profile','movement','set','activity','backup','health','measurement']);
const prefix='easy-pro-account-v2:';
// One page is requested explicitly. A server that ignores the limit must still be
// readable: the response is bounded by a hard ceiling instead of being rejected.
const PULL_LIMIT=100;
const MAX_PULL_ITEMS=1000;
// Rows this device could not read are preserved verbatim for review. They are
// never applied and never silently dropped.
const REJECTED_LIMIT=50;
const clone=value=>JSON.parse(JSON.stringify(value));
const fail=code=>Object.assign(new Error(code),{code});
const integer=n=>Number.isSafeInteger(n)&&n>=0;
const keyOf=(kind,id)=>JSON.stringify([kind,id]);
function assertOwner(owner){if(typeof owner!=='string'||!UUID.test(owner))throw fail('INVALID_OWNER');return owner.toLowerCase();}
function validateItem(item){
  if(!item||!kinds.has(item.kind)||typeof item.item_id!=='string'||!item.item_id.length||item.item_id.length>250||typeof item.deleted!=='boolean')throw fail('INVALID_ITEM');
  if(!item.deleted&&(!item.payload||typeof item.payload!=='object'||Array.isArray(item.payload)||Object.hasOwn(item.payload,'owner_id')||Object.hasOwn(item.payload,'user_id')))throw fail('INVALID_PAYLOAD');
}
function empty(owner){return {schema:1,owner_id:owner,cursor:0,rows:{},pending:{},conflicts:{},recycle:{},rejected:[],undelivered:0};}
// A row the client cannot read is kept with its reason. The page it arrived on is
// still applied, so one unreadable record can never hide an entire account.
function rememberRejected(s,row,reason){
  const list=Array.isArray(s.rejected)?s.rejected:[];
  let body;try{body=clone(row);}catch{body=null;}
  list.push({reason:String(reason),at:Date.now(),row:body});
  s.rejected=list.slice(-REJECTED_LIMIT);
}
// Conflict records are persisted inside the same owner-scoped cache. They are
// never inferred from DOM state and never keyed by a mutable natural key alone:
// the key is the exact [kind,item_id] pair that identifies the pending operation.
const CONFLICT_STATUSES=new Set(['open','resolved']);
const CONFLICT_REASONS=new Set(['CONCURRENT_UPDATE','DELETE_VS_UPDATE','NATURAL_KEY','UNSUPPORTED']);
const CONFLICT_CHOICES=new Set(['keep_both','keep_local','keep_server','retain']);
const NATURAL=new Set(['body:','plan:']);
function conflictError(code){return fail(code);}
function emitConflict(type,owner_id,id,openCount){
  const detail={type,owner_id,id:id??'',openCount};
  try{globalThis.dispatchEvent?.(new CustomEvent('easy-sync-conflict',{detail}));}catch{}
}
function conflictReason(op,row){
  if(op.deleted||row?.deleted)return 'DELETE_VS_UPDATE';
  if(op.kind==='activity'&&[...NATURAL].some(prefix=>String(op.item_id).startsWith(prefix)))return 'NATURAL_KEY';
  return 'CONCURRENT_UPDATE';
}
function validConflict(record,owner){
  if(!record||typeof record!=='object'||Array.isArray(record))return false;
  if(record.key!==keyOf(record.kind,record.item_id)||record.owner_id!==owner)return false;
  if(!CONFLICT_STATUSES.has(record.status)||!CONFLICT_REASONS.has(record.reason))return false;
  if(!integer(record.created_at)||!integer(record.updated_at)||!integer(record.base_seq)||!integer(record.server_seq))return false;
  for(const side of ['local','server']){
    const snap=record[side];
    if(!snap||typeof snap!=='object'||typeof snap.available!=='boolean')return false;
    if(!availableSide(snap))continue;
    if(snap.kind!==record.kind||snap.item_id!==record.item_id||typeof snap.deleted!=='boolean')return false;
  }
  if(!availableSide(record.local)&&!availableSide(record.server))return false;
  if(record.resolution!==undefined&&record.resolution!==null){
    const r=record.resolution;
    if(!r||typeof r!=='object'||!CONFLICT_CHOICES.has(r.choice)||!integer(r.at))return false;
    if(r.result_item_id!==undefined&&typeof r.result_item_id!=='string')return false;
    if(r.archived!==undefined&&typeof r.archived!=='boolean')return false;
    if(r.note!==undefined&&typeof r.note!=='string')return false;
  }
  return true;
}
function availableSide(snap){return snap?.available===true;}
const isPlain=value=>Boolean(value)&&typeof value==='object'&&!Array.isArray(value);
function canonical(value){
  if(Array.isArray(value))return value.map(canonical);
  if(!isPlain(value))return value;
  return Object.fromEntries(Object.keys(value).sort().map(key=>[key,canonical(value[key])]));
}
const sameValue=(a,b)=>JSON.stringify(canonical(a))===JSON.stringify(canonical(b));
// Write markers are not user data: both devices always advance them, so they
// never decide a merge and never turn a lossless merge into a conflict.
const VOLATILE_KEYS=new Set(['updatedAt','updated_at']);
// Three-way merge of one record. It returns null unless the result provably
// keeps every change from both sides: a key both sides changed differently is
// never guessed, and nothing is overwritten silently.
function mergeThreeWay(base,local,server){
  if(!isPlain(base)||!isPlain(local)||!isPlain(server))return null;
  const out={};
  for(const key of new Set([...Object.keys(base),...Object.keys(local),...Object.keys(server)])){
    const b=base[key],l=local[key],s=server[key];
    const localChanged=!sameValue(b,l),serverChanged=!sameValue(b,s);
    if(VOLATILE_KEYS.has(key)){out[key]=localChanged?l:s;continue;}
    if(localChanged&&serverChanged){
      if(!sameValue(l,s))return null;
      out[key]=l;
    }else if(localChanged)out[key]=l;
    else out[key]=s;
  }
  return out;
}
function conflictSummary(record,row){
  return {id:record.key,key:record.key,kind:record.kind,item_id:record.item_id,status:record.status,
    reason:record.reason,stale:Boolean(row&&record.server?.available&&row.seq!==record.server.seq),
    created_at:record.created_at,updated_at:record.updated_at,base_seq:record.base_seq,server_seq:record.server_seq,
    hasResolution:Boolean(record.resolution)};
}
function conflictDetail(record,row){
  return Object.assign(conflictSummary(record,row),{owner_id:record.owner_id,
    local:clone(record.local),server:clone(record.server),resolution:record.resolution?clone(record.resolution):null});
}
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
    if(op.conflicted!==undefined&&typeof op.conflicted!=='boolean')throw fail('CACHE_UNREADABLE');
    if(op.base_payload!==undefined&&op.base_payload!==null&&!isPlain(op.base_payload))throw fail('CACHE_UNREADABLE');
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
  if(s.recycle!==undefined){
    if(!s.recycle||Array.isArray(s.recycle)||typeof s.recycle!=='object')throw fail('CACHE_UNREADABLE');
    for(const [k,body] of Object.entries(s.recycle)){
      let pair;try{pair=JSON.parse(k);}catch{throw fail('CACHE_UNREADABLE');}
      if(!Array.isArray(pair)||pair.length!==2||!kinds.has(pair[0])||typeof pair[1]!=='string')throw fail('CACHE_UNREADABLE');
      if(!body||typeof body!=='object'||Array.isArray(body))throw fail('CACHE_UNREADABLE');
    }
  }
  if(s.conflicts!==undefined){
    if(!s.conflicts||Array.isArray(s.conflicts)||typeof s.conflicts!=='object')throw fail('CACHE_UNREADABLE');
    for(const [k,record] of Object.entries(s.conflicts))if(k!==record?.key||!validConflict(record,owner))throw fail('CACHE_UNREADABLE');
  }
  if(s.rejected!==undefined){
    if(!Array.isArray(s.rejected)||s.rejected.length>REJECTED_LIMIT)throw fail('CACHE_UNREADABLE');
    for(const entry of s.rejected)if(!entry||typeof entry!=='object'||Array.isArray(entry)||typeof entry.reason!=='string'||!integer(entry.at))throw fail('CACHE_UNREADABLE');
  }
  if(s.undelivered!==undefined&&!integer(s.undelivered))throw fail('CACHE_UNREADABLE');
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
    if(!['easy_v2_pull','easy_v2_push','easy_v2_health_read','easy_v2_legacy_upgrade','easy_v2_purge'].includes(method))throw fail('INVALID_METHOD');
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
// Cross-tab writes use Web Locks when the device exposes them. An embedded WebView
// without the API must still be able to sync, so it falls back to a per-page serial
// queue: one page never interleaves two operations on the same owner, and the server
// still enforces expected_seq, so a cross-tab race can only surface as a conflict.
export function createAccountCache({owner,storage,transport,locks=globalThis.navigator?.locks}){
  owner=assertOwner(owner);
  if(!storage||typeof transport!=='function')throw fail('SAFE_STORAGE_UNAVAILABLE');
  const key=prefix+owner;
  let active=true;
  const check=()=>{if(!active)throw fail('SESSION_CHANGED');};
  const hasLocks=typeof locks?.request==='function';
  let tail=Promise.resolve();
  const locked=fn=>{
    if(hasLocks)return locks.request(key,{mode:'exclusive'},async()=>{check();return fn();});
    const run=tail.then(async()=>{check();return fn();});
    tail=run.catch(()=>{});
    return run;
  };
  const load=()=>readState(storage,key,owner);
  function save(s){check();storage.setItem(key,JSON.stringify(s));}
  function rememberAcknowledgement(state,key,version,seq,lineage){
    if(version)(state.acknowledged??={})[key]={version,seq,lineage};
  }
  function snapshot(s){
    const rows={...s.rows};
    for(const [k,op] of Object.entries(s.pending))rows[k]={...op,seq:s.rows[k]?.seq??0};
    return {owner_id:owner,cursor:s.cursor,pending:Object.keys(s.pending).length,
      rejected:Array.isArray(s.rejected)?s.rejected.length:0,
      undelivered:integer(s.undelivered)?s.undelivered:0,
      items:clone(Object.values(rows).filter(x=>!x.deleted))};
  }
  // One pass over the pending operations whose expected revision no longer
  // matches the confirmed row. `auto` enables the provably lossless cases:
  // an operation the server already holds is acknowledged, and a three-way
  // merge that keeps every change from both sides replaces the local version.
  // Everything else is persisted as a conflict with both versions and paused.
  function reconcile(s,now,auto){
    const raised=[],merged=[];
    let dirty=false;
    for(const [k,op] of Object.entries(s.pending)){
      const row=s.rows[k];
      if(!row||row.seq===op.expected_seq)continue;
      if((op.attempted||auto)&&row.deleted===op.deleted&&sameValue(row.payload,op.payload)){
        rememberAcknowledgement(s,k,op.journal_version,row.seq,op.lineage);
        delete s.pending[k];dirty=true;
        continue;
      }
      if(auto&&!op.deleted&&!row.deleted&&op.base_payload&&!s.conflicts?.[k]){
        const next=mergeThreeWay(op.base_payload,op.payload,row.payload);
        if(next){
          merged.push({key:k,kind:op.kind,item_id:op.item_id,payload:clone(next),seq:row.seq,
            local:clone(op.payload),server:clone(row.payload),base:clone(op.base_payload)});
          op.payload=clone(next);op.expected_seq=row.seq;delete op.conflicted;dirty=true;
          continue;
        }
      }
      if(s.conflicts?.[k]){op.conflicted=true;continue;}
      const local={available:true,kind:op.kind,item_id:op.item_id,deleted:op.deleted,
        payload:clone(op.payload),expected_seq:op.expected_seq};
      if(op.journal_version!==undefined)local.journal_version=op.journal_version;
      if(op.lineage!==undefined)local.lineage=op.lineage;
      if(op.attempted!==undefined)local.attempted=op.attempted;
      const server=row?{available:true,kind:row.kind,item_id:row.item_id,deleted:row.deleted,
        payload:clone(row.payload),seq:row.seq}:{available:false};
      const record={key:k,id:k,owner_id:owner,kind:op.kind,item_id:op.item_id,status:'open',
        reason:conflictReason(op,row),created_at:now,updated_at:now,base_seq:op.expected_seq,
        server_seq:row?.seq??0,local,server,resolution:null};
      (s.conflicts??={})[k]=record;
      op.conflicted=true;dirty=true;
      raised.push(conflictDetail(record,row));
    }
    if(dirty)save(s);
    if(raised.length){
      const count=Object.values(s.conflicts??{}).filter(x=>x.status==='open').length;
      queueMicrotask(()=>emitConflict('conflict-raised',owner,raised[0].id,count));
    }
    if(merged.length)queueMicrotask(()=>emitConflict('conflict-auto-merged',owner,merged[0].key,merged.length));
    return {raised,merged};
  }
  return Object.freeze({
    owner,
    inspect:()=>locked(()=>snapshot(load())),
    // Read-only view of the confirmed rows and the exact pending operations.
    // Used by the business layer to merge server state without inventing a
    // second queue: the cache stays the only owner of expected_seq.
    read:()=>locked(()=>{const s=load();return {cursor:s.cursor,rows:clone(s.rows),pending:clone(s.pending),
      rejected:Array.isArray(s.rejected)?s.rejected.length:0,undelivered:integer(s.undelivered)?s.undelivered:0};}),
    pendingKeys:()=>locked(()=>Object.keys(load().pending).map(key=>{const [kind,item_id]=JSON.parse(key);return `${kind}:${item_id}`;})),
    acknowledgements:()=>locked(()=>Object.fromEntries(Object.entries(load().acknowledged??{}).map(([key,ack])=>{
      const [kind,itemId]=JSON.parse(key);
      return [`${kind}:${itemId}`,typeof ack==='string'?{version:ack}:ack];
    }))),
    // ---- Conflict subsystem ------------------------------------------------
    // Conflicts are raised only after the server refused a write with a stale
    // revision. Both versions are snapshotted before any local mutation; the
    // conflicting pending operation stays queued but is marked as conflicted so
    // it is not retried until a user explicitly resolves it.
    conflictList:()=>locked(()=>{
      const s=load();
      return Object.values(s.conflicts??{}).sort((a,b)=>a.created_at-b.created_at||(a.key<b.key?-1:1))
        .map(record=>conflictSummary(record,s.rows[record.key]));
    }),
    conflictDetail:(id)=>locked(()=>{
      if(typeof id!=='string'||!id)throw conflictError('CONFLICT_NOT_FOUND');
      const s=load(),record=s.conflicts?.[id];
      if(!record||record.owner_id!==owner)throw conflictError('CONFLICT_NOT_FOUND');
      return conflictDetail(record,s.rows[id]);
    }),
    conflictSnapshots:(id)=>locked(()=>{
      if(typeof id!=='string'||!id)throw conflictError('CONFLICT_NOT_FOUND');
      const s=load(),record=s.conflicts?.[id];
      if(!record||record.owner_id!==owner)throw conflictError('CONFLICT_NOT_FOUND');
      return {local:clone(record.local),server:clone(record.server)};
    }),
    conflictRefresh:(id)=>locked(()=>{
      if(typeof id!=='string'||!id)throw conflictError('CONFLICT_NOT_FOUND');
      const s=load(),record=s.conflicts?.[id];
      if(!record||record.owner_id!==owner)throw conflictError('CONFLICT_NOT_FOUND');
      return conflictDetail(record,s.rows[id]);
    }),
    // Called by the sync loop after SYNC_CONFLICT. It snapshots every pending
    // operation whose expected revision no longer matches the confirmed row,
    // and pauses those operations so unrelated writes keep syncing. Raising is
    // idempotent: repeated calls never overwrite an existing snapshot.
    conflictRaiseAll:()=>locked(()=>reconcile(load(),Date.now(),false).raised),
    // Same pass with automatic handling of the cases that are provably lossless:
    // an operation the server already holds is acknowledged, and a three-way
    // merge that keeps every change from both sides replaces the local version.
    // Anything else is still raised for a human decision.
    conflictReconcile:()=>locked(()=>reconcile(load(),Date.now(),true)),
    // Apply a user decision. Resolved conflicts return the stored result without
    // touching the queue again (idempotent). Stale conflicts are never written.
    conflictResolve:(id,choice)=>locked(()=>{
      if(typeof id!=='string'||!id)throw conflictError('CONFLICT_NOT_FOUND');
      if(!CONFLICT_CHOICES.has(choice))throw conflictError('CONFLICT_UNSUPPORTED_CHOICE');
      const s=load(),record=s.conflicts?.[id];
      if(!record||record.owner_id!==owner)throw conflictError('CONFLICT_NOT_FOUND');
      if(record.status==='resolved')return {ok:true,conflict:conflictDetail(record,s.rows[id])};
      const row=s.rows[id],op=s.pending[id];
      if(row&&row.seq!==record.server_seq)throw conflictError('CONFLICT_STALE');
      if(!op&&choice!=='retain'&&choice!=='keep_server')throw conflictError('CONFLICT_NO_PENDING');
      const now=Date.now();
      let result_item_id,note='';
      const natural=op?.kind==='activity'&&[...NATURAL].some(prefix=>String(op.item_id).startsWith(prefix));
      // If an uncertain push already committed the local version under some
      // id, keep_both must not create a second copy. Detect that by exact
      // payload equality against any live server row of the same kind.
      const localJson=op&&!op.deleted?JSON.stringify(op.payload):null;
      const alreadySurvives=localJson!==null&&Object.entries(s.rows).some(([k,row])=>
        k!==id&&row.kind===op.kind&&!row.deleted&&JSON.stringify(row.payload)===localJson);
      // keep_both writes the local version under a fresh id, so a deleted
      // server row is safe: the original id stays tombstoned and is not revived.
      if(choice==='keep_both'&&op&&!op.deleted&&!natural&&!alreadySurvives){
        // Copy the local version under a fresh stable id so both versions can
        // coexist on the server without overwriting a confirmed row.
        result_item_id=`conflict:${owner.slice(0,8)}:${now.toString(36)}`;
        const copy={kind:op.kind,item_id:result_item_id,deleted:false,payload:clone(op.payload)};
        if(copy.payload&&typeof copy.payload==='object'&&!Array.isArray(copy.payload))copy.payload.id=result_item_id;
        s.pending[keyOf(copy.kind,copy.item_id)]={...copy,expected_seq:0};
        delete s.pending[id];
        note='本地版本已另存为新记录，服务器原记录保留';
      }else if(choice==='keep_both'){
        if(alreadySurvives&&op){delete s.pending[id];note='本地版本已在云端保留，无需重复新建；双方版本归档于冲突记录';}
        else note='双方版本已归档；自然键或删除不能安全改 ID，不自动覆盖';
      }else if(choice==='keep_local'){
        if(row?.deleted&&!op?.deleted)throw conflictError('CONFLICT_DELETION_REVIVAL');
        if(!op)throw conflictError('CONFLICT_NO_PENDING');
        op.expected_seq=row?.seq??0;
        delete op.conflicted;
        note='本地版本按当前服务器修订重新入队';
      }else if(choice==='keep_server'){
        if(op)delete s.pending[id];
        note='本地待同步版本已放弃，服务器版本保留';
      }else{
        note='保持冲突状态，等待后续确认';
      }
      record.resolution={choice,at:now,note};
      if(result_item_id)record.resolution.result_item_id=result_item_id;
      if(choice==='keep_both'&&!result_item_id)record.resolution.archived=true;
      if(choice!=='retain')record.status='resolved';
      record.updated_at=now;
      save(s);
      const count=Object.values(s.conflicts).filter(x=>x.status==='open').length;
      queueMicrotask(()=>emitConflict('conflict-resolved',owner,id,count));
      return {ok:true,conflict:conflictDetail(record,s.rows[id])};
    }),
    conflictClearResolved:()=>locked(()=>{
      const s=load();let cleared=0;
      for(const [k,record] of Object.entries(s.conflicts??{}))if(record.status==='resolved'){delete s.conflicts[k];cleared++;}
      if(cleared){save(s);queueMicrotask(()=>emitConflict('conflicts-cleared',owner,'',0));}
      return cleared;
    }),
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
      // A conflicted operation is paused until the user decides. Re-staging the
      // same journal outbox entry must not re-arm it or overwrite its snapshot.
      if(existing?.conflicted)return {...snapshot(s),conflictPaused:true};
      // A resolved conflict owns this key. Re-staging the same local version under
      // the original id would resurrect exactly what the user decided against.
      const resolved=s.conflicts?.[k];
      if(resolved?.status==='resolved'&&resolved.resolution?.choice!=='keep_local')
        return {...snapshot(s),conflictResolved:resolved.resolution?.choice??'resolved'};
      // A timed-out request may have committed on the server. Keep its exact
      // operation until the server acknowledges an idempotent retry; never
      // cancel an uncertain create or overwrite its original revision.
      if(existing?.attempted)throw fail('SYNC_PENDING_RETRY');
      if(item.deleted&&!base&&!existing)throw fail('UNKNOWN_DELETE');
      if(item.deleted&&!base&&existing){
        delete s.pending[k];rememberAcknowledgement(s,k,journalVersion,0);save(s);
        return {...snapshot(s),alreadyAcknowledged:true};
      }
      if(item.deleted&&base&&!base.deleted)(s.recycle??={})[k]=clone(base.payload);
      s.pending[k]={kind:item.kind,item_id:item.item_id,deleted:item.deleted,payload:item.deleted?{}:clone(item.payload),expected_seq:revision?.baseSeq??existing?.expected_seq??base?.seq??0};
      if(journalVersion)s.pending[k].journal_version=journalVersion;
      if(revision)s.pending[k].lineage=revision.lineage;
      // The confirmed version this edit was based on. It is kept for a later
      // lossless three-way merge and never sent to the server.
      const basePayload=existing?.base_payload!==undefined?existing.base_payload:(base?clone(base.payload):null);
      if(basePayload!==null&&basePayload!==undefined)s.pending[k].base_payload=basePayload;
      save(s);return snapshot(s);
    }),
    // Reading is never allowed to leave the device with less than the server
    // delivered. Every validated page is persisted before the next request, a row
    // this client cannot read is preserved for review instead of discarding the
    // whole page, and the cursor only ever advances to a row that actually arrived.
    pull:()=>locked(async()=>{
      let s=load(),pages=0,reset=false,rebuilt=false,stale=false;
      while(true){
        // A cache that claims to have consumed rows while holding none can only
        // answer with an empty page forever. Re-read this account once from zero;
        // every row is idempotent, so nothing can be duplicated by doing so.
        if(!rebuilt&&s.cursor>0&&!Object.keys(s.rows).length){rebuilt=true;s.cursor=0;save(s);}
        let r;
        try{r=await transport(owner,'easy_v2_pull',{p_since:s.cursor,p_limit:PULL_LIMIT});}
        catch(error){
          if(error?.code==='CURSOR_RESET_REQUIRED'&&!reset){reset=true;s.cursor=0;save(s);continue;}
          throw error;
        }
        check();
        if(r?.owner_id!==owner||!integer(r.server_seq)||typeof r.has_more!=='boolean'||!Array.isArray(r.items)||r.items.length>MAX_PULL_ITEMS)throw fail('INVALID_PULL');
        // A sequence that moved backwards means the server no longer holds rows this
        // device was told about. One restart from zero is safe; a second is a fault.
        if(r.server_seq<s.cursor){
          if(stale)throw fail('INVALID_PULL');
          stale=true;s.cursor=0;save(s);continue;
        }
        const before=s.cursor;
        let last=s.cursor;
        for(const row of r.items){
          if(!integer(row?.seq)||row.seq<=last){
            // Keep what this page already delivered, then refuse the rest of it.
            save(s);throw fail('INVALID_PULL');
          }
          last=row.seq;
          try{validateItem(row);}catch(error){rememberRejected(s,row,error?.code??'INVALID_ITEM');continue;}
          const k=keyOf(row.kind,row.item_id);
          if(row.deleted&&s.rows[k]&&!s.rows[k].deleted)(s.recycle??={})[k]=clone(s.rows[k].payload);
          s.rows[k]=clone(row);
          // Keep the user's uncommitted overlay and its ORIGINAL revision.
          // A conflicting edit is never silently rebased onto the new server row.
        }
        // The cursor never moves past a row this device did not receive: a server
        // that reports a higher sequence without delivering it must not be able to
        // make this device skip an unseen record.
        if(last>before)s.cursor=last;
        s.undelivered=r.server_seq>last?r.server_seq-last:0;
        save(s);
        if(!r.has_more)return snapshot(s);
        if(s.cursor===before)throw fail('PULL_STALLED');
        if(++pages>=50)throw fail('PULL_PAGE_LIMIT');
      }
    }),
    push:()=>locked(async()=>{
      const s=load(),ops=[],wireOps=[];
      const encoder=new TextEncoder();
      let bytes=0;
      for(const pending of Object.values(s.pending).slice(0,100)){
        // A conflicted operation is paused until the user confirms; other
        // operations in the same queue continue normally.
        if(pending.conflicted)continue;
        const {attempted,journal_version,lineage,conflicted,base_payload,...wire}=pending;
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
        if(op.deleted&&s.rows[k]&&!s.rows[k].deleted)(s.recycle??={})[k]=clone(s.rows[k].payload);
        s.rows[k]={kind:op.kind,item_id:op.item_id,payload:op.payload,deleted:op.deleted,seq};delete s.pending[k];
        rememberAcknowledgement(s,k,op.journal_version,seq,op.lineage);
      }
      // Never advance the pull cursor on push; earlier unseen rows still matter.
      save(s);return snapshot(s);
    }),
    invalidate(){active=false;},
    // Recovery for an unreadable cache. The damaged material is preserved under
    // a review key instead of being discarded silently, and the confirmed rows
    // and cursor are rebuilt from the server on the next pull. The journal's own
    // durable outbox is untouched, so no unsynced record is lost.
    rebuild:()=>locked(()=>{
      const raw=storage.getItem(key);
      let preserved=null;
      if(raw!==null){preserved=key+':unreadable:'+Date.now();storage.setItem(preserved,raw);}
      save(empty(owner));
      return {rebuilt:true,preserved};
    }),
    // Deleted rows are the cross-device recycle bin. The payload is whatever the
    // server kept; older servers erase it, so a restore may need local content.
    tombstones:()=>locked(()=>{
      const s=load();
      return Object.values(s.rows).filter(row=>row.deleted)
        .map(row=>{
          const k=keyOf(row.kind,row.item_id);
          const server=clone(row.payload);
          const kept=s.recycle?.[k];
          const hasServer=server&&typeof server==='object'&&Object.keys(server).length>0;
          return {kind:row.kind,item_id:row.item_id,seq:row.seq,
            payload:hasServer?server:(kept?clone(kept):server),
            restorable:hasServer||Boolean(kept)};
        })
        .sort((a,b)=>a.seq-b.seq);
    }),
    // Restore writes the record back under a fresh id, so the original tombstone
    // and its history stay intact and nothing is overwritten.
    restoreTombstone:(kind,item_id,payload)=>locked(()=>{
      if(!kinds.has(kind)||typeof item_id!=='string'||!item_id)throw fail('INVALID_ITEM');
      if(!payload||typeof payload!=='object'||Array.isArray(payload))throw fail('INVALID_PAYLOAD');
      // A natural key identifies the record itself; a copy under another id would
      // create a second record for the same day or plan. Those stay in the bin.
      const natural=kind==='activity'&&[...NATURAL,'sport:'].some(prefix=>String(item_id).startsWith(prefix));
      if(natural||kind==='profile'||kind==='movement'||kind==='health'||kind==='measurement')throw fail('RESTORE_UNSUPPORTED');
      const s=load(),row=s.rows[keyOf(kind,item_id)];
      if(!row||!row.deleted)throw fail('UNKNOWN_DELETE');
      const now=Date.now();
      const nextId=`restored:${owner.slice(0,8)}:${now.toString(36)}`;
      const body=clone(payload);
      if(kind==='set'||Object.hasOwn(body,'id'))body.id=nextId;
      const item={kind,item_id:nextId,deleted:false,payload:body};
      validateItem(item);
      s.pending[keyOf(kind,nextId)]={...item,expected_seq:0};
      save(s);
      return {...snapshot(s),restored_item_id:nextId};
    }),
    // Permanent deletion is server-side and irreversible. A server without the
    // purge function reports PURGE_UNSUPPORTED and keeps the tombstone.
    purge:(kind,item_id)=>locked(async()=>{
      if(!kinds.has(kind)||typeof item_id!=='string'||!item_id)throw fail('INVALID_ITEM');
      const s=load(),k=keyOf(kind,item_id);
      if(!s.rows[k]?.deleted)throw fail('UNKNOWN_DELETE');
      try{await transport(owner,'easy_v2_purge',{p_kind:kind,p_item_id:item_id});}
      catch(error){
        if(error?.code==='SYNC_FAILED')throw fail('PURGE_UNSUPPORTED');
        throw error;
      }
      check();
      const next=load();delete next.rows[k];delete next.pending[k];if(next.conflicts)delete next.conflicts[k];save(next);
      return snapshot(next);
    }),
    clearForLogout:()=>locked(()=>{
      const s=load();
      if(Object.keys(s.pending).length)throw fail('UNSYNCED_CHANGES');
      storage.removeItem(key);active=false;
    })
  });
}
