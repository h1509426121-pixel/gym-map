#!/usr/bin/env python3
"""One scheduled backup cycle: preflight, writer, read-back, freshness, retention, alert.

This orchestrates the reviewed scripts; it does not reimplement the writer or
verifier. Production mode is disabled unless --allow-production is passed and a
private config file (mode 0600) supplies the connection and destination.

Synthetic mode builds a disposable local PostgreSQL cluster and a temporary
age identity to exercise the whole chain without credentials or real data.
"""
import argparse
import datetime as dt
import fcntl
import importlib.util
import json
import os
import shutil
import signal
import stat
import subprocess
import sys
import tempfile
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent


def load(name, file):
    spec = importlib.util.spec_from_file_location(name, HERE / file)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


VERIFY = load("verify_backup", "verify-backup.py")
DRILL = load("restore_drill", "restore-drill.py")
SENTINEL = load("backup_sentinel", "backup-sentinel.py")

UTC = dt.timezone.utc
# Retry-friendly alerting: the scheduler may attempt several times per day.
ALERT_AFTER_FAILURES = 3
ALERT_REMINDER_EVERY = 6
ALLOWED_CONFIG = {
    "PGSERVICE", "PGSERVICEFILE", "PGPASSFILE", "PGSSLROOTCERT", "PGHOST", "PGPORT",
    "PGUSER", "PGDATABASE", "EASY_BACKUP_DIR", "EASY_BACKUP_AGE_RECIPIENT",
    "EASY_BACKUP_ALERT_WEBHOOK", "EASY_BACKUP_RUN_LOG", "EASY_BACKUP_MIN_FREE_MB",
    "EASY_BACKUP_MAX_HOURS", "EASY_BACKUP_CLOUD_STAGING", "EASY_BACKUP_ALLOW_STAGING_PRUNE",
    "EASY_BACKUP_SCHEMAS",
}


class CycleError(RuntimeError):
    def __init__(self, code, message):
        super().__init__(message)
        self.code = code


def redacted(reason):
    text = str(reason or "failed").strip().splitlines()[0]
    return text[:180]


def detail(text):
    line = redacted(text)
    for prefix in (str(Path.home()), "/Users/", "/home/", "/Volumes/", "/private/", "/tmp/"):
        line = line.replace(prefix, "<path>/")
    return line


def load_config(path):
    path = Path(path)
    if path.is_symlink() or not path.is_file():
        raise CycleError(4, "config file is missing or not a regular file")
    if stat.S_IMODE(path.stat().st_mode) & 0o077:
        raise CycleError(4, "config file permissions must be 0600")
    values = {}
    for number, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
        line = line.strip()
        if not line or line.startswith("#"):
            continue
        key, sep, value = line.partition("=")
        if not sep or key not in ALLOWED_CONFIG or not value or key in values:
            raise CycleError(4, "invalid config entry on line %d" % number)
        values[key] = value
    if not values:
        raise CycleError(4, "config file is empty")
    for key, value in values.items():
        os.environ[key] = value
    return values


def tool(name):
    path = shutil.which(name)
    if not path:
        raise CycleError(4, "missing required tool: " + name)
    return path


def check_target(target, repo, allow_same_device, cloud_staging=False):
    target = Path(target)
    if not target.is_absolute() or target.is_symlink() or not target.is_dir():
        raise CycleError(4, "backup target must be an absolute real directory")
    marker = target / ".easy-pro-backup-target"
    if marker.is_symlink() or not marker.is_file():
        raise CycleError(4, "backup target is not explicitly initialized")
    if cloud_staging and not (target / ".easy-pro-cloud-staging").is_file():
        raise CycleError(4, "cloud staging target is missing its staging marker")
    try:
        resolved = target.resolve()
        if resolved == repo or repo in resolved.parents:
            raise CycleError(4, "backup target must not be inside the repository")
        if resolved.stat().st_dev == repo.stat().st_dev and not allow_same_device and not cloud_staging:
            raise CycleError(4, "backup target is on the same device; independent storage is required")
        probe = target / (".easy-pro-write-probe-" + str(os.getpid()))
        probe.write_bytes(b"ok")
        probe.unlink()
    except OSError as exc:
        print("backup target write probe failed: " + detail(exc), file=sys.stderr)
        raise CycleError(4, "backup target is not writable")
    free_mb = shutil.disk_usage(target).free // (1024 * 1024)
    try:
        minimum = int(os.environ.get("EASY_BACKUP_MIN_FREE_MB", "512"))
    except ValueError:
        raise CycleError(4, "EASY_BACKUP_MIN_FREE_MB must be an integer")
    if free_mb < minimum:
        raise CycleError(4, "backup target has less than %d MB free" % minimum)
    return target, free_mb


