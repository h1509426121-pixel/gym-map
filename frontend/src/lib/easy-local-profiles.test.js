import { describe, it, expect } from 'vitest'
import {
  createLocalProfiles, resumeLocalProfileSwitch, readRegistry, readDocOwner, readUndo, parseProfilesFile,
  PROFILES_KEY, DOC_OWNER_KEY, UNDO_KEY, profileDocKey,
} from './easy-local-profiles.js'
import { WORKING_KEY } from './easy-doc-replace.js'
import { ACTIVE_OWNER_KEY } from './easy-account-scope.js'
import { DOC_EPOCH_KEY } from './easy-account-tabs.js'

const memoryStorage = () => {
  const m = new Map()
  const fail = new Set()
  return {
    getItem: k => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { if (fail.has(k)) throw new Error('QuotaExceededError'); m.set(k, String(v)) },
    removeItem: k => { m.delete(k) },
    get length() { return m.size },
    key: i => [...m.keys()][i] ?? null,
    has: k => m.has(k),
    failOn: (...keys) => { for (const k of keys) fail.add(k) },
  }
}

const freshState = () => ({ unit: 'kg', lang: 'zh', workouts: [], routines: [], week: {}, bodyweight: [], measurements: [], customMeasurements: [], healthDays: {}, healthGoal: null, trash: {}, conflicts: {}, active: null })
const restartedState = cur => ({ ...freshState(), lang: cur?.lang || 'zh' })
const ids = S => (S.workouts || []).map(w => w.id)
const names = profiles => profiles.status().registry.list.map(p => p.name)

// 底座 store 的等价物：update 换掉内存里的副本并把它写进存储（写不进去时底座只提示，副本留在内存里）。
function fakeStore(storage, initial) {
  const box = { S: initial }
  const store = {
    getState: () => ({
      S: box.S,
      update: mut => {
        const next = JSON.parse(JSON.stringify(box.S))
        mut(next)
        next._ts = (Number(next._ts) || 0) + 1
        box.S = next
        try { storage.setItem(WORKING_KEY, JSON.stringify(next)) } catch { /* 存储满：底座自己的提示 */ }
        return next
      },
    }),
    subscribe: () => () => {},
  }
  return { box, store }
}

const make = (opts = {}) => {
  const storage = opts.storage || memoryStorage()
  const { store, box } = fakeStore(storage, opts.initial || { ...freshState(), workouts: [{ id: 'w1', d: '2026-12-01', entries: [] }] })
  const profiles = createLocalProfiles({ store, storage, restartedState, now: () => Date.parse('2026-12-13T09:00:00Z') })
  return { profiles, storage, box }
}

describe('本机档案：名单与切换', () => {
  it('第一次用到时建一个默认档案，把现在的工作副本收归它', () => {
    const { profiles, storage, box } = make()
    const st = profiles.status()
    expect(st.registry.list).toHaveLength(1)
    expect(st.current.name).toBe('我')
    expect(st.current.id).toBe(st.registry.active)
    expect(readDocOwner(storage)).toBe(st.registry.active)
    expect(storage.has(profileDocKey(st.registry.active))).toBe(false)
    expect(ids(box.S)).toEqual(['w1'])
  })

  it('添加档案：新档案从空白开始，只沿用语言；原来的文档留在自己的键里', () => {
    const { profiles, storage, box } = make()
    const first = profiles.status().current.id
    const r = profiles.create(' 玉 ')
    expect(r).toMatchObject({ ok: true, name: '玉' })
    expect(ids(box.S)).toEqual([])
    expect(box.S.lang).toBe('zh')
    expect(profiles.status().current.name).toBe('玉')
    expect(ids(JSON.parse(storage.getItem(profileDocKey(first))))).toEqual(['w1'])
    expect(readDocOwner(storage)).toBe(r.id)
  })

  it('切换档案：两份文档互不混合，切回来原样回来', () => {
    const { profiles, box } = make()
    const first = profiles.status().current.id
    profiles.create('玉')
    box.S.workouts = [{ id: 'y1', d: '2026-12-02', entries: [] }]
    box.S.bodyweight = [{ d: '2026-12-02', w: 60 }]
    expect(profiles.switchTo(first)).toMatchObject({ ok: true })
    expect(ids(box.S)).toEqual(['w1'])
    expect(box.S.bodyweight).toEqual([])
    expect(profiles.switchTo(profiles.status().registry.list[1].id)).toMatchObject({ ok: true })
    expect(ids(box.S)).toEqual(['y1'])
    expect(box.S.bodyweight).toEqual([{ d: '2026-12-02', w: 60 }])
  })

  it('切到当前档案、或者不存在的档案，都不动文档', () => {
    const { profiles, box } = make()
    const id = profiles.status().current.id
    expect(profiles.switchTo(id)).toMatchObject({ ok: true })
    expect(profiles.switchTo('nope')).toEqual({ ok: false, reason: 'unknown-profile' })
    expect(ids(box.S)).toEqual(['w1'])
  })

  it('有训练在进行时拒绝切换与添加，什么都不改', () => {
    const { profiles, box } = make()
    const first = profiles.status().current.id
    profiles.create('玉')
    box.S.active = { id: 'a1', start: 1, entries: [] }
    expect(profiles.status().busy).toBe(true)
    expect(profiles.switchTo(first)).toEqual({ ok: false, reason: 'workout-running' })
    expect(profiles.create('第三个人')).toEqual({ ok: false, reason: 'workout-running' })
    expect(names(profiles)).toEqual(['我', '玉'])
    expect(ids(box.S)).toEqual([])
    expect(box.S.active).toBeTruthy()
  })

  it('切换前发出身份信号，其它标签页据此重新加载', () => {
    const { profiles, storage } = make()
    const first = profiles.status().current.id
    profiles.create('玉')
    const epoch = storage.getItem(DOC_EPOCH_KEY)
    expect(epoch).toBeTruthy()
    profiles.switchTo(first)
    expect(storage.getItem(DOC_EPOCH_KEY)).not.toBe(epoch)
  })
})

