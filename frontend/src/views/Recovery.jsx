import { useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { todayISO } from '../lib/format.js'
import { cnDateWeek } from '../lib/easy-date.js'
import { recoveryStatusLine, attentionRows } from '../lib/easy-recovery-read.js'
import { useEasyRecovery } from '../lib/use-easy-recovery.js'
import { EASY_BY_ID, EASY_STATE_LABEL, SLUG_TO_EASY } from '../lib/easy-muscles.js'
import BodyMap from '../components/BodyMap.jsx'
import EasyLegacyHistory from '../components/EasyLegacyHistory.jsx'
import { Button, Row, Section } from '../components/ui.jsx'
import Icon from '../components/Icon.jsx'

// 恢复 — Easy Pro 三个一级入口之一。
//
// 首页只回答「今天身体怎么样」：一句状态、正背面人体图、最需要关注的几个肌群。
// 人体图是底座的 BodyMap（openGym 的矢量几何），按肌群分组画：每个肌群一个点击目标，状态来自
// openGym 的疲劳模型折到 16 个肌群（lib/easy-recovery-read.js）。
// 恢复百分比、训练量、酸痛反馈、睡眠与其它运动的影响都在肌群详情页（/recovery/muscle/:id），
// 全部肌群与估算说明各是一个二级页。首页不摆计算过程，也不给没有记录支撑的百分比。

const TINT = { rest: 'var(--red)', recovering: 'var(--orange)', ready: 'var(--green)', unknown: 'var(--grey)' }

export default function Recovery() {
  const nav = useNavigate()
  const S = useStore(s => s.S)
  const today = todayISO()
  const body = S.body === 'female' ? 'female' : 'male'
  const { states, rows, rest, recovering, known, legacyLoading, legacyError, retryLegacy } = useEasyRecovery(S)
  const status = recoveryStatusLine({ rest, recovering, known })
  const attention = attentionRows(rows)
  const open = id => nav('/recovery/muscle/' + id)
  const groups = {
    of: slug => SLUG_TO_EASY[slug] || null,
    stateOf: id => states[id]?.state || 'unknown',
    labelOf: (id, state) => `${EASY_BY_ID[id]?.name || id}，${EASY_STATE_LABEL[state]}`,
    viewLabel: side => (body === 'female' ? '女性' : '男性') + (side === 'front' ? '人体正面肌群图' : '人体背面肌群图'),
    onGroup: open,
  }
  const statusLine = !known && legacyLoading ? '正在读取旧训练记录…' : !known && legacyError ? '暂时读不到旧训练记录' : status

  return (
    <div className="narrow">
      <div className="hdr">
        <div>
          <h1>恢复</h1>
          <div className="sub">{cnDateWeek(today)}</div>
        </div>
        <div className="hdr-actions">
          <button type="button" className="iconbtn" aria-label="设置" title="设置" onClick={() => nav('/settings')}><Icon name="gear" /></button>
        </div>
      </div>

      <p className="muted" role="status">{statusLine}</p>
      {legacyError && <Button size="sm" variant="ghost" onClick={retryLegacy}>重新读取旧记录</Button>}

      <div className="card" aria-label="人体肌群恢复图">
        <BodyMap body={body} groups={groups} />
        <div className="row between muted small" aria-hidden="true"><span>正面</span><span>背面</span></div>
      </div>

      {attention.length > 0 && (
        <Section title="需要关注">
          {attention.map(row => (
            <Row key={row.id} icon="dot" iconTint={TINT[row.state]} title={row.name} value={EASY_STATE_LABEL[row.state]} accessory="chevron" onClick={() => open(row.id)} />
          ))}
        </Section>
      )}

      <Section>
        <Row title="全部肌群" accessory="chevron" onClick={() => nav('/recovery/muscles')} />
        <Row title="关于恢复估算" accessory="chevron" onClick={() => nav('/recovery/about')} />
      </Section>
      <EasyLegacyHistory signIn={() => nav('/account', { state: { from: '/recovery' } })} />
    </div>
  )
}
