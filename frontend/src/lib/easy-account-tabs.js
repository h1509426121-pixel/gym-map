// 统一账户在其它标签页切换身份时的保护。
//
// 底座的跨标签页协议按 `gym_owner` 判断「这份副本是不是我的」；统一账户不走那套账户模型，
// 所以身份切换后，其它标签页会把新身份的文档当成自己的写回来合并（底座的监听器在收到新的
// 写入标记后合并并回写）：本机数据会被带进账户，账户数据会被带进本机。
//
// 这里在切换身份前发一个信号。其它标签页收到后先封住自己的写入（底座的监听器即使先跑到，
// 也写不回任何东西），再重新加载，以新身份重新读取文档。

export const DOC_EPOCH_KEY = 'easy_account_doc_epoch_v1'

/** 切换身份前发出信号。写不进去（存储已满或被禁用）就照常切换，只是别的标签页不会跟着重新加载。 */
export function announceIdentityChange(storage, now = Date.now()) {
  try {
    storage.setItem(DOC_EPOCH_KEY, `${now}:${Math.random().toString(36).slice(2)}`)
    return true
  } catch {
    return false
  }
}

/**
 * 其它标签页的守卫。`freeze` 封住本标签页的写入，`reload` 重新加载；两者都由调用方给。
 * 收到身份信号后一律返回 true（这个标签页正在离开）。
 */
export function createIdentityGuard({ freeze, reload } = {}) {
  let leaving = false
  return {
    get leaving() { return leaving },
    handle(event) {
      if (leaving) return true
      if (event?.key !== DOC_EPOCH_KEY || !event?.newValue) return false
      leaving = true
      freeze?.()
      reload?.()
      return true
    },
  }
}

/** 在 `target`（浏览器里是 window）上监听身份信号。返回取消监听的函数。 */
export function watchIdentityChanges(target, { freeze, reload } = {}) {
  if (typeof target?.addEventListener !== 'function') return () => {}
  const guard = createIdentityGuard({ freeze, reload })
  const onStorage = event => { guard.handle(event) }
  target.addEventListener('storage', onStorage)
  return () => target.removeEventListener('storage', onStorage)
}
