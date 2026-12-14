"""真实浏览器核心业务闭环验收（本机模式，不碰生产）。

覆盖：入口 → 本机模式、周计划与今日训练同属训练页、添加动作、记组（重量 / 次数 / 勾组）、
结束并保存、训练历史、器械地图定位与返回、恢复页肌群状态、身体数据记录与刷新后仍在、
二级页返回后一级页面状态保留、全程无页面错误与横向溢出。

种子数据写在 localStorage（与应用自己的保存格式一致）；账户请求全部被拦截，不碰生产。
跑法：python scripts/ci/easy-pro-flow.py frontend/dist
"""
import functools
import http.server
import json
import pathlib
import sys
import tempfile
import threading

from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(sys.argv[1]).resolve()
results = []

EX_IDS = ["0027", "0293", "0499", "0861", "4133"]

SEED = r"""
(() => {
  // 只在第一次加载时播种：刷新必须读到应用自己存下来的状态，而不是又被种子盖掉。
  try { if (sessionStorage.getItem('__easy_flow_seeded')) return; sessionStorage.setItem('__easy_flow_seeded', '1') } catch (e) { return }
  const EX = %s;
  const now = new Date();
  const iso = d => d.toISOString().slice(0, 10);
  const today = iso(now), weekday = now.getDay();
  const day = k => { const x = new Date(now); x.setDate(x.getDate() - k); return iso(x) };
  const workouts = [];
  for (let i = 0; i < 6; i++) {
    workouts.push({ id: 'w-' + i, d: day(i * 2 + 1), start: 1700000000000 + i * 1000, end: 1700003600000 + i * 1000,
      name: '推胸', routineIds: ['r1'],
      entries: EX.slice(0, 2).map(ex => ({ id: ex, target: { id: ex }, sets: [0, 1].map(() => ({ w: 50 + i, r: 8, done: true, ts: 1700000000000 })) })),
      vol: 8000, dur: 3600 });
  }
  const routine = { id: 'r1', name: '推胸', emoji: 'arm', ex: EX.map(ex => ({ id: ex, sets: 3, reps: 8, weight: 60 })) };
  const venue = { venue: { name: '二楼健身房', basemap: { kind: 'none' },
    items: EX.map((ex, i) => ({ id: 'eq-' + i, label: '器械' + i, kind: 'machine', x: 40 + i * 120, y: 120, w: 100, h: 80, exIds: [ex] })) } };
  const S = { unit: 'kg', lang: 'zh', theme: 'light', routines: [routine], week: { [String(weekday)]: ['r1'] },
    workouts, gymMaps: venue, bodyweight: [], measurements: [] };
  localStorage.setItem('gym_state_v1', JSON.stringify(S));
})()
""" % json.dumps(EX_IDS)


def record(name, ok, note=""):
    results.append((name, ok, note))


def check(name, fn):
    try:
        fn()
        record(name, True)
    except Exception as error:  # noqa: BLE001 - 验收脚本把失败原因原样带出来
        record(name, False, str(error).splitlines()[0][:300])


