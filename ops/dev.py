#!/usr/bin/env python3
"""Local, scoped development helper. Uses the existing release_pr.py; no alternate deployment path."""
import argparse
import json
import re
import subprocess
import sys
import time
from pathlib import Path, PurePosixPath

REPO = "h1509426121-pixel/gym-map"
STATE = ".openai/dev-task.json"
GENERATED = {"dist/index.html", "dist/sw.js", "dist/version.json", "docs/icon-reference.html"}
PAYLOAD = {"dist/index.html", "dist/sw.js", "dist/version.json", "dist/manifest.webmanifest", "dist/gym-icon-192.svg", "dist/gym-icon-512.svg"}
VERSION_FILE = "src/index.html"
VERSION_RE = re.compile(r'(<meta name="easy-pro-version" content=")([0-9]+\.[0-9]+\.[0-9]+)(")')
SHA = re.compile(r"[0-9a-f]{40}")
SLUG = re.compile(r"[a-z0-9][a-z0-9-]{1,47}")
SAFE_ROOTS = ("src/", "docs/", "tests/")
SAFE_FILES = {"floorplan.svg", "equipment.json", "AGENTS.md", "PROJECT_MAP.md", "DESIGN.md", "PRODUCT.md", "README.md"}
PROTECTED = re.compile(r"(?:^|/)(?:\.env[^/]*|[^/]*\.(?:key|pem|p12|sqlite[0-9]*|csv)|backups?|exports?|secrets?|supabase|migrations?|node_modules|\.openai)(?:/|$)", re.I)

def require(ok, message):
    if not ok:
        raise ValueError(message)

def run(root, *args, capture=True):
    p = subprocess.run(list(args), cwd=root, check=True, stdout=subprocess.PIPE if capture else None,
                       stderr=subprocess.PIPE if capture else None, text=True)
    return p.stdout.strip() if capture else ""

def git(root, *args):
    return run(root, "git", *args)

def root_path():
    return Path(git(Path.cwd(), "rev-parse", "--show-toplevel"))

def read_json(root, name):
    return json.loads((root / name).read_text(encoding="utf-8"))

