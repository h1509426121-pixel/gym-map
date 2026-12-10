#!/usr/bin/env python3
"""Check the published encrypted backup and raise a bounded alert on failure.

Runs the existing verifier on the newest package and reports missing, stale,
incomplete, corrupt or unavailable storage. An optional HTTPS webhook from an
environment variable receives only status/reason/time, never paths, archive
bytes, credentials or database content. The webhook URL is never logged.

Exit codes: 0 verified, 1 backup check failed, 2 alert delivery failed.
"""
import argparse
import datetime as dt
import importlib.util
import json
import os
import sys
import urllib.parse
import urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
_SPEC = importlib.util.spec_from_file_location("verify_backup", HERE / "verify-backup.py")
VERIFY = importlib.util.module_from_spec(_SPEC)
_SPEC.loader.exec_module(VERIFY)

UTC = dt.timezone.utc


def check(target, max_hours):
    now = dt.datetime.now(UTC)
    try:
        receipt = VERIFY.inspect_target(Path(target), now, max_hours)
    except (OSError, ValueError) as exc:
        return {
            "status": "fail",
            "reason": str(exc) if isinstance(exc, ValueError) else "backup target unreadable or unavailable",
            "checked_utc": now.isoformat(),
        }
    created = dt.datetime.fromisoformat(receipt["created_utc"])
    return {
        "status": "ok",
        "checked_utc": now.isoformat(),
        "backup_age_hours": round((now - created).total_seconds() / 3600, 2),
        "encrypted_bytes": receipt["encrypted_bytes"],
        "ciphertext_integrity": receipt["ciphertext_integrity"],
        "database_restore": receipt["database_restore"],
        "independent_storage": receipt["independent_storage"],
    }


def deliver(url, payload, timeout):
    parsed = urllib.parse.urlparse(url)
    if parsed.scheme not in ("https", "http") or not parsed.netloc:
        raise ValueError("alert webhook must be an http(s) URL")
    body = json.dumps(payload, sort_keys=True).encode("utf-8")
    request = urllib.request.Request(url, data=body, method="POST",
                                     headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(request, timeout=timeout) as response:
        if response.status >= 300:
            raise OSError("alert webhook returned %s" % response.status)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--target", type=Path, required=True)
    parser.add_argument("--max-hours", type=int, default=36)
    parser.add_argument("--webhook-env", default="EASY_BACKUP_ALERT_WEBHOOK")
    parser.add_argument("--timeout", type=float, default=10)
    parser.add_argument("--log", type=Path)
    args = parser.parse_args()
    if args.max_hours < 1:
        parser.error("--max-hours must be positive")
    result = check(args.target, args.max_hours)
    payload = {"source": "easy-pro-backup-sentinel", **result}
    if args.log:
        try:
            with args.log.open("a", encoding="utf-8") as stream:
                stream.write(json.dumps(payload, sort_keys=True) + "\n")
        except OSError:
            print("BACKUP SENTINEL FAILED: operational log is not writable", file=sys.stderr)
            return 2
    url = os.environ.get(args.webhook_env, "").strip()
    if url:
        try:
            deliver(url, payload, args.timeout)
        except (OSError, ValueError) as exc:
            print(json.dumps({**payload, "alert": "failed", "alert_error": str(exc)[:120]}, sort_keys=True))
            print("BACKUP SENTINEL FAILED: alert delivery failed", file=sys.stderr)
            return 2
        payload["alert"] = "delivered"
    else:
        payload["alert"] = "not_configured"
    print(json.dumps(payload, sort_keys=True))
    return 0 if result["status"] == "ok" else 1


if __name__ == "__main__":
    sys.exit(main())
