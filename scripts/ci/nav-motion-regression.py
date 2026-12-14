"""真实浏览器回归：全局页面导航与动效统一（用实际构建产物跑）。

覆盖：
  * 进入 / 返回方向：每条实际可达的二级、三级路由的进场类（vpush / vpop / vfade / 无）与真实跑起来的动画
  * openGym 基准页（关于 / 隐私与安全 / 外观）行为不变
  * 滚动位置恢复、表单状态保留、同一页面从不同入口进入并返回原页面
  * 首次进入与重复进入（慢网络下模块在路上）：不白屏、不闪屏、不二次渲染、不重复动画
  * 左上角返回、浏览器后退（安卓系统返回走同一条历史）、边缘侧滑返回与取消、连续快速点击、手势取消
  * 一级页面切换与今日 / 周计划手势、减少动态效果
  * 核心功能（记组、健康记录）不受影响；全程无页面错误
账户请求全部由本地替身应答，不碰生产。

用法：python scripts/ci/nav-motion-regression.py frontend/dist
"""
import functools
import http.server
import os
import pathlib
import sys
import threading

from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(sys.argv[1]).resolve()
ONLY = [name for name in os.getenv("NAV_ONLY", "").split(",") if name]   # scenario_baseline,scenario_core …
results = []

# One record per animation frame: which page element is on top, how it is transformed, what is
# animating on it, and whether it has content. A change of page element is a mount; frames with no
# content are blank frames.
SAMPLER = """
window.__frames = [];
(() => {
  let last = null;
  const tick = () => {
    const el = document.querySelector('#app > .page:not(.under)');
    if (el !== last) {
      last = el;
      window.__frames.push({ t: performance.now(), mount: true, path: el ? el.dataset.path : null, cls: el ? el.className : null });
    }
    if (el) {
      const cs = getComputedStyle(el);
      const m = new DOMMatrixReadOnly(cs.transform === 'none' ? '' : cs.transform);
      window.__frames.push({
        t: performance.now(), path: el.dataset.path, tx: Math.round(m.m41), ty: Math.round(m.m42), o: Number(cs.opacity),
        anim: el.getAnimations().map(a => a.animationName).join(','), kids: (el.querySelector('.page-in') || {}).childElementCount || 0,
      });
    } else {
      window.__frames.push({ t: performance.now(), none: true });
    }
    if (window.__frames.length > 8000) window.__frames.splice(0, 4000);
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
})();
"""

TOP = "#app > .page:not(.under)"
BACK = f"{TOP} [data-back]:visible"
IPHONE = ("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) "
          "Version/17.0 Mobile/15E148 Safari/604.1")
STANDALONE = "Object.defineProperty(navigator, 'standalone', { get: () => true })"


def check(name, fn):
    try:
        fn()
        results.append((name, True, ""))
    except Exception as error:  # noqa: BLE001 - 验收脚本把失败原因原样带出来
        lines = [line for line in str(error).splitlines() if line.strip()][:4] or [error.__class__.__name__]
        results.append((name, False, " / ".join(lines)[:400]))


class Handler(http.server.SimpleHTTPRequestHandler):
    def translate_path(self, path):
        path = path.split("?", 1)[0].split("#", 1)[0]
        if path.startswith("/gym-map/"):
            path = path[len("/gym-map"):]
        return super().translate_path(path or "/")

    def log_message(self, *args):
        pass


