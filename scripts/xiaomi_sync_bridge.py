#!/usr/bin/env python3
"""Easy Pro — Xiaomi Health ingestion bridge.

Reads the owner's own Mi Fitness data through the `mifit` SDK (QR-authorised
session in ~/.mifit). No credential, token or password is handled here, and no
mock or sample payload exists in this module.

`--sync` writes through the restricted collector role and reports success only
after the database confirms the write; without it the module only produces
normalised records and never claims a sync it did not perform.

The output contract is the one the Supabase Edge Function
(supabase/functions/xiaomi-health-sync) writes: the same idempotency key (owner +
measured_at / owner + summary_date), the same watermark rule (90 days on a first
run, then the last confirmed success minus a 3-day overlap) and the same
provenance fields. When the server-side cursor contract is deployed the bridge
reads and advances it, so the hourly Mac job and the server cron never disagree;
without it the local state file remains the fallback.
"""
from __future__ import annotations

import argparse
import json
import math
import os
import re
import sys
from datetime import date, datetime, timedelta, timezone

# Raw Xiaomi field -> neutral field. Muscle mass, skeletal muscle mass and muscle
# rate stay distinct; nothing is derived or converted between them.
BODY_FIELDS = {
    "weight": "weight_kg",
    "bmi": "bmi",
    "body_fat_rate": "body_fat_pct",
    "skeletal_muscle_mass": "skeletal_muscle_mass_kg",
    "muscle_mass": "muscle_mass_kg",
    "muscle_rate": "muscle_rate_pct",
    "bone_mass": "bone_mass_kg",
    "visceral_fat": "visceral_fat_level",
    "whr": "whr",
    "body_score": "body_score",
    "basal_metabolism": "basal_metabolism_kcal",
}

DEVICE_SOURCES = ("xiaomi_scale", "xiaomi_band")
TIME_ZONE = "Asia/Shanghai"
UNITS = {
    "weight_kg": "kg",
    "bmi": "kg/m2",
    "body_fat_pct": "%",
    "muscle_rate_pct": "%",
    "muscle_mass_kg": "kg",
    "skeletal_muscle_mass_kg": "kg",
    "bone_mass_kg": "kg",
    "visceral_fat_level": "level",
    "basal_metabolism_kcal": "kcal",
    "body_score": "score",
    "whr": "ratio",
    "sleep_minutes": "min",
    "sleep_deep_minutes": "min",
    "sleep_light_minutes": "min",
    "sleep_rem_minutes": "min",
    "sleep_awake_minutes": "min",
    "resting_hr_bpm": "bpm",
}
MEASURED_INGEST_KEYS = frozenset({
    "measured_at", "time_precision", "source", "source_record_id", "device",
    "device_id", "recorded_timezone", "units", *BODY_FIELDS.values(),
})
DAILY_INGEST_KEYS = frozenset({
    "summary_date", "source", "sleep_minutes", "sleep_deep_minutes",
    "sleep_light_minutes", "sleep_rem_minutes", "sleep_awake_minutes", "resting_hr_bpm",
})


def _client():
    try:
        from mifit import MiFit
    except ImportError as exc:  # pragma: no cover - environment guard
        raise SystemExit(
            "mifit 未安装。请使用隔离环境："
            "/Users/mac/EasyPro-mifit-venv/bin/python scripts/xiaomi_sync_bridge.py"
        ) from exc
    return MiFit()


STATE_FILE = os.path.expanduser("~/.mifit/health-sync-state.json")
LOCK_FILE = os.path.expanduser("~/.mifit/health-sync.lock")
OVERLAP_DAYS = 3
FIRST_RUN_DAYS = 90


def shanghai_today() -> date:
    from zoneinfo import ZoneInfo
    return datetime.now(ZoneInfo(TIME_ZONE)).date()


def read_state() -> dict:
    try:
        with open(STATE_FILE, encoding="utf-8") as handle:
            return json.load(handle)
    except (OSError, ValueError):
        return {}


def write_state(state: dict) -> None:
    os.makedirs(os.path.dirname(STATE_FILE), exist_ok=True)
    with open(STATE_FILE, "w", encoding="utf-8") as handle:
        json.dump(state, handle, ensure_ascii=False)
    os.chmod(STATE_FILE, 0o600)


