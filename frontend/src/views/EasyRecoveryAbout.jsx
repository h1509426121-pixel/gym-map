import { useNavigate } from 'react-router-dom'
import Icon from '../components/Icon.jsx'

// 关于恢复估算 —— 恢复首页「关于恢复估算」入口的二级页。
//
// 只说清楚三件事：这个数字怎么来的、你的反馈会怎么改它、它不是什么。
// 不写医学结论，也不堆算法细节。

export default function EasyRecoveryAbout() {
  const nav = useNavigate()
  return (
    <div className="narrow">
      <div className="hdr">
        <button type="button" className="iconbtn" data-back="/recovery" onClick={() => nav('/recovery')} aria-label="恢复"><Icon name="chevronLeft" /></button>
        <div><h1>关于恢复估算</h1></div>
      </div>

      <div className="card">
        <h2>怎么算的</h2>
        <p className="muted">按最近两周的训练记录估算：每个肌群做了多少组、重量多大、隔了多久，疲劳会随时间慢慢消退。</p>
        <p className="muted">登记的其它运动（跑步、骑行、球类等）也会算进负荷。</p>
      </div>

      <div className="card">
        <h2>你的反馈</h2>
        <p className="muted">在肌群详情里报「仍有明显酸痛」，会给这个肌群加一份负荷；报「感觉已经恢复」，会清掉之前的负荷。</p>
        <p className="muted">反馈只改估算，训练记录不会变。</p>
      </div>

      <div className="card">
        <h2>它不是检测</h2>
        <p className="muted">这是估算，不是生理检测。数字只帮你安排今天练哪里，身体的真实感受优先。</p>
        <p className="muted">没有训练记录、也没有反馈的肌群显示「暂无记录」，不会给出百分比。</p>
      </div>
    </div>
  )
}
