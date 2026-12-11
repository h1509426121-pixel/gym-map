#!/usr/bin/env python3
"""Prune published encrypted backup packages with fail-closed safety.

Policy: keep the newest copy for each of the most recent 30 UTC dates that have
a verified package, plus the newest copy per month for the 12 most recent months,
plus at least --min-keep newest verified packages. Never delete the newest
verified package, never prune when the newest package cannot be verified, and
never delete a damaged package (it stays as evidence). Dry run by default.

Incomplete staging directories are only touched with --remove-incomplete-hours.
"""
import argparse
import datetime as dt
import importlib.util
import json
import re
import shutil
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
_SPEC = importlib.util.spec_from_file_location("verify_backup", HERE / "verify-backup.py")
VERIFY = importlib.util.module_from_spec(_SPEC)
_SPEC.loader.exec_module(VERIFY)

UTC = dt.timezone.utc
NAME = re.compile(r"^easy-pro-(\d{8}T\d{6}Z)-[A-Za-z0-9]+$")


def packages(target):
    result = []
    for path in sorted(target.iterdir(), key=lambda p: p.name, reverse=True):
        match = NAME.fullmatch(path.name)
        if match and path.is_dir() and not path.is_symlink():
            result.append((dt.datetime.strptime(match.group(1), VERIFY.STAMP).replace(tzinfo=UTC), path))
    return result


def select(valid, daily, monthly, min_keep):
    keep = set()
    newest = sorted(valid, key=lambda item: item[0], reverse=True)
    for _, path in newest[:min_keep]:
        keep.add(path)
    seen_days = []
    for created, path in newest:
        day = created.date()
        if day not in seen_days:
            if len(seen_days) >= daily:
                continue
            seen_days.append(day)
            keep.add(path)
    seen_months = []
    for created, path in newest:
        month = (created.year, created.month)
        if month not in seen_months:
            if len(seen_months) >= monthly:
                continue
            seen_months.append(month)
            keep.add(path)
    return keep


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--target", type=Path, required=True)
    parser.add_argument("--daily", type=int, default=30)
    parser.add_argument("--monthly", type=int, default=12)
    parser.add_argument("--min-keep", type=int, default=2)
    parser.add_argument("--remove-incomplete-hours", type=int, default=0)
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()
    if args.daily < 1 or args.monthly < 1 or args.min_keep < 1:
        parser.error("retention counts must be positive")
    result = {"mode": "apply" if args.apply else "dry-run", "deleted": [], "kept": 0,
              "damaged": [], "incomplete_removed": [], "result": "passed"}
    try:
        target = args.target
        if not target.is_absolute() or target.is_symlink() or not target.is_dir():
            raise ValueError("invalid backup target")
        if not (target / ".easy-pro-backup-target").is_file():
            raise ValueError("backup target is not explicitly initialized")
        now = dt.datetime.now(UTC)
        candidates = packages(target)
        valid, damaged = [], []
        for created, path in candidates:
            try:
                VERIFY.inspect_package(path, now)
                valid.append((created, path))
            except (ValueError, OSError):
                damaged.append(path)
        if not valid:
            raise ValueError("no verified backup package; prune aborted")
        # Match the verifier: never silently fall back to an older package when
        # the newest candidate is damaged or incomplete.
        if candidates and candidates[0][1] not in {path for _, path in valid}:
            raise ValueError("newest backup package is invalid; prune aborted")
        newest_created, newest_path = max(valid, key=lambda item: item[0])
        VERIFY.inspect_package(newest_path, now)
        keep = select(valid, args.daily, args.monthly, args.min_keep)
        doomed = [path for _, path in valid if path not in keep]
        remaining = len(valid) - len(doomed)
        # Nothing to delete is always safe, even while the inventory is still below
        # --min-keep (the first production cycle has a single package).
        if doomed:
            if newest_path not in keep or len(valid) < args.min_keep:
                raise ValueError("retention selection would remove the last restorable package")
            if remaining < args.min_keep:
                raise ValueError("retention would leave fewer than --min-keep packages")
        result["kept"] = remaining
        result["damaged"] = [path.name for path in damaged]
        if args.apply:
            for path in doomed:
                if path.parent != target or path.is_symlink():
                    raise ValueError("refusing to delete outside the target")
                # Re-verify immediately before deleting; never remove a package
                # that changed or became unreadable after selection.
                VERIFY.inspect_package(path, dt.datetime.now(UTC))
                shutil.rmtree(path)
                result["deleted"].append(path.name)
        else:
            result["deleted"] = [path.name for path in doomed]
        if args.remove_incomplete_hours > 0:
            cutoff = now.timestamp() - args.remove_incomplete_hours * 3600
            for path in target.iterdir():
                if not path.name.startswith(".easy-pro-incomplete.") or path.is_symlink():
                    continue
                if path.stat().st_mtime > cutoff:
                    continue
                if args.apply:
                    shutil.rmtree(path)
                result["incomplete_removed"].append(path.name)
    except (OSError, ValueError) as exc:
        result["result"] = "failed"
        result["error"] = str(exc)
        print(json.dumps(result, indent=2, sort_keys=True))
        return 1
    print(json.dumps(result, indent=2, sort_keys=True))
    return 0


if __name__ == "__main__":
    sys.exit(main())