class Session:
    """One browser context with the app in local mode, plus the navigation helpers the checks share."""

    def __init__(self, browser, url, errors, init=None, **options):
        self.url = url
        self.context = browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True,
                                          locale="zh-CN", service_workers="block", **options)
        self.page = self.context.new_page()
        self.page.add_init_script(SAMPLER)
        if init:
            self.page.add_init_script(init)
        self.page.on("pageerror", lambda error: errors.append(str(error)))
        self.page.route("**/*", lambda route: route.continue_() if route.request.url.startswith(url) else route.abort())
        self.page.goto(url)
        self.page.get_by_role("button", name="本机模式进入").click()
        self.page.wait_for_selector(f"{TOP} .page-in > *", state="attached", timeout=10000)
        self.page.wait_for_timeout(500)
        self.reduced = self.page.evaluate("matchMedia('(prefers-reduced-motion: reduce)').matches")
        self.mark = self.page.evaluate("performance.now()")

    def close(self):
        self.context.close()

    # ---- what is on screen ----
    def row(self, text):
        return self.page.locator(f'{TOP} button:has-text("{text}"):visible').first

    def back(self):
        return self.page.locator(BACK).first

    def hash(self):
        return self.page.evaluate("location.hash")

    def idx(self):
        return self.page.evaluate("history.state ? history.state.idx : null")

    def scroll_y(self):
        return self.page.evaluate("window.scrollY")

    def mark_now(self):
        self.mark = self.page.evaluate("performance.now()")

    def segment(self):
        """The frames since the last mark, as the pages that were mounted and how each one moved."""
        return self.page.evaluate("""mark => {
          const frames = window.__frames.filter(f => f.t > mark);
          const out = [];
          for (const f of frames) {
            if (f.mount) out.push({ path: f.path, cls: f.cls, at: Math.round(f.t - mark), tx: [], ty: [], o: [], anims: new Set(), blank: 0, none: 0 });
            const s = out[out.length - 1];
            if (!s || f.mount) continue;
            if (f.none) { s.none++; continue; }
            s.tx.push(f.tx); s.ty.push(f.ty); s.o.push(f.o);
            for (const a of f.anim.split(',')) if (a) s.anims.add(a);
            if (!f.kids) s.blank++;
          }
          return out.map(s => ({ path: s.path, cls: s.cls, at: s.at, n: s.tx.length, maxTx: Math.max(0, ...s.tx), minTx: Math.min(0, ...s.tx),
            maxTy: Math.max(0, ...s.ty), minO: Math.min(1, ...s.o), anims: [...s.anims], blank: s.blank, none: s.none }));
        }""", self.mark)

    def arrive(self, path, cls, where, keep=False):
        """Wait for `path` to be the one page on screen; check how it arrived and that it moved that way.

        `path` ending in '/' matches by prefix (a routine or a muscle has an id). `keep`: the page
        before it may stay on screen while its module is on its way (first entry, slow network).
        Only the page on screen counts: a first-level page opened before stays mounted underneath
        a second-level one (App.jsx parks it hidden), so `#app` can hold more than one `.page`.
        """
        self.page.wait_for_function("""path => {
          const pages = [...document.querySelectorAll('#app > .page:not(.under)')];
          return pages.length === 1 && pages[0].dataset.path.startsWith(path);
        }""", arg=path, timeout=10000)
        self.page.wait_for_timeout(650)          # the longest animation is .38s: let it finish, then read the frames
        segs = self.segment()
        self.mark_now()
        want = "page" if cls is None else f"page {cls}"
        here = [s for s in segs if (s["path"] or "").startswith(path)]
        for s in segs:
            assert s["blank"] == 0 and s["none"] == 0, f"{where}: {s['path']} 有 {s['blank']} 帧空白、{s['none']} 帧没有页面"
        if not here:
            # A first-level page shown in place: the page container is not mounted again.
            assert cls is None, f"{where}: 没有挂载 {path}（{[s['path'] for s in segs]}）"
            return None
        assert len(here) == 1, f"{where}: {path} 挂载了 {len(here)} 次"
        if not keep:
            assert len(segs) == 1, f"{where}: 页面挂载了 {len(segs)} 次（{[s['path'] for s in segs]}），应只挂载一次"
        last = here[0]
        assert last["cls"] == want, f"{where}: 进场类是 {last['cls']!r}，应为 {want!r}"
        if self.reduced:
            assert not last["anims"], f"{where}: 减少动态效果时不该有动画（{last['anims']}）"
            return last
        if cls == "vpush":
            assert "viewpush" in last["anims"], f"{where}: 没有 viewpush 动画（{last['anims']}）"
            assert last["maxTx"] > 40, f"{where}: 没有从右侧滑入（最大位移 {last['maxTx']}px）"
        elif cls == "vpop":
            assert "viewpop" in last["anims"], f"{where}: 没有 viewpop 动画（{last['anims']}）"
            assert last["minTx"] < -20, f"{where}: 没有从左侧滑入（最小位移 {last['minTx']}px）"
        elif cls == "vfade":
            assert "viewfade" in last["anims"], f"{where}: 没有 viewfade 动画（{last['anims']}）"
            assert last["minO"] < 1 or last["maxTy"] > 0, f"{where}: 没有淡入"
        else:
            assert not last["anims"] and last["maxTx"] == 0 and last["minTx"] == 0, f"{where}: 一级页面不该有进场动画（{last['anims']}）"
        return last

    # ---- moving ----
    def open(self, text, path, cls, where=None):
        self.mark_now()
        self.row(text).click()
        return self.arrive(path, cls, where or f"点「{text}」")

    def tap_back(self, path, cls, where=None):
        self.mark_now()
        self.back().click()
        return self.arrive(path, cls, where or "左上角返回")

    def browser_back(self, path, cls, where=None):
        self.mark_now()
        self.page.go_back()
        return self.arrive(path, cls, where or "浏览器后退")

    def tab(self, key, path):
        self.mark_now()
        self.page.locator(f'#tabbar button[data-tab="{key}"]').click()
        self.arrive(path, None, f"底栏 {key}")

    def settings(self):
        self.mark_now()
        self.page.locator('#app [aria-label="设置"]:visible').first.click()
        self.arrive("/settings", "vpush", "打开设置")

    def account(self):
        self.mark_now()
        self.page.locator(f"{TOP} .sp-acct:visible").first.click()
        self.arrive("/account", "vpush", "点个人资料卡")

    def settle(self, ms=450):
        self.page.wait_for_timeout(ms)

    def touch(self, points):
        """A finger drag through `points` ((x, y) or (x, y, pause ms)), as real touch events. The
        finger stays down until release(cdp)."""
        cdp = self.context.new_cdp_session(self.page)
        x, y = points[0][0], points[0][1]
        cdp.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": [{"x": x, "y": y}]})
        for p in points[1:]:
            self.page.wait_for_timeout(p[2] if len(p) > 2 else 18)
            cdp.send("Input.dispatchTouchEvent", {"type": "touchMove", "touchPoints": [{"x": p[0], "y": p[1]}]})
        return cdp

    def release(self, cdp):
        cdp.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})
        cdp.detach()


