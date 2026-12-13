"""真实浏览器性能实测：冷启动、一级页面首次/再次进入、切换、滑动、二级页、弹窗。

用实际构建产物跑（与发布闸门同一个静态服务方式），全部非本地请求被拦截并计数，不碰生产。
跑法：python scripts/ci/perf-measure.py frontend/dist [输出.json] [--throttle 4] [--width 390 --height 844]

记录的指标（每个动作一段）：
  lateness      动作开始 → 目标内容可见（ms，页面内 performance.now() 计时）
  blankFrames   动作期间 #app 里没有任何可见内容的帧数（整屏空白）
  translucent   有内容但页面不透明度 < 99% 的帧数（整屏淡入）
  mounts        该动作期间新建的 .page 根节点数（重新挂载次数）
  longMax/longN 动作期间的长任务（>50 ms）最大时长与个数
  cls           动作期间的累计布局偏移
"""
import functools
import http.server
import json
import os
import pathlib
import sys
import threading
import time

from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(sys.argv[1]).resolve()
OUT = pathlib.Path(sys.argv[2]).resolve() if len(sys.argv) > 2 and not sys.argv[2].startswith("--") else None
ARGS = sys.argv[3:] if len(sys.argv) > 2 and not sys.argv[2].startswith("--") else sys.argv[2:]


def opt(name, default):
    if name in ARGS:
        return ARGS[ARGS.index(name) + 1]
    return default


THROTTLE = int(opt("--throttle", "4"))
WIDTH = int(opt("--width", "390"))
HEIGHT = int(opt("--height", "844"))
WORKOUTS = int(opt("--workouts", "400"))

