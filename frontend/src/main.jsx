import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.jsx'
import ErrorBoundary from './components/ErrorBoundary.jsx'
import { MOBILE, isAndroid } from './lib/mobile.js'
import { retireLegacyWorker } from './lib/easy-upgrade.js'
import { useStore, restartedState } from './store/useStore.js'
import { startMediaSync } from './lib/media-sync.js'
import { startNativeKeyboard } from './lib/native-keyboard.js'
import { registerDailyFormSource } from './lib/daily-form.js'
// The Coach's and the admin dashboard's stylesheets are not imported: Easy Pro serves neither
// screen (lib/easy-policy.js), and nothing else is styled by them.
import './index.css'
// Easy Pro's own design system sits last so its tokens win over the upstream stylesheet.
import './easy.css'
import { handOverFromLaunchScreen } from './lib/boot.js'
import { applyEasyLanguageDefault, EASY_LANG } from './lib/easy-defaults.js'
import { setLang } from './lib/i18n.js'
import { applyEasyPolicy } from './lib/easy-policy.js'
import { guardFocusZoom } from './lib/viewport-zoom.js'
import { initBuildCaps } from './lib/channel.js'
import { startNetLog } from './lib/net-log.js'
import { applyDisplay } from './lib/display-prefs.js'
import { getEasyAccount } from './lib/easy-account-singleton.js'
import { resumeLocalProfileSwitch } from './lib/easy-local-profiles.js'
import { askShell } from './lib/sw-shell.js'
import { useDuo } from './store/useDuo.js'

// App.jsx restores per-route scroll itself; the browser's own attempt races it.
// A script that dies before the app draws would otherwise leave the phone's launch screen up.
// The launch screen otherwise goes when the app can draw (App.jsx, where `ready` or `authed`).
window.addEventListener('error', handOverFromLaunchScreen, { once: true })

if ('scrollRestoration' in history) history.scrollRestoration = 'manual'

// The web build lets people pinch to zoom; on iOS a focused small field must not zoom the page.
if (!MOBILE) guardFocusZoom()

// Settings → Look & Home → Motion and Text size, before anything draws.
applyDisplay()

// Easy Pro's product policy (lib/easy-policy.js): the modules and screens that are not part of
// this product are off in every profile, whatever that profile chose. Applied before the first
// render, so no screen can paint a streak or a seasonal card for a frame.
applyEasyPolicy()

// Easy Pro starts in Simplified Chinese on a device that never picked a language.
applyEasyLanguageDefault()

// 本机多档案：上一次切换档案如果没做完（App 被杀在中间），按名单重做一遍，
// 不让这一份文档顶着另一个档案的名字继续用。在第一次绘制之前做完。
// 存储整个不可用（被禁用、被沙箱拦住）时没有名单可恢复：照常启动，不让这里把启动带垮。
{
  let storage = null
  try { storage = window.localStorage } catch { /* 存储不可用 */ }
  if (storage) resumeLocalProfileSwitch({ store: useStore, storage, restartedState })
}

// Settings → About → Network log (lib/net-log.js): from the very first request on.
if (MOBILE) startNetLog()

// The boundary around the whole app: a screen that throws is contained by its own boundary
// (App.jsx), but the shell around the screens had none — one bad render there left a blank page
// with no way back, which is what a start after a corrupt profile looked like.
const render = () => createRoot(document.getElementById('root')).render(
  <StrictMode><ErrorBoundary><App /></ErrorBoundary></StrictMode>
)
// Easy Pro 只有一种界面语言：简体中文，动作名后面也不附英文原文（lib/easy-defaults.js）。
// 语言包在第一次绘制之前加载好，界面不会先闪一下英文；包没到也照常启动（最多等 1.5 秒）。
// 动作说明包（最大的一份，约 1.4 MB）不挡第一次绘制：首帧之后才取，取到之前动作详情里不显示
// 说明，不会先闪一下英文（lib/i18n.js setLang 的 deferInstr）。
const langReady = Promise.race([setLang(EASY_LANG, false, false, { deferInstr: true }).catch(() => {}), new Promise(r => setTimeout(r, 1500))])
// The phone app first asks which build it is (lib/build-caps.js): openGym Offline must never show
// a sync button, not even for a frame. The answer is a few milliseconds; a shell that never
// answers still gets its app after a moment.
const capsReady = MOBILE ? Promise.race([initBuildCaps().catch(() => {}), new Promise(r => setTimeout(r, 700))]) : null
Promise.all([langReady, capsReady]).then(render)

