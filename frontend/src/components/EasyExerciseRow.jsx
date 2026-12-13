import Icon from './Icon.jsx'
import EasyExerciseFigure from './EasyExerciseFigure.jsx'
import { useStore } from '../store/useStore.js'
import { rowName, rowNameClass, rowSub, gearLine } from '../lib/easy-exercise-list.js'

// 添加动作弹窗、器械地图与动作库共用的紧凑动作行。
//
// 左边是一张图形（人体轮廓点亮主要肌群，或器械图标），中间是中文名与第二行（主要肌群 · 器械 ·
// 这台器械在地图上的位置），右边只有一个操作；没有星标、没有中英双行。
// 点名称进已有的动作详情，点右侧按钮直接添加；已经在目标里的动作右侧变成对勾。

export default function EasyExerciseRow({ ex, actionIcon = 'plus', actionLabel, onOpen, onAction, added = false }) {
  const S = useStore(s => s.S)
  const name = rowName(ex)
  const gear = gearLine(S, ex.id)
  return (
    <div className="ep-ex-row" data-added={added || undefined}>
      <EasyExerciseFigure ex={ex} />
      <button type="button" className="ep-ex-main" onClick={() => onOpen?.(ex)}>
        <span className={'ep-ex-name ' + rowNameClass(ex)}>{name}</span>
        <span className="ep-ex-sub">{[rowSub(ex), gear].filter(Boolean).join(' · ')}</span>
      </button>
      <button type="button" className="iconbtn ep-icon-btn" aria-label={added ? `已添加「${name}」` : actionLabel || `添加「${name}」`}
        onClick={() => onAction?.(ex)}>
        <Icon name={added ? 'check' : actionIcon} />
      </button>
    </div>
  )
}