def scenario_baseline(browser, url, errors):
    """openGym 的基准三页：进入从右滑入、返回从左滑回，行为与统一前一致。"""
    s = Session(browser, url, errors)
    try:
        s.settings()
        for title, path in [("关于", "/settings/about"), ("隐私与安全", "/settings/privacy"), ("外观", "/settings/look")]:
            s.open(title, path, "vpush")
            s.tap_back("/settings", "vpop")
    finally:
        s.close()


def scenario_feature_pages(browser, url, errors):
    """每条实际可达的独立路由：进入方向、返回方向、返回到来时的页面。"""
    s = Session(browser, url, errors)
    try:
        # 设置下的二级页
        s.settings()
        s.open("训练设置", "/training-prefs", "vpush")
        s.open("详细训练参数", "/settings/workout", "vfade")      # a settings page, a sibling of 训练设置
        s.tap_back("/training-prefs", "vfade")
        s.tap_back("/settings", "vpop")
        s.open("小米健康", "/xiaomi", "vpush")
        s.open("健康与营养", "/health", "vfade")
        s.tap_back("/xiaomi", "vfade")
        s.tap_back("/settings", "vpop")
        s.open("数据与同步", "/sync", "vpush")
        s.open("备份与恢复", "/backup", "vfade")
        s.tap_back("/sync", "vfade")
        s.open("回收站与冲突记录", "/recover", "vfade")
        s.tap_back("/sync", "vfade")
        s.tap_back("/settings", "vpop")
        s.open("训练场馆", "/gym-map", "vpush")
        s.tap_back("/settings", "vpop")
        s.account()
        s.open("本机档案", "/profiles", "vfade")
        s.tap_back("/account", "vfade")
        s.tap_back("/settings", "vpop")
        s.tap_back("/recovery", None)

        # 数据下的二级页
        s.tab("data", "/data")
        s.open("训练历史", "/history", "vpush")
        s.tap_back("/data", None)
        s.open("训练统计", "/data/analysis", "vpush")
        s.tap_back("/data", None)
        s.open("健康与营养", "/health", "vpush")
        s.tap_back("/data", None)
        s.open("身体数据", "/data/body", "vpush")
        s.open("查看近期设备记录", "/xiaomi", "vfade")
        s.tap_back("/data/body", "vfade")
        s.open("测量历史与全部指标", "/measurements", "vfade")
        s.tap_back("/data/body", "vfade")
        s.tap_back("/data", None)
        s.mark_now()
        s.page.locator(f"{TOP} .ep-data-avatar:visible").first.click()
        s.arrive("/account", "vpush", "点头像")
        s.tap_back("/data", None)
        if s.row("导入旧版数据").count():
            s.open("导入旧版数据", "/migrate", "vpush")
            s.tap_back("/data", None)

        # 训练与周计划下
        s.tab("training", "/training")
        s.open("地图", "/gym-map", "vpush")
        s.tap_back("/training", None)
        s.mark_now()
        s.page.locator('.seg button:has-text("周计划"):visible').first.click()
        s.arrive("/plan", None, "切到周计划")
        s.open("动作库", "/library", "vpush")
        s.tap_back("/plan", None)
        s.open("新建计划", "/plan/r/", "vpush")
        s.tap_back("/plan", None)

        # 恢复下：全部肌群是人体图的补充视图（同一个切换里的另一格），肌群详情与说明页照旧。
        s.tab("recovery", "/recovery")
        s.page.locator(f'{TOP} button:has-text("全部肌群"):visible').first.click()
        s.settle(300)
        s.mark_now()
        s.page.locator(f'{TOP} .lrow:visible').first.click()
        s.arrive("/recovery/muscle/", "vpush", "点一个肌群")
        s.tap_back("/recovery", None)
        s.mark_now()
        s.page.locator(f'{TOP} [aria-label="关于恢复估算"]:visible').first.click()
        s.arrive("/recovery/about", "vpush", "点信息图标")
        s.tap_back("/recovery", None)
    finally:
        s.close()


