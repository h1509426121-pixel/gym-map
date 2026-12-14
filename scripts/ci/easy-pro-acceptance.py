"""真实浏览器验收：旧账户数据读取 / 旧新训练组去重 / 账号切换隔离 / 手机页面 / 核心训练流程。

账户请求全部由本地替身应答（page.route），不碰生产；种子数据写在 localStorage，和应用自己的保存格式一致。
跑法：python scripts/ci/easy-pro-acceptance.py frontend/dist [截图目录]
"""
import functools
import http.server
import json
import os
import pathlib
import sys
import threading

from playwright.sync_api import expect, sync_playwright

ROOT = pathlib.Path(sys.argv[1]).resolve()
SHOTS = pathlib.Path(sys.argv[2]).resolve() if len(sys.argv) > 2 else None
results = []


def record(name, ok, note=""):
    results.append((name, ok, note))


def _assert(condition, message):
    if not condition:
        raise AssertionError(message)


def check(name, fn):
    try:
        fn()
        record(name, True)
    except Exception as error:  # noqa: BLE001 - 验收脚本把失败原因原样带出来
        record(name, False, str(error).splitlines()[0][:300])


# 旧账户里的记录：4 组能无歧义换算（12-01 两组、12-11、12-12），另有一组未确认、一组挂片缺杠铃重量。
def legacy_rows(prefix):
    return [
        {"kind": "profile", "item_id": "p1", "payload": {"id": "p1", "name": "旧版训练人"}, "deleted": False, "seq": 1},
        {"kind": "set", "item_id": prefix + "s1", "payload": {"id": prefix + "s1", "profileId": "p1", "day": "2026-12-01", "movementId": "preset:bench-press", "mode": "total", "setType": "work", "weight": 40, "reps": 10}, "deleted": False, "seq": 2},
        {"kind": "set", "item_id": prefix + "s2", "payload": {"id": prefix + "s2", "profileId": "p1", "day": "2026-12-01", "movementId": "preset:bench-press", "mode": "total", "setType": "work", "weight": 45, "reps": 8}, "deleted": False, "seq": 3},
        {"kind": "set", "item_id": prefix + "s3", "payload": {"id": prefix + "s3", "profileId": "p1", "day": "2026-12-11", "movementId": "preset:bench-press", "mode": "total", "setType": "work", "weight": 60, "reps": 5}, "deleted": False, "seq": 4},
        {"kind": "set", "item_id": prefix + "s4", "payload": {"id": prefix + "s4", "profileId": "p1", "day": "2026-12-12", "movementId": "preset:leg-press", "mode": "total", "setType": "work", "weight": 120, "reps": 10}, "deleted": False, "seq": 5},
        {"kind": "set", "item_id": prefix + "s5", "payload": {"id": prefix + "s5", "profileId": "p1", "day": "2026-12-12", "movementId": "preset:leg-press", "mode": "total", "setType": "work", "weight": 130, "reps": 10, "note": "重量待补"}, "deleted": False, "seq": 6},
        {"kind": "set", "item_id": prefix + "s6", "payload": {"id": prefix + "s6", "profileId": "p1", "day": "2026-12-12", "movementId": "preset:smith-squat", "mode": "plates", "setType": "work", "weight": 40, "reps": 8}, "deleted": False, "seq": 7},
    ]


CACHE_ROWS = [
    {"id": "c1", "profileId": "p1", "day": "2026-12-01", "movementId": "preset:bench-press", "equipmentId": None, "recordedAt": None, "rir": None,
     "name": "平板杠铃卧推", "weight": 40, "reps": 10, "timed": False, "mode": "total", "setType": "work", "perSide": False},
    {"id": "c2", "profileId": "p1", "day": "2026-12-11", "movementId": "preset:bench-press", "equipmentId": None, "recordedAt": None, "rir": None,
     "name": "平板杠铃卧推", "weight": 60, "reps": 5, "timed": False, "mode": "total", "setType": "work", "perSide": False},
]


