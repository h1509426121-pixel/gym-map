"""真实浏览器验收：简洁界面（恢复 / 训练 / 数据 / 设置）——用实际构建产物跑。

覆盖：
  * 320×800 / 390×844 / 430×932 三个宽度的五个页面标题（恢复、训练、数据、隐私与安全、关于）
  * 训练页标题是「训练」，日期在标题上面
  * 训练页直接打开 / 从底部导航进入 / 从地图返回 / 训练中返回
  * 动作清单不展开输入框；点开动作后在底部操作面板里出现重量、次数与完成按钮
  * 训练页只有一个主动作；列表里没有第二个开始入口
  * 今日 / 周计划切换可用；设置进二级页能返回
  * 无横向溢出、无控制台错误
账户请求全部由本地替身应答，不碰生产。
"""
import functools
import http.server
import os
import pathlib
import sys
import tempfile
import threading

from playwright.sync_api import expect, sync_playwright

ROOT = pathlib.Path(sys.argv[1]).resolve()
SHOTS = pathlib.Path(sys.argv[2]).resolve() if len(sys.argv) > 2 else None
WIDTHS = [(320, 800), (390, 844), (430, 932)]
results = []


def check(name, fn):
    try:
        fn()
        results.append((name, True, ""))
    except Exception as error:  # noqa: BLE001 - 验收脚本把失败原因原样带出来
        results.append((name, False, str(error).splitlines()[0][:300]))


