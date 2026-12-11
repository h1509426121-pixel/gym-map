// The one output contract shared by the Edge Function and scripts/xiaomi_sync_bridge.py:
// the same idempotency key (owner + measured_at / owner + summary_date), the same
// watermark rule (90 days on a first run, then the last confirmed success minus a
// 3-day overlap) and the same provenance fields. Nothing is derived here: a value
// the source did not provide stays null, and a source zero that means "not
// measured" is null too, never a fabricated zero.

import { addDays, asInt, offsetMinutesAt, type WeightRecord, type SleepRecord, type HeartRateDailyRecord } from './mifit.ts';

/** Raw Xiaomi field -> neutral field. The three muscle figures stay distinct. */
export const BODY_FIELDS: Record<string, string> = {
  weight: 'weight_kg',
  bmi: 'bmi',
  body_fat_rate: 'body_fat_pct',
  skeletal_muscle_mass: 'skeletal_muscle_mass_kg',
  muscle_mass: 'muscle_mass_kg',
  muscle_rate: 'muscle_rate_pct',
  bone_mass: 'bone_mass_kg',
  visceral_fat: 'visceral_fat_level',
  whr: 'whr',
  body_score: 'body_score',
  basal_metabolism: 'basal_metabolism_kcal',
};

export const MEASURED_BODY_FIELDS: string[] = Object.values(BODY_FIELDS);
export const DEVICE_SOURCES = ['xiaomi_scale', 'xiaomi_band'] as const;
export type DeviceSource = typeof DEVICE_SOURCES[number];
export const FIRST_RUN_DAYS = 90;
export const OVERLAP_DAYS = 3;
export const DEFAULT_TIME_ZONE = 'Asia/Shanghai';

export const UNITS: Record<string, string> = {
  weight_kg: 'kg',
  bmi: 'kg/m2',
  body_fat_pct: '%',
  muscle_rate_pct: '%',
  muscle_mass_kg: 'kg',
  skeletal_muscle_mass_kg: 'kg',
  bone_mass_kg: 'kg',
  visceral_fat_level: 'level',
  basal_metabolism_kcal: 'kcal',
  body_score: 'score',
  whr: 'ratio',
  sleep_minutes: 'min',
  sleep_deep_minutes: 'min',
  sleep_light_minutes: 'min',
  sleep_rem_minutes: 'min',
  sleep_awake_minutes: 'min',
  resting_hr_bpm: 'bpm',
};

const MEASURED_INGEST_KEYS = new Set<string>([
  'measured_at',
  'time_precision',
  'source',
  'source_record_id',
  'device',
  'device_id',
  'recorded_timezone',
  'units',
  ...MEASURED_BODY_FIELDS,
]);

const DAILY_INGEST_KEYS = new Set<string>([
  'summary_date',
  'source',
  'sleep_minutes',
  'sleep_deep_minutes',
  'sleep_light_minutes',
  'sleep_rem_minutes',
  'sleep_awake_minutes',
  'resting_hr_bpm',
]);

export type BodyRow = {
  measured_at: number;
  source: DeviceSource;
  source_record_id: string | null;
  device: string | null;
  device_id: string | null;
  raw: Record<string, unknown> | null;
  weight_kg: number | null;
  bmi: number | null;
  body_fat_pct: number | null;
  muscle_rate_pct: number | null;
  muscle_mass_kg: number | null;
  skeletal_muscle_mass_kg: number | null;
  bone_mass_kg: number | null;
  visceral_fat_level: number | null;
  basal_metabolism_kcal: number | null;
  body_score: number | null;
  whr: number | null;
};

export type DailyRow = {
  summary_date: string;
  source: DeviceSource;
  sleep_minutes: number | null;
  sleep_deep_minutes: number | null;
  sleep_light_minutes: number | null;
  sleep_rem_minutes: number | null;
  sleep_awake_minutes: number | null;
  resting_hr_bpm: number | null;
};

export type DerivedRow = {
  measured_at: string;
  metric: string;
  value: number;
  unit: string;
  basis: string;
  inputs: Record<string, unknown>;
  source: DeviceSource;
};

function numberOf(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string' && /^-?\d+(\.\d+)?$/.test(value.trim())) return Number.parseFloat(value.trim());
  return null;
}

/**
 * A figure the source reported, or null when it did not report one. This source
 * sends 0 for "not measured", so 0, a negative value and a non-number are all
 * unknown; only an explicitly positive figure is kept.
 */
export function positiveOrNull(value: unknown): number | null {
  const number = numberOf(value);
  return number !== null && number > 0 ? number : null;
}

function firstText(raw: Record<string, unknown>, keys: string[]): string | null {
  for (const key of keys) {
    const value = raw[key];
    if (typeof value === 'string' && value.trim() !== '') return value.trim();
    if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  }
  return null;
}