def check_recipient(value):
    if not value or not value.startswith("age1") or len(value) < 50:
        raise CycleError(4, "EASY_BACKUP_AGE_RECIPIENT is missing or invalid")


def check_database(timeout=30):
    psql = tool("psql")
    command = [psql, "-X", "-v", "ON_ERROR_STOP=1", "-qAt", "-c",
               "BEGIN READ ONLY; SELECT 1; COMMIT;"]
    try:
        result = subprocess.run(command, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                                text=True, timeout=timeout)
    except subprocess.TimeoutExpired:
        raise CycleError(4, "database connection timed out")
    if result.returncode:
        print("database read-only check failed: " + detail(result.stderr), file=sys.stderr)
        raise CycleError(4, "database read-only check failed")


def check_passfile():
    value = os.environ.get("PGPASSFILE")
    if not value:
        return
    path = Path(value)
    if path.is_symlink() or not path.is_file():
        raise CycleError(4, "PGPASSFILE is missing or not a regular file")
    if stat.S_IMODE(path.stat().st_mode) & 0o077:
        raise CycleError(4, "PGPASSFILE permissions must be 0600")


def acquire_lock(target):
    try:
        handle = (target / ".easy-pro-backup.lock").open("a+")
    except OSError as exc:
        raise CycleError(4, "backup target is not lockable: " + detail(exc))
    try:
        fcntl.flock(handle.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
    except OSError:
        handle.close()
        raise CycleError(3, "another backup cycle is already running")
    return handle


def published_names(target):
    return {p.name for p in Path(target).iterdir() if p.name.startswith("easy-pro-")}


def fresh_copy_exists(target, max_hours):
    """True only when the newest package is complete, fresh and independent of this run."""
    try:
        VERIFY.inspect_target(Path(target), dt.datetime.now(UTC), max_hours)
    except (OSError, ValueError, KeyError):
        return False
    return True


def failure_streak(log_path):
    """Consecutive failed receipts at the end of the private run log."""
    try:
        lines = Path(log_path).read_text(encoding="utf-8").splitlines()
    except OSError:
        return 0
    count = 0
    for line in reversed(lines):
        try:
            item = json.loads(line)
        except ValueError:
            continue
        result = item.get("result")
        if result == "failed":
            count += 1
        elif result == "passed":
            break
    return count


def should_alert(streak):
    """Notify after sustained failure, then at most once per day at a 4-hour cadence."""
    return streak >= ALERT_AFTER_FAILURES and (streak - ALERT_AFTER_FAILURES) % ALERT_REMINDER_EVERY == 0


def new_package(target, before):
    created = [p for p in Path(target).iterdir()
               if p.name.startswith("easy-pro-") and p.name not in before]
    if not created:
        raise CycleError(1, "writer did not publish a new package")
    if len(created) > 1:
        raise CycleError(1, "writer published more than one package in this cycle")
    # Verify the package produced by this cycle, even if an older directory has
    # a future timestamp from a clock change.
    return created[0]


def run_writer(timeout):
    writer = HERE / "backup-database.sh"
    started = time.monotonic()
    process = subprocess.Popen(["bash", str(writer)], stdout=subprocess.PIPE,
                               stderr=subprocess.PIPE, text=True, start_new_session=True)
    try:
        stdout, stderr = process.communicate(timeout=timeout)
    except subprocess.TimeoutExpired:
        # Kill the whole session so pg_dump and age do not survive the parent.
        try:
            os.killpg(process.pid, signal.SIGKILL)
        except OSError:
            process.kill()
        process.communicate()
        raise
    result = subprocess.CompletedProcess(process.args, process.returncode, stdout, stderr)
    return result, round(time.monotonic() - started, 3)


def receipt(target, mode, started, **values):
    item = {
        "source": "easy-pro-backup-cycle",
        "mode": mode,
        "checked_utc": dt.datetime.now(UTC).isoformat(),
        "elapsed_s": round(time.monotonic() - started, 3),
    }
    item.update(values)
    return item


def append_log(path, item):
    path = Path(path)
    try:
        path.parent.mkdir(parents=True, exist_ok=True)
        with path.open("a", encoding="utf-8") as stream:
            stream.write(json.dumps(item, sort_keys=True) + "\n")
    except OSError as exc:
        print("run log is not writable: " + detail(exc), file=sys.stderr)
        raise CycleError(2, "run log is not writable")


def alert(payload):
    url = os.environ.get("EASY_BACKUP_ALERT_WEBHOOK", "").strip()
    if not url:
        return "not_configured", None
    try:
        SENTINEL.deliver(url, payload, 10)
    except (OSError, ValueError) as exc:
        return "failed", redacted(exc)
    return "delivered", None


def failure_alert(item, log_path, ready, code):
    """Return (alert_status, alert_error, record).

    Preflight refusals are reported immediately because they need owner action.
    Writer/verification failures are retried by the scheduler and notified only
    after a sustained streak, so a transient network or database outage stays quiet.
    """
    if code == 3:
        return "suppressed", None, False
    payload = {"source": "easy-pro-backup-cycle", "status": "fail",
               "reason": item.get("error", "failed"), "checked_utc": item["checked_utc"]}
    if not ready:
        status, error = alert(payload)
        return status, error, False
    streak = failure_streak(log_path) + 1
    item["failure_streak"] = streak
    if should_alert(streak):
        status, error = alert(payload)
        return status, error, True
    return "throttled", None, True


def remove_stale_incomplete(target, hours=6):
    """A killed writer can leave its staging directory behind. The verifier refuses
    to run while one is stale, so the cycle clears them itself instead of deadlocking
    the whole chain until an operator intervenes."""
    removed = []
    cutoff = dt.datetime.now(UTC).timestamp() - hours * 3600
    for path in target.iterdir():
        if not path.name.startswith(".easy-pro-incomplete.") or path.is_symlink():
            continue
        try:
            if path.lstat().st_mtime > cutoff:
                continue
            shutil.rmtree(path)
            removed.append(path.name)
        except OSError:
            continue
    return removed


def cycle(mode, options):
    started = time.monotonic()
    target = Path(os.environ.get("EASY_BACKUP_DIR", ""))
    log_path = os.environ.get("EASY_BACKUP_RUN_LOG", str(target / ".easy-pro-run-log.jsonl"))
    lock = None
    ready_to_log = False
    try:
        for name in ("pg_dump", "psql", "age", "sha256sum"):
            tool(name)
        staging = os.environ.get("EASY_BACKUP_CLOUD_STAGING", "").strip()
        if staging and staging != "quark":
            raise CycleError(4, "unsupported cloud staging provider")
        skip_hours = getattr(options, "skip_if_fresh_hours", 0)
        if skip_hours < 0:
            raise CycleError(4, "--skip-if-fresh-hours must not be negative")
        if staging and options.apply_retention and os.environ.get("EASY_BACKUP_ALLOW_STAGING_PRUNE") != "1":
            raise CycleError(4, "staging retention needs verified cloud deletion behavior")
        target, free_mb = check_target(target, ROOT, options.allow_same_device, cloud_staging=bool(staging))
        stale_removed = remove_stale_incomplete(target)
        ready_to_log = True
        lock = acquire_lock(target)
        check_recipient(os.environ.get("EASY_BACKUP_AGE_RECIPIENT", ""))
        check_passfile()
        # Skip redundant runs without touching the network, so being offline with a
        # fresh verified package does not count as a failure. A stale or damaged
        # newest package is not "fresh" and the cycle continues to write a new one.
        if skip_hours and fresh_copy_exists(target, skip_hours):
            print(json.dumps({
                "source": "easy-pro-backup-cycle", "mode": mode, "result": "skipped",
                "reason": "fresh_verified_copy_exists", "max_hours": skip_hours,
                "checked_utc": dt.datetime.now(UTC).isoformat(),
            }, sort_keys=True))
            return 0
        check_database()
        before = published_names(target)
        result, writer_seconds = run_writer(options.timeout)
        if result.returncode:
            print("backup writer failed: " + detail(result.stderr), file=sys.stderr)
            raise CycleError(1, "backup writer failed")
        package = new_package(target, before)
        try:
            receipt_check = VERIFY.inspect_package(package, dt.datetime.now(UTC))
        except (OSError, ValueError, KeyError):
            raise CycleError(1, "backup package verification failed")
        try:
            max_hours = int(os.environ.get("EASY_BACKUP_MAX_HOURS", "24"))
        except ValueError:
            raise CycleError(4, "EASY_BACKUP_MAX_HOURS must be an integer")
        try:
            fresh = VERIFY.inspect_target(target, dt.datetime.now(UTC), max_hours)
        except (OSError, ValueError, KeyError):
            raise CycleError(1, "backup freshness verification failed")
        # Read the destination back independently of the writer process.
        archive = package / "database.dump.age"
        try:
            digest = VERIFY.digest(archive)
        except OSError:
            raise CycleError(1, "backup package is unreadable")
        if digest != receipt_check["archive_sha256"]:
            raise CycleError(1, "read-back checksum mismatch")
        retention = {"result": "not_requested"}
        if options.apply_retention:
            prune = subprocess.run(
                [sys.executable, str(HERE / "prune-backups.py"), "--target", str(target), "--apply"],
                stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
            try:
                retention = json.loads(prune.stdout) if prune.stdout.strip() else {"result": "failed"}
            except ValueError:
                retention = {"result": "failed"}
            if prune.returncode:
                print("retention failed: " + detail(retention.get("error", "unknown")), file=sys.stderr)
                raise CycleError(1, "retention failed")
        item = receipt(
            target, mode, started, result="passed", free_mb=free_mb, writer_s=writer_seconds,
            package=package.name, archive_sha256=digest,
            encrypted_bytes=receipt_check["encrypted_bytes"],
            backup_age_hours=fresh.get("freshness") and round(
                (dt.datetime.now(UTC) - dt.datetime.fromisoformat(fresh["created_utc"])).total_seconds() / 3600, 2),
            retention=retention, alert="not_configured",
            storage="quark_folder_backup_staging" if staging else "direct_target",
            remote_verification="required" if staging else "operator_asserted",
            offsite="not_verified" if staging else "operator_asserted",
        )
        append_log(log_path, item)
        print(json.dumps(item, sort_keys=True))
        return 0
    except CycleError as exc:
        item = receipt(target, mode, started, result="failed", error=detail(exc))
        alert_status, alert_error, record = failure_alert(
            item, log_path, ready_to_log, exc.code)
        item["alert"] = alert_status
        if alert_error:
            item["alert_error"] = alert_error
        try:
            if record:
                append_log(log_path, item)
        except CycleError as log_exc:
            print("BACKUP CYCLE FAILED: " + redacted(log_exc), file=sys.stderr)
            return 2
        print(json.dumps(item, sort_keys=True))
        print("BACKUP CYCLE FAILED: " + redacted(exc), file=sys.stderr)
        return 2 if alert_error else exc.code
    except subprocess.TimeoutExpired:
        item = receipt(target, mode, started, result="failed", error="writer timed out")
        alert_status, alert_error, record = failure_alert(item, log_path, ready_to_log, 1)
        item["alert"] = alert_status
        if alert_error:
            item["alert_error"] = alert_error
        if record:
            append_log(log_path, item)
        print("BACKUP CYCLE FAILED: writer timed out", file=sys.stderr)
        return 2 if alert_error else 1
    finally:
        if lock:
            lock.close()


def synthetic(options):
    started = time.monotonic()
    with tempfile.TemporaryDirectory(prefix="easy-pro-cycle-") as raw:
        base = Path(raw)
        cluster = DRILL.start_cluster(DRILL.pg_home(options.pg_bin), base)
        try:
            cluster.psql(DRILL.SYNTHETIC_SQL)
            key = base / "identity.txt"
            subprocess.run([tool("age-keygen"), "-o", str(key)], check=True,
                           stdout=subprocess.PIPE, stderr=subprocess.PIPE)
            recipient = subprocess.run([tool("age-keygen"), "-y", str(key)], check=True,
                                       stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                                       text=True).stdout.strip()
            target = base / "independent"
            target.mkdir()
            (target / ".easy-pro-backup-target").touch()
            service = base / "pg_service.conf"
            service.write_text(
                "[easy-pro-synthetic]\nhost=%s\nport=%d\nuser=postgres\ndbname=postgres\n"
                % (cluster.sock, cluster.port), encoding="utf-8")
            os.chmod(service, 0o600)
            os.environ["PGSERVICE"] = "easy-pro-synthetic"
            os.environ["PGSERVICEFILE"] = str(service)
            os.environ["EASY_BACKUP_DIR"] = str(target)
            os.environ["EASY_BACKUP_AGE_RECIPIENT"] = recipient
            os.environ["EASY_BACKUP_MIN_FREE_MB"] = "0"
            os.environ.pop("EASY_BACKUP_ALERT_WEBHOOK", None)
            options.allow_same_device = True
            return cycle("synthetic", options)
        finally:
            cluster.stop()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--mode", choices=("synthetic", "production"), required=True)
    parser.add_argument("--config", type=Path)
    parser.add_argument("--allow-production", action="store_true")
    parser.add_argument("--allow-same-device", action="store_true")
    parser.add_argument("--apply-retention", action="store_true")
    parser.add_argument("--skip-if-fresh-hours", type=int, default=0,
                        help="exit 0 without writing when a verified package is newer than this")
    parser.add_argument("--timeout", type=int, default=3600)
    parser.add_argument("--pg-bin")
    args = parser.parse_args()
    if args.mode == "synthetic":
        return synthetic(args)
    try:
        if not args.allow_production:
            raise CycleError(4, "production mode requires --allow-production")
        if args.config:
            load_config(args.config)
        for name in ("PGSERVICE", "EASY_BACKUP_DIR", "EASY_BACKUP_AGE_RECIPIENT"):
            if not os.environ.get(name):
                raise CycleError(4, "missing required setting: " + name)
        return cycle("production", args)
    except CycleError as exc:
        print("BACKUP CYCLE REFUSED: " + redacted(exc), file=sys.stderr)
        return exc.code


if __name__ == "__main__":
    sys.exit(main())
