import sys
import unittest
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

    def test_verified_record_values_are_not_overwritten_by_raw(self):
        raw = [{"time": 100, "weight": 70.0, "bmi": 21.0, "body_fat_rate": 18.0}]
        records = [FakeRecord(100, weight_kg=70.4, bmi=21.3)]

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

        row = data["body"][0]
        self.assertEqual(row["weight_kg"], 70.4)
        self.assertEqual(row["bmi"], 21.3)
        self.assertEqual(row["body_fat_pct"], 18.0)

    def test_muscle_fields_stay_distinct(self):
        keys = set(bridge.BODY_FIELDS.values())
        self.assertIn("skeletal_muscle_mass_kg", keys)
        self.assertIn("muscle_mass_kg", keys)
        self.assertIn("muscle_rate_pct", keys)


if __name__ == "__main__":
    unittest.main()
