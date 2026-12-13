// 本机多档案：同一台设备上多个人轮流记录，各有各的训练记录、计划与身体数据。
//
// 模型
//   · 工作副本（底座自己的 gym_state_v1）永远是「当前档案」的文档；
//   · 其它档案的文档各存在 easy_local_profile_state_v1:<id>，切换时整份换进工作副本；
//   · 切换 = 先把当前档案存进它自己的键 → 改名单 → 整份换进目标档案的文档（lib/easy-doc-replace.js）；
//   · 切换前发出身份信号（lib/easy-account-tabs.js）：其它标签页封住写入后重新加载，底座自己
//     也在写之前同步读这个信号——两份文档合并在一起，比丢掉另一个标签页里没保存的改动严重得多；
//   · 账户模式（已登录）下没有本机档案的切换：一个账户就是一个人。
//
// 中途被打断（切换到一半 App 被杀）
//   先改名单，换完文档之后才写「工作副本属于谁」（easy_local_profile_doc_v1）。两者不一致就是
//   没做完，启动时按名单重做一遍（resumeLocalProfileSwitch）。目标档案的文档在它自己的键里
//   （新档案没有键，就是一份空白档案），所以重做不会丢东西。
//
// 存不下
//   任何一步写不进去都如实失败并回到原样：名单、归属、工作副本都不留在半路。

import { announceIdentityChange } from './easy-account-tabs.js'
import { activeOwner, isMap, readJson, writeJson } from './easy-account-scope.js'
import { switchDocument } from './easy-doc-replace.js'

export const PROFILES_KEY = 'easy_local_profiles_v1'
export const DOC_OWNER_KEY = 'easy_local_profile_doc_v1'
export const UNDO_KEY = 'easy_local_profiles_undo_v1'
export const PROFILE_DOC_PREFIX = 'easy_local_profile_state_v1:'
export const MAX_NAME = 20
export const DEFAULT_NAME = '我'
export const profileDocKey = id => `${PROFILE_DOC_PREFIX}${id}`

const clone = v => JSON.parse(JSON.stringify(v))
const newId = now => `p_${now.toString(36)}_${Math.random().toString(36).slice(2, 8)}`

/** 档案名：去掉首尾空白后 1–20 个字（按字符数，emoji 也算一个字）。不合规返回 null，不截断。 */
export function cleanName(name) {
  const v = typeof name === 'string' ? name.trim() : ''
  return v && [...v].length <= MAX_NAME ? v : null
}

/** 导入时名字撞了车就加后缀，不覆盖也不拒绝。 */
function uniqueName(base, taken) {
  if (!taken.has(base)) return base
  for (let n = 2; n < 100; n++) {
    const candidate = n === 2 ? `${base}（导入）` : `${base}（导入 ${n}）`
    if (!taken.has(candidate)) return candidate
  }
  return `${base}（导入 ${Date.now().toString(36)}）`
}

// ───────────────────────── 名单与归属 ─────────────────────────

/** 档案名单：{ v: 1, active, list: [{ id, name, createdAt, lastUsedAt }] }；没有就返回 null。 */
export function readRegistry(storage) {
  const v = readJson(storage, PROFILES_KEY)
  if (!v || v.v !== 1 || !Array.isArray(v.list)) return null
  const list = v.list.filter(p => p && typeof p.id === 'string' && typeof p.name === 'string')
  if (!list.length) return null
  return { v: 1, active: list.some(p => p.id === v.active) ? v.active : list[0].id, list }
}
export const writeRegistry = (storage, reg) => writeJson(storage, PROFILES_KEY, reg)

export const readDocOwner = storage => { const v = readJson(storage, DOC_OWNER_KEY); return typeof v?.id === 'string' ? v.id : null }
export const writeDocOwner = (storage, id) => writeJson(storage, DOC_OWNER_KEY, { id })

/** 第一次用到时建一个默认档案，把现在的工作副本收归它。存不下就返回 null。 */
export function ensureRegistry(storage, { now = Date.now(), defaultName = DEFAULT_NAME } = {}) {
  const reg = readRegistry(storage)
  if (reg) return reg
  const id = newId(now)
  const next = { v: 1, active: id, list: [{ id, name: defaultName, createdAt: now, lastUsedAt: now }] }
  if (!writeRegistry(storage, next)) return null
  writeDocOwner(storage, id)
  return next
}

/** 账户退出后放进来的本机文档就是当前档案的文档：把归属记上。 */
export function noteLocalDoc(storage, opts = {}) {
  const reg = ensureRegistry(storage, opts)
  if (reg) writeDocOwner(storage, reg.active)
  return reg
}

// ───────────────────────── 档案文档 ─────────────────────────

