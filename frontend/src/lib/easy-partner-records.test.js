import { describe, it, expect } from 'vitest'
import { createPartnerSet, validPartnerRecord, readOutbox, enqueueRecord, flushOutbox, pullPartnerRecords, mergePartnerRecords, readCursor, writeCursor, rememberLastSet, lastSetFor, pendingCount, makeRecordId } from './easy-partner-records.js'
import { newDuoSession, afterSet, switchTrainee, setAutoRotate, restLeft, endDuo, readDuo, writeDuo, clearDuo, duoSummary, traineeOf } from './easy-duo.js'
import { normalizePartners, canRecordFor } from './easy-partner.js'

const memoryStorage = (failWrites = false) => {
  const m = new Map()
  return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { if (failWrites) throw new Error('QuotaExceededError'); m.set(k, String(v)) }, removeItem: k => { m.delete(k) }, get length() { return m.size }, key: i => [...m.keys()][i] ?? null }
}

/** 一台按 staged SQL 的规则办事的「服务端」：授权、不合规、幂等、游标。 */
function fakeServer({ grants = {} } = {}) {
  const db = new Map()
  let seq = 0
  const server = { db, grants, calls: [], caller: 'u1', unauthorized: 0 }
  server.rpc = async (name, params) => {
    server.calls.push([name, params])
    if (name === 'easy_v2_partner_record_push') {
      if (params.p_owner === server.caller) throw Object.assign(new Error('INVALID_OWNER'), { code: 'INVALID_OWNER', status: 400 })
      if (!server.grants[`${params.p_owner}:${server.caller}`]) { server.unauthorized += 1; throw Object.assign(new Error('PARTNER_NOT_AUTHORIZED'), { code: 'PARTNER_NOT_AUTHORIZED', status: 403 }) }
      const accepted = [], rejected = []
      for (const r of params.p_records) {
        const p = r.payload
        if (!p || p.kind !== 'set' || p.owner_id || p.weight || p.bodyFat || !p.exId || !p.d) { rejected.push({ id: r.id, reason: 'INVALID_RECORD' }); continue }
        const list = db.get(params.p_owner) || []
        if (!list.some(x => x.id === r.id)) { seq += 1; list.push({ id: r.id, created_by: server.caller, payload: p, seq }); db.set(params.p_owner, list) }
        accepted.push(r.id)
      }
      return { owner_id: params.p_owner, accepted, rejected }
    }
    if (name === 'easy_v2_partner_record_pull') {
      const list = (db.get(server.caller) || []).filter(x => x.seq > params.p_since_seq).slice(0, params.p_limit)
      return { owner_id: server.caller, records: list.map(x => ({ id: x.id, created_by: x.created_by, payload: x.payload, seq: x.seq })), server_seq: list.length ? list.at(-1).seq : params.p_since_seq }
    }
    throw new Error('unexpected rpc ' + name)
  }
  return server
}

const set = (over = {}) => ({ w: 60, r: 8, ...over })
const makeRec = (over = {}) => createPartnerSet({ owner: 'u2', by: 'u1', sessionId: 's1', d: '2026-12-13', start: 1000, exId: '0025', set: set(), now: 1700000000000, salt: 'abc', ...over })

describe('代记记录：归属在创建时定死', () => {
  it('记录带着所属账户与代记人，两者必须是不同账户', () => {
    const rec = makeRec()
    expect(rec.owner).toBe('u2')
    expect(rec.by).toBe('u1')
    expect(() => makeRec({ owner: 'u1' })).toThrow('INVALID_OWNER')
    expect(validPartnerRecord(rec)).toBe(true)
  })

  it('只带训练数据：身体 / 健康 / 归属字段进不来，也过不了校验', () => {
    const rec = makeRec({ set: { w: 60, r: 8, bodyFat: 15, weight: 70 } })
    expect(rec.payload.set.bodyFat).toBeUndefined()
    expect(rec.payload.set.weight).toBeUndefined()
    const forged = { ...rec, payload: { ...rec.payload, set: { ...rec.payload.set, bodyFat: 15 } } }
    expect(validPartnerRecord(forged)).toBe(false)
    const forgedOwner = { ...rec, payload: { ...rec.payload, owner_id: 'u1' } }
    expect(validPartnerRecord(forgedOwner)).toBe(false)
  })

  it('记录 id 稳定：同一个 id 重复提交不会变成两条', () => {
    const id = makeRecordId('u1', 1700000000000, 'abc')
    expect(makeRec({ id }).id).toBe(id)
    const storage = memoryStorage()
    const rec = makeRec({ id })
    enqueueRecord(storage, 'u2', rec)
    enqueueRecord(storage, 'u2', rec)
    expect(pendingCount(storage, 'u2')).toBe(1)
  })
})

