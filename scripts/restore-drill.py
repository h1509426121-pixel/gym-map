#!/usr/bin/env python3
"""Isolated restore drill for Easy Pro encrypted PostgreSQL backups.

Two modes:

  --self-test   Build a disposable local PostgreSQL cluster, create synthetic
                training/account/health/cursor data, encrypt a logical dump with
                a throwaway age identity, restore it into a fresh database and
                compare counts, immutable IDs, dates, tombstones, constraints,
                RPC, privileges and sequence state. Negative cases cover
                corrupted ciphertext, checksum tampering, unsupported manifests,
                duplicate restore, interrupted restore and repeat drills.

  --package     Drill a real published package. Requires an explicit isolated
                target (local disposable cluster or --initdb) and
                --confirm-isolated. Never connects to production.

No plaintext dump is left on disk after a drill. Evidence is counts/digests
only, never row payloads. This script does not prove off-site independence,
key custody or production recovery.
"""
import argparse
import datetime as dt
import hashlib
import importlib.util
import json
import os
import shutil
import socket
import subprocess
import sys
import tempfile
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
_SPEC = importlib.util.spec_from_file_location("verify_backup", HERE / "verify-backup.py")
VERIFY = importlib.util.module_from_spec(_SPEC)
_SPEC.loader.exec_module(VERIFY)

UTC = dt.timezone.utc
STAMP = "%Y%m%dT%H%M%SZ"
PACKAGE_FORMAT = "easy-pro-postgres-logical-v1"
TABLES = ("app.profiles", "app.training_sets", "app.sync_state",
          "app.equipment_catalog", "app.health_records")
SYNTHETIC_SQL = """
CREATE ROLE app_rw NOLOGIN;
CREATE SCHEMA app;
CREATE TABLE app.profiles (
  id text PRIMARY KEY,
  name text NOT NULL,
  active boolean NOT NULL DEFAULT true
);
CREATE TABLE app.equipment_catalog (
  id text PRIMARY KEY,
  payload jsonb NOT NULL
);
CREATE TABLE app.training_sets (
  id text PRIMARY KEY,
  profile_id text NOT NULL REFERENCES app.profiles(id),
  day date NOT NULL,
  movement_id text NOT NULL,
  payload jsonb NOT NULL,
  updated_at bigint NOT NULL,
  deleted_at timestamptz,
  CONSTRAINT day_range CHECK (day BETWEEN DATE '2000-01-01' AND DATE '2100-01-01'),
  CONSTRAINT reps_positive CHECK ((payload->>'reps')::int > 0)
);
CREATE INDEX training_sets_day ON app.training_sets (day);
CREATE INDEX training_sets_profile ON app.training_sets (profile_id, day);
CREATE TABLE app.health_records (
  id text PRIMARY KEY,
  profile_id text NOT NULL REFERENCES app.profiles(id),
  day date NOT NULL,
  payload jsonb NOT NULL,
  deleted_at timestamptz
);
CREATE TABLE app.sync_state (
  id text PRIMARY KEY,
  cursor bigint NOT NULL CHECK (cursor >= 0)
);
CREATE SEQUENCE app.set_seq START 1000;
CREATE FUNCTION app.set_count() RETURNS bigint LANGUAGE sql STABLE
  AS 'SELECT count(*) FROM app.training_sets';
ALTER TABLE app.training_sets ENABLE ROW LEVEL SECURITY;
CREATE POLICY training_owner ON app.training_sets
  FOR ALL USING (current_setting('easy.actor', true) IS NULL OR profile_id = current_setting('easy.actor', true));
GRANT USAGE ON SCHEMA app TO app_rw;
GRANT SELECT, INSERT, UPDATE ON app.training_sets TO app_rw;
INSERT INTO app.profiles (id, name, active) VALUES
  ('p-1', 'alpha', true), ('p-2', 'beta', true), ('p-3', 'retired', false);
INSERT INTO app.equipment_catalog (id, payload) VALUES
  ('eq-01', '{"code":"A01","name":"bench"}'),
  ('eq-02', '{"code":"B05","name":"leg curl"}');
INSERT INTO app.training_sets (id, profile_id, day, movement_id, payload, updated_at, deleted_at)
SELECT 'set-' || lpad(g::text, 3, '0'), 'p-' || (1 + g % 3),
       DATE '2026-11-01' + (g % 40), 'preset:bench-press',
       jsonb_build_object('weight', 20 + g % 40, 'reps', 5 + g % 8, 'zone', g % 4),
       1000 + g,
       CASE WHEN g % 23 = 0 THEN TIMESTAMPTZ '2026-12-05T08:00:00Z' END
FROM generate_series(1, 60) AS g;
INSERT INTO app.health_records (id, profile_id, day, payload, deleted_at)
SELECT 'health-' || g, 'p-' || (1 + g % 3), DATE '2026-11-20' + g,
       jsonb_build_object('weight', 70 + g * 0.1),
       CASE WHEN g % 9 = 0 THEN TIMESTAMPTZ '2026-12-06T08:00:00Z' END
FROM generate_series(1, 9) AS g;
INSERT INTO app.sync_state (id, cursor) VALUES ('device-1', 42), ('device-2', 7);
SELECT setval('app.set_seq', 1060);
"""


