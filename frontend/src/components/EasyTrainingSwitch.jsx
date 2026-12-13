import { useNavigate } from 'react-router-dom'

// 训练页的两个内容区：今日 ↔ 周计划。
//
// 两个网址渲染的是同一个页面（views/EasyTraining.jsx），切换只换内容区域，页头不动。
// 点击用 replace 换网址，不往历史里堆记录；左右滑动由 lib/easy-swipe-stations.js 负责
// （恢复 → 今日训练 → 周计划 → 数据），两边用的是同一组路径，所以点与滑永远落在同一个内容区上。
const ITEMS = [
  { key: 'today', label: '今日', path: '/training' },
  { key: 'week', label: '周计划', path: '/plan' },
]

export default function EasyTrainingSwitch({ active, className = '' }) {
  const nav = useNavigate()
  return (
    <div className={'ep-switch' + (className ? ' ' + className : '')} role="group" aria-label="训练视图">
      {ITEMS.map(it => (
        <button
          key={it.key}
          type="button"
          data-switch={it.key}
          aria-pressed={active === it.key}
          onClick={() => { if (active !== it.key) nav(it.path, { replace: true }) }}
        >{it.label}</button>
      ))}
    </div>
  )
}
