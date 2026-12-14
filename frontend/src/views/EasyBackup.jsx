import { useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import SpNav from '../components/SpNav.jsx'
import { Section, Row } from '../components/ui.jsx'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { MOBILE, shareExport } from '../lib/mobile.js'
import { todayISO } from '../lib/format.js'
import { confirmBackupImport } from '../components/backup-restore.js'
import { csvExportSheet } from '../components/CsvExportSheet.jsx'
import { applyXiaomiPayload, describeXiaomiApply } from '../lib/easy-xiaomi.js'
import { parseHealthFile } from '../lib/easy-xiaomi-client.js'
import { getEasyAccount } from '../lib/easy-account-singleton.js'

// 备份与恢复 —— 设置首页「备份与恢复」入口的二级页。
//
// 导出、导入与旧数据导入都在这里（导入旧版数据只有这一个入口）；回收站与冲突记录在「数据与同步」。
// 更细的备份选项（WebDAV、从其它应用导入）在「全部备份与清理选项」里，也就是设置里的数据页。
// 导入前会先问清楚是替换还是合并，不会悄悄覆盖这台设备上多出来的记录。
// 小米健康读数文件也在这里导入（只添加读数，不绑定设备）：它属于备份与导入，不占小米健康页。

export default function EasyBackup() {
  const nav = useNavigate()
  // 从设置首页进来时返回键回到设置；从「数据与同步」进来回到那一页。
  const from = useLocation().state?.from
  const backLabel = from === '/settings' ? '设置' : '数据与同步'
  const backTo = from === '/settings' ? '/settings' : '/sync'
  const S = useStore(s => s.S)
  const toast = useUI(s => s.toast)
  const fileRef = useRef(null)
  const healthRef = useRef(null)
  const [busy, setBusy] = useState(false)
  const [healthMsg, setHealthMsg] = useState(null)

  const exportJson = async () => {
    const json = JSON.stringify(useStore.getState().S, null, 2)
    const name = `easy-pro-backup-${todayISO()}.json`
    if (MOBILE) {
      try { await shareExport(json, name); toast('备份已导出') } catch (e) { /* 分享面板被取消 */ }
      return
    }
    const blob = new Blob([json], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob); a.download = name; a.click(); URL.revokeObjectURL(a.href)
    toast('备份已导出')
  }

  const importFile = async ev => {
    const f = ev.target.files?.[0]
    ev.target.value = ''
    if (!f || busy) return
    setBusy(true)
    try {
      const { readBackupFile } = await import('../lib/backup-media.js')
      await confirmBackupImport(await readBackupFile(f))
    } catch (e) {
      const { backupImportError } = await import('../lib/backup-media.js')
      toast(backupImportError(e))
    } finally { setBusy(false) }
  }

  // 小米健康读数文件：只往当前这份数据里添加读数，不碰任何授权或绑定。读文件期间换了账户就作废，
  // 不把读数写进另一个人的数据里。
  const importHealth = ev => {
    const f = ev.target.files?.[0]
    ev.target.value = ''
    if (!f) return
    const owner = getEasyAccount().status().owner
    const rd = new FileReader()
    rd.onerror = () => setHealthMsg({ ok: false, text: '无法打开文件，请重新选择。' })
    rd.onload = () => {
      if (owner !== getEasyAccount().status().owner) { setHealthMsg({ ok: false, text: '账户已切换，请重新选择文件。' }); return }
      const parsed = parseHealthFile(String(rd.result || ''))
      if (!parsed.ok) { setHealthMsg({ ok: false, text: parsed.error }); return }
      let out = null
      useStore.getState().update(s => { out = applyXiaomiPayload(s, parsed.payload) })
      setHealthMsg({ ok: true, text: '已导入：' + describeXiaomiApply(out) })
    }
    rd.readAsText(f)
  }

  return (
    <div className="narrow">
      <SpNav title="备份与恢复" backLabel={backLabel} backTo={backTo} />

      <Section title="导出">
        <Row icon="share" iconTint="var(--blue)" title="导出备份文件" accessory="chevron" onClick={exportJson} />
        <Row icon="share" iconTint="var(--green)" title="导出为表格" accessory="chevron" onClick={() => csvExportSheet()} />
      </Section>

      <Section title="导入" footer="导入前会先问清楚是替换还是合并，不会悄悄覆盖这台设备上多出来的记录。">
        <Row icon="download" iconTint="var(--teal)" title="导入备份文件" value={busy ? '读取中…' : null} accessory="chevron"
          onClick={() => fileRef.current?.click()} disabled={busy} />
        {/* 旧数据导入只在这里出现：把第三代的备份文件、或这台设备上旧版留下的记录迁进来。 */}
        <Row icon="download" iconTint="var(--indigo)" title="导入旧版数据" subtitle="第三代的备份文件，或这台设备上旧版留下的记录" accessory="chevron"
          onClick={() => nav('/migrate', { state: { from: '/backup' } })} />
        <Row icon="download" iconTint="var(--pink)" title="导入小米健康读数" subtitle="JSON 文件；只添加读数，不会绑定设备" accessory="chevron"
          onClick={() => healthRef.current?.click()} />
      </Section>
      {healthMsg && <p className={healthMsg.ok ? 'small dim' : 'small err'} role="status" style={{ margin: '-8px 4px 22px' }}>{healthMsg.text}</p>}

      {/* 回收站与冲突在「数据与同步」的数据管理里，这里不重复入口。 */}
      <Section>
        <Row icon="folder" iconTint="var(--blue)" title="全部备份与清理选项" accessory="chevron" onClick={() => nav('/settings/data')} />
      </Section>

      <input ref={fileRef} type="file" accept=".json,.zip,application/json,application/zip" hidden onChange={importFile} />
      <input ref={healthRef} type="file" accept=".json,application/json" hidden onChange={importHealth} />
    </div>
  )
}
