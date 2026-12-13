// 健身搭子 · 双人训练与代记记录的状态（轻量化双人协同，不是社交）。
//
// 默认个人训练：没有会话就没有任何搭子界面。只有用户主动开启双人训练（start）才有这套状态；
// 训练结束（工作副本里没有进行中的训练）自动退出双人模式，并把待发箱里的代记记录投出去。
//
// 归属规则：搭子的组在**创建时**就写进「搭子所属账户」的待发箱，不写进我的训练；
// 我的组照常走现有训练流程。训练结束不做任何拆分。

import { create } from 'zustand'
import { useStore } from './useStore.js'
import { getEasyAccount } from '../lib/easy-account-singleton.js'
import { newDuoSession, afterSet, switchTrainee, setAutoRotate, endDuo, readDuo, writeDuo, clearDuo } from '../lib/easy-duo.js'
import { createPartnerSet, enqueueRecord, flushOutbox, readOutbox, pullPartnerRecords, mergePartnerRecords, writeCursor, rememberLastSet, lastSetFor } from '../lib/easy-partner-records.js'
import { listPartners, invitePartner, acceptPartnerInvite, cancelPartnerInvite, setPartnerAllow } from '../lib/easy-partner.js'
import { todayISO } from '../lib/format.js'

const storage = () => globalThis.localStorage
const persist = s => { if (s) writeDuo(storage(), s); else clearDuo(storage()) }

export const useDuo = create((set, get) => ({
  session: readDuo(storage()),
  partners: [],
  invite: null,
  note: '',
  busy: false,

  async refreshPartners() {
    const acc = getEasyAccount()
    if (!acc.ownerId()) { set({ partners: [] }); return [] }
    const partners = await listPartners(acc.rpc)
    set({ partners })
    return partners
  },

  async createInvite() {
    set({ busy: true, note: '' })
    try { const invite = await invitePartner(getEasyAccount().rpc); set({ invite, busy: false }); return invite }
    catch (e) { set({ busy: false, note: String(e?.message || e) }); throw e }
  },
  async cancelInvite() {
    await cancelPartnerInvite(getEasyAccount().rpc)
    set({ invite: null })
  },
  async accept(token) {
    await acceptPartnerInvite(getEasyAccount().rpc, token)
    await get().refreshPartners()
  },
  async setAllow(partnerId, allow) {
    await setPartnerAllow(getEasyAccount().rpc, partnerId, allow)
    await get().refreshPartners()
  },

  /** 开启双人训练：只有这里会建立会话（用户主动开启）。 */
  start(partner) {
    const me = getEasyAccount().status().account
    if (!me) throw new Error('请先登录')
    const s = newDuoSession({ me: { id: me.user_id, name: me.display_name || '' }, partner: { id: partner.id, name: partner.name || '' } })
    persist(s)
    set({ session: s, note: '' })
    return s
  },

  /** 结束双人训练：自动退出，并把待发箱投出去（失败时记录留在本机）。 */
  async end() {
    const s = get().session
    if (!s) return
    persist(null)
    set({ session: null })
    try { await get().flush() } catch { /* 待发箱原样留着，界面会显示未送达 */ }
  },

  switchTo(who) { const s = switchTrainee(get().session, who); persist(s); set({ session: s }) },
  autoRotate(on) { const s = setAutoRotate(get().session, on); persist(s); set({ session: s }) },

  /** 搭子这一组记完：归属在创建时定死，直接进待发箱；随后给他计时、按设置轮换。 */
  recordPartnerSet({ exId, set, restSec = 0, now = Date.now() }) {
    const s = get().session
    if (!s?.on) throw new Error('没有双人训练')
    const d = todayISO()
    const rec = createPartnerSet({ owner: s.partner.id, by: s.me.id, sessionId: s.sessionId, d, start: s.startedAt, exId, set, now })
    if (!enqueueRecord(storage(), s.partner.id, rec)) { set({ note: '这台设备的存储空间不够，这一组没能存下来。' }); return null }
    rememberLastSet(storage(), s.partner.id, exId, set, d)
    const next = afterSet(s, 'partner', { now, restSec })
    persist(next)
    set({ session: next, note: '' })
    return rec
  },

  /** 我这一组记完（由界面在记完自己的组之后调用）：只给我计时、按设置轮换。 */
  noteMySet({ restSec = 0, now = Date.now() } = {}) {
    const s = get().session
    if (!s?.on) return
    const next = afterSet(s, 'me', { now, restSec })
    persist(next)
    set({ session: next })
  },

  lastFor(exId) {
    const s = get().session
    return s ? lastSetFor(storage(), s.partner.id, exId) : null
  },

  pending() {
    const s = get().session
    return s ? readOutbox(storage(), s.partner.id).records.length : 0
  },
  rejected() {
    const s = get().session
    return s ? readOutbox(storage(), s.partner.id).rejected : []
  },

  /** 投递待发箱。没有授权时服务端整批拒绝：记录留在本机，界面如实说明。 */
  async flush() {
    const s = get().session
    const ownerId = s?.partner?.id
    if (!ownerId) return { sent: 0, rejected: 0, pending: 0 }
    try {
      const out = await flushOutbox({ storage: storage(), rpc: getEasyAccount().rpc, ownerId })
      set({ note: out.pending ? `还有 ${out.pending} 组没送达（对方尚未授权代记，或网络不通）。` : '' })
      return out
    } catch (e) {
      set({ note: String(e?.message || e) })
      throw e
    }
  },

  /** 主人一侧：把别人给自己代记的记录拉回来并入自己的历史（按游标，重复拉到不会多）。 */
  async pullInbox() {
    const acc = getEasyAccount()
    const ownerId = acc.ownerId()
    if (!ownerId) return { added: 0, skipped: 0 }
    const { records, serverSeq } = await pullPartnerRecords({ storage: storage(), rpc: acc.rpc, ownerId })
    if (!records.length) return { added: 0, skipped: 0 }
    let out = null
    useStore.getState().update(S => { out = mergePartnerRecords(S, records, { ownerId }) }, false)
    writeCursor(storage(), ownerId, serverSeq)
    return out
  },
}))

// 训练结束自动退出双人模式；开始训练 / 重新联网时把待发箱投出去。
if (typeof useStore.subscribe === 'function') {
  let hadActive = !!useStore.getState().S?.active
  useStore.subscribe(state => {
    const hasActive = !!state.S?.active
    if (hadActive && !hasActive && useDuo.getState().session?.on) useDuo.getState().end()
    hadActive = hasActive
  })
}
if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  window.addEventListener('online', () => { useDuo.getState().flush().catch(() => {}) })
}
