// 训练首页上的直接记组：全部写同一份 S.active（底座唯一的进行中会话），不另起一套训练状态。
//
// 休息秒数、完成后要不要计时、单侧动作的换边暂停、动作自己的重量单位，都用训练页同一套纯函数
// （lib/supersetFlow.js、lib/pyramid.js、lib/ex-unit.js），所以在这里记一组和进训练页记一组结果一致；
// 保存走的也是训练页那条路（sheets.jsx finishWorkoutNow），不会出现第二条写历史的路径。

import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { useDuo } from '../store/useDuo.js'
import { beginWorkout, finishWorkoutNow, startBuiltSession } from '../sheets.jsx'
import { openEasyExercisePicker } from '../components/EasyExercisePicker.jsx'
import { nav } from './nav.js'
import { requestMapPick } from './easy-map-pick.js'
import { liveActive, todayIds } from './easy-today.js'
import { moveActiveWorkoutUnitTo } from './active-workout-order.js'
import {
  isWarmupRow, isSideSet, toggleSide, setSideField, markWarmupEdited, makeSideSet, WEIGHT_ORIGIN_MANUAL,
} from './workout-model.js'
import {
  supersetUnits, unitOf, setSpanAt, removeRowAt, insertWarmupRow, barFloor, modeOf, isPerSide, bestWeightForEntry,
  pickedExerciseConfig, freestyleConfig,
} from './history.js'
import {
  nextUnfinishedUnit, restSecFor, warmupRestSecFor, ownSetRest, sideRestFor, transitionRestFor, restKindAfter,
  insertionIndexAfterCurrentUnit,
} from './supersetFlow.js'
import { pyramidRestFor } from './pyramid.js'
import { defaultIncrement } from './exercises.js'
import { ownedWeightsFor } from './dumbbells.js'
import { exView, inEntryUnit } from './ex-unit.js'
import { beep, vibrate } from './sound.js'
import { exerciseNameText } from './format.js'
import { buildSessionEntry, builtOutOfProgression } from './session-start.js'
import { joinSessionNoProg } from './session-noprog.js'
import { sessionHistory } from './backfill.js'

const store = () => useStore.getState()
const ui = () => useUI.getState()

/**
 * 把一个动作加进进行中的这一堂，排在当前动作之后——和训练页自己的「添加」一样：它落在哪个计划块里
 * 就按那个计划的处方，自由训练则重复上次。返回新动作的位置；没有进行中的会话时返回 -1。
 */
export function addExerciseToSession(id) {
  let added = -1
  store().update(s => {
    const A = s.active
    if (!A || !Array.isArray(A.entries)) return
    const curEntry = A.entries[A.cur]
    const curRid = curEntry?.rid
    const routine = curRid ? (s.routines || []).find(r => r.id === curRid) : null
    const noProg = !!routine && builtOutOfProgression(curEntry, routine)
    const cfg = routine ? pickedExerciseConfig(id, undefined, s) : freestyleConfig(sessionHistory(s), { id, ...pickedExerciseConfig(id, undefined, s) })
    const built = buildSessionEntry(s, id, cfg, routine, curEntry)
    const at = insertionIndexAfterCurrentUnit(supersetUnits(A.entries), A.cur, A.entries.length)
    A.entries.splice(at, 0, joinSessionNoProg(A, { id, ...built, ...(curRid ? { rid: curRid, addedInSession: true } : {}), ...(noProg ? { noProg: true } : {}) }))
    A.cur = at
    added = at
  })
  if (added >= 0) ui().shiftRestOwner?.(added, 1)
  return added
}

/**
 * 开始今天这堂训练并留在训练首页：不跳进完整训练页，也不问体重（记录效率优先）。
 * 只要已经有会话就拒绝——包括正在编辑历史记录、补记过去的训练，绝不覆盖它。
 */