def main():
    class Handler(http.server.SimpleHTTPRequestHandler):
        def translate_path(self, path):
            path = path.split("?", 1)[0].split("#", 1)[0]
            if path.startswith("/gym-map/"):
                path = path[len("/gym-map"):]
            return super().translate_path(path or "/")

    Handler.log_message = lambda *a, **k: None
    handler = functools.partial(Handler, directory=ROOT)
    with http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler) as server:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        url = f"http://127.0.0.1:{server.server_port}/gym-map/"
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"))

            def new_page(width=390, height=844, seed=None, session=None, pull=None, cache=None):
                page = browser.new_page(viewport={"width": width, "height": height}, is_mobile=True, has_touch=True,
                                        locale="zh-CN", service_workers="block")
                errors = []
                page.on("pageerror", lambda e: errors.append(str(e)))
                state = dict(seed or {})
                uid = (session or {}).get("user", {}).get("id", "u1")
                script = ("localStorage.setItem('gym_guest','1');"
                          "localStorage.setItem('gym_state_v1', %s);" % json.dumps(json.dumps(state)))
                if session:
                    script += ("localStorage.setItem('easy_account_session_v1', %s);"
                               "localStorage.setItem('easy_account_active_owner_v1', %s);"
                               "localStorage.setItem('easy_account_state_v1:%s', %s);"
                               % (json.dumps(json.dumps(session)), json.dumps(json.dumps({"owner": uid})), uid,
                                  json.dumps(json.dumps(state))))
                if cache:
                    script += ("localStorage.setItem('easy_account_legacy_sets_v1:%s', %s);"
                               % (uid, json.dumps(json.dumps(cache))))
                page.add_init_script(script)

                def stub(route):
                    target = route.request.url
                    if "/auth/v1/token" in target:
                        body = json.loads(route.request.post_data or "{}")
                        if body.get("refresh_token"):
                            route.fulfill(status=200, content_type="application/json", json={
                                "access_token": "tok", "refresh_token": "ref", "expires_in": 3600,
                                "user": {"id": uid, "email": ""}})
                        else:
                            route.fulfill(status=400, content_type="application/json", json={"error": "invalid_grant"})
                        return
                    if "/auth/v1/user" in target:
                        route.fulfill(status=200, content_type="application/json", json={"id": uid, "email": ""})
                        return
                    if "/rest/v1/rpc/easy_v2_me" in target:
                        route.fulfill(status=200, content_type="application/json", json={
                            "user_id": uid, "legacy_profile_id": "p1", "display_name": "替身账户", "active": True})
                        return
                    if "/rest/v1/rpc/easy_v2_pull" in target:
                        if pull == "fail":
                            route.fulfill(status=500, content_type="application/json", json={"message": "stub failure"})
                        else:
                            rows = legacy_rows("a-") if pull is None else pull
                            route.fulfill(status=200, content_type="application/json", json={
                                "owner_id": uid, "items": rows, "server_seq": len(rows), "has_more": False})
                        return
                    if "supabase.co" in target:
                        route.fulfill(status=404, content_type="application/json", json={"code": "PGRST202"})
                        return
                    if target.startswith(url):
                        route.continue_()
                    else:
                        route.abort()

                page.route("**/*", stub)
                page.goto(url)
                page.wait_for_timeout(1200)
                return page, errors

            session = {"access_token": "tok", "refresh_token": "ref", "expires_at": 9999999999, "user": {"id": "u1", "email": ""}}
            empty = {"lang": "zh", "unit": "kg", "routines": [], "week": {}, "workouts": [], "active": None, "gymMaps": {}}

            # ---- 1. 旧账户数据读取：读到的旧记录进训练概览、近期进步与训练历史 ----
            page, errors = new_page(seed=empty, session=session)
            page.goto(f"{url}#/data")
            page.wait_for_timeout(1500)
            body = page.locator(".ep-data").inner_text()
            imported = page.evaluate("JSON.parse(localStorage.getItem('easy_account_state_v1:u1') || localStorage.getItem('gym_state_v1')).workouts.length")
            check("1 旧账户记录读进来并并入这台设备", lambda: (
                expect(page.locator('.ep-data [aria-label="训练概览"]')).to_be_visible(),
                expect(page.locator('.ep-data [aria-label="近期进步"]')).to_be_visible(),
                expect(page.locator('.ep-data [aria-label="身体数据"]')).to_be_visible(),
                _assert(imported == 3, f"并入的训练次数不对：{imported}"),
                _assert("3 天" in body, f"累计训练不是 3 天：{body[:200]}"),
            ))
            order = page.locator(".ep-data section[aria-label]").evaluate_all("els => els.map(e => e.getAttribute('aria-label'))")
            check("1 数据首页是旧版顺序", lambda: _assert(
                [n for n in order if n in ("训练概览", "近期进步", "身体数据")] == ["训练概览", "近期进步", "身体数据"],
                f"顺序不对：{order}"))
            page.locator('.ep-data .ep-row:has-text("训练历史")').click()
            page.wait_for_url("**/#/history")
            check("1 训练历史入口可达", lambda: expect(page.get_by_role("heading", name="训练历史", exact=True).first).to_be_visible())
            page.close()

            # ---- 2. 旧新训练组去重：已并入的组不再算一次 ----
            page, errors = new_page(seed=empty, session=session)
            page.goto(f"{url}#/data")
            page.wait_for_timeout(1500)
            state = page.evaluate("""() => {
              const raw = localStorage.getItem('easy_account_state_v1:u1') || localStorage.getItem('gym_state_v1');
              const s = JSON.parse(raw);
              const sids = (s.workouts || []).flatMap(w => w.entries.flatMap(e => e.sets.map(x => x.sid).filter(Boolean)));
              return { workouts: (s.workouts || []).length, days: new Set((s.workouts || []).map(w => w.d)).size, sids: sids.length };
            }""")
            overview = page.locator('.ep-data [aria-label="训练概览"]').inner_text()
            check("2 已并入的旧组不重复计数", lambda: (
                _assert(state["workouts"] == 3 and state["days"] == 3 and state["sids"] >= 4, f"并入结果不对：{state}"),
                _assert("3 天" in overview and "6 天" not in overview, f"训练概览把旧组算了两遍：{overview[:160]}"),
            ))
            page.close()

            # ---- 3. 旧记录读到了、还没并入（云端读取失败，只有缓存）也照实算 ----
            page, errors = new_page(seed=empty, session=session, pull="fail", cache={
                "key": "easy_account_legacy_sets_v1:u1", "profileId": "p1", "rows": CACHE_ROWS, "sportDays": [],
                "shape": 2, "at": 9999999999999, "seq": 7})
            page.goto(f"{url}#/data")
            page.wait_for_timeout(1500)
            body = page.locator(".ep-data").inner_text()
            overview3 = page.locator('.ep-data [aria-label="训练概览"]').inner_text()
            check("3 旧记录没并入时统计照实显示", lambda: (
                _assert("2 天" in overview3, f"没有按缓存的旧记录算：{overview3[:200]}"),
                _assert("还没有记录" not in body, f"把读到的旧记录写成了没有记录：{body[:200]}"),
            ))
            page.goto(f"{url}#/history")
            page.wait_for_timeout(1000)
            check("3 历史页列出只读的旧账户记录", lambda: expect(page.locator('[aria-label="旧账户记录"]')).to_be_visible())
            page.close()

            # ---- 4. 账号切换隔离：甲的记录不进本机，也不进乙 ----
            accounts = {"13800000001": {"id": "uA", "email": "a@example.com", "name": "甲账户"},
                        "13800000002": {"id": "uB", "email": "b@example.com", "name": "乙账户"}}
            page = browser.new_page(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True,
                                    locale="zh-CN", service_workers="block")
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.add_init_script(
                "localStorage.setItem('gym_guest','1');"
                "localStorage.setItem('gym_state_v1', %s);"
                "localStorage.setItem('easy_account_state_v1:uA', %s);"
                "localStorage.setItem('easy_account_state_v1:uB', %s);"
                % (json.dumps(json.dumps(empty)), json.dumps(json.dumps(empty)), json.dumps(json.dumps(empty))))

            def stub2(route):
                target = route.request.url
                if "/functions/v1/easy-phone-auth" in target:
                    body = json.loads(route.request.post_data or "{}")
                    acc = accounts.get(str(body.get("phone") or body.get("account") or "").strip())
                    route.fulfill(status=200, content_type="application/json",
                                  json={"email": acc["email"]} if acc else {"code": "NOT_CONFIGURED"})
                    return
                if "/auth/v1/token" in target:
                    body = json.loads(route.request.post_data or "{}")
                    email = str(body.get("email") or "")
                    acc = next((a for a in accounts.values() if a["email"] == email), None)
                    if acc:
                        route.fulfill(status=200, content_type="application/json", json={
                            "access_token": "tok-" + acc["id"], "refresh_token": "ref-" + acc["id"], "expires_in": 3600,
                            "user": {"id": acc["id"], "email": email}})
                    else:
                        route.fulfill(status=400, content_type="application/json", json={"error": "invalid_grant"})
                    return
                if "/auth/v1/user" in target:
                    token = route.request.headers.get("authorization", "")
                    uid = token.split("tok-")[-1] or "uA"
                    route.fulfill(status=200, content_type="application/json", json={"id": uid, "email": ""})
                    return
                if "/rest/v1/rpc/easy_v2_me" in target:
                    token = route.request.headers.get("authorization", "")
                    uid = token.split("tok-")[-1] or "uA"
                    acc = next((a for a in accounts.values() if a["id"] == uid), accounts["13800000001"])
                    route.fulfill(status=200, content_type="application/json", json={
                        "user_id": uid, "legacy_profile_id": "p1", "display_name": acc["name"], "active": True})
                    return
                if "/rest/v1/rpc/easy_v2_pull" in target:
                    token = route.request.headers.get("authorization", "")
                    uid = token.split("tok-")[-1] or "uA"
                    rows = legacy_rows("a-") if uid == "uA" else legacy_rows("b-")
                    route.fulfill(status=200, content_type="application/json", json={
                        "owner_id": uid, "items": rows, "server_seq": len(rows), "has_more": False})
                    return
                if "supabase.co" in target:
                    route.fulfill(status=404, content_type="application/json", json={"code": "PGRST202"})
                    return
                if target.startswith(url):
                    route.continue_()
                else:
                    route.abort()

            page.route("**/*", stub2)
            page.goto(f"{url}#/account")
            page.wait_for_timeout(800)

            def login(number, password="passw0rd123"):
                page.locator('.ep-account [aria-label="登录"] input[type="text"]').first.fill(number)
                page.locator('.ep-account input[type="password"]').first.fill(password)
                page.get_by_role("button", name="登录", exact=True).click()
                page.wait_for_timeout(1800)

            def data_text():
                page.goto(f"{url}#/data")
                page.wait_for_timeout(1200)
                return page.locator(".ep-data").inner_text()

            login("13800000001")
            a_text = data_text()
            a_state = page.evaluate("JSON.parse(localStorage.getItem('easy_account_state_v1:uA')).workouts.length")
            check("4 登录甲：数据页是甲的记录", lambda: (
                _assert("3 天" in a_text, f"甲的数据页不对：{a_text[:200]}"),
                _assert(a_state == 3, f"甲的副本不对：{a_state}"),
            ))
            page.goto(f"{url}#/account")
            page.wait_for_timeout(600)
            page.get_by_role("button", name="退出登录").click()
            page.wait_for_timeout(1500)
            local_text = data_text()
            local_state = page.evaluate("JSON.parse(localStorage.getItem('gym_state_v1')).workouts.length")
            check("4 退出后回到本机副本（没有甲的记录）", lambda: (
                _assert(local_state == 0, f"本机副本里留着账户记录：{local_state}"),
                _assert("0 天" in local_text, f"本机数据页不是空：{local_text[:160]}"),
            ))
            page.goto(f"{url}#/account")
            page.wait_for_timeout(600)
            login("13800000002")
            b_text = data_text()
            b_ids = page.evaluate("JSON.parse(localStorage.getItem('easy_account_state_v1:uB')).workouts.flatMap(w => w.entries.flatMap(e => e.sets.map(s => s.sid)))")
            check("4 登录乙：看不到甲的记录", lambda: (
                _assert(all(str(i).startswith("b-") for i in b_ids), f"乙的副本里混进了甲的组：{b_ids}"),
                _assert("3 天" in b_text, f"乙的数据页不对：{b_text[:200]}"),
            ))
            page.close()

            # ---- 5. 手机页面：三个宽度、五个页面、数据首页顺序、无横向溢出、无控制台错误 ----
            routine = {"id": "r1", "name": "推胸", "emoji": "arm", "ex": [{"id": "0027", "sets": 3, "reps": 8, "weight": 60}]}
            for width, height in [(320, 800), (390, 844), (430, 932)]:
                page, errors = new_page(width=width, height=height, seed={**empty, "routines": [routine], "bodyweight": [{"d": "2026-12-10", "w": 70, "t": 0}]})
                for route_path, title in [("recovery", "恢复"), ("training", "训练"), ("data", "数据"),
                                         ("settings/privacy", "隐私与安全"), ("settings/about", "关于与更新")]:
                    page.goto(f"{url}#/{route_path}")
                    expect(page.get_by_role("heading", name=title, exact=True).first).to_be_visible()
                    assert page.evaluate("document.documentElement.scrollWidth") <= width, f"{route_path} 横向溢出 {width}"
                page.goto(f"{url}#/data")
                page.wait_for_timeout(600)
                order = page.locator(".ep-data section[aria-label]").evaluate_all("els => els.map(e => e.getAttribute('aria-label'))")
                check(f"5 {width}：数据首页旧版顺序且无溢出", lambda: _assert(
                    [n for n in order if n in ("训练概览", "近期进步", "身体数据")] == ["训练概览", "近期进步", "身体数据"],
                    f"顺序不对：{order}"))
                if SHOTS:
                    SHOTS.mkdir(parents=True, exist_ok=True)
                    page.screenshot(path=str(SHOTS / f"{width}-data.png"), full_page=True)
                check(f"5 {width}：无控制台错误", lambda: _assert(not errors, f"控制台错误：{errors[:2]}"))
                page.close()

            # ---- 6. 核心训练流程：开始 → 记一组 → 结束并保存 → 历史里查到 ----
            page, errors = new_page(seed={**empty, "routines": [routine]})
            weekday = page.evaluate("new Date().getDay()")
            page.close()
            page, errors = new_page(seed={**empty, "routines": [routine], "week": {str(weekday): ["r1"]}})
            page.goto(f"{url}#/training")
            page.wait_for_timeout(800)
            expect(page.locator(".ep-today-main").first).to_be_visible()
            page.locator(".ep-today-main").first.click()
            expect(page.locator(".sheet .ep-set-check").first).to_be_visible()
            page.locator(".sheet .ep-set-check").first.click()
            page.wait_for_timeout(300)
            page.get_by_role("button", name="完成", exact=True).click()
            page.wait_for_timeout(500)
            done_text = page.locator(".ep-today-progress").inner_text()
            page.get_by_role("button", name="结束并保存").click()
            page.wait_for_timeout(1500)
            saved = page.evaluate("JSON.parse(localStorage.getItem('gym_state_v1')).workouts.length")
            check("6 训练首页：进度、记组、结束并保存", lambda: (
                _assert("1" in done_text and "/ 3 组" in done_text, f"进度不对：{done_text[:80]}"),
                _assert(saved == 1, f"保存后历史里没有这条训练：{saved}"),
            ))
            page.goto(f"{url}#/history")
            page.wait_for_timeout(800)
            check("6 保存后训练历史里查到", lambda: expect(page.locator(".list .item").first).to_be_visible())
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
