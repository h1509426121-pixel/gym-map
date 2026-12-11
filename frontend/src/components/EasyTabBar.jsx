import { useLocation, useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { retapTab } from '../lib/scroll-top.js'

// Easy Pro's three primary destinations, in the fixed order 恢复 → 训练 → 数据.
//
// The upstream TabBar has five tabs plus a centre Start button. Easy Pro keeps exactly three
// first-level entries and puts everything else one level deeper (训练: 今日训练 / 每周计划 /
// 器械地图 / 动作选择与记录; 数据: 训练概览 / 近期进步 / 身体数据 / 训练历史), so there is one
// navigation system, not two.
//
// A running workout still owns the whole screen (App.jsx hides this bar while one is open). When
// the workout is minimised, the 训练 tab carries it: tapping it goes straight back into the
// session instead of to the training home, so a session is never lost behind a navigation.

const TABS = [
  { key: 'recovery', label: '恢复', path: '/recovery', match: ['recovery'] },
  { key: 'training', label: '训练', path: '/home', match: ['home', 'plan', 'workout', 'library', 'muscles'] },
  { key: 'data', label: '数据', path: '/stats', match: ['stats', 'history', 'measurements', 'structural-balance', 'tools', 'progress-photos', 'journal'] },
]

export default function EasyTabBar() {
  const nav = useNavigate()
  const loc = useLocation()
  const S = useStore(s => s.S)
  const user = useStore(s => s.user)
  const isGuest = useStore(s => s.isGuest())
  if (!user && !isGuest) return null
  const cur = loc.pathname.split('/')[1] || 'home'
  const running = !!S?.active && cur !== 'workout' && !S.active.editingWorkoutId && !S.active.backfill && S.active.start > 0
  return (
    <nav className="ep-tabbar" aria-label="主导航">
      {TABS.map(tab => {
        const active = tab.match.includes(cur)
        const resume = running && tab.key === 'training'
        return (
          <button
            key={tab.key}
            type="button"
            data-tab={tab.key}
            data-running={resume ? 'true' : undefined}
            className={active ? 'on' : ''}
            aria-current={active ? 'page' : undefined}
            aria-label={resume ? tab.label + '，进行中的训练' : undefined}
            onClick={() => {
              const target = resume ? '/workout' : tab.path
              // The tab you are already on takes you to the top of its page (the iOS convention).
              if (loc.pathname === target && !loc.search) { retapTab(tab.path); return }
              if (loc.pathname !== target) nav(target, { replace: true })
            }}
          >
            <span className="ep-tab-ic" data-tab={tab.key} aria-hidden="true">
              {resume && <span className="ep-tab-dot" aria-hidden="true" />}
            </span>
            <span>{tab.label}</span>
          </button>
        )
      })}
    </nav>
  )
}