export function startToday(ids) {
  const S = store().S
  if (S.active) {
    if (!liveActive(S)) ui().toast('先保存或放弃正在编辑的这条训练记录')
    return false
  }
  beginWorkout([].concat(ids || []), null, { stay: true })
  return true
}

/** 勾 / 取消一组；单侧动作传 side（'L' | 'R'）。返回这一下之后这一组（或这一侧）是否已完成。 */
export function toggleRow(idx, i, side) {
  const S = store().S
  if (!liveActive(S) || !S.active.entries[idx]?.sets?.[i]) return false
  let checked = false
  store().update(s => {
    inEntryUnit(s, idx, e => {
      const row = e.sets[i]
      if (!row) return
      if (side && isSideSet(row)) { e.sets[i] = toggleSide(row, side); checked = e.sets[i].sides[side].done }
      else { row.done = !row.done; checked = row.done }
      const now = e.sets[i]
      // 什么时候做的，留给结束时间用（lib/finish-workout.js sessionEnd）。
      if (side ? now.sides?.[side]?.done : now.done) now.at = Date.now()
      if (now.done && now.planSec != null) delete now.planSec
      if (e.sets.every(x => x.done)) e.topW = bestWeightForEntry(e) || null
    })
  }, true)
  if (!checked) return false

  const fresh = store().S
  const entries = fresh.active?.entries
  if (!entries?.[idx]) return true
  const rows = entries[idx].sets
  const units = supersetUnits(entries)
  const unit = unitOf(units, idx)
  const unitDone = unit.every(u => entries[u].sets.every(x => x.done))
  const nextUnit = unitDone ? nextUnfinishedUnit(entries, units, idx) : null

  // 单侧动作：一侧做完另一侧还没做，是换边暂停；两边都做完才进入这一组的休息。
  if (side) {
    const row = rows[i]
    const other = side === 'L' ? 'R' : 'L'
    if (row?.sides?.[side]?.done && !row.sides[other]?.done) {
      const pause = sideRestFor(entries[idx].target, { timed: false, ownSec: ownSetRest(rows[setSpanAt(rows, i)[0]]) })
      if (pause > 0) ui().startRest(pause, idx, { kind: 'switch', forSet: i })
      return true
    }
    if (!row?.done) return true
  }

  beep(fresh.sound, 1040, 0.12)
  vibrate(30)
  // 这一组挣到的休息：这一组自己的 → 热身组更短的 → 动作/默认；动作做完进入下一个动作时可以是换动作的休息。
  const setRest = { idx, sec: pyramidRestFor(entries[idx].target, rows, i) }
  const restSec = restSecFor(entries, unit, fresh.restSec, setRest)
  const own = ownSetRest(rows[setSpanAt(rows, i)[0]])
  let restAfter = own ?? warmupRestSecFor(entries[idx], i, restSec, fresh.warmupRestSec)
  if (own == null && unitDone && nextUnit) {
    const into = transitionRestFor(entries, unit, fresh.nextRestSec)
    if (into !== null) restAfter = into
  }
  // 双人训练：记的是我这一组，搭子的休息与轮换由双人条接手。
  useDuo.getState().noteMySet({ exId: entries[idx].id, restSec: restAfter ?? 0 })
  ui().startRest(restAfter, idx, { forSet: i, rest: restKindAfter({ row: rows[i], unitDone, superset: unit.length > 1 }) })
  return true
}

/** 改一组的重量 / 次数 / 秒数 / 分钟；单侧动作传 side。数值按动作自己的单位写进去。 */
export function setRowField(idx, i, field, value, side) {
  const n = Number(value)
  if (!Number.isFinite(n) || n < 0) return false
  store().update(s => {
    inEntryUnit(s, idx, e => {
      const row = e.sets[i]
      if (!row) return
      if (side && isSideSet(row)) {
        let next = setSideField(row, side, field, n)
        // 手填的重量以后不被「改前面的组」带着走（和训练页一样）。
        if (field === 'w') next = setSideField(next, side, 'weightOrigin', WEIGHT_ORIGIN_MANUAL)
        e.sets[i] = markWarmupEdited(next, field)
        return
      }
      row[field] = n
      if (field === 'w') row.weightOrigin = WEIGHT_ORIGIN_MANUAL
      e.sets[i] = markWarmupEdited(row, field)
    })
  })
  return true
}

