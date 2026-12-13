import { describe, it, expect, vi } from 'vitest'
import { createEasyAccount } from './easy-account.js'

const memoryStorage = () => {
  const m = new Map()
  return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)) }, removeItem: k => { m.delete(k) }, get length() { return m.size }, key: i => [...m.keys()][i] ?? null }
}
const freshState = () => ({ unit: 'kg', lang: 'zh', workouts: [], routines: [], week: {}, bodyweight: [], measurements: [], customMeasurements: [], healthDays: {}, healthGoal: null, trash: {}, conflicts: {} })
const restartedState = cur => ({ ...freshState(), lang: cur?.lang || 'zh' })

function fakeStore(initial) {
  const box = { S: initial }
  return { box, store: { getState: () => ({ S: box.S, update: mut => { mut(box.S); return box.S } }), subscribe: () => () => {} } }
}

const profileRow = (id, seq) => ({ kind: 'profile', item_id: id, payload: { id, name: '何' }, deleted: false, seq })
const setRow = (id, profileId, seq) => ({ kind: 'set', item_id: id, payload: { id, profileId, day: '2026-12-01', movementId: 'm-unknown', mode: 'total', weight: 60, reps: 8 }, deleted: false, seq })

function fakeClient({ rows = [], health = null, doc = null, account = { user_id: 'u1', legacy_profile_id: 'p1', display_name: '何' }, identity = account.user_id } = {}) {
  const calls = []
  return {
    calls,
    localIdentity: () => identity,
    async login(number) { calls.push(['login', number]); return account },
    async register(number) { calls.push(['register', number]); return account },
    async logout() { calls.push(['logout']) },
    async restore() { calls.push(['restore']); return account },
    async changePassword() { calls.push(['changePassword']) },
    async rpc(name, params) {
      calls.push([name, params])
      if (name === 'easy_v2_pull') return { owner_id: account.user_id, server_seq: rows.length, has_more: false, items: rows }
      if (name === 'easy_v2_health_read') return health || { ok: true, owner_id: account.user_id, binding: 'unbound' }
      if (name === 'easy_v2_doc_pull') {
        if (!doc) throw Object.assign(new Error('missing'), { code: 'RPC_UNAVAILABLE', status: 404 })
        return { owner_id: account.user_id, rev: doc.rev, state: doc.state }
      }
      if (name === 'easy_v2_doc_push') return { owner_id: account.user_id, rev: (doc?.rev ?? 0) + 1 }
      throw new Error('unexpected rpc ' + name)
    },
  }
}

const make = (opts = {}) => {
  const storage = opts.storage || memoryStorage()
  const { store, box } = fakeStore(opts.initial || { ...freshState(), workouts: [{ id: 'local-1', entries: [] }] })
  const client = opts.client || fakeClient(opts)
  const account = createEasyAccount({ store, storage, client, freshState, restartedState, now: () => Date.parse('2026-12-13T12:00:00Z') })
  return { account, storage, box, client }
}