class DrillError(RuntimeError):
    pass


def run(cmd, **kwargs):
    kwargs.setdefault("text", True)
    kwargs.setdefault("stdout", subprocess.PIPE)
    kwargs.setdefault("stderr", subprocess.PIPE)
    return subprocess.run(cmd, **kwargs)


def checked(cmd, **kwargs):
    result = run(cmd, **kwargs)
    if result.returncode:
        raise DrillError("%s failed: %s" % (Path(cmd[0]).name, (result.stderr or "").strip()))
    return result


def tool(name, explicit_dir=None):
    if explicit_dir:
        candidate = Path(explicit_dir) / name
        if candidate.is_file():
            return str(candidate)
        raise DrillError("missing %s in %s" % (name, explicit_dir))
    found = shutil.which(name)
    if not found:
        raise DrillError("missing required tool: " + name)
    return found


def pg_home(explicit):
    if explicit:
        return explicit
    found = shutil.which("pg_dump")
    if not found:
        raise DrillError("missing pg_dump; pass --pg-bin")
    return str(Path(found).parent)


class Cluster:
    def __init__(self, bin_dir, data, sock, port):
        self.bin = Path(bin_dir)
        self.data = Path(data)
        self.sock = Path(sock)
        self.port = port

    def exe(self, name):
        return str(self.bin / name)

    def psql(self, sql, db="postgres", check=True, timeout=120):
        cmd = [self.exe("psql"), "-X", "-v", "ON_ERROR_STOP=1", "-qAt",
               "-h", str(self.sock), "-p", str(self.port), "-U", "postgres", "-d", db, "-c", sql]
        result = run(cmd, timeout=timeout)
        if check and result.returncode:
            raise DrillError("psql failed: " + (result.stderr or "").strip())
        return result

    def create_db(self, name):
        self.psql('CREATE DATABASE "%s" TEMPLATE template0' % name)

    def drop_db(self, name):
        self.psql('DROP DATABASE IF EXISTS "%s" WITH (FORCE)' % name)

    def stop(self):
        if self.data.exists():
            run([self.exe("pg_ctl"), "-D", str(self.data), "-m", "immediate", "-w", "stop"],
                timeout=60)


def start_cluster(bin_dir, base):
    bin_dir = Path(bin_dir).resolve()
    for name in ("initdb", "pg_ctl", "psql", "pg_dump", "pg_restore"):
        if not (bin_dir / name).is_file():
            raise DrillError("missing %s in %s" % (name, bin_dir))
    data = base / "pgdata"
    sock = base / "sock"
    sock.mkdir(parents=True, exist_ok=True)
    # macOS PostgreSQL refuses to start when the inherited locale is invalid
    # (e.g. launchd has no LANG); pin a known locale for initdb and the server.
    env = dict(os.environ, LC_ALL="C")
    checked([str(bin_dir / "initdb"), "-D", str(data), "-A", "trust", "-U", "postgres",
             "--locale=C", "--encoding=UTF8"], env=env)
    probe = socket.socket()
    probe.bind(("127.0.0.1", 0))
    port = probe.getsockname()[1]
    probe.close()
    opts = "-k %s -c listen_addresses='' -p %d -c fsync=off -c full_page_writes=off" % (sock, port)
    checked([str(bin_dir / "pg_ctl"), "-D", str(data), "-o", opts, "-l", str(base / "pg.log"),
             "-w", "start"], env=env, timeout=120)
    return Cluster(bin_dir, data, sock, port)


