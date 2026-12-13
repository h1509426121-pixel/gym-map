import { useNavigate } from 'react-router-dom'
import SpNav from '../components/SpNav.jsx'
import { Section, Row } from '../components/ui.jsx'
import { useStore } from '../store/useStore.js'
import { useEasyRecovery } from '../lib/use-easy-recovery.js'
import { EASY_STATE_LABEL } from '../lib/easy-muscles.js'

// 全部肌群 —— 恢复首页「全部肌群」入口的二级页。
//
// 人体图之外的另一条路：16 个肌群一行一个，按状态排好（需要休息 → 恢复中 → 状态平稳 → 暂无记录）。
// 点一行进入肌群详情。

export default function EasyRecoveryMuscles() {
  const nav = useNavigate()
  const S = useStore(s => s.S)
  const { rows } = useEasyRecovery(S)

  return (
    <div className="narrow">
      <SpNav title="全部肌群" backLabel="恢复" backTo="/recovery" summary={`${rows.length} 个肌群 · 点一行看详情`} />

      <Section>
        {rows.map(row => (
          <Row key={row.id} accessory="chevron" onClick={() => nav('/recovery/muscle/' + row.id)}
            title={<><span className="ep-dot" data-state={row.state} aria-hidden="true" />{row.name}</>}
            value={EASY_STATE_LABEL[row.state]} />
        ))}
      </Section>
    </div>
  )
}
