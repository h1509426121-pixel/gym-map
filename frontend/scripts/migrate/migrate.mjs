// 旧版 Easy Pro 备份（schema 1）→ 第四代状态片段 + 迁移报告。
//
//   node scripts/migrate/migrate.mjs <backup.json> [--profile <id>] [--bar <kg>] [--health <health.json>] [--out <dir>]
//
// 只读输入、只写输出目录；不碰任何生产数据。报告里的 pending 是**没有写进新状态**的记录，
// 旧版数据仍是它们的唯一来源 —— 逐条确认后再补迁移，不要当成已经迁完。
// `--health` 是旧版本机模式导出的健康文件（本机模式的健康数据不在训练备份里）。

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { migrateProfile } from '../../src/lib/easy-migrate.js'

const args = process.argv.slice(2)
const file = args.find(a => !a.startsWith('--'))
const opt = name => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : null }
if (!file) {
  console.error('用法：node scripts/migrate/migrate.mjs <backup.json> [--profile <id>] [--bar <kg>] [--health <health.json>] [--out <dir>]')
  process.exit(2)
}

let backup
try { backup = JSON.parse(readFileSync(file, 'utf8')) } catch (e) { console.error('读不了这个文件：' + e.message); process.exit(2) }
let healthExport = null
if (opt('health')) {
  try { healthExport = JSON.parse(readFileSync(opt('health'), 'utf8')) } catch (e) { console.error('读不了健康导出文件：' + e.message); process.exit(2) }
}

const bar = opt('bar')
let result
try {
  result = migrateProfile(backup, {
    profileId: opt('profile'),
    barWeights: bar != null && Number(bar) >= 0 ? { '*': Number(bar) } : {},
    healthExport,
  })
} catch (e) {
  console.error('无法迁移：' + e.message)
  process.exit(1)
}

const out = opt('out') || 'migration-out'
mkdirSync(out, { recursive: true })
const safeId = String(result.report.profile.id).replace(/[^A-Za-z0-9_.-]/g, '_')
writeFileSync(join(out, `${safeId}.state.json`), JSON.stringify(result.state, null, 1))
writeFileSync(join(out, `${safeId}.report.json`), JSON.stringify(result.report, null, 1))

const r = result.report
console.log(`档案 ${r.profile.id}（${r.profile.name || '未命名'}）`)
console.log(`源数据：${r.source.sets} 组训练 · ${r.source.bodyStats} 条身体数据 · ${r.source.movements} 个动作`)
console.log(`已迁移：${r.migrated.workouts} 次训练 · ${r.migrated.entries} 个动作条目 · ${r.migrated.sets} 组 · ${r.migrated.weighIns} 条体重 · ${r.migrated.measurements} 天身体指标（${r.migrated.metricValues} 个读数）· ${r.migrated.plan.routines} 个计划（${r.migrated.plan.moves} 个动作）`)
console.log(`校验值：setIds ${r.checksums.setIds} · Σ(重量×次数) ${r.checksums.sumWR}`)
console.log(`未迁移：${r.pending.length} 组（${r.checksums.pendingSetIds}）· 换算 ${r.conversions.length} 条 · 未映射动作 ${r.unmappedMovements.length} 个`)
console.log(`未写进新状态：读不了的身体指标 ${r.notMigrated.bodyMetricRows} 行 · 计划动作 ${r.notMigrated.planMoves} 个 · 计划版本历史 ${r.notMigrated.planVersions} 份 · 其它运动 ${r.notMigrated.sports} · 活动 ${r.notMigrated.activities} · 更正备份 ${r.notMigrated.correctionBackups}`)
if (r.health) {
  console.log(`健康记录（${r.health.sources.join(' + ')}）：${r.health.days} 天 · 已删除 ${r.health.tombstones} 天 · 身体目标${r.health.goal ? '已迁' : '无'} · 读不了 ${r.health.pending.length} 项 · 未迁餐食 ${r.health.notMigrated.mealItems} 条 / 食物库 ${r.health.notMigrated.library} 条 / 别的档案 ${r.health.notMigrated.otherProfiles} 条`)
}
console.log(`complete=${r.complete}（本工具不声称迁移已完成）`)
console.log(`输出：${join(out, `${safeId}.state.json`)} · ${join(out, `${safeId}.report.json`)}`)
