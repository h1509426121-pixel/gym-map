// Easy Pro — Xiaomi health incremental sync on Supabase Cron + Edge Function.
//
// Deploy with:  supabase functions deploy xiaomi-health-sync --no-verify-jwt
// (the caller is pg_cron through pg_net, authenticated by the shared secret in
// the x-easy-sync-secret header, which is stored in Supabase Vault and never in
// this repository).
//
// For every configured collector identity the function reads the owner's stored
// Xiaomi credential reference from the database, syncs each authorised device
// binding incrementally (90 days on a first run, then the last confirmed
// success minus a 3-day overlap), writes through the existing health ingest
// contract and advances the watermark only after the database confirms the
// write. No credential, token or health value is ever logged or returned.

import { callJson, connect, type SslMode } from './db.ts';
import {
  MiApiError,
  MiAuthError,
  MiTransport,
  addDays,
  fetchHeartRateDaily,
  fetchSleep,
  fetchWeight,
  sessionIsValid,
  zonedMidnight,
  type MiSession,
} from './mifit.ts';
import {
  DEFAULT_TIME_ZONE,
  assertDeviceSource,
  deriveBodyValues,
  normalizeBodyRows,
  normalizeDailyRows,
  resolveRange,
  toIngestBody,
  toIngestDaily,
  toProvenanceRows,
  todayIn,
  type BodyRow,
  type DailyRow,
  type DeviceSource,
} from './normalize.ts';

type RunSummary = {
  source: string | null;
  status: string;
  from?: string;
  to?: string;
  body_rows?: number;
  daily_rows?: number;
  skipped?: number;
  conflicts?: number;
  notes?: number;
  reason?: string;
};

function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function timingSafeEqual(a: string, b: string): boolean {
  const left = new TextEncoder().encode(a);
  const right = new TextEncoder().encode(b);
  let difference = left.length ^ right.length;
  const length = Math.max(left.length, right.length);
  for (let index = 0; index < length; index++) {
    difference |= (left[index] ?? 0) ^ (right[index] ?? 0);
  }
  return difference === 0;
}

function loadDsns(): string[] {
  const list = Deno.env.get('EASY_HEALTH_INGEST_DSNS');
  if (list) {
    const parsed: unknown = JSON.parse(list);
    if (Array.isArray(parsed)) return parsed.filter((value): value is string => typeof value === 'string' && value !== '');
  }
  const single = Deno.env.get('EASY_HEALTH_INGEST_DSN');
  return single ? [single] : [];
}

function errorCode(error: unknown): string {
  if (error instanceof MiAuthError) return 'XIAOMI_AUTH';
  if (error instanceof MiApiError) return 'XIAOMI_API';
  if (error instanceof Error && error.message.startsWith('Refusing')) return error.message;
  if (error instanceof Error && /^[A-Z_]+$/.test(error.message)) return error.message;
  const code = (error as { code?: unknown } | null)?.code;
  if (typeof code === 'string' && code !== '') return `DB_${code}`;
  return 'UNKNOWN';
}

async function collect(
  transport: MiTransport,
  source: DeviceSource,
  range: { from: string; to: string },
  timeZone: string,
): Promise<{ body: BodyRow[]; daily: DailyRow[]; notes: string[] }> {
  // The window is the first second of `from` through the last second of `to`,
  // both in the account's own zone.
  const startS = zonedMidnight(range.from, timeZone);
  const endS = zonedMidnight(addDays(range.to, 1), timeZone) - 1;
  const notes: string[] = [];
  if (source === 'xiaomi_scale') {
    const weight = await fetchWeight(transport, startS, endS);
    notes.push(...weight.notes);
    return { body: normalizeBodyRows(weight.records, weight.raw), daily: [], notes };
  }
  const sleep = await fetchSleep(transport, startS, endS, timeZone);
  const heartRate = await fetchHeartRateDaily(transport, startS, endS, timeZone);
  notes.push(...sleep.notes, ...heartRate.notes);
  return { body: [], daily: normalizeDailyRows(sleep.records, heartRate.records), notes };
}

