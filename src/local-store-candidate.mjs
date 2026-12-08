/* Easy Pro local-first storage candidate. Not wired into the production shell.
 * Inject the bundled Dexie constructor; no CDN or network dependency at runtime.
 * The caller must supply the authenticated account ID, never a display name.
 */
export function createLocalStore(Dexie, { name = 'easy-pro-local-v2' } = {}) {
  if (typeof Dexie !== 'function') throw new Error('Dexie is required');
  const db = new Dexie(name);
  db.version(1).stores({
    records: '[account+kind+id],account,[account+kind], [account+kind+day]',
    outbox: 'opId,account,[account+kind+id],[account+createdAt]',
    meta: '[account+key],account',
    legacy: '[account+key],account',
    conflicts: '[account+kind+id],account'
  });
  const assertAccount = account => {
    if (typeof account !== 'string' || !account.trim()) throw new Error('Explicit account required');
  };
  const assertKey = (kind,id) => {
    if (typeof kind !== 'string' || !kind || typeof id !== 'string' || !id) throw new Error('Invalid record key');
  };
  const copy = v => structuredClone(v);
  const isVersion = v => Number.isSafeInteger(v) && v >= 0;
  const makeId = () => globalThis.crypto.randomUUID();
  const key = (account,kind,id) => [account,kind,id];
  const tx = (tables, fn) => db.transaction('rw', ...tables, fn);

  // Stage an exact legacy snapshot without changing or clearing localStorage.
  // No activation or automatic replay: legacy queue/cursor need server reconciliation.
  async function stageLegacy(account, values, rows) {
    assertAccount(account);
    if (!values || typeof values !== 'object' || Array.isArray(values) || !Array.isArray(rows)) throw new Error('Invalid legacy source');
    const seen = new Set();
    for (const row of rows) {
      assertKey(row.kind,row.id);
      const k = JSON.stringify([row.kind,row.id]);
      if (seen.has(k)) throw new Error('Duplicate legacy record');
      seen.add(k);
    }
    return tx([db.records,db.meta,db.legacy], async () => {
      if (await db.meta.get([account,'migration'])) throw new Error('Migration already staged; reconcile before retry');
      if (await db.records.where('account').equals(account).count()) throw new Error('Account already contains records');
      await db.legacy.add({account,key:'schema1',values:copy(values),capturedAt:Date.now()});
      await db.records.bulkAdd(rows.map(r => ({
        account,kind:r.kind,id:r.id,day:r.day??null,
        payload:copy(r.payload),deleted:!!r.deleted,localRev:1,serverRev:0
      })));
      const stored = await db.records.where('account').equals(account).count();
      if (stored !== rows.length) throw new Error('Migration count mismatch');
      await db.meta.add({account,key:'migration',state:'staged',count:stored});
      return {count:stored,state:'staged'};
    });
  }
  async function list(account,kind) {
    assertAccount(account);
    return db.records.where('[account+kind]').equals([account,kind]).filter(r=>!r.deleted).toArray();
  }
  async function get(account,kind,id) {
    assertAccount(account);assertKey(kind,id);
    return db.records.get(key(account,kind,id));
  }
  // The UI acknowledges a save only after this transaction commits.
  // expectedLocalRev prevents stale read-modify-write across tabs.
  async function mutate(account,{kind,id,day=null,payload=null,deleted=false,expectedLocalRev}) {
    assertAccount(account);assertKey(kind,id);
    if (!isVersion(expectedLocalRev)) throw new Error('Expected local revision required');
    return tx([db.records,db.outbox,db.conflicts,db.meta],async()=>{
      const migration=await db.meta.get([account,'migration']);
      if(migration?.state==='staged') throw new Error('Legacy migration not reconciled');
      const k=key(account,kind,id), prev=await db.records.get(k);
      if ((prev?.localRev??0)!==expectedLocalRev) throw new Error('Stale local revision');
      if (await db.conflicts.get(k)) throw new Error('Resolve conflicting edits first');
      const pending=await db.outbox.where('[account+kind+id]').equals(k).toArray();
      const tail=pending.sort((a,b)=>a.localRev-b.localRev).at(-1);
      const localRev=expectedLocalRev+1;
      const row={account,kind,id,day,payload:deleted?null:copy(payload),deleted:!!deleted,localRev,serverRev:prev?.serverRev??0};
      const op={opId:makeId(),account,kind,id,day,payload:row.payload,deleted:row.deleted,localRev,baseServerRev:row.serverRev,dependsOn:tail?.opId??null,createdAt:Date.now(),attempts:0,nextAttemptAt:0};
      await db.records.put(row);
      await db.outbox.add(op);
      return copy(row);
    });
  }
  // Only the earliest unacknowledged operation for an item can be sent.
  async function pending(account,limit=100,now=Date.now()) {
    assertAccount(account);
    if(!Number.isSafeInteger(limit)||limit<1||limit>500) throw new Error('Invalid batch size');
    return db.transaction('r',db.outbox,db.conflicts,db.meta,async()=>{
      if((await db.meta.get([account,'migration']))?.state==='staged')return [];
      const ops=await db.outbox.where('account').equals(account).toArray();
      const blocked=new Set((await db.conflicts.where('account').equals(account).toArray()).map(r=>JSON.stringify([r.kind,r.id])));
      return ops.filter(op=>!op.dependsOn&&op.nextAttemptAt<=now&&!blocked.has(JSON.stringify([op.kind,op.id])))
        .sort((a,b)=>a.createdAt-b.createdAt||a.opId.localeCompare(b.opId)).slice(0,limit);
    });
  }
  // Transport must enforce account, idempotency (opId), and baseServerRev on server.
  // An ack is valid only after durable server commit.
  async function ack(account,opId,serverRev) {
    assertAccount(account);
    if(!isVersion(serverRev)) throw new Error('Invalid server revision');
    return tx([db.records,db.outbox,db.conflicts],async()=>{
      const op=await db.outbox.get(opId);
      if(!op)return false;
      if(op.account!==account||op.dependsOn||serverRev<=op.baseServerRev)throw new Error('Invalid acknowledgement');
      const k=key(account,op.kind,op.id), row=await db.records.get(k);
      if(!row)throw new Error('Missing acknowledged record');
      const conflict=await db.conflicts.get(k);
      if(conflict&&conflict.remote.serverRev<=serverRev)await db.conflicts.delete(k);
      await db.records.put({...row,serverRev:Math.max(row.serverRev,serverRev)});
      for(const next of await db.outbox.where('[account+kind+id]').equals(k).toArray()) {
        if(next.dependsOn===opId)await db.outbox.put({...next,dependsOn:null,baseServerRev:serverRev});
      }
      await db.outbox.delete(opId);
      return true;
    });
  }
  async function defer(account,opId,now=Date.now()) {
    assertAccount(account);
    return tx([db.outbox],async()=>{
      const op=await db.outbox.get(opId);
      if(!op||op.account!==account)return false;
      const attempts=op.attempts+1;
      const delay=Math.min(300000,1000*2**Math.min(attempts,8));
      await db.outbox.put({...op,attempts,nextAttemptAt:now+delay});
      return true;
    });
  }
  // Pull is cursor-based and atomic; conflicting local edits are preserved.
  // Cursors are opaque server tokens, compared with the caller's expected cursor.
  async function applyRemote(account,{expectedCursor=null,nextCursor,changes}) {
    assertAccount(account);
    if(typeof nextCursor!=='string'||!Array.isArray(changes))throw new Error('Invalid remote page');
    return tx([db.records,db.outbox,db.meta,db.conflicts],async()=>{
      if((await db.meta.get([account,'migration']))?.state==='staged')throw new Error('Legacy migration not reconciled');
      const current=await db.meta.get([account,'cursor']);
      if((current?.value??null)!==expectedCursor)throw new Error('Stale pull cursor');
      for(const change of changes){
        assertKey(change.kind,change.id);
        if(!isVersion(change.serverRev)||change.serverRev===0)throw new Error('Invalid remote version');
        const k=key(account,change.kind,change.id),row=await db.records.get(k);
        if(row&&change.serverRev<=row.serverRev)continue;
        const count=await db.outbox.where('[account+kind+id]').equals(k).count();
        const remote={kind:change.kind,id:change.id,day:change.day??null,payload:change.deleted?null:copy(change.payload),deleted:!!change.deleted,serverRev:change.serverRev};
        if(count){
          const prior=await db.conflicts.get(k);
          if(!prior||remote.serverRev>prior.remote.serverRev)await db.conflicts.put({account,kind:change.kind,id:change.id,local:copy(row),remote});
        }else{
          await db.records.put({...remote,account,localRev:(row?.localRev??0)+1});
          await db.conflicts.delete(k);
        }
      }
      await db.meta.put({account,key:'cursor',value:nextCursor});
    });
  }
  return Object.freeze({db,stageLegacy,list,get,mutate,pending,ack,defer,applyRemote});
}
