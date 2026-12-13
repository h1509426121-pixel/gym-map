import { useNavigate } from 'react-router-dom'
import { Segmented } from './ui.jsx'

// 训练入口的两个站点：今日 ↔ 周计划。
//
// 点击切换走路由；左右滑动由 lib/easy-swipe-stations.js 负责（恢复 → 今日训练 → 周计划 → 数据），
// 两边用的是同一组路径，所以点与滑永远落在同一个页面上。
const ITEMS = [
  { value: 'today', label: '今日', path: '/training' },
  { value: 'week', label: '周计划', path: '/plan' },
]

export default function EasyTrainingSwitch({ active, className = '' }) {
  const nav = useNavigate()
  return (
    <div role="group" aria-label="训练视图">
      <Segmented className={className} value={active} options={ITEMS}
        onChange={v => { if (v !== active) nav(ITEMS.find(it => it.value === v).path) }} />
    </div>
  )
}
