// Legacy account migration planning and verification.
// Planning only: this module never writes. It produces the exact operations the
// server gate would receive, plus the evidence needed to accept or reject a run.
//
// Rules enforced here (owner decisions, 2026-12-10):
// - ownership comes only from explicit confirmed claims, never from names
// - records that cannot be attributed stay isolated and unclaimed
// - record ids, payloads, dates, tombstones and revisions are never altered
const OWNED_KINDS=new Set(['profile','set','activity','backup','health','measurement']);
const fail=code=>Object.assign(new Error(code),{code});

const profileOf=row=>{
  if(row.kind==='profile')return row.item_id;
  const value=row.payload?.profileId;
  return typeof value==='string'&&value?value:null;
};

// Exclusions are addressed only by unique legacy profile id. A name is never a key,
// and an excluded profile that is also claimed is a contradiction, not a deletion.
export function planMigration({rows,claims,excluded=[]}){
  if(!Array.isArray(rows)||!Array.isArray(claims)||!Array.isArray(excluded))throw fail('INVALID_INPUT');
  const excludedByProfile=new Map();
  for(const entry of excluded){
    if(!entry||typeof entry.legacy_profile_id!=='string'||!entry.legacy_profile_id)throw fail('INVALID_EXCLUSION');
    if(typeof entry.reason!=='string'||!entry.reason)throw fail('INVALID_EXCLUSION');
    if(Object.hasOwn(entry,'name'))throw fail('NAME_BASED_EXCLUSION_FORBIDDEN');
    const key=JSON.stringify([entry.room_id??'',entry.legacy_profile_id]);
    if(excludedByProfile.has(key))throw fail('DUPLICATE_EXCLUSION');
    excludedByProfile.set(key,entry.reason);
  }
  const byProfile=new Map();
  for(const claim of claims){
    if(!claim||typeof claim.legacy_profile_id!=='string'||typeof claim.owner_id!=='string'||!claim.owner_id)throw fail('INVALID_CLAIM');
    const key=JSON.stringify([claim.room_id??'',claim.legacy_profile_id]);
    if(byProfile.has(key))throw fail('DUPLICATE_CLAIM');
    byProfile.set(key,claim.owner_id);
  }
  const assignments=[],unclaimed=[],global=[],archived=[];
  const seen=new Set();
  for(const row of rows){
    if(!row||typeof row.kind!=='string'||typeof row.item_id!=='string'||!row.item_id)throw fail('INVALID_ROW');
    const key=JSON.stringify([row.kind,row.item_id]);
    if(seen.has(key))throw fail('DUPLICATE_ROW');
    seen.add(key);
    if(row.kind==='movement'){global.push({kind:row.kind,item_id:row.item_id,deleted:Boolean(row.deleted)});continue;}
    if(!OWNED_KINDS.has(row.kind))throw fail('UNKNOWN_KIND');
    const profileId=profileOf(row);
    const profileKey=JSON.stringify([row.room_id??'',profileId??'']);
    if(profileId!==null&&excludedByProfile.has(profileKey)){
      if(byProfile.has(profileKey))throw fail('EXCLUDED_PROFILE_IS_CLAIMED');
      // Archived with the original row preserved, so the decision stays reversible.
      archived.push({kind:row.kind,item_id:row.item_id,profileId,deleted:Boolean(row.deleted),reason:excludedByProfile.get(profileKey),row});
      continue;
    }
    const owner=profileId===null?null:byProfile.get(profileKey);
    if(!owner){unclaimed.push({kind:row.kind,item_id:row.item_id,profileId,deleted:Boolean(row.deleted),reason:profileId===null?'NO_PROFILE':'UNCLAIMED_PROFILE'});continue;}
    // The server gate requires profileId to equal the account id or its legacy alias,
    // so the original profileId is preserved and never rewritten.
    assignments.push({owner_id:owner,kind:row.kind,item_id:row.item_id,deleted:Boolean(row.deleted),
      expected_seq:0,migrated_seq:null,payload:row.deleted?{}:(row.payload??{})});
  }
  const count=list=>list.reduce((acc,row)=>{const k=row.kind;acc[k]=(acc[k]??0)+1;return acc;},{});
  return {assignments,unclaimed,global,archived,
    summary:{source:rows.length,assigned:assignments.length,unclaimed:unclaimed.length,global:global.length,archived:archived.length,
      sourceByKind:count(rows),assignedByKind:count(assignments),unclaimedByKind:count(unclaimed),archivedByKind:count(archived),
      tombstones:rows.filter(row=>row.deleted).length}};
}

// Deterministic ordering makes a repeated run produce an identical plan.
export function normalizePlan(plan){
  const sort=(a,b)=>a.kind.localeCompare(b.kind)||a.item_id.localeCompare(b.item_id);
  return {...plan,assignments:[...plan.assignments].sort(sort),unclaimed:[...plan.unclaimed].sort(sort),global:[...plan.global].sort(sort),archived:[...plan.archived].sort(sort)};
}

