#!/usr/bin/env python3
"""Inspect encrypted backup packages on a trusted backup host. Never decrypt, upload or restore."""
import argparse
import datetime as dt
import hashlib
import json
from pathlib import Path
import re
import sys

FILES = ("database.dump.age", "manifest.txt")
STAMP = "%Y%m%dT%H%M%SZ"
UTC = dt.timezone.utc

def digest(path):
    h = hashlib.sha256()
    with path.open("rb") as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b""):
            h.update(block)
    return h.hexdigest()

def regular(path):
    if path.is_symlink() or not path.is_file():
        raise ValueError("missing or non-regular backup file")

def inspect_package(package, now):
    if package.is_symlink() or not package.is_dir():
        raise ValueError("invalid backup package")
    for name in (*FILES, "SHA256SUMS"):
        regular(package / name)
    if (package / "SHA256SUMS").stat().st_size > 512 or (package / "manifest.txt").stat().st_size > 2048:
        raise ValueError("oversized metadata")
    expected = {}
    for line in (package / "SHA256SUMS").read_text(encoding="ascii").splitlines():
        m = re.fullmatch(r"([a-f0-9]{64})  (database\.dump\.age|manifest\.txt)", line)
        if not m or m[2] in expected:
            raise ValueError("invalid checksum index")
        expected[m[2]] = m[1]
    if set(expected) != set(FILES) or any(digest(package / n) != expected[n] for n in FILES):
        raise ValueError("checksum mismatch")
    fields = {}
    for line in (package / "manifest.txt").read_text(encoding="ascii").splitlines():
        k, sep, v = line.partition("=")
        if not sep or k in fields:
            raise ValueError("invalid manifest")
        fields[k] = v
    if fields.get("format") != "easy-pro-postgres-logical-v1" or fields.get("restore_test") != "not_run":
        raise ValueError("unsupported manifest")
    if not re.fullmatch(r"[0-9]{5,8}", fields.get("postgres_server_version", "")):
        raise ValueError("invalid postgres version")
    created = dt.datetime.strptime(fields["created_utc"], STAMP).replace(tzinfo=UTC)
    if created > now + dt.timedelta(minutes=5):
        raise ValueError("backup timestamp is in future")
    archive = package / FILES[0]
    with archive.open("rb") as stream:
        if stream.read(len(b"age-encryption.org/v1\n")) != b"age-encryption.org/v1\n" or archive.stat().st_size < 64:
            raise ValueError("not an age archive")
    return {"created_utc": created.isoformat(), "encrypted_bytes": archive.stat().st_size,
            "archive_sha256": expected[FILES[0]], "ciphertext_integrity": "verified",
            "decryption": "not_tested", "database_restore": "not_tested"}

def inspect_target(target, now, max_hours):
    if not target.is_absolute() or target.is_symlink() or not target.is_dir():
        raise ValueError("invalid backup target")
    regular(target / ".easy-pro-backup-target")
    candidates = sorted((p for p in target.iterdir() if p.name.startswith("easy-pro-")), reverse=True)
    if not candidates:
        raise ValueError("no published backup")
    # Do not silently fall back to an older healthy package when the newest is bad.
    latest = candidates[0]
    receipt = inspect_package(latest, now)
    created = dt.datetime.fromisoformat(receipt["created_utc"])
    if not latest.name.startswith("easy-pro-" + created.strftime(STAMP) + "-"):
        raise ValueError("package timestamp mismatch")
    if now - created > dt.timedelta(hours=max_hours):
        raise ValueError("latest backup is stale")
    for p in target.iterdir():
        if p.name.startswith(".easy-pro-incomplete.") and now.timestamp() - p.lstat().st_mtime > 6 * 3600:
            raise ValueError("stale incomplete backup")
    receipt["freshness"] = "verified"
    receipt["independent_storage"] = "operator_must_verify"
    return receipt

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument("--target", type=Path)
    group.add_argument("--package", type=Path)
    parser.add_argument("--max-hours", type=int, default=36)
    args = parser.parse_args()
    if args.max_hours < 1:
        parser.error("--max-hours must be positive")
    try:
        now = dt.datetime.now(UTC)
        result = inspect_package(args.package, now) if args.package else inspect_target(args.target, now, args.max_hours)
        print(json.dumps(result, sort_keys=True))
    except (OSError, ValueError, KeyError) as exc:
        # Do not print archive contents or credential paths.
        print("BACKUP CHECK FAILED: " + (str(exc) if isinstance(exc, ValueError) else "unreadable or incomplete metadata"), file=sys.stderr)
        return 1
    return 0

if __name__ == "__main__":
    sys.exit(main())
