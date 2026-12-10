"""Isolated restore drill: refusal gates, and a real synthetic drill when tooling exists."""
import argparse
import importlib.util
import json
import shutil
from pathlib import Path
import subprocess
import sys
import unittest

HERE = Path(__file__).resolve().parents[1]
_SPEC = importlib.util.spec_from_file_location("restore_drill", HERE / "scripts/restore-drill.py")
DRILL = importlib.util.module_from_spec(_SPEC)
_SPEC.loader.exec_module(DRILL)


def args(**overrides):
    base = dict(package=Path("missing"), identity=Path("missing"), confirm_isolated=False,
                pg_host=None, allow_remote_isolated=False, initdb=False, pg_port=5432,
                pg_bin=None, baseline=None, evidence=None)
    base.update(overrides)
    return argparse.Namespace(**base)


class DrillGateChecks(unittest.TestCase):
    def test_requires_confirmation(self):
        with self.assertRaises(DRILL.DrillError):
            DRILL.package_drill(args())

    def test_refuses_supabase_host(self):
        with self.assertRaises(DRILL.DrillError) as caught:
            DRILL.package_drill(args(confirm_isolated=True, pg_host="db.example.supabase.co"))
        self.assertIn("Supabase", str(caught.exception))

    def test_refuses_remote_host_without_opt_in(self):
        with self.assertRaises(DRILL.DrillError):
            DRILL.package_drill(args(confirm_isolated=True, pg_host="10.0.0.5"))

    def test_refuses_missing_isolated_target(self):
        with self.assertRaises(DRILL.DrillError):
            DRILL.package_drill(args(confirm_isolated=True))


@unittest.skipUnless(shutil.which("pg_dump") and shutil.which("age"),
                     "PostgreSQL 17 client and age are required for the isolated drill")
class SyntheticDrillChecks(unittest.TestCase):
    def test_self_test_passes_and_never_claims_production_restore(self):
        result = subprocess.run([sys.executable, str(HERE / "scripts/restore-drill.py"), "--self-test"],
                                stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, timeout=300)
        self.assertEqual(result.returncode, 0, result.stderr)
        evidence = json.loads(result.stdout)
        self.assertEqual(evidence["result"], "passed")
        self.assertEqual(evidence["reference"], "matched_source_baseline")
        cases = {item["case"] for item in evidence["negative"]}
        self.assertEqual(cases, {"duplicate_restore", "corrupt_ciphertext", "unsupported_manifest",
                                 "truncated_ciphertext", "repeat_drill", "interrupted_restore"})
        self.assertGreater(evidence["checks"]["tables"]["app.training_sets"]["rows"], 0)
        self.assertGreater(evidence["checks"]["tables"]["app.training_sets"]["tombstones"], 0)


if __name__ == "__main__":
    unittest.main()
