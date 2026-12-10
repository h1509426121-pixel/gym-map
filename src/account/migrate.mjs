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

export function planMigration({rows,claims}){
  if(!Array.isArray(rows)||!Array.isArray(claims))throw fail('INVALID_INPUT');
  const byProfile=new Map();
  for(const claim of claims){
    if(!claim||typeof claim.legacy_profile_id!=='string'||typeof claim.owner_id!=='string'||!claim.owner_id)throw fail('INVALID_CLAIM');
    const key=JSON.stringify([claim.room_id??'',claim.legacy_profile_id]);
    if(byProfile.has(key))throw fail('DUPLICATE_CLAIM');
    byProfile.set(key,claim.owner_id);
  }
  const assignments=[],unclaimed=[],global=[];
  const seen=new Set();
  for(const row of rows){
    if(!row||typeof row.kind!=='string'||typeof row.item_id!=='string'||!row.item_id)throw fail('INVALID_ROW');
    const key=JSON.stringify([row.kind,row.item_id]);
    if(seen.has(key))throw fail('DUPLICATE_ROW');
    seen.add(key);
    if(row.kind==='movement'){global.push({kind:row.kind,item_id:row.item_id,deleted:Boolean(row.deleted)});continue;}
    if(!OWNED_KINDS.has(row.kind))throw fail('UNKNOWN_KIND');
    const profileId=profileOf(row);
    const owner=profileId===null?null:byProfile.get(JSON.stringify([row.room_id??'',profileId]));
    if(!owner){unclaimed.push({kind:row.kind,item_id:row.item_id,profileId,deleted:Boolean(row.deleted),reason:profileId===null?'NO_PROFILE':'UNCLAIMED_PROFILE'});continue;}
    // The server gate requires profileId to equal the account id or its legacy alias,
    // so the original profileId is preserved and never rewritten.
    assignments.push({owner_id:owner,kind:row.kind,item_id:row.item_id,deleted:Boolean(row.deleted),
      expected_seq:0,payload:row.deleted?{}:(row.payload??{})});
  }
  const count=list=>list.reduce((acc,row)=>{const k=row.kind;acc[k]=(acc[k]??0)+1;return acc;},{});
  return {assignments,unclaimed,global,
    summary:{source:rows.length,assigned:assignments.length,unclaimed:unclaimed.length,global:global.length,
      sourceByKind:count(rows),assignedByKind:count(assignments),unclaimedByKind:count(unclaimed),
      tombstones:rows.filter(row=>row.deleted).length}};
}

// Deterministic ordering makes a repeated run produce an identical plan.
export function normalizePlan(plan){
  const sort=(a,b)=>a.kind.localeCompare(b.kind)||a.item_id.localeCompare(b.item_id);
  return {...plan,assignments:[...plan.assignments].sort(sort),unclaimed:[...plan.unclaimed].sort(sort),global:[...plan.global].sort(sort)};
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

// Rollback is additive-only: the source table is never touched, so reverting means
// removing exactly the account rows a run created.
export function rollbackPlan(plan){
  return plan.assignments.map(row=>({owner_id:row.owner_id,kind:row.kind,item_id:row.item_id}));
}
