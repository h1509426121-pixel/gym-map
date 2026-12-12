import sys
import unittest
import tempfile
import json
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "ops"))
import dev

ROOT = Path(__file__).resolve().parents[1]

class DevelopmentContract(unittest.TestCase):
    def test_local_route_excludes_publication_suffix(self):
        result = dev.routing(ROOT, "字体调大一点，直接上线")
        self.assertEqual(result["mode"], "local")
        self.assertEqual(result["domains"], ["typography"])
        self.assertIn("src/typography.css", result["files"])
    def test_protected_takes_priority(self):
        self.assertEqual(dev.routing(ROOT, "全面升级 Supabase 数据库并发布")["mode"], "protected")
    def test_release_only_does_not_create_new_work(self):
        self.assertEqual(dev.routing(ROOT, "直接上线")["mode"], "release-only")
    def test_global_and_unknown(self):
        self.assertEqual(dev.routing(ROOT, "完整检查所有界面")["mode"], "global")
        self.assertEqual(dev.routing(ROOT, "something unfamiliar")["mode"], "scoped")
    def test_current_locations_no_source_payload(self):
        result = dev.locate(ROOT, "easy-pro-version", "")
        self.assertTrue(any(x.startswith("src/index.html:") for x in result))
        self.assertTrue(all(x.rsplit(":", 1)[1].isdigit() for x in result))
    def test_source_names_use_repository_separators(self):
        names = dev.source_files(ROOT)
        self.assertTrue(names)
        self.assertIn("src/index.html", names)
        self.assertTrue(all("\\" not in name for name in names))
    def test_scope_rejects_unrelated_and_protected(self):
        dev.validate_scope({"src/styles.css", "dist/index.html"}, {"src/styles.css"})
        with self.assertRaisesRegex(ValueError, "Unrelated"):
            dev.validate_scope({"src/styles.css", "src/journal.js"}, {"src/styles.css"})
        for path in ("../secrets", "docs/.env", "src/private.pem", "ops/pages_release.py", "supabase/migrations/a.sql"):
            with self.assertRaises(ValueError):
                dev.validate_scope({path}, {path})
    def test_no_fake_version_and_rollover(self):
        self.assertEqual(dev.next_version("3.8.32"), "3.8.33")
        self.assertEqual(dev.next_version("3.8.99"), "3.9.0")
        self.assertEqual(dev.next_version("3.99.99"), "4.0.0")
    def test_stale_base_stops_before_build(self):
        s = {"base": "a" * 40}
        with patch.object(dev, "git", return_value=s["base"]), patch.object(dev, "fetch_heads", return_value=("b" * 40, "c" * 40)), patch.object(dev, "run") as run:
            with self.assertRaisesRegex(ValueError, "Main changed"):
                dev.prepare(ROOT, s, {"src/styles.css"})
            run.assert_not_called()
    def test_route_manifest_files_exist(self):
        routes = dev.read_json(ROOT, "docs/development/routes.json")["routes"]
        for r in routes:
            for path in r["files"] + r["docs"] + r["tests"]:
                self.assertTrue((ROOT / path).is_file(), path)

    def test_prepare_retry_does_not_consume_a_new_version(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / "src").mkdir()
            index = root / dev.VERSION_FILE
            index.write_text('<meta name="easy-pro-version" content="3.8.33">', encoding="utf-8")
            s = {"base": "a" * 40, "approved": ["src/styles.css"], "auto_version": "3.8.33"}
            def fake_git(root, *args):
                if args[0] == "show":
                    return json.dumps({"version": "3.8.32"})
                return s["base"]
            diffs = {"src/styles.css", "src/index.html", "dist/index.html"}
            with patch.object(dev, "git", side_effect=fake_git), patch.object(dev, "fetch_heads", return_value=(s["base"], "c"*40)), patch.object(dev, "changed", return_value=diffs), patch.object(dev, "run"):
                result = dev.prepare(root, s, {"src/styles.css"})
                self.assertEqual(result, diffs)
                self.assertEqual(s["auto_version"], "3.8.33")
                self.assertIn('content="3.8.33"', index.read_text(encoding="utf-8"))
    def test_preview_build_uses_fast_local_and_keeps_full_ci_separate(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / "src").mkdir()
            (root / dev.VERSION_FILE).write_text('<meta name="easy-pro-version" content="3.8.32">', encoding="utf-8")
            s = {"base": "a"*40, "mode": "local"}
            def fake_git(root, *args):
                return json.dumps({"version": "3.8.32"}) if args[0] == "show" else s["base"]
            before = {"src/styles.css", "dist/index.html"}
            after = before | {dev.VERSION_FILE}
            with patch.object(dev, "git", side_effect=fake_git), patch.object(dev, "fetch_heads", return_value=(s["base"], "c"*40)), patch.object(dev, "changed", side_effect=[before, before, after]), patch.object(dev, "run") as run:
                self.assertEqual(dev.prepare(root, s, {"src/styles.css"}), after)
                self.assertEqual(s["local_validation"], "fast")
                calls = [call.args[1:] for call in run.call_args_list]
                self.assertIn(("bash", "ops/preflight.sh", "--fast"), calls)
                self.assertNotIn(("node", "tests/mobile-smoke.mjs"), calls)
    def test_resume_merged_pr_does_not_repush_deleted_branch(self):
        s = {"base": "a"*40, "head": "b"*40, "branch": "dev/demo", "message": "Demo"}
        result = [{"number": 7, "headRefOid": s["head"], "baseRefName": "main", "state": "MERGED"}]
        with patch.object(dev, "git", return_value=s["head"]), patch.object(dev, "run", return_value=json.dumps(result)) as run, patch.object(dev, "write_state"), patch.object(dev, "fetch_heads") as fetch:
            self.assertEqual(dev.ensure_pr(ROOT, s, "Demo")["pr"], 7)
            fetch.assert_not_called()
            self.assertEqual(run.call_count, 1)

    def test_focused_typography_checks_do_not_run_unrelated_tests(self):
        p = dev.focused_plan(ROOT, "字号调大一点")
        self.assertEqual(p["mode"], "focused")
        self.assertFalse(p["release_verified"])
        self.assertEqual(p["commands"], [["node", "build.mjs"], ["node", "--test", "tests/design-foundation.test.mjs", "tests/source-bundle.test.mjs"]])
    def test_focused_icons_and_protected_fallback(self):
        p = dev.focused_plan(ROOT, "优化地图图标")
        self.assertTrue(any("tests/icons.test.mjs" in c for c in p["commands"]))
        self.assertEqual(dev.focused_plan(ROOT, "数据库迁移")["mode"], "fast-full")
        self.assertEqual(dev.focused_plan(ROOT, "unknown new request")["mode"], "fast-full")
    def test_focused_plan_does_not_execute_and_failure_stops(self):
        with patch.object(dev, "run") as run:
            dev.focused_test(ROOT, "字体", True)
            run.assert_not_called()
        # A task receipt updates after a failed command; isolate that bookkeeping so
        # the assertion still covers only the planned test commands.
        with patch.object(dev, "run", side_effect=ValueError("build failure")) as run, \
             patch.object(dev, "get_state", return_value={}), patch.object(dev, "write_state"):
            with self.assertRaisesRegex(ValueError, "build failure"):
                dev.focused_test(ROOT, "字体")
            self.assertEqual(run.call_count, 1)

    def test_task_context_is_bounded_and_exact(self):
        result = dev.task_context(ROOT, "字体", ["--ep-title-size"])
        self.assertEqual(result["mode"], "local")
        self.assertLessEqual(len(result["first_read"]), 4)
        self.assertTrue(any(x["path"] == "src/typography.css" for x in result["exact_locations"]))
        self.assertLess(result["initial_source_bytes"], result["candidate_source_bytes"])
        self.assertTrue(all("text" not in x for x in result["exact_locations"]))
    def test_browser_focus_explicit_and_safe_fallback(self):
        plan = dev.focused_plan(ROOT, "营养", browser=True)
        self.assertIn(["node", "tests/scheme-c-ui.mjs", "--focus", "nutrition"], plan["commands"])
        self.assertNotIn(["node", "tests/mobile-smoke.mjs"], plan["commands"])
        self.assertFalse(plan["release_verified"])
        protected = dev.focused_plan(ROOT, "数据库迁移", browser=True)
        self.assertIn(["node", "tests/mobile-smoke.mjs"], protected["commands"])
        self.assertIn(["node", "tests/scheme-c-ui.mjs"], protected["commands"])
        self.assertNotIn("--focus", str(protected["commands"]))
    def test_context_unknown_scope_remains_advisory(self):
        result = dev.task_context(ROOT, "unknown task")
        self.assertEqual(result["mode"], "scoped")
        self.assertLessEqual(len(result["first_read"]), 4)
        self.assertEqual(result["test_plan"], [["bash", "ops/preflight.sh", "--fast"]])

if __name__ == "__main__":
    unittest.main()
