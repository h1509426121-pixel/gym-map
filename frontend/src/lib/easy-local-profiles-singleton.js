// 全应用共用的一份本机档案门面（视图都走它，避免两套名单状态）。
// 首次用到时才创建：导入这个模块本身不碰存储。
import { useStore, restartedState } from '../store/useStore.js'
import { createLocalProfiles } from './easy-local-profiles.js'

let instance = null

export function getLocalProfiles() {
  if (!instance) instance = createLocalProfiles({ store: useStore, restartedState })
  return instance
}