def scenario_same_page_other_entry(browser, url, errors):
    """同一页面从不同入口进入，返回原页面，而不是固定返回某个父页面。"""
    s = Session(browser, url, errors)
    try:
        s.tab("data", "/data")
        s.open("身体数据", "/data/body", "vpush")
        s.open("查看近期设备记录", "/xiaomi", "vfade")
        assert s.back().get_attribute("data-back") == "/data/body"
        assert s.back().inner_text().strip() == "身体数据"
        s.tap_back("/data/body", "vfade")
        s.tap_back("/data", None)

        s.settings()
        s.open("小米健康", "/xiaomi", "vpush")
        assert s.back().get_attribute("data-back") == "/settings"
        assert s.back().inner_text().strip() == "设置"
        s.tap_back("/settings", "vpop")
        s.account()
        s.open("本机档案", "/profiles", "vfade")
        s.tap_back("/account", "vfade")
        s.tap_back("/settings", "vpop")

        # 直接打开（没有历史）：回到模型里的上一级，并替换当前条目。
        s.page.evaluate("() => { location.hash = '#/sync' }")
        s.page.reload()
        s.page.wait_for_selector(BACK, timeout=10000)
        entries = s.page.evaluate("history.length")
        assert s.back().get_attribute("data-back") == "/settings"
        s.mark_now()
        s.back().click()
        s.arrive("/settings", "vfade", "直接打开后返回")
        assert s.page.evaluate("history.length") == entries, "直接打开后的返回应替换当前条目"
    finally:
        s.close()


