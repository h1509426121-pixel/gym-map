import {readFileSync} from 'node:fs';import {test} from 'node:test';import assert from 'node:assert/strict';import vm from 'node:vm';

// 账户冷启动：身份确认完成之前，界面不能把「暂时读不到」显示成「没有数据」。
// 这里的用例锁住三件事：启动状态机、只读预览的键解析、以及各处空状态的门槛。

const OWNER='11111111-2222-3333-4444-555555555555';
const OTHER='99999999-8888-7777-6666-555555555555';

function loadScope(search=''){
  const src=readFileSync('src/account-scope.js','utf8');
  const store=new Map();
  const localStorage={getItem:k=>store.has(k)?store.get(k):null,setItem:(k,v)=>store.set(k,String(v)),removeItem:k=>store.delete(k)};
  const context={window:{},localStorage,location:{search},URLSearchParams};
  vm.runInNewContext(src,context);
  return {scope:context.window.EasyAccountScope,store};
}

test('local mode is settled from the first frame: no pending state without an identity to confirm',()=>{
  const {scope}=loadScope('?epaccount=0');
  assert.equal(scope.phase,'local');
  assert.equal(scope.locked,false);
  assert.equal(scope.boot,'ready');
  assert.equal(scope.previewOwner,null);
});

test('a cold start begins locked and pending — never as a settled empty app',()=>{
  const {scope}=loadScope();
  assert.equal(scope.phase,'locked');
  assert.equal(scope.locked,true);
  assert.equal(scope.account,false);
  assert.equal(scope.boot,'pending');
  assert.equal(scope.previewOwner,null);
  assert.equal(scope.previewProfileId,null);
});

test('readKey only ever reads: locked + preview resolves to that account, key() stays quarantined',()=>{
  const {scope}=loadScope();
  assert.equal(scope.key('gym-map-training-v1'),'easy-pro-account-scope:locked:gym-map-training-v1');
  assert.equal(scope.readKey('gym-map-training-v1'),'easy-pro-account-scope:locked:gym-map-training-v1');
  scope.setPreviewOwner(OWNER,'legacy-profile-1');
  // 读：可以看这个账号自己的缓存
  assert.equal(scope.readKey('gym-map-training-v1'),'easy-pro-account-scope:'+OWNER+':gym-map-training-v1');
  // 写：仍然落在隔离命名空间，绝不写进任何账号
  assert.equal(scope.key('gym-map-training-v1'),'easy-pro-account-scope:locked:gym-map-training-v1');
  // 设备级键不受影响
  assert.equal(scope.readKey('easy-pro-theme'),'easy-pro-theme');
});

test('a preview identity is never invented: only a real UUID is accepted',()=>{
  const {scope}=loadScope();
  scope.setPreviewOwner('何');
  assert.equal(scope.previewOwner,null);
  scope.setPreviewOwner(OWNER.toUpperCase(),'legacy-profile-1');
  assert.equal(scope.previewOwner,OWNER);
  assert.equal(scope.previewProfileId,'legacy-profile-1');
  scope.setPreviewOwner(null);
  assert.equal(scope.previewOwner,null);
  assert.equal(scope.previewProfileId,null,'清空预览身份时一并清空档案 id');
});

test('boot and preview changes notify as boot; owner and phase changes notify as scope',()=>{
  const {scope}=loadScope();
  const seen=[];
  scope.onChange((owner,epoch,why)=>seen.push(why));
  scope.setBoot('unverified');
  scope.setPreviewOwner(OWNER,'p1');
  scope.setBoot('pending');
  assert.deepEqual(seen,['boot','boot','boot']);
  scope.setOwner(OWNER);
  scope.setPhase('account');
  assert.deepEqual(seen.slice(3),['scope','scope']);
  assert.equal(scope.boot,'pending','启动状态由账户入口显式设置，作用域切换不会替它决定');
});

test('an invalid boot state is refused',()=>{
  const {scope}=loadScope();
  assert.throws(()=>scope.setBoot('maybe'),/无效的启动状态/);
});

test('a verified account resolves both read and write keys to the owner',()=>{
  const {scope}=loadScope();
  scope.setOwner(OWNER);
  scope.setPhase('account');
  assert.equal(scope.key('gym-map-training-v1'),'easy-pro-account-scope:'+OWNER+':gym-map-training-v1');
  assert.equal(scope.readKey('gym-map-training-v1'),'easy-pro-account-scope:'+OWNER+':gym-map-training-v1');
  assert.equal(scope.account,true);
});

test('switching identities drops the previous preview immediately',()=>{
  const {scope}=loadScope();
  scope.setPreviewOwner(OWNER,'p1');
  // 账户入口在切换 / 退出时显式清空；这里锁住 scope 本身不会把旧身份带进新身份
  scope.setOwner(OTHER);
  scope.setPhase('account');
  assert.equal(scope.readKey('gym-map-training-v1'),'easy-pro-account-scope:'+OTHER+':gym-map-training-v1');
});