export const loadProfileDoc = (storage, id) => readJson(storage, profileDocKey(id))
/** 存不下时返回 false —— 调用方必须如实告诉用户，不能假装存好了。 */
export const saveProfileDoc = (storage, id, doc) => writeJson(storage, profileDocKey(id), doc)
export const dropProfileDoc = (storage, id) => { try { storage.removeItem(profileDocKey(id)) } catch { /* 删不掉就留着：下次切换会覆盖 */ } }

// ───────────────────────── 撤销位 ─────────────────────────

/** 最近一次删除 / 导入之前的样子：{ at, reason, active, profiles: [{ id, name, createdAt, lastUsedAt, state }] }。 */
export function readUndo(storage) {
  const v = readJson(storage, UNDO_KEY)
  if (!v || !Array.isArray(v.profiles)) return null
  const profiles = v.profiles.filter(p => p && typeof p.id === 'string' && typeof p.name === 'string' && isMap(p.state))
  if (!profiles.length) return null
  return {
    at: Number(v.at) || 0,
    reason: v.reason === 'import' ? 'import' : 'delete',
    active: typeof v.active === 'string' ? v.active : null,
    profiles,
  }
}
export const writeUndo = (storage, bundle) => writeJson(storage, UNDO_KEY, bundle)
export const clearUndo = storage => { try { storage.removeItem(UNDO_KEY) } catch { /* 留着也无妨 */ } }

// ───────────────────────── 启动恢复 ─────────────────────────

/**
 * 上一次切换档案如果没做完（名单已经改了、归属还没写），按名单重做一遍。
 * 在第一次绘制之前调用；账户模式下什么都不动（工作副本是账户的文档）。
 */
export function resumeLocalProfileSwitch({ store, storage = globalThis.localStorage, restartedState } = {}) {
  if (!store?.getState || typeof restartedState !== 'function') return { resumed: false }
  const reg = readRegistry(storage)
  if (!reg) return { resumed: false }
  const owner = readDocOwner(storage)
  // 从没记过归属：现在的工作副本就按当前档案算，不动它。
  if (owner === null) { writeDocOwner(storage, reg.active); return { resumed: false, adopted: true } }
  if (owner === reg.active) return { resumed: false }
  if (activeOwner(storage)) return { resumed: false, blocked: 'account' }
  const target = loadProfileDoc(storage, reg.active) || restartedState(store.getState().S)
  if (!switchDocument(store, target, storage)) return { resumed: false, blocked: 'no-room' }
  writeDocOwner(storage, reg.active)
  return { resumed: true, to: reg.active }
}

// ───────────────────────── 导出 / 导入的文件 ─────────────────────────

/** 全部档案的导出文件；不是这种文件返回 null。 */
export function parseProfilesFile(file) {
  if (!isMap(file) || file.easyProLocalProfiles !== 1 || !Array.isArray(file.profiles) || !file.profiles.length) return null
  const profiles = []
  for (const p of file.profiles) {
    if (!isMap(p) || !isMap(p.state)) return null
    const name = cleanName(p.name)
    if (!name) return null
    profiles.push({ id: typeof p.id === 'string' ? p.id : null, name, state: p.state })
  }
  const found = profiles.findIndex(p => p.id && p.id === file.active)
  return { profiles, activeIndex: found >= 0 ? found : 0 }
}

// ───────────────────────── 门面 ─────────────────────────

/**
 * @param {{store: object, storage?: Storage, now?: () => number, restartedState: (cur: object) => object,
 *          defaultName?: string, announce?: (storage: Storage) => boolean}} options
 *   store 是 zustand 的 useStore（用到 getState().S / getState().update）；restartedState 由调用方
 *   从 store 传入，这个模块自己不依赖 store。
 */
