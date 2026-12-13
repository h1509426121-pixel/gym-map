import { useNavigate } from 'react-router-dom'

// 训练入口的两个站点：今日训练 ↔ 每周计划。
//
// 点击切换走路由；左右滑动由 lib/easy-swipe-stations.js 负责（恢复 → 今日训练 → 周计划 → 数据），
// 两边用的是同一组路径，所以点与滑永远落在同一个页面上。
const ITEMS = [
  { key: 'today', label: '今日训练', path: '/training' },
  { key: 'week', label: '每周计划', path: '/plan' },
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
          onClick={() => { if (active !== it.key) nav(it.path) }}
        >{it.label}</button>
      ))}
    </div>
  )
}