describe('本机档案：存不下', () => {
  it('保存当前档案时存不下：拒绝切换，名单、归属、文档都原样', () => {
    const { profiles, storage, box } = make()
    const first = profiles.status().current.id
    profiles.create('玉')
    const second = profiles.status().current.id
    storage.failOn(profileDocKey(second))
    expect(profiles.switchTo(first)).toEqual({ ok: false, reason: 'no-room' })
    expect(profiles.status().registry.active).toBe(second)
    expect(readDocOwner(storage)).toBe(second)
    expect(ids(box.S)).toEqual([])
  })

  it('工作副本没写进去时回滚：名单、归属、内存里的副本都回到原来的档案', () => {
    const { profiles, storage, box } = make()
    const first = profiles.status().current.id
    profiles.create('玉')
    const second = profiles.status().current.id
    storage.failOn(WORKING_KEY)
    expect(profiles.switchTo(first)).toEqual({ ok: false, reason: 'no-room' })
    expect(profiles.status().registry.active).toBe(second)
    expect(readDocOwner(storage)).toBe(second)
    expect(ids(box.S)).toEqual([])
  })

  it('添加档案时存不下：名单里没有新档案，文档还是原来那份', () => {
    const { profiles, storage, box } = make()
    storage.failOn(WORKING_KEY)
    expect(profiles.create('玉')).toEqual({ ok: false, reason: 'no-room' })
    expect(names(profiles)).toEqual(['我'])
    expect(ids(box.S)).toEqual(['w1'])
    expect(readDocOwner(storage)).toBe(profiles.status().registry.active)
  })
})