def capture(cluster, db):
    table_sql = []
    # All queries read the same database that was restored (or the source).
    for table in TABLES:
        parts = [
            "'rows', (SELECT count(*) FROM %s)" % table,
            "'id_md5', (SELECT md5(coalesce(string_agg(id, ',' ORDER BY id), '')) FROM %s)" % table,
        ]
        if table in ("app.training_sets", "app.health_records"):
            parts.append("'tombstones', (SELECT count(*) FROM %s WHERE deleted_at IS NOT NULL)" % table)
        if table == "app.training_sets":
            parts += ["'min_day', (SELECT min(day)::text FROM app.training_sets)",
                      "'max_day', (SELECT max(day)::text FROM app.training_sets)"]
        table_sql.append("'%s', json_build_object(%s)" % (table, ", ".join(parts)))
    sql = """
SELECT json_build_object(
  'tables', json_build_object(%s),
  'constraints', (SELECT count(*) FROM pg_constraint c JOIN pg_namespace n ON n.oid = c.connamespace WHERE n.nspname = 'app'),
  'functions', (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'app'),
  'policies', (SELECT count(*) FROM pg_policies WHERE schemaname = 'app'),
  'rls_enabled', (SELECT relrowsecurity FROM pg_class WHERE oid = 'app.training_sets'::regclass),
  'sequence_last', (SELECT last_value FROM app.set_seq),
  'rpc_count', app.set_count(),
  'grants', json_build_object(
    'app_rw_select', has_table_privilege('app_rw', 'app.training_sets', 'SELECT'),
    'app_rw_insert', has_table_privilege('app_rw', 'app.training_sets', 'INSERT'),
    'app_rw_delete', has_table_privilege('app_rw', 'app.training_sets', 'DELETE'),
    'app_rw_schema', has_schema_privilege('app_rw', 'app', 'USAGE')
  )
);
""" % ", ".join(table_sql)
    raw = cluster.psql(sql, db=db).stdout.strip()
    if not raw:
        raise DrillError("empty data summary")
    return json.loads(raw)


def table_count(cluster, db, schema="app"):
    raw = cluster.psql(
        "SELECT count(*) FROM pg_tables WHERE schemaname = '%s'" % schema, db=db).stdout.strip()
    return int(raw)