export function stableStringify(value){
  if(value===null||typeof value!=='object')return JSON.stringify(value)??'null';
  if(Array.isArray(value))return '['+value.map(stableStringify).join(',')+']';
  return '{'+Object.keys(value).sort().map(k=>JSON.stringify(k)+':'+stableStringify(value[k])).join(',')+'}';
}

// Compares the source rows with what a run would leave behind. Total row counts
// alone are never accepted as proof.
export function verifyMigration({source,migrated,digest}){
  if(!Array.isArray(source)||!Array.isArray(migrated))throw fail('INVALID_INPUT');
  if(typeof digest!=='function')throw fail('INVALID_DIGEST');
  const key=row=>JSON.stringify([row.kind,row.item_id]);
  const sourceByKey=new Map(source.map(row=>[key(row),row]));
  const migratedByKey=new Map(migrated.map(row=>[key(row),row]));
  const problems=[];
  for(const [k,row] of sourceByKey){
    const next=migratedByKey.get(k);
    if(!next){problems.push({type:'MISSING',key:k});continue;}
    if(Boolean(next.deleted)!==Boolean(row.deleted))problems.push({type:'TOMBSTONE_CHANGED',key:k});
    if(!row.deleted&&stableStringify(next.payload)!==stableStringify(row.payload))problems.push({type:'PAYLOAD_CHANGED',key:k});
  }
  for(const k of migratedByKey.keys())if(!sourceByKey.has(k))problems.push({type:'UNEXPECTED',key:k});
  const sourceDigest=digest(stableStringify(source.map(row=>({kind:row.kind,item_id:row.item_id,deleted:Boolean(row.deleted),payload:row.payload??null})).sort()));
  const migratedDigest=digest(stableStringify(migrated.map(row=>({kind:row.kind,item_id:row.item_id,deleted:Boolean(row.deleted),payload:row.payload??null})).sort()));
  return {ok:problems.length===0&&sourceDigest===migratedDigest,problems,
    counts:{source:source.length,migrated:migrated.length},
    tombstones:{source:source.filter(r=>r.deleted).length,migrated:migrated.filter(r=>r.deleted).length},
    digest:{source:sourceDigest,migrated:migratedDigest}};
}

// Rollback must never delete data a real user produced after the migration.
// A row may only be removed when it still carries the exact revision the migration
// wrote; anything else is reported and left for manual recovery.
export function rollbackPlan(plan,{current=[]}={}){
  if(!Array.isArray(current))throw fail('INVALID_INPUT');
  const now=new Map(current.map(row=>[JSON.stringify([row.owner_id,row.kind,row.item_id]),row]));
  const removable=[],blocked=[];
  for(const row of plan.assignments){
    const key=JSON.stringify([row.owner_id,row.kind,row.item_id]);
    const live=now.get(key);
    if(!live){blocked.push({...row,reason:'MISSING_LOCALLY'});continue;}
    if(Number(live.seq)!==Number(row.migrated_seq)){blocked.push({...row,reason:'REVISED_AFTER_MIGRATION',current_seq:live.seq,migrated_seq:row.migrated_seq});continue;}
    if(Boolean(live.deleted)!==Boolean(row.deleted)){blocked.push({...row,reason:'STATE_CHANGED'});continue;}
    if(!row.deleted&&stableStringify(live.payload)!==stableStringify(row.payload)){blocked.push({...row,reason:'PAYLOAD_CHANGED'});continue;}
    removable.push({owner_id:row.owner_id,kind:row.kind,item_id:row.item_id});
  }
  return {removable,blocked,safe:blocked.length===0};
}

// Unsynced queue recovery: never blind replay. Every entry is checked for ownership
// and duplicates first, and anything uncertain is reported instead of uploaded.
export function reconcilePending({pending,owners}={}){
  if(!Array.isArray(pending))throw fail('INVALID_INPUT');
  const allowed=owners instanceof Set?owners:new Set(owners??[]);
  const seen=new Map(),safe=[],conflicts=[],rejected=[];
  for(const op of pending){
    if(!op||typeof op.kind!=='string'||typeof op.item_id!=='string'||!op.item_id||typeof op.deleted!=='boolean'){rejected.push({op,reason:'MALFORMED'});continue;}
    if(!op.deleted&&(!op.payload||typeof op.payload!=='object'||Array.isArray(op.payload))){rejected.push({op,reason:'MALFORMED'});continue;}
    const profileId=op.kind==='profile'?op.item_id:op.payload?.profileId;
    if(typeof profileId!=='string'||!allowed.has(profileId)){rejected.push({op,reason:'OWNER_NOT_ALLOWED'});continue;}
    const key=JSON.stringify([op.kind,op.item_id]);
    const previous=seen.get(key);
    if(previous){
      if(stableStringify(previous.payload)!==stableStringify(op.payload)||Boolean(previous.deleted)!==Boolean(op.deleted))
        conflicts.push({key,first:previous,second:op});
      continue;
    }
    seen.set(key,op);
    safe.push(op);
  }
  return {safe,conflicts,rejected};
}

