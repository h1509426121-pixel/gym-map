import { describe, it, expect } from 'vitest'
import { createDocSync, syncStateLabel, syncStatusText } from './easy-account-sync.js'

// 云同步闭环：改动 → 自动同步；离线 → 挂起；恢复 → 补推；冲突 → 拉回合并再推。

function fakeStore(initial) {
  const box = { S: initial, subs: [] }
  return {
    box,
    store: {
      getState: () => ({ S: box.S, update: mut => { mut(box.S); box.subs.forEach(f => f()) } }),
      subscribe: f => { box.subs.push(f); return () => { box.subs = box.subs.filter(x => x !== f) } },
    },
  }
}

const unavailable = () => Object.assign(new Error('missing'), { code: 'RPC_UNAVAILABLE', status: 404 })

/** 一台「云端」：一份文档 + 修订；可以指定某次调用失败，或让每次推送都撞上冲突。 */
function fakeCloud({ doc = null, rev = 0, onPush = null } = {}) {
  const cloud = { doc, rev, calls: [], failNext: null }
  const rpc = async (name, params) => {
    cloud.calls.push([name, params])
    if (cloud.failNext === name) { cloud.failNext = null; throw Object.assign(new Error('network down'), { code: 'NETWORK', status: 0 }) }
    if (name === 'easy_v2_doc_pull') {
      if (cloud.doc === 'unavailable') throw unavailable()
      return { owner_id: 'u1', rev: cloud.rev, state: cloud.doc, updated_at: null }
    }
    if (name === 'easy_v2_doc_push') {
      if (onPush && onPush(params, cloud)) throw Object.assign(new Error('conflict'), { code: 'SYNC_CONFLICT', status: 409 })
      if (params.p_base_rev !== cloud.rev) throw Object.assign(new Error('conflict'), { code: 'SYNC_CONFLICT', status: 409 })
      cloud.doc = params.p_state
      cloud.rev += 1
      return { owner_id: 'u1', rev: cloud.rev }
    }
    throw new Error('unexpected rpc ' + name)
  }
  return { cloud, rpc }
}

const make = (initial, cloudOpts, opts = {}) => {
  const { box, store } = fakeStore(initial)
  const { cloud, rpc } = fakeCloud(cloudOpts)
  const changes = []
  const sync = createDocSync({ store, rpc, ownerId: 'u1', now: () => 1000, events: null, debounceMs: 0, backoffMs: [10000], onChange: s => changes.push(s), ...opts })
  return { box, store, cloud, sync, changes }
}

const tick = () => new Promise(r => setTimeout(r, 12))
const pushes = cloud => cloud.calls.filter(c => c[0] === 'easy_v2_doc_push').length
const storedState = cloud => cloud.doc?.state ?? cloud.doc

