import { useEffect, useMemo, useRef, useState } from 'react'
import SpNav from '../components/SpNav.jsx'
import { Section, Row, SelectRow, Button, TextField } from '../components/ui.jsx'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { confirmSheet } from '../sheets.jsx'
import { migrateProfile } from '../lib/easy-migrate.js'
import { applyMigratedState, appendImportLog, previewMigratedImport, readImportLog, removeImportLog, revertMigratedImport } from '../lib/easy-migrate-import.js'
import { findLegacyTraining, legacyBackup, legacyCounts, legacyHasRecords } from '../lib/easy-legacy-device.js'
import { useEasyAccountStatus } from '../lib/easy-account-status.js'

// 导入旧版数据 —— 数据下的二级页：把第三代（schema 1）的备份文件、或这台设备上旧版留下的本机记录迁进这台设备。
//
// 转换是 lib/easy-migrate.js 的纯函数（只做没有歧义的换算，读不懂的逐条进报告，绝不猜）；
// 并入是 lib/easy-migrate-import.js 的纯函数（只增不删）。这里只负责选来源、看预览、确认、撤销。
// 原始文件与旧版存储键都不会被修改；没迁的记录不会写进这台设备，旧版数据仍是它们的唯一来源。

const pad = n => String(n).padStart(2, '0')
const when = at => { const d = new Date(at); return `${d.getMonth() + 1}月${d.getDate()}日 ${pad(d.getHours())}:${pad(d.getMinutes())}` }
const isMap = v => !!v && typeof v === 'object' && !Array.isArray(v)
const list = v => (Array.isArray(v) ? v : [])
const DOW = ['', '周一', '周二', '周三', '周四', '周五', '周六', '周日']
const TEMPLATE_NAME = { he: '搭子（何）', yu: '搭子（玉）', balanced: '均衡四分化', blank: '自由安排' }
const TEMPLATE_SOURCE = { planTemplate: '训练人自己选的模板', name: '按名字认的搭子' }
const diffText = d => (d.field === 'name' ? `名字：现有「${d.from}」· 备份「${d.to}」`
  : d.field === 'exercise' ? (d.to ? `备份多一个动作 ${d.id}：${d.to}` : `备份少一个动作 ${d.id}：${d.from}`)
    : `动作 ${d.id}：现有 ${d.from} · 备份 ${d.to}`)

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
  const { account, owner } = useEasyAccountStatus()
  return <MigrateForOwner key={account?.user_id || (owner ? 'pending' : 'local')} owner={owner} account={account} />
}

