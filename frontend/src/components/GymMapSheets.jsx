import { useState } from 'react'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { exOr } from '../lib/exercises.js'
import { exerciseNameFor } from '../lib/i18n.js'
import { confirmSheet } from '../sheets.jsx'
import { openEasyExercisePicker } from './EasyExercisePicker.jsx'
import { activeMapIdOf } from '../lib/easy-venue-active.js'
import { Button, Row, SelectRow, Switch, TextField } from './ui.jsx'
import {
  mapById, withItemPatch, withoutItem, linkExercise, unlinkExercise, normalizeItem,
  KIND_LABEL, ITEM_KINDS, ITEM_LABEL_MAX, ITEM_CODE_MAX, ITEM_ZONE_MAX, ITEM_NOTE_MAX, MAP_NAME_MAX, MAX_EXIDS, cleanText,
} from '../lib/easy-gymmap.js'

// 场馆地图的弹层：器械编辑（地图编辑模式里点一台器械）、导入预览、场馆新建/改名，以及动作库
// 里「把一个动作关联到器材」的弹层。
//
// 所有写入都走 store 的 update，并在同一份地图上做纯函数修改（lib/easy-gymmap.js），所以器械 id
// 永远不变，撤销/同步也按整份地图处理。

const ui = () => useUI.getState()
/** 器械编辑：资料、是否可用、关联动作、删除。 */
export const gymItemSheet = ({ mapId, itemId }) =>
  ui().openSheet(close => <GymItem mapId={mapId} itemId={itemId} close={close} />)
export const gymImportSheet = ({ parsed, currentId = null, onDone }) =>
  ui().openSheet(close => <GymImport parsed={parsed} currentId={currentId} onDone={onDone} close={close} />)
export const gymVenueSheet = ({ mode = 'new', mapId = null, onDone }) =>
  ui().openSheet(close => <GymVenue mode={mode} mapId={mapId} onDone={onDone} close={close} />)
/** 动作库（管理入口）里：把这个动作关联到当前场馆的哪几台器材。 */
export const exerciseGearSheet = ({ exId }) =>
  ui().openSheet(close => <ExerciseGear exId={exId} close={close} />)

function ExerciseGear({ exId, close }) {
  const S = useStore(s => s.S)
  const update = useStore(s => s.update)
  const toast = useUI(s => s.toast)
  const mapId = activeMapIdOf(S)
  const map = mapId ? mapById(S, mapId) : null
  const items = Array.isArray(map?.items) ? map.items : []
  const ex = exOr(exId)
  // 整份地图按条目盖章同步（lib/sync-merge.js）：改了就盖上时间，另一台设备才知道这是新的。
  const write = fn => update(s => {
    const m = mapById(s, mapId)
    if (m) s.gymMaps = { ...(s.gymMaps || {}), [mapId]: { ...fn(m), _ts: Date.now() } }
  })
  const linkedTo = item => (item.exIds || []).includes(exId)
  const toggle = item => {
    if (linkedTo(item)) { write(m => unlinkExercise(m, item.id, exId)); return }
    if ((item.exIds || []).length >= MAX_EXIDS) { toast(`一台器材最多关联 ${MAX_EXIDS} 个动作`); return }
    write(m => linkExercise(m, item.id, exId))
  }
  return <>
    <h3>关联到器材</h3>
    <p className="small dim" style={{ marginTop: -8 }}>{exerciseNameFor(ex)}</p>
    {!map ? (
      <p className="small dim">还没有场馆地图。先到器械地图里导入或新建一个场馆，再把动作关联到器材。</p>
    ) : !items.length ? (
      <p className="small dim">「{map.name}」里还没有器材。</p>
    ) : (
      <div className="sect-b">
        {items.map(item => (
          <Row key={item.id} title={[item.code, item.label].filter(Boolean).join(' ')}
            subtitle={item.off ? '这台器械不可用：关联了也不会进可用清单' : undefined}>
            <Switch checked={linkedTo(item)} onChange={() => toggle(item)} aria-label={`把「${exerciseNameFor(ex)}」关联到 ${item.label}`} />
          </Row>
        ))}
      </div>
    )}
    <p className="small dim" style={{ margin: '12px 4px' }}>关联到已启用的器材后，这个动作才会出现在添加动作的可用清单里（当前场馆：{map ? map.name : '无'}）。</p>
    <Button variant="primary" onClick={close}>完成</Button>
  </>
}

