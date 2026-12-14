// 单周计划（只属于某几天的安排）—— 读文件、转成并入用的形状、按训练人自己的叫法显示动作。
//
// 和普通计划文件（opengym_plan）的区别：它**不改每周循环模板**，只给文件里写明的日期安排训练
// （S.dayPlan），所以「这一周这样练、下一周照旧」。已经有的模板按来源 ID 复用，不重复新建；
// 目标日期已有别的安排或明确休息的，逐日确认（保留现有安排 / 仅替换这一天）。
// 写入走 lib/easy-migrate-import.js 的同一套并入规则：只增不删，不碰训练历史。
//
// 文件（easy_pro_dated_plan: 1）：
//   { easy_pro_dated_plan: 1, name, unit: 'kg',
//     routines: [{ id, name, ex: [{ id, sets, reps, repsMin, mode, point?, shown? }] }],
//     days: [{ date: 'YYYY-MM-DD', routines: [来源 id] } | { date, free: true }] }
// `point` 是在哪台器械上做（场馆器械 id）；`shown` 是训练人自己给这个动作的叫法。

import { EXIDX, canonicalExId } from './exercises.js'
import { normalizeAliases } from './exercise-aliases.js'

const isMap = v => !!v && typeof v === 'object' && !Array.isArray(v)
const list = v => (Array.isArray(v) ? v : [])
const isDay = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)
const notPlan = () => Object.assign(new Error('这不是单周计划文件'), { code: 'not-plan' })

// 一条动作处方只认这些字段：文件是外面来的，别的不往状态里写。
const EX_FIELDS = ['sets', 'reps', 'repsMin', 'sec', 'm', 'min', 'speed', 'mode', 'weight', 'side', 'bodyweight', 'dbLoad', 'point', 'subs', 'note', 'warmupSets', 'restSec']
const cleanEx = e => {
  const out = { id: canonicalExId(String(e.id ?? '')) }
  for (const k of EX_FIELDS) if (e[k] != null) out[k] = e[k]
  if (typeof e.shown === 'string' && e.shown.trim()) out.shown = e.shown.trim()
  return out
}

export const isDatedPlan = raw => isMap(raw) && raw.easy_pro_dated_plan === 1 && Array.isArray(raw.routines) && Array.isArray(raw.days)

/** 读一份单周计划文件。读不了就抛出带 code 的错误；动作库里没有的动作列在 dropped 里，不写进计划。 */
export function parseDatedPlan(input) {
  let raw = input
  if (typeof raw === 'string') { try { raw = JSON.parse(raw) } catch { throw notPlan() } }
  if (!isDatedPlan(raw)) throw notPlan()
  const dropped = []
  const routines = raw.routines.filter(isMap).map(r => ({
    id: String(r.id ?? ''),
    name: String(r.name ?? '').trim() || '计划',
    ex: list(r.ex).filter(isMap).map(cleanEx).filter(e => {
      if (!e.id || !EXIDX[e.id]) { dropped.push({ id: e.id || null, name: typeof e.shown === 'string' ? e.shown : '', routine: String(r.name ?? '') }); return false }
      return true
    }),
  })).filter(r => r.id)
  const known = new Set(routines.map(r => r.id))
  const days = raw.days.filter(isMap).filter(d => isDay(d.date)).map(d => {
    if (d.free === true) return { date: d.date, free: true, routines: [] }
    const ids = list(d.routines).map(String).filter(id => known.has(id))
    for (const id of list(d.routines).map(String)) if (!known.has(id)) dropped.push({ id, name: '', routine: '', date: d.date })
    return { date: d.date, free: false, routines: ids }
  })
  if (!routines.length || !days.length) throw notPlan()
  return { name: String(raw.name ?? '').trim(), unit: raw.unit === 'lb' ? 'lb' : 'kg', routines, days, dropped }
}

/**
 * 文件 → 并入用的形状（lib/easy-migrate-import.js）：模板带来源 ID，日期安排挂在 dayPlan 上
 * （'free' = 这一天自由安排、无固定训练）。`shown` 单独拿出来，写入时再按训练人的选择处理。
 */
export function datedPlanState(file) {
  const dayPlan = {}
  for (const d of file.days) dayPlan[d.date] = d.free ? 'free' : d.routines
  const shown = {}
  for (const r of file.routines) for (const e of r.ex) if (e.shown) shown[e.id] = e.shown
  return {
    routines: file.routines.map(r => ({ id: r.id, name: r.name, ex: r.ex.map(({ shown: _shown, ...rest }) => rest) })),
    dayPlan,
    shown,
  }
}

/**
 * 按训练人自己的叫法显示这些动作（只影响显示，不改动作 id、记录与任何数据）。
 * 训练人已经给某个动作选过显示名的（exShownName 里有这一项）不动它。
 */
export function applyShownNames(s, shown) {
  const aliases = { ...(isMap(s.exAliases) ? s.exAliases : {}) }
  const picks = { ...(isMap(s.exShownName) ? s.exShownName : {}) }
  let touched = false
  for (const [id, name] of Object.entries(isMap(shown) ? shown : {})) {
    if (Object.hasOwn(picks, id)) continue
    const have = normalizeAliases(aliases[id])
    if (!have.some(a => a.toLocaleLowerCase() === name.toLocaleLowerCase())) aliases[id] = [...have, name]
    picks[id] = name
    touched = true
  }
  if (!touched) return false
  s.exAliases = aliases
  s.exShownName = picks
  return true
}
