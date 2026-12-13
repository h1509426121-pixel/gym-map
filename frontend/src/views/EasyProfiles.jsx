import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { getEasyAccount } from '../lib/easy-account-singleton.js'
import { getLocalProfiles } from '../lib/easy-local-profiles-singleton.js'
import { MAX_NAME } from '../lib/easy-local-profiles.js'
import { useStore } from '../store/useStore.js'
import { MOBILE, shareExport } from '../lib/mobile.js'
import { todayISO } from '../lib/format.js'
import { confirmSheet } from '../sheets.jsx'

// 本机档案 —— 训练下的二级页：同一台设备上多个人轮流记录，各有各的训练记录、计划与身体数据。
//
// 切换档案就是整份换掉工作副本（lib/easy-local-profiles.js），所以这里不复制任何训练逻辑，
// 只管名单：切换、添加、改名、删除（可撤销一次）、导出与导入全部档案。
// 账户模式下没有这一页的动作：一个账户就是一个人。

const REASON = {
  'no-registry': '这台设备上还没有档案记录。',
  'account-mode': '已登录账户时不能切换本机档案，先退出登录。',
  'workout-running': '有训练正在进行，结束后再试。',
  'no-room': '这台设备的存储空间不够，这次没有保存成功。先导出备份，或删掉一些不用的数据再试。',
  'bad-name': `名字不能为空，最多 ${MAX_NAME} 个字。`,
  'duplicate-name': '已经有同名的档案了，换个名字。',
  'unknown-profile': '这个档案已经不在了。',
  'is-current': '正在使用的档案不能删除，先切换到别的档案。',
  'missing-doc': '有档案的数据读不出来（存储可能被清理过），所以没有继续。',
  'nothing-to-undo': '没有可以撤销的操作。',
  'bad-file': '这份文件不是 Easy Pro 的全部档案备份。',
}

const pad = n => String(n).padStart(2, '0')
/** 一个时刻：今天只写时间，更早的写日期加时间。 */
function when(at) {
  if (!at) return '还没有用过'
  const d = new Date(at)
  const time = `${pad(d.getHours())}:${pad(d.getMinutes())}`
  return d.toDateString() === new Date().toDateString() ? `今天 ${time}` : `${d.getMonth() + 1}月${d.getDate()}日 ${time}`
}

