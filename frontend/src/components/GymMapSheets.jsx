import { useMemo, useState } from 'react'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { exOr } from '../lib/exercises.js'
import { exerciseNamePlain } from '../lib/i18n.js'
import { suggestedSubstitutes, relatedSubstitutes } from '../lib/exercise-substitutes.js'
import { exerciseHistorySheet, confirmSheet } from '../sheets.jsx'
import { openEasyExercisePicker } from './EasyExercisePicker.jsx'
import { recordFromMap } from '../lib/easy-quick-record.js'
import { exercisesOfItem, relevantExercises } from '../lib/easy-exercise-links.js'
import { musclesOfItem, lastUseOfItem, planUseOfItem } from '../lib/easy-gymmap-surface.js'
import { todayISO } from '../lib/format.js'
import {
  mapById, withItemPatch, withoutItem, linkExercise, unlinkExercise, normalizeItem,
  KIND_LABEL, ITEM_KINDS, ITEM_LABEL_MAX, ITEM_CODE_MAX, ITEM_ZONE_MAX, ITEM_NOTE_MAX, MAP_NAME_MAX, cleanText,
} from '../lib/easy-gymmap.js'

// 场馆地图的弹层：器械详情（看关联动作、开始训练、标记不可用、编辑）、导入预览、场馆新建/改名。
//
// 所有写入都走 store 的 update，并在同一份地图上做纯函数修改（lib/easy-gymmap.js），所以器械 id
// 永远不变，撤销/同步也按整份地图处理。

const ui = () => useUI.getState()
export const gymItemSheet = ({ mapId, itemId, editing = false }) =>
  ui().openSheet(close => <GymItem mapId={mapId} itemId={itemId} editing={editing} close={close} />)
export const gymImportSheet = ({ parsed, currentId = null, onDone }) =>
  ui().openSheet(close => <GymImport parsed={parsed} currentId={currentId} onDone={onDone} close={close} />)
export const gymVenueSheet = ({ mode = 'new', mapId = null, onDone }) =>
  ui().openSheet(close => <GymVenue mode={mode} mapId={mapId} onDone={onDone} close={close} />)

const exName = id => exerciseNamePlain(exOr(id))
const cnDate = iso => { const d = new Date(iso + 'T12:00:00'); return `${d.getMonth() + 1}月${d.getDate()}日` }

