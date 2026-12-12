import { describe, it, expect } from 'vitest'
import { captureTrash, listTrash, restoreFromTrash, purgeFromTrash, applyTrashGone, trashId } from './easy-trash.js'
import { mergeStates, stampChange } from './sync-merge.js'

// 回收站：删除先留底、恢复生成新 id、永久删除留印记、合并时印记压过旧条目。
// 不变量：上一份状态原样不动；恢复出来的记录不与现有记录撞键；原记录的删除印记一直留着。

const clone = o => JSON.parse(JSON.stringify(o))
const workout = (over = {}) => ({ id: 'w1', d: '2026-12-10', start: 1000, end: 2000, entries: [{ id: '0025', sets: [{ w: 60, r: 8, done: true }] }], ...over })
const base = (over = {}) => ({
  unit: 'kg',
  workouts: [workout(), workout({ id: 'w2', d: '2026-12-11', start: 3000 })],
  routines: [{ id: 'r1', name: '推', ex: [{ id: '0025', sets: 3, reps: 5, weight: 60 }] }],
  customEx: [{ id: 'c1', name: '我的动作' }],
  bodyweight: [{ d: '2026-12-10', t: 100, w: 70 }],
  measurements: [{ d: '2026-12-10', t: 100, bodyFat: 18 }],
  gymCards: [{ id: 'g1', name: '铁馆' }],
  equipProfiles: [{ id: 'p1', name: '默认' }],
  favEx: ['0025'],
  ...over,
})
// 一次「真实」改动：先改、再盖章（store 的 update() 就是这么做的）。
const change = (prev, mut, wall = 1000) => {
  const next = clone(prev)
  mut(next)
  next._ts = stampChange(prev, next, wall)
  captureTrash(prev, next, next._ts)
  return next
}

describe('captureTrash', () => {
  it('把这次改动删掉的记录原样放进回收站，上一份状态不动', () => {
    const prev = base()
    const before = JSON.stringify(prev)
    const next = change(prev, S => { S.workouts = S.workouts.filter(w => w.id !== 'w1') })
    expect(JSON.stringify(prev)).toBe(before)
    const item = next.trash[trashId('workouts', 'w1')]
    expect(item.kind).toBe('workouts')
    expect(item.key).toBe('w1')
    expect(item.record).toEqual(workout())
    expect(item.record).not.toBe(prev.workouts[0])
    expect(next.deleted.workouts.w1).toBeGreaterThan(0)
  })

  it('每一种有内容的记录都进回收站，收藏不进去', () => {
    const prev = base()
    const next = change(prev, S => { S.workouts = []; S.routines = []; S.customEx = []; S.bodyweight = []; S.measurements = []; S.gymCards = []; S.equipProfiles = []; S.favEx = [] })
    expect(Object.keys(next.trash).sort()).toEqual([
      trashId('bodyweight', '2026-12-10'), trashId('customEx', 'c1'), trashId('equipProfiles', 'p1'),
      trashId('gymCards', 'g1'), trashId('measurements', '2026-12-10'), trashId('routines', 'r1'), trashId('workouts', 'w1'), trashId('workouts', 'w2'),
    ].sort())
  })

  it('没动过的列表不产生任何回收站条目，也不复制整张表', () => {
    const prev = base()
    const next = change(prev, S => { S.unit = 'lb' })
    expect(next.trash).toBeUndefined()
  })

  it('记录又回到列表里（撤销、导入、原地恢复）就不再算已删除', () => {
    const prev = base()
    const deleted = change(prev, S => { S.workouts = S.workouts.filter(w => w.id !== 'w1') })
    expect(deleted.trash[trashId('workouts', 'w1')]).toBeTruthy()
    const back = change(deleted, S => { S.workouts = [...S.workouts, clone(workout())] }, 2000)
    expect(back.trash[trashId('workouts', 'w1')]).toBeUndefined()
    expect(Object.keys(back.trash)).toHaveLength(0)
  })

  it('同一条记录删两次（中间被撤销放回），回收站里只有最新的一份', () => {
    const prev = base()
    const first = change(prev, S => { S.workouts = S.workouts.filter(w => w.id !== 'w1') }, 1000)
    const back = change(first, S => { S.workouts = [...S.workouts, clone(workout())] }, 2000)
    expect(back.trash[trashId('workouts', 'w1')]).toBeUndefined()
    const second = change(back, S => { S.workouts = S.workouts.filter(w => w.id !== 'w1') }, 3000)
    const items = listTrash(second)
    expect(items).toHaveLength(1)
    expect(items[0].key).toBe('w1')
    expect(items[0].at).toBe(second._ts)
  })
})