describe('统一账户的门面', () => {
  it('登录后读取账户全部历史，并把它存成这个账户自己的副本', async () => {
    const { account, storage, box, client } = make({ rows: [profileRow('p1', 1), setRow('s1', 'p1', 2)] })
    const r = await account.login('13800138000', 'secret123')
    expect(r.account.user_id).toBe('u1')
    expect(r.imported.ok).toBe(true)
    expect(r.imported.counts.sets).toBe(1)
    expect(client.calls.some(c => c[0] === 'easy_v2_pull')).toBe(true)
    // 工作副本里不再有本机那条记录，账户副本已经存下来。
    expect(box.S.workouts.some(w => w.id === 'local-1')).toBe(false)
    expect(JSON.parse(storage.getItem('easy_account_state_v1:u1'))).toBeTruthy()
    expect(JSON.parse(storage.getItem('easy_account_local_state_v1')).workouts[0].id).toBe('local-1')
    expect(account.status().signedIn).toBe(true)
  })

  it('退出登录回到本机模式：本机副本原样回来，账户数据不留在工作副本里', async () => {
    const { account, box } = make({ rows: [profileRow('p1', 1), setRow('s1', 'p1', 2)] })
    await account.login('13800138000', 'secret123')
    await account.logout()
    expect(account.status().signedIn).toBe(false)
    expect(box.S.workouts.map(w => w.id)).toEqual(['local-1'])
  })

  it('两个账户的副本互不混合', async () => {
    const storage = memoryStorage()
    const a = make({ storage, rows: [profileRow('p1', 1), setRow('s1', 'p1', 2)] })
    await a.account.login('13800138000', 'secret123')
    await a.account.logout()
    const b = make({ storage, initial: a.box.S, client: fakeClient({ rows: [profileRow('p2', 1)], account: { user_id: 'u2', legacy_profile_id: 'p2', display_name: '玉' } }) })
    await b.account.login('13900139000', 'secret123')
    expect(b.account.status().account.user_id).toBe('u2')
    // 两个账户各存各的副本；第二个账户的工作副本里没有第一个账户的记录，也没有本机那条记录。
    expect(JSON.parse(storage.getItem('easy_account_state_v1:u1'))).toBeTruthy()
    expect(JSON.parse(storage.getItem('easy_account_state_v1:u2'))).toBeTruthy()
    expect(b.box.S.workouts).toEqual([])
    // 本机副本还在自己的键下，登录第二个账户不会把它带走。
    expect(JSON.parse(storage.getItem('easy_account_local_state_v1')).workouts.map(w => w.id)).toEqual(['local-1'])
  })

  it('云同步没部署时如实报告，不发推送', async () => {
    const { account, client } = make({ rows: [profileRow('p1', 1)] })
    await account.login('13800138000', 'secret123')
    const r = await account.syncDocument()
    expect(r).toEqual({ available: false })
    expect(account.status().docSync).toBe('unavailable')
    expect(client.calls.some(c => c[0] === 'easy_v2_doc_push')).toBe(false)
  })

  it('云同步可用时：登录后自动同步，先拉、合并、再推，并记下修订', async () => {
    const { account, client } = make({ rows: [profileRow('p1', 1)], doc: { rev: 7, state: { ...freshState(), workouts: [{ id: 'remote-1', entries: [] }] } } })
    await account.login('13800138000', 'secret123')
    const r = await account.syncDocument()
    expect(r).toMatchObject({ available: true, rev: 8 })
    expect(client.calls.some(c => c[0] === 'easy_v2_doc_push' && c[1].p_base_rev === 7)).toBe(true)
    expect(account.status().docRev).toBe(8)
    expect(account.status().sync.status).toBe('synced')
  })

  it('设备健康数据：没绑定就如实说没有，绑定就把读数落进状态', async () => {
    const unbound = make({ rows: [profileRow('p1', 1)] })
    await unbound.account.login('13800138000', 'secret123')
    expect((await unbound.account.syncHealth()).binding).toBe('unbound')

    const bound = make({
      rows: [profileRow('p1', 1)],
      health: { ok: true, owner_id: 'u1', binding: 'bound', last_sync_at: '2026-12-13T08:00:00Z', body_measurements: [{ measured_at: '2026-12-13T07:30:00+08:00', source: 'mi_fitness_cloud', weight_kg: 70.2 }], daily_summaries: [] },
    })
    await bound.account.login('13800138000', 'secret123')
    const r = await bound.account.syncHealth()
    expect(r.binding).toBe('bound')
    expect(r.lastSyncAt).toBe('2026-12-13T08:00:00Z')
    expect(r.out.weights).toBeGreaterThan(0)
    expect(bound.box.S.bodyweight.length).toBeGreaterThan(0)
  })

  it('启动恢复：没有登录过就不问服务端；会话失效回到本机模式', async () => {
    const idle = make()
    expect(await idle.account.restore()).toBe(null)
    expect(idle.client.calls).toEqual([])

    const storage = memoryStorage()
    const first = make({ storage, rows: [profileRow('p1', 1)] })
    await first.account.login('13800138000', 'secret123')
    // 重新打开 App：同一个存储、同一份工作副本（App 自己持久化的那份）。
    const again = make({ storage, initial: first.box.S })
    expect((await again.account.restore()).user_id).toBe('u1')

    const gone = make({ storage, initial: first.box.S, client: fakeClient({ identity: null }) })
    expect(await gone.account.restore()).toBe(null)
    expect(gone.account.status().signedIn).toBe(false)
  })

  it('退出并移除：账户在这台设备上的副本也删掉；普通退出则留着', async () => {
    const a = make({ rows: [profileRow('p1', 1), setRow('s1', 'p1', 2)] })
    await a.account.login('13800138000', 'secret123')
    expect(a.storage.getItem('easy_account_state_v1:u1')).toBeTruthy()
    expect(await a.account.logout()).toEqual({ forgot: false })
    expect(a.storage.getItem('easy_account_state_v1:u1')).toBeTruthy()

    const b = make({ storage: a.storage, initial: a.box.S, client: fakeClient({ rows: [profileRow('p1', 1)] }) })
    await b.account.login('13800138000', 'secret123')
    expect(await b.account.logout({ forget: true })).toEqual({ forgot: true })
    expect(b.storage.getItem('easy_account_state_v1:u1')).toBe(null)
    expect(b.account.status().signedIn).toBe(false)
  })

  it('读取历史失败不影响登录：账户已登录，失败原因如实记在结果里', async () => {
    const client = fakeClient({ rows: [] })
    client.rpc = async name => { if (name === 'easy_v2_pull') throw new Error('boom'); throw new Error('unexpected') }
    const { account } = make({ client })
    const r = await account.login('13800138000', 'secret123')
    expect(r.account.user_id).toBe('u1')
    expect(r.imported.ok).toBe(false)
    expect(r.imported.reason).toBe('import-failed')
  })

  it('启动恢复时网络失败：不回本机、不清数据，稍后重试能恢复', async () => {
    const storage = memoryStorage()
    const first = make({ storage, rows: [profileRow('p1', 1)] })
    await first.account.login('13800138000', 'secret123')
    // 重新打开 App：同一份存储与工作副本；这次恢复会话时网络不通。
    const client = fakeClient({ rows: [profileRow('p1', 1)] })
    let offline = true
    client.restore = async () => {
      if (offline) { offline = false; throw Object.assign(new Error('offline'), { code: 'NETWORK', status: 0 }) }
      return { user_id: 'u1', legacy_profile_id: 'p1', display_name: '何', active: true }
    }
    const again = make({ storage, initial: first.box.S, client })
    expect(await again.account.restore()).toBe(null)
    expect(again.account.status().signedIn).toBe(false)
    // 工作副本没有被换回本机，账户副本也还在。
    expect(again.box.S.workouts.some(w => w.id === 'local-1')).toBe(false)
    expect(JSON.parse(storage.getItem('easy_account_state_v1:u1'))).toBeTruthy()
    // 定时器 / 联网事件 / 用户操作都会再试一次：这次恢复成功并开始同步。
    expect((await again.account.restore()).user_id).toBe('u1')
    expect(again.account.status().signedIn).toBe(true)
  })

  it('同步途中会话失效且恢复不了：账户副本存好，回到本机模式', async () => {
    const storage = memoryStorage()
    const client = fakeClient({ rows: [profileRow('p1', 1)], doc: { rev: 1, state: { v: 1, state: { workouts: [] } } } })
    const { account, box } = make({ storage, client })
    await account.login('13800138000', 'secret123')
    const baseRpc = client.rpc
    client.rpc = async (name, params) => {
      if (name.startsWith('easy_v2_doc')) throw Object.assign(new Error('expired'), { code: 'SESSION_REQUIRED', status: 401 })
      return baseRpc(name, params)
    }
    client.restore = async () => null
    await account.syncDocument()
    await new Promise(r => setTimeout(r, 15))
    expect(account.status().signedIn).toBe(false)
    expect(JSON.parse(storage.getItem('easy_account_state_v1:u1'))).toBeTruthy()
    expect(box.S.workouts.map(w => w.id)).toEqual(['local-1'])
  })

  it('同步途中会话失效但会话还能恢复：继续同步，不回本机', async () => {
    const storage = memoryStorage()
    const client = fakeClient({ rows: [profileRow('p1', 1)], doc: { rev: 1, state: { v: 1, state: { workouts: [] } } } })
    const { account } = make({ storage, client })
    await account.login('13800138000', 'secret123')
    const baseRpc = client.rpc
    let expired = true
    client.rpc = async (name, params) => {
      if (expired && name.startsWith('easy_v2_doc')) { expired = false; throw Object.assign(new Error('expired'), { code: 'SESSION_REQUIRED', status: 401 }) }
      return baseRpc(name, params)
    }
    await account.syncDocument()
    await new Promise(r => setTimeout(r, 15))
    expect(account.status().signedIn).toBe(true)
    expect(account.status().sync?.status).not.toBe('error')
  })
})

