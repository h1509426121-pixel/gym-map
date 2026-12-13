import { useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import SpNav from '../components/SpNav.jsx'
import { Section, Row } from '../components/ui.jsx'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { MOBILE, shareExport } from '../lib/mobile.js'
import { todayISO } from '../lib/format.js'
import { confirmBackupImport } from '../components/backup-restore.js'
import { csvExportSheet } from '../components/CsvExportSheet.jsx'

// 备份与恢复 —— 设置首页「备份与恢复」入口的二级页。
//
// 导出、导入、回收站与旧版导入都在这里；更细的备份与清理选项（WebDAV、从其它应用导入、删除训练、
// 重置全部数据）在「全部备份与清理选项」里，也就是设置里的数据页。导入前会先问清楚是替换还是合并，
// 不会悄悄覆盖这台设备上多出来的记录。

export default function EasyBackup() {
  const nav = useNavigate()
  const S = useStore(s => s.S)
  const toast = useUI(s => s.toast)
  const fileRef = useRef(null)
  const [busy, setBusy] = useState(false)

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

  return (
    <div className="narrow">
      <SpNav title="备份与恢复" backLabel="数据与同步" backTo="/sync" />

      <Section title="导出">
        <Row icon="share" iconTint="var(--blue)" title="导出备份文件" accessory="chevron" onClick={exportJson} />
        <Row icon="share" iconTint="var(--green)" title="导出为表格" accessory="chevron" onClick={() => csvExportSheet()} />
      </Section>

      <Section title="导入" footer="导入前会先问清楚是替换还是合并，不会悄悄覆盖这台设备上多出来的记录。">
        <Row icon="download" iconTint="var(--teal)" title="导入备份文件" value={busy ? '读取中…' : null} accessory="chevron"
          onClick={() => fileRef.current?.click()} disabled={busy} />
      </Section>

      {/* 回收站、冲突与旧版导入都在「数据与同步」的数据管理里，这里不重复入口。 */}
      <Section>
        <Row icon="folder" iconTint="var(--blue)" title="全部备份与清理选项" accessory="chevron" onClick={() => nav('/settings/data')} />
      </Section>

      <input ref={fileRef} type="file" accept=".json,.zip,application/json,application/zip" hidden onChange={importFile} />
    </div>
  )
}