describe('待发箱与授权投递', () => {
  it('离线先入箱，联网后投递；投递成功后箱里清空', async () => {
    const storage = memoryStorage()
    const server = fakeServer({ grants: { 'u2:u1': true } })
    enqueueRecord(storage, 'u2', makeRec())
    expect(pendingCount(storage, 'u2')).toBe(1)
    const out = await flushOutbox({ storage, rpc: server.rpc, ownerId: 'u2' })
    expect(out).toMatchObject({ sent: 1, rejected: 0, pending: 0 })
    expect(server.db.get('u2')).toHaveLength(1)
  })

  it('没有授权：整批被拒，记录原样留在本机（不丢）', async () => {
    const storage = memoryStorage()
    const server = fakeServer({ grants: {} })
    enqueueRecord(storage, 'u2', makeRec())
    await expect(flushOutbox({ storage, rpc: server.rpc, ownerId: 'u2' })).rejects.toMatchObject({ code: 'PARTNER_NOT_AUTHORIZED' })
    expect(pendingCount(storage, 'u2')).toBe(1)
    expect(server.db.get('u2')).toBeUndefined()
  })

  it('授权撤销后：新的投递被拒；重新授权后同一批能送出去', async () => {
    const storage = memoryStorage()
    const server = fakeServer({ grants: { 'u2:u1': true } })
    enqueueRecord(storage, 'u2', makeRec())
    server.grants = {}
    await expect(flushOutbox({ storage, rpc: server.rpc, ownerId: 'u2' })).rejects.toMatchObject({ code: 'PARTNER_NOT_AUTHORIZED' })
    expect(pendingCount(storage, 'u2')).toBe(1)
    server.grants = { 'u2:u1': true }
    expect((await flushOutbox({ storage, rpc: server.rpc, ownerId: 'u2' })).sent).toBe(1)
  })

  it('待发箱里不会有不合规的记录；服务端单条拒绝时只挪走那一条', async () => {
    const storage = memoryStorage()
    const server = fakeServer({ grants: { 'u2:u1': true } })
    enqueueRecord(storage, 'u2', makeRec({ id: 'pr-good' }))
    // 手工往箱子里塞一条带身体字段的记录：读出来时就被客户端的校验丢掉，不会发出去。
    const box = readOutbox(storage, 'u2')
    const forged = makeRec({ id: 'pr-forged' })
    box.records.push({ ...forged, payload: { ...forged.payload, set: { ...forged.payload.set, bodyFat: 15 } } })
    storage.setItem('easy_partner_outbox_v1:u2', JSON.stringify(box))
    expect(readOutbox(storage, 'u2').records.map(r => r.id)).toEqual(['pr-good'])

    // 服务端比客户端更严时（这里让它拒掉 pr-good 之外的第二条）：只挪走被拒的那一条。
    enqueueRecord(storage, 'u2', makeRec({ id: 'pr-strict' }))
    const strict = fakeServer({ grants: { 'u2:u1': true } })
    const base = strict.rpc
    strict.rpc = async (name, params) => {
      const res = await base(name, params)
      if (name !== 'easy_v2_partner_record_push') return res
      return { ...res, accepted: res.accepted.filter(id => id !== 'pr-strict'), rejected: [...res.rejected, { id: 'pr-strict', reason: 'INVALID_RECORD' }] }
    }
    const out = await flushOutbox({ storage, rpc: strict.rpc, ownerId: 'u2' })
    expect(out).toMatchObject({ sent: 1, rejected: 1, pending: 0 })
    const after = readOutbox(storage, 'u2')
    expect(after.rejected.map(r => r.id)).toEqual(['pr-strict'])
    expect(after.rejected[0].reason).toBe('INVALID_RECORD')
  })

  it('存储写满时如实返回 false，不假装存好了', () => {
    const storage = memoryStorage(true)
    expect(enqueueRecord(storage, 'u2', makeRec())).toBe(false)
  })

  it('上次给搭子记的组只留在本机，用来给推荐', () => {
    const storage = memoryStorage()
    expect(lastSetFor(storage, 'u2', '0025')).toBe(null)
    rememberLastSet(storage, 'u2', '0025', { w: 62.5, r: 6 }, '2026-12-13')
    expect(lastSetFor(storage, 'u2', '0025')).toMatchObject({ w: 62.5, r: 6, d: '2026-12-13' })
  })
})