# 页面内探针：逐帧采样 + 长任务 + 布局偏移 + .page 根节点新建计数。
PROBE = r"""
(() => {
  const P = window.__perf = { long: [], mounts: {}, sheets: 0, cls: 0, armed: null, pending: null, steps: [] };
  try { new PerformanceObserver(l => { for (const e of l.getEntries()) P.long.push([Math.round(e.startTime), Math.round(e.duration)]) }).observe({ entryTypes: ['longtask'] }) } catch (e) {}
  try { new PerformanceObserver(l => { for (const e of l.getEntries()) if (!e.hadRecentInput) P.cls += e.value }).observe({ entryTypes: ['layout-shift'] }) } catch (e) {}
  const seen = new WeakSet()
  const mo = new MutationObserver(muts => {
    for (const m of muts) for (const n of m.addedNodes) {
      if (!(n instanceof Element)) continue
      const pages = n.matches?.('#app > .page') ? [n] : [...(n.querySelectorAll?.('#app > .page') || [])]
      for (const p of pages) { if (seen.has(p)) continue; seen.add(p); const k = p.getAttribute('data-path') || '?'; P.mounts[k] = (P.mounts[k] || 0) + 1 }
      if (n.matches?.('#modal-root') || n.querySelector?.('#modal-root')) P.sheets++
    }
  })
  const start = () => mo.observe(document.documentElement, { childList: true, subtree: true })
  if (document.documentElement) start(); else document.addEventListener('DOMContentLoaded', start)
  const visible = el => {
    if (!el) return false
    const r = el.getBoundingClientRect()
    if (r.height <= 0 || r.width <= 0) return false
    const cs = getComputedStyle(el)
    return cs.visibility !== 'hidden' && cs.display !== 'none' && +cs.opacity > 0.01
  }
  const hit = sel => [...document.querySelectorAll(sel)].some(visible)
  // #app 里有没有任何可见内容（整屏空白 = 没有；启动层的品牌标也算「有内容」）。
  const anyContent = () => {
    const app = document.getElementById('app')
    if (!app) return false
    for (const el of app.children) {
      if (!visible(el)) continue
      if ((el.textContent || '').trim().length > 0) return true
      if (el.querySelector('svg, img')) return true
    }
    return false
  }
  const loop = () => {
    const t = performance.now()
    const a = P.armed
    if (a) {
      const ok = a.sel ? hit(a.sel) : hit('#app > .page')
      const pages = [...document.querySelectorAll('#app > .page')].filter(visible)
      const op = pages.length ? Math.max(...pages.map(p => +getComputedStyle(p).opacity)) : 0
      const full = anyContent()
      a.frames.push([Math.round(t), ok ? 1 : 0, Math.round(op * 100), full ? 1 : 0])
      if (ok && a.tVisible == null) a.tVisible = Math.round(t)
    }
    requestAnimationFrame(loop)
  }
  requestAnimationFrame(loop)
  const arm = (label, sel, t0) => { P.armed = { label, sel, t0: t0 ?? performance.now(), frames: [], tVisible: null, cls0: P.cls, long0: P.long.length, mounts0: { ...P.mounts }, res0: performance.getEntriesByType('resource').length } }
  P.arm = arm
  // 下一次点击（或触摸）真正发生的那一刻才开始计时，不把自动化工具的等待算进去。
  P.prepare = (label, sel, on) => { P.pending = { label, sel, on: on || 'click' } }
  const fire = on => e => { const p = P.pending; if (!p || p.on !== on) return; P.pending = null; arm(p.label, p.sel, performance.now()) }
  document.addEventListener('click', fire('click'), true)
  document.addEventListener('touchstart', fire('touchstart'), { capture: true, passive: true })
  document.addEventListener('touchend', fire('touchend'), { capture: true, passive: true })
  P.disarm = () => {
    const a = P.armed
    P.armed = null
    if (!a) return null
    const long = P.long.slice(a.long0)
    const mounts = {}
    for (const k of Object.keys(P.mounts)) { const d = P.mounts[k] - (a.mounts0[k] || 0); if (d) mounts[k] = d }
    const res = performance.getEntriesByType('resource').slice(a.res0)
    const out = {
      label: a.label,
      lateness: a.tVisible == null ? null : Math.round(a.tVisible - a.t0),
      frames: a.frames.length,
      emptyFrames: a.frames.filter(f => !f[3]).length,
      pendingFrames: a.frames.filter(f => !f[1]).length,
      translucent: a.frames.filter(f => f[1] && f[2] < 99).length,
      mounts,
      longMax: long.length ? Math.max(...long.map(l => l[1])) : 0,
      longN: long.length,
      cls: +(P.cls - a.cls0).toFixed(4),
      reqs: res.length,
      bytes: res.reduce((n, r) => n + (r.encodedBodySize || 0), 0),
    }
    P.steps.push(out)
    return out
  }
  P.resources = () => performance.getEntriesByType('resource').map(e => [e.name.replace(location.origin, ''), e.initiatorType, e.encodedBodySize || 0])
  // 冷启动 / 热启动：导航开始就是 t0（performance.now() 的零点）。
  arm(sessionStorage.getItem('__perf_auto_label') || 'cold-start', '#app > .page h1', 0)
})()
"""

EX_IDS = ["0027", "0293", "0499", "0861", "4133", "10189"]