def _cursor_key(source: str | None) -> str:
    return f"last_success_date:{source}" if source else "last_success_date"


def resolve_range(days: int | None, cursor: str | None = None,
                  source: str | None = None, today: date | None = None) -> tuple:
    """First run imports 90 days; later runs resume from the last confirmed success
    with a 3-day overlap, so a long shutdown is caught up automatically.

    `cursor` is the server-side watermark when it is known; otherwise the local
    state file is used, per source when the file carries per-source keys and
    falling back to the original single `last_success_date` key.
    """
    end = today or shanghai_today()
    if days is not None and days > 0:
        return end - timedelta(days=days - 1), end
    if cursor is None:
        state = read_state()
        cursor = state.get(_cursor_key(source)) or state.get("last_success_date")
    if not cursor:
        return end - timedelta(days=FIRST_RUN_DAYS - 1), end
    try:
        resume = date.fromisoformat(str(cursor)) - timedelta(days=OVERLAP_DAYS)
    except ValueError:
        return end - timedelta(days=FIRST_RUN_DAYS - 1), end
    return min(resume, end), end


def _number_or_none(value):
    if isinstance(value, bool) or value is None:
        return None
    if isinstance(value, (int, float)):
        return value if math.isfinite(value) else None
    if isinstance(value, str) and re.fullmatch(r"-?\d+(\.\d+)?", value.strip()):
        return float(value.strip())
    return None


def _positive_or_none(value):
    """A figure the source reported. This source sends 0 for "not measured", so 0,
    a negative value and a non-number are all unknown; only a positive figure is
    kept. A stored zero would claim a measurement that never happened."""
    number = _number_or_none(value)
    return number if number is not None and number > 0 else None


def _first_text(raw: dict, keys) -> str | None:
    for key in keys:
        value = raw.get(key)
        if isinstance(value, str) and value.strip():
            return value.strip()
        if isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value):
            return str(value)
    return None


def device_source(source) -> str:
    """Only the two authorised device sources may be written; 'manual' is refused."""
    if source not in DEVICE_SOURCES:
        raise ValueError(f"拒绝写入非授权设备来源：{source!r}")
    return source


def _units_of(values: dict) -> dict:
    return {key: UNITS[key] for key, value in values.items()
            if value is not None and key in UNITS}


def _assert_measured_payload(payload: dict, allowed) -> None:
    for key in payload:
        if key not in allowed:
            raise ValueError(f"拒绝把非实测字段写入实测行：{key}")


def _offset_iso(epoch_s: int, time_zone: str = TIME_ZONE) -> str:
    """ISO-8601 with the recorded offset, so the stored instant keeps its own zone."""
    from zoneinfo import ZoneInfo
    return datetime.fromtimestamp(int(epoch_s), ZoneInfo(time_zone)).replace(microsecond=0).isoformat()


