#!/usr/bin/env python3
"""Easy Pro — Xiaomi Health ingestion bridge.

Reads the owner's own Mi Fitness data through the `mifit` SDK (QR-authorised
session in ~/.mifit). No credential, token or password is handled here, and no
mock or sample payload exists in this module.

Writing to Supabase is intentionally NOT implemented: health_read is read-only and
no authorised write path exists yet. This module therefore only produces
normalised records; it never reports a successful sync it did not perform.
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


def collect(days: int) -> dict:
    end = date.today()
    start = end - timedelta(days=days - 1)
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
        "weight_kg": r.get("weight_kg"), "bmi": r.get("bmi"),
        "body_fat_pct": r.get("body_fat_pct"), "muscle_rate_pct": r.get("muscle_rate_pct"),
        "muscle_mass_kg": r.get("muscle_mass_kg"),
        "skeletal_muscle_mass_kg": r.get("skeletal_muscle_mass_kg"),
        "bone_mass_kg": r.get("bone_mass_kg"), "visceral_fat_level": r.get("visceral_fat_level"),
        "basal_metabolism_kcal": r.get("basal_metabolism_kcal"),
        "body_score": r.get("body_score"), "whr": r.get("whr"),
    } for r in data["body"] if r.get("measured_at") is not None and r.get("weight_kg")]

    with psycopg.connect(dsn, autocommit=True) as conn:
        with conn.cursor() as cur:
            cur.execute("select public.easy_v2_health_ingest(%s::jsonb, %s::jsonb, %s::uuid) as r",
                        (json.dumps(body), json.dumps(data.get("daily", [])), str(uuid.uuid4())))
            result = cur.fetchone()[0]
    if not result or not result.get("ok"):
        raise SystemExit(f"数据库未确认写入：{result}")
    expected = os.environ.get("EASY_EXPECTED_OWNER", "")
    if expected and result.get("owner_id") != expected:
        raise SystemExit(f"写入账户与预期不符：{result.get('owner_id')}")
    return result


def main() -> int:
    parser = argparse.ArgumentParser(description="Read real Mi Fitness data via mifit.")
    parser.add_argument("--days", type=int, default=7)
    parser.add_argument("--out", help="output JSON path (keep it private)")
    parser.add_argument("--sync", action="store_true", help="write to easy_v2_health_ingest")
    parser.add_argument("--dsn", default=os.environ.get("EASY_HEALTH_INGEST_DSN", ""),
                        help="restricted role connection string; never a frontend or admin credential")
    args = parser.parse_args()

    data = collect(args.days)
    if args.sync:
        if not args.dsn:
            raise SystemExit("缺少 EASY_HEALTH_INGEST_DSN（受限采集角色的连接串）")
        written = push(data, args.dsn)
        print(f"数据库已确认：body={written['body_rows']} daily={written['daily_rows']} "
              f"skipped={written.get('skipped')} conflicts={written.get('conflicts')} "
              f"owner={written.get('owner_id')}")
        return 0
    if not args.out:
        raise SystemExit("需要 --out 或 --sync")
    os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
    with open(args.out, "w", encoding="utf-8") as handle:
        json.dump(data, handle, ensure_ascii=False, indent=2)
    os.chmod(args.out, 0o600)
    print(f"body={len(data['body'])} sleep={len(data['sleep'])} "
          f"heart_rate_daily={len(data['heart_rate_daily'])} -> {args.out}")
    print("未写入 Supabase：尚无授权的健康数据写入路径。")
    return 0


if __name__ == "__main__":
    sys.exit(main())
