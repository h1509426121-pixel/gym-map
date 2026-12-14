import { useNavigate } from 'react-router-dom'
import { useBack } from '../components/SpNav.jsx'
import { useStore } from '../store/useStore.js'
import { Section, Row } from '../components/ui.jsx'
import Icon from '../components/Icon.jsx'
import { AvatarFace } from '../components/Avatar.jsx'
import { useEasyAccountStatus } from '../lib/easy-account-status.js'
import { syncStateLabel } from '../lib/easy-account-sync.js'
import { mapsOf } from '../lib/easy-gymmap.js'
import { xiaomiSummary } from '../lib/easy-xiaomi.js'

// Easy Pro 的设置首页：十项入口，不摆别的（产品指令 §11）。
//
//   我的账户（头像 + 名字；点进去就是账户页：登录状态、同步状态、搭子、危险操作都在里面）
//   训练场馆 / 训练设置 / 休息提醒 / 小米健康 / 数据与同步 / 备份与恢复 / 外观 / 隐私与安全 / 关于与更新
//
// 每个功能只有一个主要管理位置：设备读数明细在「小米健康」，同步状态在「数据与同步」，
// 导出、导入与旧数据导入在「备份与恢复」，详细训练参数在「训练设置」，版本、许可证、源码与声明在「关于与更新」。
// 登录状态只在账户页里写一次；这里不重复。

export default function EasySettingsRoot({ open }) {
  const nav = useNavigate()
  // 返回键回到来时的页面；直接打开时回到恢复。
  const back = useBack()
  const S = useStore(s => s.S)
  const st = useEasyAccountStatus()
  const acc = st.account || null
  const faceName = acc ? (String(acc.display_name || '').trim() || '?') : null
  const venue = mapsOf(S)[0]?.map?.name || null
  const connected = xiaomiSummary(S).devices.length > 0
  const to = route => nav(route)

  return (
    <div className="narrow">
      {/* 设置首页的返回键回到来时的页面；直接打开时回到恢复（与第二套的根页面同一形式）。 */}
      <div className="sp-nav">
        <button type="button" className="sp-back" data-back={back.to || undefined} onClick={back.go} aria-label="返回"><Icon name="chevronLeft" /><span>返回</span></button>
      </div>
      <h1 className="sp-root-title">设置</h1>

      <Section>
        <button className="lrow tap sp-acct" data-tour="settings-account" onClick={() => to('/account')}>
          <AvatarFace name={faceName} />
          <span className="lrow-m">
            <span className="lrow-t">我的账户</span>
            <span className="lrow-s">{acc ? (acc.display_name || '还没有填写名字') : '本机模式'}</span>
          </span>
          <Icon name="chevronRight" className="lrow-c" />
        </button>
      </Section>

      <Section>
        <Row icon="mapPin" iconTint="var(--green)" title="训练场馆" value={venue ? `${venue} · 地图` : '还没有地图'} accessory="chevron" onClick={() => to('/gym-map')} />
        <Row icon="slider" iconTint="var(--indigo)" title="训练设置" accessory="chevron" onClick={() => to('/training-prefs')} />
        <Row icon="bell" iconTint="var(--red)" title="休息提醒" accessory="chevron" onClick={() => open('alerts')} />
        <Row icon="heart" iconTint="var(--red)" title="小米健康" value={connected ? '已连接' : '未连接'} accessory="chevron" onClick={() => to('/xiaomi')} />
        {/* 同步状态只给一个结果：已同步 / 正在同步 / 暂时未同步。细节与旧记录在那一页的「诊断」里。 */}
        <Row icon="reset" iconTint="var(--blue)" title="数据与同步" value={syncStateLabel(st.sync, st.docSync)} accessory="chevron" onClick={() => to('/sync')} />
        <Row icon="folder" iconTint="var(--teal)" title="备份与恢复" accessory="chevron" onClick={() => to('/backup')} />
        <Row icon="sun" iconTint="var(--orange)" title="外观" accessory="chevron" onClick={() => open('look')} />
        <Row icon="shield" iconTint="var(--green)" title="隐私与安全" accessory="chevron" onClick={() => open('privacy')} />
        <Row icon="info" iconTint="var(--grey)" title="关于与更新" accessory="chevron" onClick={() => open('about')} />
      </Section>
    </div>
  )
}