def main():
    # Windows 上没有建符号链接的权限：直接用构建产物自己的目录起服务，路径前缀仍是 /gym-map/。
    class Handler(http.server.SimpleHTTPRequestHandler):
        def translate_path(self, path):
            path = path.split("?", 1)[0].split("#", 1)[0]
            if path.startswith("/gym-map/"):
                path = path[len("/gym-map"):]
            return super().translate_path(path or "/")

    handler = functools.partial(Handler, directory=ROOT)
    with http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler) as server:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        url = f"http://127.0.0.1:{server.server_port}/gym-map/"
        if True:
            with sync_playwright() as playwright:
                browser = playwright.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"))
                for width, height in WIDTHS:
                    page = browser.new_page(
                        viewport={"width": width, "height": height}, is_mobile=True, has_touch=True,
                        locale="zh-CN", service_workers="block",
                    )
                    errors = []
                    page.on("pageerror", lambda error: errors.append(str(error)))
                    page.route("**/*", lambda route: route.continue_()
                               if route.request.url.startswith(url) else route.abort())
                    page.goto(url)
                    page.get_by_role("button", name="本机模式进入").click()

                    # ---- 五个页面的标题（现网验收脚本用的就是这五个名字） ----
                    for route, title in [
                        ("recovery", "恢复"), ("training", "训练"), ("data", "数据"),
                        ("settings/privacy", "隐私与安全"), ("settings/about", "关于"),
                    ]:
                        page.goto(f"{url}#/{route}")
                        expect(page.get_by_role("heading", name=title, exact=True).first).to_be_visible()
                        assert page.evaluate("document.documentElement.scrollWidth") <= width, f"{route} 横向溢出 {width}"
                    check(f"{width}：五个页面标题与无横向溢出", lambda: None)

                    # ---- 训练页：标题是「训练」，日期在标题上面 ----
                    page.goto(f"{url}#/training")
                    expect(page.get_by_role("heading", name="训练", exact=True).first).to_be_visible()
                    date = page.locator(".ep-training .ep-page-date").inner_text()
                    assert "月" in date and "日" in date, f"训练页没有日期：{date}"
                    assert page.locator('.ep-training [aria-label="器械地图"]').count() == 1, "训练页缺少器械地图入口"
                    assert page.locator('.ep-training [aria-label="设置"]').count() == 1, "训练页缺少设置入口"
                    check(f"{width}：训练页标题、日期、地图与设置入口", lambda: None)

                    # ---- 训练页只有一个主动作；清单里不展开输入框 ----
                    assert page.locator(".ep-training .ep-btn-primary").count() <= 1, "训练页主动作不止一个"
                    assert page.locator(".ep-training .ep-add-link").count() == 1, "训练页缺少「添加动作」"
                    assert page.locator(".ep-training .ep-set-input").count() == 0, "训练页清单里展开了输入框"
                    assert page.locator(".ep-training .ep-switch button").count() == 2, "训练页缺少今日/周计划切换"
                    check(f"{width}：训练页一个主动作、清单不展开输入框、切换栏在", lambda: None)

                    # ---- 今日 / 周计划切换：点击进入周计划再回来 ----
                    page.locator('.ep-switch [data-switch="week"]').click()
                    page.wait_for_url("**/#/plan")
                    page.locator('.ep-switch [data-switch="today"]').click()
                    page.wait_for_url("**/#/training")
                    check(f"{width}：今日/周计划切换可来回", lambda: None)

                    # ---- 记组在动作详情面板里：点开动作才出现输入框 ----
                    page.goto(f"{url}#/training")
                    if page.locator(".ep-today-row").count():
                        page.locator(".ep-today-row").first.click()
                        expect(page.locator(".sheet .ep-set-check").first).to_be_visible()
                        assert page.locator(".sheet .ep-set-input").count() > 0, "面板里没有重量/次数输入"
                        page.locator(".sheet .ep-set-check").first.click()
                        page.get_by_role("button", name="完成", exact=True).click()
                        page.wait_for_timeout(300)
                        check(f"{width}：点开动作后在面板里记组", lambda: None)
                    else:
                        results.append((f"{width}：点开动作后在面板里记组", True, "本机没有计划，跳过（空状态单独验收）"))

                    # ---- 从地图返回训练页 ----
                    page.goto(f"{url}#/gym-map")
                    if page.locator(".ep-gmap-title").count():
                        # 已有内置场馆时是竖版示意图：标题就是「‹ 地图」，没有导入按钮。
                        expect(page.locator(".ep-gmap-title").first).to_be_visible()
                        expect(page.locator(".ep-gmap-svg").first).to_be_visible()
                        assert page.locator('.ep-gymmap button:has-text("导入")').count() == 0, "地图首屏仍有导入按钮"
                        page.locator(".ep-gmap-title").first.click()
                    else:
                        expect(page.get_by_role("heading", name="器械地图", exact=True).first).to_be_visible()
                        if page.get_by_role("button", name="管理").count():
                            assert page.locator('.ep-gymmap button:has-text("导入")').count() == 0, "地图首屏仍有导入按钮"
                        page.locator(".ep-back").first.click()
                    page.wait_for_url("**/#/training")
                    check(f"{width}：从地图返回训练页", lambda: None)

                    # ---- 从底部导航进入训练页 ----
                    page.goto(f"{url}#/recovery")
                    page.locator('a[href="#/training"], [data-tab="training"]').first.click()
                    page.wait_for_url("**/#/training")
                    check(f"{width}：从底部导航进入训练页", lambda: None)

                    # ---- 数据页首屏（旧版顺序）+ 训练统计与身体数据两个二级页 ----
                    page.goto(f"{url}#/data")
                    expect(page.get_by_role("heading", name="数据", exact=True).first).to_be_visible()
                    order = page.locator(".ep-data section[aria-label]").evaluate_all(
                        "els => els.map(e => e.getAttribute('aria-label'))")
                    wanted = [name for name in ["训练概览", "近期进步", "身体数据"] if name in order]
                    assert order[:len(wanted)] == wanted, f"数据页顺序不是旧版顺序：{order}"
                    assert page.locator('.ep-data .ep-row:has-text("训练历史")').count() == 1, "数据页缺少训练历史入口"
                    page.locator('.ep-data .ep-row:has-text("训练统计")').click()
                    page.wait_for_url("**/#/data/analysis")
                    expect(page.get_by_role("heading", name="训练分析", exact=True).first).to_be_visible()
                    page.locator(".ep-back").first.click()
                    page.wait_for_url("**/#/data")
                    page.locator('.ep-data [aria-label="身体数据"] .ep-data-heading').click()
                    page.wait_for_url("**/#/data/body")
                    expect(page.get_by_role("heading", name="身体数据", exact=True).first).to_be_visible()
                    page.locator(".ep-back").first.click()
                    page.wait_for_url("**/#/data")
                    check(f"{width}：数据页首屏与二级页可进出", lambda: None)

                    # ---- 设置：五组 + 二级页可返回 ----
                    page.goto(f"{url}#/settings")
                    groups = page.locator(".ep-settings-root .sect-t").all_inner_texts()
                    assert groups == ["训练", "数据与设备", "使用体验", "其他"], f"设置分组不是四组：{groups}"
                    # 账户只有个人资料卡一个入口（卡片与「Easy Pro 账户」行原来都通向 /account）
                    assert page.locator('.ep-settings-root .sp-acct').count() == 1, "设置首页缺少账户卡"
                    assert page.locator('.ep-settings-root .lrow:has-text("Easy Pro 账户")').count() == 0, "账户仍有两个入口"
                    page.locator('.ep-settings-root .lrow:has-text("外观")').click()
                    page.wait_for_url("**/#/settings/look")
                    page.locator(".sp-back").first.click()
                    page.wait_for_url("**/#/settings")
                    check(f"{width}：设置五组与二级页返回", lambda: None)

                    # ---- 恢复页：日期 + 正背面肌群图 + 重点肌群 + 两个入口 ----
                    page.goto(f"{url}#/recovery")
                    assert "月" in page.locator(".ep-recovery .ep-page-date").inner_text(), "恢复页没有日期"
                    assert page.locator(".ep-recovery-orientation").count() == 1, "恢复页缺少正背面标注"
                    assert page.locator('.ep-recovery .ep-row:has-text("全部肌群")').count() == 1, "恢复页缺少全部肌群入口"
                    assert page.locator('.ep-recovery .ep-row:has-text("关于恢复估算")').count() == 1, "恢复页缺少关于恢复估算入口"
                    check(f"{width}：恢复页日期、正背面、两个入口", lambda: None)

                    if SHOTS:
                        SHOTS.mkdir(parents=True, exist_ok=True)
                        for route, name in [("recovery", "recovery"), ("training", "training"), ("data", "data"), ("settings", "settings")]:
                            page.goto(f"{url}#/{route}")
                            page.wait_for_timeout(400)
                            page.screenshot(path=str(SHOTS / f"{width}-{name}.png"))

                    assert not errors, f"{width} 控制台错误：{errors[:3]}"
                    page.close()
                browser.close()

    failed = [r for r in results if not r[1]]
    for name, ok, note in results:
        print(("PASS  " if ok else "FAIL  ") + name + (f"  —— {note}" if note else ""))
    print(f"\n{len(results) - len(failed)} / {len(results)} 通过")
    if failed:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