def scenario_scroll_and_state(browser, url, errors):
    """滚动位置恢复；弹层开合不重置表单；去地图选动作再回来，表单里的内容还在。"""
    s = Session(browser, url, errors)
    try:
        # 二级页 → 另一页 → 返回：回到原来的滚动位置
        s.settings()
        s.open("训练设置", "/training-prefs", "vpush")
        s.open("详细训练参数", "/settings/workout", "vfade")
        # Near the bottom, so that the row tapped next is on screen and the position is not moved.
        y = s.page.evaluate("document.documentElement.scrollHeight - innerHeight - 20")
        assert y > 300, f"详细训练参数页太短，测不了滚动恢复（可滚动 {y}px）"
        s.page.evaluate("y => window.scrollTo(0, y)", y)
        s.settle(200)
        s.open("细节调整", "/settings/advanced", "vfade")
        assert s.scroll_y() == 0, "新打开的页面应从顶部开始"
        s.tap_back("/settings/workout", "vfade")
        assert abs(s.scroll_y() - y) <= 2, f"返回后滚动位置是 {s.scroll_y()}，应为 {y}"
        s.tap_back("/training-prefs", "vfade")
        s.tap_back("/settings", "vpop")
        s.tap_back("/recovery", None)

        # 一级页面 → 二级页 → 返回：同样回到原来的位置
        s.tab("training", "/training")
        s.mark_now()
        s.page.locator('.seg button:has-text("周计划"):visible').first.click()
        s.arrive("/plan", None, "切到周计划")
        y = s.page.evaluate("Math.min(500, document.documentElement.scrollHeight - innerHeight - 20)")
        assert y > 40, f"周计划页太短，测不了滚动恢复（可滚动 {y}px）"
        s.page.evaluate("y => window.scrollTo(0, y)", y)
        s.settle(200)
        s.open("动作库", "/library", "vpush")
        assert s.scroll_y() == 0, "新打开的页面应从顶部开始"
        s.tap_back("/plan", None)
        assert abs(s.scroll_y() - y) <= 2, f"返回一级页面后滚动位置是 {s.scroll_y()}，应为 {y}"

        # 表单：计划编辑页里改好的名字，在弹层开合（弹层有自己的历史条目）之后还在，页面没有重挂；
        # 去地图选动作再回来，名字也还在。
        s.open("新建计划", "/plan/r/", "vpush")
        name = s.page.locator(f'{TOP} input[data-tour="routine-name"]').first
        name.fill("回归测试计划")
        s.page.evaluate("el => { el.__kept = true }", s.page.locator("#app > .page:not(.under)").element_handle())
        s.row("添加动作").click()
        s.page.wait_for_selector("#modal-root.open", timeout=5000)
        s.mark_now()
        s.page.go_back()                      # 返回键先关弹层
        s.page.wait_for_function("() => !document.querySelector('#modal-root.open')", timeout=5000)
        s.settle(400)
        assert name.input_value() == "回归测试计划", "弹层关闭后名字丢了"
        assert s.page.evaluate("!!document.querySelector('#app > .page:not(.under)').__kept"), "弹层开合让页面重新挂载了"
        assert not s.segment(), "弹层开合让页面重新挂载了"
        s.row("添加动作").click()
        s.page.wait_for_selector("#modal-root.open", timeout=5000)
        s.page.locator('#modal-root .chips button:has-text("地图")').first.click()
        s.arrive("/gym-map", "vfade", "从计划编辑打开地图")     # one level up from the editor: a fade, as a forward move to a shallower page is
        s.tap_back("/plan/r/", "vfade", "从地图回到计划编辑")
        assert s.page.locator(f'{TOP} input[data-tour="routine-name"]').first.input_value() == "回归测试计划", "从地图回来后名字丢了"
    finally:
        s.close()


