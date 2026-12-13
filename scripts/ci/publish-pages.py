"""Promote a verified web build and restore the previous Pages tree on failure."""
import argparse
import hashlib
import json
import os
import pathlib
import shutil
import subprocess
import tempfile
import time
import urllib.parse
import urllib.request


def git(*args, cwd=None):
    return subprocess.check_output(["git", *args], cwd=cwd, text=True).strip()


def digest(data):
    return hashlib.sha256(data).hexdigest()


def verify(url, checks, timeout):
    deadline = time.monotonic() + timeout
    while True:
        try:
            for name, expected in checks.items():
                target = url.rstrip("/") + "/" + urllib.parse.quote(name)
                request = urllib.request.Request(
                    target + "?release=" + expected,
                    headers={"Cache-Control": "no-cache"},
                )
                with urllib.request.urlopen(request, timeout=10) as response:
                    if digest(response.read()) != expected:
                        raise ValueError(f"Unexpected content for {name}")
            return
        except (OSError, ValueError) as error:
            if time.monotonic() >= deadline:
                raise RuntimeError(f"Public verification failed: {error}") from error
            time.sleep(5)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("dist", type=pathlib.Path)
    parser.add_argument("url")
    parser.add_argument("--initial-pages-sha", default="")
    parser.add_argument("--timeout", type=int, default=180)
    args = parser.parse_args()
    branch = "refs/heads/gh-pages"
    source = git("rev-parse", "HEAD")
    version = json.loads(pathlib.Path("frontend/package.json").read_text())["version"]
    git("fetch", "origin", branch)
    previous = git("rev-parse", "FETCH_HEAD")
    try:
        receipt = json.loads(git("show", f"{previous}:release-source.json"))
    except (subprocess.CalledProcessError, ValueError):
        receipt = {}
    if receipt.get("publisher") != "easy-pro-integration" and previous != args.initial_pages_sha:
        raise SystemExit("First cutover requires approval of the current Pages commit.")

    checks = {
        path.relative_to(args.dist).as_posix(): digest(path.read_bytes())
        for path in sorted(args.dist.rglob("*")) if path.is_file()
    }
    required = {"index.html", "sw.js", "version.json"}
    if not required <= checks.keys():
        raise SystemExit("The verified build is incomplete.")
    manifest = json.loads((args.dist / "version.json").read_text())
    if manifest != {"version": version, "channel": "stable", "schema": 1, "sha256": checks["index.html"]}:
        raise SystemExit("The stable version manifest does not match the verified build.")
    previous_checks = {
        name: digest(subprocess.check_output(["git", "show", f"{previous}:{name}"]))
        for name in required
    }
    with tempfile.TemporaryDirectory() as scratch:
        git("worktree", "add", "--detach", scratch, previous)
        try:
            git("rm", "-rf", "--", ".", cwd=scratch)
            shutil.copytree(args.dist, scratch, dirs_exist_ok=True)
            root = pathlib.Path(scratch)
            (root / ".nojekyll").touch()
            (root / "release-source.json").write_text(json.dumps({
                "publisher": "easy-pro-integration", "source": source,
                "version": version, "files": checks,
            }, sort_keys=True) + "\n")
            public = {name: checks[name] for name in required}
            public["release-source.json"] = digest((root / "release-source.json").read_bytes())
            git("add", "-A", cwd=scratch)
            git("commit", "-m", f"Publish Easy Pro {version} ({source[:12]})", cwd=scratch)
            published = git("rev-parse", "HEAD", cwd=scratch)
            tree = git("rev-parse", f"{previous}^{{tree}}")
            rollback = git("commit-tree", tree, "-p", published, "-m", f"Restore Pages {previous}", cwd=scratch)
        finally:
            git("worktree", "remove", "--force", scratch)
    if os.getenv("GITHUB_ACTIONS") == "true":
        refs = git("ls-remote", "origin", "refs/heads/rebuild/opengym-base").split()
        if not refs or refs[0] != source:
            raise SystemExit("A newer integration commit superseded this release.")
    git("push", "origin", f"{published}:{branch}")
    try:
        verify(args.url, public, args.timeout)
    except Exception:
        # This push can only fast-forward the candidate it restores.
        git("push", "origin", f"{rollback}:{branch}")
        verify(args.url, previous_checks, args.timeout)
        print(f"Verified rollback to {previous}", flush=True)
        raise
    print(f"Verified Easy Pro {version} from {source}", flush=True)


if __name__ == "__main__":
    main()
