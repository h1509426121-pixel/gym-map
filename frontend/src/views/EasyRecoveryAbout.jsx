import { useNavigate } from 'react-router-dom'

// 关于恢复估算 —— 恢复首页「关于恢复估算」入口的二级页。
//
// 只说清楚三件事：这个数字怎么来的、你的反馈会怎么改它、它不是什么。
// 不写医学结论，也不堆算法细节。

export default function EasyRecoveryAbout() {
  const nav = useNavigate()
  return (
    <div className="ep-page ep-recovery-about">
      <header className="ep-page-head">
        <button type="button" className="ep-back" onClick={() => nav('/recovery')}>‹ 恢复</button>
        <h1 className="ep-page-title">关于恢复估算</h1>
      </header>

      <section className="ep-card" aria-label="怎么算的">
        <h2 className="ep-card-title">怎么算的</h2>
        <p className="ep-note" style={{ marginTop: 0 }}>按最近两周的训练记录估算：每个肌群做了多少组、重量多大、隔了多久，疲劳会随时间慢慢消退。</p>
        <p className="ep-note">登记的其它运动（跑步、骑行、球类等）也会算进负荷。</p>
      </section>

      <section className="ep-card" aria-label="你的反馈">
        <h2 className="ep-card-title">你的反馈</h2>
        <p className="ep-note" style={{ marginTop: 0 }}>在肌群详情里报「仍有明显酸痛」，会给这个肌群加一份负荷；报「感觉已经恢复」，会清掉之前的负荷。</p>
        <p className="ep-note">反馈只改估算，训练记录不会变。</p>
      </section>

      <section className="ep-card" aria-label="它不是什么">
        <h2 className="ep-card-title">它不是检测</h2>
        <p className="ep-note" style={{ marginTop: 0 }}>这是估算，不是生理检测。数字只帮你安排今天练哪里，身体的真实感受优先。</p>
        <p className="ep-note">没有训练记录、也没有反馈的肌群显示「暂无记录」，不会给出百分比。</p>
      </section>
    </div>
  )
}
