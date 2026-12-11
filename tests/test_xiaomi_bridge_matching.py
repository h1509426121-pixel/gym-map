import json
import sys
import unittest
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import xiaomi_sync_bridge as bridge


class FakeRecord:
    def __init__(self, epoch_s, weight_kg=None, bmi=None):
        self.epoch_s = epoch_s
        self.weight_kg = weight_kg
        self.bmi = bmi


class FakeResult:
    def __init__(self, records, raw):
        self.records = records
        self.raw = raw


class RawMatching(unittest.TestCase):
    def test_each_record_uses_its_own_raw_row(self):
        raw = [
            {"time": 100, "weight": 70.0, "body_fat_rate": 18.0,
             "skeletal_muscle_mass": 30.0, "muscle_mass": 54.0, "muscle_rate": 75.0, "bmi": 21.0},
            {"time": 200, "weight": 71.0, "body_fat_rate": 19.0,
             "skeletal_muscle_mass": 30.5, "muscle_mass": 55.0, "muscle_rate": 76.0, "bmi": 21.5},
            {"time": 300, "weight": 72.0, "body_fat_rate": 20.0,
             "skeletal_muscle_mass": 31.0, "muscle_mass": 56.0, "muscle_rate": 77.0, "bmi": 22.0},
        ]
        records = [FakeRecord(100), FakeRecord(200), FakeRecord(300)]

        class Client:
            def weight(self, a, b):
                return FakeResult(records, raw)
            def sleep(self, a, b):
                return FakeResult([], [])
            def heart_rate_daily(self, a, b):
                return FakeResult([], [])

        original = bridge._client
        bridge._client = lambda: Client()
        try:
            data = bridge.collect(7)
        finally:
            bridge._client = original

        body = data["body"]
        self.assertEqual(len(body), 3)
        self.assertEqual([r["measured_at"] for r in body], [100, 200, 300])
        self.assertEqual([r["body_fat_pct"] for r in body], [18.0, 19.0, 20.0])
        self.assertEqual([r["skeletal_muscle_mass_kg"] for r in body], [30.0, 30.5, 31.0])
        self.assertEqual([r["muscle_mass_kg"] for r in body], [54.0, 55.0, 56.0])
        self.assertEqual([r["muscle_rate_pct"] for r in body], [75.0, 76.0, 77.0])
        self.assertEqual([r["bmi"] for r in body], [21.0, 21.5, 22.0])

    def test_record_without_matching_raw_keeps_unknown_values(self):
        records = [FakeRecord(999, weight_kg=72.0, bmi=22.0), FakeRecord(1000)]

        class Client:
            def weight(self, a, b):
                return FakeResult(records, [{"time": 100, "weight": 70.0}])
            def sleep(self, a, b):
                return FakeResult([], [])
            def heart_rate_daily(self, a, b):
                return FakeResult([], [])

        original = bridge._client
        bridge._client = lambda: Client()
        try:
            data = bridge.collect(7)
        finally:
            bridge._client = original

        self.assertEqual(len(data["body"]), 1, "a record with no valid weight must not be imported")
        row = data["body"][0]
        self.assertEqual(row["measured_at"], 999)
        self.assertEqual(row["weight_kg"], 72.0)
        self.assertEqual(row["bmi"], 22.0)
        self.assertIsNone(row["body_fat_pct"])
        self.assertIsNone(row["skeletal_muscle_mass_kg"])
        self.assertIsNone(row["muscle_mass_kg"])
        self.assertIsNone(row["muscle_rate_pct"])

    def test_muscle_fields_stay_distinct(self):
        keys = set(bridge.BODY_FIELDS.values())
        self.assertIn("skeletal_muscle_mass_kg", keys)
        self.assertIn("muscle_mass_kg", keys)
        self.assertIn("muscle_rate_pct", keys)


class FakeSleep:
    def __init__(self, date, asleep_min=430, deep_min=None, light_min=None, rem_min=None, awake_min=None):
        self.date = date
        self.asleep_min = asleep_min
        self.deep_min = deep_min
        self.light_min = light_min
        self.rem_min = rem_min
        self.awake_min = awake_min
        self.avg_hr_bpm = None


class FakeHeartRate:
    def __init__(self, date, resting_bpm=None):
        self.date = date
        self.resting_bpm = resting_bpm
        self.avg_bpm = None
        self.max_bpm = None
        self.min_bpm = None


class RecordingClient:
    def __init__(self, weight=None, sleep=None, heart=None):
        self.calls = {}
        self._weight = weight or FakeResult([], [])
        self._sleep = sleep or FakeResult([], [])
        self._heart = heart or FakeResult([], [])

    def weight(self, start, end):
        self.calls["weight"] = (start, end)
        return self._weight

    def sleep(self, start, end):
        self.calls["sleep"] = (start, end)
        return self._sleep

    def heart_rate_daily(self, start, end):
        self.calls["heart_rate_daily"] = (start, end)
        return self._heart


