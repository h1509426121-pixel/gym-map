// 统一账户 / 本机档案在其它标签页切换身份时的保护。
//
// 底座的跨标签页协议按 `gym_owner` 判断「这份副本是不是我的」；统一账户与本机档案都不走那套
// 账户模型，所以身份切换后，其它标签页会把新身份的文档当成自己的写回来合并（底座的监听器在
// 收到新的写入标记后合并并回写）：本机数据会被带进账户，A 的数据会被带进 B 的档案。
//
// 这里有两道闸：
//   · 事件：切换身份前发一个信号，其它标签页收到后先封住自己的写入，再重新加载；
//   · 同步：写之前直接读这个信号（store/useStore.js 的 persist）。storage 事件可能排在另一个
//     标签页自己的定时器后面——那时它已经把旧身份的文档写回去了，事件才到。

export const DOC_EPOCH_KEY = 'easy_account_doc_epoch_v1'

// 这个标签页自己的标记：自己宣告的信号不算「别人切换了身份」。
const TAB_ID = 'tab-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8)
// 每宣告一次加一：同一毫秒里的两次切换也必须是两个不同的值，别的标签页才看得出「又变了」。
let announced = 0

/** 切换身份前发出信号。写不进去（存储已满或被禁用）就照常切换，只是别的标签页不会跟着重新加载。 */
export function announceIdentityChange(storage, now = Date.now()) {
  try {
    storage.setItem(DOC_EPOCH_KEY, `${now}:${++announced}:${TAB_ID}`)
    return true
  } catch {
    return false
  }
}

/** 封住这个标签页的写入：底座的监听器或别的代码路径都写不回任何东西。 */
export function freezeWrites() {
  try { Storage.prototype.setItem = function () {}; Storage.prototype.removeItem = function () {} } catch { /* nothing to freeze */ }
}

/**
 * 另一个标签页宣告了身份切换吗？`seen` 是这个标签页上次读到的值（没有读到过传 null）。
 * 返回新的信号值；没有变化、读不到、或信号是自己宣告的，都返回 null。
 */
export function identityChangedElsewhere(storage, seen) {
  let cur = null
  try { cur = storage.getItem(DOC_EPOCH_KEY) } catch { return null }
  if (cur === seen) return null
  if (cur && cur.slice(cur.lastIndexOf(':') + 1) === TAB_ID) return null
  return cur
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
