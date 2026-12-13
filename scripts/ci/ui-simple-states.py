"""带数据状态的真实浏览器验收（简洁界面）：15 种状态逐个用真实点击走一遍。

账户请求全部由本地替身应答（page.route），不碰生产；没有真实账户与真实设备。
种子数据写在 localStorage 的 gym_state_v1 里，和应用自己的保存格式一致。
"""
import functools
import http.server
import json
import os
import pathlib
import sys
import tempfile
import threading

from playwright.sync_api import expect, sync_playwright

ROOT = pathlib.Path(sys.argv[1]).resolve()
SHOTS = pathlib.Path(sys.argv[2]).resolve() if len(sys.argv) > 2 else None
results = []


def record(name, ok, note=""):
    results.append((name, ok, note))


def main():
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
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"))

            def new_page(width=390, height=844, seed=None, session=None, pull=None, pull_delay=0):
                page = browser.new_page(viewport={"width": width, "height": height}, is_mobile=True, has_touch=True,
                                        locale="zh-CN", service_workers="block")
                errors = []
                page.on("pageerror", lambda e: errors.append(str(e)))
                state = dict(seed or {})
                uid = (session or {}).get("user", {}).get("id", "u1")
                page.add_init_script(
                    "localStorage.setItem('gym_guest','1');"
                    "localStorage.setItem('gym_state_v1', %s);" % json.dumps(json.dumps(state))
                    + ("localStorage.setItem('easy_account_session_v1', %s);"
                       "localStorage.setItem('easy_account_active_owner_v1', %s);"
                       "localStorage.setItem('easy_account_state_v1:%s', %s);"
                       % (json.dumps(json.dumps(session)), json.dumps(json.dumps({"owner": uid})), uid,
                          json.dumps(json.dumps(state))) if session else "")
                )
                # 本地替身：账户与云端请求都在这里应答，不碰生产。
                def stub(route):
                    target = route.request.url
                    uid = (session or {}).get("user", {}).get("id", "u1")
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
                        if pull == "hang":
                            return  # 请求一直不返回：页面停在「正在读取」
                        if pull_delay:
                            threading.Event().wait(pull_delay)
                        if pull is None:
                            route.fulfill(status=404, content_type="application/json", json={"code": "PGRST202"})
                        elif pull == "fail":
                            route.fulfill(status=500, content_type="application/json", json={"message": "stub failure"})
                        else:
                            route.fulfill(status=200, content_type="application/json", json={
                                "owner_id": uid, "items": pull, "server_seq": len(pull), "has_more": False})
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
                page.wait_for_timeout(500)
                return page, errors

            today = None
            page, errors = new_page()
            today = page.evaluate("new Date().toISOString().slice(0,10)")
            weekday = page.evaluate("new Date().getDay()")
            page.close()

            routine = {"id": "r1", "name": "推胸", "emoji": "arm", "ex": [{"id": "0027", "sets": 3, "reps": 8, "weight": 60}]}
            live = {
                "id": "a1", "d": today, "start": 1, "routineIds": ["r1"], "name": "推胸", "cur": 0,
                "entries": [{"id": "0027", "target": {"id": "0027", "sets": 3, "reps": 8, "weight": 60},
                             "sets": [{"w": 60, "r": 8, "done": False}, {"w": 60, "r": 8, "done": False}, {"w": 60, "r": 8, "done": False}]}],
            }
            map_item = {"id": "eq-1", "label": "坐姿推胸机", "kind": "machine", "x": 150, "y": 210, "w": 160, "h": 90, "exIds": ["0027"]}
            venue = {"venue": {"name": "二楼健身房", "basemap": {"kind": "none"}, "items": [map_item]}}

            # ---- 1. 没有计划、没有训练记录 ----
            page, errors = new_page(seed={"routines": [], "week": {}, "workouts": [], "active": None, "gymMaps": {}})
            page.goto(f"{url}#/training")
            expect(page.get_by_role("heading", name="训练", exact=True).first).to_be_visible()
            body = page.locator(".ep-training").inner_text()
            record("1 没有计划、没有训练记录", "还没有训练计划" in body and "去安排训练" in body, body[:120])
            page.goto(f"{url}#/data")
            body = page.locator(".ep-data").inner_text()
            record("1 没有训练记录时数据页如实写 0 天 0 组、入口照常在",
                   "0 天" in body and "训练历史" in body and "训练统计" in body, body[:160])
            page.close()

            # ---- 2. 有计划但今天未训练 ----
            page, errors = new_page(seed={"routines": [routine], "week": {str(weekday): ["r1"]}, "workouts": [], "active": None, "gymMaps": {}})
            page.goto(f"{url}#/training")
            expect(page.locator(".ep-today-list .ep-today-row").first).to_be_visible()
            row_text = page.locator(".ep-today-row").first.inner_text()
            record("2 有计划但今天未训练", "0/3" in row_text and page.locator(".ep-add-link").count() == 1, row_text[:120])
            # 点开动作：直接开始今天这堂，面板里记组
            page.locator(".ep-today-main").first.click()
            expect(page.locator(".sheet .ep-set-check").first).to_be_visible()
            record("2 点开动作即开始今天这堂并打开面板", page.locator(".sheet .ep-set-check").count() == 3, "")
            page.close()

            # ---- 3. 有进行中的训练 ----
            page, errors = new_page(seed={"routines": [routine], "week": {}, "workouts": [], "active": live, "gymMaps": {}})
            page.goto(f"{url}#/training")
            body = page.locator(".ep-training").inner_text()
            record("3 有进行中的训练", "继续训练" in body, body[:120])
            if SHOTS:
                SHOTS.mkdir(parents=True, exist_ok=True)
                page.screenshot(path=str(SHOTS / "390-training-in-progress.png"))

            # ---- 4. 完成一组后回到训练列表 ----
            page.locator(".ep-today-main").first.click()
            expect(page.locator(".sheet .ep-set-check").first).to_be_visible()
            page.locator(".sheet .ep-set-check").first.click()
            page.wait_for_timeout(200)
            page.get_by_role("button", name="完成", exact=True).click()
            page.wait_for_timeout(400)
            after = page.locator(".ep-today-row").first.inner_text()
            record("4 完成一组后回到训练列表", "1/3" in after, after[:120])
            if SHOTS:
                page.screenshot(path=str(SHOTS / "390-training-one-set-done.png"))

            # ---- 5. 「继续训练」进完整训练页，再回来已记的那一组还在 ----
            page.get_by_role("button", name="继续训练").click()
            page.wait_for_url("**/#/workout")
            page.goto(f"{url}#/training")
            page.wait_for_timeout(400)
            after_full = page.locator(".ep-today-row").first.inner_text()
            record("5 进完整训练页再回来，已记的那一组还在", "1/3" in after_full, after_full[:120])
            page.close()

            # ---- 6. 已有体重和趋势 ----
            page, errors = new_page(seed={"routines": [], "week": {}, "workouts": [], "active": None, "gymMaps": {},
                                          "bodyweight": [{"d": "2026-12-01", "w": 70.2, "t": 0}, {"d": "2026-12-05", "w": 69.8, "t": 0}, {"d": "2026-12-10", "w": 69.4, "t": 0}]})
            page.goto(f"{url}#/data/body")
            body = page.locator('[aria-label="体重趋势"]').inner_text()
            record("6 已有体重和趋势（身体数据详情）", "69.4" in body and page.locator(".ep-weight-chart").count() == 1, body[:150])
            if SHOTS:
                page.screenshot(path=str(SHOTS / "390-data-with-body.png"))
            page.close()

            # ---- 7. 没有体重：只留一句说明和一个入口 ----
            page, errors = new_page(seed={"routines": [], "week": {}, "gymMaps": {}, "active": None, "bodyweight": [],
                                          "workouts": [{"id": "w-1", "d": "2026-12-10", "start": 1, "end": 2, "name": "推胸", "routineIds": [],
                                                        "entries": [{"id": "0027", "target": {"id": "0027"}, "sets": [{"w": 60, "r": 8, "done": True}]}]}]})
            page.goto(f"{url}#/data/body")
            body = page.locator('[aria-label="体重趋势"]').inner_text()
            record("7 没有体重时只留一句说明和入口", "还没有体重记录" in body and page.locator(".ep-weight-chart").count() == 0, body[:150])
            page.close()

            # ---- 8/9/10. 账户的旧记录状态（本地替身） ----
            session = {"access_token": "tok", "refresh_token": "ref", "expires_at": 9999999999, "user": {"id": "u1", "email": ""}}
            page, errors = new_page(seed={"routines": [], "week": {}, "workouts": [], "active": None, "gymMaps": {}}, session=session, pull="hang")
            page.goto(f"{url}#/sync")
            page.wait_for_timeout(500)
            status = page.locator(".ep-sync").inner_text()
            record("8 已登录但云数据正在读取", "正在读取" in status, status[:160])
            page.close()

            page, errors = new_page(seed={"routines": [], "week": {}, "workouts": [], "active": None, "gymMaps": {}}, session=session, pull="fail")
            page.goto(f"{url}#/sync")
            page.wait_for_timeout(2000)
            status = page.locator(".ep-sync").inner_text()
            record("9 云数据读取失败", "旧记录没有读到" in status and "重新读取" in status, status[:200])
            if SHOTS:
                page.screenshot(path=str(SHOTS / "390-data-read-failed.png"))
            page.close()

            page, errors = new_page(seed={"routines": [], "week": {}, "workouts": [], "active": None, "gymMaps": {}}, session=session, pull=[])
            page.goto(f"{url}#/sync")
            page.wait_for_timeout(2000)
            status = page.locator(".ep-sync").inner_text()
            record("10 账户确实没有历史记录", "这个账户里没有训练记录" in status, status[:200])
            page.close()

            # ---- 11/12. 旧版备份导入与重复导入 ----
            backup = {
                "_schemaVersion": 1,
                "profiles": [{"id": "p1", "name": "旧版训练人"}],
                "movements": [{"id": "m1", "name": "平板杠铃卧推"}],
                "sets": [
                    {"id": "s1", "profileId": "p1", "day": "2026-11-01", "movementId": "m1", "mode": "total", "setType": "work", "weight": 40, "reps": 10},
                    {"id": "s2", "profileId": "p1", "day": "2026-11-01", "movementId": "m1", "mode": "total", "setType": "work", "weight": 45, "reps": 8},
                ],
                "bodyStats": [{"profileId": "p1", "day": "2026-11-01", "weight": 71}],
            }
            with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False, encoding="utf-8") as fh:
                json.dump(backup, fh)
                backup_path = fh.name
            page, errors = new_page(seed={"routines": [], "week": {}, "workouts": [], "active": None, "gymMaps": {}})
            page.goto(f"{url}#/migrate")
            page.wait_for_timeout(600)
            page.locator('input[type="file"]').first.set_input_files(backup_path)
            page.wait_for_timeout(800)
            before = page.locator("body").inner_text()
            record("11 有旧版备份可以导入（读到了预览）", "旧版训练人" in before or "预览" in before or "迁" in before, before[:200])
            confirm = page.get_by_role("button", name="导入到这台设备")
            if confirm.count():
                confirm.click()
                page.wait_for_timeout(1000)
                record("11 导入后历史里出现旧记录", page.evaluate("JSON.parse(localStorage.getItem('gym_state_v1')).workouts.length") >= 1, "")
                # 12. 同一份备份再导入一次
                page.locator('input[type="file"]').first.set_input_files(backup_path)
                page.wait_for_timeout(800)
                confirm = page.get_by_role("button", name="导入到这台设备")
                if confirm.count():
                    confirm.click()
                    page.wait_for_timeout(1000)
                count = page.evaluate("JSON.parse(localStorage.getItem('gym_state_v1')).workouts.length")
                record("12 同一份旧版备份重复导入不产生重复记录", count == 1, f"workouts={count}")
            else:
                record("11 有旧版备份可以导入（读到了预览）", False, "没有找到「导入到这台设备」按钮")
            page.close()

            # ---- 13. 两个账户来回登录（本地替身）：两份副本互不混合 ----
            accounts = {"13800000001": {"id": "uA", "email": "a@example.com", "name": "甲账户"},
                        "13800000002": {"id": "uB", "email": "b@example.com", "name": "乙账户"}}
            workout_a = {"id": "w-a", "d": "2026-11-20", "start": 1, "end": 2, "name": "甲的训练", "routineIds": [],
                         "entries": [{"id": "0025", "target": {"id": "0025"}, "sets": [{"w": 60, "r": 8, "done": True}]}]}

            class TwoAccounts(dict):
                pass

            page = browser.new_page(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True,
                                    locale="zh-CN", service_workers="block")
            page.add_init_script(
                "localStorage.setItem('gym_guest','1');"
                "localStorage.setItem('gym_state_v1', %s);"
                "localStorage.setItem('easy_account_state_v1:uA', %s);"
                "localStorage.setItem('easy_account_state_v1:uB', %s);"
                % (json.dumps(json.dumps({"routines": [], "week": {}, "workouts": [], "active": None, "gymMaps": {}})),
                   json.dumps(json.dumps({"routines": [], "week": {}, "workouts": [workout_a], "active": None, "gymMaps": {}})),
                   json.dumps(json.dumps({"routines": [], "week": {}, "workouts": [], "active": None, "gymMaps": {}}))))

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
                    route.fulfill(status=200, content_type="application/json", json={
                        "owner_id": uid, "items": [], "server_seq": 0, "has_more": False})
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
            page.wait_for_timeout(600)

            def login(number, password="passw0rd123"):
                page.locator('.ep-account [aria-label="登录"] input[type="text"]').first.fill(number)
                page.locator('.ep-account input[type="password"]').first.fill(password)
                page.get_by_role("button", name="登录", exact=True).click()
                page.wait_for_timeout(1500)

            login("13800000001")
            a_text = page.locator(".ep-account .ep-subhead-summary").inner_text()
            a_workouts = page.evaluate("JSON.parse(localStorage.getItem('gym_state_v1')).workouts.length")
            record("13 登录甲账户：看到的是甲的副本", "甲账户" in a_text and a_workouts == 1, f"{a_text[:40]} workouts={a_workouts}")

            page.get_by_role("button", name="退出登录").click()
            page.wait_for_timeout(1200)
            local_workouts = page.evaluate("JSON.parse(localStorage.getItem('gym_state_v1')).workouts.length")
            record("13 退出后回到本机副本（不是甲的记录）", local_workouts == 0, f"workouts={local_workouts}")

            login("13800000002")
            b_text = page.locator(".ep-account .ep-subhead-summary").inner_text()
            b_workouts = page.evaluate("JSON.parse(localStorage.getItem('gym_state_v1')).workouts.length")
            record("13 再登录乙账户：看不到甲的训练记录", "乙账户" in b_text and b_workouts == 0, f"{b_text[:40]} workouts={b_workouts}")
            page.close()

            # ---- 14/15. 地图中有 / 没有进行中的训练 ----
            page, errors = new_page(seed={"routines": [routine], "week": {}, "workouts": [], "active": live, "gymMaps": venue})
            page.goto(f"{url}#/gym-map")
            page.locator('svg [role="button"]').first.click()
            page.wait_for_timeout(300)
            page.get_by_role("button", name="记录训练").click()
            page.wait_for_timeout(800)
            entries = page.evaluate("JSON.parse(localStorage.getItem('gym_state_v1')).active.entries.length")
            record("14 地图中已经有进行中的训练：加进这一堂，不另开", entries == 1, f"entries={entries}")
            page.close()

            page, errors = new_page(seed={"routines": [], "week": {}, "workouts": [], "active": None, "gymMaps": venue})
            page.goto(f"{url}#/gym-map")
            page.locator('svg [role="button"]').first.click()
            page.wait_for_timeout(300)
            page.get_by_role("button", name="记录训练").click()
            page.wait_for_timeout(1000)
            active = page.evaluate("JSON.parse(localStorage.getItem('gym_state_v1')).active")
            record("15 地图中没有进行中的训练：按今天开一堂并落在训练页", bool(active) and page.url.endswith("#/training"), f"active={bool(active)} url={page.url[-30:]}")
            if SHOTS:
                page.screenshot(path=str(SHOTS / "390-map-recorded.png"))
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
