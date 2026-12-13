// 健身搭子 · 双人训练会话（纯函数）：谁在练、轮到谁、各自的休息计时。
//
// 轻量化双人协同，不是社交：没有聊天、排行榜、好友广场、多人。
// 默认是个人训练；只有用户主动开启双人训练时才有这套状态，训练结束自动退出。

export const DUO_KEY = 'easy_duo_session_v1'

export function newDuoSession({ me, partner, now = Date.now(), sessionId = `duo-${now.toString(36)}` }) {
  if (!me?.id || !partner?.id || me.id === partner.id) throw new Error('INVALID_PARTNER')
  return {
    on: true,
    sessionId,
    me: { id: String(me.id), name: String(me.name || '') },
    partner: { id: String(partner.id), name: String(partner.name || '') },
    current: 'me',
    autoRotate: true,
    rest: { me: null, partner: null },
    startedAt: now,
  }
}

export const other = who => (who === 'partner' ? 'me' : 'partner')
export const traineeOf = (s, who = s?.current) => (who === 'partner' ? s.partner : s.me)
export const switchTrainee = (s, who) => ({ ...s, current: who === 'partner' ? 'partner' : 'me' })
export const setAutoRotate = (s, on) => ({ ...s, autoRotate: on !== false })

/** 各自的休息计时：谁做完一组就只给谁计时，轮换不影响另一个人的倒计时。 */
export function startRest(s, who, sec, now = Date.now()) {
  return { ...s, rest: { ...s.rest, [who]: sec > 0 ? now + sec * 1000 : null } }
}
export function restLeft(s, who, now = Date.now()) {
  const end = s?.rest?.[who]
  return end && end > now ? Math.ceil((end - now) / 1000) : 0
}

/** 记完一组之后：给这个人计时；开了自动轮换就换到另一个人。 */
export function afterSet(s, who, { now = Date.now(), restSec = 0 } = {}) {
  const next = startRest(s, who, restSec, now)
  return s.autoRotate ? switchTrainee(next, other(who)) : next
}

export const endDuo = s => ({ ...s, on: false })

export function duoSummary(s, now = Date.now()) {
  if (!s?.on) return { on: false }
  return { on: true, sessionId: s.sessionId, current: s.current, partner: s.partner, me: s.me, autoRotate: s.autoRotate, restMe: restLeft(s, 'me', now), restPartner: restLeft(s, 'partner', now) }
}

export function readDuo(storage) {
  try {
    const s = JSON.parse(storage.getItem(DUO_KEY) || 'null')
    if (!s || s.on !== true || !s.me?.id || !s.partner?.id) return null
    return s
  } catch { return null }
}
export function writeDuo(storage, s) {
  try { storage.setItem(DUO_KEY, JSON.stringify(s)); return true } catch { return false }
}
export function clearDuo(storage) {
  try { storage.removeItem(DUO_KEY); return true } catch { return false }
}