def scenario_first_and_repeat(browser, url, errors):
    """慢网络下第一次打开按需加载的二级页：上一页留在屏幕上，不白屏；只挂载一次、只播一次动画；再次进入更快。"""
    s = Session(browser, url, errors)
    try:
        s.settings()
        cdp = s.context.new_cdp_session(s.page)
        cdp.send("Network.enable")
        cdp.send("Network.emulateNetworkConditions", {"offline": False, "latency": 450, "downloadThroughput": 400_000, "uploadThroughput": 400_000})
        s.mark_now()
        s.row("数据与同步").click()
        first = s.arrive("/sync", "vpush", "慢网络第一次打开 数据与同步", keep=True)
        cdp.send("Network.emulateNetworkConditions", {"offline": False, "latency": 0, "downloadThroughput": -1, "uploadThroughput": -1})
        cdp.detach()
        assert first["at"] > 250, f"模块应该还在路上（{first['at']}ms 就到了，测不到等待）"
        s.tap_back("/settings", "vpop")
        s.mark_now()
        s.row("数据与同步").click()
        again = s.arrive("/sync", "vpush", "再次打开 数据与同步")
        assert again["at"] < first["at"] / 2, f"再次进入应明显更快（{again['at']}ms 对第一次 {first['at']}ms）"
    finally:
        s.close()


def scenario_edge_swipe(browser, url, errors):
    """边缘侧滑返回（iPhone 主屏应用）：预览垫在下面、落在同一元素上；取消后原样；减少动态效果时不滑动。"""
    s = Session(browser, url, errors, init=STANDALONE, user_agent=IPHONE)
    try:
        s.tab("training", "/training")
        s.mark_now()
        s.page.locator('.seg button:has-text("周计划"):visible').first.click()
        s.arrive("/plan", None, "切到周计划")
        y = s.page.evaluate("Math.min(500, document.documentElement.scrollHeight - innerHeight - 20)")
        s.page.evaluate("y => window.scrollTo(0, y)", y)
        s.settle(200)
        s.open("动作库", "/library", "vpush")
        # 取消：没到三分之一、也没有甩动，就松手
        s.release(s.touch([(6, 420), (40, 422), (66, 424), (67, 424, 250)]))
        s.settle(500)
        assert s.hash() == "#/library", "取消的侧滑不该换页"
        # 预览撤掉之后，屏幕上仍只有这一页；一级页面容器停在下面（App.jsx 把它停靠隐藏），
        # 所以这里数的是「可见的页」，并确认停在下面的那一页确实看不见。
        assert s.page.evaluate("document.querySelectorAll('#app > .page:not(.under)').length") == 1, "取消的侧滑应把预览撤掉"
        assert s.page.evaluate("""() => [...document.querySelectorAll('#app > .page.under')]
          .every(p => getComputedStyle(p).visibility === 'hidden')"""), "取消后垫在下面的页面应恢复隐藏"
        assert s.page.evaluate("getComputedStyle(document.querySelector('#app > .page:not(.under)')).transform") in ("none", "matrix(1, 0, 0, 1, 0, 0)"), "取消后页面应回到原位"
        # 完成：滑过三分之一
        cdp = s.touch([(6, 420), (60, 422), (130, 424), (220, 424)])
        assert s.page.evaluate("!!document.querySelector('#app > .page.under')"), "滑动时上一页应垫在下面"
        assert s.page.evaluate("document.querySelector('#app > .page.under').dataset.path") == "/plan"
        s.page.evaluate("el => { el.__kept = true }", s.page.locator("#app > .page.under").element_handle())
        s.release(cdp)
        s.page.wait_for_function("() => location.hash === '#/plan' && document.querySelectorAll('#app > .page').length === 1", timeout=5000)
        s.settle(300)
        assert s.page.evaluate("!!document.querySelector('#app > .page:not(.under)').__kept"), "侧滑落地后应是预览的那个页面元素，没有重新挂载"
        assert s.page.evaluate("document.querySelector('#app > .page:not(.under)').className") == "page", "侧滑落地不该再播进场动画"
        assert abs(s.scroll_y() - y) <= 2, f"侧滑返回后滚动位置是 {s.scroll_y()}，应为 {y}"
    finally:
        s.close()

    s = Session(browser, url, errors, init=STANDALONE, user_agent=IPHONE, reduced_motion="reduce")
    try:
        s.tab("data", "/data")
        s.open("身体数据", "/data/body", "vpush")
        s.mark_now()
        s.release(s.touch([(6, 420), (60, 422), (220, 424)]))
        s.page.wait_for_function("() => location.hash === '#/data'", timeout=5000)
        s.settle(400)
        assert not any(x["anims"] for x in s.segment()), "减少动态效果时不该有动画"
        assert s.page.evaluate("getComputedStyle(document.querySelector('#app > .page:not(.under)')).animationName") == "none"
    finally:
        s.close()


