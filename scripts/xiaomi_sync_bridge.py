#!/usr/bin/env python3
"""Easy Pro — Xiaomi Health ingestion bridge.

Reads the owner's own Mi Fitness data through the `mifit` SDK (QR-authorised
session in ~/.mifit). No credential, token or password is handled here, and no
mock or sample payload exists in this module.

`--sync` writes through the restricted collector role and reports success only
after the database confirms the write; without it the module only produces
normalised records and never claims a sync it did not perform.
"""
from __future__ import annotations

import argparse
import json
import os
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
    return datetime.now(ZoneInfo("Asia/Shanghai")).date()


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


def resolve_range(days: int | None) -> tuple:
    """First run imports 90 days; later runs resume from the last confirmed success
    with a 3-day overlap, so a long shutdown is caught up automatically."""
    end = shanghai_today()
    if days is not None:
        return end - timedelta(days=days - 1), end
    last = read_state().get("last_success_date")
    if not last:
        return end - timedelta(days=FIRST_RUN_DAYS - 1), end
    try:
        resume = date.fromisoformat(last) - timedelta(days=OVERLAP_DAYS)
    except ValueError:
        return end - timedelta(days=FIRST_RUN_DAYS - 1), end
    return min(resume, end), end


def collect(days: int) -> dict:
    start, end = resolve_range(days if days else None)
    client = _client()
    result = {"from": start.isoformat(), "to": end.isoformat(),
              "body": [], "sleep": [], "heart_rate_daily": []}

    weight = client.weight(start.isoformat(), end.isoformat())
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
        if raw is None:
            # No matching raw row: keep the real weight and BMI from the base record
            # and leave only the composition fields unknown. Never blank the whole row.
            row["weight_kg"] = getattr(record, "weight_kg", None)
            row["bmi"] = getattr(record, "bmi", None)
            for target_key in BODY_FIELDS.values():
                if target_key not in ("weight_kg", "bmi"):
                    row[target_key] = None
        else:
            for source_key, target_key in BODY_FIELDS.items():
                row[target_key] = raw.get(source_key)
            # The device's own verified record wins for weight and BMI. A raw
            # value is only a fallback and never overwrites a confirmed value.
            verified_weight = getattr(record, "weight_kg", None)
            verified_bmi = getattr(record, "bmi", None)
            if verified_weight is not None:
                row["weight_kg"] = verified_weight
            if verified_bmi is not None:
                row["bmi"] = verified_bmi
            # Provenance is passed through only when the device payload carries it;
            # nothing is invented for a field the source does not provide.
            for key in ("source_record_id", "record_id", "id"):
                value = raw.get(key)
                if value not in (None, ""):
                    row["source_record_id"] = str(value)
                    break
            for key in ("device_id", "deviceId", "device", "mac"):
                value = raw.get(key)
                if value not in (None, ""):
                    row["device"] = str(value)
                    break
        # weight_kg is NOT NULL and must be > 0 in production; drop unusable rows.
        if row.get("weight_kg") is None or float(row["weight_kg"]) <= 0:
            continue
        result["body"].append(row)

    sleep = client.sleep(start.isoformat(), end.isoformat())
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

    heart = client.heart_rate_daily(start.isoformat(), end.isoformat())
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


def push(data: dict, dsn: str) -> dict:
    """Write through a restricted database connection.

    The collector connects as a dedicated role that may only execute
    easy_v2_health_ingest. The owner is resolved server-side from that role, so the
    bridge never sends an owner id. Success is reported only after the database
    confirms the write.
    """
    import uuid
    import psycopg

    body = [{
        "measured_at": datetime.fromtimestamp(int(r["measured_at"]), tz=timezone.utc).isoformat(),
        "time_precision": "exact", "source": "xiaomi_scale",
        "source_record_id": r.get("source_record_id"), "device": r.get("device"),
        "weight_kg": r.get("weight_kg"), "bmi": r.get("bmi"),
        "body_fat_pct": r.get("body_fat_pct"), "muscle_rate_pct": r.get("muscle_rate_pct"),
        "muscle_mass_kg": r.get("muscle_mass_kg"),
        "skeletal_muscle_mass_kg": r.get("skeletal_muscle_mass_kg"),
        "bone_mass_kg": r.get("bone_mass_kg"), "visceral_fat_level": r.get("visceral_fat_level"),
        "basal_metabolism_kcal": r.get("basal_metabolism_kcal"),
        "body_score": r.get("body_score"), "whr": r.get("whr"),
    } for r in data["body"] if r.get("measured_at") is not None and r.get("weight_kg")]

    expected = load_expected_owner()
    conn = psycopg.connect(dsn, autocommit=False)
    try:
        with conn.cursor() as cur:
            cur.execute("select public.easy_v2_health_ingest(%s::jsonb, %s::jsonb, %s::uuid) as r",
                        (json.dumps(body), json.dumps(data.get("daily", [])), str(uuid.uuid4())))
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

    data = collect(args.days)
    if args.sync:
        written = push(data, load_dsn())
        print(f"数据库已确认：body={written['body_rows']} daily={written['daily_rows']} "
              f"skipped={written.get('skipped')} conflicts={written.get('conflicts')} "
              f"status={written.get('status')} owner={written.get('owner_id')}")
        # Only a fully confirmed run advances the cursor; partial keeps the range for retry.
        if written.get("status") == "success":
            state = read_state()
            state["last_success_date"] = data["to"]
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