describe('本机档案：启动恢复', () => {
  // 两个档案：「我」有 a1，「玉」有 b1；现在是玉，工作副本是 b1。
  const setup = () => {
    const storage = memoryStorage()
    const { store, box } = fakeStore(storage, { ...freshState(), workouts: [{ id: 'a1' }] })
    const profiles = createLocalProfiles({ store, storage, restartedState })
    const first = profiles.status().current.id
    profiles.create('玉')
    const second = profiles.status().current.id
    box.S.workouts = [{ id: 'b1' }]
    profiles.switchTo(first)
    profiles.switchTo(second)
    return { storage, store, box, profiles, first, second }
  }

  it('切换被打断（名单改了、归属还没写）：按名单重做一遍', () => {
    const { storage, store, box, first, second } = setup()
    storage.setItem(PROFILES_KEY, JSON.stringify({ ...readRegistry(storage), active: first }))
    expect(readDocOwner(storage)).toBe(second)
    expect(resumeLocalProfileSwitch({ store, storage, restartedState })).toMatchObject({ resumed: true, to: first })
    expect(ids(box.S)).toEqual(['a1'])
    expect(readDocOwner(storage)).toBe(first)
  })

  it('目标档案没有键（刚添加的新档案）：重做得到一份空白档案', () => {
    const { storage, store, box, profiles, second } = setup()
    const third = 'p_new'
    storage.setItem(PROFILES_KEY, JSON.stringify({ v: 1, active: third, list: [...readRegistry(storage).list, { id: third, name: '新', createdAt: 1, lastUsedAt: 1 }] }))
    storage.setItem(DOC_OWNER_KEY, JSON.stringify({ id: second }))
    expect(resumeLocalProfileSwitch({ store, storage, restartedState })).toMatchObject({ resumed: true, to: third })
    expect(ids(box.S)).toEqual([])
    expect(readDocOwner(storage)).toBe(third)
    expect(profiles.status().current.name).toBe('新')
  })

  it('从没记过归属：不换文档，只补记归属', () => {
    const { storage, store, box, second } = setup()
    storage.removeItem(DOC_OWNER_KEY)
    expect(resumeLocalProfileSwitch({ store, storage, restartedState })).toMatchObject({ resumed: false, adopted: true })
    expect(ids(box.S)).toEqual(['b1'])
    expect(readDocOwner(storage)).toBe(second)
  })

  it('做完了的切换不用重做', () => {
    const { storage, store, box } = setup()
    expect(resumeLocalProfileSwitch({ store, storage, restartedState })).toEqual({ resumed: false })
    expect(ids(box.S)).toEqual(['b1'])
  })

  it('账户模式下不动工作副本', () => {
    const { storage, store, box, first, second } = setup()
    storage.setItem(PROFILES_KEY, JSON.stringify({ ...readRegistry(storage), active: first }))
    storage.setItem(DOC_OWNER_KEY, JSON.stringify({ id: second }))
    storage.setItem(ACTIVE_OWNER_KEY, JSON.stringify({ owner: 'u1' }))
    box.S.workouts = [{ id: 'account-1' }]
    expect(resumeLocalProfileSwitch({ store, storage, restartedState })).toMatchObject({ resumed: false, blocked: 'account' })
    expect(ids(box.S)).toEqual(['account-1'])
  })

  it('没有名单就没有可恢复的切换', () => {
    const storage = memoryStorage()
    const { store } = fakeStore(storage, freshState())
    expect(resumeLocalProfileSwitch({ store, storage, restartedState })).toEqual({ resumed: false })
  })
})

describe('本机档案：改名与删除', () => {
  it('改名：空名、超长、重名都被拒，合规的改成功', () => {
    const { profiles } = make()
    const first = profiles.status().current.id
    profiles.create('玉')
    expect(profiles.rename(first, '   ')).toEqual({ ok: false, reason: 'bad-name' })
    expect(profiles.rename(first, '一'.repeat(21))).toEqual({ ok: false, reason: 'bad-name' })
    expect(profiles.rename(first, '玉')).toEqual({ ok: false, reason: 'duplicate-name' })
    expect(profiles.rename('nope', '何')).toEqual({ ok: false, reason: 'unknown-profile' })
    expect(profiles.rename(first, ' 何 ')).toMatchObject({ ok: true, name: '何' })
    expect(names(profiles)).toEqual(['何', '玉'])
  })

  it('删除：当前档案不能删；删掉的档案进撤销位，撤销后原样回来', () => {
    const { profiles, storage } = make()
    const first = profiles.status().current.id
    profiles.create('玉')
    expect(profiles.remove(profiles.status().current.id)).toEqual({ ok: false, reason: 'is-current' })
    expect(profiles.remove('nope')).toEqual({ ok: false, reason: 'unknown-profile' })
    expect(profiles.remove(first)).toMatchObject({ ok: true, name: '我' })
    expect(names(profiles)).toEqual(['玉'])
    expect(storage.has(profileDocKey(first))).toBe(false)
    const undo = readUndo(storage)
    expect(undo.reason).toBe('delete')
    expect(ids(undo.profiles[0].state)).toEqual(['w1'])
    expect(profiles.undo()).toMatchObject({ ok: true, names: ['我'] })
    expect(names(profiles)).toEqual(['玉', '我'])
    expect(ids(JSON.parse(storage.getItem(profileDocKey(first))))).toEqual(['w1'])
    expect(readUndo(storage)).toBe(null)
    expect(profiles.undo()).toEqual({ ok: false, reason: 'nothing-to-undo' })
  })

  it('撤销位只留最近一次删除', () => {
    const { profiles } = make()
    const first = profiles.status().current.id
    profiles.create('玉')
    const second = profiles.status().current.id
    profiles.create('第三个人')
    profiles.remove(first)
    profiles.remove(second)
    expect(names(profiles)).toEqual(['第三个人'])
    expect(profiles.status().undo.profiles.map(p => p.name)).toEqual(['玉'])
  })

  it('撤销位写不下就不删', () => {
    const { profiles, storage } = make()
    const first = profiles.status().current.id
    profiles.create('玉')
    storage.failOn(UNDO_KEY)
    expect(profiles.remove(first)).toEqual({ ok: false, reason: 'no-room' })
    expect(names(profiles)).toEqual(['我', '玉'])
    expect(storage.has(profileDocKey(first))).toBe(true)
  })
})