function MigrateForOwner({ owner, account }) {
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
  const [bar, setBar] = useState('20')
  const [profileId, setProfileId] = useState('')
  const [done, setDone] = useState(null)
  const [log, setLog] = useState(readImportLog)
  // 这台设备上旧版（3.16.x 那套界面）留下的本机记录：只读地找出来，导入时走和备份文件同一条路。
  const [legacy] = useState(() => findLegacyTraining(undefined, {
    owner, profileId: account?.legacy_profile_id, pending: !!owner && account?.user_id !== owner,
  }).filter(item => legacyHasRecords(item.data)))
  const legacyLine = item => {
    const c = legacyCounts(item.data) || {}
    return [c.sets ? `${c.sets} 组训练` : '', c.plans ? `${c.plans} 个计划` : '', c.bodyStats ? `${c.bodyStats} 天体重` : '', c.sports ? `${c.sports} 条其它运动` : ''].filter(Boolean).join(' · ') || '没有可迁移的记录'
  }
  const useLegacy = item => {
    const backup = legacyBackup(item.data)
    if (!backup) return
    setBackup(backup); setBackupName(item.scoped ? '这台设备上的旧账户副本' : '这台设备上的旧版数据')
    setBackupError(''); setHealth(null); setHealthName(''); setHealthError(''); setProfileId(''); setDone(null)
  }

  const profiles = list(backup?.profiles).filter(isMap)
  const preview = useMemo(() => {
    if (!backup) return null
    const n = Number(bar)
    const barWeights = bar.trim() !== '' && Number.isFinite(n) && n >= 0 ? { '*': n } : {}
    try {
      return { ok: true, ...migrateProfile(backup, { profileId: profileId || null, barWeights, healthExport: health || null }) }
    } catch (e) { return { ok: false, error: reasonText(e) } }
  }, [backup, profileId, bar, health])
  const report = preview?.ok ? preview.report : null
  // 这份预览落到这台设备上会是什么：逐条给界面看（新建 / 复用 / 你改过的、每周哪几天会补上）。
  const S = useStore(s => s.S)
  const plan = useMemo(() => (preview?.ok ? previewMigratedImport(S, preview.state) : null), [S, preview])
  // 换了一份备份 / 训练人 / 杠铃重量就是一次新的预览：记下它的指纹。保存前再核对一次，
  // 档案或排程在预览之后变过（别的设备改了计划、换了训练人）就不按旧预览保存。
  const seen = useRef(null)
  useEffect(() => { seen.current = plan?.stamp ?? null }, [preview])

  const apply = () => {
    if (!preview?.ok) return
    const out = applyMigratedState(useStore.getState().S, preview.state, { lease: seen.current })
    if (out.stale) { seen.current = out.stamp; setDone(null); toast('档案或排程在预览之后变了，请按新的预览再核对一遍'); return }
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
    c.measurements ? `${c.measurements} 天身体指标` : '', c.planDays ? `排进每周 ${c.planDays} 天` : '', c.dates ? `指定 ${c.dates} 天` : '', c.healthDays ? `${c.healthDays} 天健康记录` : '',
  ].filter(Boolean).join(' · ')
  const dayName = d => DOW[Number(d) === 0 ? 7 : Number(d)]
  const weekLine = w => (w.status === 'fill' ? `${dayName(w.day)}补上` : w.status === 'same' ? `${dayName(w.day)}已经是这个安排` : `${dayName(w.day)}你已经排了别的，不动`)
  const trainDays = preview?.ok ? [1, 2, 3, 4, 5, 6, 0].filter(d => preview.state.week?.[d]).map(dayName) : []
  const freeDays = report?.planTemplate.confirmed ? [1, 2, 3, 4, 5, 6, 0].filter(d => !preview.state.week?.[d]).map(dayName) : []

  return (
    <div className="narrow">
      <SpNav title="导入旧版数据"
        summary="把第三代的备份文件迁进这台设备；只新增，不覆盖已有记录。" />

      {/* 升级到新版后看不到旧数据，多半是旧记录还留在这台设备上（旧版用另一套存储键）。这里只读地把它找出来。 */}
      <section className="card" aria-label="这台设备上的旧版数据">
        <h2>这台设备上的旧版数据</h2>
        {legacy.length ? (
          <>
            <p>旧版（升级前的界面）在这台设备上留有记录，新版默认不显示它们。读出来以后先看预览，确认才会导入；旧数据本身不会被改动。</p>
            {legacy.map(item => (
              <Button key={item.key} variant="primary" onClick={() => useLegacy(item)} style={{ marginTop: 10 }}>
                {item.scoped ? '读取旧账户副本' : '读取旧版数据'}（{legacyLine(item)}）
              </Button>
            ))}
          </>
        ) : (
          <p>这台设备上没有找到旧版留下的记录。如果你有旧版导出的备份文件，用下面的按钮导入；旧数据在账户里的话，登录后会自动读取。</p>
        )}
      </section>

      <Section title="选择文件" footer="旧版按「每侧挂片」记的动作，要靠它才能换算成总重量；不知道就留空，这些记录会留在未迁移清单里。">
        <Row icon="folder" iconTint="var(--blue)" title="旧版备份文件" value={backupName || null} subtitle={backupError || undefined}
          accessory="chevron" onClick={() => backupRef.current?.click()} />
        <Row icon="heart" iconTint="var(--red)" title="健康导出文件（可选）" value={healthName || null} subtitle={healthError || undefined}
          accessory="chevron" onClick={() => healthRef.current?.click()} />
        {profiles.length > 1 && (
          <SelectRow icon="person" iconTint="var(--teal)" title="训练人" value={profileId || profiles[0].id}
            options={profiles.map(p => ({ value: p.id, label: p.name || p.id }))}
            onChange={v => { setProfileId(v); setDone(null) }} />
        )}
        <label className="lrow">
          <span className="lrow-m"><span className="lrow-t">杠铃重量（kg）</span></span>
          <span className="measure-input" style={{ width: 120 }}><TextField className="num" type="number" inputMode="decimal" min="0" step="0.5" value={bar} onChange={e => setBar(e.target.value)} /></span>
        </label>
        <input ref={backupRef} type="file" accept=".json,application/json" hidden onChange={e => {
          readJson(e.target.files?.[0], (v, name) => { setBackup(v); setBackupName(name); setBackupError(''); setProfileId(''); setDone(null) }, name => { setBackup(null); setBackupName(name); setBackupError('这个文件不是 JSON。') })
          e.target.value = ''
        }} />
        <input ref={healthRef} type="file" accept=".json,application/json" hidden onChange={e => {
          readJson(e.target.files?.[0], (v, name) => { setHealth(v); setHealthName(name); setHealthError(''); setDone(null) }, name => { setHealth(null); setHealthName(name); setHealthError('这个文件不是 JSON。') })
          e.target.value = ''
        }} />
      </Section>

      {preview && !preview.ok && (
        <section className="card" aria-label="预览">
          <p className="small err" role="alert">{preview.error}</p>
        </section>
      )}

      {report && (
        <section className="card" aria-label="预览">
          <h2>预览</h2>
          <p>
            训练人「{report.profile.name || report.profile.id}」：已迁移 {report.migrated.workouts} 次训练 · {report.migrated.entries} 个动作条目 · {report.migrated.sets} 组 · {report.migrated.weighIns} 条体重 · {report.migrated.measurements} 天身体指标 · {report.migrated.plan.routines} 个计划（{report.migrated.plan.moves} 个动作）
          </p>
          <p className="small dim">
            未迁移：{report.pending.length} 组训练 · 读不了的身体指标 {report.metricPending.length} 行 · 计划动作 {report.planPending.length} 个 · 计划版本历史 {report.notMigrated.planVersions} 份 · 其它运动 / 活动 / 更正备份 {report.notMigrated.sports + report.notMigrated.activities + report.notMigrated.correctionBackups} 条
          </p>
          {report.health && (
            <p className="small dim">
              健康记录：{report.health.days} 天 · 已删除 {report.health.tombstones} 天 · 身体目标{report.health.goal ? '已迁' : '无'} · 读不了 {report.health.pending.length} 项 · 未迁餐食 {report.health.notMigrated.mealItems} 条
            </p>
          )}
          {report.conversions.length > 0 && <p className="small dim">计重方式不同的记录换算了 {report.conversions.length} 条。</p>}
          <p className="small dim">
            旧模板：{report.planTemplate.confirmed
              ? `已确认是「${TEMPLATE_NAME[report.planTemplate.key] || report.planTemplate.key}」（${TEMPLATE_SOURCE[report.planTemplate.source] || report.planTemplate.source}），按旧版规则还原：${trainDays.length ? `${trainDays.join('、')}有训练` : '没有固定训练'}${freeDays.length ? `；${freeDays.join('、')}自由安排` : ''}。`
              : '待确认：这个训练人用的是哪个旧模板认不出来（没有写明模板，名字也不是旧版认的搭子）。只迁显式保存过的计划日，模板排程没有补。'}
          </p>
          {plan && plan.week.length > 0 && <p className="small dim">每周安排：{plan.week.map(weekLine).join('；')}。</p>}
          {plan && plan.routines.filter(r => r.status === 'modified').map(r => (
            <p key={r.sourceId} className="small dim">「{r.name}」你已经改过：保留现有内容。{r.diff.map(diffText).join('；')}</p>
          ))}
          <Button variant="primary" onClick={apply} style={{ marginTop: 10 }}>导入到这台设备</Button>
          <p className="small dim" style={{ marginTop: 10 }}>没迁的记录不会写入；原始文件不会被修改。</p>
        </section>
      )}

      {done && (
        <section className="card" aria-label="导入结果">
          <h2>已导入</h2>
          <p role="status">{countsLine(done.counts) || '没有新增任何记录'}</p>
          {Object.values(done.skipped).some(n => n > 0) && (
            <p className="small dim">
              这台设备上已经有了、所以跳过：训练 {done.skipped.workouts} · 计划 {done.skipped.routines} · 体重 {done.skipped.bodyweight} · 身体指标 {done.skipped.measurements} · 健康记录 {done.skipped.healthDays} · 每周安排 {done.skipped.planDays} 天
            </p>
          )}
        </section>
      )}

      <Section title="这台设备上的导入记录" footer={(log.length ? '' : '还没有导入过。记录只留在这台设备上，不进同步数据。') + '撤销只删那次导入新增的记录。建议先在设置里导出一份当前数据的备份。'}>
        {log.map(entry => (
          <Row key={entry.id} title={`${when(entry.at)} · ${entry.file || '备份'}`}
            subtitle={`${entry.profileName || entry.profileId}：${countsLine(entry.counts || {}) || '没有新增'}`}>
            <Button variant="ghost" size="sm" onClick={() => undo(entry)}>撤销</Button>
          </Row>
        ))}
      </Section>
    </div>
  )
}
