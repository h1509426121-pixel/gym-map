import { Suspense, lazy, useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { DEMO } from './lib/demo.js'
import { useDailyWebdav } from './lib/use-daily-webdav.js'
import { offlineBuild } from './lib/build-caps.js'
import { handOverFromLaunchScreen } from './lib/boot.js'
import { HashRouter, Routes, Route, Navigate, useNavigate, useLocation, useNavigationType } from 'react-router-dom'
import { useStore } from './store/useStore.js'
import { useUI } from './store/useUI.js'
import { bindUI } from './components/ui.jsx'
import { setWeightDecimals, isoOf } from './lib/format.js'
import { withWatchForm } from './lib/daily-form.js'
import { accentValue, applyAccent } from './lib/accent.js'
import { useLang } from './lib/i18n.js'
import { EASY_LANG } from './lib/easy-defaults.js'
import { setPlayOnSilent, setVibrate, setAlarmBuzzer, setNativeBuzzer } from './lib/sound.js'
import { setKnownBands } from './lib/bands.js'
import { buzzAsAlarm } from './lib/rest-alert.js'
import { setNav, notePath, keyBefore, navToWorkout, nav } from './lib/nav.js'
import { onGymReminderOpen } from './lib/gym-reminder.js'
import { autoGymHere } from './lib/gym-auto.js'
import { workoutVolume, pickedExerciseConfig } from './lib/history.js'
import { setSystemAccent, setSystemBarsLight } from './lib/system-bars.js'
import { applyProfileSteps, profileStep } from './lib/weight-step.js'
import { stepPlaces } from './lib/progression.js'
import { applyOrientation } from './lib/orientation.js'
import { initBackButton } from './lib/back.js'
import { installEdgeSwipeBack, BACK_PREVIEW_EVENT } from './lib/edge-swipe-back.js'
import { installStationSwipe } from './lib/easy-swipe-stations.js'
import { pageMotion } from './lib/page-motion.js'
import { startWatchSync, bindWatchAppActions, patchSetIn, watchStatus, watchClaimed, onWatchClaim, notePhoneOpen, ensureWatchSet } from './lib/watch-sync.js'
import { buildSessionEntry } from './lib/session-start.js'
import { EXIDX } from './lib/exercises.js'
import { readWatchPrefs, readWatchStatus } from './lib/watch-settings.js'
import { startPhoneWorkout } from './lib/phone-workout.js'
import { stampWorkout } from './lib/sync-merge.js'
import { logWeighIn } from './lib/bodyweight.js'
import { startWidgetSync } from './lib/widgets.js'
import { startWidgetActions } from './lib/widget-logger.js'
import { startWidgetLinks } from './lib/widget-links.js'
import { startVoice, todayRoutineIds } from './lib/voice.js'
import { startLiveActivitySync, requestLiveFinish } from './lib/live-activity.js'
import { syncPrefs } from './lib/device-prefs-sync.js'
import CircuitPlayer from './components/CircuitPlayer.jsx'
import { useCircuit, wireCircuit, restoreCircuit } from './store/useCircuit.js'
import { useWakeLock, wantsWakeLock } from './lib/wakelock.js'
import { useQuiet } from './lib/wakelock-quiet.js'
import { installViewportGuard } from './lib/viewport-guard.js'
import { installChipDrag } from './lib/hchips.js'
import { MOBILE, nativePlatform } from './lib/mobile.js'
import { isOn } from './lib/modules.js'
import { exitWorkoutEdit, startFlow, beginWorkout, bwSheet } from './sheets.jsx'
import { BrandMark } from './components/BrandLogo.jsx'
import EasyTabBar from './components/EasyTabBar.jsx'
import EasyDuoBar from './components/EasyDuoBar.jsx'
import { useDuo } from './store/useDuo.js'
import ScrollTopButton from './components/ScrollTopButton.jsx'
import ErrorBoundary from './components/ErrorBoundary.jsx'
import Modals from './components/Modals.jsx'
import Toast from './components/Toast.jsx'
import RestTimer from './components/RestTimer.jsx'
import TimerFlash from './components/TimerFlash.jsx'
import { useAnimPacksBoot, useAnimOffer } from './components/Animations.jsx'
import { useNfcTagLinks } from './components/Nfc.jsx'
import { useRoutineLinks } from './components/RoutineShare.jsx'
import PermissionSteps from './views/PermissionSteps.jsx'
import { tintCss } from './lib/streak-icons.js'
import Workout from './views/Workout.jsx'
// Easy Pro 的三个一级页面与第一次打开就要看到的入口页：直接在主包里，不按需加载。
// 实测（4× CPU 降速、390×844）：按需加载时每次第一次进入都要等自己的模块，这段时间整屏是空的
// （约 300 ms、18 帧）；这四个页面的模块加起来只有约 40 kB，直接加载换来的是第一次进入和第二次
// 进入一样快。常用的二级页（历史、身体数据、训练分析、器械地图）同理，一共约 60 kB。
import Recovery from './views/Recovery.jsx'
import EasyTrainingPage from './views/EasyTrainingPage.jsx'
import EasyData from './views/EasyData.jsx'
import EasyEntry from './views/EasyEntry.jsx'
import EasyHistory from './views/EasyHistory.jsx'
import EasyDataBody from './views/EasyDataBody.jsx'
import EasyAnalysis from './views/EasyAnalysis.jsx'
import EasyGymMap from './views/EasyGymMap.jsx'
import { isStationPath, redirectOf } from './lib/easy-nav.js'

// Screens most sessions never open (the Coach, the admin dashboard, photos, the balance check) are
// their own chunks rather than part of the code every start parses. The service worker keeps every
// chunk after the first start, so by the time one is opened it is already there.
//
// The page area has ONE Suspense boundary around it (Shell), and the page is rendered from a
// deferred copy of the location. A page whose module is still on its way therefore suspends inside
// a boundary that is already showing a page: React keeps that page on screen until the module
// arrives, instead of replacing it with a fallback — no blank screen on the way to a second-level
// page. (A Suspense boundary of its own around each view did replace the page with
// `fallback={null}`: a new boundary has nothing revealed to keep.)
function lazyView(load) {
  // One element type for good: a view that rendered through `<Suspense><Lazy/></Suspense>` and then
  // switched to a directly-held component was a different type, so the page unmounted and remounted
  // the moment its module finished loading — taking the page's own state (an opened exercise, a
  // half-typed field) with it.
  return lazy(load)
}
// Easy Pro's own second-level pages that open on demand (the ones a session is likely to open are
// kept by the service worker after the first start; see lazyView).
const Measurements = lazyView(() => import('./views/Measurements.jsx'))
const ProgressPhotos = lazyView(() => import('./views/ProgressPhotos.jsx'))
// The tabs and screens past Home (Stats, History, the Library, Settings, ...) as well: a start
// only needs Home, and these are fetched right behind it the same way.
const RoutineEdit = lazyView(() => import('./views/RoutineEdit.jsx'))
// 上游的完整计划页只作为「管理循环」的二级页留在 /plan/loop（循环计划的人才需要它）。
const Plan = lazyView(() => import('./views/Plan.jsx'))
const Programmes = lazyView(() => import('./views/Programmes.jsx'))
const ProgrammeEdit = lazyView(() => import('./views/Programmes.jsx').then(m => ({ default: m.ProgrammeEdit })))
const Stats = lazyView(() => import('./views/Stats.jsx'))
const Library = lazyView(() => import('./views/Library.jsx'))
const Muscles = lazyView(() => import('./views/Muscles.jsx'))
const SettingsRoute = lazyView(() => import('./views/Settings.jsx').then(m => ({ default: m.SettingsRoute })))
// 恢复首页的三个二级页：全部肌群、肌群详情、关于恢复估算。
const EasyRecoveryMuscles = lazyView(() => import('./views/EasyRecoveryMuscles.jsx'))
const EasyRecoveryMuscle = lazyView(() => import('./views/EasyRecoveryMuscle.jsx'))
const EasyRecoveryAbout = lazyView(() => import('./views/EasyRecoveryAbout.jsx'))
// 设置首页的三个二级页：训练偏好、数据与同步、备份与恢复。
const EasyTrainingPrefs = lazyView(() => import('./views/EasyTrainingPrefs.jsx'))
const EasySync = lazyView(() => import('./views/EasySync.jsx'))
const EasyBackup = lazyView(() => import('./views/EasyBackup.jsx'))
// 小米健康：数据下的二级页（手环 / 体脂秤的读数与来源），同样是打开时才取。
const EasyXiaomi = lazyView(() => import('./views/EasyXiaomi.jsx'))
// 健康记录：数据下的二级页（饮水 / 睡眠 / 营养四项 / 步数与身体目标）。
const EasyHealth = lazyView(() => import('./views/EasyHealth.jsx'))
// 导入旧版数据：数据下的二级页（第三代备份文件 → 这台设备，只增不删，可撤销）。
const EasyMigrate = lazyView(() => import('./views/EasyMigrate.jsx'))
// 回收站与冲突版本：数据下的二级页，被删掉或合并不下的记录在这里恢复。
const EasyRecover = lazyView(() => import('./views/EasyRecover.jsx'))
const EasyAccount = lazyView(() => import('./views/EasyAccount.jsx'))
// 本机档案：训练下的二级页（同一台设备上多个人轮流记录），打开时才取。
const EasyProfiles = lazyView(() => import('./views/EasyProfiles.jsx'))
// 手机首次启动的引导卡（views/MobileOnboarding.jsx）：只在手机构建的第一次启动出现，网页永远不会打开它。
const MobileOnboarding = lazyView(() => import('./views/MobileOnboarding.jsx'))

// The first-level pages are three stations of one page container: 恢复 / 训练（今日与周计划两个站点）/ 数据.
// A station mounts the first time it is opened and stays mounted after that — switching between
// them only shows and hides, so nothing is unmounted and mounted again, and what was open or typed
// on one is still there when you come back.
const STATIONS = [
  { key: 'recovery', render: () => <Recovery /> },
  { key: 'training', render: pathname => <EasyTrainingPage station={pathname === '/plan' ? 'week' : 'today'} /> },
  { key: 'data', render: () => <EasyData /> },
]
const stationOf = pathname => (pathname === '/recovery' ? STATIONS[0] : pathname === '/data' ? STATIONS[2] : pathname === '/training' || pathname === '/plan' ? STATIONS[1] : null)
/** The key a route's page is mounted under: the first-level pages share one, so they never remount. */
const pageKey = pathname => (isStationPath(pathname) ? 'stations' : pathname)

function Stations({ loc }) {
  // Which stations have been opened so far. Written while rendering (the same way a lazy initial
  // state is), so a station that has just been opened mounts in this very commit — no frame in
  // between where the page would be empty.
  const seen = useRef({}).current
  const current = stationOf(loc.pathname)
  if (current) seen[current.key] = true
  return STATIONS.map(station => {
    if (!seen[station.key]) return null
    const active = station === current
    return (
      <div key={station.key} className="ep-station" data-station={station.key}
        hidden={!active || undefined} aria-hidden={!active || undefined} inert={!active || undefined}>
        <ErrorBoundary>{station.render(loc.pathname)}</ErrorBoundary>
      </div>
    )
  })
}

// last known scrollY per route, so back-navigation can put the page where it was
const scrollPositions = new Map()

bindUI(useUI)   // lets the shared controls open sheets without importing the store at module scope

// theme === 'system' follows the OS/browser preference instead of a fixed choice.
const resolveTheme = theme => theme === 'light' || theme === 'dark'
  ? theme
  : (window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')

function applyPrefs(theme, accent) {
  const de = document.documentElement
  de.dataset.theme = resolveTheme(theme)
  applyAccent(de, accent, de.dataset.theme)
  const meta = document.querySelector('meta[name="theme-color"]')
  if (meta) meta.content = de.dataset.theme === 'light' ? '#f2f2f7' : '#000000'
  if (MOBILE) { setSystemBarsLight(de.dataset.theme === 'light'); setSystemAccent(accent) }
}

// Before anything is drawn (no data read yet, or a deep link straight to a page that loads on
// demand): the brand mark in the middle of the screen. A script that dies before the app draws
// would otherwise leave the phone's launch screen up.
const startMark = (
  <div id="app">
    <div style={{ paddingTop: '44vh', display: 'flex', justifyContent: 'center' }}>
      <BrandMark height={28} />
    </div>
  </div>
)

function Shell() {
  const navigate = useNavigate()
  const loc = useLocation()
  const navType = useNavigationType()
  // The page is rendered from a deferred copy of the route: the address bar, the tab bar and
  // everything else follow `loc` at once, the page follows right behind. That makes every change
  // of page a non-urgent update, so a page whose module is still loading suspends inside a
  // boundary that is already showing a page and React keeps that page until the module is there
  // (see lazyView). The first-level pages are in the main bundle: nothing to wait for.
  //
  // What is deferred is the route itself (path + query), not the location object: every sheet
  // pushes and pops a history entry of its own (Modals.jsx) without the page changing, and that
  // must not send the page through a render at all.
  const route = loc.pathname + '\n' + loc.search
  const deferredRoute = useDeferredValue(route)
  const shownRef = useRef(loc)
  if (shownRef.current.pathname !== loc.pathname || shownRef.current.search !== loc.search) {
    if (deferredRoute === route) shownRef.current = loc
  }
  const shown = shownRef.current
  // The shell reads these of S and nothing else (every helper below takes this same object and
  // reads only these). A cloud sync status, an account change, a device update or any other part of
  // the store changing no longer redraws the whole page container; only a change to one of these
  // does. Logging a set changes `active`, which the wake lock and the workout layout do need.
  const { user, ready, ...S } = useStore(useShallow(s => ({
    user: s.user, ready: s.ready,
    soundOnSilent: s.S.soundOnSilent, bands: s.S.bands, vibrate: s.S.vibrate, vibrateOnSilent: s.S.vibrateOnSilent,
    prefs: s.S.prefs, active: s.S.active, theme: s.S.theme, icons: s.S.icons, flameIcon: s.S.flameIcon,
    freezeIcon: s.S.freezeIcon, sounds: s.S.sounds, enParens: s.S.enParens, enOnly: s.S.enOnly, wdec: s.S.wdec,
    wstep: s.S.wstep, unit: s.S.unit, keepAwake: s.S.keepAwake, lang: s.S.lang, langAuto: s.S.langAuto,
    modules: s.S.modules, checkIn: s.S.checkIn, accent: s.S.accent, accentCustom: s.S.accentCustom,
  })))
  // A path that is not a page (a stale link, an address that names nothing, the entry screen's
  // "/") renders the page it leads to straight away, and the address bar catches up behind it. The
  // router's own <Navigate> draws nothing while it works out where to go, so every such link used
  // to commit a page with no content in it for a few frames before the real one arrived — and so
  // did the first 本机模式, which is taken on the entry screen at "/".
  const redirect = redirectOf(shown.pathname, { body: isOn(S, 'body') })
  const pageLoc = useMemo(() => (redirect ? { ...shown, pathname: redirect } : shown), [shown, redirect])
  useEffect(() => { if (redirect) navigate(redirect, { replace: true }) }, [redirect, navigate])
  // iOS: whether timer sounds get past the ring/silent switch (Settings → Sounds). Page-level,
  // so it is applied here on load and on change rather than at each beep.
  useEffect(() => { setPlayOnSilent(!!S.soundOnSilent) }, [S.soundOnSilent])
  // The band names the set lines read (lib/bands.js), in step before this render's set lines.
  setKnownBands(S.bands)
  // Settings → Vibrate, the same way: one page-level switch rather than a check at each buzz.
  useEffect(() => { setVibrate(S.vibrate !== false) }, [S.vibrate])
  // Display and voice, kept in the profile so every device signed in
  // shares them (lib/device-prefs-sync.js): a profile from another device is applied here.
  useEffect(() => { syncPrefs(useStore.getState().S, useStore.getState().update) }, [S.prefs])
  // Android app: "Vibrate when the phone is on silent" sends the end-of-rest buzz through the
  // native side as an alarm (#375). buzzAsAlarm answers false off Android, so iOS buzzes as before.
  useEffect(() => { setAlarmBuzzer(MOBILE && S.vibrate !== false && S.vibrateOnSilent ? buzzAsAlarm : null) }, [S.vibrate, S.vibrateOnSilent])
  // iPhone app: the page cannot buzz (no navigator.vibrate), its native side can.
  useEffect(() => { if (MOBILE) nativePlatform().then(p => { if (p === 'ios') setNativeBuzzer(buzzAsAlarm) }) }, [])
  // Store apps: which animation packs this device has, and the one the chosen quality wants for
  // the figure shown (components/Animations.jsx). Nothing on the web.
  useAnimPacksBoot()
  // Backup to WebDAV (#582): this device's daily copy, when one is set up (lib/webdav-run.js).
  useDailyWebdav(ready && !DEMO && !offlineBuild())
  // A circuit's clock that was running before a reload carries on from where it is now.
  useEffect(() => { if (!ready) return; wireCircuit(); restoreCircuit() }, [ready])
  const isGuest = useStore(s => s.isGuest())
  const duoOn = useDuo(s => !!s.session?.on)
  const needsMobileOnboarding = useStore(s => s.needsMobileOnboarding)
  const permSteps = useStore(s => s.permSteps)
  const langV = useLang()   // re-renders the whole shell when the language (pack) changes
  // The bar belongs to the page that is on screen, not to the address bar: it goes when the page
  // it belongs to has been replaced on screen. The screen a push arrives over keeps its bar until
  // the page sliding in has covered it (see `leaving`).
  const firstLevelOf = p => p === '/recovery' || p === '/training' || p === '/plan' || p === '/data'
  const tabsFor = p => !(p === '/coach' || needsMobileOnboarding || permSteps || !firstLevelOf(p) || (p === '/workout' && !!S.active))
  // The page that is on screen: the one that last mounted, which is not always the route — a page
  // whose module is still on its way keeps the one before it on screen.
  const [onScreen, setOnScreen] = useState(pageLoc.pathname)
  // The screen a push is arriving over — { loc, tabs } of the page it replaces — or null.
  const [leaving, setLeaving] = useState(null)
  const before = useRef(null)      // the page that was on screen until the current one arrived
  const tabsUp = useRef(false)     // whether the bar was drawn in the last committed render
  const showTabs = tabsFor(onScreen) || !!leaving?.tabs
  useLayoutEffect(() => { tabsUp.current = showTabs })
  // A page says so the moment it has mounted, before the browser paints it (Page `onShown`): the
  // screen it replaces is kept underneath while it slides in, and comes away once it has landed
  // (Page `onSettled`). Without that the old page and its bar were gone on the first frame of the
  // push, while the new page was still off to the right — the whole screen was bare background
  // for the length of the slide.
  const onShown = useCallback((loc, motion) => {
    const prev = before.current
    before.current = loc
    setOnScreen(loc.pathname)
    if (!prev || prev.pathname === loc.pathname) return
    if (pageKey(prev.pathname) === pageKey(loc.pathname)) return
    // Nothing slides when motion is reduced: the page is simply there, and so is nothing to keep.
    const keep = motion === 'push' && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    setLeaving(keep ? { loc: prev, tabs: tabsUp.current } : null)   // a screen kept from an earlier hand-over goes with it
  }, [])
  const onSettled = useCallback(() => setLeaving(null), [])
  useLayoutEffect(() => {
    document.body.classList.toggle('nav-leaving', !!leaving)
    return () => document.body.classList.remove('nav-leaving')
  }, [!!leaving])
  // The phone's own launch screen covers the start; it goes once the first real screen has been
  // drawn (Page `onPainted`: two frames after the first page has mounted), not when the data is
  // ready or the route has changed — both can be long before there is anything on screen. main.jsx
  // still drops it if a script dies before the app draws.
  const painted = useRef(false)
  const onPainted = useCallback(() => { if (painted.current) return; painted.current = true; handOverFromLaunchScreen() }, [])
  useEffect(() => { setNav(navigate) }, [navigate])
  // Android: Settings → Screen orientation (#821), this device's own choice.
  useEffect(() => { if (MOBILE) applyOrientation() }, [])
  const lastEditPath = useRef(loc.pathname)
  // Any in-app route exit, browser back included, returns to the persisted draft and asks for a
  // save decision. Reload needs no prompt because the draft itself is already in local storage.
  useEffect(() => {
    const previous = lastEditPath.current
    lastEditPath.current = loc.pathname
    // The live store, not this render's S: a save that just closed the editor may not have
    // reached this render yet, and asking again would offer to delete the workout it saved.
    if (previous !== '/workout' || !useStore.getState().S.active?.editingWorkoutId || loc.pathname === '/workout') return
    const destination = loc.pathname + loc.search
    navigate('/workout', { replace: true })
    exitWorkoutEdit(() => navigate(destination, { replace: true }))
  }, [loc.pathname, loc.search, S.active?.editingWorkoutId, navigate])
  // A preset key, or the user's own colour as '#rrggbb' (lib/accent.js), already checked. A
  // seasonal theme's colours stand in for it while that theme shows, and only when chosen
  // (Settings → Look & Home → Seasonal themes); the saved accent itself is never touched.
  const accent = accentValue(S)
  useEffect(() => { applyPrefs(S.theme, accent) }, [S.theme, accent])
  // Settings → Icons: openGym's own or the emoji (components/Glyph.jsx, index.css .glyph).
  useEffect(() => { document.documentElement.dataset.icons = S.icons === 'emoji' ? 'emoji' : 'opengym' }, [S.icons])
  // Settings → Icons → your own streak flame and freeze: the tints around them come from their
  // colour (lib/streak-icons.js tintCss), one <style> per page, emptied on Reset to default.
  const ownTints = tintCss({ flameIcon: S.flameIcon, freezeIcon: S.freezeIcon })
  useEffect(() => {
    let el = document.getElementById('streak-icon-tints')
    if (!ownTints) { el?.remove(); return }
    if (!el) { el = document.createElement('style'); el.id = 'streak-icon-tints'; document.head.appendChild(el) }
    el.textContent = ownTints
  }, [ownTints])
  // Sounds of one's own (lib/user-sounds.js) are wanted at the end of a rest, maybe with no
  // network and the screen off: their files come down to this device as soon as they are known,
  // not when they are first played. A missing one plays the chime meanwhile.
  useEffect(() => {
    if (!ready || !Array.isArray(S.sounds) || !S.sounds.length) return
    import('./lib/user-sounds-files.js').then(m => m.ensureSoundFiles(S)).catch(() => {})
  }, [ready, S.sounds])
  // 'system' needs to react live if the OS theme flips while the app is open, not just on
  // the next mount — a fixed 'dark'/'light' choice never re-fires this since matchMedia
  // isn't consulted for those.
  useEffect(() => {
    if (S.theme !== 'system' || !window.matchMedia) return
    const mql = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = () => applyPrefs(S.theme, accent)
    mql.addEventListener('change', onChange)
    return () => mql.removeEventListener('change', onChange)
  }, [S.theme, accent])
  // Easy Pro 只有一种界面语言：简体中文。语言包在第一次绘制之前就加载好（main.jsx），档案里存的
  // 语言、浏览器语言都不再决定显示语言；这里只把页面的 lang 属性跟着语言包走。
  // Same shape as the language: a module-level display setting, pushed when it changes (#139).
  // The profile's weight step (Settings → Weight step, lib/weight-step.js) stands in for each lift's
  // default step. Set while the shell renders, before the screens under it work out a step, and
  // cheap enough to repeat. A step that needs two places (0.25) shows weights with two as well, or
  // 52.25 would read 52.3.
  applyProfileSteps(S)
  const ownStep = profileStep(S)
  useEffect(() => { setWeightDecimals(ownStep && stepPlaces(ownStep) >= 2 ? 2 : S.wdec) }, [S.wdec, ownStep])
  useEffect(() => { document.documentElement.lang = EASY_LANG }, [langV])
  // Forward navigation starts at the top; going back lands where you left off.
  // The position is recorded from scroll events rather than read at route
  // change, because by then a shorter page may already have clamped it.
  const pathRef = useRef(null)
  // iOS leaves the page displaced after the keyboard goes away (see lib/viewport-guard.js).
  useEffect(() => installViewportGuard(), [])
  // Click-drag a horizontal chip strip to scroll it sideways (lib/hchips.js) — on a desktop
  // browser there's otherwise no way to reach the filters past the edge.
  useEffect(() => installChipDrag(), [])
  // 一级页面之间的左右滑动（lib/easy-swipe-stations.js）：恢复 → 今日训练 → 周计划 → 数据。
  // 只在这四个站点页面上生效；边缘返回、标签条、训练页的记组滑动都不受影响。
  useEffect(() => {
    const el = document.getElementById('app')
    if (!el) return
    return installStationSwipe({ el, getPath: () => pathRef.current, navigate })
  }, [navigate])
  // Upstream's own push subscription hand-over and its device-link pairing are not here: both need
  // the upstream server, which this build does not have (lib/easy-policy.js). The effects that
  // used to ask for them only ever produced a rejected request on every signed-in start.
  useEffect(() => {
    const onScroll = () => {
      // Modals pins the body while a sheet is open; scrollY is 0 then, not a position.
      if (document.body.style.position === 'fixed') return
      scrollPositions.set(pathRef.current, window.scrollY)
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])
  // The edge swipe back (lib/edge-swipe-back.js) asks for the page it goes back to underneath
  // while the finger moves (`preview`), and says where it is going as it lets go (`returning`):
  // that page comes back where it was scrolled to.
  const [preview, setPreview] = useState(null)
  // The page an edge-swipe preview became (see isolateMain below).
  const [isolatedPath, setIsolatedPath] = useState(null)
  const returning = useRef(null)
  useEffect(() => {
    const on = e => {
      const d = e.detail || {}
      if ('commit' in d) returning.current = d.commit
      else setPreview(d.path || null)
    }
    window.addEventListener(BACK_PREVIEW_EVENT, on)
    return () => window.removeEventListener(BACK_PREVIEW_EVENT, on)
  }, [])
  // A tap on the page's own back button lands the same way. Its push used to open the page at the
  // top, so Stats scrolled down, then Structural balance and back, started over, while the swipe,
  // which presses this very button, came back to where it was. Capture phase, so this is known
  // before the button's own handler navigates.
  useEffect(() => {
    const onClick = e => {
      const to = e.target.closest?.('#app > .page:not(.under) [data-back]')?.getAttribute('data-back')
      if (to) returning.current = to
    }
    document.addEventListener('click', onClick, true)
    return () => document.removeEventListener('click', onClick, true)
  }, [])
  // Any navigation ends a preview: promoted (it is the page now) or not needed any more. Keyed on
  // the page that is on screen, not on the address: the promoted page is only the page once the
  // deferred render has landed, and the preview has to be there until then.
  useEffect(() => { setPreview(null) }, [shown.pathname])
  // The route each history entry showed, by the router's index for it (lib/nav.js): a back button
  // that walks history and the edge swipe back read it. Recorded from the real location, as soon
  // as the address changes.
  useLayoutEffect(() => { notePath(loc.pathname, loc.key, loc.search) }, [loc.pathname, loc.key, loc.search])
  useLayoutEffect(() => {
    const first = pathRef.current === null
    const previous = pathRef.current
    const samePath = previous === pageLoc.pathname
    pathRef.current = pageLoc.pathname
    if (returning.current && returning.current === pageLoc.pathname && !first) {
      returning.current = null
      const y = scrollPositions.get(pageLoc.pathname) || 0
      // Promoted from the preview it is laid out already: back at y in this same frame. A page
      // mounted fresh (no preview) needs its layout pass first, as a POP does.
      if (document.querySelector('#app > .page[data-promoted]')) { window.scrollTo(0, y); return }
      const frame = window.requestAnimationFrame(() => window.scrollTo(0, y))
      return () => window.cancelAnimationFrame(frame)
    }
    returning.current = null
    // Between two stations of the first level (the tab bar, the 今日/周计划 switch, a swipe): both
    // are still mounted in the page container, so each comes back to where it was scrolled to
    // instead of starting over at the top.
    if (!first && !samePath && isStationPath(pageLoc.pathname) && isStationPath(previous)) {
      window.scrollTo(0, scrollPositions.get(pageLoc.pathname) || 0)
      return
    }
    // A fresh load arrives as a POP with nothing remembered. It goes to the top like any new
    // route — now, not a frame later: that frame landed on top of a scroll a view made on mount
    // (the superset card centring its row, views/Workout.jsx), and a smooth scroll cut off by a
    // scrollTo is simply gone.
    // Remembered as the top too. When the window is at the top already no scroll event comes, and
    // a back to this page would land where an earlier visit had left it.
    if (navType !== 'POP' || first) { window.scrollTo(0, 0); scrollPositions.set(pageLoc.pathname, 0); return }
    // A POP that stays on the route we are on is not a back-navigation: it is the history
    // entry a sheet pushed (Modals.jsx, #63) being unwound as the sheet closes. Nothing new
    // mounted, Modals puts the page back where it was itself, and a view that scrolled on
    // purpose because the sheet closed — the workout list going to the current exercise after
    // ⋯ → Layout → List (#224) — must not be dragged back to a position recorded before that
    // scroll's event had even been dispatched.
    if (samePath) return
    const y = scrollPositions.get(pageLoc.pathname) || 0
    // the restored view needs a layout pass before it is tall enough to scroll to y
    const frame = window.requestAnimationFrame(() => window.scrollTo(0, y))
    return () => window.cancelAnimationFrame(frame)
  }, [pageLoc.pathname, navType])
  // bound to the workout, not to the route — checking Stats mid-session keeps the screen on
  // ...but not for ever: a workout left quiet for 15 min lets the screen lock (lib/wakelock-quiet.js)
  const resting = useUI(u => !!(u.timer && !u.timer.ready && !u.timer.paused) || !!(u.work && !u.work.paused))
  // a circuit clock counts too: an interval step can run 60 min untouched, and our release is global
  const circuitOn = useCircuit(c => !!c.run && !c.run.ended && c.run.paused == null)
  const quiet = useQuiet(S.active, resting || circuitOn)
  useWakeLock(wantsWakeLock(S) && !quiet)
  // A running workout has the whole screen (v1.3.11): no tab bar, and the rest bar docks to the
  // bottom edge in its place. Its header's ⌄ goes back to the app, where the tab bar's Resume
  // brings it back. Finishing stays in the workout's own header and list, not in a bottom button
  // (owner, 2026-10-14: the bottom Complete / Finish button of #563 is gone again).
  const inWorkout = loc.pathname === '/workout' && !!S.active
  // The page's own bottom reserve (index.css body.no-tabbar) follows the page that is on screen
  // as well, so that the address bar never moves the layout of a page that is still drawn.
  const inWorkoutShown = onScreen === '/workout' && !!S.active
  useEffect(() => {
    document.body.classList.toggle('no-tabbar', inWorkoutShown)
    return () => document.body.classList.remove('no-tabbar')
  }, [inWorkoutShown])
  // The chat owns the bottom of the screen as well: its composer sits where the tabs would be.
  // The first-launch card has no tabs either: they changed the route behind it.
  // Easy Pro's bar is the three first-level entries (恢复 → 训练 → 数据) and nothing else: a
  // second-level page or Settings has no bar under it, the way back is the page's own back button.

  const authed = user || isGuest
  const setupDone = authed && ready && !needsMobileOnboarding && !permSteps
  // Google Play: the one-time offer of sharper animations, once set up and not mid-workout.
  useAnimOffer(setupDone && !inWorkout)
  // A tapped NFC sticker (components/Nfc.jsx): one that opened the app waits for the setup.
  useNfcTagLinks(setupDone)
  // A friend's routine link (components/RoutineShare.jsx): the same wait for the setup.
  // Easy Pro offers no tour: no "How much app do you want?" chooser and no "Want a 1-minute
  // tour?" card over the first screen (the product rules ask for no mandatory tutorials and no
  // feature-count prompts). The tour is not even subscribed to here any more.
  useRoutineLinks(setupDone)

  const view = useCallback(l => {
    if (!authed) return <EasyEntry />
    if (needsMobileOnboarding) return <MobileOnboarding />
    if (permSteps) return <PermissionSteps />
    // The first-level pages are stations of one container (Stations): they stay mounted beside
    // each other instead of being unmounted and mounted again on every switch.
    if (isStationPath(l.pathname)) return <Stations loc={l} />
    return (
    <Routes location={l}>
      {/* The base's own home (weekly quota, check-in, its brand) is not part of Easy Pro: the three
          primary destinations are 恢复 / 训练 / 数据. Anything that still says "/home" — the
          settings back button, a stale link, a bookmark — lands on 训练. */}
      <Route path="/home" element={<Navigate to="/training" replace />} />
      <Route path="/recovery/muscles" element={<EasyRecoveryMuscles />} />
      <Route path="/recovery/muscle/:id" element={<EasyRecoveryMuscle />} />
      <Route path="/recovery/about" element={<EasyRecoveryAbout />} />
      <Route path="/gym-map" element={<EasyGymMap />} />
      <Route path="/data/analysis" element={<EasyAnalysis />} />
      <Route path="/data/body" element={<EasyDataBody />} />
      <Route path="/training-prefs" element={<EasyTrainingPrefs />} />
      <Route path="/sync" element={<EasySync />} />
      <Route path="/backup" element={<EasyBackup />} />
      <Route path="/xiaomi" element={<EasyXiaomi />} />
      <Route path="/health" element={<EasyHealth />} />
      <Route path="/migrate" element={<EasyMigrate />} />
      <Route path="/recover" element={<EasyRecover />} />
      <Route path="/account" element={<EasyAccount />} />
      <Route path="/profiles" element={<EasyProfiles />} />
      {/* 周计划站点（/plan）是训练页容器里的一个站点（Stations）；上游的完整计划页只作为「管理循环」的
          二级页留在 /plan/loop（循环计划的人才需要它）。 */}
      <Route path="/plan/loop" element={<Plan />} />
      <Route path="/plan/r/:id" element={<RoutineEdit />} />
      <Route path="/plan/programmes" element={<Programmes />} />
      <Route path="/plan/prog/:id" element={<ProgrammeEdit />} />
      <Route path="/workout" element={<Workout />} />
      <Route path="/stats" element={<Stats />} />
      <Route path="/history" element={<EasyHistory />} />
      <Route path="/library" element={<Library />} />
      <Route path="/muscles" element={<Muscles />} />
      {isOn(S, 'body') && <Route path="/progress-photos" element={<ProgressPhotos />} />}
      {isOn(S, 'body') && <Route path="/measurements" element={<Measurements />} />}
      {/* The upstream screens Easy Pro does not serve — the AI Coach, the community library, the
          instance admin dashboard, the trainer dashboard, the assistant connector and the MCP
          consent screen (lib/easy-policy.js) — have no route and no chunk in this build: their
          modules are no longer imported, so nothing of them is fetched, parsed or precached.
          A link to one of them falls through to the catch-all below. */}
      <Route path="/settings" element={<SettingsRoute />} />
      {/* Easy Pro 只有一套账户（数字账号 + 密码，lib/easy-account.js）：设置里的「账号」不再通向
          上游的「连接自托管服务器 / 通行密钥」页，任何落到那里的链接都改去统一账户页。 */}
      <Route path="/settings/account" element={<Navigate to="/account" replace />} />
      <Route path="/settings/:page" element={<SettingsRoute />} />
      <Route path="*" element={<Navigate to="/recovery" replace />} />
    </Routes>
    )
  }, [authed, needsMobileOnboarding, permSteps, S.modules, S.checkIn])
  const showPreview = !!preview && preview !== shown.pathname && authed && !needsMobileOnboarding && !permSteps
  // A page that was an edge-swipe preview keeps the preview's own Suspense boundary for as long as
  // it is the page: the boundary is part of its element tree, and taking it away would remount the
  // page's content — which is the one thing the preview is there to avoid.
  const isolateMain = (!!preview && preview === shown.pathname) || isolatedPath === shown.pathname
  // The page element is kept as long as nothing it is made of changes: a sheet opening or closing
  // pushes and pops a history entry (Modals.jsx) without the page changing, and a cloud sync
  // status or a timer tick must not send the whole page container through a render either.
  const page = useMemo(() => (
    <Page key={pageKey(pageLoc.pathname)} loc={pageLoc} render={view} motion={pageMotion(pathRef.current, pageLoc.pathname, navType)} isolate={isolateMain} onPromote={setIsolatedPath} onShown={onShown} onSettled={onSettled} onPainted={onPainted} />
  ), [pageLoc, isolateMain, navType, view, onShown, onSettled, onPainted])
  // Nothing is drawn yet (the data is still being read and nobody has signed in or chosen this
  // device): the start mark. Every hook has run by now, so the order stays the same when the page
  // appears.
  const atStart = !ready && !authed
  // A screen kept underneath belongs to a page that is on screen; nothing is, here.
  useEffect(() => { if (atStart) setLeaving(null) }, [atStart])
  if (atStart) return startMark

  return (
    <>
      {/* One page per route, keyed on it: a view that throws is contained, and switching tabs
          re-mounts the boundary, so the tab bar is always a way out. While an edge swipe back
          is under way the page it goes back to sits underneath (Page `under`), and as the swipe
          lands it simply stays: same key, same parent, so React keeps it instead of mounting
          the route again. */}
      {/* One Suspense boundary around the pages (see lazyView): a page whose module is still on its
          way keeps the page that is on screen. Its fallback is the start mark, which shows only
          when there is no page at all yet — a deep link straight to a page that loads on demand.
          The page an edge swipe back previews has a boundary of its own: a preview that is not
          there yet must not take the page on top of it away. */}
      <Suspense fallback={startMark}>
        <div id="app">
          {page}
          {/* The screen a push is arriving over (see `leaving`): the same page element it was a
              moment ago — same key, same parent, so React keeps it mounted — now underneath the
              page sliding in, until that page has covered it. Not while that page is the one on
              screen again (a back press in the middle of the slide): two children, one key. */}
          {leaving && pageKey(leaving.loc.pathname) !== pageKey(pageLoc.pathname) && <Page key={pageKey(leaving.loc.pathname)} loc={leaving.loc} render={view} leaving scrollY={scrollPositions.get(leaving.loc.pathname) || 0} />}
          {showPreview && <Page key={pageKey(preview)} loc={previewLoc(preview)} render={view} under isolate scrollY={scrollPositions.get(preview) || 0} />}
        </div>
      </Suspense>
      {/* Outside #app: the view's fade-in animates a transform, and a fixed element inside it
          would ride along with the page for the length of it. */}
      {/* 上游的「本机模式 / 登录」提示条：Easy Pro 的入口只有一套（数字账号 + 密码 / 本机模式），
          它要问的是上游服务器，这里没有，所以连组件都不进构建。 */}
      {/* Easy Pro keeps exactly three first-level entries (恢复 → 训练 → 数据); the upstream
          five-tab bar with its centre Start button is not rendered. Starting a workout lives
          inside 训练. */}
      {showTabs && <EasyTabBar />}
      {/* 回到顶部：二级页面没有底部导航，这个按钮照旧在（训练页除外）。 */}
      {authed && !needsMobileOnboarding && !permSteps && <ScrollTopButton off={loc.pathname === '/workout'} path={loc.pathname} />}
      <RestTimer />
      {/* A circuit's clock, the whole screen (lib/circuit.js): opened from its card in the workout. */}
      <CircuitPlayer />
      <Modals />
      <Toast />
      <TimerFlash />
      {/* 新手引导、季节性装饰、年度回顾：Easy Pro 的产品规则里没有这三样（lib/easy-policy.js 把
          motivation 与 seasonal 关掉，引导从不打开），它们不再挂在这里，模块与样式也不进构建。 */}
      {/* 双人训练条：只在用户主动开启双人训练、且正在进行训练时出现（复用现有训练页面）。 */}
      {authed && duoOn && <EasyDuoBar />}
    </>
  )
}

// The location the page underneath renders with: the entry it will be, when history knows it.
const previewLoc = pathname => ({ pathname, search: '', hash: '', state: null, key: keyBefore(pathname) || 'back-preview' })

/* One route's page. `under`: the page an edge swipe back is about to return to, drawn beneath
   the current one (index.css .page.under): fixed, at the scroll position it was left at, inert
   and hidden from assistive tech, so nothing in it can be tapped, focused or read out while it
   only shows. When the swipe lands it becomes the page in place (same element, same state, no
   second mount, no fade): the styles the gesture painted on it go, and App puts the window back
   at that scroll position in the same frame. `leaving`: the same thing for the other end of a
   push — the page that was on screen until the one sliding in over it has covered it. */
function Page({ loc, render, under = false, leaving = false, scrollY = 0, motion = 'fade', isolate = false, onPromote = null, onShown = null, onSettled = null, onPainted = null }) {
  const ref = useRef(null)
  const wasUnder = useRef(under)
  const wasLeaving = useRef(leaving)
  const arrival = useRef(motion)
  const promoted = wasUnder.current && !under
  useLayoutEffect(() => {
    // A page that was only kept underneath is told how it arrives when it becomes the page again
    // (a back press in the middle of a slide), and keeps it from then on.
    if (wasLeaving.current && !leaving) arrival.current = motion
    wasLeaving.current = leaving
  })
  useLayoutEffect(() => {
    if (under || !wasUnder.current) return
    const el = ref.current
    if (el) { el.style.transform = ''; el.style.transition = ''; el.style.visibility = '' }
    // The page it has become keeps the boundary it had as a preview (see isolateMain in Shell).
    onPromote?.(loc.pathname)
  }, [under])
  // The page says so the moment it is on screen, before the browser paints it: App keeps the
  // screen it replaces underneath while this one slides in over it. Only a page that really
  // mounted says it — a page whose module is still on its way has not got here yet, and the page
  // before it is still the one on screen.
  useLayoutEffect(() => {
    if (under || leaving) return
    onShown?.(loc, arrival.current)
  }, [loc])
  // …and when it has landed: the screen underneath comes away once the slide is over, while the
  // arriving page still covers the whole screen (index.css arrive-panel).
  useEffect(() => {
    if (under || leaving || !onSettled) return
    const el = ref.current
    const push = el?.getAnimations().find(a => String(a.animationName || '').startsWith('viewpush'))
    if (!push) { onSettled(); return }
    let done = false
    const finish = () => { if (!done) { done = true; onSettled() } }
    push.finished.then(finish, finish)
    // An animation that never reports its end (cancelled, or the tab was hidden): the page is on
    // screen by now either way.
    const timer = window.setTimeout(finish, 1200)
    return () => window.clearTimeout(timer)
  }, [])
  // The first screen that is really drawn (App.jsx: the phone's launch screen goes after it).
  // Two frames after the page mounted: the browser has painted it by then.
  useLayoutEffect(() => {
    if (under || leaving || !onPainted) return
    let second = 0
    const first = window.requestAnimationFrame(() => { second = window.requestAnimationFrame(() => onPainted()) })
    return () => { window.cancelAnimationFrame(first); window.cancelAnimationFrame(second) }
  }, [])
  // 'none' (lib/page-motion.js): the first-level pages, which are shown and hidden in place and
  // have nothing to arrive from. They get no animation class at all. A page that was only kept
  // underneath (`leaving`) is told how it arrives when it becomes the page again — a back press
  // in the middle of a slide — rather than keeping the class it was given while it was leaving.
  const how = wasLeaving.current && !leaving ? motion : arrival.current
  const motionClass = how === 'push' ? ' vpush' : how === 'pop' ? ' vpop' : how === 'none' ? '' : ' vfade'
  const body = <ErrorBoundary>{render(loc)}</ErrorBoundary>
  const aside = under || leaving
  return <div ref={ref} className={'page' + (under ? ' under' : leaving ? ' leaving' : wasUnder.current ? '' : motionClass)}
    data-path={loc.pathname} data-promoted={promoted ? '' : undefined}
    aria-hidden={aside || undefined} inert={aside || undefined}>
    <div className="page-in" style={aside && scrollY ? { transform: `translateY(${-scrollY}px)` } : undefined}>
      {/* The page an edge swipe back previews has a boundary of its own (`isolate`): a preview whose
          module is not there yet must not take the page on top of it away. The page itself uses the
          one boundary around #app, which keeps the page on screen while a new one loads. */}
      {isolate ? <Suspense fallback={null}>{body}</Suspense> : body}
    </div>
  </div>
}

export default function App() {
  const boot = useStore(s => s.boot)
  const ready = useStore(s => s.ready)
  useEffect(() => { boot() }, [boot])
  // Android system back — sheet, then page, then press-again-to-exit (see lib/back.js)
  useEffect(() => {
    let stop = null, gone = false
    initBackButton().then(fn => { if (gone) fn(); else stop = fn })
    return () => { gone = true; stop?.() }
  }, [])
  // iOS: swipe from the left edge for the page's own back button (lib/edge-swipe-back.js)
  useEffect(() => installEdgeSwipeBack(), [])
  // iPhone app with an Apple Watch, Android with Wear OS: the running workout goes to the watch,
  // its ticks come back (lib/watch-sync.js). Without a paired watch, nothing is sent. The Zepp OS
  // relay over the user's own server (lib/watch-relay.js) is not started: it needs the upstream
  // server, which this build does not have, and its settings page is off with it.
  useEffect(() => {
    let stop = null, gone = false
    if (MOBILE) startWatchSync({ useStore, useUI }).then(fn => { if (gone) fn(); else stop = fn })
    // A session started on the watch starts here as the phone's Start does, with the watch's id
    // and start time, and no weigh-in question (the lifter is at the watch, not here).
    const unbind = bindWatchAppActions({
      start: (ids, { bw = null, ...opts } = {}) => beginWorkout(ids, bw, opts),
      // The watch's weigh-in: logged as the phone's check-in logs one (today's replaces today's).
      weighIn: ({ w, at }) => useStore.getState().update(s => { logWeighIn(s, w, at) }),
      // The watch's daily check-in (#1535): stored on its day as the phone's own, unless that day has one.
      dailyForm: ({ form, at }) => {
        const d = isoOf(new Date(at))
        if (withWatchForm(useStore.getState().S.dayForm, d, form)) useStore.getState().update(s => { s.dayForm = withWatchForm(s.dayForm, d, form) || s.dayForm })
      },
      // The watch removed its copies of deleted workouts from Apple Health: the phone's removal
      // runs again, finds them gone and stops retrying them.
      healthDeleted: () => { import('./lib/health-sync.js').then(m => m.syncHealth(useStore.getState().S)).catch(() => {}) },
      patchSet: (where, fields, opts = {}) => useStore.getState().update(s => {
        patchSetIn(s, where, fields, stampWorkout, { ...opts, recount: w => { w.vol = workoutVolume(w) } })
      }),
      // A set from the watch for a row the running workout does not have (the exercise taken out
      // here meanwhile, a routine changed since the watch last heard): the workout gets the row with
      // the set in it, the exercise built as adding it by hand builds it. Not for an exercise this phone does not know.
      ensureSet: (where, fields) => {
        let ok = false
        useStore.getState().update(s => {
          ok = ensureWatchSet(s, where, exId => (EXIDX[exId] ? buildSessionEntry(s, exId, pickedExerciseConfig(exId, undefined, s), null, null) : null), fields)
        })
        return ok
      },
      // A set the watch's set menu added or took out (lib/watch-sync.js addWatchSet, removeWatchSet).
      edit: fn => { let ok = false; useStore.getState().update(s => { ok = !!fn(s) }); return ok },
      // "Keep going" on a watch's "Still training?": the phone counts as used in the workout, so the
      // watches' clocks start again (lib/watch-sync.js notePhoneOpen). The phone itself never asks.
      stillHere: at => notePhoneOpen(useStore.getState().S?.active?.id, at),
      // Ticks from the watch are the workout screen's to apply: it opens, and drains the queue.
      openWorkout: () => { if (!String(window.location.hash || '').startsWith('#/workout')) navToWorkout() },
    })
    return () => { gone = true; stop?.(); unbind() }
  }, [])
  // 没有「还在练吗？」这一套：手机不再为没记完的训练弹卡片、发通知或自动结束（lib/forgotten-phone.js
  // 不再启动）。没记完的训练就是训练首页上的那份清单，回来接着记；要保存时点「结束并保存」。
  // iPhone app on iOS 26+: the phone's own workout session when no Apple Watch app takes the
  // workout, so AirPods that measure the heart rate fill each set's, as the watch does (#818,
  // lib/phone-workout.js). Nothing on the web, on Android or on an older iOS.
  useEffect(() => {
    if (!MOBILE) return
    let stop = null, gone = false
    startPhoneWorkout({
      useStore, useUI,
      apply: patches => useStore.getState().update(s => {
        for (const { where, fields } of patches) patchSetIn(s, where, fields, stampWorkout, { recount: w => { w.vol = workoutVolume(w) } })
      }),
      watch: { status: watchStatus, claimed: watchClaimed, onClaim: onWatchClaim, prefs: readWatchPrefs, reported: readWatchStatus },
    }).then(fn => { if (gone) fn(); else stop = fn }).catch(() => {})
    return () => { gone = true; stop?.() }
  }, [])
  // Phone app: the Home Screen and Lock Screen widgets (lib/widgets.js, iPhone and Android) and
  // the workout's Live Activity (lib/live-activity.js, iPhone). Nothing at all on the web.
  useEffect(() => {
    if (!MOBILE) return
    const stops = [], gone = { v: false }
    const keep = fn => { if (gone.v) fn(); else stops.push(fn) }
    startWidgetSync({ useStore }).then(keep).catch(() => {})
    // Sets logged from the widget while the app was away (lib/widget-logger.js).
    startWidgetActions({ useStore }).then(keep).catch(() => {})
    startLiveActivitySync({ useStore, useUI, useCircuit }).then(keep).catch(() => {})
    return () => { gone.v = true; stops.forEach(fn => fn()) }
  }, [])
  // Phone app: a tap on a widget opens the screen it is about (lib/widget-links.js).
  useEffect(() => {
    if (!MOBILE) return
    let stop = null, gone = false
    startWidgetLinks({ getS: () => useStore.getState().S, nav, navToWorkout, startFlow, bwSheet, todayIds: todayRoutineIds, finishSheet: requestLiveFinish })
      .then(fn => { if (gone) fn(); else stop = fn }).catch(() => {})
    return () => { gone = true; stop?.() }
  }, [])
  // iPhone app: weigh-ins Siri logged while the app was closed (lib/voice.js), brought in once.
  useEffect(() => {
    if (!MOBILE) return
    let stop = null, gone = false
    startVoice({ useStore, toast: msg => useUI.getState().toast(msg) })
      .then(fn => { if (gone) fn(); else stop = fn }).catch(() => {})
    return () => { gone = true; stop?.() }
  }, [])
  // Phone app: a tap on the gym reminder (lib/gym-reminder.js) opens the Start screen, or the
  // workout already running. Nothing on the web. A place linked to an equipment profile makes that
  // gym the active one on the way (lib/gym-auto.js, #808).
  useEffect(() => {
    if (!MOBILE) return
    return onGymReminderOpen(() => {
      if (!String(window.location.hash || '').startsWith('#/workout')) navToWorkout()
      autoGymHere()
    })
  }, [])
  return <HashRouter><Shell /></HashRouter>
}
