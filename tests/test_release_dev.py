import sys
import unittest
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

if __name__ == "__main__":
    unittest.main()