def collect_with(client, days=0, cursors=None, today=None):
    original_client, original_today = bridge._client, bridge.shanghai_today
    bridge._client = lambda: client
    if today is not None:
        bridge.shanghai_today = lambda: today
    try:
        return bridge.collect(days, cursors)
    finally:
        bridge._client, bridge.shanghai_today = original_client, original_today


class IncrementalWindow(unittest.TestCase):
    TODAY = date(2026, 12, 11)

    def test_first_run_imports_ninety_days(self):
        start, end = bridge.resolve_range(None, None, "xiaomi_scale", self.TODAY)
        self.assertEqual((start, end), (date(2026, 9, 13), self.TODAY))

    def test_resume_starts_three_days_before_the_last_success(self):
        start, end = bridge.resolve_range(None, "2026-12-11", "xiaomi_scale", self.TODAY)
        self.assertEqual((start, end), (date(2026, 12, 8), self.TODAY))

    def test_a_cursor_in_the_future_never_runs_past_today(self):
        start, end = bridge.resolve_range(None, "2026-12-20", "xiaomi_scale", self.TODAY)
        self.assertEqual((start, end), (self.TODAY, self.TODAY))

    def test_an_explicit_range_wins_over_the_cursor(self):
        start, end = bridge.resolve_range(7, "2026-01-01", "xiaomi_scale", self.TODAY)
        self.assertEqual((start, end), (date(2026, 12, 5), self.TODAY))

    def test_the_local_state_file_is_the_fallback_per_source(self):
        original = bridge.read_state
        bridge.read_state = lambda: {
            "last_success_date": "2026-12-01",
            "last_success_date:xiaomi_band": "2026-12-10",
        }
        try:
            scale = bridge.resolve_range(None, None, "xiaomi_scale", self.TODAY)
            band = bridge.resolve_range(None, None, "xiaomi_band", self.TODAY)
        finally:
            bridge.read_state = original
        self.assertEqual(scale[0], date(2026, 11, 28), "the legacy key still drives an unmapped source")
        self.assertEqual(band[0], date(2026, 12, 7), "a per-source key wins over the legacy one")

    def test_each_source_reads_its_own_window(self):
        client = RecordingClient()
        data = collect_with(client, 0, {"xiaomi_scale": "2026-12-11", "xiaomi_band": "2026-12-01"},
                            today=self.TODAY)
        self.assertEqual(client.calls["weight"], ("2026-12-08", "2026-12-11"))
        self.assertEqual(client.calls["sleep"], ("2026-11-28", "2026-12-11"))
        self.assertEqual(client.calls["heart_rate_daily"], ("2026-11-28", "2026-12-11"))
        self.assertEqual(data["ranges"]["xiaomi_scale"], ["2026-12-08", "2026-12-11"])
        self.assertEqual(data["ranges"]["xiaomi_band"], ["2026-11-28", "2026-12-11"])

    def test_a_first_run_reads_ninety_days_for_every_source(self):
        client = RecordingClient()
        original = bridge.read_state
        bridge.read_state = lambda: {}
        try:
            collect_with(client, 0, None, today=self.TODAY)
        finally:
            bridge.read_state = original
        self.assertEqual(client.calls["weight"], ("2026-09-13", "2026-12-11"))
        self.assertEqual(client.calls["sleep"], ("2026-09-13", "2026-12-11"))


