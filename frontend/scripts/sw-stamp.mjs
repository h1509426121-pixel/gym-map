// What vite.config.js writes into the built public/sw.js. Kept here so the worker's tests can
// stamp a copy exactly the way a build does.

// Language, instruction, exercise-name and description packs: a few hundred kB each, and the
// worker keeps the one in use once it has loaded. Everything else that is split off and loaded on
// demand (the photo and video ingest, the QR reader, the local Coach) is small, and offline it was
// simply missing until the page had needed it once with a network: the first photo after an
// update, added at the gym, failed.
//
// Easy Pro 的界面语言固定为简体中文（lib/easy-defaults.js 的 EASY_LANG）：运行时只会取中文的界面
// 文字、动作名、动作步骤与动作说明（英文那两份只在某个动作没有中文时作回退）。所以这里按「这个构建
// 真正会加载的语言」决定离线预缓存的范围——其余语言包仍然进构建产物（语言包同步检查要用），只是不再
// 在第一次访问时下载。
const PACK = /[\\/]src[\\/](?:locales|instr|exercise-names|exercise-desc)[\\/]/
// 中文步骤与中文说明每个用户都会用到，离线第一次打开动作详情就要有，所以保留在预缓存里。
// 英文回退包不预缓存（77 个动作没有中文步骤、19 个没有中文说明），用到时现取。
const KEEP = /[\\/]src[\\/](?:instr|exercise-desc)[\\/]zh\.js$/

/** The built files the worker fetches at install besides what index.html names: every chunk and
 *  stylesheet but the packs, as './assets/…' the way index.html writes them. */
export function lazyAssets(bundle) {
  const out = []
  for (const [file, item] of Object.entries(bundle)) {
    if (!/\.(?:js|css)$/.test(file)) continue
    const ids = item.type === 'chunk' ? (item.moduleIds?.length ? item.moduleIds : Object.keys(item.modules || {})) : []
    if (ids.length && ids.every(id => PACK.test(id) && !KEEP.test(id))) continue
    out.push('./' + file)
  }
  return out.sort()
}

/** The worker with its build stamp and its list in place of the two placeholders. */
export function stampSw(source, { stamp, lazy = [] }) {
  return source
    .replace('__BUILD__', () => stamp)
    .replace("'__LAZY__'", () => JSON.stringify(JSON.stringify(lazy)))
}
