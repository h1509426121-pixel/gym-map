import { useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import EasySubHead from '../components/EasySubHead.jsx'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { MOBILE, shareExport } from '../lib/mobile.js'
import { todayISO } from '../lib/format.js'
import { confirmBackupImport } from '../components/backup-restore.js'
import { csvExportSheet } from '../components/CsvExportSheet.jsx'
import Icon from '../components/Icon.jsx'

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
    <div className="ep-page ep-backup">
      <EasySubHead title="备份与恢复" backLabel="数据与同步" backTo="/sync" />

      <section className="ep-card" aria-label="导出">
        <h2 className="ep-card-title">导出</h2>
        <ul className="ep-list-reset">
          <li>
            <button type="button" className="ep-row" onClick={exportJson}>
              <span className="ep-row-label">导出备份文件</span>
              <span className="ep-chevron" aria-hidden="true"><Icon name="chevronRight" /></span>
            </button>
          </li>
          <li>
            <button type="button" className="ep-row" onClick={() => csvExportSheet()}>
              <span className="ep-row-label">导出为表格</span>
              <span className="ep-chevron" aria-hidden="true"><Icon name="chevronRight" /></span>
            </button>
          </li>
        </ul>
      </section>

      <section className="ep-card" aria-label="导入">
        <h2 className="ep-card-title">导入</h2>
        <ul className="ep-list-reset">
          <li>
            <button type="button" className="ep-row" onClick={() => fileRef.current?.click()} disabled={busy}>
              <span className="ep-row-label">导入备份文件</span>
              <span className="ep-row-value">{busy ? '读取中…' : ''}</span>
              <span className="ep-chevron" aria-hidden="true"><Icon name="chevronRight" /></span>
            </button>
          </li>
        </ul>
        <p className="ep-note">导入前会先问清楚是替换还是合并，不会悄悄覆盖这台设备上多出来的记录。</p>
      </section>

      {/* 回收站、冲突与旧版导入都在「数据与同步」的数据管理里，这里不重复入口。 */}
      <ul className="ep-list-reset">
        <li>
          <button type="button" className="ep-row" onClick={() => nav('/settings/data')}>
            <span className="ep-row-label">全部备份与清理选项</span>
            <span className="ep-chevron" aria-hidden="true"><Icon name="chevronRight" /></span>
          </button>
        </li>
      </ul>

      <input ref={fileRef} type="file" accept=".json,.zip,application/json,application/zip" hidden onChange={importFile} />
    </div>
  )
}
