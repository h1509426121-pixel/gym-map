import { useLocation, useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { retapTab } from '../lib/scroll-top.js'

// Easy Pro's three primary destinations, in the fixed order 恢复 → 训练 → 数据.
//
// The upstream TabBar has five tabs plus a centre Start button. Easy Pro keeps exactly three
// first-level entries and puts everything else one level deeper (训练: 今日训练 / 每周计划 /
// 动作选择与记录; 数据: 训练概览 / 近期进步 / 身体数据 / 训练历史), so there is one
// navigation system, not two.
//
// A running workout still owns the whole screen (App.jsx hides this bar while one is open). When
// the workout is minimised, the 训练 tab carries it: tapping it goes straight back into the
// session instead of to the training home, so a session is never lost behind a navigation.

const TABS = [
  { key: 'recovery', label: '恢复', path: '/recovery', match: ['recovery'] },
  { key: 'training', label: '训练', path: '/training', match: ['training', 'home', 'plan', 'workout', 'library', 'muscles', 'gym-map', 'profiles'] },
  { key: 'data', label: '数据', path: '/data', match: ['data', 'stats', 'history', 'measurements', 'structural-balance', 'tools', 'progress-photos', 'journal', 'xiaomi', 'health', 'migrate', 'recover'] },
]

// One line-icon family: 24px box, 1.8 stroke, round caps, currentColor. The only colour a tab
// gets is the selected state (accent) — no per-tab tints.
const ICONS = {
  recovery: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 20.5s-7.5-4.4-7.5-10.3A4.2 4.2 0 0 1 12 7.6a4.2 4.2 0 0 1 7.5 2.6c0 5.9-7.5 10.3-7.5 10.3z" /></svg>,
  training: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M2.5 9.5v5M5.5 7v10M18.5 7v10M21.5 9.5v5M5.5 12h13" /></svg>,
  data: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M5 20V11M12 20V5M19 20v-6" /></svg>,
}

export default function EasyTabBar() {
  const nav = useNavigate()
  const loc = useLocation()
  const user = useStore(s => s.user)
  const isGuest = useStore(s => s.isGuest())
  // 只订阅「有没有进行中的训练」这一个布尔值：记一组、勾一组都不再让底部导航重画一次。
  const sessionOn = useStore(s => {
    const a = s.S?.active
    return !!a && !a.editingWorkoutId && !a.backfill && a.start > 0
  })
  if (!user && !isGuest) return null
  const cur = loc.pathname.split('/')[1] || 'recovery'
  const running = sessionOn && cur !== 'workout'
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
              {ICONS[tab.key]}
              {resume && <span className="ep-tab-dot" aria-hidden="true" />}
            </span>
            <span>{tab.label}</span>
          </button>
        )
      })}
    </nav>
  )
}
