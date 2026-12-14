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
// 训练这一页就是记组的地方：没有进行中的训练时它显示今天的动作清单，有进行中的训练时它显示
// 同一份清单的进度。所以底栏不需要「回到训练」的特殊状态，也没有红点。

const TABS = [
  { key: 'recovery', label: '恢复', path: '/recovery', match: ['recovery'] },
  { key: 'training', label: '训练', path: '/training', match: ['training', 'home', 'plan', 'workout', 'library', 'muscles', 'gym-map', 'profiles'] },
  { key: 'data', label: '数据', path: '/data', match: ['data', 'stats', 'history', 'measurements', 'structural-balance', 'tools', 'progress-photos', 'journal', 'xiaomi', 'health', 'migrate', 'recover'] },
]

// One line-icon family: 24px box, round caps, currentColor, the stroke and the size the tab bar's
// own rules give an icon (index.css #tabbar button .icn). The only colour a tab gets is the
// selected state (accent) — no per-tab tints.
const ICONS = {
  recovery: <svg className="icn" viewBox="0 0 24 24"><path d="M12 20.5s-7.5-4.4-7.5-10.3A4.2 4.2 0 0 1 12 7.6a4.2 4.2 0 0 1 7.5 2.6c0 5.9-7.5 10.3-7.5 10.3z" /></svg>,
  training: <svg className="icn" viewBox="0 0 24 24"><path d="M2.5 9.5v5M5.5 7v10M18.5 7v10M21.5 9.5v5M5.5 12h13" /></svg>,
  data: <svg className="icn" viewBox="0 0 24 24"><path d="M5 20V11M12 20V5M19 20v-6" /></svg>,
}

export default function EasyTabBar() {
  const nav = useNavigate()
  const loc = useLocation()
  const user = useStore(s => s.user)
  const isGuest = useStore(s => s.isGuest())
  if (!user && !isGuest) return null
  const cur = loc.pathname.split('/')[1] || 'recovery'
  return (
    // 底栏本身是第二套的 #tabbar（背景、细线、字号、选中色、按下反馈都在那里）；这里只决定有哪三个入口。
    <nav id="tabbar" aria-label="主导航">
      {TABS.map(tab => {
        const active = tab.match.includes(cur)
        return (
          <button
            key={tab.key}
            type="button"
            data-tab={tab.key}
            className={active ? 'on' : ''}
            aria-current={active ? 'page' : undefined}
            onClick={() => {
              // The tab you are already on takes you to the top of its page (the iOS convention).
              if (loc.pathname === tab.path && !loc.search) { retapTab(tab.path); return }
              if (loc.pathname !== tab.path) nav(tab.path, { replace: true })
            }}
          >
            <span className="tab-ic" aria-hidden="true">{ICONS[tab.key]}</span>
            <span>{tab.label}</span>
          </button>
        )
      })}
    </nav>
  )
}
