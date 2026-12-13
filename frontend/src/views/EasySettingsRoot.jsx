import { useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import Icon from '../components/Icon.jsx'
import { AvatarFace } from '../components/Avatar.jsx'
import { useEasyAccountStatus } from '../lib/easy-account-status.js'
import { historyStatus } from '../lib/easy-account-status.js'
import { syncStateLabel } from '../lib/easy-account-sync.js'
import { mapsOf } from '../lib/easy-gymmap.js'
import { xiaomiSummary } from '../lib/easy-xiaomi.js'

// Easy Pro 的设置首页：一张个人资料卡加三组入口，不摆别的（产品指令 §4）。
//
//   个人资料卡  Easy Pro 账户（登录状态写在名字下面；点进去就是账户页，搭子也在里面）
//   训练        训练场馆、训练偏好、计时提醒
//   数据与设备  设备与健康、数据与同步
//   其他        外观、隐私与安全、关于
//
// 每个功能只有一个主要管理位置：设备读数明细在「设备与健康」，同步状态、备份、导入、回收站与冲突
// 都在「数据与同步」，详细训练参数在「训练偏好」，版本、许可证、源码与声明在「关于」。
// 账户只有资料卡这一个入口（主线 3.16.21 去掉了与它重复的「Easy Pro 账户」行）。
//
// 页面骨架、行与头像和其它 Easy 页面是同一套（.ep-page / .ep-row）：设置不再是一套单独的
// 彩色图标列表，图标块与分组卡片只在这里出现过。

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

  const groups = [
    {
      title: '训练',
      rows: [
        { title: '训练场馆', value: venue ? `${venue} · 地图` : '还没有地图', onClick: () => to('/gym-map') },
        { title: '训练偏好', onClick: () => to('/training-prefs') },
        { title: '计时提醒', onClick: () => open('alerts') },
      ],
    },
    {
      title: '数据与设备',
      rows: [
        { title: '设备与健康', value: connected ? '已连接' : '未连接', onClick: () => to('/xiaomi') },
        // 备份、导入、回收站与冲突都在「数据与同步」的数据管理里，这里不再重复入口。
        { title: '数据与同步', value: syncValue, onClick: () => to('/sync') },
      ],
    },
    {
      title: '其他',
      rows: [
        { title: '外观', onClick: () => open('look') },
        { title: '隐私与安全', onClick: () => open('privacy') },
        { title: '关于', onClick: () => open('about') },
      ],
    },
  ]

  return (
    <div className="ep-page ep-settings">
      <header className="ep-page-head ep-page-head-row">
        <div>
          <h1 className="ep-page-title">设置</h1>
        </div>
        <div className="ep-head-actions">
          <button type="button" className="ep-gear" onClick={home} aria-label="关闭设置"><Icon name="xmark" /></button>
        </div>
      </header>

      <section className="ep-card ep-list-card" aria-label="账户">
        <button type="button" className="ep-row" data-tour="settings-account" onClick={() => to('/account')}>
          <AvatarFace name={faceName} className="ep-data-avatar-face" />
          <span className="ep-row-label ep-stack">
            <span>{acc ? (acc.display_name || '已登录') : '本机模式'}</span>
            <span className="ep-row-sub">{acc ? '已登录' : '数据只在这台设备上'}</span>
          </span>
          <span className="ep-chevron" aria-hidden="true"><Icon name="chevronRight" /></span>
        </button>
      </section>

      {groups.map(group => (
        <section key={group.title} aria-label={group.title}>
          <h2 className="ep-day-head">{group.title}</h2>
          <ul className="ep-list-reset ep-card ep-list-card">
            {group.rows.map(row => (
              <li key={row.title}>
                <button type="button" className="ep-row" onClick={row.onClick}>
                  <span className="ep-row-label ep-stack">
                    <span>{row.title}</span>
                  </span>
                  {row.value && <span className="ep-row-value">{row.value}</span>}
                  <span className="ep-chevron" aria-hidden="true"><Icon name="chevronRight" /></span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}
