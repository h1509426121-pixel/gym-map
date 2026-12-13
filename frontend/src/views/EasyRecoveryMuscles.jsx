import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { readRecovery } from '../lib/easy-recovery-read.js'
import { EASY_STATE_LABEL } from '../lib/easy-muscles.js'

// 全部肌群 —— 恢复首页「全部肌群」入口的二级页。
//
// 人体图之外的另一条路：16 个肌群一行一个，按状态排好（需要休息 → 恢复中 → 状态平稳 → 暂无记录）。
// 点一行进入肌群详情。

export default function EasyRecoveryMuscles() {
  const nav = useNavigate()
  const S = useStore(s => s.S)
  const { rows } = useMemo(() => readRecovery(S), [S.workouts, S.unit, S.bodyweight, S.activities, S.activityRecovery, S.recoveryFeedback]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="ep-page ep-recovery-muscles">
      <header className="ep-page-head">
        <button type="button" className="ep-back" onClick={() => nav('/recovery')}>‹ 恢复</button>
        <h1 className="ep-page-title">全部肌群</h1>
        <p className="ep-page-summary">{rows.length} 个肌群 · 点一行看详情</p>
      </header>

      <ul className="ep-list-reset">
        {rows.map(row => (
          <li key={row.id}>
            <button type="button" className="ep-row" onClick={() => nav('/recovery/muscle/' + row.id)}>
              <span className="ep-row-label">
                <span className="ep-dot" data-state={row.state} aria-hidden="true" />
                {row.name}
              </span>
              <span className="ep-row-value">{EASY_STATE_LABEL[row.state]}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}