function readLegacyBackup({backup,profileId,owner}){
  const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
  const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
  if(typeof profileId!=='string'||!profileId||['__proto__','constructor','prototype'].includes(profileId)||
    typeof owner!=='string'||!uuid.test(owner)||backup?.format!=='easy-pro-device-backup'||backup.version!==1||
    backup.owner!=null||!object(backup.values))throw fail('INVALID_LEGACY_BACKUP');
  const input=backup.values;
  const get=key=>{
    if(!Object.hasOwn(input,key))return null;
    if(typeof input[key]!=='string')throw fail('INVALID_LEGACY_BACKUP');
    return JSON.parse(input[key]);
  };
  return {get,input,object,owner:owner.toLowerCase()};
}

// Only the verified profile's committed manual data enters the reviewed batch.
// Modern per-part keys supersede the legacy aggregate, including explicit nulls.
export function legacyManualHealthRows(options){
  const {profileId}=options;
  const {get,input,object}=readLegacyBackup(options);
  const storageKey='gym-map-health-local-v1';
  const rows=new Map();
  function add(part,value,day){
    if(day!==undefined){
      if(!/^\d{4}-\d{2}-\d{2}$/.test(day))throw fail('INVALID_HEALTH_DATE');
      const date=new Date(day+'T00:00:00Z');
      if(!Number.isFinite(date.getTime())||date.toISOString().slice(0,10)!==day)throw fail('INVALID_HEALTH_DATE');
    }
    if(value!==null&&(!object(value)||(part==='day'&&!object(value.values))))throw fail('INVALID_HEALTH_RECORD');
    const item_id=`manual:${part}:${profileId}${day===undefined?'':':'+day}`;
    if(item_id.length>250)throw fail('INVALID_HEALTH_RECORD');
    rows.set(item_id,{kind:'health',item_id,deleted:false,payload:{profileId,part,...(day===undefined?{}:{day}),value}});
  }
  const legacy=get(storageKey);
  if(legacy!==null){
    if(!object(legacy))throw fail('INVALID_LEGACY_BACKUP');
    if(Object.hasOwn(legacy,profileId)){
      const entry=legacy[profileId];
      if(!object(entry)||(entry.records!=null&&!object(entry.records)))throw fail('INVALID_HEALTH_RECORD');
      for(const part of ['profile','library'])if(entry[part]!=null)add(part,entry[part]);
      for(const [day,value] of Object.entries(entry.records??{}))add('day',value,day);
    }
  }
  const actor=encodeURIComponent(profileId);
  const dayPrefix=`${storageKey}:day:${actor}:`;
  for(const key of Object.keys(input)){
    if(key===`${storageKey}:profile:${actor}`)add('profile',get(key));
    else if(key===`${storageKey}:library:${actor}`)add('library',get(key));
    else if(key.startsWith(dayPrefix))add('day',get(key),key.slice(dayPrefix.length));
  }
  return [...rows.values()].sort((first,second)=>first.item_id.localeCompare(second.item_id));
}

// Device-only companion restore. Committed rows and pending operations have
// separate review paths; neither is copied into this package.
export function legacyCompanionBackup(options){
  const {backup,profileId}=options;
  const {get,object,owner}=readLegacyBackup(options);
  const prefix='easy-pro-account-scope:'+owner+':', values={};
  const put=(key,value)=>{values[prefix+key]=JSON.stringify(value);};
  const parsedKey=key=>{try{return JSON.parse(key);}catch{return null;}};
  const entryList=(rows,match)=>{
    if(!Array.isArray(rows))throw fail('INVALID_LEGACY_BACKUP');
    return rows.filter(row=>Array.isArray(row)&&row.length===2&&typeof row[0]==='string'&&match(row[0]));
  };
  const ownDraft=key=>{const parts=parsedKey(key);return Array.isArray(parts)&&parts[0]===profileId;};
  for(const key of ['easy-pro-training-drafts-v1','easy-pro-measure-drafts-v1']){
    const rows=get(key);
    if(rows===null)continue;
    const own=entryList(rows,ownDraft);
    if(own.length)put(key,own);
  }
  const healthDrafts=get('easy-pro-health-drafts-v1');
  if(healthDrafts!==null){
    if(!object(healthDrafts))throw fail('INVALID_LEGACY_BACKUP');
    const groups={};
    for(const kind of ['manual','food','profile','sleep']){
      if(!Object.hasOwn(healthDrafts,kind))continue;
      const own=entryList(healthDrafts[kind],kind==='profile'?key=>key===profileId:ownDraft);
      if(own.length)groups[kind]=own;
    }
    if(Object.keys(groups).length)put('easy-pro-health-drafts-v1',groups);
  }
  const metric=get('easy-pro-measure-metric-v1');
  if(object(metric)&&Object.hasOwn(metric,profileId))put('easy-pro-measure-metric-v1',{[profileId]:metric[profileId]});
  const convenience=get('easy-pro-convenience-v1');
  if(object(convenience)){
    const own=Object.entries(convenience).filter(([key])=>{
      const parts=parsedKey(key);
      return Array.isArray(parts)&&parts[1]===profileId&&['water-capacity','weight-step'].includes(parts[0]);
    });
    if(own.length)put('easy-pro-convenience-v1',Object.fromEntries(own));
  }
  return {format:backup.format,version:1,appVersion:backup.appVersion,owner,values};
}
