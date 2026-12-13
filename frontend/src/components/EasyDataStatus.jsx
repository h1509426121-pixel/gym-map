import { useNavigate } from 'react-router-dom'
import { getEasyAccount } from '../lib/easy-account-singleton.js'
import { historyStatus, useEasyAccountStatus } from '../lib/easy-account-status.js'
import { syncStatusText } from '../lib/easy-account-sync.js'

// 数据首页顶部的「这些数据从哪来、旧记录有没有读到」一行。
//
// 只回答用户最关心的一件事：现在看到的记录是不是他的旧记录。同步只有在真的有问题
// （离线、冲突、失败、有改动等着上传）时才多说一句；「服务器还没部署云同步」是当前
// 的常态，写在账户页，不在这里天天提醒。快捷入口也只在需要处理时才出现。

/** 同步有没有需要用户知道的问题；有就返回一句话，没有就是 null。 */
function syncTrouble(st) {
  const line = syncStatusText(st.sync, st.docSync)
  if (line.tone !== 'warn') return null
  const status = st.sync?.status
  // 未部署不是异常，是现状：账户页如实写着，这里不重复。
  if (!status || status === 'unavailable' || status === 'synced' || status === 'idle') return null
  return line.text
}

export default function EasyDataStatus({ workouts = 0 }) {
  const nav = useNavigate()
  const st = useEasyAccountStatus()
  const s = historyStatus(st, { workouts })
  const trouble = syncTrouble(st)
  const account = getEasyAccount()
  const read = () => { account.importHistory().catch(() => {}) }

  return (
    <section className="ep-card ep-data-status" aria-label="数据来源">
      <button type="button" className="ep-row" onClick={() => nav('/account')}>
        <span className="ep-row-label ep-stack">
          <span>
            {s.title}
            {s.tone ? <span className="ep-badge" data-tone={s.tone}>{s.tone === 'warn' ? '需处理' : '已读到'}</span> : null}
          </span>
          <span className="ep-row-sub">{s.detail}</span>
        </span>
        <span className="ep-row-value">{st.signedIn ? '账户' : '登录'}</span>
      </button>
      {trouble && <p className="ep-note" role="status">{trouble}</p>}
      {(s.read || s.importOld) && (
        <div className="ep-row-actions">
          {s.read && (
            <button type="button" className="ep-btn" onClick={read} disabled={st.history?.phase === 'reading'}>
              {st.history?.phase === 'reading' ? '读取中…' : '重新读取'}
            </button>
          )}
          {s.importOld && <button type="button" className="ep-btn" onClick={() => nav('/migrate')}>导入旧版数据</button>}
        </div>
      )}
    </section>
  )
}