describe('统一账户的身份切换信号', () => {
  it('登录与退出都会先发出信号，其它标签页据此重新加载', async () => {
    const { account, storage } = make({ rows: [profileRow('p1', 1)] })
    expect(storage.getItem('easy_account_doc_epoch_v1')).toBe(null)
    await account.login('13800138000', 'secret123')
    const afterLogin = storage.getItem('easy_account_doc_epoch_v1')
    expect(afterLogin).toBeTruthy()
    await account.logout()
    const afterLogout = storage.getItem('easy_account_doc_epoch_v1')
    expect(afterLogout).toBeTruthy()
    expect(afterLogout).not.toBe(afterLogin)
  })
})

describe('恢复与异步数据隔离', () => {
  it('同步会话恢复断网时保留工作副本，30 秒后重试', async () => {
    vi.useFakeTimers()
    try {
      const { account, client, box } = make({ doc: { rev: 1, state: { workouts: [] } } })
      await account.login('13800138000', 'secret123')
      await account.syncDocument()
      const rpc = client.rpc
      const restore = client.restore
      client.rpc = async () => { throw Object.assign(new Error('expired'), { status: 401 }) }
      client.restore = async () => { throw Object.assign(new Error('offline'), { code: 'NETWORK', status: 0 }) }
      await account.syncDocument()
      await vi.advanceTimersByTimeAsync(0)
      expect(account.ownerId()).toBe('u1')
      expect(account.status().sync.status).toBe('offline')
      box.S.workouts.push({ id: 'offline-edit', entries: [] })
      client.rpc = rpc
      client.restore = restore
      await vi.advanceTimersByTimeAsync(30000)
      expect(account.status().sync.status).toBe('synced')
      expect(box.S.workouts.some(w => w.id === 'offline-edit')).toBe(true)
    } finally { vi.useRealTimers() }
  })

  it('退出后的设备响应不会写入本机档案', async () => {
    const { account, client, box } = make()
    await account.login('13800138000', 'secret123')
    const pending = Promise.withResolvers()
    client.rpc = () => pending.promise
    const read = account.syncHealth()
    await account.logout()
    pending.resolve({ ok: true, binding: 'bound', owner_id: 'u1', body_measurements: [{ weight_kg: 72, measured_at: '2026-12-13T08:00:00Z' }] })
    await expect(read).rejects.toMatchObject({ code: 'SESSION_CHANGED' })
    expect(account.status().lastHealth).toBeNull()
    expect(box.S.bodyweight).toEqual([])
  })

  it('忘记账户后重新登录会重新读取历史，不沿用已删副本的游标', async () => {
    const id = 'preset:barbell-bench-press'
    const row = setRow('s1', 'p1', 3)
    row.payload.movementId = id
    row.payload.setType = 'work'
    const { account, client, box } = make({ rows: [
      profileRow('p1', 1),
      { kind: 'movement', item_id: id, payload: { id, name: '平板杠铃卧推' }, deleted: false, seq: 2 },
      row,
    ] })
    await account.login('13800138000', 'secret123')
    await account.logout({ forget: true })
    client.calls.length = 0
    await account.login('13800138000', 'secret123')
    expect(client.calls.find(([n]) => n === 'easy_v2_pull')[1].p_since).toBe(0)
    expect(box.S.workouts.length).toBe(1)
  })

  // 真实账户表里只有自定义动作的 movement 行：预置动作是旧版应用内置的，不进账户表。
  // 没有这一条，登录后训练历史是空的（已实测：账户里全部 335 组训练记录都迁不进来）。
  const presetSetRow = (id, profileId, seq, movementId = 'preset:bench-press') => ({
    kind: 'set', item_id: id, deleted: false, seq,
    payload: { id, profileId, day: '2026-12-01', movementId, mode: 'total', weight: 60, reps: 8, setType: 'work' },
  })

  it('账户表没有 movement 行时，登录后训练历史照样迁进来', async () => {
    const { account, box } = make({ rows: [profileRow('p1', 1), presetSetRow('s1', 'p1', 2)] })
    const r = await account.login('13800138000', 'secret123')
    expect(r.imported.ok).toBe(true)
    expect(r.imported.addedCounts.workouts).toBe(1)
    expect(box.S.workouts[0].entries[0].sets[0]).toMatchObject({ w: 60, r: 8 })
  })

  it('挂片记录缺杠铃重量时不迁；这台设备上记了杠铃重量之后重新读取就能迁', async () => {
    const plates = presetSetRow('s1', 'p1', 2, 'preset:smith-squat')
    plates.payload.mode = 'plates'
    plates.payload.weight = 20
    const storage = memoryStorage()
    const { account, box } = make({ storage, rows: [profileRow('p1', 1), plates] })
    const first = await account.login('13800138000', 'secret123')
    expect(first.imported.report.pending.map(p => p.reason)).toEqual(['plates-no-bar'])
    expect(box.S.workouts).toEqual([])
    storage.setItem('easy_legacy_bar_weight_v1', '20')
    const second = await account.importHistory({ force: true })
    expect(second.report.pending).toEqual([])
    expect(box.S.workouts[0].entries[0].sets[0]).toMatchObject({ w: 60, r: 8 })
  })

  it('重开 App 时自愈：账户副本是空的、云端有记录，就重新读一次并如实记下结果', async () => {
    const rows = [profileRow('p1', 1), presetSetRow('s1', 'p1', 2)]
    const account = { user_id: 'u1', legacy_profile_id: 'p1', display_name: '何' }
    const calls = []
    const client = {
      localIdentity: () => 'u1',
      async login() { return account },
      async restore() { calls.push(['restore']); return account },
      async logout() {},
      async rpc(name, params) {
        calls.push([name, params])
        if (name === 'easy_v2_pull') return { owner_id: 'u1', server_seq: rows.length, has_more: false, items: rows.filter(r => r.seq > (params?.p_since ?? 0)) }
        if (name === 'easy_v2_health_read') return { ok: true, owner_id: 'u1', binding: 'unbound' }
        if (name === 'easy_v2_doc_pull') throw Object.assign(new Error('missing'), { code: 'RPC_UNAVAILABLE', status: 404 })
        if (name === 'easy_v2_doc_push') return { owner_id: 'u1', rev: 1 }
        throw new Error('unexpected rpc ' + name)
      },
    }
    const storage = memoryStorage()
    // 旧版本留下的现场：游标已经记下「读过了」，账户副本却是空的，也没有任何读取结果。
    storage.setItem('easy_account_active_owner_v1', JSON.stringify({ owner: 'u1' }))
    storage.setItem('easy_account_state_v1:u1', JSON.stringify(freshState()))
    storage.setItem('easy_account_items_cursor_v1:u1', '2')
    const { account: facade, box } = make({ storage, initial: { ...freshState() }, client })
    await facade.restore()
    await new Promise(r => setTimeout(r, 20))
    expect(calls.some(c => c[0] === 'easy_v2_pull')).toBe(true)
    expect(box.S.workouts.length).toBe(1)
    expect(JSON.parse(storage.getItem('easy_account_import_v1:u1')).counts.sets).toBe(1)
  })
})
