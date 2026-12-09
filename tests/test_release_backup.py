"""Synthetic encrypted-package metadata tests: no database or credentials."""
import datetime as dt
import hashlib
import importlib.util
from pathlib import Path
import tempfile
import unittest

spec = importlib.util.spec_from_file_location("verify_backup", Path(__file__).resolve().parents[1] / "scripts/verify-backup.py")
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)

class BackupChecks(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        (self.root / ".easy-pro-backup-target").touch()
        self.now = dt.datetime(2026, 12, 9, 12, tzinfo=dt.timezone.utc)
    def package(self, age=1):
        stamp = (self.now - dt.timedelta(hours=age)).strftime(mod.STAMP)
        p = self.root / ("easy-pro-" + stamp + "-fixture")
        p.mkdir()
        (p / "database.dump.age").write_bytes(b"age-encryption.org/v1\n" + b"synthetic-not-a-real-archive" * 4)
        (p / "manifest.txt").write_text("format=easy-pro-postgres-logical-v1\ncreated_utc=" + stamp + "\npostgres_server_version=170012\nrestore_test=not_run\n", encoding="ascii")
        (p / "SHA256SUMS").write_text("".join(hashlib.sha256((p/n).read_bytes()).hexdigest()+"  "+n+"\n" for n in mod.FILES), encoding="ascii")
        return p
    def test_receipt_never_claims_restore(self):
        self.package()
        r=mod.inspect_target(self.root,self.now,36)
        self.assertEqual(r["ciphertext_integrity"],"verified")
        self.assertEqual(r["database_restore"],"not_tested")
        self.assertEqual(r["independent_storage"],"operator_must_verify")
    def test_stale_missing_and_corrupt(self):
        with self.assertRaises(ValueError): mod.inspect_target(self.root,self.now,36)
        old=self.package(40)
        with self.assertRaises(ValueError): mod.inspect_target(self.root,self.now,36)
        new=self.package()
        (new/"database.dump.age").write_bytes(b"damaged")
        with self.assertRaises(ValueError): mod.inspect_target(self.root,self.now,36)
        self.assertTrue(old.exists())
    def test_reject_checksum_path_and_symlink(self):
        p=self.package()
        (p/"SHA256SUMS").write_text("a"*64+"  ../secret\n")
        with self.assertRaises(ValueError): mod.inspect_target(self.root,self.now,36)
        (p/"SHA256SUMS").unlink()
        (p/"SHA256SUMS").symlink_to(p/"manifest.txt")
        with self.assertRaises(ValueError): mod.inspect_target(self.root,self.now,36)
    def test_latest_failure_not_hidden_by_previous_success(self):
        self.package(2)
        p=self.package(1)
        (p/"manifest.txt").unlink()
        with self.assertRaises(ValueError): mod.inspect_target(self.root,self.now,36)

if __name__ == "__main__":
    unittest.main()