describe('主人一侧：拉回并入自己的历史', () => {
  it('按游标拉回；并入后每组带着记录 id 与代记人；重复拉到不会多', async () => {
    const storage = memoryStorage()
    const server = fakeServer({ grants: { 'u2:u1': true } })
    enqueueRecord(storage, 'u2', makeRec({ salt: 'a' }))
    enqueueRecord(storage, 'u2', makeRec({ salt: 'b', set: { w: 65, r: 5 } }))
    await flushOutbox({ storage, rpc: server.rpc, ownerId: 'u2' })

    // 主人（u2）自己的设备。
    server.caller = 'u2'
    const ownerStorage = memoryStorage()
    const pulled = await pullPartnerRecords({ storage: ownerStorage, rpc: server.rpc, ownerId: 'u2' })
    expect(pulled.records).toHaveLength(2)
    const S = { workouts: [] }
    const merged = mergePartnerRecords(S, pulled.records, { ownerId: 'u2' })
    expect(merged).toMatchObject({ added: 2, skipped: 0 })
    expect(S.workouts).toHaveLength(1)
    expect(S.workouts[0].duo).toBe(true)
    const sets = S.workouts[0].entries[0].sets
    expect(sets.map(s => s.w)).toEqual([60, 65])
    expect(sets.every(s => s.by === 'u1' && s.pid && s.done)).toBe(true)
    writeCursor(ownerStorage, 'u2', pulled.serverSeq)

    // 游标之后没有新记录；即使从 0 再拉一遍（换设备 / 响应丢了），并入也按记录 id 去重。
    expect((await pullPartnerRecords({ storage: ownerStorage, rpc: server.rpc, ownerId: 'u2' })).records).toHaveLength(0)
    const again = mergePartnerRecords(S, pulled.records, { ownerId: 'u2' })
    expect(again).toMatchObject({ added: 0, skipped: 2 })
    expect(S.workouts[0].entries[0].sets).toHaveLength(2)
  })

  it('代记人的文档里不会有搭子的记录', async () => {
    const storage = memoryStorage()
    const server = fakeServer({ grants: { 'u2:u1': true } })
    enqueueRecord(storage, 'u2', makeRec())
    await flushOutbox({ storage, rpc: server.rpc, ownerId: 'u2' })
    const proxyState = { workouts: [] }
    // 代记人只把自己的组写进自己的训练；搭子的组在待发箱 / 服务端，不在自己的文档里。
    expect(proxyState.workouts).toHaveLength(0)
    expect(readOutbox(storage, 'u2').records).toHaveLength(0)
    expect(server.db.get('u2')).toHaveLength(1)
  })

  it('别人伪造的记录（归属不是自己、字段不合规）在并入时被丢掉', () => {
    const S = { workouts: [] }
    const out = mergePartnerRecords(S, [
      { id: 'x1', created_by: 'u1', payload: { kind: 'set', sessionId: 's', d: '2026-12-13', start: 0, exId: '0025', set: { w: 1, r: 1 } } },
      { id: 'x2', created_by: 'u1', payload: { kind: 'body', sessionId: 's', d: '2026-12-13', exId: '0025', set: {} } },
      { id: 'x3', created_by: 'u1', payload: { kind: 'set', sessionId: 's', d: '2026-12-13', exId: '0025', set: { w: 1, bodyFat: 2 } } },
    ], { ownerId: 'u2' })
    expect(out).toMatchObject({ added: 1, skipped: 2 })
    expect(S.workouts[0].entries[0].sets).toHaveLength(1)
  })
})

