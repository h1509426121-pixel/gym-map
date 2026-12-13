import { vi, it, expect, afterEach } from 'vitest'
import { useDuo } from './useDuo.js'
import { setActiveOwner } from '../lib/easy-account-scope.js'
import { pendingCount } from '../lib/easy-partner-records.js'

const rpc = vi.hoisted(() => vi.fn())
vi.mock('../lib/easy-account-singleton.js', () => ({
  getEasyAccount: () => ({ ownerId: () => 'me', status: () => ({ account: { user_id: 'me' } }), rpc }),
}))
vi.mock('./useStore.js', () => ({ useStore: {} }))
afterEach(() => vi.unstubAllGlobals())

it('双方记组轮换，退出双人模式后仍可补发离线组', async () => {
  const data = new Map()
  const storage = {
    getItem: key => data.get(key), setItem: (k, v) => data.set(k, v),
    removeItem: k => data.delete(k), key: i => [...data.keys()][i], get length() { return data.size },
  }
  vi.stubGlobal('localStorage', storage)
  setActiveOwner(storage, 'me')
  const duo = useDuo.getState()
  duo.start({ id: 'friend', allow: true })
  duo.noteMySet({ exId: '0025', now: 1000, restSec: 30 })
  expect(useDuo.getState().session.current).toBe('partner')
  const rec = duo.recordPartnerSet({ exId: '0025', set: { w: 20, r: 8 }, now: 2000, restSec: 60 })
  expect(useDuo.getState().session).toMatchObject({ current: 'me', rest: { me: 31000, partner: 62000 } })
  expect(duo.lastFor('0025')).toMatchObject({ w: 20, r: 8 })
  rpc.mockRejectedValueOnce(new Error('offline'))
  await duo.end()
  expect(useDuo.getState().session).toBeNull()
  expect(pendingCount(storage, 'friend')).toBe(1)
  rpc.mockResolvedValueOnce({ owner_id: 'friend', accepted: [rec.id], rejected: [] })
  expect((await duo.flush()).sent).toBe(1)
  expect(pendingCount(storage, 'friend')).toBe(0)
})
