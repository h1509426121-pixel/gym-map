// 整份换掉工作副本：账户登录 / 退出、切换本机档案都走这里。
//
// 用 store 自己的 update 走持久化；整份替换会让「被拿掉的记录」进回收站（lib/easy-recover.js），
// 那不是用户删的，所以换完立刻把回收站与冲突版本恢复成目标副本自己的内容。
//
// 调用方负责先把要离开的那份文档存到它自己的地方（账户副本 / 本机档案的键），这里只管换。

/** 底座保存工作副本的键（store/useStore.js 的 KEY）。 */
export const WORKING_KEY = 'gym_state_v1'

const clone = v => JSON.parse(JSON.stringify(v))

/** 只换内存里的工作副本（合并云端文档这类同一身份的整份替换）。 */
export function replaceDocument(store, next) {
  const target = clone(next)
  store.getState().update(S => {
    for (const k of Object.keys(S)) if (!(k in target)) delete S[k]
    Object.assign(S, target)
  }, false)
  store.getState().update(S => { S.trash = clone(target.trash ?? {}); S.conflicts = clone(target.conflicts ?? {}) }, false)
}

/**
 * 身份切换（账户登录 / 退出、本机档案切换）专用的整份替换。
 *
 * 底座的 persist 会把「另一个标签页写过的副本」合并进来（joinSaved）。切换身份时另一个标签页
 * 写的正是刚离开的那份文档——并进来就是 A 的数据进了 B。所以先把目标文档直接写进存储：
 * 之后底座读到的存储里已经是目标文档，合并进来也只是它自己。
 *
 * 返回直接写入是否成功（存储已满时为 false）；内存里的副本无论如何都会换成目标文档。
 */
export function switchDocument(store, next, storage) {
  let landed = true
  try { storage.setItem(WORKING_KEY, JSON.stringify(next)) } catch { landed = false }
  replaceDocument(store, next)
  return landed
}