def collect(days: int, cursors: dict | None = None) -> dict:
    """Read every authorised source. `cursors` maps a device source to its last
    confirmed success date; the local state file is the fallback for each."""
    cursors = cursors or {}
    body_start, body_end = resolve_range(days if days else None, cursors.get("xiaomi_scale"), "xiaomi_scale")
    band_start, band_end = resolve_range(days if days else None, cursors.get("xiaomi_band"), "xiaomi_band")
    client = _client()
    result = {"from": body_start.isoformat(), "to": body_end.isoformat(),
              "ranges": {"xiaomi_scale": [body_start.isoformat(), body_end.isoformat()],
                         "xiaomi_band": [band_start.isoformat(), band_end.isoformat()]},
              "body": [], "sleep": [], "heart_rate_daily": []}

    weight = client.weight(body_start.isoformat(), body_end.isoformat())
    # Raw rows are keyed by their own measurement time. Reusing the first row for
    # every record would attach one measurement's body composition to all of them.
    raw_by_time = {}
    for raw in getattr(weight, "raw", []) or []:
        if not isinstance(raw, dict):
            continue
        stamp = raw.get("time")
        if stamp is not None:
            raw_by_time[int(stamp)] = raw

    for record in getattr(weight, "records", []):
        measured_at = getattr(record, "epoch_s", None)
        row = {"measured_at": measured_at, "source": "xiaomi_scale"}
        raw = raw_by_time.get(int(measured_at)) if measured_at is not None else None
        row["raw"] = raw
        if raw is None:
            # No matching raw row: keep the real weight and BMI from the base record
            # and leave only the composition fields unknown. Never blank the whole row.
            row["weight_kg"] = _positive_or_none(getattr(record, "weight_kg", None))
            row["bmi"] = _positive_or_none(getattr(record, "bmi", None))
            for target_key in BODY_FIELDS.values():
                if target_key not in ("weight_kg", "bmi"):
                    row[target_key] = None
        else:
            for source_key, target_key in BODY_FIELDS.items():
                row[target_key] = _positive_or_none(raw.get(source_key))
            # Provenance is passed through only when the device payload carries it;
            # nothing is invented for a field the source does not provide.
            row["source_record_id"] = _first_text(raw, ("source_record_id", "record_id", "id"))
            row["device"] = _first_text(raw, ("device_id", "deviceId", "device", "mac"))
            row["device_id"] = _first_text(raw, ("device_id", "deviceId"))
        # weight_kg is NOT NULL and must be > 0 in production; drop unusable rows.
        if row.get("weight_kg") is None:
            continue
        result["body"].append(row)

    sleep = client.sleep(band_start.isoformat(), band_end.isoformat())
    for record in getattr(sleep, "records", []):
        result["sleep"].append({
            "date": getattr(record, "date", None),
            "sleep_min": getattr(record, "asleep_min", None),
            "sleep_deep_min": getattr(record, "deep_min", None),
            "sleep_light_min": getattr(record, "light_min", None),
            "sleep_rem_min": getattr(record, "rem_min", None),
            "awake_min": getattr(record, "awake_min", None),
            "avg_hr_bpm": getattr(record, "avg_hr_bpm", None),
            "source": "xiaomi_band",
        })

    heart = client.heart_rate_daily(band_start.isoformat(), band_end.isoformat())
    for record in getattr(heart, "records", []):
        result["heart_rate_daily"].append({
            "date": getattr(record, "date", None),
            "resting_hr_bpm": getattr(record, "resting_bpm", None),
            "avg_bpm": getattr(record, "avg_bpm", None),
            "max_bpm": getattr(record, "max_bpm", None),
            "min_bpm": getattr(record, "min_bpm", None),
            "source": "xiaomi_band",
        })

    # One daily row per China-region date, merging sleep and resting heart rate.
    daily = {}
    for row in result["sleep"]:
        if not row.get("date"):
            continue
        daily[row["date"]] = {
            "summary_date": row["date"], "source": "xiaomi_band",
            "sleep_minutes": row.get("sleep_min"), "sleep_deep_minutes": row.get("sleep_deep_min"),
            "sleep_light_minutes": row.get("sleep_light_min"), "sleep_rem_minutes": row.get("sleep_rem_min"),
            "sleep_awake_minutes": row.get("awake_min"),
        }
    for row in result["heart_rate_daily"]:
        if not row.get("date"):
            continue
        target = daily.setdefault(row["date"], {"summary_date": row["date"], "source": "xiaomi_band"})
        target["resting_hr_bpm"] = row.get("resting_hr_bpm")
    result["daily"] = [daily[key] for key in sorted(daily)]
    return result


def build_ingest_payload(data: dict, time_zone: str = TIME_ZONE) -> tuple:
    """The body and daily payloads of easy_v2_health_ingest: measured fields and
    provenance only. A derived value can never be written into a measured field,
    because a field outside the measured allow-list is refused."""
    body = []
    for row in data["body"]:
        if row.get("measured_at") is None or not row.get("weight_kg"):
            continue
        measured = {field: row.get(field) for field in BODY_FIELDS.values()}
        payload = {
            "measured_at": _offset_iso(int(row["measured_at"]), time_zone),
            "time_precision": "exact",
            "source": device_source(row.get("source", "xiaomi_scale")),
            "source_record_id": row.get("source_record_id"),
            "device": row.get("device"),
            "device_id": row.get("device_id"),
            "recorded_timezone": time_zone,
            "units": _units_of(measured),
            **measured,
        }
        _assert_measured_payload(payload, MEASURED_INGEST_KEYS)
        body.append(payload)

    daily = []
    for row in data.get("daily", []):
        measured = {key: row.get(key) for key in DAILY_INGEST_KEYS if key not in ("summary_date", "source")}
        payload = {"summary_date": row.get("summary_date"),
                   "source": device_source(row.get("source", "xiaomi_band")), **measured}
        _assert_measured_payload(payload, DAILY_INGEST_KEYS)
        daily.append(payload)
    return body, daily


