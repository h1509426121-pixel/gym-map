import { useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import SpNav from '../components/SpNav.jsx'
import { Section, Row, Button, TextField } from '../components/ui.jsx'
import { getEasyAccount } from '../lib/easy-account-singleton.js'
import { historyStatus } from '../lib/easy-account-status.js'
import { loginMessage } from '../lib/easy-account-auth.js'
import { syncStateLabel } from '../lib/easy-account-sync.js'
import { useDuo } from '../store/useDuo.js'
import { useStore } from '../store/useStore.js'
import { DEMO } from '../lib/demo.js'
import { confirmSheet } from '../sheets.jsx'
import Icon from '../components/Icon.jsx'

// 账户 —— 设置下的二级页：数字账号 + 密码登录、读取账户全部历史、设备健康数据、云同步状态。
//
// 一个账户只对应一个本人身份；本机模式照旧保留（不登录也能完整使用）。
// 这里不放假数据：没读到就是没读到，云同步没部署就写没部署。

const REASON = {
  'no-profile': '这个账户里没有训练档案。',
  'ambiguous-profile': '这个账户里有多个训练档案，无法确定是哪一个，所以没有导入。',
  'import-failed': '读取账户历史失败。',
}
const PENDING_REASON = {
  'unmapped-movement': '动作没能对应到动作库',
  'timed-per-side': '既计时又单侧',
  'unknown-mode': '计重方式读不出来',
  'plates-no-bar': '挂片记录缺杠铃重量',
  'per-side-ambiguous': '单侧写法有歧义',
}

function groupReasons(list) {
  const out = new Map()
  for (const p of list || []) {
    const key = PENDING_REASON[p?.reason] || p?.reason || '其它原因'
    out.set(key, (out.get(key) || 0) + 1)
  }
  return [...out.entries()].map(([k, n]) => `${k} ${n} 条`).join('、')
}

function importText(r) {
  if (!r) return ''
  if (!r.ok) return (REASON[r.reason] || '没有导入。') + (r.error ? ` ${r.error}` : '')
  if (r.unchanged) return '云端没有新的记录，这台设备上的账户历史已经是最新。'
  const c = r.counts || {}
  const a = r.added || {}
  const s = r.skipped || {}
  const lines = [
    `云端读到：训练记录 ${c.sets ?? 0} 组、体重 ${c.bodyStats ?? 0} 天、计划 ${c.plans ?? 0} 个、健康记录 ${c.manualHealth ?? 0} 条、已删除 ${c.tombstones ?? 0} 条。`,
    `已并入这台设备：训练 ${a.workoutIds?.length ?? 0} 次、计划 ${a.routineIds?.length ?? 0} 个、体重 ${a.bodyweightDays?.length ?? 0} 天、身体指标 ${a.measurementDays?.length ?? 0} 天、健康记录 ${a.healthDays?.length ?? 0} 天。`,
  ]
  const skipped = (s.workouts ?? 0) + (s.routines ?? 0) + (s.bodyweight ?? 0) + (s.measurements ?? 0) + (s.healthDays ?? 0) + (s.planDays ?? 0)
  if (skipped) lines.push(`这台设备上已经有了、没有覆盖：${skipped} 项。`)
  const pending = [...(r.report?.pending || []), ...(r.report?.planPending || []), ...(r.report?.metricPending || [])]
  if (pending.length) lines.push(`没有迁移 ${pending.length} 条，原记录仍在云端：${groupReasons(pending)}。`)
  lines.push('云端记录一条都没有改动。')
  return lines.join('\n')
}

export default function EasyAccount() {
  const nav = useNavigate()
  const from = useLocation().state?.from
  const backLabel = from === '/settings/privacy' ? '隐私与安全' : from === '/settings' ? '设置' : null
  const account = getEasyAccount()
  const resetDemo = useStore(s => s.resetDemo)
  const workouts = useStore(s => (s.S?.workouts || []).length)
  const [st, setSt] = useState(() => account.status())
  const [mode, setMode] = useState('login')
  const [number, setNumber] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [showChange, setShowChange] = useState(false)
  const [busy, setBusy] = useState('')
  const [msg, setMsg] = useState(null)
  const [saveBlocked, setSaveBlocked] = useState(false)
  // 健身搭子默认收起：首屏只留账户、登录状态与同步状态。
  const [partnersOpen, setPartnersOpen] = useState(false)
  const [token, setToken] = useState('')
  const [linkNumber, setLinkNumber] = useState('')
  const partners = useDuo(s => s.partners)
  const invite = useDuo(s => s.invite)
  const links = useDuo(s => s.links)
  const linksAvailable = useDuo(s => s.linksAvailable)
  const duoNote = useDuo(s => s.note)
  const duo = useDuo.getState()

  const refresh = () => setSt(account.status())
  useEffect(() => { refresh() }, [])
  // 账户状态在别处变化（启动读取旧记录、同步引擎自己更新）时，这页跟着重绘。
  useEffect(() => account.subscribe?.(() => refresh()), [])
  useEffect(() => {
    useDuo.setState({ partners: [], invite: null, links: [], linksAvailable: null, note: '' })
    if (!st.account?.user_id) return
    const current = useDuo.getState()
    current.refreshPartners().catch(() => {})
    current.refreshLinks().catch(() => {})
    current.flush().catch(() => {})
    current.pullInbox().catch(() => {})
  }, [st.account?.user_id])
  // 搭子关系是两个人的事：别人刚发来的邀请、刚确认的关系不会让这一页自己重绘。
  // 回到这一页（切回应用）或展开「健身搭子」时重新读一遍，不让用户对着旧列表等。
  const reloadDuo = () => {
    if (!st.account?.user_id) return
    const current = useDuo.getState()
    current.refreshLinks().catch(() => {})
    current.refreshPartners().catch(() => {})
    current.pullInbox().catch(() => {})
  }
  useEffect(() => {
    if (!st.account?.user_id) return
    const onVisible = () => { if (document.visibilityState === 'visible') reloadDuo() }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('online', onVisible)
    return () => {
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('online', onVisible)
    }
  }, [st.account?.user_id])

  const run = async (name, fn) => {
    setBusy(name); setMsg(null)
    try { await fn() } catch (e) {
      setMsg({ tone: 'error', text: loginMessage(e) })
      // 存储写满时退出被拒绝（否则账户副本会丢）：给出「仍要退出」的明确出口。
      setSaveBlocked(e?.code === 'SAVE_FAILED')
    } finally { setBusy(''); refresh() }
  }

  const submit = e => {
    e.preventDefault()
    if (mode === 'register' && password !== confirm) { setMsg({ tone: 'error', text: '两次输入的密码不一致。' }); return }
    run(mode, async () => {
      const r = mode === 'login' ? await account.login(number, password) : await account.register(number, password)
      setNumber(''); setPassword(''); setConfirm('')
      setMsg({ tone: 'ok', text: mode === 'login' ? (r.imported ? importText(r.imported) : '登录成功。') : '注册成功，已登录。' })
    })
  }

  const acc = st.account
  const history = historyStatus(st, { workouts })
  const syncState = syncStateLabel(st.sync, st.docSync)
  return (
    <div className="narrow">
      <SpNav
        title="账户"
        backLabel={backLabel || '数据'}
        backTo={backLabel ? undefined : '/data'}
        onBack={backLabel ? () => nav(-1) : undefined}
        summary={acc ? `已登录${acc.display_name ? ' · ' + acc.display_name : ''}。一个账户对应一个人。` : '当前是本机模式：数据只在这台设备上，不登录也能完整使用。'}
      />

      {msg && <p className={msg.tone === 'error' ? 'small err' : 'small dim'} role="status" style={{ whiteSpace: 'pre-line', marginBottom: 12 }}>{msg.text}</p>}

      {!acc && (
        <>
          <Section title={mode === 'login' ? '登录账户' : '注册新账户'} footer="用 11 位数字账号和密码登录，不收短信验证码。登录后直接读取这个账户的全部历史数据。">
            <form onSubmit={submit} noValidate>
              <label className="lrow">
                <span className="lrow-m">
                  <span className="lrow-t">数字账号</span>
                  <span className="measure-input"><TextField className="num" type="text" inputMode="numeric" autoComplete="username" value={number} onChange={e => setNumber(e.target.value)} /></span>
                </span>
              </label>
              <label className="lrow">
                <span className="lrow-m">
                  <span className="lrow-t">密码</span>
                  <span className="measure-input"><TextField className="num" type="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} value={password} onChange={e => setPassword(e.target.value)} /></span>
                </span>
              </label>
              {mode === 'register' && (
                <label className="lrow">
                  <span className="lrow-m">
                    <span className="lrow-t">再输一遍密码</span>
                    <span className="measure-input"><TextField className="num" type="password" autoComplete="new-password" value={confirm} onChange={e => setConfirm(e.target.value)} /></span>
                  </span>
                </label>
              )}
              <div className="lrow">
                <div className="row" style={{ width: '100%' }}>
                  <Button variant="primary" type="submit" disabled={!!busy}>{busy === mode ? '处理中…' : mode === 'login' ? '登录' : '注册并登录'}</Button>
                  <Button type="button" onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setMsg(null) }}>
                    {mode === 'login' ? '注册新账户' : '已有账户'}
                  </Button>
                </div>
              </div>
            </form>
          </Section>

          {/* 本机档案（lib/easy-local-profiles.js）：同一台设备上多个人轮流记录。登录后一个账户就是一个人，这一行不再出现。 */}
          <Section>
            <Row icon="person" iconTint="var(--indigo)" title="本机档案" subtitle="同一台设备上多人轮流记录，互不混合" accessory="chevron"
              onClick={() => nav('/profiles', { state: { from: '/account' } })} />
          </Section>
        </>
      )}

      {acc && (
        <>
          {/* 首屏只回答三件事：当前账户、登录状态、同步状态。旧记录与冲突在「数据与同步」。 */}
          <Section footer="退出后，这个账户在这台设备上的副本会留着，下次登录同一账户直接接着用。">
            <Row icon="personCircle" iconTint="var(--grey)" title="账户" value={acc.display_name || '未填写'} />
            <Row icon="lock" iconTint="var(--green)" title="登录状态" value="已登录" />
            <Row icon="reset" iconTint="var(--acc)" title="云同步"
              value={<span className="tag" data-tone={syncState === '已同步' ? 'done' : syncState === '失败待重试' ? 'warn' : undefined}>{syncState}</span>} />
          </Section>
          <div className="row" style={{ marginBottom: 22 }}>
            <Button variant="primary" onClick={() => run('sync', async () => {
              const r = await account.syncDocument()
              setMsg({ tone: r.conflict || r.error || r.offline ? 'error' : 'ok', text: !r.available ? '服务器还没有部署云同步，新数据先保存在这台设备上。' : r.conflict ? '云端一直在被另一台设备修改，这次没有同步成功，稍后自动重试。' : r.offline ? '当前离线，改动保存在这台设备，联网后自动同步。' : r.error ? `同步失败：${r.error}` : `已与云端同步（修订 ${r.rev}）。` })
            })} disabled={!!busy}>
              {busy === 'sync' ? '同步中…' : '立即同步'}
            </Button>
            <Button variant="tinted" onClick={() => run('logout', async () => { await duo.end().catch(() => {}); await account.logout(); setSaveBlocked(false); setMsg({ tone: 'ok', text: '已退出登录，回到本机模式。' }) })} disabled={!!busy}>
              退出登录
            </Button>
          </div>
          {saveBlocked && (
            <Button variant="tinted" onClick={() => run('logout', async () => { await duo.end().catch(() => {}); await account.logout({ forget: true }); setSaveBlocked(false); setMsg({ tone: 'ok', text: '已退出登录，这台设备上的账户副本已放弃。' }) })} disabled={!!busy}
              style={{ marginBottom: 22 }}>
              仍要退出（放弃这台设备上没存下的账户副本）
            </Button>
          )}

          <Section>
            <Row icon="reset" iconTint="var(--blue)" title="旧记录与同步" subtitle={history.title} accessory="chevron"
              value={history.tone ? <span className="tag" data-tone={history.tone}>{history.tone === 'warn' ? '需处理' : '已读到'}</span> : null}
              onClick={() => nav('/sync', { state: { from: '/account' } })} />
            <Row icon="heart" iconTint="var(--red)" title="设备与健康" accessory="chevron" onClick={() => nav('/xiaomi', { state: { from: '/account' } })} />
          </Section>

          {/* 健身搭子默认收起：首屏只留账户、登录状态与同步状态。展开时重新读一遍搭子关系。 */}
          <div className={'fold' + (partnersOpen ? ' open' : '')}>
            <button type="button" className="fold-h" aria-expanded={partnersOpen}
              onClick={() => setPartnersOpen(o => { const next = !o; if (next) reloadDuo(); return next })}>
              <span>健身搭子</span><Icon name={partnersOpen ? 'chevronUp' : 'chevronDown'} />
            </button>
            <div className="fold-b" hidden={!partnersOpen}>
              <p className="small dim">轻量化双人协同：一个账户一个人。搭子只能帮你记训练记录，看不到你的身体、健康数据；代记由服务端校验授权，随时可以撤销。想让对方帮你记：生成邀请码发给他，他在自己的账户页输入确认。</p>
              <Section footer={partners.length ? null : '还没有搭子。生成邀请码发给对方，或输入对方给你的邀请码。'}>
                {partners.map(p => (
                  <div key={p.id}>
                    <Row icon="person" iconTint="var(--indigo)" title={p.name || p.id}
                      subtitle={
                        <>
                          {p.allow && '你可以帮他记训练记录'}
                          {p.allow && p.allowForMe && ' · '}
                          {p.allowForMe && '他可以帮你记训练记录'}
                          {!p.allow && !p.allowForMe && '还没有代记授权'}
                        </>
                      }>
                      {p.allowForMe && (
                        <Button variant="ghost" size="sm" onClick={() => run('allow', () => duo.setAllow(p.id, false))} disabled={!!busy}>撤销他的代记</Button>
                      )}
                    </Row>
                    {(p.allow || linksAvailable) && (
                      <div className="lrow">
                        <div className="row" style={{ width: '100%' }}>
                          {p.allow && <Button variant="tinted" onClick={() => run('duo', async () => { duo.start(p); nav('/training') })} disabled={!!busy}>开始双人训练</Button>}
                          {linksAvailable && (
                            <Button variant="tinted" disabled={!!busy} onClick={() => confirmSheet({
                              title: `和「${p.name || p.id}」解除绑定？`,
                              message: '两个方向的代记授权都会删掉：他不能再帮你记，你也不能再帮他记。对方还没拉走的代记记录不受影响。',
                              confirmText: '解除绑定',
                              danger: true,
                              onConfirm: () => run('unlink', async () => { await duo.unlink(p.id); setMsg({ tone: 'ok', text: '已解除绑定。' }) }),
                            })}>解除绑定</Button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </Section>
              <div className="row" style={{ marginBottom: 22 }}>
                <Button variant="tinted" onClick={() => run('invite', () => duo.createInvite())} disabled={!!busy}>生成邀请码</Button>
                {invite?.token && <Button variant="tinted" onClick={() => run('cancel', () => duo.cancelInvite())} disabled={!!busy}>撤销邀请</Button>}
              </div>
              {invite?.token && <p className="small dim" style={{ marginBottom: 22 }}>把这串邀请码发给搭子，他在自己的账户页输入即可：<strong>{invite.token}</strong></p>}
              {linksAvailable === false && <p className="small dim" style={{ marginBottom: 22 }}>服务器还没有部署「按数字账号邀请」和「解除绑定」，暂时只能用邀请码。</p>}
              {linksAvailable && (
                <>
                  <Section title="按账号邀请">
                    <form onSubmit={e => { e.preventDefault(); run('link', async () => { await duo.requestLink(linkNumber); setLinkNumber(''); setMsg({ tone: 'ok', text: '邀请已发出，对方在自己的账户页确认后生效。' }) }) }} noValidate>
                      <label className="lrow">
                        <span className="lrow-m">
                          <span className="lrow-t">对方的数字账号</span>
                          <span className="measure-input"><TextField className="num" type="text" inputMode="numeric" autoComplete="off" value={linkNumber} onChange={e => setLinkNumber(e.target.value)} /></span>
                        </span>
                      </label>
                      <div className="lrow">
                        <Button variant="tinted" type="submit" disabled={!!busy || !linkNumber.trim()}>按账号发出邀请</Button>
                      </div>
                    </form>
                  </Section>
                  {links.length > 0 && (
                    <Section title="邀请">
                      {links.map(l => (
                        <div key={l.id}>
                          <Row icon="person" iconTint="var(--grey)" title={l.otherName || l.otherId}
                            subtitle={l.incoming ? '邀请你做搭子：确认后你可以帮他记训练记录' : '已发出邀请，等对方确认'} />
                          <div className="lrow">
                            <div className="row" style={{ width: '100%' }}>
                              {l.incoming
                                ? (
                                  <>
                                    <Button variant="primary" onClick={() => run('link-accept', () => duo.respondLink(l.id, true))} disabled={!!busy}>确认</Button>
                                    <Button variant="tinted" onClick={() => run('link-decline', () => duo.respondLink(l.id, false))} disabled={!!busy}>拒绝</Button>
                                  </>
                                )
                                : <Button variant="tinted" onClick={() => run('link-cancel', () => duo.cancelLink(l.id))} disabled={!!busy}>撤回邀请</Button>}
                            </div>
                          </div>
                        </div>
                      ))}
                    </Section>
                  )}
                </>
              )}
              <Section title="用邀请码建立关系">
                <form onSubmit={e => { e.preventDefault(); run('accept', async () => { await duo.accept(token); setToken('') }) }} noValidate>
                  <label className="lrow">
                    <span className="lrow-m">
                      <span className="lrow-t">搭子给你的邀请码</span>
                      <span className="measure-input"><TextField className="num" type="text" value={token} onChange={e => setToken(e.target.value)} /></span>
                    </span>
                  </label>
                  <div className="lrow">
                    <Button variant="tinted" type="submit" disabled={!!busy || !token.trim()}>确认并建立关系</Button>
                  </div>
                </form>
              </Section>
              {duoNote && <p className="small err" role="status">{duoNote}</p>}
            </div>
          </div>

          <Section title="密码">
            {!showChange
              ? <Row icon="key" iconTint="var(--blue)" title="修改密码" accessory="chevron" onClick={() => setShowChange(true)} />
              : (
                <form onSubmit={e => { e.preventDefault(); run('pwd', async () => { await account.changePassword(newPassword); setNewPassword(''); setShowChange(false); setMsg({ tone: 'ok', text: '密码已修改。' }) }) }} noValidate>
                  <label className="lrow">
                    <span className="lrow-m">
                      <span className="lrow-t">新密码（至少 8 个字符）</span>
                      <span className="measure-input"><TextField className="num" type="password" autoComplete="new-password" value={newPassword} onChange={e => setNewPassword(e.target.value)} /></span>
                    </span>
                  </label>
                  <div className="lrow">
                    <div className="row" style={{ width: '100%' }}>
                      <Button variant="primary" type="submit" disabled={!!busy}>保存新密码</Button>
                      <Button type="button" onClick={() => { setShowChange(false); setNewPassword('') }}>取消</Button>
                    </div>
                  </div>
                </form>
              )}
          </Section>

          <Section title="隐私与数据">
            <Row icon="shield" iconTint="var(--green)" title="这个账户的数据" subtitle="训练、身体、健康与营养记录属于这个账户，别的账户读不到。" />
            <Row icon="person" iconTint="var(--indigo)" title="本机档案" subtitle="留在本机，登录不会把它们带到账户里。" />
          </Section>
          <Button variant="danger" disabled={!!busy} onClick={() => confirmSheet({
            title: '移除这个账户在这台设备上的数据？',
            message: '会退出登录，并删掉这个账户在这台设备上的副本。这台设备上还没同步到云端的数据会一起消失，无法恢复。',
            confirmText: '移除并退出',
            danger: true,
            onConfirm: () => run('forget', async () => { await account.logout({ forget: true }); setMsg({ tone: 'ok', text: '已退出登录，并移除了这个账户在这台设备上的数据。' }) }),
          })}>从这台设备上移除这个账户的数据</Button>
        </>
      )}

      {/* 演示构建里「重置演示数据」原本在上游账号页；那一页现在改去统一账户页，入口跟着搬到这里。 */}
      {DEMO && (
        <section className="card" aria-label="演示数据">
          <h2>演示数据</h2>
          <p className="small dim">示例计划、训练与体重只保存在这个浏览器里，可以随时放回初始状态。</p>
          <Button variant="tinted" onClick={() => confirmSheet({
            title: '重置演示数据？',
            message: '把示例计划、训练与体重放回初始状态。',
            confirmText: '重置',
            onConfirm: async () => { await resetDemo(); nav('/training') },
          })}>重置演示数据</Button>
        </section>
      )}
    </div>
  )
}
