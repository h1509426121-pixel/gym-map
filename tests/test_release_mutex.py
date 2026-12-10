import json, sys, threading, unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "ops"))
import release_mutex as m
import release_pr as r

A, B = "a"*40, "b"*40

class FakeGit:
    """Model atomic create-ref and non-force fast-forward for sibling commits."""
    def __init__(self):
        self.ref = None
        self.trees = {}
        self.commits = {}
        self.guard = threading.Lock()
        self.race = None

    def api(self, path, method="GET", body=None):
        if path == "git/matching-refs/heads/" + m.BRANCH:
            with self.guard:
                return [] if self.ref is None else [self.receipt(self.ref)]
        if path == "git/trees":
            with self.guard:
                key = "tree" + str(len(self.trees))
                self.trees[key] = body["tree"][0]["content"]
                return {"sha": key}
        if path == "git/commits":
            with self.guard:
                key = "commit" + str(len(self.commits))
                self.commits[key] = body
                return {"sha": key}
        if path in ("git/refs", "git/refs/heads/" + m.BRANCH):
            if self.race:
                self.race.wait(timeout=3)
            with self.guard:
                new = body["sha"]
                if method == "POST":
                    if self.ref is not None:
                        raise ValueError("ref exists")
                else:
                    if body["force"] or self.commits[new]["parents"] != [self.ref]:
                        raise ValueError("not fast-forward")
                self.ref = new
                return self.receipt(new)
        raise AssertionError(path)

    def receipt(self, sha):
        return {"ref": m.REF, "object": {"sha": sha}}

    def tree_at(self, sha):
        tree = self.commits[sha]["tree"]
        return tree, {m.STATE: {"sha": tree}}

    def blob(self, entry):
        return self.trees[entry["sha"]].encode()

class ReleaseMutexTests(unittest.TestCase):
    def setUp(self):
        self.git = FakeGit()
        for name in ("api", "tree_at", "blob"):
            p = patch.object(m, name, getattr(self.git, name))
            p.start()
            self.addCleanup(p.stop)

    def contest(self):
        self.git.race = threading.Barrier(2)
        a, b = m.ReleaseMutex(69, A, B), m.ReleaseMutex(69, A, B)
        def claim(x):
            try:
                x.acquire()
                return True
            except ValueError:
                return False
        with ThreadPoolExecutor(max_workers=2) as pool:
            wins = list(pool.map(claim, (a, b)))
        self.git.race = None
        self.assertEqual(wins.count(True), 1)
        winner, loser = (a, b) if wins[0] else (b, a)
        winner.assert_owned()
        with self.assertRaises(ValueError):
            loser.release()
        with self.assertRaisesRegex(ValueError, "mutex held"):
            m.ReleaseMutex(70, A, B).acquire()
        winner.release()
        self.assertEqual(m.current()[1]["state"], "free")

    def test_initial_creation_and_repeated_fast_forward_races(self):
        self.contest()
        self.contest()

    def test_stale_owner_cannot_unlock_new_claim(self):
        first = m.ReleaseMutex(69, A, B)
        old = first.acquire()
        first.release()
        second = m.ReleaseMutex(70, A, B)
        second.acquire()
        first.claim = old
        with self.assertRaisesRegex(ValueError, "ownership lost"):
            first.release()
        second.assert_owned()

    def test_ambiguous_merge_preserves_lock(self):
        release = r.Release(69, A, B)
        def uncertain():
            release.mutex.ambiguous = True
            raise ValueError("unknown merge response")
        with patch.object(release, "execute_locked", side_effect=uncertain):
            with self.assertRaisesRegex(ValueError, "unknown merge"):
                release.execute()
        self.assertEqual(m.current()[1]["state"], "held")

    def test_safe_failure_releases_and_next_round_can_resume(self):
        release = r.Release(69, A, B)
        with patch.object(release, "execute_locked", side_effect=ValueError("CI pending")):
            with self.assertRaisesRegex(ValueError, "CI pending"):
                release.execute()
        self.assertEqual(m.current()[1]["state"], "free")
        retry = m.ReleaseMutex(69, A, B)
        retry.acquire()
        retry.assert_owned()

if __name__ == "__main__":
    unittest.main()