class MeasuredAndDerived(unittest.TestCase):
    def test_a_source_zero_means_not_measured(self):
        raw = [{"time": 100, "weight": 70.0, "bmi": 21.0, "body_fat_rate": 0,
                "bone_mass": 0, "muscle_mass": 54.0, "skeletal_muscle_mass": 30.0}]
        client = RecordingClient(weight=FakeResult([FakeRecord(100)], raw))
        row = collect_with(client, 7)["body"][0]
        self.assertEqual(row["weight_kg"], 70.0)
        self.assertEqual(row["muscle_mass_kg"], 54.0)
        self.assertIsNone(row["body_fat_pct"], "a zero the source sends for 'not measured' must stay unknown")
        self.assertIsNone(row["bone_mass_kg"])

    def test_provenance_is_passed_through_only_when_the_payload_carries_it(self):
        raw = [{"time": 100, "weight": 70.0, "source_record_id": "rec-1", "deviceId": "scale-abc"}]
        client = RecordingClient(weight=FakeResult([FakeRecord(100)], raw))
        row = collect_with(client, 7)["body"][0]
        self.assertEqual(row["source_record_id"], "rec-1")
        self.assertEqual(row["device"], "scale-abc")
        self.assertEqual(row["device_id"], "scale-abc")

        plain = RecordingClient(weight=FakeResult([FakeRecord(200, weight_kg=70.0)], []))
        other = collect_with(plain, 7)["body"][0]
        self.assertIsNone(other.get("source_record_id"))
        self.assertIsNone(other.get("device_id"))

    def test_the_payload_keeps_the_recorded_offset_zone_and_units(self):
        measured_at = int(datetime(2026, 12, 11, 0, 30, tzinfo=timezone(timedelta(hours=8))).timestamp())
        data = {
            "body": [{"measured_at": measured_at, "source": "xiaomi_scale",
                      "raw": {"time": measured_at, "weight": 68.6},
                      "weight_kg": 68.6, "bmi": 22.4, "body_fat_pct": 18.3,
                      "source_record_id": "rec-1", "device": "scale-abc", "device_id": "scale-abc"}],
            "daily": [{"summary_date": "2026-12-10", "source": "xiaomi_band", "sleep_minutes": 430}],
        }
        body, daily = bridge.build_ingest_payload(data)
        self.assertEqual(body[0]["measured_at"], "2026-12-11T00:30:00+08:00")
        self.assertEqual(body[0]["time_precision"], "exact")
        self.assertEqual(body[0]["source"], "xiaomi_scale")
        self.assertEqual(body[0]["device_id"], "scale-abc")
        self.assertEqual(body[0]["recorded_timezone"], "Asia/Shanghai")
        self.assertEqual(body[0]["units"], {"weight_kg": "kg", "bmi": "kg/m2", "body_fat_pct": "%"})
        self.assertNotIn("fat_mass_kg", body[0])
        # A daily value the source did not provide stays unknown; it is never a zero.
        self.assertIsNone(daily[0]["sleep_deep_minutes"])
        self.assertIsNone(daily[0]["resting_hr_bpm"])
        self.assertEqual(daily[0]["sleep_minutes"], 430)

        provenance = bridge.build_provenance_rows(data)
        self.assertEqual(provenance[0]["kind"], "body")
        self.assertEqual(provenance[0]["row_key"], "2026-12-11T00:30:00+08:00")
        self.assertEqual(provenance[0]["raw"], {"time": measured_at, "weight": 68.6})
        self.assertEqual(provenance[1]["kind"], "daily")
        self.assertEqual(provenance[1]["row_key"], "2026-12-10")

    def test_an_unmeasured_field_can_never_enter_a_measured_row(self):
        with self.assertRaises(ValueError):
            bridge._assert_measured_payload({"weight_kg": 70, "fat_mass_kg": 12.5}, bridge.MEASURED_INGEST_KEYS)
        with self.assertRaises(ValueError):
            bridge.build_ingest_payload({"body": [{"measured_at": 1, "weight_kg": 70, "source": "manual"}]})

    def test_only_the_two_device_sources_may_be_written(self):
        self.assertEqual(bridge.device_source("xiaomi_scale"), "xiaomi_scale")
        self.assertEqual(bridge.device_source("xiaomi_band"), "xiaomi_band")
        for refused in ("manual", "other_vendor", "", None):
            with self.assertRaises(ValueError):
                bridge.device_source(refused)

    def test_nothing_is_derived(self):
        self.assertEqual(bridge.derive_body_values(), [])

    def test_a_repeated_read_produces_the_same_payload(self):
        raw = [{"time": 100, "weight": 70.0, "body_fat_rate": 18.0}]
        client = RecordingClient(weight=FakeResult([FakeRecord(100)], raw))
        first = collect_with(client, 7)
        second = collect_with(client, 7)
        self.assertEqual(json.dumps(first, sort_keys=True), json.dumps(second, sort_keys=True))
        self.assertEqual(bridge.build_ingest_payload(first), bridge.build_ingest_payload(second))

    def test_daily_rows_merge_sleep_and_resting_heart_rate_without_inventing_zeros(self):
        client = RecordingClient(
            sleep=FakeResult([FakeSleep("2026-12-10", asleep_min=430, light_min=300)], []),
            heart=FakeResult([FakeHeartRate("2026-12-10", resting_bpm=57)], []),
        )
        daily = collect_with(client, 7)["daily"]
        self.assertEqual(len(daily), 1)
        self.assertEqual(daily[0]["summary_date"], "2026-12-10")
        self.assertEqual(daily[0]["source"], "xiaomi_band")
        self.assertEqual(daily[0]["sleep_minutes"], 430)
        self.assertEqual(daily[0]["sleep_light_minutes"], 300)
        self.assertEqual(daily[0]["resting_hr_bpm"], 57)
        self.assertIsNone(daily[0]["sleep_deep_minutes"])
        self.assertIsNone(daily[0]["sleep_rem_minutes"])
        self.assertIsNone(daily[0]["sleep_awake_minutes"])


if __name__ == "__main__":
    unittest.main()
