"""Backup sentinel: fail-closed status and bounded, secret-free alerting."""
import datetime as dt
import hashlib
import importlib.util
import json
from pathlib import Path
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer
import tempfile
import unittest

HERE = Path(__file__).resolve().parents[1]
_SPEC = importlib.util.spec_from_file_location("backup_sentinel", HERE / "scripts/backup-sentinel.py")
SENTINEL = importlib.util.module_from_spec(_SPEC)
_SPEC.loader.exec_module(SENTINEL)
_VERIFY_SPEC = importlib.util.spec_from_file_location("verify_backup", HERE / "scripts/verify-backup.py")
VERIFY = importlib.util.module_from_spec(_VERIFY_SPEC)
_VERIFY_SPEC.loader.exec_module(VERIFY)

UTC = dt.timezone.utc


def package(root, when):
    stamp = when.strftime(VERIFY.STAMP)
    path = root / ("easy-pro-" + stamp + "-sentinel")
    path.mkdir()
    (path / "database.dump.age").write_bytes(b"age-encryption.org/v1\n" + b"synthetic" * 16)
    (path / "manifest.txt").write_text(
        "format=easy-pro-postgres-logical-v1\ncreated_utc=" + stamp +
        "\npostgres_server_version=170012\nrestore_test=not_run\n", encoding="ascii")
    (path / "SHA256SUMS").write_text(
        "".join(hashlib.sha256((path / n).read_bytes()).hexdigest() + "  " + n + "\n"
                for n in VERIFY.FILES), encoding="ascii")
    return path


class AlertHandler(BaseHTTPRequestHandler):
    received = []

    def do_POST(self):
        length = int(self.headers.get("Content-Length", "0"))
        AlertHandler.received.append(json.loads(self.rfile.read(length)))
        self.send_response(204)
        self.end_headers()

    def log_message(self, *args):
        pass


class SentinelChecks(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        (self.root / ".easy-pro-backup-target").touch()
        self.now = dt.datetime.now(UTC)

    def test_fresh_package_is_ok(self):
        package(self.root, self.now)
        result = SENTINEL.check(self.root, 36)
        self.assertEqual(result["status"], "ok")
        self.assertEqual(result["database_restore"], "not_tested")
        self.assertEqual(result["independent_storage"], "operator_must_verify")

    def test_missing_or_stale_reports_failure(self):
        result = SENTINEL.check(self.root, 36)
        self.assertEqual(result["status"], "fail")
        package(self.root, self.now - dt.timedelta(hours=80))
        self.assertEqual(SENTINEL.check(self.root, 36)["status"], "fail")
        self.assertIn("stale", SENTINEL.check(self.root, 36)["reason"])

    def test_webhook_payload_has_no_path_or_content(self):
        package(self.root, self.now)
        server = HTTPServer(("127.0.0.1", 0), AlertHandler)
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        self.addCleanup(server.shutdown)
        AlertHandler.received = []
        result = SENTINEL.check(self.root, 36)
        SENTINEL.deliver("http://127.0.0.1:%d/alert" % server.server_port, result, 5)
        self.assertEqual(len(AlertHandler.received), 1)
        payload = AlertHandler.received[0]
        text = json.dumps(payload)
        self.assertNotIn(str(self.root), text)
        self.assertNotIn("synthetic", text)
        self.assertEqual(payload["status"], "ok")

    def test_rejects_non_http_scheme(self):
        with self.assertRaises(ValueError):
            SENTINEL.deliver("file:///tmp/alert", {"status": "fail"}, 1)


if __name__ == "__main__":
    unittest.main()
