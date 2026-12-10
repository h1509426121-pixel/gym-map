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