describe('restoreFromTrash', () => {
  it('按 id 命名的记录恢复时生成新 id，原记录保持删除', () => {
    const prev = base()
    const next = change(prev, S => { S.workouts = S.workouts.filter(w => w.id !== 'w1') })
    const res = restoreFromTrash(next, trashId('workouts', 'w1'), 5000, () => 'w-new')
    expect(res).toMatchObject({ ok: true, kind: 'workouts', id: 'w-new', isNewId: true })
    expect(next.workouts.map(w => w.id).sort()).toEqual(['w-new', 'w2'])
    expect(next.workouts.find(w => w.id === 'w-new').entries[0].sets[0]).toEqual({ w: 60, r: 8, done: true })
    expect(next.trash[trashId('workouts', 'w1')]).toBeUndefined()
    expect(next.trashGone[trashId('workouts', 'w1')]._ts).toBe(5000)
    // 原记录的删除印记还在：合并时不会因为别的设备还留着它而复活。
    expect(next.deleted.workouts.w1).toBeGreaterThan(0)
  })

  it('恢复出来的记录按日期排回原来的位置', () => {
    const prev = base()
    const next = change(prev, S => { S.workouts = S.workouts.filter(w => w.id !== 'w1') })
    restoreFromTrash(next, trashId('workouts', 'w1'), 5000, () => 'w-new')
    expect(next.workouts.map(w => w.d)).toEqual(['2026-12-10', '2026-12-11'])
  })

  it('按日期命名的记录原地恢复，时间晚于删除印记', () => {
    const prev = base()
    const next = change(prev, S => { S.bodyweight = [] })
    const at = next.deleted.bodyweight['2026-12-10']
    const res = restoreFromTrash(next, trashId('bodyweight', '2026-12-10'), 5000)
    expect(res).toMatchObject({ ok: true, kind: 'bodyweight', id: '2026-12-10', isNewId: false })
    expect(next.bodyweight).toHaveLength(1)
    expect(next.bodyweight[0].w).toBe(70)
    expect(next.bodyweight[0].t).toBeGreaterThan(at)
  })

  it('当天已经有记录时不覆盖，也不丢回收站条目', () => {
    const prev = base()
    const next = change(prev, S => { S.bodyweight = [] })
    next.bodyweight = [{ d: '2026-12-10', t: 9000, w: 71 }]
    const res = restoreFromTrash(next, trashId('bodyweight', '2026-12-10'), 5000)
    expect(res).toEqual({ ok: false, reason: 'exists' })
    expect(next.bodyweight).toEqual([{ d: '2026-12-10', t: 9000, w: 71 }])
    expect(next.trash[trashId('bodyweight', '2026-12-10')]).toBeTruthy()
  })

  it('新 id 撞上现有记录时换一个，不覆盖', () => {
    const prev = base()
    const next = change(prev, S => { S.workouts = S.workouts.filter(w => w.id !== 'w1') })
    let n = 0
    const res = restoreFromTrash(next, trashId('workouts', 'w1'), 5000, () => ['w2', 'w2', 'w3'][n++])
    expect(res.id).toBe('w3')
    expect(next.workouts.filter(w => w.id === 'w2')).toHaveLength(1)
  })

  it('没有这条回收站记录时什么都不做', () => {
    const S = base()
    const before = JSON.stringify(S)
    expect(restoreFromTrash(S, 'workouts:nope', 5000)).toEqual({ ok: false, reason: 'missing' })
    expect(JSON.stringify(S)).toBe(before)
  })
})

describe('purgeFromTrash', () => {
  it('永久删除后内容不再保留，印记留下', () => {
    const prev = base()
    const next = change(prev, S => { S.workouts = S.workouts.filter(w => w.id !== 'w1') })
    expect(purgeFromTrash(next, trashId('workouts', 'w1'), 7000)).toBe(true)
    expect(next.trash[trashId('workouts', 'w1')]).toBeUndefined()
    expect(next.trashGone[trashId('workouts', 'w1')]).toEqual({ at: 7000, _ts: 7000 })
    expect(next.workouts.map(w => w.id)).toEqual(['w2'])
    expect(purgeFromTrash(next, trashId('workouts', 'w1'), 8000)).toBe(false)
  })
})

