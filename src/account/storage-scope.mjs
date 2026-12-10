// Account-scoped local storage adapter (defense in depth, never a substitute for
// server authorization). Legacy schema-1 keys stay untouched until an owner is
// confirmed; nothing here copies legacy data into an account scope.
//
// Not mounted in the release build yet: cutover is gated on real accounts,
// verified isolation and the approved migration.
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const fail=code=>Object.assign(new Error(code),{code});

// Device-level preferences stay global: they describe the device, not a person.
// Everything else in the registry is business data and must be account-scoped.
const DEVICE_KEYS=Object.freeze(['theme','haptic','delight']);
// Health cloud binding/cache keys are account data but live outside the registry.
const EXTRA_ACCOUNT_PREFIXES=Object.freeze(['easypro_health_','easy-recovery-model:']);

export function classifyStorageKeys(registry){
  if(!registry||typeof registry!=='object')throw fail('INVALID_REGISTRY');
  const account=[],device=[];
  for(const [name,value] of Object.entries(registry)){
    if(typeof value!=='string')continue;
    (DEVICE_KEYS.includes(name)?device:account).push(value);
  }
  for(const key of registry.backupKeys??[]){
    if(typeof key==='string'&&!account.includes(key)&&!device.includes(key))account.push(key);
  }
  return {account:account.sort(),device:device.sort(),accountPrefixes:[...EXTRA_ACCOUNT_PREFIXES]};
}

export function createAccountScopedStorage({owner,storage,registry,prefix='easy-pro-account-scope:'}){
  if(typeof owner!=='string'||!UUID.test(owner))throw fail('INVALID_OWNER');
  if(!storage||typeof storage.getItem!=='function'||typeof storage.setItem!=='function'||typeof storage.removeItem!=='function')throw fail('SAFE_STORAGE_UNAVAILABLE');
  const normalized=owner.toLowerCase();
  const {account,device,accountPrefixes}=classifyStorageKeys(registry);
  const accountSet=new Set(account),deviceSet=new Set(device);
  let active=true;
  const guard=()=>{if(!active)throw fail('SCOPE_FROZEN');};
  const physical=logical=>{
    if(typeof logical!=='string'||!logical)throw fail('INVALID_KEY');
    if(deviceSet.has(logical))throw fail('DEVICE_SCOPED_KEY');
    if(!accountSet.has(logical)&&!accountPrefixes.some(p=>logical.startsWith(p)))throw fail('UNKNOWN_KEY');
    return prefix+normalized+':'+logical;
  };
  return Object.freeze({
    owner:normalized,
    logicalKeys:()=>[...account],
    deviceKeys:()=>[...device],
    key:logical=>{guard();return physical(logical);},
    read(logical){
      guard();
      const raw=storage.getItem(physical(logical));
      if(raw===null||raw===undefined)return null;
      try{return JSON.parse(raw);}catch{throw fail('VALUE_UNREADABLE');}
    },
    write(logical,value){
      guard();
      if(value===undefined)throw fail('INVALID_VALUE');
      storage.setItem(physical(logical),JSON.stringify(value));
      return true;
    },
    remove(logical){guard();storage.removeItem(physical(logical));return true;},
    // Switching accounts must stop the previous scope before the next one loads.
    freeze(){active=false;},
    get active(){return active;},
  });
}

// Immutable copy of the shared legacy store. It is never readable through an
// account scope; it exists so a later confirmed migration has an untouched source.
export function preserveLegacySnapshot({storage,registry,key='easy-pro-legacy-snapshot-v1',now=()=>new Date().toISOString()}){
  if(!storage||typeof storage.getItem!=='function'||typeof storage.setItem!=='function')throw fail('SAFE_STORAGE_UNAVAILABLE');
  if(storage.getItem(key)!==null)return {created:false,key};
  const {account,device}=classifyStorageKeys(registry);
  const values={};
  const keys=[...account,...device];
  for(let i=0;i<storage.length;i++){
    const k=storage.key(i);
    if(k&&keys.includes(k))values[k]=storage.getItem(k);
  }
  storage.setItem(key,JSON.stringify({schema:1,createdAt:now(),values}));
  return {created:true,key,keys:Object.keys(values).sort()};
}
