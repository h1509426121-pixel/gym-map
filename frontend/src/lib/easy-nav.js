// Which paths are the first-level pages: 恢复 / 今日训练 / 周计划 / 数据 (lib/easy-pager.js's ribbon).
// App.jsx keeps them mounted beside each other and never animates them in; lib/page-motion.js
// asks the same question.
import { STATIONS } from './easy-pager.js'

/** 是不是一级页面的路径（四个站点）。 */
export const isStationPath = p => STATIONS.some(s => s.path === String(p || ''))
