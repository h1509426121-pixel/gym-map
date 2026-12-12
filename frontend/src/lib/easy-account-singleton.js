// 全应用共用的一份账户门面（视图与启动恢复都走它，避免两套会话状态）。
// 首次用到时才创建：导入这个模块本身不碰存储、不建客户端，测试与离线启动都不会因此报错。
import { useStore, freshState, restartedState } from '../store/useStore.js'
import { createEasyAccount } from './easy-account.js'

let instance = null

export function getEasyAccount() {
  if (!instance) instance = createEasyAccount({ store: useStore, freshState, restartedState })
  return instance
}