describe('云同步闭环', () => {
  it('服务端没部署：如实说未部署，不推不重试', async () => {
    const { sync, cloud } = make({ workouts: [] }, { doc: 'unavailable' })
    const r = await sync.start()
    expect(r).toEqual({ available: false })
    expect(sync.status().status).toBe('unavailable')
    expect(pushes(cloud)).toBe(0)
  })

  it('第一次同步：云端没有文档 → 整份推上去', async () => {
    const { sync, cloud } = make({ workouts: [{ id: 'w1', entries: [] }] })
    const r = await sync.start()
    expect(r).toMatchObject({ available: true, rev: 1, pushed: true })
    expect(sync.status().status).toBe('synced')
    expect(storedState(cloud).workouts.map(w => w.id)).toEqual(['w1'])
  })

  it('只接收别的设备的改动时不上传', async () => {
    const local = { workouts: [{ id: 'w1', entries: [] }] }
    const { sync, cloud } = make(local, { doc: { v: 1, state: local }, rev: 4 })
    const r = await sync.start()
    expect(r).toMatchObject({ available: true, rev: 4, pushed: false })
    expect(pushes(cloud)).toBe(0)
    // 没有改动的重复同步同样不推。
    await sync.syncNow()
    expect(pushes(cloud)).toBe(0)
  })

  it('本机改动后自动同步（去抖）', async () => {
    const { sync, store, cloud } = make({ workouts: [] })
    await sync.start()
    expect(pushes(cloud)).toBe(1)
    store.getState().update(S => { S.workouts = [{ id: 'w1', entries: [] }] })
    await tick()
    expect(pushes(cloud)).toBe(2)
    expect(sync.status().status).toBe('synced')
    expect(storedState(cloud).workouts.map(w => w.id)).toEqual(['w1'])
  })

  it('进行中的训练不上传，合并也不把它带进来', async () => {
    const { sync, cloud } = make({ workouts: [], active: { id: 'running-here' } })
    await sync.start()
    expect(storedState(cloud).active).toBeUndefined()
    // 另一台设备推来的文档里带着它自己的进行中训练：本机不接。
    const remote = { v: 1, state: { workouts: [{ id: 'other', entries: [] }], active: { id: 'running-there' } } }
    const { sync: b, box } = make({ workouts: [], active: { id: 'mine' } }, { doc: remote, rev: 9 })
    await b.start()
    expect(box.S.active).toEqual({ id: 'mine' })
  })

  it('基线不符（409）：拉回合并再推，不覆盖', async () => {
    let first = true
    const { sync, cloud } = make({ workouts: [{ id: 'w1', entries: [] }] }, {
      doc: { v: 1, state: { workouts: [] } }, rev: 1,
      // 第一次推的时候云端被别人改了：制造一次冲突。
      onPush: (params, c) => { if (first) { first = false; c.rev = 2; c.doc = { v: 1, state: { workouts: [{ id: 'other', entries: [] }] } }; return true } return false },
    })
    const r = await sync.start()
    expect(r).toMatchObject({ available: true, pushed: true })
    expect(sync.status().status).toBe('synced')
    expect(storedState(cloud).workouts.map(w => w.id).sort()).toEqual(['other', 'w1'])
  })

  it('连续三次都撞上：停在冲突并退避重试，不无限紧循环', async () => {
    const { sync, cloud } = make({ workouts: [] }, { doc: { v: 1, state: {} }, rev: 1, onPush: () => true })
    const r = await sync.start()
    expect(r).toMatchObject({ conflict: true })
    expect(sync.status().status).toBe('conflict')
    expect(pushes(cloud)).toBe(3)
  })

  it('网络失败：如实为离线，改动留在本机，联网后补推', async () => {
    const { sync, store, cloud, box } = make({ workouts: [] })
    await sync.start()
    cloud.failNext = 'easy_v2_doc_pull'
    store.getState().update(S => { S.workouts = [{ id: 'w2', entries: [] }] })
    await tick()
    expect(sync.status().status).toBe('offline')
    expect(box.S.workouts.map(w => w.id)).toEqual(['w2'])
    await sync.syncNow()
    expect(sync.status().status).toBe('synced')
    expect(storedState(cloud).workouts.map(w => w.id)).toEqual(['w2'])
  })

  it('会话失效：不重试，状态为错误', async () => {
    const rpc = async () => { throw Object.assign(new Error('expired'), { code: 'SESSION_REQUIRED', status: 401 }) }
    const s = createDocSync({ store: fakeStore({ workouts: [] }).store, rpc, ownerId: 'u1', events: null, debounceMs: 0, backoffMs: [10000] })
    const r = await s.start()
    expect(r).toMatchObject({ error: 'session' })
    expect(s.status().status).toBe('error')
  })

  it('stop 之后不再同步', async () => {
    const { sync, store, cloud } = make({ workouts: [] })
    await sync.start()
    sync.stop()
    const before = cloud.calls.length
    store.getState().update(S => { S.workouts = [{ id: 'w3', entries: [] }] })
    await tick()
    expect(cloud.calls.length).toBe(before)
    expect(sync.status().status).toBe('idle')
  })

  it('状态文字如实', () => {
    expect(syncStatusText(null, 'unavailable').tone).toBe('warn')
    expect(syncStatusText({ status: 'synced', rev: 3 }, 'ready').text).toContain('3')
    expect(syncStatusText({ status: 'offline' }, 'ready').tone).toBe('warn')
    expect(syncStatusText(null, 'unknown').tone).toBe(null)
  })

  // 界面上只给三种结果：已同步 / 正在同步 / 暂时未同步。原因在同步详情里说。
  it('界面上的同步状态只有三种结果', () => {
    const seen = new Set()
    for (const status of ['idle', 'synced', 'syncing', 'pending', 'offline', 'conflict', 'error', 'unavailable']) {
      seen.add(syncStateLabel({ status }, 'ready'))
    }
    seen.add(syncStateLabel(null, 'ready'))
    seen.add(syncStateLabel(null, 'unavailable'))
    expect([...seen].sort()).toEqual(['已同步', '正在同步', '暂时未同步'].sort())
    expect(syncStateLabel({ status: 'synced' }, 'ready')).toBe('已同步')
    expect(syncStateLabel({ status: 'syncing' }, 'ready')).toBe('正在同步')
    expect(syncStateLabel({ status: 'pending' }, 'ready')).toBe('正在同步')
    expect(syncStateLabel({ status: 'error' }, 'ready')).toBe('暂时未同步')
  })
})

it('离线启动后恢复联网能正常上传', async () => {
  const events = { navigator: { onLine: false } }
  const { sync, cloud } = make({ workouts: [] }, {}, { events })
  await sync.start()
  events.navigator.onLine = true
  await sync.syncNow()
  expect(pushes(cloud)).toBe(1)
})

it('上传途中新增的记录不能标记成已同步，随后自动补推', async () => {
  const { sync, cloud, store } = make({ workouts: [] }, { onPush: (_, c) => {
    if (c.rev === 0) store.getState().update(S => { S.workouts = [{ id: 'later', entries: [] }] })
  } })
  await sync.start()
  expect(sync.status().status).toBe('pending')
  await tick()
  expect(pushes(cloud)).toBe(2)
  expect(storedState(cloud).workouts[0].id).toBe('later')
})

it('退出后晚到的云文档不会合并进当前档案', async () => {
  const pending = Promise.withResolvers()
  let calls = 0
  const { sync, box } = make({ workouts: [] }, {}, { rpc: async () => ++calls === 1 ? {} : pending.promise })
  const task = sync.start()
  await tick()
  sync.stop()
  pending.resolve({ owner_id: 'u1', rev: 1, state: { workouts: [{ id: 'private', entries: [] }] } })
  await task
  expect(box.S.workouts).toEqual([])
  expect(sync.status().status).toBe('idle')
})
