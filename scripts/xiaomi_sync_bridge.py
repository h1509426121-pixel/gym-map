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
from datetime import date, timedelta

# Raw Xiaomi field -> neutral field. Muscle mass, skeletal muscle mass and muscle
# rate stay distinct; nothing is derived or converted between them.
BODY_FIELDS = {
    "weight": "weight_kg",
    "body_fat_rate": "body_fat_pct",
    "skeletal_muscle_mass": "skeletal_muscle_kg",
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
    for record in getattr(weight, "records", []):
        row = {"measured_at": getattr(record, "epoch_s", None), "source": "xiaomi_scale"}
        for raw in getattr(weight, "raw", []) or []:
            value = raw.get("value") if isinstance(raw, dict) else None
            if not isinstance(value, dict):
                continue
            if row["measured_at"] is None:
                row["measured_at"] = value.get("time")
            for source_key, target_key in BODY_FIELDS.items():
                row[target_key] = value.get(source_key)
            break
        # Missing values stay None; nothing is defaulted to zero.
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
    return result


def main() -> int:
    parser = argparse.ArgumentParser(description="Read real Mi Fitness data via mifit.")
    parser.add_argument("--days", type=int, default=7)
    parser.add_argument("--out", required=True, help="output JSON path (keep it private)")
    args = parser.parse_args()

    data = collect(args.days)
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
