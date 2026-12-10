"""Retention safety: keep 30 daily / 12 monthly, never drop the last good copy."""
import datetime as dt
import hashlib
import importlib.util
from pathlib import Path
import tempfile
import unittest

HERE = Path(__file__).resolve().parents[1]
_SPEC = importlib.util.spec_from_file_location("prune_backups", HERE / "scripts/prune-backups.py")
PRUNE = importlib.util.module_from_spec(_SPEC)
_SPEC.loader.exec_module(PRUNE)
_VERIFY_SPEC = importlib.util.spec_from_file_location("verify_backup", HERE / "scripts/verify-backup.py")
VERIFY = importlib.util.module_from_spec(_VERIFY_SPEC)
_VERIFY_SPEC.loader.exec_module(VERIFY)

UTC = dt.timezone.utc


def package(root, when, suffix="a"):
    stamp = when.strftime(VERIFY.STAMP)
    path = root / ("easy-pro-" + stamp + "-" + suffix)
    path.mkdir()
    (path / "database.dump.age").write_bytes(b"age-encryption.org/v1\n" + b"synthetic" * 16)
    (path / "manifest.txt").write_text(
        "format=easy-pro-postgres-logical-v1\ncreated_utc=" + stamp +
        "\npostgres_server_version=170012\nrestore_test=not_run\n", encoding="ascii")
    (path / "SHA256SUMS").write_text(
        "".join(hashlib.sha256((path / n).read_bytes()).hexdigest() + "  " + n + "\n"
                for n in VERIFY.FILES), encoding="ascii")
    return path


class RetentionChecks(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        (self.root / ".easy-pro-backup-target").touch()
        self.now = dt.datetime.now(UTC).replace(microsecond=0) - dt.timedelta(minutes=1)

    def run_prune(self, apply=True, daily=30, monthly=12):
        argv = ["prune-backups.py", "--target", str(self.root), "--daily", str(daily),
                "--monthly", str(monthly)]
        if apply:
            argv.append("--apply")
        old = __import__("sys").argv
        __import__("sys").argv = argv
        try:
            return PRUNE.main()
        finally:
            __import__("sys").argv = old

    def test_daily_and_monthly_retention_keeps_newest(self):
        daily = [package(self.root, self.now - dt.timedelta(days=i), "d%02d" % i) for i in range(45)]
        monthly = [package(self.root, self.now - dt.timedelta(days=30 * (i + 2)), "m%02d" % i)
                   for i in range(14)]
        newest = daily[0]
        valid = []
        for created, path in PRUNE.packages(self.root):
            try:
                VERIFY.inspect_package(path, self.now)
                valid.append((created, path))
            except ValueError:
                pass
        expected = PRUNE.select(valid, 30, 12, 2)
        self.assertEqual(self.run_prune(), 0)
        remaining = {p for p in self.root.iterdir() if p.name.startswith("easy-pro-")}
        self.assertEqual(remaining, expected)
        self.assertTrue(newest.exists())
        self.assertGreaterEqual(len(remaining), 30)
        self.assertFalse(monthly[13].exists(), "the oldest monthly copy is pruned")

    def test_policy_keeps_thirty_days_and_twelve_months(self):
        base = dt.datetime(2026, 12, 10, tzinfo=UTC)
        valid = [(base - dt.timedelta(days=i), Path("p%d" % i)) for i in range(500)]
        keep = PRUNE.select(valid, 30, 12, 2)
        for i in range(30):
            self.assertIn(Path("p%d" % i), keep, "the 30 newest dates are kept")
        self.assertNotIn(Path("p30"), keep, "older daily copies yield to the month bucket")
        months, seen = [], set()
        for created, path in valid:
            month = (created.year, created.month)
            if month not in seen:
                seen.add(month)
                months.append(path)
        for path in months[:12]:
            self.assertIn(path, keep, "the newest copy of each of the 12 newest months is kept")
        self.assertNotIn(months[12], keep, "months beyond the 12-month window are pruned")

    def test_dry_run_deletes_nothing(self):
        for i in range(40):
            package(self.root, self.now - dt.timedelta(days=i), "d%02d" % i)
        before = sorted(p.name for p in self.root.iterdir())
        self.assertEqual(self.run_prune(apply=False), 0)
        self.assertEqual(before, sorted(p.name for p in self.root.iterdir()))

    def test_corrupt_newest_aborts_without_deleting(self):
        for i in range(40):
            package(self.root, self.now - dt.timedelta(days=i), "d%02d" % i)
        newest = max((p for p in self.root.iterdir() if p.name.startswith("easy-pro-")),
                     key=lambda p: p.name)
        (newest / "database.dump.age").write_bytes(b"damaged")
        before = sorted(p.name for p in self.root.iterdir())
        self.assertEqual(self.run_prune(), 1)
        self.assertEqual(before, sorted(p.name for p in self.root.iterdir()))

    def test_damaged_old_packages_are_never_pruned(self):
        for i in range(40):
            path = package(self.root, self.now - dt.timedelta(days=i), "d%02d" % i)
            if i == 35:
                (path / "manifest.txt").unlink()
                damaged = path
        self.assertEqual(self.run_prune(), 0)
        self.assertTrue(damaged.exists(), "damaged packages remain as evidence")

    def test_missing_marker_refuses(self):
        (self.root / ".easy-pro-backup-target").unlink()
        package(self.root, self.now, "only")
        self.assertEqual(self.run_prune(), 1)
        self.assertTrue((self.root / ("easy-pro-" + self.now.strftime(VERIFY.STAMP) + "-only")).exists())

    def test_selection_always_contains_newest(self):
        valid = [(self.now - dt.timedelta(days=i), Path("p%d" % i)) for i in range(50)]
        keep = PRUNE.select(valid, 30, 12, 2)
        self.assertIn(Path("p0"), keep)
        self.assertGreaterEqual(len(keep), 2)


if __name__ == "__main__":
    unittest.main()