# 种子数据在页面里生成：日期以浏览器自己的「今天」为准，跨时区一致。
SEED = r"""
(() => {
  const N = %d, EX = %s;
  const now = new Date();
  const iso = d => d.toISOString().slice(0, 10);
  const today = iso(now), weekday = now.getDay();
  const day = k => { const x = new Date(now); x.setDate(x.getDate() - k); return iso(x) };
  const workouts = [];
  for (let i = 0; i < N; i++) {
    const entries = EX.slice(0, 5).map((ex, j) => ({
      id: ex, target: { id: ex },
      sets: [0, 1, 2].map(() => ({ w: 40 + (i %% 20) + j * 5, r: 8, done: true, ts: 1700000000000 + i * 1000 })),
    }));
    workouts.push({ id: 'w-' + i, d: day(i * 2 + 1), start: 1700000000000 + i * 1000, end: 1700003600000 + i * 1000,
      name: i %% 2 ? '拉背' : '推胸', routineIds: ['r1'], entries, vol: 12000, dur: 3600 });
  }
  const routine = { id: 'r1', name: '推胸', emoji: 'arm', ex: EX.slice(0, 5).map(ex => ({ id: ex, sets: 3, reps: 8, weight: 60 })) };
  // start: 0 → 底部导航不把它当成「进行中的训练」而跳进训练页（lib/EasyTabBar），一级页面照常切换。
  const live = { id: 'a1', d: today, start: 0, routineIds: ['r1'], name: '推胸', cur: 0,
    entries: EX.slice(0, 5).map(ex => ({ id: ex, target: { id: ex, sets: 3, reps: 8, weight: 60 },
      sets: [0, 1, 2].map(() => ({ w: 60, r: 8, done: false })) })) };
  const bodyweight = []; for (let i = 0; i < 120; i++) bodyweight.push({ d: day(i * 3), w: Math.round((70 - i * 0.02) * 10) / 10, t: 0 });
  const measurements = []; for (let i = 0; i < 60; i++) measurements.push({ d: day(i * 7), bodyfat: Math.round((15 + i * 0.01) * 10) / 10, t: 0 });
  const venue = { venue: { name: '二楼健身房', basemap: { kind: 'none' },
    items: Array.from({ length: 12 }, (_, i) => ({ id: 'eq-' + i, label: '器械' + i, kind: 'machine', x: 40 + i * 30, y: 120, w: 120, h: 80, exIds: [EX[i %% EX.length]] })) } };
  const S = { unit: 'kg', lang: 'zh', theme: 'dark', routines: [routine], week: { [String(weekday)]: ['r1'] },
    workouts, active: live, gymMaps: venue, bodyweight, measurements };
  localStorage.setItem('gym_guest', '1');
  localStorage.setItem('gym_state_v1', JSON.stringify(S));
})()
""" % (WORKOUTS, json.dumps(EX_IDS))