/** 加一组：照着上一组的数字来（和训练页的「加一组」同一套规则，单侧动作仍然加一对）。 */
export function addRow(idx) {
  store().update(s => {
    inEntryUnit(s, idx, e => {
      const l = e.sets[e.sets.length - 1]
      const cfg = { ...(e.target || {}), id: e.id }
      const m = modeOf(cfg)
      if (m === 'cardio') {
        e.sets.push({ min: l ? l.min : (e.target.min || 20), speed: l ? l.speed : (e.target.speed || 8), done: false })
      } else if (m === 'time') {
        const sec = l ? l.sec : (e.target.sec || 45)
        const w = l ? (l.w || 0) : (e.target.weight || 0)
        // 计时单侧动作一组是一对（左右各一次），不是落单的一行。
        if (isPerSide(cfg)) e.sets.push({ sec, w, done: false, side: 'L' }, { sec, w, done: false, side: 'R' })
        else e.sets.push({ sec, w, done: false })
      } else {
        const row = { w: l ? l.w : 0, r: l ? l.r : e.target.reps, done: false, ...(l && l.max ? { max: true } : {}) }
        e.sets.push(isPerSide(cfg)
          ? (l && isSideSet(l) ? makeSideSet({ w: l.sides.L.w, r: (l.sides.L.r || 0) * 2 }) : makeSideSet(row))
          : row)
      }
    })
  })
}

/** 删掉第 i 组（单侧计时的一对一起删），不会把动作删空。 */
export function removeRow(idx, i) {
  store().update(s => {
    inEntryUnit(s, idx, e => { e.sets = removeRowAt(e.sets, i) })
  })
}

/** 在这条动作前面加一组热身（和训练页的「加热身」同一套：按动作的重量梯度往上搭）。 */
export function addWarmup(idx) {
  store().update(s => {
    const stored = s.active?.entries?.[idx]
    if (!stored) return
    const V = exView(s, stored.id)
    inEntryUnit(s, idx, e => {
      const cfg = { ...(e.target || {}), id: e.id }
      const m = modeOf(cfg)
      const ramp = (m === 'reps' && ownedWeightsFor(V, cfg)) || defaultIncrement(e.id, V.unit)
      const at = e.sets.findIndex(x => !isWarmupRow(x))
      e.sets = insertWarmupRow(e.sets, m, cfg, ramp, barFloor(V, e.id))
      // 手加的热身是你的设置，下次「从上次开始」会带上它。
      const added = at === -1 ? e.sets.length - 1 : at
      e.sets[added] = markWarmupEdited(e.sets[added])
    })
  })
}

/** 今天这堂训练里已经有的动作 id（重复添加时用它说明，而不是悄悄加两遍）。 */
const sessionIds = () => new Set((liveActive(store().S)?.entries || []).map(e => e?.id).filter(Boolean))

/** 今天这堂相关的动作（正在练的 + 今天排的），给选择器首屏「计划里的动作」那一段用。 */
export function currentPlanIds() {
  const S = store().S
  const A = liveActive(S)
  const ids = new Set((A?.entries || []).map(e => e?.id).filter(Boolean))
  if (!A) {
    for (const rid of [].concat(todayIds(S) || [])) {
      const r = (S.routines || []).find(x => x.id === rid)
      for (const e of r?.ex || []) if (e?.id) ids.add(e.id)
    }
  }
  return [...ids]
}

/**
 * 把一个动作加进今天这堂训练；已经在里面就返回 false。
 * 会话只在真正添加时才建立：今天排的动作里已经有它，就只说一句，不建会话。
 */
