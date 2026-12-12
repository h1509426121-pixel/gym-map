// 迁移演练：造一份**合成**的旧版备份（覆盖全部计重方式、计时 / 单侧记录、身体指标、个性化计划
// 以及各种不能迁的情况），跑一遍迁移，核对不变量，并把报告写到系统临时目录。
// 演练只用合成数据，不接触任何真实备份或生产库。
//
//   node scripts/migrate/rehearse.mjs

import { writeFileSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { EXIDX } from '../../src/lib/exercises.js'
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
// 旧版一天的健康记录：values 是当天合计，meals 是逐餐记录，sleepDetails 是入睡 / 起床 / 夜间清醒。
const healthRow = (over = {}) => ({
  values: { energy: 2100, protein: 150, carb: 220, fat: 70, water: 0, sleep: 7.5, steps: 8200, trainingMinutes: 60, vegetables: 300, fruit: 150, fiber: 25, ...over },
  target: { energy: 2000 },
  meals: [{ id: 'm1', name: '鸡腿饭', meal: '午餐', unit: '100g', source: 'label', quantity: 300, base: { energy: 180, protein: 12, carb: 20, fat: 8 } }],
  nutritionRemainder: { energy: 100 }, nutritionOverride: {}, sleepDetails: { bed: '23:30', wake: '07:10', awake: 20 }, waterRevision: 3,
})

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
    weight: i % 4 === 3 ? null : 70 + i * 0.1,
    bodyFat: i === 11 ? 180 : 18,            // 最后一行体脂读不了，应进 metricPending
    skeletalMuscle: i % 2 === 0 ? 31.2 : null,
    chest: i % 3 === 0 ? 100 : null, waist: 80, hips: i % 3 === 1 ? 95 : null,
  })),
  plans: [
    {
      id: 'pd-1', profileId: 'p1', entryType: 'planDay', weekday: 1,
      dayPlan: {
        title: '上肢A', category: '胸', note: '', isFreeDay: false,
        moves: [
          { id: 'preset:barbell-bench-press', name: '平板杠铃卧推', target: '3 组 × 8–12 次', targetSets: 3, altId: 'preset:machine-chest-press', altName: '坐姿器械推胸' },
          { id: 'preset:plank', name: '平板支撑', target: '1 组 × 30–45 秒', targetSets: 1 },
          { id: 'preset:dumbbell-row', name: '单臂哑铃划船', target: '2 组 × 每侧 10 次', targetSets: 2 },
          { id: 'custom:home', name: '家里自建动作', target: '3 组 × 10 次', targetSets: 3 },
          { id: 'preset:dumbbell-curl', name: '哑铃弯举', target: '随便练练', targetSets: null },
        ],
      },
    },
    { id: 'pd-3', profileId: 'p1', entryType: 'planDay', weekday: 3, dayPlan: { title: '自由日', category: '休息', note: '', isFreeDay: true, moves: [] } },
    {
      id: 'pw-1', profileId: 'p1',
      days: {
        5: {
          title: '整周旧项', category: '背', note: '', isFreeDay: false,
          moves: [
            { id: 'preset:lat-pulldown', name: '高位下拉', target: '3 组 × 10–12 次' },
            { id: 'preset:dumbbell-row', name: '单臂哑铃划船', target: '2 组 × 10 次', targetSets: 2 },
          ],
        },
      },
    },
    { id: 'plan:p1:revision:2026-10-01', profileId: 'p1', entryType: 'planVersion', version: { from: '2026-10-01', days: {} } },
  ],
  sports: [{ id: 'sport-1' }], activities: [], correctionBackups: [],
  // 账户模式的健康记录（每项一条 { seq, payload: { profileId, part, day, value } }）。
  _manualHealth: {
    'manual:day:p1:2026-11-01': { seq: 1, payload: { profileId: 'p1', part: 'day', day: '2026-11-01', value: healthRow({ water: 1500 }) } },
    'manual:day:p1:2026-11-02': { seq: 1, payload: { profileId: 'p1', part: 'day', day: '2026-11-02', value: null } },
    'manual:day:p1:2026-11-03': { seq: 1, payload: { profileId: 'p1', part: 'day', day: '2026-11-03', value: healthRow({ sleep: 'abc' }) } },
    'manual:profile:p1': { seq: 2, payload: { profileId: 'p1', part: 'profile', value: { goal: 'cut', height: 178, birthYear: 1990, sex: 'm', activity: 1.45, offset: -300, fatPercent: 30, extraWater: 500, stepsGoal: 8000, adult: true } } },
    'manual:library:p1': { seq: 1, payload: { profileId: 'p1', part: 'library', value: [{ name: '牛奶' }, { name: '鸡蛋' }] } },
    'manual:day:p2:2026-11-01': { seq: 1, payload: { profileId: 'p2', part: 'day', day: '2026-11-01', value: healthRow({ water: 9999 }) } },
  },
}
// 本机模式的健康导出文件（本机模式的健康数据不在训练备份里）。
const healthExport = {
  version: 3, profileId: 'p1', profileName: '演练档案',
  profile: { goal: 'maintain', height: 180, adult: true },
  records: { '2026-11-01': healthRow({ water: 111 }), '2026-11-04': healthRow({ water: 500, steps: 8200 }) },
  library: [{ name: '燕麦' }],
}