def build_provenance_rows(data: dict, time_zone: str = TIME_ZONE) -> list:
    """What the health tables cannot hold: device id, recorded zone, units and the
    untouched source row. Keyed like the measurement it belongs to."""
    rows = []
    for row in data["body"]:
        if row.get("measured_at") is None or not row.get("weight_kg"):
            continue
        measured = {field: row.get(field) for field in BODY_FIELDS.values()}
        rows.append({
            "kind": "body",
            "row_key": _offset_iso(int(row["measured_at"]), time_zone),
            "source": device_source(row.get("source", "xiaomi_scale")),
            "source_record_id": row.get("source_record_id"),
            "device": row.get("device"),
            "device_id": row.get("device_id"),
            "recorded_timezone": time_zone,
            "units": _units_of(measured),
            "raw": row.get("raw"),
        })
    for row in data.get("daily", []):
        measured = {key: row.get(key) for key in DAILY_INGEST_KEYS if key not in ("summary_date", "source")}
        rows.append({
            "kind": "daily",
            "row_key": row.get("summary_date"),
            "source": device_source(row.get("source", "xiaomi_band")),
            "source_record_id": None,
            "device": None,
            "device_id": None,
            "recorded_timezone": time_zone,
            "units": _units_of(measured),
            "raw": None,
        })
    return rows


def derive_body_values() -> list:
    """Derived values are stored apart from measured ones and never in a measured
    field. Nothing is derived: the source's own figures are the record."""
    return []


def load_dsn() -> str:
    """Read the restricted collector connection string from the macOS keychain.

    The user never types it and it is never a command-line argument.
    """
    import subprocess
    env = os.environ.get("EASY_HEALTH_INGEST_DSN")
    if env:
        return env
    result = subprocess.run(
        ["security", "find-generic-password", "-s", "easy-pro-health-ingest", "-w"],
        capture_output=True, text=True)
    if result.returncode == 0 and result.stdout.strip():
        return result.stdout.strip()
    raise SystemExit(
        "钥匙串中缺少 easy-pro-health-ingest 凭据；"
        "请执行: security add-generic-password -s easy-pro-health-ingest -a easypro -w '<DSN>' -U"
    )


def load_expected_owner() -> str:
    """The expected owner UUID must always be present; it is never optional."""
    import subprocess
    owner = os.environ.get("EASY_EXPECTED_OWNER", "").strip()
    if not owner:
        result = subprocess.run(
            ["security", "find-generic-password", "-s", "easy-pro-health-owner", "-w"],
            capture_output=True, text=True)
        if result.returncode == 0:
            owner = result.stdout.strip()
    if not owner:
        raise SystemExit(
            "缺少预期 owner UUID；请执行: "
            "security add-generic-password -s easy-pro-health-owner -a easypro -w '<何的 Auth UUID>' -U"
        )
    return owner


def _has_function(cur, name: str) -> bool:
    cur.execute("select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace "
                "where n.nspname = 'public' and p.proname = %s limit 1", (name,))
    return cur.fetchone() is not None


def read_server_state(dsn: str) -> dict | None:
    """The server-side cursors, or None when the sync contract is not deployed."""
    import psycopg
    try:
        with psycopg.connect(dsn, autocommit=True) as conn:
            with conn.cursor() as cur:
                if not _has_function(cur, "easy_v2_health_sync_state"):
                    return None
                cur.execute("select public.easy_v2_health_sync_state() as r")
                return cur.fetchone()[0]
    except Exception as exc:  # the local state file stays the fallback
        print(f"提示：未读取服务端同步状态（{type(exc).__name__}），改用本机状态文件")
        return None