def main():
    class Handler(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a):
            pass

    import tempfile
    with tempfile.TemporaryDirectory() as root:
        pathlib.Path(root, "gym-map").symlink_to(ROOT)
        handler = functools.partial(Handler, directory=root)
        with http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler) as server:
            threading.Thread(target=server.serve_forever, daemon=True).start()
            url = f"http://127.0.0.1:{server.server_port}/gym-map/"
            with sync_playwright() as pw:
                browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH") or None,
                                             args=["--disable-dev-shm-usage"])
                context = browser.new_context(viewport={"width": WIDTH, "height": HEIGHT}, is_mobile=True, has_touch=True,
                                              locale="zh-CN", service_workers="block")
                page = context.new_page()
                page.add_init_script(PROBE)
                page.add_init_script(SEED)
                cdp = context.new_cdp_session(page)
                if THROTTLE > 1:
                    cdp.send("Emulation.setCPUThrottlingRate", {"rate": THROTTLE})
                blocked, errors = [], []
                page.on("request", lambda r: blocked.append(r.url) if not r.url.startswith(url) else None)
                page.on("pageerror", lambda e: errors.append(str(e)))

                def wait_visible(sel, timeout=20000):
                    # 与页面内探针同一条「可见」口径：隐藏着的站点（display:none）不算。
                    page.wait_for_function(
                        "s => [...document.querySelectorAll(s)].some(el => { const r = el.getBoundingClientRect();"
                        " if (r.height <= 0 || r.width <= 0) return false; const c = getComputedStyle(el);"
                        " return c.visibility !== 'hidden' && c.display !== 'none' && +c.opacity > 0.01 })",
                        arg=sel, timeout=timeout)

                def step(label, sel, action, wait_sel=None, on="click", settle=120):
                    page.evaluate("([l, s, o]) => window.__perf.prepare(l, s, o)", [label, sel, on])
                    action()
                    wait_visible(wait_sel or sel)
                    page.wait_for_timeout(settle)
                    out = page.evaluate("() => window.__perf.disarm()")
                    return out

                def swipe(dx=-260, y=420):
                    cdp.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": [{"x": 320, "y": y}]})
                    for i in range(1, 7):
                        cdp.send("Input.dispatchTouchEvent", {"type": "touchMove", "touchPoints": [{"x": 320 + dx * i / 6, "y": y}]})
                    cdp.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})

                t_wall = time.time()
                page.goto(url + "#/recovery")
                wait_visible('#app > .page[data-path="/recovery"] h1', timeout=30000)
                page.wait_for_timeout(300)
                cold = page.evaluate("() => window.__perf.disarm()")
                steps = [cold]

                P = lambda p: f'#app > .page[data-path="{p}"] h1'
                steps.append(step("training#1", P("/training"), lambda: page.click('[data-tab="training"]')))
                steps.append(step("plan#1", P("/plan"), lambda: page.click('.ep-switch [data-switch="week"]')))
                steps.append(step("training#2", P("/training"), lambda: page.click('.ep-switch [data-switch="today"]')))
                steps.append(step("data#1", P("/data"), lambda: page.click('[data-tab="data"]')))
                steps.append(step("recovery#2", P("/recovery"), lambda: page.click('[data-tab="recovery"]')))
                steps.append(step("training#3", P("/training"), lambda: page.click('[data-tab="training"]')))
                steps.append(step("plan#2", P("/plan"), lambda: page.click('.ep-switch [data-switch="week"]')))
                steps.append(step("data#2", P("/data"), lambda: page.click('[data-tab="data"]')))
                # 滑动：手势本身由自动化逐点发出，计时从松手（提交）那一刻算起。
                steps.append(step("swipe data→plan", P("/plan"), lambda: swipe(dx=260), on="touchend"))
                steps.append(step("swipe plan→training", P("/training"), lambda: swipe(dx=260), on="touchend"))
                steps.append(step("swipe training→recovery", P("/recovery"), lambda: swipe(dx=260), on="touchend"))
                steps.append(step("swipe recovery→training", P("/training"), lambda: swipe(dx=-260), on="touchend"))
                steps.append(step("swipe training→plan", P("/plan"), lambda: swipe(dx=-260), on="touchend"))
                steps.append(step("swipe plan→data", P("/data"), lambda: swipe(dx=-260), on="touchend"))
                # 二级页：地图（训练）
                page.click('[data-tab="training"]')
                wait_visible(P("/training"))
                steps.append(step("gym-map#1", P("/gym-map"), lambda: page.click('.ep-training [aria-label="器械地图"]')))
                steps.append(step("gym-map back", P("/training"), lambda: page.click(".ep-back")))
                steps.append(step("gym-map#2", P("/gym-map"), lambda: page.click('.ep-training [aria-label="器械地图"]')))
                steps.append(step("gym-map back#2", P("/training"), lambda: page.click(".ep-back")))
                # 二级页：历史、身体数据（数据）
                page.click('[data-tab="data"]')
                wait_visible(P("/data"))
                steps.append(step("history#1", P("/history"), lambda: page.click('.ep-data .ep-row:has-text("训练历史")')))
                steps.append(step("history back", P("/data"), lambda: page.click(".ep-back")))
                steps.append(step("history#2", P("/history"), lambda: page.click('.ep-data .ep-row:has-text("训练历史")')))
                steps.append(step("history back#2", P("/data"), lambda: page.click(".ep-back")))
                steps.append(step("body#1", P("/data/body"), lambda: page.click('.ep-data [aria-label="身体数据"] .ep-data-heading')))
                steps.append(step("body back", P("/data"), lambda: page.click(".ep-back")))
                steps.append(step("body#2", P("/data/body"), lambda: page.click('.ep-data [aria-label="身体数据"] .ep-data-heading')))
                steps.append(step("body back#2", P("/data"), lambda: page.click(".ep-back")))
                # 设置
                page.click('[data-tab="training"]')
                wait_visible(P("/training"))
                steps.append(step("settings#1", '#app > .page[data-path="/settings"] :is(h1,h2,.sect-t)',
                                  lambda: page.click('.ep-training [aria-label="设置"]')))
                steps.append(step("settings back", P("/training"), lambda: page.click(".ep-settings-close")))
                steps.append(step("settings#2", '#app > .page[data-path="/settings"] :is(h1,h2,.sect-t)',
                                  lambda: page.click('.ep-training [aria-label="设置"]')))
                steps.append(step("settings back#2", P("/training"), lambda: page.click(".ep-settings-close")))
                # 弹窗：记组面板首次与再次
                steps.append(step("set-sheet#1", ".sheet", lambda: page.click(".ep-today-row")))
                steps.append(step("set-sheet close#1", '.ep-today-row', lambda: page.get_by_role("button", name="完成", exact=True).click(), settle=500))
                steps.append(step("set-sheet#2", ".sheet", lambda: page.click(".ep-today-row")))
                steps.append(step("set-sheet close#2", '.ep-today-row', lambda: page.get_by_role("button", name="完成", exact=True).click(), settle=500))
                # 热启动前先记下这一轮（冷启动 + 所有动作）的累计值。
                cumulative = page.evaluate("""() => ({
                  long: window.__perf.long, mounts: window.__perf.mounts, sheets: window.__perf.sheets, cls: window.__perf.cls,
                  resources: window.__perf.resources(), pages: document.querySelectorAll('#app > .page').length,
                  nav: (() => { const n = performance.getEntriesByType('navigation')[0]; return n ? { dcl: Math.round(n.domContentLoadedEventEnd), load: Math.round(n.loadEventEnd), fcp: Math.round((performance.getEntriesByName('first-contentful-paint')[0] || {}).startTime || 0) } : null })(),
                })""")
                # 热启动：同一标签页重载（HTTP 缓存已热），测的是启动链路本身。
                page.evaluate("sessionStorage.setItem('__perf_auto_label','warm-start')")
                page.reload()
                wait_visible('#app > .page h1', timeout=30000)
                page.wait_for_timeout(300)
                steps.append(page.evaluate("() => window.__perf.disarm()"))

                final = cumulative
                js = [r for r in final["resources"] if r[1] in ("script", "link") or r[0].endswith(".js")]
                report = {
                    "throttle": THROTTLE, "viewport": [WIDTH, HEIGHT], "workouts": WORKOUTS,
                    "wall": round(time.time() - t_wall, 2),
                    "steps": steps,
                    "nav": final["nav"],
                    "longTasks": {"n": len(final["long"]), "max": max([l[1] for l in final["long"]] or [0]),
                                  "total": sum(l[1] for l in final["long"])},
                    "mounts": final["mounts"], "sheetOpens": final["sheets"], "cls": round(final["cls"], 4),
                    "requests": {"total": len(final["resources"]), "js": len(js),
                                 "jsBytes": sum(r[2] for r in js), "blockedExternal": len(blocked)},
                    "keptPages": final["pages"], "errors": errors[:10],
                }
                browser.close()

    print(f"{'step':24} {'late':>6} {'empty':>5} {'pend':>5} {'trans':>5} {'mounts':>6} {'longMax':>7} {'longN':>5} {'cls':>7} {'reqs':>5} {'kB':>7}")
    for s in steps:
        if not s:
            continue
        print(f"{s['label'][:24]:24} {str(s['lateness']):>6} {s['emptyFrames']:>5} {s['pendingFrames']:>5} {s['translucent']:>5} "
              f"{str(sum(s['mounts'].values())):>6} {s['longMax']:>7} {s['longN']:>5} {s['cls']:>7} {s['reqs']:>5} {round(s['bytes'] / 1024):>7}")
    print(json.dumps({k: v for k, v in report.items() if k != "steps"}, ensure_ascii=False, indent=1))
    if OUT:
        OUT.write_text(json.dumps(report, ensure_ascii=False, indent=1))
    return 0


if __name__ == "__main__":
    sys.exit(main())
