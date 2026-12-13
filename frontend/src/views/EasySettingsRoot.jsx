import { useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { Section, Row } from '../components/ui.jsx'
import Icon from '../components/Icon.jsx'
import { AvatarFace } from '../components/Avatar.jsx'
import { useEasyAccountStatus } from '../lib/easy-account-status.js'
import { historyStatus } from '../lib/easy-account-status.js'
import { syncStateLabel } from '../lib/easy-account-sync.js'
import { mapsOf } from '../lib/easy-gymmap.js'
import { xiaomiSummary } from '../lib/easy-xiaomi.js'

// Easy Pro 的设置首页：一张个人资料卡加五组入口，不摆别的。
//
//   账户      Easy Pro 账户（登录状态写在右边）
//   训练      训练场馆、训练偏好
//   数据与设备 设备与健康、数据与同步、备份与恢复
//   使用体验  外观、交互反馈
//   其他      关于与更新、隐私与安全
//
// 设备读数明细在「设备与健康」，同步状态与冲突在「数据与同步」，导入导出与回收站在「备份与恢复」，
// 健身搭子在「Easy Pro 账户」，详细训练参数在「训练偏好」，版本、许可证、源码与声明在「关于与更新」。
// 这里没有搜索框：首页只有这十一行，每一行都能点进去。

export default function EasySettingsRoot({ open, home }) {
  const nav = useNavigate()
  const S = useStore(s => s.S)
  const st = useEasyAccountStatus()
  const acc = st.account || null
  const faceName = acc ? (String(acc.display_name || '').trim() || '?') : null
  const venue = mapsOf(S)[0]?.map?.name || null
  const connected = xiaomiSummary(S).devices.length > 0
  const to = route => nav(route, { state: { from: '/settings' } })
  // 旧记录没读到、或读到了没并入时，这一行先说这件事（和「数据与同步」页里同一口径）；平时仍写同步状态。
  const history = historyStatus(st, { workouts: (S.workouts || []).length })
  const syncValue = history.tone === 'warn' || history.read || history.importOld ? history.title : syncStateLabel(st.sync, st.docSync)

  return (
    <div className="narrow ep-settings-root">
      <div className="ep-settings-head">
        <h1 className="sp-root-title">设置</h1>
        <button type="button" className="ep-settings-close" onClick={home} aria-label="关闭设置"><Icon name="xmark" /></button>
      </div>

      <Section>
        <button className="lrow tap sp-acct" data-tour="settings-account" onClick={() => to('/account')}>
          <AvatarFace name={faceName} />
          <span className="lrow-m">
            <span className="lrow-t">{acc ? (acc.display_name || '已登录') : '本机模式'}</span>
            <span className="lrow-s">{acc ? '已登录' : '数据只在这台设备上'}</span>
          </span>
          <Icon name="chevronRight" className="lrow-c" />
        </button>
      </Section>

      <Section title="账户">
        <Row icon="personCircle" iconTint="var(--grey)" title="Easy Pro 账户" value={acc ? '已登录' : '未登录'} accessory="chevron" onClick={() => to('/account')} />
      </Section>

      <Section title="训练">
        <Row icon="mapPin" iconTint="var(--green)" title="训练场馆" value={venue ? `${venue} · 地图` : '还没有地图'} accessory="chevron" onClick={() => to('/gym-map')} />
        <Row icon="slider" iconTint="var(--indigo)" title="训练偏好" accessory="chevron" onClick={() => to('/training-prefs')} />
      </Section>

      <Section title="数据与设备">
        <Row icon="heart" iconTint="var(--red)" title="设备与健康" value={connected ? '已连接' : '未连接'} accessory="chevron" onClick={() => to('/xiaomi')} />
        <Row icon="reset" iconTint="var(--blue)" title="数据与同步" value={syncValue} accessory="chevron" onClick={() => to('/sync')} />
        <Row icon="download" iconTint="var(--teal)" title="备份与恢复" accessory="chevron" onClick={() => to('/backup')} />
      </Section>

      <Section title="使用体验">
        <Row icon="sun" iconTint="var(--orange)" title="外观" accessory="chevron" onClick={() => open('look')} />
        <Row icon="bell" iconTint="var(--red)" title="交互反馈" accessory="chevron" onClick={() => open('alerts')} />
      </Section>

      <Section title="其他">
        <Row icon="info" iconTint="var(--grey)" title="关于与更新" accessory="chevron" onClick={() => open('about')} />
        <Row icon="shield" iconTint="var(--green)" title="隐私与安全" accessory="chevron" onClick={() => open('privacy')} />
      </Section>
    </div>
  )
}
