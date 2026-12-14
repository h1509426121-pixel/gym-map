// 把一个动作加进进行中的训练（底座唯一的那份 S.active）。今日训练、完整训练页与 NFC 贴纸共用这一份：
// 插在当前动作之后，落在当前动作所属的计划块里（有自己的进阶规则），自由训练则照上次做过的组数来。
// 返回插入的位置；没有会话时返回 -1。
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { freestyleConfig, pickedExerciseConfig, supersetUnits } from './history.js'
import { insertionIndexAfterCurrentUnit } from './supersetFlow.js'
import { buildSessionEntry, builtOutOfProgression } from './session-start.js'
import { joinSessionNoProg } from './session-noprog.js'
import { sessionHistory } from './backfill.js'

export function addExerciseToSession(id) {
  let added = -1
  useStore.getState().update(s => {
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
  if (added >= 0) useUI.getState().shiftRestOwner?.(added, 1)
  return added
}