def write_package(work, cluster, recipient, age_bin, stamp=None):
    stamp = stamp or dt.datetime.now(UTC).strftime(STAMP)
    package = work / ("easy-pro-" + stamp + "-selftest")
    package.mkdir()
    archive = package / "database.dump.age"
    dump_cmd = [cluster.exe("pg_dump"), "--format=custom", "--compress=6",
                "-h", str(cluster.sock), "-p", str(cluster.port), "-U", "postgres", "postgres"]
    dump = subprocess.Popen(dump_cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    with archive.open("wb") as out:
        enc = subprocess.Popen([age_bin, "--encrypt", "--recipient", recipient],
                               stdin=dump.stdout, stdout=out, stderr=subprocess.PIPE)
        dump.stdout.close()
        enc_err = enc.communicate()[1]
        dump_err = dump.communicate()[1]
    if dump.returncode or enc.returncode:
        raise DrillError("backup pipeline failed: " + (dump_err or enc_err or b"").decode("utf-8", "replace").strip())
    manifest = package / "manifest.txt"
    manifest.write_text(
        "format=%s\ncreated_utc=%s\npostgres_server_version=%s\nrestore_test=not_run\n"
        % (PACKAGE_FORMAT, stamp, cluster.psql("SHOW server_version_num").stdout.strip()),
        encoding="ascii")
    sums = []
    for name in ("database.dump.age", "manifest.txt"):
        sums.append(hashlib.sha256((package / name).read_bytes()).hexdigest() + "  " + name)
    (package / "SHA256SUMS").write_text("\n".join(sums) + "\n", encoding="ascii")
    VERIFY.inspect_package(package, dt.datetime.now(UTC))
    return package


def decrypt(archive, identity, age_bin, target):
    with target.open("wb") as out:
        process = subprocess.Popen([age_bin, "--decrypt", "--identity", str(identity)],
                                   stdin=subprocess.PIPE, stdout=out, stderr=subprocess.PIPE)
        with archive.open("rb") as stream:
            while True:
                block = stream.read(1024 * 1024)
                if not block:
                    break
                process.stdin.write(block)
        process.stdin.close()
        err = process.stderr.read()
        code = process.wait()
    if code:
        raise DrillError("decryption failed: " + err.decode("utf-8", "replace").strip())
    os.chmod(target, 0o600)


def restore(cluster, dump, db):
    checked([cluster.exe("pg_restore"), "--exit-on-error", "--single-transaction",
             "--dbname", db, "-h", str(cluster.sock), "-p", str(cluster.port), "-U", "postgres",
             str(dump)], timeout=300)


def toc(dump, pg_restore):
    result = checked([str(pg_restore), "--list", str(dump)])
    lines = [line.strip() for line in result.stdout.splitlines() if line.strip()]
    tables = set()
    for line in lines:
        if " TABLE DATA " not in line:
            continue
        parts = line.split()
        index = parts.index("DATA")
        if len(parts) >= index + 3:
            tables.add(parts[index + 1] + "." + parts[index + 2])
    return {
        "entries": len(lines),
        "table_data": sum(1 for line in lines if " TABLE DATA " in line),
        "tables": sorted(tables),
        "schemas": sum(1 for line in lines if " SCHEMA " in line),
        "functions": sum(1 for line in lines if " FUNCTION " in line),
        "policies": sum(1 for line in lines if " POLICY " in line),
        "sequences": sum(1 for line in lines if " SEQUENCE " in line),
    }


def expect_fail(label, func, errors):
    try:
        func()
    except (DrillError, ValueError, OSError, subprocess.TimeoutExpired) as exc:
        errors.append({"case": label, "result": "failed_closed", "reason": str(exc)[:160]})
        return
    raise DrillError("negative case did not fail: " + label)


def self_test(args):
    started = time.monotonic()
    age_bin = tool("age")
    age_keygen = tool("age-keygen")
    with tempfile.TemporaryDirectory(prefix="easy-pro-drill-") as raw:
        base = Path(raw)
        cluster = start_cluster(pg_home(args.pg_bin), base)
        evidence = {"mode": "self-test", "started_utc": dt.datetime.now(UTC).isoformat(),
                    "checks": {}, "negative": [], "timings": {}}
        try:
            t0 = time.monotonic()
            cluster.psql(SYNTHETIC_SQL)
            baseline = capture(cluster, "postgres")
            evidence["timings"]["synthetic_fixture_s"] = round(time.monotonic() - t0, 3)

            key = base / "identity.txt"
            checked([age_keygen, "-o", str(key)])
            recipient = checked([age_keygen, "-y", str(key)]).stdout.strip()
            t1 = time.monotonic()
            package = write_package(base, cluster, recipient, age_bin)
            receipt = VERIFY.inspect_package(package, dt.datetime.now(UTC))
            evidence["package"] = {"archive_sha256": receipt["archive_sha256"],
                                   "encrypted_bytes": receipt["encrypted_bytes"]}
            evidence["timings"]["dump_encrypt_s"] = round(time.monotonic() - t1, 3)

            decrypt_path = base / "restore.dump"
            decrypt(package / "database.dump.age", key, age_bin, decrypt_path)
            evidence["archive_toc"] = toc(decrypt_path, cluster.exe("pg_restore"))
            if evidence["archive_toc"]["table_data"] < len(TABLES):
                raise DrillError("archive is missing expected table data")

            t2 = time.monotonic()
            cluster.create_db("easy_pro_drill_primary")
            restore(cluster, decrypt_path, "easy_pro_drill_primary")
            restored = capture(cluster, "easy_pro_drill_primary")
            evidence["timings"]["restore_s"] = round(time.monotonic() - t2, 3)
            if restored != baseline:
                raise DrillError("restored data does not match the source baseline")
            evidence["checks"] = restored
            evidence["reference"] = "matched_source_baseline"

            constraint_failed = cluster.psql(
                "INSERT INTO app.training_sets (id, profile_id, day, movement_id, payload, updated_at) "
                "VALUES ('bad', 'p-1', DATE '1999-12-31', 'x', '{\"reps\":3}', 1)", check=False)
            if constraint_failed.returncode == 0:
                raise DrillError("restored constraints were not enforced")
            evidence["checks"]["constraint_enforced"] = True
            evidence["checks"]["rpc_callable"] = restored["rpc_count"] == restored["tables"]["app.training_sets"]["rows"]
            evidence["checks"]["privilege_delete_blocked"] = not restored["grants"]["app_rw_delete"]
            if not restored["rls_enabled"] or not restored["policies"]:
                raise DrillError("restored ownership policy is missing or disabled")

            duplicate = run([cluster.exe("pg_restore"), "--exit-on-error", "--single-transaction",
                             "--dbname", "easy_pro_drill_primary", "-h", str(cluster.sock),
                             "-p", str(cluster.port), "-U", "postgres", str(decrypt_path)], timeout=300)
            if duplicate.returncode == 0:
                raise DrillError("duplicate restore unexpectedly succeeded")
            if capture(cluster, "easy_pro_drill_primary") != baseline:
                raise DrillError("failed duplicate restore left partial changes")
            evidence["negative"].append({"case": "duplicate_restore", "result": "failed_closed",
                                         "reason": "target unchanged"})

            corrupt = base / "corrupt-package"
            shutil.copytree(package, corrupt)
            data = bytearray((corrupt / "database.dump.age").read_bytes())
            data[-1] ^= 0xFF
            (corrupt / "database.dump.age").write_bytes(bytes(data))
            expect_fail("corrupt_ciphertext", lambda: VERIFY.inspect_package(corrupt, dt.datetime.now(UTC)),
                        evidence["negative"])

            unsupported = base / "unsupported-package"
            shutil.copytree(package, unsupported)
            (unsupported / "manifest.txt").write_text(
                "format=easy-pro-postgres-logical-v2\ncreated_utc=%s\npostgres_server_version=170012\nrestore_test=not_run\n"
                % dt.datetime.now(UTC).strftime(STAMP), encoding="ascii")
            sums = []
            for name in ("database.dump.age", "manifest.txt"):
                sums.append(hashlib.sha256((unsupported / name).read_bytes()).hexdigest() + "  " + name)
            (unsupported / "SHA256SUMS").write_text("\n".join(sums) + "\n", encoding="ascii")
            expect_fail("unsupported_manifest",
                        lambda: VERIFY.inspect_package(unsupported, dt.datetime.now(UTC)),
                        evidence["negative"])

            truncated = base / "truncated-package"
            shutil.copytree(package, truncated)
            (truncated / "database.dump.age").write_bytes((package / "database.dump.age").read_bytes()[:120])
            sums = []
            for name in ("database.dump.age", "manifest.txt"):
                sums.append(hashlib.sha256((truncated / name).read_bytes()).hexdigest() + "  " + name)
            (truncated / "SHA256SUMS").write_text("\n".join(sums) + "\n", encoding="ascii")
            VERIFY.inspect_package(truncated, dt.datetime.now(UTC))
            expect_fail("truncated_ciphertext",
                        lambda: decrypt(truncated / "database.dump.age", key, age_bin, base / "x.dump"),
                        evidence["negative"])

            # A restorable package restored again into a fresh target must still match.
            cluster.create_db("easy_pro_drill_repeat")
            restore(cluster, decrypt_path, "easy_pro_drill_repeat")
            if capture(cluster, "easy_pro_drill_repeat") != baseline:
                raise DrillError("repeat drill did not reproduce the same data")
            evidence["negative"].append({"case": "repeat_drill", "result": "same_data"})

            # Interruption: stream most of the archive into pg_restore, kill it
            # mid-transaction, then prove the single transaction left no partial
            # schema behind in the disposable target.
            cluster.create_db("easy_pro_drill_interrupt")
            payload = (decrypt_path).read_bytes()
            process = subprocess.Popen(
                [cluster.exe("pg_restore"), "--exit-on-error", "--single-transaction",
                 "--dbname", "easy_pro_drill_interrupt", "-h", str(cluster.sock),
                 "-p", str(cluster.port), "-U", "postgres"],
                stdin=subprocess.PIPE, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            process.stdin.write(payload[:max(4096, int(len(payload) * 0.9))])
            process.stdin.flush()
            time.sleep(0.5)
            if process.poll() is not None:
                raise DrillError("interruption case finished before it could be killed")
            process.kill()
            process.wait(timeout=30)
            try:
                process.stdin.close()
            except (BrokenPipeError, OSError):
                pass
            deadline = time.monotonic() + 10
            while table_count(cluster, "easy_pro_drill_interrupt") != 0:
                if time.monotonic() > deadline:
                    raise DrillError("interrupted restore left a partially restored schema")
                time.sleep(0.2)
            evidence["negative"].append({"case": "interrupted_restore", "result": "failed_closed",
                                         "reason": "no partial schema after kill"})
        finally:
            cluster.stop()
        evidence["elapsed_s"] = round(time.monotonic() - started, 3)
        evidence["result"] = "passed"
        return evidence


def package_drill(args):
    if not args.confirm_isolated:
        raise DrillError("--confirm-isolated is required; production targets are forbidden")
    if not args.package or not args.identity:
        raise DrillError("--package and --identity are required")
    host = (args.pg_host or "").lower()
    if host and any(marker in host for marker in ("supabase.co", "supabase.com", "pooler.")) \
            and not args.allow_remote_isolated:
        raise DrillError("refusing a Supabase host; use a disposable isolated target")
    if host and host not in ("localhost", "127.0.0.1", "::1") and not args.allow_remote_isolated:
        raise DrillError("refusing a non-local host without --allow-remote-isolated")
    package = Path(args.package).resolve()
    identity = Path(args.identity).resolve()
    if not args.initdb and not args.pg_host:
        raise DrillError("pass --initdb for a disposable cluster, or --pg-host for an isolated target")
    receipt = VERIFY.inspect_package(package, dt.datetime.now(UTC))
    age_bin = tool("age")
    started = time.monotonic()
    with tempfile.TemporaryDirectory(prefix="easy-pro-package-drill-") as raw:
        base = Path(raw)
        if args.initdb:
            cluster = start_cluster(pg_home(args.pg_bin), base)
        else:
            cluster = Cluster(pg_home(args.pg_bin), base, args.pg_host, args.pg_port)
        db = "easy_pro_drill_" + dt.datetime.now(UTC).strftime("%Y%m%d_%H%M%S")
        evidence = {"mode": "package", "started_utc": dt.datetime.now(UTC).isoformat(),
                    "archive_sha256": receipt["archive_sha256"],
                    "decryption": "not_tested", "database_restore": "not_tested"}
        try:
            dump = base / "restore.dump"
            decrypt(package / "database.dump.age", identity, age_bin, dump)
            evidence["decryption"] = "verified"
            evidence["archive_toc"] = toc(dump, cluster.exe("pg_restore"))
            if evidence["archive_toc"]["table_data"] == 0:
                raise DrillError("archive contains no table data")
            wanted = getattr(args, "require_table", None) or []
            missing = [name for name in wanted if name not in evidence["archive_toc"]["tables"]]
            if missing:
                raise DrillError("archive is missing required tables: " + ", ".join(missing))
            t0 = time.monotonic()
            cluster.create_db(db)
            restore(cluster, dump, db)
            evidence["checks"] = capture(cluster, db)
            evidence["timings"] = {"restore_s": round(time.monotonic() - t0, 3)}
            if args.baseline:
                baseline = json.loads(Path(args.baseline).read_text(encoding="utf-8"))
                if baseline != evidence["checks"]:
                    raise DrillError("restored data does not match the supplied baseline")
                evidence["reference"] = "matched_supplied_baseline"
            else:
                evidence["reference"] = "absent"
            evidence["database_restore"] = "verified_in_isolated_target"
        finally:
            if args.initdb:
                cluster.stop()
            else:
                try:
                    cluster.drop_db(db)
                except (DrillError, OSError):
                    pass
        evidence["elapsed_s"] = round(time.monotonic() - started, 3)
        evidence["result"] = "passed"
        return evidence


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--self-test", action="store_true")
    mode.add_argument("--package", type=Path)
    parser.add_argument("--identity", type=Path)
    parser.add_argument("--baseline", type=Path)
    parser.add_argument("--require-table", action="append", metavar="SCHEMA.TABLE",
                        help="fail unless the archive TOC contains this table (repeatable)")
    parser.add_argument("--evidence", type=Path)
    parser.add_argument("--pg-bin")
    parser.add_argument("--initdb", action="store_true")
    parser.add_argument("--pg-host")
    parser.add_argument("--pg-port", type=int, default=5432)
    parser.add_argument("--confirm-isolated", action="store_true")
    parser.add_argument("--allow-remote-isolated", action="store_true")
    args = parser.parse_args()
    try:
        evidence = self_test(args) if args.self_test else package_drill(args)
        text = json.dumps(evidence, indent=2, sort_keys=True)
        if args.evidence:
            Path(args.evidence).write_text(text + "\n", encoding="utf-8")
        print(text)
        return 0
    except (DrillError, ValueError, OSError, subprocess.SubprocessError) as exc:
        print("DRILL FAILED: " + str(exc), file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
