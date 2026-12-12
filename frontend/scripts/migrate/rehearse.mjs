// 迁移演练：造一份**合成**的旧版备份（覆盖全部计重方式与各种不能迁的情况），跑一遍迁移，
// 核对不变量，并把报告写到系统临时目录。演练只用合成数据，不接触任何真实备份或生产库。
//
//   node scripts/migrate/rehearse.mjs

import { writeFileSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { migrateProfile, checksum } from '../../src/lib/easy-migrate.js'

const MOVES = [
  { id: 'preset:barbell-bench-press', name: '平板杠铃卧推' },
  { id: 'preset:dumbbell-curl', name: '哑铃弯举' },
  { id: 'preset:pull-up', name: '引体向上' },
  { id: 'preset:smith-squat', name: '史密斯深蹲' },
  { id: 'preset:plank', name: '平板支撑', mode: 'body', timed: true },
  { id: 'preset:dumbbell-row', name: '单臂哑铃划船', perSide: true },
  { id: 'custom:home', name: '家里自建动作' },
]
const PLAN = [
  ['preset:barbell-bench-press', 'total', 60, 8],
  ['preset:dumbbell-curl', 'dumbbell', 12, 12],
  ['preset:pull-up', 'body', null, 8],
  ['preset:smith-squat', 'plates', 25, 5],
  ['preset:plank', 'body', null, 60],
  ['preset:dumbbell-row', 'dumbbell', 20, 10],
  ['custom:home', 'total', 30, 10],
]

const sets = []
let n = 0
for (let day = 1; day <= 12; day++) {
  const d = `2026-11-${String(day).padStart(2, '0')}`
  for (const [movementId, mode, weight, reps] of PLAN) {
    if ((day + movementId.length) % 3 === 0) continue
    n += 1
    sets.push({
      id: `set-${String(n).padStart(3, '0')}`, profileId: 'p1', day: d, movementId,
      equipmentId: `venue:gym1:${movementId}`, mode, weight, reps,
      setType: n % 5 === 0 ? 'warmup' : 'work', rir: n % 4 === 0 ? 2 : null,
      note: n % 7 === 0 ? '状态不错' : '', updatedAt: `u${n}`,
    })
  }
}
const backup = {
  _schemaVersion: 1,
  profiles: [{ id: 'p1', name: '演练档案' }],
  movements: MOVES,
  sets,
  bodyStats: Array.from({ length: 12 }, (_, i) => ({
    id: `body:p1:2026-11-${String(i + 1).padStart(2, '0')}`, profileId: 'p1', day: `2026-11-${String(i + 1).padStart(2, '0')}`,
    weight: i % 4 === 3 ? null : 70 + i * 0.1, bodyFat: 18, skeletalMuscle: null, chest: null, waist: 80, hips: null,
  })),
  plans: [{ id: 'plan-1' }], sports: [{ id: 'sport-1' }], activities: [], correctionBackups: [],
}

const before = JSON.stringify(backup)
const { state, report } = migrateProfile(backup, { profileId: 'p1', barWeights: { '*': 20 }, now: 1 })

// 不变量
const problems = []
const written = state.workouts.flatMap(w => w.entries.flatMap(e => e.sets.map(s => s.sid)))
if (written.length !== report.migrated.sets) problems.push(`写出的组数 ${written.length} ≠ 报告 ${report.migrated.sets}`)
if (new Set(written).size !== written.length) problems.push('同一个 set id 被写了两次')
if (report.migrated.sets + report.pending.length !== report.source.sets) problems.push('已迁移 + 未迁移 ≠ 源数据')
if (report.checksums.setIds !== checksum(written.slice().sort())) problems.push('setIds 校验值与实际写出的不一致')
if (report.checksums.pendingSetIds !== checksum(report.pending.map(p => p.id).sort())) problems.push('pending 校验值与清单不一致')
const sum = state.workouts.flatMap(w => w.entries.flatMap(e => e.sets)).reduce((t, s) => t + s.w * s.r, 0)
if (Math.round(sum * 100) / 100 !== report.checksums.sumWR) problems.push('Σ(重量×次数) 与实际写出的不一致')
if (JSON.stringify(backup) !== before) problems.push('备份被改动了')
if (report.complete !== false) problems.push('报告不应声称迁移已完成')

const dir = mkdtempSync(join(tmpdir(), 'easy-pro-migrate-'))
writeFileSync(join(dir, 'state.json'), JSON.stringify(state, null, 1))
writeFileSync(join(dir, 'report.json'), JSON.stringify(report, null, 1))

const byReason = {}
for (const p of report.pending) byReason[p.reason] = (byReason[p.reason] || 0) + 1
console.log(`演练档案：${report.source.sets} 组 → 已迁移 ${report.migrated.sets} 组 / ${report.migrated.workouts} 次训练，未迁移 ${report.pending.length} 组`)
console.log('未迁移原因：' + Object.entries(byReason).map(([k, v]) => `${k} ${v}`).join('，'))
console.log(`换算 ${report.conversions.length} 条，例：${report.conversions.slice(0, 2).map(c => `${c.id} ${c.from}→${c.to}（${c.detail}）`).join('；')}`)
console.log(`校验值：setIds ${report.checksums.setIds} · Σ ${report.checksums.sumWR} · pending ${report.checksums.pendingSetIds}`)
console.log(`输出：${dir}`)
if (problems.length) { console.error('演练失败：\n' + problems.join('\n')); process.exit(1) }
console.log('演练通过：一条不少、一条没改，备份原样未动。')
