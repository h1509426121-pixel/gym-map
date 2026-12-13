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
import { newDuoSession, afterSet, switchTrainee, setAutoRotate, readDuo, writeDuo, clearDuo } from '../lib/easy-duo.js'
import { createPartnerSet, enqueueRecord, pendingOwners, flushOutbox, readOutbox, pullPartnerRecords, mergePartnerRecords, writeCursor, rememberLastSet, lastSetFor } from '../lib/easy-partner-records.js'
import { listPartners, invitePartner, acceptPartnerInvite, cancelPartnerInvite, setPartnerAllow, listPartnerLinks, requestPartnerLink, respondPartnerLink, cancelPartnerLink, unlinkPartner } from '../lib/easy-partner.js'
import { activeOwner } from '../lib/easy-account-scope.js'
import { todayISO } from '../lib/format.js'

const storage = () => globalThis.localStorage
const persist = s => { if (s) writeDuo(storage(), s); else clearDuo(storage()) }

function initialSession() {
  const s = readDuo(storage())
  return s && s.me.id === activeOwner(storage()) ? s : null
}

export const useDuo = create((set, get) => ({
  session: initialSession(),
  partners: [],
  invite: null,
  // 按数字账号邀请（staged）：null = 还没问过服务器；false = 服务器没部署这个接口。
  links: [],
  linksAvailable: null,
  note: '',
  busy: false,

  async refreshPartners() {
    const acc = getEasyAccount()
    if (!acc.ownerId()) { set({ partners: [] }); return [] }
    const owner = acc.ownerId()
    const partners = await listPartners(acc.rpc)
    if (owner !== acc.ownerId()) return []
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

  /** 待确认的按账号邀请。服务器没部署（404）时如实记下「不可用」，不抛错。 */
  async refreshLinks() {
    const acc = getEasyAccount()
    if (!acc.ownerId()) { set({ links: [], linksAvailable: null }); return [] }
    const owner = acc.ownerId()
    try {
      const links = await listPartnerLinks(acc.rpc)
      if (owner !== acc.ownerId()) return []
      set({ links, linksAvailable: true })
      return links
    } catch (e) {
      if (e?.code === 'RPC_UNAVAILABLE') { set({ links: [], linksAvailable: false }); return [] }
      throw e
    }
  },
  /** 按对方的数字账号发出邀请：账号 → 登录邮箱由已部署的 Edge Function 解析，邮箱不展示给用户。 */
  async requestLink(accountNumber) {
    const acc = getEasyAccount()
    const email = await acc.resolveAccountEmail(accountNumber)
    const r = await requestPartnerLink(acc.rpc, email)
    await get().refreshLinks()
    return r
  },
  async respondLink(requestId, accept) {
    await respondPartnerLink(getEasyAccount().rpc, requestId, accept)
    await get().refreshLinks()
    await get().refreshPartners()
  },
  async cancelLink(requestId) {
    await cancelPartnerLink(getEasyAccount().rpc, requestId)
    await get().refreshLinks()
  },
  /** 解除绑定：两个方向的代记授权一次删掉（staged）。 */
  async unlink(partnerId) {
    await unlinkPartner(getEasyAccount().rpc, partnerId)
    await get().refreshPartners()
  },

  /** 开启双人训练：只有这里会建立会话（用户主动开启）。 */
  start(partner) {
    const me = getEasyAccount().status().account
    if (!me) throw new Error('请先登录')
    // 双人训练里是我替对方记组（归属在创建时就写给对方）：对方必须已经授权我代记
    // （已部署接口的 can_record_for，normalizePartners 读成 partner.allow）。
    if (!partner?.allow) throw new Error('对方还没有授权你代记，暂时不能开始双人训练。')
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
    set({ session: null, note: '' })
    try { await get().flush() } catch { /* 待发箱原样留着，界面会显示未送达 */ }
  },

  switchTo(who) { const s = switchTrainee(get().session, who); persist(s); set({ session: s }) },
  autoRotate(on) { const s = setAutoRotate(get().session, on); persist(s); set({ session: s }) },

  /** 搭子这一组记完：归属在创建时定死，直接进待发箱；随后给他计时、按设置轮换。 */
  recordPartnerSet({ exId, set: row, restSec = 0, now = Date.now() }) {
    const s = get().session
    if (!s?.on || s.current !== 'partner' || getEasyAccount().ownerId() !== s.me.id || activeOwner(storage()) !== s.me.id) {
      set({ note: '当前无法代记，请检查登录账户和训练者。' })
      return null
    }
    const d = todayISO()
    const rec = createPartnerSet({ owner: s.partner.id, by: s.me.id, sessionId: s.sessionId, d, start: s.startedAt, exId, set: row, now })
    if (!enqueueRecord(storage(), s.partner.id, rec)) { set({ note: '这台设备的存储空间不够，这一组没能存下来。' }); return null }
    rememberLastSet(storage(), s.me.id + ":" + s.partner.id, exId, row, d)
    const next = afterSet(s, 'partner', { now, restSec })
    persist(next)
    set({ session: next, note: '' })
    // 后台自动投递：联网时记完就送，没送出去的留在本机，联网时再补（界面只在异常时显示数量）。
    if (globalThis.navigator?.onLine !== false) get().flush().catch(() => {})
    return rec
  },

  /** 我这一组记完（由界面在记完自己的组之后调用）：只给我计时、按设置轮换。 */
  noteMySet({ exId, restSec = 0, now = Date.now() } = {}) {
    const s = get().session
    if (!s?.on) return
    if (getEasyAccount().ownerId() !== s.me.id) return
    const next = afterSet(s, 'me', { now, restSec })
    next.exercise = exId
    persist(next)
    set({ session: next })
  },

  lastFor(exId) {
    const s = get().session
    return s ? lastSetFor(storage(), s.me.id + ":" + s.partner.id, exId) : null
  },

  pending() {
    const s = get().session
    return s ? readOutbox(storage(), s.partner.id).records.filter(r => r.by === s.me.id).length : 0
  },
  rejected() {
    const s = get().session
    return s ? readOutbox(storage(), s.partner.id).rejected.filter(r => r.by === s.me.id) : []
  },

  /** 投递待发箱。没有授权时服务端整批拒绝：记录留在本机，界面如实说明。 */
  async flush() {
    const acc = getEasyAccount()
    const by = acc.ownerId()
    const total = { sent: 0, rejected: 0, pending: 0 }
    if (!by || activeOwner(storage()) !== by) return total
    for (const ownerId of pendingOwners(storage(), by)) {
      try {
        let out
        do {
          if (acc.ownerId() !== by || activeOwner(storage()) !== by) return total
          out = await flushOutbox({ storage: storage(), rpc: acc.rpc, ownerId, by })
          total.sent += out.sent
          total.rejected += out.rejected
        } while (out.pending && (out.sent || out.rejected))
        total.pending += out.pending
      } catch {
        total.pending += readOutbox(storage(), ownerId).records.filter(r => r.by === by).length
      }
    }
    if (acc.ownerId() === by) set({ note: [
      total.pending && `${total.pending} 组代记保存在本机，等待联网或对方授权。`,
      total.rejected && `${total.rejected} 组代记未通过校验，已保留在本机。`,
    ].filter(Boolean).join(' ') })
    return total
  },

  /** 主人一侧：把别人给自己代记的记录拉回来并入自己的历史（按游标，重复拉到不会多）。 */
  async pullInbox() {
    const acc = getEasyAccount()
    const ownerId = acc.ownerId()
    if (!ownerId) return { added: 0, skipped: 0 }
    const { records, serverSeq } = await pullPartnerRecords({ storage: storage(), rpc: acc.rpc, ownerId })
    if (ownerId !== acc.ownerId() || activeOwner(storage()) !== ownerId || !records.length) return { added: 0, skipped: 0 }
    let out = null
    useStore.getState().update(S => { out = mergePartnerRecords(S, records, { ownerId }) }, false)
    if (!acc.status().saveFailed && ownerId === acc.ownerId()) writeCursor(storage(), ownerId, serverSeq)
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
  window.addEventListener('online', () => {
    useDuo.getState().flush().catch(() => {})
    useDuo.getState().pullInbox().catch(() => {})
  })
}