function GymItem({ mapId, itemId, editing: startEditing, close }) {
  const S = useStore(s => s.S)
  const update = useStore(s => s.update)
  const toast = useUI(s => s.toast)
  const map = mapById(S, mapId)
  const item = map?.items?.find(i => i.id === itemId) || null
  const [editing, setEditing] = useState(startEditing)
  const [label, setLabel] = useState(item?.label || '')
  const [code, setCode] = useState(item?.code || '')
  const [zone, setZone] = useState(item?.zone || '')
  const [kind, setKind] = useState(item?.kind || 'machine')
  const [note, setNote] = useState(item?.note || '')

  // 替代动作只在 Easy Pro 的动作清单里找（地图关联、练过、计划里与自己建的），不翻底座那五千多个。
  const all = useMemo(() => relevantExercises(S), [S])
  const linked = useMemo(() => exercisesOfItem(item), [item])
  const today = todayISO()
  // 这台器械练什么、上次怎么练的、接下来几天用不用得上：都从已有数据读，读不到就不写。
  const muscles = useMemo(() => musclesOfItem(item), [item])
  const lastUse = useMemo(() => (item ? lastUseOfItem(S, item, { today }) : null), [S, item, today])
  const planUse = useMemo(() => (item ? planUseOfItem(S, item, { today }) : { known: false }), [S, item, today])
  // 器械不可用时的替代动作：先用同族动作，没有再用同类型同肌群的近似动作。
  const substitutes = useMemo(() => {
    if (!item?.off) return []
    const seen = new Set(item.exIds || [])
    const out = []
    for (const ex of linked) {
      for (const cand of [...suggestedSubstitutes(all, ex), ...relatedSubstitutes(all, ex)]) {
        if (!cand || seen.has(cand.id)) continue
        seen.add(cand.id)
        out.push({ forId: ex.id, ex: cand })
      }
    }
    return out.slice(0, 6)
  }, [all, item, linked])

  if (!map || !item) return <><h3>器械不存在</h3><p className="ep-note">这张地图里已经没有这台器械。</p></>

  const patch = p => update(s => { const m = mapById(s, mapId); if (m) s.gymMaps = { ...s.gymMaps, [mapId]: withItemPatch(m, itemId, p) } })
  // 从器械开始训练：已经在练就加进那一堂，没有才按今天开一堂（lib/easy-quick-record.js）。
  const start = ids => recordFromMap(ids, item.label, close)
  const saveFields = () => {
    const next = normalizeItem({ ...item, label: cleanText(label, ITEM_LABEL_MAX), code: cleanText(code, ITEM_CODE_MAX), zone: cleanText(zone, ITEM_ZONE_MAX), kind, note: cleanText(note, ITEM_NOTE_MAX) })
    if (!next) { toast('名称不能为空'); return }
    update(s => { const m = mapById(s, mapId); if (m) s.gymMaps = { ...s.gymMaps, [mapId]: withItemPatch(m, itemId, next) } })
    setEditing(false)
  }
  const remove = () => confirmSheet({
    title: '删除这台器械？',
    message: '只从这张地图上移除，训练记录不受影响。',
    confirmText: '删除', danger: true,
    onConfirm: () => { update(s => { const m = mapById(s, mapId); if (m) s.gymMaps = { ...s.gymMaps, [mapId]: withoutItem(m, itemId) } }); close() },
  })

  if (editing) return <>
    <h3>编辑器械</h3>
    <label className="ep-field"><span>名称</span><input className="ep-input" value={label} maxLength={ITEM_LABEL_MAX} onChange={e => setLabel(e.target.value)} /></label>
    <div className="ep-field-row">
      <label className="ep-field"><span>编号</span><input className="ep-input" value={code} maxLength={ITEM_CODE_MAX} onChange={e => setCode(e.target.value)} /></label>
      <label className="ep-field"><span>区域</span><input className="ep-input" value={zone} maxLength={ITEM_ZONE_MAX} onChange={e => setZone(e.target.value)} /></label>
    </div>
    <label className="ep-field"><span>分类</span>
      <select className="ep-input" value={kind} onChange={e => setKind(e.target.value)}>
        {ITEM_KINDS.map(k => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
      </select>
    </label>
    <label className="ep-field"><span>备注</span><input className="ep-input" value={note} maxLength={ITEM_NOTE_MAX} placeholder="例如：座椅 4 档、插销 7" onChange={e => setNote(e.target.value)} /></label>
    <div className="ep-actions">
      <button type="button" className="ep-btn ep-btn-primary" onClick={saveFields}>保存</button>
      <button type="button" className="ep-btn" onClick={() => setEditing(false)}>取消</button>
    </div>
    <h3 style={{ marginTop: 18 }}>关联动作</h3>
    {linked.length ? <ul className="ep-list-reset">
      {linked.map(ex => (
        <li key={ex.id}>
          <div className="ep-row ep-row-static">
            <span className="ep-row-label">{exerciseNamePlain(ex)}</span>
            <button type="button" className="ep-link" onClick={() => { update(s => { const m = mapById(s, mapId); if (m) s.gymMaps = { ...s.gymMaps, [mapId]: unlinkExercise(m, itemId, ex.id) } }) }}>移除</button>
          </div>
        </li>
      ))}
    </ul> : <p className="ep-note">还没有关联动作。关联后可以从地图直接开始训练。</p>}
    <button type="button" className="ep-btn" onClick={() => openEasyExercisePicker({
      title: '关联动作',
      actionLabel: '关联',
      onPick: ex => {
        update(s => { const m = mapById(s, mapId); if (m) s.gymMaps = { ...s.gymMaps, [mapId]: linkExercise(m, itemId, ex.id) } })
        return true
      },
    })}>添加关联动作</button>
    <button type="button" className="ep-btn ep-btn-danger" onClick={remove}>删除这台器械</button>
  </>

  return <>
    <h3>{item.code ? `${item.code} · ` : ''}{item.label}</h3>
    <p className="ep-note" style={{ marginTop: -8 }}>
      {[item.zone ? `${item.zone} 区` : '', KIND_LABEL[item.kind] || '', item.off ? '不可用' : ''].filter(Boolean).join(' · ')}
    </p>
    {item.note && <p className="ep-note">{item.note}</p>}

    {muscles.length > 0 && <p className="ep-note">主要训练：{muscles.map(m => m.name).join('、')}</p>}
    {lastUse && (
      <p className="ep-note">
        上次使用：{exName(lastUse.exId)} · {lastUse.w != null ? `${lastUse.w} ${S.unit === 'lb' ? 'lb' : 'kg'} × ${lastUse.r}` : '练过'} · {cnDate(lastUse.d)}
        <button type="button" className="ep-link" onClick={() => exerciseHistorySheet(lastUse.exId)}>看记录</button>
      </p>
    )}
    {planUse.known && (
      <p className="ep-note">
        {planUse.used
          ? `未来 7 天的计划里用到：${planUse.days.map(d => (d === today ? '今天' : cnDate(d))).join('、')}`
          : '未来 7 天的计划里没有这台器械上的动作。'}
      </p>
    )}

    <h3 style={{ marginTop: 14 }}>关联动作</h3>
    {linked.length ? <>
      <ul className="ep-list-reset">
        {linked.map(ex => (
          <li key={ex.id}>
            <div className="ep-row ep-row-static">
              <span className="ep-row-label">{exerciseNamePlain(ex)}</span>
              <span className="ep-row-actions-inline">
                <button type="button" className="ep-link" onClick={() => exerciseHistorySheet(ex.id)}>记录</button>
                {/* 器械不可用时，这台器械上的动作只给看记录；要练就点下面的替代动作。 */}
                {!item.off && <button type="button" className="ep-link" onClick={() => start([ex.id])}>开始</button>}
              </span>
            </div>
          </li>
        ))}
      </ul>
      {!item.off && <button type="button" className="ep-btn ep-btn-primary" onClick={() => start(linked.map(e => e.id))}>开始训练（{linked.length} 个动作）</button>}
    </> : <p className="ep-note">还没有关联动作。点「编辑」可以把这台器械和动作连起来。</p>}

    {item.off && <>
      <h3 style={{ marginTop: 14 }}>这台器械不可用，替代动作</h3>
      {substitutes.length ? <ul className="ep-list-reset">
        {substitutes.map(({ forId, ex }) => (
          <li key={forId + ':' + ex.id}>
            <div className="ep-row ep-row-static">
              <span className="ep-row-label ep-stack">
                {exerciseNamePlain(ex)}
                <span className="ep-row-sub">替代：{exName(forId)}</span>
              </span>
              <button type="button" className="ep-link" onClick={() => start([ex.id])}>开始</button>
            </div>
          </li>
        ))}
      </ul> : <p className="ep-note">动作库里没有找到同类的替代动作，可以在动作库中手动挑选。</p>}
    </>}

    <div className="ep-actions" style={{ marginTop: 14 }}>
      <button type="button" className="ep-btn" onClick={() => patch({ off: !item.off })}>{item.off ? '恢复为可用' : '标记为不可用'}</button>
      <button type="button" className="ep-btn" onClick={() => setEditing(true)}>编辑</button>
    </div>
  </>
}

function GymImport({ parsed, currentId, onDone, close }) {
  const update = useStore(s => s.update)
  const toast = useUI(s => s.toast)
  const S = useStore(s => s.S)
  const { map, report } = parsed
  const current = mapById(S, currentId)
  const [name, setName] = useState(map.name)
  const save = replace => {
    const id = replace && currentId ? currentId : `map-${Date.now().toString(36)}`
    update(s => {
      const next = { ...(s.gymMaps || {}) }
      next[id] = { ...map, name: cleanText(name, MAP_NAME_MAX) || map.name, _ts: Date.now() }
      s.gymMaps = next
    })
    close()
    onDone?.(id)
    toast(replace ? '已替换当前场馆' : '已导入为新场馆')
  }
  return <>
    <h3>导入场馆地图</h3>
    <p className="ep-note" style={{ marginTop: -8 }}>
      {report.source === 'legacy' ? '旧版器械清单' : 'Easy Pro 地图文件'} · {report.items} 台器械
      {map.basemap.kind === 'svg' ? ' · SVG 底图' : map.basemap.kind === 'image' ? ' · 图片底图' : ' · 无底图'}
    </p>
    <label className="ep-field"><span>场馆名称</span><input className="ep-input" value={name} maxLength={MAP_NAME_MAX} onChange={e => setName(e.target.value)} /></label>
    {report.dropped.length > 0 && <p className="ep-note">有 {report.dropped.length} 条记录缺少编号或坐标，没有导入：{report.dropped.slice(0, 5).map(d => d.label || d.id).join('、')}{report.dropped.length > 5 ? '…' : ''}</p>}
    {report.unmapped.length > 0 && <p className="ep-note">{report.unmapped.length} 个旧动作在动作库里没有对应项，相关器械已导入但暂未关联动作：{report.unmapped.join('、')}</p>}
    {report.warnings.includes('basemap-rejected') && <p className="ep-note">底图未通过安全检查（不是有效的 SVG / 图片），已忽略；器械照常导入。</p>}
    <div className="ep-actions">
      <button type="button" className="ep-btn ep-btn-primary" onClick={() => save(false)}>导入为新场馆</button>
      {current && <button type="button" className="ep-btn" onClick={() => save(true)}>替换「{current.name}」</button>}
      <button type="button" className="ep-btn" onClick={close}>取消</button>
    </div>
  </>
}

function GymVenue({ mode, mapId, onDone, close }) {
  const S = useStore(s => s.S)
  const update = useStore(s => s.update)
  const toast = useUI(s => s.toast)
  const current = mapById(S, mapId)
  const [name, setName] = useState(mode === 'rename' ? current?.name || '' : '')
  const save = () => {
    const n = cleanText(name, MAP_NAME_MAX)
    if (!n) { toast('请输入场馆名称'); return }
    if (mode === 'rename' && mapId) {
      update(s => { const m = mapById(s, mapId); if (m) s.gymMaps = { ...s.gymMaps, [mapId]: { ...m, name: n, _ts: Date.now() } } })
      close(); onDone?.(mapId); return
    }
    const id = `map-${Date.now().toString(36)}`
    update(s => { s.gymMaps = { ...(s.gymMaps || {}), [id]: { v: 1, name: n, basemap: { kind: 'none', w: 1000, h: 1400 }, items: [], _ts: Date.now() } } })
    close(); onDone?.(id)
  }
  return <>
    <h3>{mode === 'rename' ? '场馆改名' : '新建场馆'}</h3>
    <label className="ep-field"><span>场馆名称</span><input className="ep-input" value={name} maxLength={MAP_NAME_MAX} placeholder="例如：二楼健身房" onChange={e => setName(e.target.value)} /></label>
    {mode === 'new' && <p className="ep-note">新场馆是空白地图：可以在编辑模式里上传 SVG / 图片底图，再添加器械。</p>}
    <div className="ep-actions">
      <button type="button" className="ep-btn ep-btn-primary" onClick={save}>保存</button>
      <button type="button" className="ep-btn" onClick={close}>取消</button>
    </div>
  </>
}