const before = JSON.stringify(backup)
const beforeHealth = JSON.stringify(healthExport)
const { state, report } = migrateProfile(backup, { profileId: 'p1', barWeights: { '*': 20 }, now: 1, healthExport })

// 不变量
const problems = []
const sourceIds = new Set(backup.sets.map(s => s.id))
const written = state.workouts.flatMap(w => w.entries.flatMap(e => e.sets.map(s => s.sid)))
if (written.length !== report.migrated.sets) problems.push(`写出的组数 ${written.length} ≠ 报告 ${report.migrated.sets}`)
if (new Set(written).size !== written.length) problems.push('同一个 set id 被写了两次')
if (written.some(id => !sourceIds.has(id))) problems.push('写出了源数据里没有的 set id')
if (report.migrated.sets + report.pending.length !== report.source.sets) problems.push('已迁移 + 未迁移 ≠ 源数据')
if (report.pending.some(p => !sourceIds.has(p.id))) problems.push('未迁移清单里有源数据没有的 set id')
if (report.checksums.setIds !== checksum(written.slice().sort())) problems.push('setIds 校验值与实际写出的不一致')
if (report.checksums.pendingSetIds !== checksum(report.pending.map(p => p.id).sort())) problems.push('pending 校验值与清单不一致')
const sum = state.workouts.flatMap(w => w.entries.flatMap(e => e.sets)).reduce((t, s) => t + (s.r ?? 0) * s.w, 0)
if (Math.round(sum * 100) / 100 !== report.checksums.sumWR) problems.push('Σ(重量×次数) 与实际写出的不一致')
const bodyDays = new Set(backup.bodyStats.map(b => b.day))
if (state.measurements.length !== report.migrated.measurements) problems.push('测量记录数与报告不一致')
if (state.measurements.some(e => !bodyDays.has(e.d))) problems.push('测量记录里有源数据没有的日期')
if (report.metricPending.length !== report.notMigrated.bodyMetricRows) problems.push('读不了的身体指标条数与报告不一致')
const routineIds = new Set(state.routines.map(r => r.id))
if (state.routines.length !== report.migrated.plan.routines) problems.push('计划数与报告不一致')
if (state.routines.some(r => r.ex.some(e => !EXIDX[e.id]))) problems.push('计划里有动作库里没有的动作')
if (Object.keys(state.week).some(d => !/^[0-6]$/.test(d))) problems.push('week 的键不是 getDay() 索引')
if (Object.values(state.week).flat().some(id => !routineIds.has(id))) problems.push('week 指向了不存在的计划')
if (JSON.stringify(backup) !== before) problems.push('备份被改动了')
if (JSON.stringify(healthExport) !== beforeHealth) problems.push('健康导出文件被改动了')
if (report.complete !== false) problems.push('报告不应声称迁移已完成')