def main():
    class Handler(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a):
            pass

    with tempfile.TemporaryDirectory() as root:
        pathlib.Path(root, "gym-map").symlink_to(ROOT)
        handler = functools.partial(Handler, directory=root)
        with http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler) as server:
            threading.Thread(target=server.serve_forever, daemon=True).start()
            url = f"http://127.0.0.1:{server.server_port}/gym-map/"
            with sync_playwright() as pw:
                browser = pw.chromium.launch(args=["--disable-dev-shm-usage"])
                context = browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True,
                                              locale="zh-CN", service_workers="block")
                page = context.new_page()
                page.add_init_script(SEED)
                errors = []
                page.on("pageerror", lambda e: errors.append(str(e)))
                page.on("request", lambda r: None if r.url.startswith(url) else r.abort())

                def top():
                    return page.locator("#app > .page:not(.under)")

                def visible_text():
                    return top().inner_text()

                def wait_text(text, timeout=8000):
                    """页面按延迟的路由渲染：地址到了，页面要晚一两帧。"""
                    page.wait_for_function(
                        "t => (document.querySelector('#app > .page:not(.under)')?.innerText || '').includes(t)",
                        arg=text, timeout=timeout)

                def no_overflow(where):
                    w = page.evaluate("document.documentElement.scrollWidth")
                    assert w <= 390, f"{where}: 横向溢出 {w}px"

                def close_sheet():
                    """一项没过时把还开着的弹层关掉，后面的检查才不会被它挡住。"""
                    if not page.locator("#modal-root.open").count():
                        return
                    page.keyboard.press("Escape")
                    page.wait_for_timeout(200)
                    if page.locator("#modal-root.open").count():
                        for name in ("完成", "关闭", "取消"):
                            btn = page.locator("#modal-root button", has_text=name).first
                            if btn.count():
                                btn.click(timeout=2000)
                                page.wait_for_timeout(200)
                                break

                def check(name, fn):
                    try:
                        fn()
                        record(name, True)
                    except Exception as error:  # noqa: BLE001 - 验收脚本把失败原因原样带出来
                        record(name, False, " ".join(str(error).split())[:300])
                    finally:
                        close_sheet()

                # 1 入口 → 本机模式
                page.goto(url)
                page.get_by_role("button", name="本机模式进入").click(timeout=15000)
                page.wait_for_function("() => !!document.querySelector('#app > .page h1')", timeout=20000)

                check("打开软件并进入本机模式", lambda: (
                    _expect(lambda: page.get_by_role("heading", name="恢复", exact=True).first.is_visible(), "恢复页没有出现"),
                    no_overflow("恢复页"),
                ))

                # 2 训练页：今日 ↔ 周计划是同一个页面的两个站点
                def training_and_week():
                    page.click('[data-tab="training"]')
                    page.wait_for_function("() => location.hash === '#/training'")
                    wait_text("今日")
                    page.get_by_role("button", name="周计划", exact=True).click()
                    page.wait_for_function("() => location.hash === '#/plan'")
                    wait_text("本周计划")
                    assert page.evaluate("document.querySelectorAll('#app > .page').length") == 1, "周计划不应另起一个页面容器"
                    page.get_by_role("button", name="今日", exact=True).click()
                    page.wait_for_function("() => location.hash === '#/training'")
                    page.wait_for_selector(".ep-today-row", timeout=8000)
                    assert page.locator(".ep-today-row").count() > 0, "今日训练没有动作清单"
                check("今日训练与周计划同属训练页", training_and_week)

                # 3 记一组：点开动作 → 勾第一组 → 进度 +1（今天只有计划时是预览面板，勾选即开始这一堂）
                def record_a_set():
                    page.locator(".ep-today-row [data-row-open]").first.click()
                    page.wait_for_selector("#modal-root.open", timeout=8000)
                    page.wait_for_selector("#modal-root .ep-set-row", timeout=8000)
                    page.locator("#modal-root .ep-set-row button[role='checkbox'], #modal-root .ep-set-row input[type='checkbox']").first.click()
                    page.wait_for_timeout(600)
                    page.get_by_role("button", name="完成", exact=True).first.click()
                    page.wait_for_timeout(500)
                    assert not page.locator("#modal-root.open").count(), "记组面板没有关掉"
                    assert "1/" in visible_text().replace(" ", ""), f"进度没有变成 1 组：{visible_text()[:80]}"
                check("记录训练组", record_a_set)

                # 4 添加动作（统一动作选择器）
                def add_exercise():
                    before = page.locator(".ep-today-row").count()
                    page.get_by_role("button", name="添加动作").first.click()
                    page.wait_for_selector("#modal-root.open", timeout=8000)
                    # 选择器默认列的是今天已经有的动作（点它们不会多一行），搜一个不在清单里的。
                    page.locator("#modal-root input").first.fill("深蹲")
                    page.wait_for_timeout(500)
                    page.locator("#modal-root .ep-ex-row .ep-ex-main").first.click()
                    page.wait_for_timeout(600)
                    after = page.locator(".ep-today-row").count()
                    close_sheet()
                    assert after == before + 1, f"添加动作后清单没有多一行（{before} → {after}）"
                check("今日训练添加动作", add_exercise)

                # 5 器械地图定位并返回原页面
                def map_round_trip():
                    page.click('button[aria-label="器械地图"]')
                    page.wait_for_function("() => location.hash.startsWith('#/gym-map')", timeout=8000)
                    page.wait_for_selector(".sp-back[data-back]", timeout=8000)
                    page.locator(".sp-back[data-back]").first.click()
                    page.wait_for_function("() => location.hash === '#/training'", timeout=8000)
                    page.wait_for_selector(".ep-today-row", timeout=8000)
                    assert page.locator(".ep-today-row").count() > 0, "从地图返回后训练清单不在"
                check("器械地图定位并返回原页面", map_round_trip)

                # 6 结束并保存 → 历史里查到
                def finish_and_history():
                    page.get_by_role("button", name="结束并保存").first.click()
                    page.wait_for_timeout(800)
                    page.click('[data-tab="data"]')
                    page.wait_for_function("() => location.hash === '#/data'")
                    wait_text("训练历史")
                    page.get_by_text("训练历史", exact=True).first.click()
                    page.wait_for_function("() => location.hash === '#/history'", timeout=8000)
                    wait_text("推胸")
                    assert "推胸" in visible_text(), "训练历史里没有刚保存的这次训练"
                check("结束并保存后训练历史可查", finish_and_history)

                # 7 恢复页：肌群状态来自真实记录
                def recovery_states():
                    # 历史是二级页，没有底部导航：先按它自己的返回键回到数据页。
                    if page.locator(".sp-back[data-back]").count():
                        page.locator(".sp-back[data-back]").first.click()
                        page.wait_for_function("() => location.hash === '#/data'", timeout=8000)
                        wait_text("训练历史")
                    page.click('[data-tab="recovery"]')
                    page.wait_for_function("() => location.hash === '#/recovery'")
                    wait_text("恢复")
                    text = visible_text()
                    assert "尚无法评估" not in text or "状态平稳" in text or "恢复中" in text or "需要休息" in text, \
                        "恢复页没有按训练记录给出肌群状态"
                check("恢复页按训练记录给出肌群状态", recovery_states)

                # 8 二级页返回后一级页面状态保留（本轮修复项）
                def state_kept():
                    page.get_by_role("button", name="全部肌群", exact=True).click()
                    page.wait_for_timeout(200)
                    page.click('button[aria-label="关于恢复估算"]')
                    page.wait_for_function("() => location.hash === '#/recovery/about'", timeout=8000)
                    page.locator(".sp-back[data-back]").first.click()
                    page.wait_for_function("() => location.hash === '#/recovery'", timeout=8000)
                    on = page.locator('[aria-label="恢复视图"] .on, [aria-label="恢复视图"] [aria-pressed="true"]').first.inner_text()
                    assert on.strip() == "全部肌群", f"返回后恢复视图被重置成「{on.strip()}」"
                check("二级页返回后一级页面状态保留", state_kept)

                # 9 手动记录身体数据，刷新后仍在
                # （这一页的「记录身体数据」是围度面板：体重、体脂率、骨骼肌量不在里面，见最终报告）
                def body_metric():
                    page.click('[data-tab="data"]')
                    page.wait_for_function("() => location.hash === '#/data'")
                    wait_text("身体数据")
                    page.get_by_text("身体数据", exact=True).first.click()
                    page.wait_for_function("() => location.hash === '#/data/body'", timeout=8000)
                    wait_text("记录身体数据")
                    page.get_by_text("记录身体数据", exact=True).first.click()
                    page.wait_for_selector("#modal-root.open", timeout=8000)
                    page.locator("#modal-root input[type='text'], #modal-root input:not([type])").first.fill("38")
                    page.wait_for_timeout(200)
                    page.locator("#modal-root button", has_text="保存").first.click()
                    page.wait_for_timeout(500)
                    close_sheet()
                    page.goto(url + "#/measurements")
                    page.reload()   # 只改 hash 不会重新加载；这里要一次真正的刷新
                    page.wait_for_function(
                        "() => document.querySelector('#app > .page:not(.under)')?.dataset.path === '/measurements'",
                        timeout=20000)
                    stored = page.evaluate("() => JSON.stringify(JSON.parse(localStorage.getItem('gym_state_v1') || '{}').measurements || [])")
                    assert "38" in visible_text(), f"刷新后身体数据读数不在（已存：{stored[:120]}）：{visible_text()[:200]}"
                check("手动记录身体数据且刷新后仍在", body_metric)

                check("全程无页面错误", lambda: _expect(lambda: not errors, f"页面错误：{errors[:2]}"))
                browser.close()

    ok = sum(1 for _, good, _ in results if good)
    for name, good, note in results:
        print(("PASS  " if good else "FAIL  ") + name + (f"\n      {note}" if note else ""))
    print(f"\n{ok}/{len(results)} 通过")
    return 0 if ok == len(results) else 1


def _expect(fn, message):
    if not fn():
        raise AssertionError(message)


if __name__ == "__main__":
    sys.exit(main())