export function createLocalProfiles({ store, storage = globalThis.localStorage, now = () => Date.now(), restartedState, defaultName = DEFAULT_NAME, announce = announceIdentityChange } = {}) {
  if (!store || typeof store.getState !== 'function') throw new Error('store-required')
  if (typeof restartedState !== 'function') throw new Error('state-factory-required')

  const doc = () => store.getState().S
  /** 有训练正在进行（或正在编辑一条记录）：这份文档不能被换走。 */
  const busy = () => !!doc()?.active
  const fail = reason => ({ ok: false, reason })
  const ok = extra => ({ ok: true, ...extra })
  // 账户模式下不建名单也不动档案：工作副本是账户的文档。
  const registry = () => (activeOwner(storage) ? readRegistry(storage) : ensureRegistry(storage, { now: now(), defaultName }))
  const guardLocal = () => (activeOwner(storage) ? fail('account-mode') : null)

  /**
   * 把目标文档装成工作副本，并记下它属于哪个档案。装不进去（存储满）就回到原样：
   * 名单、归属、内存里的副本都按原来的档案恢复。
   */
  function install(target, next, prev, prevDoc) {
    announce(storage)
    if (switchDocument(store, target, storage)) { writeDocOwner(storage, next.active); return true }
    writeRegistry(storage, prev)
    writeDocOwner(storage, prev.active)
    switchDocument(store, prevDoc, storage)
    return false
  }

  function switchTo(id) {
    const blocked = guardLocal(); if (blocked) return blocked
    const reg = registry()
    if (!reg) return fail('no-registry')
    const target = reg.list.find(p => p.id === id)
    if (!target) return fail('unknown-profile')
    if (id === reg.active) return ok({ id, name: target.name })
    if (busy()) return fail('workout-running')
    const prevDoc = clone(doc())
    if (!saveProfileDoc(storage, reg.active, prevDoc)) return fail('no-room')
    const next = { v: 1, active: id, list: reg.list.map(p => (p.id === id ? { ...p, lastUsedAt: now() } : p)) }
    if (!writeRegistry(storage, next)) return fail('no-room')
    const docOf = loadProfileDoc(storage, id) || restartedState(prevDoc)
    return install(docOf, next, reg, prevDoc) ? ok({ id, name: target.name }) : fail('no-room')
  }

  function create(name) {
    const blocked = guardLocal(); if (blocked) return blocked
    const reg = registry()
    if (!reg) return fail('no-registry')
    const clean = cleanName(name)
    if (!clean) return fail('bad-name')
    if (reg.list.some(p => p.name === clean)) return fail('duplicate-name')
    if (busy()) return fail('workout-running')
    const prevDoc = clone(doc())
    if (!saveProfileDoc(storage, reg.active, prevDoc)) return fail('no-room')
    const id = newId(now())
    const next = { v: 1, active: id, list: [...reg.list, { id, name: clean, createdAt: now(), lastUsedAt: now() }] }
    if (!writeRegistry(storage, next)) return fail('no-room')
    return install(restartedState(prevDoc), next, reg, prevDoc) ? ok({ id, name: clean }) : fail('no-room')
  }

  function rename(id, name) {
    const blocked = guardLocal(); if (blocked) return blocked
    const reg = registry()
    if (!reg) return fail('no-registry')
    if (!reg.list.some(p => p.id === id)) return fail('unknown-profile')
    const clean = cleanName(name)
    if (!clean) return fail('bad-name')
    if (reg.list.some(p => p.id !== id && p.name === clean)) return fail('duplicate-name')
    const next = { ...reg, list: reg.list.map(p => (p.id === id ? { ...p, name: clean } : p)) }
    return writeRegistry(storage, next) ? ok({ id, name: clean }) : fail('no-room')
  }

  /** 删除一个不是当前档案的档案；它整份进撤销位，撤销一次能原样拿回来。 */
  function remove(id) {
    const blocked = guardLocal(); if (blocked) return blocked
    const reg = registry()
    if (!reg) return fail('no-registry')
    if (id === reg.active) return fail('is-current')
    const p = reg.list.find(x => x.id === id)
    if (!p) return fail('unknown-profile')
    const state = loadProfileDoc(storage, id)
    if (!state) return fail('missing-doc')
    if (!writeUndo(storage, { at: now(), reason: 'delete', profiles: [{ ...p, state }] })) return fail('no-room')
    const next = { v: 1, active: reg.active, list: reg.list.filter(x => x.id !== id) }
    if (!writeRegistry(storage, next)) { clearUndo(storage); return fail('no-room') }
    dropProfileDoc(storage, id)
    return ok({ id, name: p.name })
  }

  /**
   * 撤销最近一次删除或导入。删除的档案加回名单；导入则把名单整份换回原来的，
   * 并把当前档案换回原来的那一份（原来的文档都在撤销位里）。
   */
  function undo() {
    const blocked = guardLocal(); if (blocked) return blocked
    const reg = registry()
    if (!reg) return fail('no-registry')
    const bundle = readUndo(storage)
    if (!bundle) return fail('nothing-to-undo')
    if (bundle.reason === 'import' && busy()) return fail('workout-running')
    const list = bundle.profiles.map(({ id, name, createdAt, lastUsedAt }) => ({ id, name, createdAt, lastUsedAt }))
    const written = []
    const dropWritten = () => { for (const w of written) dropProfileDoc(storage, w.id) }
    for (const p of bundle.profiles) {
      if (!saveProfileDoc(storage, p.id, p.state)) { dropWritten(); return fail('no-room') }
      written.push(p)
    }
    if (bundle.reason === 'import') {
      const prevDoc = clone(doc())
      const activeId = list.some(p => p.id === bundle.active) ? bundle.active : list[0].id
      const next = { v: 1, active: activeId, list }
      if (!writeRegistry(storage, next)) { dropWritten(); return fail('no-room') }
      if (!install(loadProfileDoc(storage, activeId), next, reg, prevDoc)) { dropWritten(); return fail('no-room') }
      // 导入进来的档案不再在名单里，它们的键可以删了。
      for (const p of reg.list) dropProfileDoc(storage, p.id)
      clearUndo(storage)
      return ok({ names: list.map(p => p.name), switched: true })
    }
    const next = { v: 1, active: reg.active, list: [...reg.list.filter(p => !list.some(r => r.id === p.id)), ...list] }
    if (!writeRegistry(storage, next)) { dropWritten(); return fail('no-room') }
    clearUndo(storage)
    return ok({ names: list.map(p => p.name) })
  }

  /** 这台设备上的全部本机档案（含当前档案的实时文档）。 */
  function exportAll() {
    const blocked = guardLocal(); if (blocked) return blocked
    const reg = registry()
    if (!reg) return fail('no-registry')
    const profiles = []
    for (const p of reg.list) {
      const state = p.id === reg.active ? clone(doc()) : loadProfileDoc(storage, p.id)
      if (!isMap(state)) return fail('missing-doc')
      profiles.push({ id: p.id, name: p.name, createdAt: p.createdAt, lastUsedAt: p.lastUsedAt, state })
    }
    return ok({ file: { easyProLocalProfiles: 1, exportedAt: new Date(now()).toISOString(), active: reg.active, profiles } })
  }

  /** 导入前先看一眼：这份文件里有几个档案、叫什么、导入后从哪个开始。 */
  function previewImport(file) {
    const parsed = parseProfilesFile(file)
    if (!parsed) return fail('bad-file')
    return ok({ count: parsed.profiles.length, names: parsed.profiles.map(p => p.name), activeName: parsed.profiles[parsed.activeIndex].name })
  }

  /**
   * 用一份导出文件替换这台设备上的全部本机档案。原来的档案整份进撤销位。
   * 导入的档案一律用新的 id：id 只在这台设备上有意义，不沿用文件里的。
   */
  function importAll(file) {
    const blocked = guardLocal(); if (blocked) return blocked
    const reg = registry()
    if (!reg) return fail('no-registry')
    const parsed = parseProfilesFile(file)
    if (!parsed) return fail('bad-file')
    if (busy()) return fail('workout-running')
    const prevDoc = clone(doc())
    const before = reg.list.map(p => ({ ...p, state: p.id === reg.active ? prevDoc : loadProfileDoc(storage, p.id) }))
    if (before.some(p => !isMap(p.state))) return fail('missing-doc')
    if (!writeUndo(storage, { at: now(), reason: 'import', active: reg.active, profiles: before })) return fail('no-room')
    const taken = new Set()
    const fresh = []
    for (const p of parsed.profiles) {
      const name = uniqueName(p.name, taken)
      taken.add(name)
      fresh.push({ id: newId(now()), name, createdAt: now(), lastUsedAt: now(), state: p.state })
    }
    const dropFresh = () => { for (const p of fresh) dropProfileDoc(storage, p.id) }
    const written = []
    for (const p of fresh) {
      if (!saveProfileDoc(storage, p.id, p.state)) { for (const w of written) dropProfileDoc(storage, w.id); clearUndo(storage); return fail('no-room') }
      written.push(p)
    }
    const activeId = (fresh[parsed.activeIndex] || fresh[0]).id
    const next = { v: 1, active: activeId, list: fresh.map(({ id, name, createdAt, lastUsedAt }) => ({ id, name, createdAt, lastUsedAt })) }
    if (!writeRegistry(storage, next)) { dropFresh(); clearUndo(storage); return fail('no-room') }
    if (!install(loadProfileDoc(storage, activeId), next, reg, prevDoc)) { dropFresh(); clearUndo(storage); return fail('no-room') }
    // 旧档案的文档已经整份在撤销位里，这里的键可以删了。
    for (const p of reg.list) dropProfileDoc(storage, p.id)
    return ok({ count: fresh.length, names: fresh.map(p => p.name), active: activeId })
  }

  return Object.freeze({
    status: () => {
      const reg = registry()
      return {
        registry: reg,
        current: reg ? reg.list.find(p => p.id === reg.active) || null : null,
        undo: readUndo(storage),
        busy: busy(),
      }
    },
    switchTo, create, rename, remove, undo, exportAll, previewImport, importAll,
  })
}