test('the training layer reads its own cache while locked and writes only into a granted identity',()=>{
  const j=readFileSync('src/journal.js','utf8');
  assert.match(j,/const accountPending = \(\) => Boolean\(window\.EasyAccountScope\?\.locked\)/);
  assert.match(j,/window\.EasyAccountScope\?\.readKey\?\.\(storageKey\)/,'locked 读取走只读预览键');
  assert.match(j,/const provisional = \(\) => Boolean\(window\.EasyAccountScope\?\.provisional\)/);
  assert.match(j,/const canRecord = \(\) => Boolean\(storageReadable&&\(!accountLocked\(\)\|\|provisional\(\)\)&&person\(\)/,'没有授权的确认期间仍然禁止写入');
  assert.match(j,/if \(accountLocked\(\) && !provisional\(\)\) throw new JournalError\('请先登录账户后再记录。'\);/,'写入闸门只在授权身份下放行');
  assert.match(j,/if\(why==='scope'\)\{resetAccountState\(\);return;\}/,'只有身份作用域变化才重置业务视图');
});

test('a write grant is explicit, scoped to the preview identity and never survives a scope change',()=>{
  const {scope}=loadScope();
  assert.equal(scope.provisional,false);
  scope.setPreviewOwner(OWNER,'legacy-profile-1');
  assert.equal(scope.provisional,false,'只有预览身份不会打开写入');
  assert.equal(scope.key('gym-map-training-v1'),'easy-pro-account-scope:locked:gym-map-training-v1','未授权时写入仍在隔离命名空间');
  scope.setPreviewWritable(true);
  assert.equal(scope.provisional,true);
  assert.equal(scope.key('gym-map-training-v1'),'easy-pro-account-scope:'+OWNER+':gym-map-training-v1');
  assert.equal(scope.readKey('gym-map-training-v1'),scope.key('gym-map-training-v1'),'读写落在同一个账号命名空间');
  scope.setPreviewWritable(false);
  assert.equal(scope.key('gym-map-training-v1'),'easy-pro-account-scope:locked:gym-map-training-v1','撤销后立即回到隔离命名空间');
  scope.setPreviewWritable(true);
  scope.setPreviewOwner(null);
  assert.equal(scope.provisional,false,'清空预览身份一并撤销写入');
  scope.setPreviewOwner(OWNER,'legacy-profile-1');
  scope.setPreviewWritable(true);
  scope.setOwner(OWNER);
  scope.setPhase('account');
  assert.equal(scope.provisional,false,'身份作用域变化不继承写入授权');
});

test('no real empty state is shown before the identity and data are settled',()=>{
  const picker=readFileSync('src/journal/profile-picker.js','utf8');
  assert.match(picker,/accountPending\(\) \? '正在确认账户数据…' : '请添加训练人'/);
  assert.match(picker,/accountPending\(\) \? window\.EasyAccountScope\?\.previewProfileId : null/,'预览期间仍选中账号自己的档案');
  const daily=readFileSync('src/journal/daily-execution.js','utf8');
  assert.match(daily,/正在确认账户数据，记录暂时不可用；历史记录没有被清除。/);
  assert.match(daily,/暂时无法确认账户数据，历史记录仍保存在这台设备上。/);
  const report=readFileSync('src/journal/history-report.js','utf8');
  assert.match(report,/confirming\?'—':value/,'确认期间不显示 0 天 / 0 组');
  assert.match(report,/confirming \? '正在确认账户数据…' : historyMove/);
});

test('body measurements read the same scope read-only while locked',()=>{
  const m=readFileSync('src/measurements.js','utf8');
  assert.match(m,/const scopedRead = k => \(window\.EasyAccountScope\?\.readKey \? window\.EasyAccountScope\.readKey\(k\) : scoped\(k\)\)/);
  assert.match(m,/localStorage\.getItem\(scopedRead\(measureStorageKey\)\)/);
  assert.match(m,/localStorage\.setItem\(scoped\(measureStorageKey\)/,'写入仍然走隔离键');
});

test('the account entry publishes the boot state and clears the preview on switch or sign-out',()=>{
  const e=readFileSync('src/account-entry.js','utf8');
  assert.match(e,/window\.EasyAccountScope\.setBoot\('ready'\)/);
  assert.match(e,/window\.EasyAccountScope\.setBoot\(local\?'ready':\(state===ACCOUNT_STATES\.UNVERIFIED\?'unverified':'pending'\)\)/);
  assert.match(e,/if\(local\|\|state===ACCOUNT_STATES\.SWITCHING\)window\.EasyAccountScope\.setPreviewOwner\(null\)/,'切换与退出立即清空预览身份');
  assert.match(e,/void service\.localIdentity\?\.\(\)\.then/,'冷启动先记住本机 session 的身份');
  assert.match(e,/localStorage\.getItem\(window\.EasyAccountScope\.keyFor\(id,storageRegistry\.selectedTrainee\)\)/,'预览档案 id 取自上次验证时写入的选择');
});

test('the session service exposes the local identity without a network call',()=>{
  const s=readFileSync('src/account/account-service.mjs','utf8');
  assert.match(s,/localIdentity:async\(\)=>\{try\{return unwrap\(await client\.auth\.getSession\(\)\)\?\.session\?\.user\?\.id\?\?null;\}catch\{return null;\}\},/);
});