// 统一账户：启动时把会话恢复回来。会话失效就回到本机模式（账户数据不会留在工作副本里）；
// 网络失败保持现状，不清任何数据。
getEasyAccount().restore().then(acc => {
  if (!acc) return
  // 登录着：把别人给自己代记的训练记录拉回来并入自己的历史（按游标，重复拉到不会多）。
  useDuo.getState().pullInbox().catch(() => {})
  // 这台设备还没成功读过这个账户的历史（上次登录时读取失败、或换过设备）：读一次。
  // 等 store 读完本机副本再读，免得刚并进来的记录被启动流程盖掉。界面显示「正在读取」。
  const account = getEasyAccount()
  const read = () => { account.ensureHistory().catch(() => {}) }
  if (useStore.getState().ready) read()
  else {
    const stop = useStore.subscribe(s => { if (s.ready) { stop(); read() } })
  }
}).catch(() => {})

// 上次退出时留下的双人训练：现在没有进行中的训练就直接结束，并把待发箱里的代记记录投出去。
{
  const duo = useDuo.getState()
  if (duo.session?.on && !useStore.getState().S?.active) duo.end().catch(() => {})
}

// The photos and videos of custom exercises, in every build (the phone and the demo included):
// uploads of what the server lacks, the local clean-up, and the plan's files kept offline.
startMediaSync(useStore)

// Android 15 does not resize the page for the soft keyboard; the app says how much it covers and
// this keeps the focused field above it. Idle everywhere else.
startNativeKeyboard()
// The daily-form check-in feeds the automatic deload suggestion (lib/deload-cycle.js).
registerDailyFormSource()

// Best effort on each Android boot. No completion flag, so a failed cleanup retries.
if (MOBILE) isAndroid().then(android => android && retireLegacyWorker(location.origin, navigator.serviceWorker)).catch(() => {})

// Not in the mobile build: the native shell already serves everything from disk.
if (!MOBILE && 'serviceWorker' in navigator && location.protocol === 'https:') {
  const worker = navigator.serviceWorker
  let controller = worker.controller
  let updatePending = false
  let reloading = false
  let askingShell = false
  // Someone in the middle of doing something is not interrupted: the new build waits until the
  // last tap, key or field entry is a few seconds old.
  let lastTouch = Date.now()
  const noteTouch = () => { lastTouch = Date.now() }
  window.addEventListener('pointerdown', noteTouch, { capture: true, passive: true })
  window.addEventListener('keydown', noteTouch, { capture: true, passive: true })
  const applyUpdate = () => {
    if (!updatePending || askingShell || reloading || document.visibilityState !== 'visible') return
    // Apply on an idle primary page. Leave editors, sign-in forms and active sessions alone.
    if (!/^#\/(?:recovery|training|plan|data)\/?$/.test(location.hash)) return
    if (Date.now() - lastTouch < 3000) return
    const { ready, S } = useStore.getState()
    if (!ready || S?.active || document.querySelector('[role="dialog"]') ||
        document.activeElement?.matches('input, textarea, select, [contenteditable]')) return
    reloading = true
    location.reload()
  }
  // The entry script this page is running, and whether the worker that just took over serves the
  // very same one (lib/sw-shell.js). The shell is network-first, so a start right after a deploy
  // usually loaded the new build already: reloading then drew the app twice for nothing — the
  // flash at the moment of opening. A worker that serves another entry (this page came from the
  // old cache) or one from before this question existed leaves the reload in place.
  const ownEntry = document.querySelector('script[type="module"][src]')?.src || null
  worker.addEventListener('controllerchange', () => {
    if (controller && controller !== worker.controller) updatePending = true
    controller = worker.controller
    if (!updatePending) return
    askingShell = true
    askShell(worker, ownEntry).then(same => {
      askingShell = false
      if (same) updatePending = false
      applyUpdate()
    })
  })
  window.addEventListener('hashchange', applyUpdate)
  worker.register('sw.js', { updateViaCache: 'none' }).then(registration => {
    const check = () => {
      if (document.visibilityState !== 'visible') return
      // 有的环境（禁用了 service worker 的内嵌浏览器）注册成功却拿不到 registration：没有可更新的东西。
      registration?.update?.().catch(() => {})
      applyUpdate()
    }
    document.addEventListener('visibilitychange', check)
    window.addEventListener('online', check)
    check()
  }).catch(() => {})
  // The plan's exercise media, kept by the worker for a workout opened without a network (#281).
  // Easy Pro ships no exercise media, so there is nothing to fetch ahead and the module that did
  // it is not imported.
}