describe('本机档案：导出与导入全部档案', () => {
  // 两个档案：「我」有 w1（当前），「玉」有 y1 与一个计划。
  const twoProfiles = () => {
    const ctx = make()
    const first = ctx.profiles.status().current.id
    ctx.profiles.create('玉')
    const second = ctx.profiles.status().current.id
    ctx.box.S.workouts = [{ id: 'y1' }]
    ctx.box.S.routines = [{ id: 'r-y', name: '玉的计划', ex: [] }]
    ctx.profiles.switchTo(first)
    return { ...ctx, first, second }
  }

  it('导出包含每个档案的文档，当前档案用实时文档', () => {
    const { profiles, box } = twoProfiles()
    box.S.workouts = [{ id: 'w1' }, { id: 'w2' }]
    const r = profiles.exportAll()
    expect(r.ok).toBe(true)
    expect(r.file.easyProLocalProfiles).toBe(1)
    expect(r.file.profiles.map(p => p.name)).toEqual(['我', '玉'])
    expect(r.file.profiles.map(p => ids(p.state))).toEqual([['w1', 'w2'], ['y1']])
    expect(r.file.profiles[1].state.routines[0].name).toBe('玉的计划')
    expect(r.file.active).toBe(r.file.profiles[0].id)
  })

  it('导入替换全部本机档案：新的 id；撤销后名单、当前档案、文档都回到导入之前', () => {
    const { profiles, storage, box, first, second } = twoProfiles()
    const r = profiles.importAll(profiles.exportAll().file)
    expect(r).toMatchObject({ ok: true, count: 2 })
    const imported = profiles.status()
    expect(imported.registry.list.map(p => p.name)).toEqual(['我', '玉'])
    expect(imported.registry.list.every(p => p.id !== first && p.id !== second)).toBe(true)
    expect(ids(box.S)).toEqual(['w1'])
    expect(readUndo(storage).reason).toBe('import')

    expect(profiles.undo()).toMatchObject({ ok: true, switched: true })
    const after = profiles.status()
    expect(after.registry.list.map(p => p.id)).toEqual([first, second])
    expect(after.registry.active).toBe(first)
    expect(ids(box.S)).toEqual(['w1'])
    expect(ids(JSON.parse(storage.getItem(profileDocKey(second))))).toEqual(['y1'])
    expect(readUndo(storage)).toBe(null)
  })

  it('导入时名字撞车加后缀，不覆盖也不拒绝', () => {
    const { profiles } = twoProfiles()
    const exported = profiles.exportAll().file
    const r = profiles.importAll({ ...exported, profiles: exported.profiles.map(p => ({ ...p, name: '我' })) })
    expect(r.ok).toBe(true)
    expect(names(profiles)).toEqual(['我', '我（导入）'])
  })

  it('不是全部档案备份的文件被拒，什么都不改', () => {
    const { profiles, storage } = twoProfiles()
    const before = storage.getItem(PROFILES_KEY)
    expect(profiles.previewImport({ workouts: [] })).toEqual({ ok: false, reason: 'bad-file' })
    expect(profiles.importAll({ easyProLocalProfiles: 1, profiles: [{ name: '', state: {} }] })).toEqual({ ok: false, reason: 'bad-file' })
    expect(profiles.importAll({ easyProLocalProfiles: 1, profiles: [{ name: 'x' }] })).toEqual({ ok: false, reason: 'bad-file' })
    expect(parseProfilesFile(null)).toBe(null)
    expect(storage.getItem(PROFILES_KEY)).toBe(before)
  })

  it('导入前可以先看一眼：几个档案、叫什么、从哪个开始', () => {
    const { profiles } = twoProfiles()
    expect(profiles.previewImport(profiles.exportAll().file)).toMatchObject({ ok: true, count: 2, names: ['我', '玉'], activeName: '我' })
  })

  it('账户模式下所有改动都被拒绝', () => {
    const { profiles, storage } = twoProfiles()
    storage.setItem(ACTIVE_OWNER_KEY, JSON.stringify({ owner: 'u1' }))
    expect(profiles.create('新')).toEqual({ ok: false, reason: 'account-mode' })
    expect(profiles.switchTo('x')).toEqual({ ok: false, reason: 'account-mode' })
    expect(profiles.rename('x', 'y')).toEqual({ ok: false, reason: 'account-mode' })
    expect(profiles.remove('x')).toEqual({ ok: false, reason: 'account-mode' })
    expect(profiles.undo()).toEqual({ ok: false, reason: 'account-mode' })
    expect(profiles.exportAll()).toEqual({ ok: false, reason: 'account-mode' })
    expect(profiles.importAll({})).toEqual({ ok: false, reason: 'account-mode' })
    expect(profiles.status().registry.list.map(p => p.name)).toEqual(['我', '玉'])
  })
})