def push(data: dict, dsn: str) -> dict:
    """Write through a restricted database connection.

    The collector connects as a dedicated role that may only execute
    easy_v2_health_ingest. The owner is resolved server-side from that role, so the
    bridge never sends an owner id. Success is reported only after the database
    confirms the write.
    """
    import uuid
    import psycopg

    body, daily = build_ingest_payload(data)
    provenance = build_provenance_rows(data)
    run_id = str(uuid.uuid4())
    expected = load_expected_owner()
    conn = psycopg.connect(dsn, autocommit=False)
    try:
        with conn.cursor() as cur:
            cur.execute("select public.easy_v2_health_ingest(%s::jsonb, %s::jsonb, %s::uuid) as r",
                        (json.dumps(body), json.dumps(daily), run_id))
            result = cur.fetchone()[0]
            # Verify inside the transaction: a wrong owner must roll back, never commit.
            if not result or not result.get("ok"):
                conn.rollback()
                raise SystemExit(f"数据库未确认写入，已回滚：{result}")
            if result.get("owner_id") != expected:
                conn.rollback()
                raise SystemExit(f"写入账户 {result.get('owner_id')} 与预期 {expected} 不符，已回滚")
            if result.get("status") not in ("success", "partial"):
                conn.rollback()
                raise SystemExit(f"同步状态异常，已回滚：{result.get('status')}")
            if _has_function(cur, "easy_v2_health_provenance_upsert"):
                cur.execute("select public.easy_v2_health_provenance_upsert(%s::jsonb) as r",
                            (json.dumps(provenance),))
                result["provenance"] = cur.fetchone()[0]
            else:
                print("提示：未部署 easy_v2_health_provenance_upsert，本次不写来源附加信息")
            # Only a fully confirmed run advances the cursor; partial keeps the range.
            if result.get("status") == "success" and _has_function(cur, "easy_v2_health_sync_cursor_advance"):
                for source in DEVICE_SOURCES:
                    cur.execute("select public.easy_v2_health_sync_cursor_advance("
                                "%s::text, %s::date, %s::uuid, %s::text) as r",
                                (source, data["to"], run_id, result["status"]))
        conn.commit()
    except SystemExit:
        raise
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()
    return result


def main() -> int:
    parser = argparse.ArgumentParser(description="Read real Mi Fitness data via mifit.")
    parser.add_argument("--days", type=int, default=0,
                        help="0 = adaptive: 90 days first run, then last success minus 3 days")
    parser.add_argument("--out", help="output JSON path (keep it private)")
    parser.add_argument("--sync", action="store_true", help="write to easy_v2_health_ingest")
    args = parser.parse_args()

    import fcntl
    os.makedirs(os.path.dirname(LOCK_FILE), exist_ok=True)
    lock = open(LOCK_FILE, "w")
    try:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except OSError:
        raise SystemExit("已有同步任务在运行，本次跳过")

    cursors = None
    dsn = None
    if args.sync:
        dsn = load_dsn()
        state = read_server_state(dsn)
        if state:
            cursors = {source: (info or {}).get("last_success_date")
                       for source, info in (state.get("cursors") or {}).items()}

    data = collect(args.days, cursors)
    if args.sync:
        written = push(data, dsn)
        print(f"数据库已确认：body={written['body_rows']} daily={written['daily_rows']} "
              f"skipped={written.get('skipped')} conflicts={written.get('conflicts')} "
              f"status={written.get('status')} owner={written.get('owner_id')}")
        # Only a fully confirmed run advances the cursor; partial keeps the range for retry.
        if written.get("status") == "success":
            state = read_state()
            state["last_success_date"] = data["to"]
            for source in DEVICE_SOURCES:
                state[_cursor_key(source)] = data["to"]
            state["last_run_at"] = datetime.now(timezone.utc).isoformat()
            write_state(state)
        else:
            print("部分成功：同步游标未推进，下次将重试该范围")
        return 0
    if not args.out:
        raise SystemExit("需要 --out 或 --sync")
    os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
    with open(args.out, "w", encoding="utf-8") as handle:
        json.dump(data, handle, ensure_ascii=False, indent=2)
    os.chmod(args.out, 0o600)
    print(f"body={len(data['body'])} sleep={len(data['sleep'])} "
          f"heart_rate_daily={len(data['heart_rate_daily'])} -> {args.out}")
    print("未写入 Supabase：本次仅导出；使用 --sync 才会通过受限角色写入。")
    return 0


if __name__ == "__main__":
    sys.exit(main())
