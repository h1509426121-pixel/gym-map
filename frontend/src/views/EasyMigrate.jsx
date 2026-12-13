import { useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { confirmSheet } from '../sheets.jsx'
import { migrateProfile } from '../lib/easy-migrate.js'
import { applyMigratedState, appendImportLog, readImportLog, removeImportLog, revertMigratedImport } from '../lib/easy-migrate-import.js'
import { listLegacyTraining, listLegacyHealth, readLegacyHealth } from '../lib/easy-legacy-device.js'
import { readBarWeight, writeBarWeight } from '../lib/easy-legacy-bar.js'
import { getEasyAccount } from '../lib/easy-account-singleton.js'

// 导入旧版数据 —— 数据下的二级页：把第三代（schema 1）的备份文件迁进这台设备。
//
// 转换是 lib/easy-migrate.js 的纯函数（只做没有歧义的换算，读不懂的逐条进报告，绝不猜）；
// 并入是 lib/easy-migrate-import.js 的纯函数（只增不删）。这里只负责选文件、看预览、确认、撤销。
// 原始文件不会被修改；没迁的记录不会写进这台设备，旧版数据仍是它们的唯一来源。

const pad = n => String(n).padStart(2, '0')
const when = at => { const d = new Date(at); return `${d.getMonth() + 1}月${d.getDate()}日 ${pad(d.getHours())}:${pad(d.getMinutes())}` }
const isMap = v => !!v && typeof v === 'object' && !Array.isArray(v)
const list = v => (Array.isArray(v) ? v : [])

const ERRORS = {
  'not-a-backup': '这不是旧版备份文件（需要 schema 1 的备份：训练人、动作、训练组）。',
  'unsupported-schema': '这个备份的版本不是 1，无法迁移。',
  'profile-mismatch': '健康导出文件属于另一个训练人，和所选的训练人对不上。',
}
const reasonText = e => ERRORS[e?.message] || `读不了这个文件：${e?.message || '未知错误'}`

/** 读一个 JSON 文件；读不了就把错误交给调用者显示。 */
function readJson(file, onOk, onBad) {
  if (!file) return
  const rd = new FileReader()
  rd.onload = () => {
    try {
      const v = JSON.parse(String(rd.result || ''))
      if (!isMap(v)) throw new Error('not an object')
      onOk(v, file.name)
    } catch { onBad(file.name) }
  }
  rd.readAsText(file)
}

export default function EasyMigrate() {
  const nav = useNavigate()
  const update = useStore(s => s.update)
  const toast = useUI(s => s.toast)
  const backupRef = useRef(null)
  const healthRef = useRef(null)
  const [backup, setBackup] = useState(null)
  const [backupName, setBackupName] = useState('')
  const [backupError, setBackupError] = useState('')
  const [health, setHealth] = useState(null)
  const [healthName, setHealthName] = useState('')
  const [healthError, setHealthError] = useState('')
  const [bar, setBar] = useState(() => { const v = readBarWeight(); return v == null ? '' : String(v) })
  const [profileId, setProfileId] = useState('')
  const [done, setDone] = useState(null)
  const [log, setLog] = useState(readImportLog)
  // 这台设备上的旧版数据：旧版应用写进 localStorage 的那几份（只读，从不改动）。
  const [device] = useState(() => listLegacyTraining())
  const [deviceHealth] = useState(() => listLegacyHealth())
  const [deviceKey, setDeviceKey] = useState('')

  const profiles = list(backup?.profiles).filter(isMap)
  const preview = useMemo(() => {
    if (!backup) return null
    const n = Number(bar)
    const barWeights = bar.trim() !== '' && Number.isFinite(n) && n >= 0 ? { '*': n } : {}
    // 本机模式的健康记录不在训练状态里：按所选训练人从旧版的健康键里读出来。
    let healthExport = health || null
    if (!healthExport && deviceKey && profileId) {
      const hit = deviceHealth.find(h => h.profileId === profileId)
      if (hit) healthExport = readLegacyHealth(globalThis.localStorage, { baseKey: hit.baseKey, profileId })
    }
    try {
      return { ok: true, ...migrateProfile(backup, { profileId: profileId || null, barWeights, healthExport }) }
    } catch (e) { return { ok: false, error: reasonText(e) } }
  }, [backup, profileId, bar, health, deviceKey, deviceHealth])
  const report = preview?.ok ? preview.report : null

  const sourceLabel = s => (s.owner ? `账户 ${s.owner.slice(0, 8)}…` : '本机')
  const sourceCounts = s => [
    s.counts.sets ? `训练 ${s.counts.sets} 组` : '', s.counts.bodyStats ? `身体 ${s.counts.bodyStats} 天` : '',
    s.counts.plans ? `计划 ${s.counts.plans} 个` : '', s.counts.sports ? `其它运动 ${s.counts.sports} 条` : '',
    s.counts.manualHealth ? `健康 ${s.counts.manualHealth} 条` : '',
  ].filter(Boolean).join(' · ')

  const readDevice = s => {
    const mine = getEasyAccount().status().account?.legacy_profile_id
    const preferred = s.profiles.some(p => p.id === mine) ? mine : (s.profiles.length === 1 ? s.profiles[0].id : '')
    setBackup(s.data)
    setBackupName(`这台设备上的旧版数据（${sourceLabel(s)}）`)
    setBackupError('')
    setHealth(null); setHealthName(''); setHealthError('')
    setDeviceKey(s.key)
    setProfileId(preferred)
    setDone(null)
  }

  const apply = () => {
    if (!preview?.ok) return
    // 杠铃重量记在这台设备上：账户历史重新读取时也用它换算挂片记录。
    writeBarWeight(globalThis.localStorage, bar)
    const out = applyMigratedState(useStore.getState().S, preview.state)
    update(s => { Object.assign(s, out.patch) })
    setLog(appendImportLog({
      id: `imp-${out.at}-${Math.random().toString(36).slice(2, 8)}`, at: out.at, file: backupName,
      profileId: report.profile.id, profileName: report.profile.name,
      counts: out.counts, added: out.added,
    }))
    setDone(out)
    toast('已导入')
  }

  const undo = entry => confirmSheet({
    title: '撤销这次导入？',
    message: '只删除这次导入新增的记录；导入之后你改过它们的，修改也会一起删掉。',
    confirmText: '撤销导入', danger: true,
    onConfirm: () => {
      const out = revertMigratedImport(useStore.getState().S, entry.added)
      update(s => { Object.assign(s, out.patch) })
      setLog(removeImportLog(entry.id))
      setDone(null)
      toast('已撤销这次导入')
    },
  })

  const countsLine = c => [
    c.workouts ? `${c.workouts} 次训练` : '', c.routines ? `${c.routines} 个计划` : '', c.bodyweight ? `${c.bodyweight} 条体重` : '',
    c.measurements ? `${c.measurements} 天身体指标` : '', c.planDays ? `排进每周 ${c.planDays} 天` : '', c.healthDays ? `${c.healthDays} 天健康记录` : '',
  ].filter(Boolean).join(' · ')

  return (
    <div className="ep-page ep-migrate">
      <header className="ep-page-head">
        <button type="button" className="ep-back" onClick={() => nav('/data')}>‹ 数据</button>
        <h1 className="ep-page-title">导入旧版数据</h1>
        <p className="ep-page-summary">把旧版 Easy Pro 的数据迁进这台设备；只新增，不覆盖已有记录。</p>
      </header>

      <section className="ep-card" aria-label="这台设备上的旧版数据">
        <h2 className="ep-card-title">这台设备上的旧版数据</h2>
        {device.length === 0
          ? <p className="ep-note" style={{ marginTop: 0 }}>这台设备上没有找到旧版数据。旧版数据不在了的话，可以用下面的备份文件导入。</p>
          : (
            <>
              <p className="ep-note" style={{ marginTop: 0 }}>旧版应用留下的数据还在这台设备上，直接读取就行，不用再导出文件。</p>
              <ul className="ep-list-reset">
                {device.map(s => (
                  <li key={s.key}>
                    <div className="ep-row ep-row-static">
                      <span className="ep-row-label ep-stack">
                        <span>{sourceLabel(s)} · {s.profiles.map(p => p.name || p.id).join('、') || '没有训练人'}</span>
                        <span className="ep-row-sub">{sourceCounts(s) || '没有记录'}</span>
                      </span>
                      <button type="button" className="ep-btn" onClick={() => readDevice(s)}>读取</button>
                    </div>
                  </li>
                ))}
              </ul>
            </>
          )}
      </section>

      <section className="ep-card" aria-label="选择文件">
        <h2 className="ep-card-title">选择文件</h2>
        <div className="ep-row-actions">
          <button type="button" className="ep-btn" onClick={() => backupRef.current?.click()}>备份文件</button>
          <button type="button" className="ep-btn" onClick={() => healthRef.current?.click()}>健康文件（可选）</button>
        </div>
        {backupName && <p className="ep-note" role="status">备份：{backupName}{backupError ? ` —— ${backupError}` : ''}</p>}
        {healthName && <p className="ep-note" role="status">健康导出：{healthName}{healthError ? ` —— ${healthError}` : ''}</p>}
        <input ref={backupRef} type="file" accept=".json,application/json" hidden onChange={e => {
          readJson(e.target.files?.[0], (v, name) => { setBackup(v); setBackupName(name); setBackupError(''); setDeviceKey(''); setProfileId(''); setDone(null) }, name => { setBackup(null); setBackupName(name); setBackupError('这个文件不是 JSON。') })
          e.target.value = ''
        }} />
        <input ref={healthRef} type="file" accept=".json,application/json" hidden onChange={e => {
          readJson(e.target.files?.[0], (v, name) => { setHealth(v); setHealthName(name); setHealthError(''); setDone(null) }, name => { setHealth(null); setHealthName(name); setHealthError('这个文件不是 JSON。') })
          e.target.value = ''
        }} />
        {profiles.length > 1 && (
          <label className="ep-field">
            训练人
            <select className="ep-input" value={profileId} onChange={e => { setProfileId(e.target.value); setDone(null) }}>
              {profiles.map(p => <option key={p.id} value={p.id}>{p.name || p.id}</option>)}
            </select>
          </label>
        )}
        <label className="ep-field">
          杠铃重量（kg）
          <input className="ep-input" type="number" inputMode="decimal" min="0" step="0.5" value={bar} onChange={e => setBar(e.target.value)} />
        </label>
        <p className="ep-note">旧版按「每侧挂片」记的动作，要靠它才能换算成总重量；不知道就留空，这些记录会留在未迁移清单里。</p>
      </section>

      {preview && !preview.ok && (
        <section className="ep-card" aria-label="预览">
          <p className="ep-error" role="alert" style={{ margin: 0 }}>{preview.error}</p>
        </section>
      )}

      {report && (
        <section className="ep-card" aria-label="预览">
          <h2 className="ep-card-title">预览</h2>
          <p className="ep-note" style={{ marginTop: 0 }}>
            训练人「{report.profile.name || report.profile.id}」：已迁移 {report.migrated.workouts} 次训练 · {report.migrated.entries} 个动作条目 · {report.migrated.sets} 组 · {report.migrated.weighIns} 条体重 · {report.migrated.measurements} 天身体指标 · {report.migrated.plan.routines} 个计划（{report.migrated.plan.moves} 个动作）
          </p>
          <p className="ep-note">
            未迁移：{report.pending.length} 组训练 · 读不了的身体指标 {report.metricPending.length} 行 · 计划动作 {report.planPending.length} 个 · 计划版本历史 {report.notMigrated.planVersions} 份 · 其它运动 / 活动 / 更正备份 {report.notMigrated.sports + report.notMigrated.activities + report.notMigrated.correctionBackups} 条
          </p>
          {report.health && (
            <p className="ep-note">
              健康记录：{report.health.days} 天 · 已删除 {report.health.tombstones} 天 · 身体目标{report.health.goal ? '已迁' : '无'} · 读不了 {report.health.pending.length} 项 · 未迁餐食 {report.health.notMigrated.mealItems} 条
            </p>
          )}
          {report.conversions.length > 0 && <p className="ep-note">计重方式不同的记录换算了 {report.conversions.length} 条。</p>}
          <div className="ep-row-actions" style={{ paddingTop: 10 }}>
            <button type="button" className="ep-btn ep-btn-primary" onClick={apply}>导入到这台设备</button>
          </div>
          <p className="ep-note">没迁的记录不会写入；原始文件不会被修改。</p>
        </section>
      )}

      {done && (
        <section className="ep-card" aria-label="导入结果">
          <h2 className="ep-card-title">已导入</h2>
          <p className="ep-note" style={{ marginTop: 0 }} role="status">{countsLine(done.counts) || '没有新增任何记录'}</p>
          {Object.values(done.skipped).some(n => n > 0) && (
            <p className="ep-note">
              这台设备上已经有了、所以跳过：训练 {done.skipped.workouts} · 计划 {done.skipped.routines} · 体重 {done.skipped.bodyweight} · 身体指标 {done.skipped.measurements} · 健康记录 {done.skipped.healthDays} · 每周安排 {done.skipped.planDays} 天
            </p>
          )}
        </section>
      )}

      <section className="ep-card" aria-label="导入记录">
        <h2 className="ep-card-title">这台设备上的导入记录</h2>
        {log.length ? (
          <ul className="ep-list-reset">
            {log.map(entry => (
              <li key={entry.id}>
                <div className="ep-row ep-row-static">
                  <span className="ep-row-label ep-stack">
                    <span>{when(entry.at)} · {entry.file || '备份'}</span>
                    <span className="ep-row-sub">{entry.profileName || entry.profileId}：{countsLine(entry.counts || {}) || '没有新增'}</span>
                  </span>
                  <button type="button" className="ep-link" onClick={() => undo(entry)}>撤销</button>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="ep-note" style={{ marginTop: 0 }}>还没有导入过。记录只留在这台设备上，不进同步数据。</p>
        )}
        <p className="ep-note">撤销只删那次导入新增的记录。建议先在设置里导出一份当前数据的备份。</p>
      </section>
    </div>
  )
}
