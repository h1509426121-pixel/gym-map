import { useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { useEasyRecovery } from '../lib/use-easy-recovery.js'
import { EASY_STATE_LABEL } from '../lib/easy-muscles.js'
import { Row, Section } from '../components/ui.jsx'
import Icon from '../components/Icon.jsx'

// 全部肌群 —— 恢复首页「全部肌群」入口的二级页。
//
// 人体图之外的另一条路：16 个肌群一行一个，按状态排好（需要休息 → 恢复中 → 状态平稳 → 暂无记录）。
// 点一行进入肌群详情。

const TINT = { rest: 'var(--red)', recovering: 'var(--orange)', ready: 'var(--green)', unknown: 'var(--grey)' }

export default function EasyRecoveryMuscles() {
  const nav = useNavigate()
  const S = useStore(s => s.S)
  const { rows } = useEasyRecovery(S)

  return (
    <div className="narrow">
      <div className="hdr">
        <button type="button" className="iconbtn" data-back="/recovery" onClick={() => nav('/recovery')} aria-label="恢复"><Icon name="chevronLeft" /></button>
        <div>
          <h1>全部肌群</h1>
          <div className="sub">{rows.length} 个肌群 · 点一行看详情</div>
        </div>
      </div>
      <Section>
        {rows.map(row => (
          <Row key={row.id} icon="dot" iconTint={TINT[row.state]} title={row.name} value={EASY_STATE_LABEL[row.state]} accessory="chevron" onClick={() => nav('/recovery/muscle/' + row.id)} />
        ))}
      </Section>
    </div>
  )
}