/** Only the two authorised device sources may be written; 'manual' is refused. */
export function assertDeviceSource(source: unknown): DeviceSource {
  if (typeof source !== 'string' || !(DEVICE_SOURCES as readonly string[]).includes(source)) {
    throw new Error(`Refusing to write a row whose source is not an authorised device source: ${String(source)}`);
  }
  return source as DeviceSource;
}

/** The calendar date of `now` in `timeZone`, as YYYY-MM-DD. */
export function todayIn(timeZone: string, now: Date = new Date()): string {
  const formatter = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' });
  return formatter.format(now);
}

/**
 * First run imports 90 days; later runs resume from the last confirmed success
 * with a 3-day overlap, so a long shutdown is caught up automatically.
 */
export function resolveRange(days: number | null, cursor: string | null, today: string): { from: string; to: string } {
  if (days !== null && days > 0) return { from: addDays(today, -(days - 1)), to: today };
  if (cursor !== null && /^\d{4}-\d{2}-\d{2}$/.test(cursor)) {
    const resume = addDays(cursor, -OVERLAP_DAYS);
    return { from: resume < today ? resume : today, to: today };
  }
  return { from: addDays(today, -(FIRST_RUN_DAYS - 1)), to: today };
}

/** ISO-8601 with the recorded offset, so the stored instant keeps its own zone. */
export function toOffsetIso(epochS: number, offsetMinutes: number): string {
  const shifted = new Date(epochS * 1000 + offsetMinutes * 60000).toISOString();
  const absolute = Math.abs(offsetMinutes);
  const sign = offsetMinutes >= 0 ? '+' : '-';
  const hours = String(Math.floor(absolute / 60)).padStart(2, '0');
  const minutes = String(absolute % 60).padStart(2, '0');
  return `${shifted.slice(0, 19)}${sign}${hours}:${minutes}`;
}

/**
 * One row per weighing, keyed by its own measurement time. The raw composition
 * row is matched by that same time; a row without a match keeps the weight and
 * BMI of the base record and leaves only the composition unknown.
 */
export function normalizeBodyRows(
  records: WeightRecord[],
  rawRows: Record<string, unknown>[],
): BodyRow[] {
  const rawByTime = new Map<number, Record<string, unknown>>();
  for (const raw of rawRows) {
    const stamp = asInt(raw?.['time']);
    if (stamp !== null) rawByTime.set(stamp, raw);
  }

  const rows: BodyRow[] = [];
  for (const record of records) {
    const measuredAt = asInt(record?.epoch_s);
    if (measuredAt === null) continue;
    const raw = rawByTime.get(measuredAt) ?? null;
    const row: BodyRow = {
      measured_at: measuredAt,
      source: 'xiaomi_scale',
      source_record_id: null,
      device: null,
      device_id: null,
      raw,
      weight_kg: null,
      bmi: null,
      body_fat_pct: null,
      muscle_rate_pct: null,
      muscle_mass_kg: null,
      skeletal_muscle_mass_kg: null,
      bone_mass_kg: null,
      visceral_fat_level: null,
      basal_metabolism_kcal: null,
      body_score: null,
      whr: null,
    };
    const fields = row as unknown as Record<string, number | null>;
    if (raw === null) {
      row.weight_kg = positiveOrNull(record.weight_kg);
      row.bmi = positiveOrNull(record.bmi);
    } else {
      for (const [sourceKey, targetKey] of Object.entries(BODY_FIELDS)) {
        fields[targetKey] = positiveOrNull(raw[sourceKey]);
      }
      // Provenance is passed through only when the payload carries it.
      row.source_record_id = firstText(raw, ['source_record_id', 'record_id', 'id']);
      row.device = firstText(raw, ['device_id', 'deviceId', 'device', 'mac']);
      row.device_id = firstText(raw, ['device_id', 'deviceId']);
    }
    // weight_kg is NOT NULL and must be > 0 in production; drop unusable rows.
    if (row.weight_kg === null) continue;
    rows.push(row);
  }
  return rows;
}

function minutesOf(value: unknown): number | null {
  const number = numberOf(value);
  return number === null ? null : Math.trunc(number);
}

/** One daily row per China-region date, merging sleep and resting heart rate. */
export function normalizeDailyRows(
  sleep: SleepRecord[],
  heartRate: HeartRateDailyRecord[],
): DailyRow[] {
  const daily = new Map<string, DailyRow>();
  const blank = (date: string): DailyRow => ({
    summary_date: date,
    source: 'xiaomi_band',
    sleep_minutes: null,
    sleep_deep_minutes: null,
    sleep_light_minutes: null,
    sleep_rem_minutes: null,
    sleep_awake_minutes: null,
    resting_hr_bpm: null,
  });

  for (const row of sleep) {
    const date = typeof row?.date === 'string' && row.date ? row.date : null;
    if (date === null) continue;
    daily.set(date, {
      ...blank(date),
      sleep_minutes: minutesOf(row.asleep_min),
      sleep_deep_minutes: minutesOf(row.deep_min),
      sleep_light_minutes: minutesOf(row.light_min),
      sleep_rem_minutes: minutesOf(row.rem_min),
      sleep_awake_minutes: minutesOf(row.awake_min),
    });
  }
  for (const row of heartRate) {
    const date = typeof row?.date === 'string' && row.date ? row.date : null;
    if (date === null) continue;
    const target = daily.get(date) ?? blank(date);
    target.resting_hr_bpm = minutesOf(row.resting_bpm);
    daily.set(date, target);
  }
  return [...daily.keys()].sort().map((key) => daily.get(key) as DailyRow);
}