describe('合并', () => {
  it('两台设备各自删掉的记录都在，印记压过另一台还没同步的旧条目', () => {
    const prev = base()
    const a = change(prev, S => { S.workouts = S.workouts.filter(w => w.id !== 'w1') }, 1000)
    const b = change(prev, S => { S.workouts = S.workouts.filter(w => w.id !== 'w2') }, 1100)
    const merged = mergeStates(a, b)
    expect(Object.keys(merged.trash).sort()).toEqual([trashId('workouts', 'w1'), trashId('workouts', 'w2')])
    // a 把 w1 永久删了，b 还留着它：合并后不能回来。
    purgeFromTrash(a, trashId('workouts', 'w1'), 2000)
    const after = mergeStates(a, b)
    expect(after.trash[trashId('workouts', 'w1')]).toBeUndefined()
    expect(after.trash[trashId('workouts', 'w2')]).toBeTruthy()
    expect(after.workouts.map(w => w.id)).toEqual([])
  })

  it('恢复之后，另一台设备上的旧回收站条目不会把记录带回已删除状态', () => {
    const prev = base()
    const a = change(prev, S => { S.workouts = S.workouts.filter(w => w.id !== 'w1') }, 1000)
    const b = clone(a)
    restoreFromTrash(a, trashId('workouts', 'w1'), 3000, () => 'w-new')
    const merged = mergeStates(a, b)
    expect(merged.trash[trashId('workouts', 'w1')]).toBeUndefined()
    expect(merged.workouts.map(w => w.id).sort()).toEqual(['w-new', 'w2'])
    expect(merged.deleted.workouts.w1).toBeGreaterThan(0)
  })

  it('印记只压过比它旧的条目：之后重新删掉的记录照样进回收站', () => {
    const prev = base()
    const a = change(prev, S => { S.workouts = S.workouts.filter(w => w.id !== 'w1') }, 1000)
    purgeFromTrash(a, trashId('workouts', 'w1'), 2000)
    const again = change(a, S => { S.workouts = [...S.workouts, clone(workout())] }, 3000)
    const second = change(again, S => { S.workouts = S.workouts.filter(w => w.id !== 'w1') }, 4000)
    expect(second.trash[trashId('workouts', 'w1')]._ts).toBeGreaterThan(second.trashGone[trashId('workouts', 'w1')]._ts)
    const merged = applyTrashGone(clone(second))
    expect(merged.trash[trashId('workouts', 'w1')]).toBeTruthy()
  })

  it('逐条合并的表不被当成普通设置整体覆盖', () => {
    // 第二次改动动了回收站本身：stampEdits 会看到 trash 变了，若它不在 OWN_MERGE 里就会被盖上
    // edited.trash，合并时整张表听最后改动的那一份，另一台设备删掉的记录随之丢失。
    const prev = base()
    const a = change(prev, S => { S.workouts = S.workouts.filter(w => w.id !== 'w1') }, 1000)
    const a2 = change(a, S => { purgeFromTrash(S, trashId('workouts', 'w1'), 1500) }, 2000)
    expect(a2.edited?.trash).toBeUndefined()
    expect(a2.edited?.trashGone).toBeUndefined()
    const b = change(prev, S => { S.workouts = S.workouts.filter(w => w.id !== 'w2') }, 1100)
    const merged = mergeStates(a2, b)
    expect(merged.trash[trashId('workouts', 'w2')]).toBeTruthy()
    expect(merged.trash[trashId('workouts', 'w1')]).toBeUndefined()
    // 场馆地图与计划快照是同一类表（STAMPED_MAPS），同样不能被整体覆盖。
    const withMaps = { ...base(), gymMaps: { v1: { id: 'v1', items: [], _ts: 5 } }, planBackups: {} }
    const c = change(withMaps, S => { S.gymMaps.v1.items = [{ id: 'e1' }]; S.gymMaps.v1._ts = 2000 }, 2000)
    expect(c.edited?.gymMaps).toBeUndefined()
  })
})
