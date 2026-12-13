import { useNavigate } from 'react-router-dom'
import { useShallow } from 'zustand/react/shallow'
import { useStore } from '../store/useStore.js'
import { todayISO } from '../lib/format.js'
import { cnDateWeek } from '../lib/easy-date.js'
import { recoveryStatusLine, attentionRows } from '../lib/easy-recovery-read.js'
import { useEasyRecovery } from '../lib/use-easy-recovery.js'
import { EASY_STATES, EASY_STATE_LABEL, hoursToReady } from '../lib/easy-muscles.js'
import EasyBodyMap from '../components/EasyBodyMap.jsx'
import EasySettingsLink from '../components/EasySettingsLink.jsx'
import Icon from '../components/Icon.jsx'

// 恢复 — Easy Pro 三个一级入口之一。
//
// 首页只回答「今天身体怎么样」：一句状态、正背面人体图、图例、最需要关注的几个肌群。
// 恢复百分比、训练量、酸痛反馈、睡眠与其它运动的影响都在肌群详情页（/recovery/muscle/:id），
// 全部肌群与估算说明各是一个二级页。首页不摆计算过程，也不给没有记录支撑的百分比。
//
// 旧训练记录在后台读取（lib/use-easy-recovery.js）：读到了就用它算肌群状态，读不到才给一句提示和重试；
// 首页不再常驻「查看旧训练记录」入口，历史记录统一在数据里管理。

/** 图例：形状 + 文字，不只靠颜色区分状态。 */
const LEGEND = [EASY_STATES.REST, EASY_STATES.RECOVERING, EASY_STATES.READY, EASY_STATES.UNKNOWN]

export default function Recovery() {
  const nav = useNavigate()
  // 只订阅这一页真正读的那几项（readRecovery 读的就是这些）：记一组、开关一个设置、改账户状态
  // 都不会让恢复页重算一遍全部训练记录的疲劳模型。三个一级页面是并排挂着的，隐藏着的页面
  // 不应该为别人的改动买单。
  const S = useStore(useShallow(s => ({
    body: s.S.body, workouts: s.S.workouts, unit: s.S.unit, bodyweight: s.S.bodyweight,
    activities: s.S.activities, activityRecovery: s.S.activityRecovery, recoveryFeedback: s.S.recoveryFeedback,
  })))
  const today = todayISO()
  const body = S.body === 'female' ? 'female' : 'male'
  const { states, rows, rest, recovering, known, legacyLoading, legacyError, retryLegacy } = useEasyRecovery(S)
  const status = recoveryStatusLine({ rest, recovering, known })
  const attention = attentionRows(rows)
  const open = id => nav('/recovery/muscle/' + id)

  return (
    <div className="ep-page ep-recovery">
      <header className="ep-page-head ep-page-head-row">
        <div>
          <p className="ep-page-date">{cnDateWeek(today)}</p>
          <h1 className="ep-page-title">恢复</h1>
        </div>
        <EasySettingsLink />
      </header>

      <p className="ep-status">{!known && legacyLoading ? '正在读取训练记录…' : !known && legacyError ? '暂时读不到训练记录' : status}</p>
      {legacyError && <button type="button" className="ep-link" onClick={retryLegacy}>重新读取</button>}

      <section className="ep-card ep-recovery-map" aria-label="人体肌群恢复图">
        <div className="ep-recovery-figure">
          <EasyBodyMap body={body} states={states} onSelect={open} />
          <div className="ep-recovery-orientation" aria-hidden="true"><span>正面</span><span>背面</span></div>
        </div>
        <ul className="ep-legend" aria-label="恢复状态图例">
          {LEGEND.map(state => (
            <li key={state}>
              <span className="ep-dot" data-state={state} aria-hidden="true" />
              {EASY_STATE_LABEL[state]}
            </li>
          ))}
        </ul>
      </section>

      {attention.length > 0 && (
        <ul className="ep-list-reset ep-attention" aria-label="需要关注的肌群">
          {attention.map(row => {
            const hours = hoursToReady(row)
            return (
              <li key={row.id}>
                <button type="button" className="ep-row" onClick={() => open(row.id)}>
                  <span className="ep-row-label">
                    <span className="ep-dot" data-state={row.state} aria-hidden="true" />
                    {row.name}
                  </span>
                  <span className="ep-row-value">
                    {EASY_STATE_LABEL[row.state]}{hours ? ` · 预计约 ${hours} 小时后恢复` : ''}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      )}

      <ul className="ep-list-reset ep-entries">
        <li>
          <button type="button" className="ep-row" onClick={() => nav('/recovery/muscles')}>
            <span className="ep-row-label">全部肌群</span>
            <span className="ep-chevron" aria-hidden="true"><Icon name="chevronRight" /></span>
          </button>
        </li>
        <li>
          <button type="button" className="ep-row" onClick={() => nav('/recovery/about')}>
            <span className="ep-row-label">关于恢复估算</span>
            <span className="ep-chevron" aria-hidden="true"><Icon name="chevronRight" /></span>
          </button>
        </li>
      </ul>
    </div>
  )
}
