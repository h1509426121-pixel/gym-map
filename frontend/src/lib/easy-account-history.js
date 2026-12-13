// 账户云端历史（登录后只读导入，lib/easy-account.js 的 lastImport）→ 页面该写什么。
//
// 已登录但旧记录没显示时，页面必须能区分四种情况并给出与状态对应的下一步：
//   · 读取中      —— 正在读，先别当成「没有记录」
//   · 读取失败    —— 没读到，给「重新读取」
//   · 确实为空    —— 云端一条都没有，给「去训练 / 导入旧版备份」
//   · 已读到      —— 读到多少
// 没登录（本机模式）不归这里管，返回 null。

const REASON = {
  'no-profile': '这个账户里没有训练档案',
  'ambiguous-profile': '这个账户里有多个训练档案，无法确定是哪一个',
  'import-failed': '读取失败',
}

/**
 * @param {{signedIn?: boolean, reading?: boolean, historyRead?: boolean, lastImport?: object|null}} st 账户门面的 status()
 * @returns {{kind: 'reading'|'never'|'failed'|'empty'|'ok', tone: null|'warn'|'done', text: string, next: null|'reread'|'train-or-import'}|null}
 */
export function accountHistoryState(st) {
  if (!st?.signedIn) return null
  if (st.reading) return { kind: 'reading', tone: null, text: '正在读取这个账户的云端历史…', next: null }
  const r = st.lastImport
  if (!r) {
    // 这次启动没有再读（会话是恢复的），但这台设备上次读成功过、本机账户副本就是那次的结果：不是「没读到」。
    if (st.historyRead) return { kind: 'ok', tone: null, text: '这台设备上已有这个账户的历史（上次登录时读到的）。', next: null }
    return { kind: 'never', tone: 'warn', text: '还没有读取这个账户的云端历史。', next: 'reread' }
  }
  const c = r.counts || {}
  const total = (c.sets ?? 0) + (c.bodyStats ?? 0) + (c.plans ?? 0) + (c.manualHealth ?? 0) + (c.measurements ?? 0)
  // 云端一条记录都没有（连训练档案都没有）：这是「确实为空」，不是读取失败——重新读取不会变出记录来。
  if (r.reason === 'no-profile' && !total) return { kind: 'empty', tone: null, text: '这个账户在云端还没有任何记录。', next: 'train-or-import' }
  if (!r.ok) {
    const why = REASON[r.reason] || '读取失败'
    return { kind: 'failed', tone: 'warn', text: `没有读到这个账户的云端历史（${why}${r.error ? '：' + r.error : ''}）。`, next: 'reread' }
  }
  if (r.unchanged) return { kind: 'ok', tone: 'done', text: '云端没有新的记录，这台设备上的账户历史已经是最新。', next: null }
  if (!total) return { kind: 'empty', tone: null, text: '这个账户在云端还没有任何记录。', next: 'train-or-import' }
  return { kind: 'ok', tone: 'done', text: `已读取云端历史：训练记录 ${c.sets ?? 0} 组、体重 ${c.bodyStats ?? 0} 天、计划 ${c.plans ?? 0} 个。`, next: null }
}