def scenario_rapid_taps(browser, url, errors):
    """连续快速点击：同一行点两下只留下一个页面可回；返回键连点两下只退一层。"""
    s = Session(browser, url, errors)
    try:
        s.tab("data", "/data")
        cdp = s.context.new_cdp_session(s.page)
        cdp.send("Emulation.setCPUThrottlingRate", {"rate": 6})
        box = s.row("训练历史").bounding_box()
        s.mark_now()
        s.page.mouse.click(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)
        s.page.mouse.click(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)
        cdp.send("Emulation.setCPUThrottlingRate", {"rate": 1})
        cdp.detach()
        s.arrive("/history", "vpush", "连点两下 训练历史")
        assert s.idx() >= 2, "这次连点应当留下两个历史条目（否则测不到）"
        s.tap_back("/data", None, "一次返回")

        s.open("身体数据", "/data/body", "vpush")
        s.open("查看近期设备记录", "/xiaomi", "vfade")
        box = s.back().bounding_box()
        s.page.mouse.click(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)
        s.page.mouse.click(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)
        s.arrive("/data/body", "vfade", "返回键连点两下")
        assert s.hash() == "#/data/body", "连点两下返回键只应退一层"
    finally:
        s.close()


def scenario_map_pick(browser, url, errors):
    """从「添加动作」进地图选动作：返回与「完成」都回到发起它的页面，不留下弹层的旧条目。"""
    for done in (False, True):
        s = Session(browser, url, errors)
        try:
            s.tab("training", "/training")
            s.row("添加动作").click()
            s.page.wait_for_selector("#modal-root.open", timeout=5000)
            s.mark_now()
            s.page.locator('#modal-root .chips button:has-text("地图")').first.click()
            s.arrive("/gym-map", "vpush", "从弹层打开地图")
            assert s.back().inner_text().strip() == "返回"
            s.mark_now()
            if done:
                s.page.locator(f'{TOP} .sp-nav-actions button:has-text("完成")').first.click()
            else:
                s.back().click()
            s.arrive("/training", None, "完成" if done else "返回")
            assert s.idx() == 0, f"应回到发起它的历史位置（idx {s.idx()}）"
            # 再后退一次就该离开应用了：弹层和地图没有在后面留下旧条目。
            s.page.go_back()
            s.page.wait_for_function("() => location.hash === ''", timeout=5000)
        finally:
            s.close()


def scenario_stations(browser, url, errors):
    """一级页面：底栏与左右滑动只显示 / 隐藏，不重挂、不动画；今日与周计划可来回；纵向拖动不换站。"""
    s = Session(browser, url, errors)
    try:
        s.page.evaluate("el => { el.__kept = true }", s.page.locator("#app > .page:not(.under)").element_handle())
        s.tab("training", "/training")
        s.tab("data", "/data")
        s.tab("recovery", "/recovery")
        assert s.page.evaluate("!!document.querySelector('#app > .page:not(.under)').__kept"), "一级页面之间切换不应重新挂载页面容器"
        s.release(s.touch([(300, 500), (220, 502), (120, 504)]))
        s.arrive("/training", None, "左滑到训练")
        s.release(s.touch([(300, 500), (295, 560), (290, 640)]))
        s.settle(300)
        assert s.hash() == "#/training", "纵向拖动不该换站"
        s.mark_now()
        s.page.locator('.seg button:has-text("周计划"):visible').first.click()
        s.arrive("/plan", None, "切到周计划")
        s.mark_now()
        s.page.locator('.seg button:has-text("今日"):visible').first.click()
        s.arrive("/training", None, "切回今日")
        s.browser_back("/plan", None, "后退回到周计划")
    finally:
        s.close()


