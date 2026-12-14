import { useNavigate } from 'react-router-dom'
import SpNav from '../components/SpNav.jsx'
import { Section, Row } from '../components/ui.jsx'
import { useStore } from '../store/useStore.js'
import { MOBILE } from '../lib/mobile.js'
import { DEMO } from '../lib/demo.js'
import { offlineBuild } from '../lib/build-caps.js'
import { isOn } from '../lib/modules.js'
import { EASY_OFF_PAGES, EASY_POLICY_OFF_PAGES, easyPolicyActive } from '../lib/easy-policy.js'
import { pageVisible } from './settings-pages.js'

// 训练设置 —— 设置首页「训练设置」入口的二级页。
//
// 详细训练参数（热身、休息计时、记录方式、训练中的显示）在这里进；计划与日程、提醒、器械与重量、
// 功能模块是同一组训练设置，也收在这一页，设置首页不再逐行铺开。

const ROWS = [
  { id: 'workout', title: '详细训练参数', icon: 'play', tint: 'var(--green)' },
  { id: 'plan', title: '计划与日程', icon: 'calendar', tint: 'var(--orange)' },
  { id: 'reminders', title: '提醒', icon: 'bell', tint: 'var(--red)' },
  { id: 'equipment', title: '器械与重量', icon: 'kettlebell', tint: 'var(--indigo)' },
  { id: 'modules', title: '功能模块', icon: 'grid', tint: 'var(--blue)' },
]

export default function EasyTrainingPrefs() {
  const nav = useNavigate()
  const S = useStore(s => s.S)
  const user = useStore(s => s.user)
  const ctx = {
    user, mobile: MOBILE, offline: offlineBuild(), demo: DEMO,
    mod: id => isOn(S, id),
    offPages: easyPolicyActive ? [...EASY_OFF_PAGES, ...EASY_POLICY_OFF_PAGES] : [...EASY_OFF_PAGES],
  }
  const rows = ROWS.filter(r => pageVisible(r.id, ctx))

  return (
    <div className="narrow">
      <SpNav title="训练设置" backLabel="设置" backTo="/settings" />

      <Section>
        {rows.map(r => (
          <Row key={r.id} icon={r.icon} iconTint={r.tint} title={r.title} accessory="chevron" onClick={() => nav('/settings/' + r.id)} />
        ))}
      </Section>
    </div>
  )
}