// 健康记录
const healthDays = Object.keys(state.healthDays).sort()
const healthSource = new Set([...Object.values(backup._manualHealth).map(r => r.payload?.day), ...Object.keys(healthExport.records)])
if (healthDays.some(d => !healthSource.has(d))) problems.push('健康记录里有源数据没有的日期')
if (healthDays.join() !== '2026-11-01,2026-11-02,2026-11-03,2026-11-04') problems.push(`健康记录的天数不对：${healthDays.join()}`)
if (state.healthDays['2026-11-02'].gone !== true) problems.push('旧版已删除的一天没有保持删除')
if (state.healthDays['2026-11-01'].water !== 1500) problems.push('同一天账户记录没有优先于导出文件')
if (JSON.stringify(state.healthDays).includes('9999')) problems.push('写进了别的档案的健康记录')
if (report.health.days + report.health.tombstones !== healthDays.length) problems.push('健康记录条数与报告不一致')
if (report.health.notMigrated.otherProfiles !== 1) problems.push('别的档案的健康记录条数与报告不一致')
if (state.healthGoal?.type !== 'cut') problems.push('身体目标没有取账户记录里的那个')
if (!report.health.pending.some(p => p.day === '2026-11-03' && p.field === 'sleep')) problems.push('读不了的健康数值没有进报告')

const dir = mkdtempSync(join(tmpdir(), 'easy-pro-migrate-'))
writeFileSync(join(dir, 'backup.json'), JSON.stringify(backup))
writeFileSync(join(dir, 'state.json'), JSON.stringify(state, null, 1))
writeFileSync(join(dir, 'report.json'), JSON.stringify(report, null, 1))

const byReason = {}
for (const p of report.pending) byReason[p.reason] = (byReason[p.reason] || 0) + 1
console.log(`演练档案：${report.source.sets} 组 → 已迁移 ${report.migrated.sets} 组 / ${report.migrated.workouts} 次训练，未迁移 ${report.pending.length} 组`)
console.log('未迁移原因：' + Object.entries(byReason).map(([k, v]) => `${k} ${v}`).join('，'))
console.log(`身体指标：${report.migrated.measurements} 天 / ${report.migrated.metricValues} 个读数；读不了 ${report.metricPending.length} 行`)
console.log(`计划：${report.migrated.plan.days} 个个性化日（自由日 ${report.migrated.plan.freeDays}）→ ${report.migrated.plan.routines} 个计划 / ${report.migrated.plan.moves} 个动作；未迁 ${report.planPending.length} 个动作（${report.planPending.map(p => p.reason).join('，')}）`)
console.log(`换算 ${report.conversions.length} 条，例：${report.conversions.slice(0, 2).map(c => `${c.id} ${c.from}→${c.to}（${c.detail}）`).join('；')}`)
console.log(`健康记录：${report.health.days} 天 · 已删除 ${report.health.tombstones} 天 · 身体目标${report.health.goal ? '已迁' : '无'} · 读不了 ${report.health.pending.length} 项 · 未迁餐食 ${report.health.notMigrated.mealItems} 条 / 食物库 ${report.health.notMigrated.library} 条`)
console.log(`校验值：setIds ${report.checksums.setIds} · Σ ${report.checksums.sumWR} · pending ${report.checksums.pendingSetIds}`)
console.log(`输出：${dir}`)
if (problems.length) { console.error('演练失败：\n' + problems.join('\n')); process.exit(1) }
console.log('演练通过：一条不少、一条没改，备份原样未动。')