function GymItem({ mapId, itemId, close }) {
  const S = useStore(s => s.S)
  const update = useStore(s => s.update)
  const toast = useUI(s => s.toast)
  const map = mapById(S, mapId)
  const item = map?.items?.find(i => i.id === itemId) || null
  const [label, setLabel] = useState(item?.label || '')
  const [code, setCode] = useState(item?.code || '')
  const [zone, setZone] = useState(item?.zone || '')
  const [kind, setKind] = useState(item?.kind || 'machine')
  const [note, setNote] = useState(item?.note || '')
  const [off, setOff] = useState(item?.off === true)

  if (!map || !item) return <><h3>器械不存在</h3><p className="small dim">这张地图里已经没有这台器械。</p></>

  const linked = (item.exIds || []).map(id => exOr(id)).filter(Boolean)
  const write = fn => update(s => { const m = mapById(s, mapId); if (m) s.gymMaps = { ...s.gymMaps, [mapId]: fn(m) } })
  const save = () => {
    const next = normalizeItem({
      ...item, label: cleanText(label, ITEM_LABEL_MAX), code: cleanText(code, ITEM_CODE_MAX),
      zone: cleanText(zone, ITEM_ZONE_MAX), kind, note: cleanText(note, ITEM_NOTE_MAX), off,
    })
    if (!next) { toast('名称不能为空'); return }
    write(m => withItemPatch(m, itemId, next))
    close()
  }
  const remove = () => confirmSheet({
    title: '删除这台器械？',
    message: '只从这张地图上移除，训练记录不受影响。',
    confirmText: '删除', danger: true,
    onConfirm: () => { write(m => withoutItem(m, itemId)); close() },
  })

  return <>
    <h3>编辑器械</h3>
    <div className="stack">
      <label className="measure-field"><span>名称</span>
        <span className="measure-input"><TextField className="num" value={label} maxLength={ITEM_LABEL_MAX} onChange={e => setLabel(e.target.value)} /></span>
      </label>
      <div className="measure-form">
        <label className="measure-field"><span>编号</span>
          <span className="measure-input"><TextField className="num" value={code} maxLength={ITEM_CODE_MAX} onChange={e => setCode(e.target.value)} /></span>
        </label>
        <label className="measure-field"><span>区域</span>
          <span className="measure-input"><TextField className="num" value={zone} maxLength={ITEM_ZONE_MAX} onChange={e => setZone(e.target.value)} /></span>
        </label>
      </div>
      <div className="sect-b">
        <SelectRow title="分类" value={kind} options={ITEM_KINDS.map(k => ({ value: k, label: KIND_LABEL[k] }))} onChange={setKind} />
        <Row title="不可用" subtitle="不可用时，地图上会给出替代动作"><Switch checked={off} onChange={setOff} /></Row>
      </div>
      <label className="measure-field"><span>备注</span>
        <span className="measure-input"><TextField className="num" value={note} maxLength={ITEM_NOTE_MAX} placeholder="例如：座椅 4 档、插销 7" onChange={e => setNote(e.target.value)} /></span>
      </label>
      <Button variant="primary" onClick={save}>保存</Button>
      <Button variant="tinted" onClick={close}>取消</Button>
    </div>
    <h3 style={{ marginTop: 18 }}>关联动作</h3>
    {linked.length ? <div className="sect-b">
      {linked.map(ex => (
        <Row key={ex.id} title={exerciseNameFor(ex)}>
          <Button variant="ghost" size="sm" onClick={() => write(m => unlinkExercise(m, itemId, ex.id))}>移除</Button>
        </Row>
      ))}
    </div> : <p className="small dim">还没有关联动作。关联后可以从地图直接开始训练。</p>}
    <div className="stack" style={{ marginTop: 12 }}>
      <Button variant="tinted" onClick={() => openEasyExercisePicker({ title: '关联动作', scope: 'library', onPick: ex => write(m => linkExercise(m, itemId, ex.id)) })}>添加关联动作</Button>
      <Button variant="danger" onClick={remove}>删除这台器械</Button>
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
    <p className="small dim" style={{ marginTop: -8 }}>
      {report.source === 'legacy' ? '旧版器械清单' : 'Easy Pro 地图文件'} · {report.items} 台器械
      {map.basemap.kind === 'svg' ? ' · SVG 底图' : map.basemap.kind === 'image' ? ' · 图片底图' : ' · 无底图'}
    </p>
    <label className="measure-field"><span>场馆名称</span>
      <span className="measure-input"><TextField className="num" value={name} maxLength={MAP_NAME_MAX} onChange={e => setName(e.target.value)} /></span>
    </label>
    {report.dropped.length > 0 && <p className="small dim" style={{ marginTop: 10 }}>有 {report.dropped.length} 条记录缺少编号或坐标，没有导入：{report.dropped.slice(0, 5).map(d => d.label || d.id).join('、')}{report.dropped.length > 5 ? '…' : ''}</p>}
    {report.unmapped.length > 0 && <p className="small dim" style={{ marginTop: 10 }}>{report.unmapped.length} 个旧动作在动作库里没有对应项，相关器械已导入但暂未关联动作：{report.unmapped.join('、')}</p>}
    {report.warnings.includes('basemap-rejected') && <p className="small dim" style={{ marginTop: 10 }}>底图未通过安全检查（不是有效的 SVG / 图片），已忽略；器械照常导入。</p>}
    <div className="stack" style={{ marginTop: 12 }}>
      <Button variant="primary" onClick={() => save(false)}>导入为新场馆</Button>
      {current && <Button variant="tinted" onClick={() => save(true)}>替换「{current.name}」</Button>}
      <Button variant="tinted" onClick={close}>取消</Button>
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
    <label className="measure-field"><span>场馆名称</span>
      <span className="measure-input"><TextField className="num" value={name} maxLength={MAP_NAME_MAX} placeholder="例如：二楼健身房" onChange={e => setName(e.target.value)} /></span>
    </label>
    {mode === 'new' && <p className="small dim" style={{ marginTop: 10 }}>新场馆是空白地图：可以在编辑模式里上传 SVG / 图片底图，再添加器械。</p>}
    <div className="stack" style={{ marginTop: 12 }}>
      <Button variant="primary" onClick={save}>保存</Button>
      <Button variant="tinted" onClick={close}>取消</Button>
    </div>
  </>
}