export default function EasyProfiles() {
  const nav = useNavigate()
  // 设置首页的「账户与个人资料」里也有这一页的入口：从那里进来，返回键回到设置。
  const from = useLocation().state?.from
  const backLabel = from === '/settings' ? '设置' : from === '/account' ? '账户' : null
  const profiles = getLocalProfiles()
  const fileRef = useRef(null)
  const S = useStore(s => s.S)
  const [st, setSt] = useState(() => profiles.status())
  const [name, setName] = useState('')
  const [editing, setEditing] = useState(null)
  const [msg, setMsg] = useState(null)

  const refresh = () => setSt(profiles.status())
  useEffect(() => { refresh() }, [S])

  const account = getEasyAccount().status()
  const say = (tone, text) => setMsg({ tone, text })
  const failed = r => say('error', REASON[r.reason] || '这次没有成功。')
  const run = fn => { const r = fn(); refresh(); if (r.ok) return r; failed(r); return null }

  const list = st.registry?.list || []
  const current = st.current

  const addProfile = e => {
    e.preventDefault()
    const r = run(() => profiles.create(name))
    if (!r) return
    setName('')
    say('ok', `已添加「${r.name}」，并切换过去了。`)
  }

  const switchTo = id => {
    const r = run(() => profiles.switchTo(id))
    if (r) say('ok', `已切换到「${r.name}」。`)
  }

  const saveName = e => {
    e.preventDefault()
    const r = run(() => profiles.rename(editing.id, editing.name))
    if (!r) return
    setEditing(null)
    say('ok', `已改名为「${r.name}」。`)
  }

  const remove = p => confirmSheet({
    title: `删除档案「${p.name}」？`,
    message: '这个档案的训练记录、计划和身体数据都会从这台设备上移除，删除后可以在这里撤销一次。想留着的话，先在下面导出全部档案。',
    confirmText: '删除',
    danger: true,
    onConfirm: () => { const r = run(() => profiles.remove(p.id)); if (r) say('ok', `已删除「${r.name}」。删错了可以在下面撤销。`) },
  })

  const undo = () => {
    const isImport = st.undo?.reason === 'import'
    const apply = () => {
      const r = run(() => profiles.undo())
      if (r) say('ok', isImport ? '已恢复成导入之前的档案。' : `已把「${r.names.join('、')}」放回来。`)
    }
    if (!isImport) { apply(); return }
    confirmSheet({
      title: '撤销导入？',
      message: '这台设备恢复成导入之前的档案；这次导入进来的档案会从这台设备上移除。',
      confirmText: '撤销导入',
      danger: true,
      onConfirm: apply,
    })
  }

  const exportAll = async () => {
    const r = profiles.exportAll()
    if (!r.ok) { failed(r); return }
    const json = JSON.stringify(r.file, null, 2)
    const file = `easy-pro-profiles-${todayISO()}.json`
    // WKWebView 不能下载 blob 链接——原生构建把文件交给分享面板。
    if (MOBILE) {
      try { await shareExport(json, file) } catch { return /* 分享面板被关掉了 */ }
    } else {
      const blob = new Blob([json], { type: 'application/json' })
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = file; a.click(); URL.revokeObjectURL(a.href)
    }
    say('ok', `已导出 ${r.file.profiles.length} 个档案。`)
  }

  const importAll = async ev => {
    const f = ev.target.files?.[0]
    ev.target.value = ''
    if (!f) return
    let parsed
    try { parsed = JSON.parse(await f.text()) } catch { say('error', REASON['bad-file']); return }
    const preview = profiles.previewImport(parsed)
    if (!preview.ok) { failed(preview); return }
    confirmSheet({
      title: '导入全部档案？',
      message: `这份文件里有 ${preview.count} 个档案：${preview.names.join('、')}。导入会替换这台设备上的全部本机档案${list.length ? `（现在有 ${list.length} 个）` : ''}，原来的档案可以撤销一次。`,
      confirmText: '导入并替换',
      danger: true,
      onConfirm: () => {
        const r = run(() => profiles.importAll(parsed))
        if (r) say('ok', `已导入 ${r.count} 个档案：${r.names.join('、')}。原来的档案可以在下面撤销恢复。`)
      },
    })
  }

  return (
    <div className="ep-page ep-profiles">
      <header className="ep-page-head">
        <button type="button" className="ep-back" onClick={() => backLabel ? nav(-1) : nav('/training')}>‹ {backLabel || '训练'}</button>
        <h1 className="ep-page-title">本机档案</h1>
        <p className="ep-page-summary">这台设备上的每个人各有一份档案：训练记录、计划和身体数据各归各的。</p>
      </header>

      {msg && <p className={msg.tone === 'error' ? 'ep-error' : 'ep-note'} role="status">{msg.text}</p>}

      {account.signedIn ? (
        <section className="ep-card" aria-label="已登录账户">
          <h2 className="ep-card-title">已登录账户</h2>
          <p className="ep-note" style={{ marginTop: 0 }}>账户模式下只有一个人——账户本身就是这个人。要切换本机档案，先退出登录。</p>
          <div className="ep-row-actions">
            <button type="button" className="ep-btn" onClick={() => nav('/account')}>去账户页</button>
          </div>
        </section>
      ) : (
        <>
          <section className="ep-card" aria-label="档案">
            <h2 className="ep-card-title">档案</h2>
            <ul className="ep-list-reset">
              {list.map(p => {
                const isCurrent = p.id === st.registry?.active
                const editingThis = editing?.id === p.id
                return (
                  <li key={p.id}>
                    {editingThis ? (
                      <form onSubmit={saveName} noValidate>
                        <label className="ep-field">
                          新的名字
                          <input className="ep-input" type="text" value={editing.name} maxLength={MAX_NAME} autoFocus onChange={e => setEditing({ id: p.id, name: e.target.value })} />
                        </label>
                        <div className="ep-row-actions">
                          <button type="submit" className="ep-btn ep-btn-primary">保存</button>
                          <button type="button" className="ep-btn" onClick={() => setEditing(null)}>取消</button>
                        </div>
                      </form>
                    ) : (
                      <>
                        <div className="ep-row ep-row-static">
                          <span className="ep-row-label ep-stack">
                            {p.name}
                            <span className="ep-row-sub">{isCurrent ? '正在使用' : `上次使用 ${when(p.lastUsedAt)}`}</span>
                          </span>
                          <span className="ep-row-value">{isCurrent ? <span className="ep-badge" data-tone="done">当前</span> : null}</span>
                        </div>
                        <div className="ep-row-actions">
                          {!isCurrent && <button type="button" className="ep-btn ep-btn-primary" onClick={() => switchTo(p.id)}>切换到这里</button>}
                          <button type="button" className="ep-btn" onClick={() => setEditing({ id: p.id, name: p.name })}>改名</button>
                          {!isCurrent && <button type="button" className="ep-btn ep-btn-danger" onClick={() => remove(p)}>删除</button>}
                        </div>
                      </>
                    )}
                  </li>
                )
              })}
            </ul>
            <p className="ep-note">切换后，这台设备上打开的其它页面会跟着重新加载。</p>
          </section>

          <section className="ep-card" aria-label="添加档案">
            <h2 className="ep-card-title">添加档案</h2>
            <form onSubmit={addProfile} noValidate>
              <label className="ep-field">
                名字
                <input className="ep-input" type="text" value={name} maxLength={MAX_NAME} placeholder="例如：玉" onChange={e => setName(e.target.value)} />
              </label>
              <div className="ep-row-actions">
                <button type="submit" className="ep-btn ep-btn-primary">添加并切换</button>
              </div>
            </form>
            <p className="ep-note">新档案从空白开始，只沿用这台设备的语言。</p>
          </section>

          {st.undo && (
            <section className="ep-card" aria-label="撤销">
              <h2 className="ep-card-title">可以撤销</h2>
              <p className="ep-note" style={{ marginTop: 0 }}>
                {st.undo.reason === 'import'
                  ? `刚刚导入覆盖了原来的档案（${when(st.undo.at)}）。`
                  : `刚刚删除了「${st.undo.profiles.map(p => p.name).join('、')}」（${when(st.undo.at)}）。`}
              </p>
              <div className="ep-row-actions">
                <button type="button" className="ep-btn" onClick={undo}>撤销</button>
              </div>
            </section>
          )}

          <section className="ep-card" aria-label="备份">
            <h2 className="ep-card-title">备份</h2>
            <p className="ep-note" style={{ marginTop: 0 }}>设置里的「导出备份」只导出当前档案；这里导出的是这台设备上的全部本机档案。导入会替换这台设备上的全部本机档案。</p>
            <div className="ep-row-actions">
              <button type="button" className="ep-btn" onClick={exportAll}>导出全部档案</button>
              <button type="button" className="ep-btn" onClick={() => fileRef.current?.click()}>导入全部档案</button>
            </div>
            <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={importAll} />
          </section>
        </>
      )}
    </div>
  )
}