async function syncAccount(dsn: string, delayMs: number, ssl: SslMode): Promise<RunSummary[]> {
  const sql = connect(dsn, ssl);
  const runs: RunSummary[] = [];
  try {
    const state = await callJson(sql, 'public.easy_v2_health_sync_state');
    if (state['credential_enabled'] !== true) {
      return [{ source: null, status: 'skipped', reason: 'CREDENTIAL_DISABLED' }];
    }
    const timeZone = typeof state['time_zone'] === 'string' && state['time_zone'] !== ''
      ? state['time_zone']
      : DEFAULT_TIME_ZONE;
    const session = await callJson(sql, 'public.easy_v2_health_sync_credential_read') as unknown as MiSession;
    if (!sessionIsValid(session)) throw new Error('CREDENTIAL_INVALID');

    const transport = new MiTransport(session, {
      delayMs,
      onRenew: async (renewed) => {
        // A rotated passToken must be persisted, or the next run could not renew.
        await callJson(sql, 'public.easy_v2_health_sync_credential_write', [JSON.stringify(renewed)]);
      },
    });

    const today = todayIn(timeZone);
    const devices = Array.isArray(state['devices']) ? state['devices'] as { source?: unknown; enabled?: unknown }[] : [];
    const cursors = (typeof state['cursors'] === 'object' && state['cursors'] !== null)
      ? state['cursors'] as Record<string, { last_success_date?: unknown }>
      : {};

    for (const device of devices) {
      if (device.enabled !== true) continue;
      const source = assertDeviceSource(device.source);
      const cursor = cursors[source]?.last_success_date;
      const range = resolveRange(null, typeof cursor === 'string' ? cursor : null, today);
      const runId = crypto.randomUUID();

      const { body, daily, notes } = await collect(transport, source, range, timeZone);
      const ingest = await callJson(sql, 'public.easy_v2_health_ingest', [
        JSON.stringify(toIngestBody(body, timeZone)),
        JSON.stringify(toIngestDaily(daily)),
        runId,
      ]);
      if (ingest['ok'] !== true) throw new Error('INGEST_NOT_CONFIRMED');

      await callJson(sql, 'public.easy_v2_health_provenance_upsert', [
        JSON.stringify(toProvenanceRows(body, daily, timeZone)),
      ]);
      const derived = deriveBodyValues();
      if (derived.length > 0) {
        await callJson(sql, 'public.easy_v2_health_derived_upsert', [JSON.stringify(derived)]);
      }
      // Only a fully confirmed run advances the cursor; a partial run keeps the
      // range for the next attempt.
      const status = String(ingest['status']);
      await callJson(sql, 'public.easy_v2_health_sync_cursor_advance', [source, range.to, runId, status]);

      const summary: RunSummary = {
        source,
        status,
        from: range.from,
        to: range.to,
        body_rows: Number(ingest['body_rows'] ?? 0),
        daily_rows: Number(ingest['daily_rows'] ?? 0),
        skipped: Number(ingest['skipped'] ?? 0),
        conflicts: Number(ingest['conflicts'] ?? 0),
        notes: notes.length,
      };
      runs.push(summary);
      console.log(`xiaomi-health-sync ${JSON.stringify(summary)}`);
    }
  } finally {
    await sql.end({ timeout: 5 });
  }
  return runs;
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method !== 'POST') return json({ ok: false, error: 'METHOD_NOT_ALLOWED' }, 405);
  const expected = Deno.env.get('EASY_HEALTH_SYNC_SECRET') ?? '';
  const provided = req.headers.get('x-easy-sync-secret') ?? '';
  if (expected === '' || !timingSafeEqual(provided, expected)) return json({ ok: false, error: 'UNAUTHORIZED' }, 401);

  let dsns: string[];
  try {
    dsns = loadDsns();
  } catch {
    return json({ ok: false, error: 'NOT_CONFIGURED' }, 500);
  }
  if (dsns.length === 0) return json({ ok: false, error: 'NOT_CONFIGURED' }, 500);

  const delayMs = Number(Deno.env.get('EASY_XIAOMI_DELAY_MS') ?? '1000');
  const ssl = (Deno.env.get('EASY_HEALTH_INGEST_SSL') ?? 'require') as SslMode;

  const runs: RunSummary[] = [];
  let failed = false;
  for (const dsn of dsns) {
    try {
      runs.push(...await syncAccount(dsn, Number.isFinite(delayMs) ? delayMs : 1000, ssl));
    } catch (error) {
      failed = true;
      const code = errorCode(error);
      runs.push({ source: null, status: 'error', reason: code });
      console.log(`xiaomi-health-sync error ${code}`);
    }
  }
  return json({ ok: !failed, runs }, failed ? 500 : 200);
});