function addToToday(exId) {
  const S = store().S
  if (!liveActive(S)) {
    if (new Set(currentPlanIds()).has(exId)) { ui().toast('这个动作已经在今天的训练里'); return false }
    if (!startToday(todayIds(S))) return false
  }
  if (sessionIds().has(exId)) { ui().toast('这个动作已经在今天的训练里'); return false }
  return addExerciseToSession(exId) >= 0
}

/** 从器械地图给今天这堂训练选动作：选完回到今日训练（地图本身不是必须步骤）。 */
export function openMapPickForToday() {
  requestMapPick({ title: '添加到今日训练', onPick: addToToday })
  ui().closeAll()
  nav('/gym-map?pick=1')
}

/** 临时加一个动作进当前训练（计划外的动作也记在今天这堂里，不动周计划）。打开选择器不建会话。 */
export function pickAndAddExercise() {
  openEasyExercisePicker({
    title: '添加动作',
    onMap: openMapPickForToday,
    onPick: ex => {
      const ok = addToToday(ex.id)
      if (ok) ui().toast(`已添加「${exerciseNameText(ex)}」`)
      return ok
    },
  })
}

/** 结束并保存：走训练页同一条保存路径（生成历史记录、PR），安静保存后留在训练首页。 */
export function finishAndSave() {
  if (!liveActive(store().S)) return false
  finishWorkoutNow({ quiet: true })
  return true
}

/**
 * 训练首页上的拖动排序：把第 fromIdx 个动作（超级组整组一起）挪到第 toIdx 个动作所在的位置。
 * 计时中的组按位置写，先等它结束。
 */
export function moveTodayEntry(fromIdx, toIdx) {
  const A = liveActive(store().S)
  if (!A) return false
  const units = supersetUnits(A.entries)
  const from = units.findIndex(u => u.includes(fromIdx))
  const to = units.findIndex(u => u.includes(toIdx))
  if (from < 0 || to < 0 || from === to) return false
  if (ui().work) return false
  ui().stopWork?.()
  let moved = null
  store().update(s => { moved = moveActiveWorkoutUnitTo(s.active, fromIdx, to) }, true)
  if (!moved) return false
  // 休息条指着动作下标：跟着挪（和完整训练页的拖动同一套）。
  const rest = ui().timer
  if (rest && rest.forIdx != null) {
    const forIdx = moved.indices.indexOf(rest.forIdx)
    if (forIdx >= 0) useUI.setState({ timer: { ...rest, forIdx } })
  }
  return true
}

/**
 * 从器械地图记录训练。关联的是「当前训练对象 + 今天这个日期 + 这几个动作」：
 * 已经在练就加进那一堂（不另开一堂，已经在里面的动作不重复加），没有在练才按今天开一堂，
 * 并且不问体重。记完落在训练首页，在那里直接记组。
 */
export function recordFromMap(ids, name, close) {
  const S = store().S
  const wanted = [].concat(ids || []).filter(Boolean)
  if (!wanted.length) return { into: 'none', added: 0 }
  const A = liveActive(S)
  if (A) {
    const have = new Set((A.entries || []).map(e => e?.id))
    let added = 0
    for (const id of wanted) {
      if (have.has(id)) continue
      if (addExerciseToSession(id) >= 0) { added++; have.add(id) }
    }
    ui().toast(added ? `已加入当前训练（${added} 个动作）` : '这些动作已经在当前训练里')
    if (close) close()
    nav('/training')
    return { into: 'active', added }
  }
  const cfgs = wanted.map(id => ({ id, ...pickedExerciseConfig(id, undefined, S) })).filter(c => c.id)
  if (!cfgs.length) return { into: 'none', added: 0 }
  startBuiltSession(cfgs, name, close, { ask: false, to: '/training' })
  return { into: 'new', added: cfgs.length }
}