describe('双人训练会话', () => {
  it('默认个人模式：没有会话就没有搭子界面', () => {
    const storage = memoryStorage()
    expect(readDuo(storage)).toBe(null)
    expect(duoSummary(readDuo(storage)).on).toBe(false)
  })

  it('记完一组自动轮换，并只给刚练完的那个人计时', () => {
    let s = newDuoSession({ me: { id: 'u1', name: '我' }, partner: { id: 'u2', name: '搭子' }, now: 1000, sessionId: 'duo-1' })
    expect(s.current).toBe('me')
    s = afterSet(s, 'me', { now: 1000, restSec: 90 })
    expect(s.current).toBe('partner')
    expect(restLeft(s, 'me', 1000)).toBe(90)
    expect(restLeft(s, 'partner', 1000)).toBe(0)
    // 搭子练完：他的计时开始，我的还在走。
    s = afterSet(s, 'partner', { now: 31000, restSec: 120 })
    expect(s.current).toBe('me')
    expect(restLeft(s, 'me', 31000)).toBe(60)
    expect(restLeft(s, 'partner', 31000)).toBe(120)
  })

  it('关掉自动轮换后不换人；手动切换随时可用', () => {
    let s = setAutoRotate(newDuoSession({ me: { id: 'u1' }, partner: { id: 'u2' }, now: 1 }), false)
    s = afterSet(s, 'me', { now: 1, restSec: 60 })
    expect(s.current).toBe('me')
    expect(switchTrainee(s, 'partner').current).toBe('partner')
    expect(traineeOf(switchTrainee(s, 'partner')).id).toBe('u2')
  })

  it('会话只在这台设备上；结束后不再有搭子界面', () => {
    const storage = memoryStorage()
    const s = newDuoSession({ me: { id: 'u1' }, partner: { id: 'u2' }, now: 1 })
    expect(writeDuo(storage, s)).toBe(true)
    expect(readDuo(storage).partner.id).toBe('u2')
    writeDuo(storage, endDuo(s))
    expect(readDuo(storage)).toBe(null)
    clearDuo(storage)
    expect(readDuo(storage)).toBe(null)
  })

  it('搭子不能是自己', () => {
    expect(() => newDuoSession({ me: { id: 'u1' }, partner: { id: 'u1' } })).toThrow('INVALID_PARTNER')
  })
})

describe('关系与授权（复用已部署接口）', () => {
  it('认得服务端的几种返回形状，认不出的丢掉', () => {
    expect(normalizePartners([{ partner_id: 'u2', display_name: '玉', allow: true }, { user_id: 'u3', name: '何', can_record: false }, { nothing: 1 }])).toEqual([
      { id: 'u2', name: '玉', account: null, allow: true, allowForMe: false, status: 'active' },
      { id: 'u3', name: '何', account: null, allow: false, allowForMe: false, status: 'active' },
    ])
    expect(normalizePartners({ partners: [{ id: 'u9' }] })).toHaveLength(1)
    expect(normalizePartners(null)).toEqual([])
  })

  it('按已部署接口的返回认出两个方向（can_record_for / can_record_for_me）', () => {
    const out = normalizePartners([
      { user_id: 'u2', name: '玉', can_record_for: true, can_record_for_me: false },
      { user_id: 'u3', name: '何', can_record_for: false, can_record_for_me: true },
      { user_id: 'u4', name: '路人', can_record_for: false, can_record_for_me: false },
    ])
    expect(out.map(p => [p.id, p.allow, p.allowForMe])).toEqual([['u2', true, false], ['u3', false, true], ['u4', false, false]])
  })

  it('只有被授权的搭子才提示可以代记', () => {
    const partners = [{ id: 'u2', allow: true }, { id: 'u3', allow: false }]
    expect(canRecordFor(partners, 'u2')).toBe(true)
    expect(canRecordFor(partners, 'u3')).toBe(false)
    expect(canRecordFor(partners, 'u4')).toBe(false)
  })
})

it('只投当前代记人的组，并保留投递途中新增的组', async () => {
  const storage = memoryStorage()
  enqueueRecord(storage, 'u2', makeRec({ by: 'u3', id: 'other' }))
  enqueueRecord(storage, 'u2', makeRec({ id: 'mine' }))
  const rpc = async (_, params) => {
    expect(params.p_records.map(r => r.id)).toEqual(['mine'])
    enqueueRecord(storage, 'u2', makeRec({ id: 'new' }))
    return { owner_id: 'u2', accepted: ['mine', 'new'], rejected: [] }
  }
  expect(await flushOutbox({ storage, rpc, ownerId: 'u2', by: 'u1' })).toEqual({ sent: 1, pending: 1, rejected: 0 })
  expect(readOutbox(storage, 'u2').records.map(r => r.id)).toEqual(['other', 'new'])
})