def write_state(root, state):
    p = root / STATE
    p.parent.mkdir(parents=True, exist_ok=True)
    tmp = p.with_suffix(".tmp")
    tmp.write_text(json.dumps(state, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    tmp.replace(p)

def get_state(root):
    require((root / STATE).is_file(), "No task receipt; start a dedicated worktree first.")
    s = read_json(root, STATE)
    require(SHA.fullmatch(s["base"]) and SHA.fullmatch(s["pages"]) and git(root, "branch", "--show-current") == s["branch"], "Task receipt does not match checkout")
    return s

def routing(root, task):
    routes = read_json(root, "docs/development/routes.json")["routes"]
    q = task.casefold()
    def matches(keyword):
        if keyword.isascii():
            return re.search(r"(?<![a-z0-9_])" + re.escape(keyword.casefold()) + r"(?![a-z0-9_])", q) is not None
        return keyword in q
    hits = [r for r in routes if any(matches(k) for k in r["keywords"])]
    ids = [r["id"] for r in hits]
    if "protected" in ids:
        mode = "protected"
    elif any(k in q for k in ("全局", "所有", "全面", "完整检查", "整个软件", "系统性", "global", "audit")):
        mode = "global"
    else:
        if len(hits) > 1:
            hits = [r for r in hits if r["id"] != "release"]
        if [r["id"] for r in hits] == ["release"]:
            mode = "release-only"
        elif len(hits) == 1 and any(k in q for k in ("图标", "字体", "字号", "对齐", "按钮", "删掉", "颜色", "文字")):
            mode = "local"
        else:
            mode = "scoped"
    if mode == "global":
        hits = [r for r in routes if r["id"] not in ("protected", "release", "development")]
    def union(key):
        return list(dict.fromkeys(item for r in hits for item in r[key]))
    return {"mode": mode, "domains": [r["id"] for r in hits], "files": union("files"), "symbols": union("symbols"), "docs": union("docs"), "tests": union("tests")}

def changed(root, base="HEAD"):
    result = set()
    for args in (("diff", "--no-renames", "--name-only", "-z", base, "--"), ("ls-files", "--others", "--exclude-standard", "-z")):
        result.update(p for p in git(root, *args).split("\0") if p)
    return result

def allowed_path(path):
    p = PurePosixPath(path)
    return bool(path and not p.is_absolute() and ".." not in p.parts and not PROTECTED.search(path)
                and (path in SAFE_FILES or path.startswith(SAFE_ROOTS))
                and not path.startswith("docs/development/contract"))

def validate_scope(paths, approved):
    require(bool(approved), "Specify the exact approved source paths with --allow.")
    require(all(allowed_path(p) for p in approved), "Protected or unsupported path: use the separate reviewed process.")
    unexpected = set(paths) - set(approved) - GENERATED
    require(not unexpected, "Unrelated changed paths: " + ", ".join(sorted(unexpected)))
    require(all(not PROTECTED.search(p) for p in paths), "Protected path in change set.")

def next_version(value):
    require(re.fullmatch(r"[1-9]\d*\.(?:0|[1-9]\d?)\.(?:0|[1-9]\d?)", value), "Invalid base version")
    a, b, c = map(int, value.split("."))
    c += 1
    if c == 100:
        b, c = b + 1, 0
    if b == 100:
        a, b = a + 1, 0
    return f"{a}.{b}.{c}"

def fetch_heads(root):
    # Pin this repository, without printing a remote URL which could contain credentials.
    remote = git(root, "remote", "get-url", "origin")
    require(remote.rstrip("/").removesuffix(".git") in ("https://github.com/" + REPO, "git@github.com:" + REPO, "ssh://git@github.com/" + REPO), "Unexpected origin repository.")
    run(root, "git", "fetch", "--no-tags", "origin", "refs/heads/main:refs/remotes/origin/main", "refs/heads/gh-pages:refs/remotes/origin/gh-pages")
    return git(root, "rev-parse", "refs/remotes/origin/main"), git(root, "rev-parse", "refs/remotes/origin/gh-pages")

def start(root, slug, task):
    require(SLUG.fullmatch(slug), "Use a neutral, unique lowercase slug (2–48 characters).")
    scope = routing(root, task)
    require(scope["mode"] not in ("protected", "release-only"), "Protected or release-only task: use its existing reviewed workflow.")
    base, pages = fetch_heads(root)
    branch = "dev/" + slug
    target = root.parent / (root.name + "-dev-" + slug)
    require(not target.exists(), "Worktree path already exists; inspect existing task.")
    require(not git(root, "ls-remote", "--heads", "origin", "refs/heads/" + branch), "Remote task branch already exists.")
    run(root, "git", "worktree", "add", "-b", branch, str(target), base, capture=False)
    write_state(target, {"base": base, "pages": pages, "branch": branch, "mode": scope["mode"], "domains": scope["domains"], "started_at_unix": int(time.time())})
    print(json.dumps({"worktree": str(target), "branch": branch, "base": base, "pages": pages, "route": scope}, ensure_ascii=False, indent=2))

def source_files(root):
    """Repository-relative source names, always with '/' so the scope rules and the
    protected-path pattern see the same separators on every platform."""
    return [p.relative_to(root).as_posix() for p in sorted((root / "src").rglob("*")) if p.is_file()]

def locate(root, literal, task):
    require(bool(literal.strip()) and len(literal) <= 200, "Provide a short exact selector or symbol.")
    scope = routing(root, task)
    paths = scope["files"] or source_files(root)
    hits = []
    for name in paths:
        p = root / name
        if not p.is_file():
            continue
        # Never print source text, credentials, or records; only current file positions.
        for n, line in enumerate(p.read_text(encoding="utf-8").splitlines(), 1):
            if literal.casefold() in line.casefold():
                hits.append(f"{name}:{n}")
                if len(hits) >= 80:
                    return hits
    return hits

# Small, deterministic feedback loops. This is not the release gate.
FOCUSED = {
    "typography": ("tests/design-foundation.test.mjs",),
    "icons": ("tests/icons.test.mjs",),
    "map": ("tests/map-picker.test.mjs", "tests/record-core.test.mjs", "tests/design-foundation.test.mjs"),
    "training": ("tests/record-core.test.mjs",),
    "plan": ("tests/record-core.test.mjs",),
    "nutrition": ("tests/record-core.test.mjs",),
    "data": ("tests/record-core.test.mjs",),
    "layout": ("tests/design-foundation.test.mjs",),
    "settings": ("tests/design-foundation.test.mjs", "tests/record-core.test.mjs"),
    "development": ("tests/test_release_dev.py", "tests/source-bundle.test.mjs"),
    "release": ("tests/test_release_pr.py", "tests/test_release_dev.py"),
}

# Advisory first-read paths; the route's remaining files are dependency candidates, not required input.
PRIMARY = {
    "typography": ("src/typography.css", "src/styles/typography-roles.css", "src/typography.js"),
    "icons": ("src/icons.js", "src/styles/icons.css", "src/index.html"),
    "map": ("src/map.js", "src/styles/map.css", "src/map-catalog.js", "src/app-navigation.js"),
    "training": ("src/journal/daily-execution.js", "src/journal/recording-input.js", "src/record-core.js"),
    "plan": ("src/plans.js", "src/journal/daily-execution.js", "src/styles/journal-base.css"),
    "nutrition": ("src/journal/nutrition.js", "src/styles/journal-base.css", "src/record-core.js"),
    "data": ("src/journal/history-report.js", "src/journal/trend.js", "src/measurements.js"),
    "layout": ("src/styles/viewport.css", "src/styles/shared-components.css", "src/styles/feature-layout.css"),
    "settings": ("src/app-settings.js", "src/journal/profile-picker.js", "src/styles/shared-components.css"),
    "development": ("ops/dev.py", "AGENTS.md", "docs/development/routes.json"),
    "release": ("ops/release_pr.py", "docs/release-automation.md", "ops/pages_release.py"),
}
BROWSER_DOMAINS = frozenset(("typography","icons","map","training","plan","nutrition","data","layout","settings"))

def task_context(root, task, literals=()):
    scope = routing(root, task)
    needles = list(dict.fromkeys(literals))
    require(len(needles) <= 4 and all(0 < len(x.strip()) <= 160 for x in needles), "Use up to four short exact identifiers or labels.")
    candidates = list(dict.fromkeys(scope["files"]))
    if not candidates:
        candidates = source_files(root)
    def readable(name):
        p = root / name
        return p.is_file() and not PROTECTED.search(name) and p.resolve().is_relative_to(root.resolve())
    candidates = [p for p in candidates if readable(p)]
    primary = list(dict.fromkeys(p for domain in scope["domains"] for p in PRIMARY.get(domain, ()) if p in candidates))
    matches = []
    # Search exact user identifiers locally; only return paths/line numbers, never source or private values.
    for name in candidates:
        if not needles:
            break
        p = root / name
        for n, line in enumerate(p.read_text(encoding="utf-8").splitlines(), 1):
            for i, literal in enumerate(needles):
                if literal.casefold() in line.casefold():
                    matches.append({"path": name, "line": n, "query_index": i})
                    if len(matches) >= 40:
                        break
            if len(matches) >= 40:
                break
        if len(matches) >= 40:
            break
    exact = list(dict.fromkeys(x["path"] for x in matches))
    first = list(dict.fromkeys(exact + primary + candidates))[:(8 if scope["mode"] == "global" else 4)]
    sizes = {p: (root / p).stat().st_size for p in candidates}
    return {"mode": scope["mode"], "domains": scope["domains"], "first_read": [{"path": p, "bytes": sizes[p]} for p in first],
            "exact_locations": matches, "more_if_needed": [p for p in candidates if p not in first],
            "contracts": scope["docs"], "test_plan": focused_plan(root, task)["commands"],
            "initial_source_bytes": sum(sizes[p] for p in first), "candidate_source_bytes": sum(sizes.values()),
            "note": "First reads are advisory, not a complete dependency analysis. Inspect actual imports, closure callers and CSS cascade before editing."}

def focused_plan(root, task, browser=False):
    scope = routing(root, task)
    domains = scope["domains"]
    # Unknown or cross-system scope cannot honestly be called a targeted pass.
    if scope["mode"] in ("global", "protected") or not domains or any(d not in FOCUSED for d in domains):
        commands = [["bash", "ops/preflight.sh", "--fast"]]
        if browser:
            commands += [["node", "tests/mobile-smoke.mjs"], ["node", "tests/scheme-c-ui.mjs"]]
        return {"mode": "fast-full", "domains": domains, "commands": commands, "release_verified": False}
    files = list(dict.fromkeys(p for d in domains for p in FOCUSED[d]))
    js = [p for p in files if p.endswith(".mjs")]
    py = [p for p in files if p.endswith(".py")]
    if js and "tests/source-bundle.test.mjs" not in js:
        js.append("tests/source-bundle.test.mjs")
    for name in js + py:
        require((root / name).is_file(), "Focused test is missing: " + name)
    commands = []
    if js:
        commands += [["node", "build.mjs"], ["node", "--test", *js]]
    for name in py:
        commands.append([sys.executable, "-m", "unittest", "discover", "-s", "tests", "-p", Path(name).name])
    if browser:
        if all(d in BROWSER_DOMAINS for d in domains):
            commands.append(["node", "tests/scheme-c-ui.mjs", "--focus", ",".join(domains)])
        else:
            if not js:
                commands.append(["node", "build.mjs"])
            commands += [["node", "tests/mobile-smoke.mjs"], ["node", "tests/scheme-c-ui.mjs"]]
    return {"mode": "focused", "domains": domains, "commands": commands, "release_verified": False}

def focused_test(root, task, plan_only=False, browser=False):
    plan = focused_plan(root, task, browser)
    print(json.dumps(plan, ensure_ascii=False, indent=2), flush=True)
    if plan_only:
        return
    t0 = time.monotonic()
    timings = []
    passed = False
    try:
        for command in plan["commands"]:
            start = time.monotonic()
            ok = False
            try:
                run(root, *command, capture=False)
                ok = True
            finally:
                timings.append({"command": command[:3], "seconds": round(time.monotonic()-start, 3), "passed": ok})
        passed = True
    finally:
        elapsed = round(time.monotonic() - t0, 3)
        if (root / STATE).is_file():
            state = get_state(root)
            state["iteration_runs"] = (state.get("iteration_runs", []) + [{"mode": plan["mode"], "domains": plan["domains"], "browser": browser, "seconds": elapsed, "passed": passed, "steps": timings}])[-30:]
            write_state(root, state)
        print("ITERATION_CHECK_" + ("PASSED" if passed else "FAILED"), elapsed, "seconds; complete PR CI still required.", flush=True)

def status(root):
    s = read_json(root, STATE) if (root / STATE).is_file() else {}
    return {"branch": git(root, "branch", "--show-current"), "head": git(root, "rev-parse", "HEAD"),
            "version": read_json(root, "dist/version.json")["version"], "changed": sorted(changed(root)),
            "task": s, "remote_status": "not queried; use exact PR/public release checks"}

def prepare(root, state, approved, full_local=False):
    require(git(root, "rev-parse", "HEAD") == state["base"], "Local commits exist; inspect task receipt before preparing.")
    require(fetch_heads(root)[0] == state["base"], "Main changed; re-review and resolve before submitting.")
    approved = set(approved)
    previous = state.get("approved")
    if previous is not None:
        require(set(previous) == approved, "Retry with the same --allow paths; inspect the receipt before changing scope.")
    before = changed(root)
    permitted = approved | ({VERSION_FILE} if state.get("auto_version") else set())
    validate_scope(before, permitted)
    require(bool(before - GENERATED), "No source changes to submit.")
    # Existing preview builds are welcome: the generator rewrites all generated artifacts before staging.
    original = json.loads(git(root, "show", state["base"] + ":dist/version.json"))["version"]
    path = root / VERSION_FILE
    html = path.read_text(encoding="utf-8")
    matches = list(VERSION_RE.finditer(html))
    require(len(matches) == 1 and matches[0].group(2) in {original, state.get("auto_version")}, "Do not manually bump version; the helper owns it.")
    state["approved"] = sorted(approved)
    write_state(root, state)
    # Rebuild at the original version on every attempt. A failed test never consumes another version.
    html = VERSION_RE.sub(lambda m: m[1] + original + m[3], html)
    if html != path.read_text(encoding="utf-8"):
        path.write_text(html, encoding="utf-8")
    run(root, "node", "build.mjs", capture=False)
    if changed(root).intersection(PAYLOAD):
        new = next_version(original)
        state["auto_version"] = new
        write_state(root, state)
        path.write_text(VERSION_RE.sub(lambda m: m[1] + new + m[3], html), encoding="utf-8")
        approved.add(VERSION_FILE)
        run(root, "node", "build.mjs", capture=False)
    else:
        state.pop("auto_version", None)
        write_state(root, state)
    full = full_local or (state.get("mode") != "local" and any(p.startswith("src/") or p in ("floorplan.svg", "equipment.json") for p in before - GENERATED))
    t0 = time.monotonic()
    if full:
        run(root, "bash", "ops/preflight.sh", capture=False)
        run(root, "node", "tests/mobile-smoke.mjs", capture=False)
        run(root, "node", "tests/scheme-c-ui.mjs", capture=False)
    else:
        run(root, "bash", "ops/preflight.sh", "--fast", capture=False)
    state["local_validation"] = "full" if full else "fast"
    state["local_check_seconds"] = round(time.monotonic() - t0, 2)
    write_state(root, state)
    paths = changed(root)
    validate_scope(paths, approved)
    require(fetch_heads(root)[0] == state["base"], "Main changed during checks; re-review before submitting.")
    return paths

def ensure_pr(root, s, message):
    require(SHA.fullmatch(s.get("head", "")) and git(root, "rev-parse", "HEAD") == s["head"], "Pinned task commit changed.")
    def prs():
        return json.loads(run(root, "gh", "pr", "list", "--repo", REPO, "--head", s["branch"], "--state", "all", "--json", "number,headRefOid,baseRefName,state"))
    found = prs()
    # A merged PR may have had its remote branch automatically deleted.
    if not found:
        remote = git(root, "ls-remote", "--heads", "origin", "refs/heads/" + s["branch"])
        if remote:
            require(remote.split()[0] == s["head"], "Remote branch differs; never force push.")
        else:
            require(fetch_heads(root)[0] == s["base"], "Main changed before push.")
            run(root, "git", "push", "origin", "HEAD:refs/heads/" + s["branch"], capture=False)
        require(fetch_heads(root)[0] == s["base"], "Main changed before PR creation.")
        run(root, "gh", "pr", "create", "--repo", REPO, "--base", "main", "--head", s["branch"],
            "--title", message, "--body", "Scoped development task. Local validation: " + s.get("local_validation", "inspect receipt") + ". Full CI and exact public verification remain required.", capture=False)
        found = prs()
    require(len(found) == 1 and found[0]["headRefOid"] == s["head"] and found[0]["baseRefName"] == "main" and found[0]["state"] in ("OPEN", "MERGED"), "PR changed or ambiguous; inspect, do not recreate.")
    s["pr"] = found[0]["number"]
    write_state(root, s)
    return s

def resume(root, s, publish):
    require(bool(s.get("head")), "No pinned commit yet; inspect worktree before continuing.")
    require(not changed(root), "Uncommitted changes remain; inspect before resuming.")
    s = ensure_pr(root, s, s["message"])
    print(f"PR #{s['pr']} | {s['head']} | base {s['base']}")
    if publish:
        run(root, sys.executable, "ops/release_pr.py", str(s["pr"]), "--head", s["head"], "--base", s["base"], "--publish", capture=False)

def finish(root, message, approved, publish, full_local=False):
    s = get_state(root)
    require(not s.get("head"), "Task already committed; use resume.")
    require(message.strip() and len(message) <= 100 and "\n" not in message, "Use a short neutral commit summary.")
    paths = prepare(root, s, set(approved), full_local)
    require(bool(paths), "Nothing changed.")
    run(root, "git", "add", "--", *sorted(paths), capture=False)
    require(set(git(root, "diff", "--cached", "--no-renames", "--name-only", "-z").split("\0")) - {""} == paths, "Staged scope changed.")
    run(root, "git", "commit", "-m", message, capture=False)
    s.update(head=git(root, "rev-parse", "HEAD"), message=message)
    write_state(root, s)
    resume(root, s, publish)

def main():
    p = argparse.ArgumentParser(description=__doc__)
    sub = p.add_subparsers(dest="cmd", required=True)
    a = sub.add_parser("route"); a.add_argument("task")
    a = sub.add_parser("locate"); a.add_argument("literal"); a.add_argument("--task", default="")
    a = sub.add_parser("start"); a.add_argument("slug"); a.add_argument("--task", required=True)
    sub.add_parser("status")
    a = sub.add_parser("context"); a.add_argument("--task", required=True); a.add_argument("--find", action="append", default=[])
    a = sub.add_parser("test"); a.add_argument("--task", required=True); a.add_argument("--plan", action="store_true", help="show selected test commands without running them"); a.add_argument("--browser", action="store_true", help="run scoped browser checks with installed Playwright")
    a = sub.add_parser("finish"); a.add_argument("--message", required=True); a.add_argument("--allow", action="append", default=[]); a.add_argument("--publish", action="store_true"); a.add_argument("--full-local", action="store_true", help="run complete local browser regression even for a small change")
    a = sub.add_parser("resume"); a.add_argument("--publish", action="store_true")
    args = p.parse_args()
    try:
        root = root_path()
        if args.cmd == "route": print(json.dumps(routing(root, args.task), ensure_ascii=False, indent=2))
        elif args.cmd == "locate": print("\n".join(locate(root, args.literal, args.task)))
        elif args.cmd == "start": start(root, args.slug, args.task)
        elif args.cmd == "status": print(json.dumps(status(root), ensure_ascii=False, indent=2))
        elif args.cmd == "context": print(json.dumps(task_context(root, args.task, args.find), ensure_ascii=False, indent=2))
        elif args.cmd == "test": focused_test(root, args.task, args.plan, args.browser)
        elif args.cmd == "finish": finish(root, args.message, args.allow, args.publish, args.full_local)
        elif args.cmd == "resume": resume(root, get_state(root), args.publish)
    except (ValueError, KeyError, OSError, subprocess.SubprocessError) as exc:
        print("DEV_STOPPED: " + (str(exc) if isinstance(exc, ValueError) else type(exc).__name__) + "; inspect current task, do not blindly retry.", file=sys.stderr)
        return 1
    return 0

if __name__ == "__main__":
    sys.exit(main())