function unitsOf(values: Record<string, unknown>): Record<string, string> {
  const units: Record<string, string> = {};
  for (const [key, value] of Object.entries(values)) {
    if (value !== null && value !== undefined && key in UNITS) units[key] = UNITS[key];
  }
  return units;
}

export function assertMeasuredPayload(payload: Record<string, unknown>, allowed: Set<string>): void {
  for (const key of Object.keys(payload)) {
    if (!allowed.has(key)) throw new Error(`Refusing to write an unmeasured field into a measured row: ${key}`);
  }
}

export const MEASURED_KEYS = MEASURED_INGEST_KEYS;
export const DAILY_KEYS = DAILY_INGEST_KEYS;

/** The body payload of easy_v2_health_ingest. Only measured fields and provenance. */
export function toIngestBody(rows: BodyRow[], timeZone: string): Record<string, unknown>[] {
  return rows.map((row) => {
    const source = assertDeviceSource(row.source);
    const measured: Record<string, unknown> = {};
    for (const field of MEASURED_BODY_FIELDS) measured[field] = (row as unknown as Record<string, unknown>)[field];
    const payload: Record<string, unknown> = {
      measured_at: toOffsetIso(row.measured_at, offsetMinutesAt(row.measured_at * 1000, timeZone)),
      time_precision: 'exact',
      source,
      source_record_id: row.source_record_id,
      device: row.device,
      device_id: row.device_id,
      recorded_timezone: timeZone,
      units: unitsOf(measured),
      ...measured,
    };
    assertMeasuredPayload(payload, MEASURED_INGEST_KEYS);
    return payload;
  });
}

/** The daily payload of easy_v2_health_ingest. */
export function toIngestDaily(rows: DailyRow[]): Record<string, unknown>[] {
  return rows.map((row) => {
    const payload: Record<string, unknown> = {
      summary_date: row.summary_date,
      source: assertDeviceSource(row.source),
      sleep_minutes: row.sleep_minutes,
      sleep_deep_minutes: row.sleep_deep_minutes,
      sleep_light_minutes: row.sleep_light_minutes,
      sleep_rem_minutes: row.sleep_rem_minutes,
      sleep_awake_minutes: row.sleep_awake_minutes,
      resting_hr_bpm: row.resting_hr_bpm,
    };
    assertMeasuredPayload(payload, DAILY_INGEST_KEYS);
    return payload;
  });
}

/** What the existing health tables cannot hold: device id, recorded zone, units, the untouched source row. */
export function toProvenanceRows(
  body: BodyRow[],
  daily: DailyRow[],
  timeZone: string,
): Record<string, unknown>[] {
  const rows: Record<string, unknown>[] = body.map((row) => {
    const measured: Record<string, unknown> = {};
    for (const field of MEASURED_BODY_FIELDS) measured[field] = (row as unknown as Record<string, unknown>)[field];
    return {
      kind: 'body',
      row_key: toOffsetIso(row.measured_at, offsetMinutesAt(row.measured_at * 1000, timeZone)),
      source: assertDeviceSource(row.source),
      source_record_id: row.source_record_id,
      device: row.device,
      device_id: row.device_id,
      recorded_timezone: timeZone,
      units: unitsOf(measured),
      raw: row.raw,
    };
  });
  for (const row of daily) {
    const measured: Record<string, unknown> = {
      sleep_minutes: row.sleep_minutes,
      sleep_deep_minutes: row.sleep_deep_minutes,
      sleep_light_minutes: row.sleep_light_minutes,
      sleep_rem_minutes: row.sleep_rem_minutes,
      sleep_awake_minutes: row.sleep_awake_minutes,
      resting_hr_bpm: row.resting_hr_bpm,
    };
    rows.push({
      kind: 'daily',
      row_key: row.summary_date,
      source: assertDeviceSource(row.source),
      source_record_id: null,
      device: null,
      device_id: null,
      recorded_timezone: timeZone,
      units: unitsOf(measured),
      raw: null,
    });
  }
  return rows;
}

/**
 * Derived values are stored apart from measured ones and never in a measured
 * field. Nothing is derived today: the source's own figures are the record, and
 * a computed figure would be a second, weaker claim about the same measurement.
 */
export function deriveBodyValues(): DerivedRow[] {
  return [];
}
