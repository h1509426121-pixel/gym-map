import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useShallow } from 'zustand/react/shallow'
import { useStore } from '../store/useStore.js'
import { todayISO } from '../lib/format.js'
import { cnDateWeek } from '../lib/easy-date.js'
import { recoveryStatusLine, attentionRows } from '../lib/easy-recovery-read.js'
import { useEasyRecovery } from '../lib/use-easy-recovery.js'
import { historyStatus, useEasyAccountStatus } from '../lib/easy-account-status.js'
import { EASY_STATES, EASY_STATE_LABEL, hoursToReady } from '../lib/easy-muscles.js'
import EasyBodyMap from '../components/EasyBodyMap.jsx'
import EasySettingsLink from '../components/EasySettingsLink.jsx'
import Icon from '../components/Icon.jsx'
import { Section, Row, Button, Segmented } from '../components/ui.jsx'

// 恢复 — Easy Pro 三个一级入口之一。
//
// 首页只回答「今天身体怎么样」：一句状态、正背面人体图、图例、最需要关注的几个肌群。
// 全部肌群是人体图的补充视图（同一个切换里的另一格），不是另一套并列的页面；估算怎么来的在
// 右上角的信息入口里，首页不铺解释。恢复时间一律写成估算，颜色只表示估算的状态。
//
// 旧训练记录在后台读取（lib/use-easy-recovery.js）：读到了就用它算肌群状态。还没有可算的记录时，
// 状态句如实写「正在读取训练记录…」或「暂时读不到训练记录」，不把「还没读到」说成「没有足够记录」。
// 只有账户历史确实需要处理（lib/easy-account-status.js 的 read）而这次又没读到时，才给一句提示和重试；
// 迁移完成后不再常驻。历史记录统一在数据里管理。

/** 图例：形状 + 文字，不只靠颜色区分状态。 */
const LEGEND = [EASY_STATES.REST, EASY_STATES.RECOVERING, EASY_STATES.READY, EASY_STATES.UNKNOWN]
const VIEWS = [{ value: 'map', label: '人体图' }, { value: 'list', label: '全部肌群' }]

/** 一行肌群：状态点 + 名称 + 状态；还没恢复好的把预计时间（估算）写在副标题里，不会被截断。 */
function MuscleRow({ row, onOpen }) {
  const hours = hoursToReady(row)
  return (
    <Row accessory="chevron" onClick={() => onOpen(row.id)}
      title={<><span className="ep-dot" data-state={row.state} aria-hidden="true" />{row.name}</>}
      subtitle={hours ? `预计还要 ${hours} 小时恢复（估算）` : undefined}
      value={EASY_STATE_LABEL[row.state]} />
  )
}

export default function Recovery() {
  const nav = useNavigate()
  const [view, setView] = useState('map')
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
  const needsRead = historyStatus(useEasyAccountStatus(), { workouts: (S.workouts || []).length }).read

  return (
    <div className="narrow">
      <header className="sp-root-head">
        <div>
          <p className="sp-root-kicker">{cnDateWeek(today)}</p>
          <h1 className="sp-root-title">恢复</h1>
        </div>
        <div className="row">
          <button type="button" className="iconbtn" onClick={() => nav('/recovery/about')} aria-label="关于恢复估算"><Icon name="info" /></button>
          <EasySettingsLink />
        </div>
      </header>

      <p className="sp-root-lead">{!known && legacyLoading ? '正在读取训练记录…' : !known && legacyError ? '暂时读不到训练记录' : status}</p>
      {needsRead && legacyError && (
        <p className="small dim" role="status" style={{ margin: '-4px 4px 12px' }}>
          暂时读不到账户里的旧训练记录。
          <Button variant="ghost" size="sm" onClick={retryLegacy}>重新读取</Button>
        </p>
      )}

      <div role="group" aria-label="恢复视图">
        <Segmented className="seg-range" options={VIEWS} value={view} onChange={setView} />
      </div>

      {view === 'map' ? (
        <>
          <section className="card" aria-label="人体肌群恢复图">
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
            <p className="small dim" style={{ marginTop: 6 }}>颜色只表示估算的状态，不是身体真实情况。</p>
          </section>

          {attention.length > 0 && (
            <Section>
              {attention.map(row => <MuscleRow key={row.id} row={row} onOpen={open} />)}
            </Section>
          )}
        </>
      ) : (
        <Section>
          {rows.map(row => <MuscleRow key={row.id} row={row} onOpen={open} />)}
        </Section>
      )}
    </div>
  )
}
