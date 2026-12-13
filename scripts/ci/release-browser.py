"""Run the production build in Chromium at a phone-sized viewport."""
import functools
import http.server
import os
import pathlib
import sys
import tempfile
import threading

from playwright.sync_api import expect, sync_playwright


def main():
    with tempfile.TemporaryDirectory() as root:
        pathlib.Path(root, "gym-map").symlink_to(pathlib.Path(sys.argv[1]).resolve())
        handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=root)
        with http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler) as server:
            threading.Thread(target=server.serve_forever, daemon=True).start()
            url = f"http://127.0.0.1:{server.server_port}/gym-map/"
            with sync_playwright() as playwright:
                browser = playwright.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"))
                page = browser.new_page(
                    viewport={"width": 360, "height": 800}, is_mobile=True, has_touch=True,
                    locale="zh-CN", service_workers="block",
                )
                errors = []
                page.on("pageerror", lambda error: errors.append(str(error)))
                page.route("**/*", lambda route: route.continue_()
                           if route.request.url.startswith(url) else route.abort())
                page.goto(url)
                page.get_by_role("button", name="本机模式进入").click()
                for route, title in [
                    ("recovery", "恢复"), ("training", "训练"), ("data", "数据"),
                    ("settings/privacy", "隐私与安全"), ("settings/about", "关于与更新"),
                ]:
                    page.goto(f"{url}#/{route}")
                    expect(page.get_by_role("heading", name=title, exact=True).first).to_be_visible()
                    assert page.evaluate("document.documentElement.scrollWidth") <= 360, route
                page.goto(f"{url}#/health")
                page.get_by_role("button", name="＋250", exact=True).click()
                page.reload()
                expect(page.locator(".ep-health-water-count")).to_have_text("250ml")
                assert not errors, errors
                browser.close()


if __name__ == "__main__":
    main()