def scenario_reduced_motion(browser, url, errors):
    """系统开启「减少动态效果」：导航照旧，没有动画。"""
    s = Session(browser, url, errors, reduced_motion="reduce")
    try:
        s.settings()
        s.open("关于", "/settings/about", "vpush")
        assert s.page.evaluate("getComputedStyle(document.querySelector('#app > .page:not(.under)')).animationName") == "none"
        s.tap_back("/settings", "vpop")
    finally:
        s.close()


def scenario_core(browser, url, errors):
    """核心功能不受影响：记一组、健康记录写入并在刷新后还在。"""
    s = Session(browser, url, errors)
    try:
        s.tab("training", "/training")
        s.row("添加动作").click()
        s.page.wait_for_selector("#modal-root.open", timeout=5000)
        s.page.locator('#modal-root .chips button:has-text("全部")').first.click()   # 新用户没有常用动作：到「全部」里挑
        s.page.locator("#modal-root .ep-ex-main").first.click()      # 点动作行：加一个动作进今天这堂
        s.page.wait_for_timeout(500)
        if s.page.locator("#modal-root.open").count():
            s.page.go_back()
            s.page.wait_for_function("() => !document.querySelector('#modal-root.open')", timeout=5000)
        s.page.locator(f"{TOP} .ep-today-row").first.click()
        s.page.wait_for_selector("#modal-root .chk", timeout=5000)
        s.page.locator("#modal-root .chk").first.click()
        s.page.get_by_role("button", name="完成", exact=True).click()
        s.page.wait_for_timeout(400)
        s.tab("data", "/data")
        assert s.row("训练历史").count() == 1
        s.open("健康与营养", "/health", "vpush")
        s.page.get_by_role("button", name="＋250", exact=True).click()
        s.page.reload()
        s.page.wait_for_selector(".ep-health-water-count", timeout=10000)
        assert s.page.locator(".ep-health-water-count").inner_text() == "250ml"
    finally:
        s.close()


def main():
    handler = functools.partial(Handler, directory=ROOT)
    with http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler) as server:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        url = f"http://127.0.0.1:{server.server_port}/gym-map/"
        errors = []
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"))
            for name, fn in [
                ("基准三页（关于 / 隐私与安全 / 外观）进入与返回", scenario_baseline),
                ("全部可达路由的进入方向、返回方向与返回目标", scenario_feature_pages),
                ("同一页面从不同入口进入并返回原页面", scenario_same_page_other_entry),
                ("滚动位置恢复与表单状态保留", scenario_scroll_and_state),
                ("首次进入与重复进入（慢网络）", scenario_first_and_repeat),
                ("边缘侧滑返回、取消与减少动态效果", scenario_edge_swipe),
                ("连续快速点击", scenario_rapid_taps),
                ("地图选动作的返回与完成", scenario_map_pick),
                ("一级页面切换与今日 / 周计划手势", scenario_stations),
                ("减少动态效果", scenario_reduced_motion),
                ("核心功能（记组、健康记录）", scenario_core),
            ]:
                if ONLY and fn.__name__ not in ONLY:
                    continue
                check(name, lambda fn=fn: fn(browser, url, errors))
            browser.close()
        check("全程无页面错误", lambda: (_ for _ in ()).throw(AssertionError(f"页面错误：{errors[:3]}")) if errors else None)

    failed = [r for r in results if not r[1]]
    for name, ok, why in results:
        print(("PASS  " if ok else "FAIL  ") + name + (f"\n      {why}" if why else ""))
    print(f"\n{len(results) - len(failed)}/{len(results)} 通过")
    if failed:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
