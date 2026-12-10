"""Scheduled cycle: production gates, private config, mutex and synthetic chain."""
import importlib.util
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import time
from types import SimpleNamespace
import unittest

HERE = Path(__file__).resolve().parents[1]
_SPEC = importlib.util.spec_from_file_location("backup_cycle", HERE / "scripts/backup-cycle.py")
CYCLE = importlib.util.module_from_spec(_SPEC)
_SPEC.loader.exec_module(CYCLE)


class ConfigChecks(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.path = Path(self.tmp.name) / "backup.env"
        self.saved = dict(os.environ)
        self.addCleanup(self.restore_env)

    def restore_env(self):
        os.environ.clear()
        os.environ.update(self.saved)

    def write(self, text, mode=0o600):
        self.path.write_text(text, encoding="utf-8")
        os.chmod(self.path, mode)

    def test_rejects_world_readable_config(self):
        self.write("PGSERVICE=easypro\n", 0o644)
        with self.assertRaises(CYCLE.CycleError):
            CYCLE.load_config(self.path)

    def test_rejects_unknown_and_duplicate_keys(self):
        self.write("PGSERVICE=easypro\nUNSAFE=1\n")
        with self.assertRaises(CYCLE.CycleError):
            CYCLE.load_config(self.path)
        self.write("PGSERVICE=a\nPGSERVICE=b\n")
        with self.assertRaises(CYCLE.CycleError):
            CYCLE.load_config(self.path)

    def test_accepts_private_config(self):
        self.write("PGSERVICE=easypro\nEASY_BACKUP_MAX_HOURS=24\n"
                   "EASY_BACKUP_CLOUD_STAGING=quark\nEASY_BACKUP_DIR=/Users/mac/EasyProBackup/easy-pro\n")
        values = CYCLE.load_config(self.path)
        self.assertEqual(values["PGSERVICE"], "easypro")
        self.assertEqual(values["EASY_BACKUP_CLOUD_STAGING"], "quark")
        self.assertEqual(os.environ["EASY_BACKUP_MAX_HOURS"], "24")

    def test_recipient_and_redaction(self):
        with self.assertRaises(CYCLE.CycleError):
            CYCLE.check_recipient("")
        self.assertLessEqual(len(CYCLE.redacted("first line\nsecond")), 180)
        self.assertNotIn("\n", CYCLE.redacted("first\nsecond"))
        self.assertNotIn("/Users/", CYCLE.detail("permission denied: /Users/mac/private/file"))
        self.assertNotIn("/Volumes/", CYCLE.detail("missing /Volumes/External/backup"))


class ProductionGateChecks(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        self.saved = dict(os.environ)
        self.addCleanup(self.restore_env)

    def restore_env(self):
        os.environ.clear()
        os.environ.update(self.saved)

    def run_main(self, *extra):
        argv = ["backup-cycle.py", "--mode", "production", *extra]
        old = sys.argv
        sys.argv = argv
        try:
            return CYCLE.main()
        finally:
            sys.argv = old

    def test_requires_explicit_production_flag(self):
        self.assertEqual(self.run_main(), 4)

    def test_refuses_same_device_target(self):
        target = self.root / "target"
        target.mkdir()
        (target / ".easy-pro-backup-target").touch()
        os.environ.update({
            "PGSERVICE": "easypro", "EASY_BACKUP_DIR": str(target),
            "EASY_BACKUP_AGE_RECIPIENT": "age1" + "q" * 60,
        })
        self.assertEqual(self.run_main("--allow-production", "--timeout", "5"), 4)
        self.assertFalse((target / ".easy-pro-backup.lock").exists())
        self.assertFalse((target / ".easy-pro-run-log.jsonl").exists())

    def test_cloud_staging_requires_marker_and_allows_same_device(self):
        target = self.root / "staging"
        target.mkdir()
        (target / ".easy-pro-backup-target").touch()
        with self.assertRaises(CYCLE.CycleError):
            CYCLE.check_target(target, CYCLE.ROOT, False, cloud_staging=True)
        (target / ".easy-pro-cloud-staging").touch()
        resolved, free_mb = CYCLE.check_target(target, CYCLE.ROOT, False, cloud_staging=True)
        self.assertEqual(resolved, target)
        self.assertGreater(free_mb, 0)

    def test_staging_retention_requires_explicit_opt_in(self):
        target = self.root / "staging"
        target.mkdir()
        (target / ".easy-pro-backup-target").touch()
        (target / ".easy-pro-cloud-staging").touch()
        os.environ.update({"EASY_BACKUP_DIR": str(target),
                           "EASY_BACKUP_CLOUD_STAGING": "quark",
                           "EASY_BACKUP_AGE_RECIPIENT": "age1" + "q" * 60})
        options = SimpleNamespace(allow_same_device=False, apply_retention=True, timeout=5)
        self.assertEqual(CYCLE.cycle("production", options), 4)
        self.assertFalse((target / ".easy-pro-run-log.jsonl").exists())

    def test_non_numeric_free_space_setting_is_refused(self):
        target = self.root / "target"
        target.mkdir()
        (target / ".easy-pro-backup-target").touch()
        os.environ["EASY_BACKUP_MIN_FREE_MB"] = "abc"
        with self.assertRaises(CYCLE.CycleError):
            CYCLE.check_target(target, CYCLE.ROOT, True)

    def test_lock_conflict_reports_already_running(self):
        target = self.root / "target"
        target.mkdir()
        (target / ".easy-pro-backup-target").touch()
        handle = CYCLE.acquire_lock(target)
        self.addCleanup(handle.close)
        with self.assertRaises(CYCLE.CycleError) as caught:
            CYCLE.acquire_lock(target)
        self.assertEqual(caught.exception.code, 3)


class WriterSafetyChecks(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        self.saved = dict(os.environ)
        self.addCleanup(self.restore_env)

    def restore_env(self):
        os.environ.clear()
        os.environ.update(self.saved)

    def test_old_package_is_not_accepted_as_this_cycle(self):
        old = self.root / "easy-pro-20260101T000000Z-old"
        old.mkdir()
        with self.assertRaises(CYCLE.CycleError):
            CYCLE.new_package(self.root, {old.name})

    def test_alert_status_is_accurate(self):
        os.environ.pop("EASY_BACKUP_ALERT_WEBHOOK", None)
        self.assertEqual(CYCLE.alert({"status": "fail"}), ("not_configured", None))
        os.environ["EASY_BACKUP_ALERT_WEBHOOK"] = "file:///tmp/not-http"
        status, error = CYCLE.alert({"status": "fail"})
        self.assertEqual(status, "failed")
        self.assertTrue(error)

    def test_writer_timeout_kills_child_process_group(self):
        pidfile = self.root / "child.pid"
        script = self.root / "backup-database.sh"
        script.write_text("#!/bin/bash\nsleep 30 &\necho $! > " + str(pidfile) + "\nwait\n",
                          encoding="utf-8")
        old = CYCLE.HERE
        CYCLE.HERE = self.root
        try:
            with self.assertRaises(subprocess.TimeoutExpired):
                CYCLE.run_writer(0.5)
        finally:
            CYCLE.HERE = old
        child = int(pidfile.read_text().strip())
        for _ in range(50):
            try:
                os.kill(child, 0)
            except ProcessLookupError:
                return
            time.sleep(0.1)
        self.fail("writer child survived the timeout")


class RetryAndAlertChecks(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        self.saved = dict(os.environ)
        self.addCleanup(self.restore_env)

    def restore_env(self):
        os.environ.clear()
        os.environ.update(self.saved)

    def test_failure_streak_counts_only_trailing_failures(self):
        log = self.root / "run.jsonl"
        log.write_text("\n".join([
            json.dumps({"result": "passed"}),
            json.dumps({"result": "failed"}),
            json.dumps({"result": "failed"}),
        ]) + "\n", encoding="utf-8")
        self.assertEqual(CYCLE.failure_streak(log), 2)
        log.write_text("\n".join([
            json.dumps({"result": "failed"}),
            json.dumps({"result": "passed"}),
            json.dumps({"result": "failed"}),
            "not json",
        ]) + "\n", encoding="utf-8")
        self.assertEqual(CYCLE.failure_streak(log), 1)
        self.assertEqual(CYCLE.failure_streak(self.root / "missing.jsonl"), 0)

    def test_alert_only_after_sustained_failure(self):
        self.assertFalse(CYCLE.should_alert(1))
        self.assertFalse(CYCLE.should_alert(2))
        self.assertTrue(CYCLE.should_alert(3))
        for streak in range(4, 9):
            self.assertFalse(CYCLE.should_alert(streak))
        self.assertTrue(CYCLE.should_alert(9))

    def test_fresh_copy_requires_a_valid_package(self):
        from unittest import mock
        with mock.patch.object(CYCLE.VERIFY, "inspect_target", return_value={"freshness": "verified"}):
            self.assertTrue(CYCLE.fresh_copy_exists(self.root, 20))
        with mock.patch.object(CYCLE.VERIFY, "inspect_target", side_effect=ValueError("stale")):
            self.assertFalse(CYCLE.fresh_copy_exists(self.root, 20))
        with mock.patch.object(CYCLE.VERIFY, "inspect_target", side_effect=KeyError("created_utc")):
            self.assertFalse(CYCLE.fresh_copy_exists(self.root, 20))

    def test_transient_failures_are_throttled(self):
        from unittest import mock
        log = self.root / "run.jsonl"
        log.write_text(json.dumps({"result": "failed"}) + "\n", encoding="utf-8")
        item = {"checked_utc": "2026-12-10T00:00:00+00:00", "error": "writer failed"}
        with mock.patch.object(CYCLE, "alert", return_value=("delivered", None)) as deliver:
            self.assertEqual(CYCLE.failure_alert(item, log, True, 1),
                             ("throttled", None, True))
            deliver.assert_not_called()
        with log.open("a", encoding="utf-8") as stream:
            stream.write(json.dumps({"result": "failed"}) + "\n")
        with mock.patch.object(CYCLE, "alert", return_value=("delivered", None)) as deliver:
            self.assertEqual(CYCLE.failure_alert(item, log, True, 1),
                             ("delivered", None, True))
            deliver.assert_called_once()

    def test_negative_skip_hours_is_refused(self):
        options = SimpleNamespace(allow_same_device=False, apply_retention=False,
                                  timeout=5, skip_if_fresh_hours=-1)
        os.environ["EASY_BACKUP_DIR"] = str(self.root)
        self.assertEqual(CYCLE.cycle("production", options), 4)


@unittest.skipUnless(shutil.which("pg_dump") and shutil.which("age"),
                     "PostgreSQL 17 client and age are required for the synthetic cycle")
class SyntheticCycleChecks(unittest.TestCase):
    def test_synthetic_cycle_passes_without_credentials(self):
        result = subprocess.run(
            [sys.executable, str(HERE / "scripts/backup-cycle.py"), "--mode", "synthetic"],
            stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, timeout=300)
        self.assertEqual(result.returncode, 0, result.stderr)
        item = json.loads(result.stdout.strip().splitlines()[0])
        self.assertEqual(item["result"], "passed")
        self.assertEqual(item["mode"], "synthetic")
        self.assertEqual(item["alert"], "not_configured")
        self.assertTrue(item["package"].startswith("easy-pro-"))
        self.assertEqual(len(item["archive_sha256"]), 64)
        self.assertNotIn(str(HERE), result.stdout)


if __name__ == "__main__":
    unittest.main()
