import Icon from './Icon.jsx'
import { rowName, rowNameClass, rowSub } from '../lib/easy-exercise-list.js'

// 添加动作弹窗、器械地图与动作库共用的紧凑动作行。
//
// 只有两行字（中文名；主要肌群 · 器械）和右侧一个按钮：点整行就是主动作（添加 / 替换 / 打开），
// 不先弹配置；右侧按钮默认是信息（看动作详情），动作库把它换成「加入计划」（openIcon / openLabel）。
// 没有星标、没有中英双行、没有图形。

export default function EasyExerciseRow({ ex, onOpen, onAction, openIcon = 'info', openLabel = null, added = false, subExtra = null }) {
  const name = rowName(ex)
  return (
    <div className="ep-ex-row" data-id={ex.id} data-added={added || undefined}>
      <button type="button" className="ep-ex-main" onClick={() => onAction?.(ex)}>
        <span className={'ep-ex-name ' + rowNameClass(ex)}>{name}</span>
        <span className="ep-ex-sub">{[rowSub(ex), subExtra].filter(Boolean).join(' · ')}</span>
      </button>
      {onOpen && (
        <button type="button" className="iconbtn ep-icon-btn" aria-label={openLabel || `查看「${name}」的详情`} onClick={() => onOpen(ex)}>
          <Icon name={openIcon} />
        </button>
      )}
    </div>
  )
}
