import { useState } from 'react'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { todayISO } from '../lib/format.js'
import { BODY_LOG_FIELDS, bodyLogUnit, bodyLogValues, parseBodyLog, saveBodyLog } from '../lib/easy-body-log.js'

// 记录身体数据 —— 数据首页「身体数据」与身体数据详情页共用的表单。
//
// 打开这里就是最常记的那几项：体重、体脂率、骨骼肌量、肌肉量、脂肪量。围度测量在「测量历史与全部指标」里。
// 已经有读数的那一天会预填；只保存填了的项，没填的保持原样（不补零、不覆盖）。

const toTexts = values => Object.fromEntries(BODY_LOG_FIELDS.map(f => [f.key, values[f.key] == null ? '' : String(values[f.key])]))

export default function EasyBodyLogSheet({ date: startDate = null, close }) {
  const S = useStore(s => s.S)
  const update = useStore(s => s.update)
  const toast = useUI(s => s.toast)
  const today = todayISO()
  const [date, setDate] = useState(startDate || today)
  const [texts, setTexts] = useState(() => toTexts(bodyLogValues(S, startDate || today)))

  const changeDate = next => {
    setDate(next)
    setTexts(toTexts(bodyLogValues(useStore.getState().S, next)))
  }
  const save = () => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > today) { toast('请选择今天或更早的日期'); return }
    const parsed = parseBodyLog(texts)
    if (parsed.error) { toast(parsed.error); return }
    let written = 0
    update(s => { written = saveBodyLog(s, date, parsed.values) })
    if (!written) { toast('没有可保存的内容'); return }
    close()
    toast('身体数据已记录')
  }

  return (
    <div className="ep-body-log">
      <h3 className="ep-panel-title">记录身体数据</h3>
      <label className="ep-field">
        <span>日期</span>
        <input className="ep-input" type="date" value={date} max={today} aria-label="日期" onChange={e => changeDate(e.target.value)} />
      </label>
      {BODY_LOG_FIELDS.map(f => (
        <label className="ep-field ep-body-field" key={f.key}>
          <span>{f.label}</span>
          <span className="ep-body-input">
            <input className="ep-input" type="text" inputMode="decimal" value={texts[f.key]} placeholder="未记录"
              aria-label={f.label} onChange={e => setTexts(t => ({ ...t, [f.key]: e.target.value }))} />
            <i>{bodyLogUnit(S, f)}</i>
          </span>
        </label>
      ))}
      <p className="ep-note">只保存填了的项，没填的保持原样。</p>
      <div className="ep-actions">
        <button type="button" className="ep-btn ep-btn-primary" onClick={save}>保存</button>
        <button type="button" className="ep-btn" onClick={close}>取消</button>
      </div>
    </div>
  )
}

/** 打开「记录身体数据」表单；`date` 不给就是今天。 */
export function openEasyBodyLog(date = null) {
  return useUI.getState().openSheet(close => <EasyBodyLogSheet date={date} close={close} />)
}
