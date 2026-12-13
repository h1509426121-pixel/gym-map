"""Exercise publication and rollback with a disposable Git remote and HTTP site."""
import hashlib
import http.server
import json
import pathlib
import subprocess
import sys
import tempfile
import threading
import urllib.parse


def run(*args, cwd, check=True):
    return subprocess.run(args, cwd=cwd, check=check, capture_output=True, text=True)


def main():
    publisher = pathlib.Path(__file__).with_name("publish-pages.py").resolve()
    with tempfile.TemporaryDirectory() as directory:
        root = pathlib.Path(directory)
        repo = root / "repo"
        remote = root / "remote.git"
        run("git", "init", "--bare", str(remote), cwd=root)
        run("git", "init", str(repo), cwd=root)
        run("git", "config", "user.name", "Test", cwd=repo)
        run("git", "config", "user.email", "test@example.invalid", cwd=repo)
        for name in ("index.html", "sw.js"):
            (repo / name).write_text("original")
        (repo / "version.json").write_text('{"version":"3.16.8"}')
        run("git", "add", ".", cwd=repo)
        run("git", "commit", "-m", "Previous release", cwd=repo)
        previous = run("git", "rev-parse", "HEAD", cwd=repo).stdout.strip()
        run("git", "remote", "add", "origin", str(remote), cwd=repo)
        run("git", "push", "origin", "HEAD:refs/heads/gh-pages", cwd=repo)
        run("git", "push", "origin", "HEAD:refs/heads/rebuild/opengym-base", cwd=repo)
        (repo / "frontend").mkdir()
        (repo / "frontend/package.json").write_text('{"version":"3.16.9"}')
        dist = repo / "dist"
        dist.mkdir()

        class PageHandler(http.server.BaseHTTPRequestHandler):
            def do_GET(self):
                name = urllib.parse.urlsplit(self.path).path.removeprefix("/gym-map/")
                asset = subprocess.run(
                    ["git", "show", f"refs/heads/gh-pages:{name}"], cwd=remote,
                    capture_output=True,
                )
                self.send_response(404 if asset.returncode else 200)
                self.end_headers()
                self.wfile.write(asset.stdout.replace(b"broken release", b"bad CDN response"))

        with http.server.ThreadingHTTPServer(("127.0.0.1", 0), PageHandler) as server:
            threading.Thread(target=server.serve_forever, daemon=True).start()
            command = (sys.executable, str(publisher), str(dist),
                       f"http://127.0.0.1:{server.server_port}/gym-map/",
                       "--initial-pages-sha", previous, "--timeout", "0")
            def write_release(page):
                (dist / "index.html").write_bytes(page)
                (dist / "version.json").write_text(json.dumps({
                    "version": "3.16.9", "channel": "stable", "schema": 1,
                    "sha256": hashlib.sha256(page).hexdigest(),
                }))

            write_release(b"healthy release")
            (dist / "sw.js").write_text("healthy worker")
            first = run(*command, cwd=repo, check=False)
            assert first.returncode == 0, first.stderr
            print(first.stdout.strip())
            stable_tree = run("git", "rev-parse", "gh-pages^{tree}", cwd=remote).stdout
            write_release(b"broken release")
            second = run(*command, cwd=repo, check=False)
            assert second.returncode != 0 and "Verified rollback" in second.stdout, second.stderr
            assert stable_tree == run("git", "rev-parse", "gh-pages^{tree}", cwd=remote).stdout
            print(second.stdout.strip())


if __name__ == "__main__":
    main()
