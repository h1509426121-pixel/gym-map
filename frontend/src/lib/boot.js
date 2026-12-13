import { registerPlugin } from '@capacitor/core'

// The phone's own launch screen stays up until the app can draw, so the WebView starting up never
// shows as seconds of plain black (capacitor.config.json SplashScreen also drops it by itself
// after 8 s, should this never run). Easy Pro paints no boot screen of its own in front of the app.
export function handOverFromLaunchScreen() {
  try {
    if (!window.Capacitor?.isNativePlatform?.()) return
    registerPlugin('SplashScreen').hide({ fadeOutDuration: 180 }).catch(() => {})
  } catch { /* no plugin in this build: the launch screen goes on its own */ }
}
