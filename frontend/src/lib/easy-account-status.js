// 旧记录（现有账户表）读取状态：界面用它区分「正在读取 / 读取失败 / 确实没有记录 /
// 记录可能还在原设备」，不把「没读到」显示成「没有记录」。
//
// 读的是 lib/easy-account.js 的状态快照（history.phase）；这里只负责把它翻译成用户看得懂的话，
// 纯函数 + 一个订阅 hook，不碰网络、不改数据。

import { useSyncExternalStore } from 'react'
import { getEasyAccount } from './easy-account-singleton.js'

/** 账户状态的订阅（账户、读取、同步任一变化都会重绘用到它的界面）。 */
export function useEasyAccountStatus() {
  const account = getEasyAccount()
  return useSyncExternalStore(account.subscribe, account.snapshot, account.snapshot)
}

/**
 * 读取状态 → 一段话。
 * @param {object} st 账户状态快照（lib/easy-account.js 的 snapshot）
 * @param {{workouts?: number}} [opts] 这台设备上现在的训练次数（用来区分「读到了」和「读到 0 条」）
 * @returns {{tone: 'done'|'warn'|null, title: string, detail: string, read: boolean, importOld: boolean}}
 *   read / importOld：这一行要不要给「重新读取」「导入旧版数据」入口。
 */
export function historyStatus(st, { workouts = 0 } = {}) {
  if (!st?.signedIn) {
    return {
      tone: null,
      title: '本机数据',
      detail: '登录后可以读取这个账户的训练记录',
      read: false,
      importOld: false,
    }
  }
  const h = st.history || { phase: 'idle' }
  // 读到了、但这个账户里没有训练记录：这不是失败，是「确实没有记录」。
  if (h.phase === 'failed' && h.reason === 'no-profile') {
    return {
      tone: null,
      title: '这个账户里没有训练记录',
      detail: workouts > 0
        ? `更早的记录可能还在原来的设备上，或者在早先版本的备份文件里。这台设备上有 ${workouts} 条本机记录。`
        : '更早的记录可能还在原来的设备上，或者在早先版本的备份文件里。',
      read: true,
      importOld: true,
    }
  }
  if (h.phase === 'failed') {
    const reason = h.reason === 'ambiguous-profile'
      ? '这个账户里有不止一份训练记录，认不出是哪一份，所以这次没有导入。'
      : h.error ? `这次没有读到账户里的训练记录：${h.error}` : '这次没有读到账户里的训练记录。'
    return { tone: 'warn', title: '更早的记录这次没有读到', detail: reason + ' 原记录没有被改动，可以重新读取。', read: true, importOld: true }
  }
  if (h.phase === 'idle' || h.phase === 'reading') {
    return { tone: null, title: '正在读取账户里的训练记录…', detail: '读完之前，这里先显示这台设备上已有的记录。', read: false, importOld: false }
  }
  // phase === 'ok'
  if (h.restored) {
    return {
      tone: null,
      title: '账户里的训练记录已经在这台设备上',
      detail: workouts > 0 ? `这台设备上有 ${workouts} 次训练记录。` : '这台设备上还没有训练记录。',
      read: false,
      importOld: false,
    }
  }
  const counts = h.counts || {}
  const sets = counts.sets ?? 0
  const added = h.added || {}
  const merged = added.workoutIds?.length ?? 0
  const pending = [...(h.report?.pending || []), ...(h.report?.planPending || []), ...(h.report?.metricPending || [])]
  const skipped = (h.skipped?.workouts ?? 0) + (h.skipped?.routines ?? 0) + (h.skipped?.bodyweight ?? 0) + (h.skipped?.measurements ?? 0) + (h.skipped?.healthDays ?? 0) + (h.skipped?.planDays ?? 0)
  if (!sets && !workouts) {
    return {
      tone: null,
      title: '这个账户里没有训练记录',
      detail: '更早的记录可能还在原来的设备上，或者在早先版本的备份文件里。',
      read: true,
      importOld: true,
    }
  }
  // 读到了记录、但一条也没能放进来：如实说「读到了没放进来」，不写成「已读到」让人以为历史已经回来了。
  if (sets && !merged && !workouts) {
    return {
      tone: 'warn',
      title: '读到了更早的记录，但没能放进这台设备',
      detail: `云端有 ${sets} 组训练记录${pending.length ? `，其中 ${pending.length} 条读不出来` : ''}；原记录没有被改动。`,
      read: true,
      importOld: true,
    }
  }
  return {
    tone: null,
    title: `已读到 ${sets} 组训练记录`,
    detail: [
      merged ? `已经放进这台设备 ${merged} 次训练` : '云端没有新的记录',
      skipped ? `${skipped} 项这台设备上已经有了，没有覆盖` : '',
      pending.length ? `${pending.length} 条没有导入，原记录仍在云端` : '',
    ].filter(Boolean).join('；') + '。',
    read: false,
    importOld: false,
  }
}
