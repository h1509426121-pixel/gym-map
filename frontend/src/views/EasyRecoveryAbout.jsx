import SpNav from '../components/SpNav.jsx'

// 关于恢复估算 —— 恢复首页右上角信息入口的二级页。
//
// 只说清楚三件事：这个估算怎么来的、你的反馈会怎么改它、它不是什么。
// 不写医学结论，也不堆算法细节。

export default function EasyRecoveryAbout() {
  return (
    <div className="narrow">
      <SpNav title="关于恢复估算" backLabel="恢复" backTo="/recovery" />

      <section className="card" aria-label="怎么算的">
        <h2>怎么算的</h2>
        <p>按最近两周的训练记录估算：每个肌群做了多少组、重量多大、隔了多久，疲劳会随时间慢慢消退。</p>
        <p className="small dim">登记的其它运动（跑步、骑行、球类等）也会算进负荷。</p>
      </section>

      <section className="card" aria-label="你的反馈">
        <h2>你的反馈</h2>
        <p>在肌群详情里报「仍有明显酸痛」，会给这个肌群加一份负荷；报「感觉已经恢复」，会清掉之前的负荷。</p>
        <p className="small dim">反馈只改估算，训练记录不会变。</p>
      </section>

      <section className="card" aria-label="它不是什么">
        <h2>它不是检测</h2>
        <p>这是估算，不是生理检测。图上的颜色只表示估算出的三种状态，不代表身体真实的恢复程度，也不是受伤风险。数字只帮你安排今天练哪里，身体的真实感受优先。</p>
        <p className="small dim">没有可识别的训练、也没有反馈的肌群显示「尚无法评估」，不给恢复时间。</p>
      </section>
    </div>
  )
}
