// Mi Fitness cloud reads, ported from the `mifit` Python SDK 0.4.0 (MIT,
// github.com/Jenwein/mifit): transport.py, auth/renew.py, auth/qr.py and the
// weight / sleep / heart_rate_daily domains. Only the reads the health tables
// already store are implemented; nothing is derived, converted or invented.
//
// Sleep stage timelines (a second raw read in the SDK) are not fetched: the
// health tables store the day's totals only.

import { b64encode, decryptResponsePayload, encryptQueryParams, generateNonce, signaturePathOf } from './crypto.ts';

export const BASE_HOST = 'https://hlth.io.mi.com/';
export const BASE_PATH = 'app/v1/';
export const SID = 'miothealth';
export const ACCOUNT_DOMAIN = 'https://account.xiaomi.com';
export const RENEW_URL = ACCOUNT_DOMAIN + '/pass/serviceLogin';
export const RAW_ENDPOINT = 'data/get_fitness_data_by_time';
export const AGGREGATED_ENDPOINT = 'data/get_aggregated_fitness_data_by_time';
const SAFE_PREFIX = '&&&START&&&';
const START_MARGIN_S = 86400;
const DEFAULT_TIMEOUT_MS = 30_000;
const DEFAULT_MAX_RENEWALS = 3;
const JITTER_FRACTION = 0.5;
const KNOWN_REGIONS = new Set(['cn', 'sg', 'us', 'de', 'ru', 'i2']);

export type MiSession = {
  user_id: string;
  c_user_id: string;
  service_token: string;
  ssecurity: string;
  region: string;
  created_at: string;
  extra_cookies?: Record<string, string>;
  pass_token?: string;
  device_id?: string;
  renewed_at?: string | null;
};

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export class MiAuthError extends Error {}
export class MiRenewalError extends MiAuthError {
  code: number | null;
  constructor(message: string, code: number | null = null) {
    super(message);
    this.code = code;
  }
}
export class MiApiError extends Error {
  code: number | null;
  constructor(message: string, code: number | null = null) {
    super(message);
    this.code = code;
  }
}
export class MiNotificationRequiredError extends Error {
  url: string;
  constructor(url: string) {
    super('Xiaomi requires a security confirmation before this renewal can finish.');
    this.url = url;
  }
}

export type PagedResult = { items: Record<string, unknown>[]; truncated: boolean; stalled: boolean };

export function regionalize(url: string, region: string): string {
  if (region === 'cn') return url;
  return url.replace('://', `://${region}.`, 1);
}

export function sessionIsValid(session: MiSession): boolean {
  return Boolean(session?.service_token) && Boolean(session?.user_id);
}

export function sessionCanRenew(session: MiSession): boolean {
  return Boolean(session?.pass_token) && Boolean(session?.user_id);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function cookieHeader(cookies: Record<string, string>): string {
  return Object.entries(cookies).map(([name, value]) => `${name}=${value}`).join('; ');
}

function text(value: unknown): string {
  if (typeof value === 'boolean' || value === null || value === undefined) return '';
  if (typeof value === 'string' || typeof value === 'number') return String(value).trim();
  return '';
}

function toInt(value: unknown): number | null {
  if (typeof value === 'boolean' || value === null || value === undefined) return null;
  if (typeof value === 'number') return Number.isFinite(value) ? Math.trunc(value) : null;
  if (typeof value === 'string' && /^\s*-?\d+\s*$/.test(value)) return Number.parseInt(value.trim(), 10);
  return null;
}

function nonceText(value: unknown): string | null {
  const number = toInt(value);
  return number === null ? null : String(number);
}

function finiteNumber(raw: unknown): number | null {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return null;
  return raw;
}

/** A reported whole number (0 included), or null when absent or unusable. */
export function asInt(raw: unknown): number | null {
  const number = finiteNumber(raw);
  return number === null ? null : Math.trunc(number);
}

/** A reported figure; 0 means "not measured", like an absent or negative value. */
export function asPositiveInt(raw: unknown): number | null {
  const value = asInt(raw);
  return value !== null && value > 0 ? value : null;
}

export function asPositiveFloat(raw: unknown): number | null {
  const number = finiteNumber(raw);
  return number !== null && number > 0 ? number : null;
}

export type DecodedValue = { value: Record<string, unknown> | null; problem: 'unreadable' | 'not an object' | null };

/** Decode `row.value`, the JSON string the service nests in a data row. */
export function decodeValue(row: unknown): DecodedValue {
  if (typeof row !== 'object' || row === null) return { value: null, problem: 'unreadable' };
  const raw = (row as Record<string, unknown>)['value'];
  if (typeof raw !== 'string') return { value: null, problem: 'unreadable' };
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { value: null, problem: 'unreadable' };
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return { value: null, problem: 'not an object' };
  }
  return { value: parsed as Record<string, unknown>, problem: null };
}

function utcNowIso(): string {
  return new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
}

function responseCookies(response: Response): Record<string, string> {
  const headers = response.headers as Headers & { getSetCookie?: () => string[] };
  const raw = typeof headers.getSetCookie === 'function'
    ? headers.getSetCookie()
    : [headers.get('set-cookie') ?? ''].filter(Boolean);
  const cookies: Record<string, string> = {};
  for (const header of raw) {
    const pair = header.split(';', 1)[0] ?? '';
    const index = pair.indexOf('=');
    if (index <= 0) continue;
    const name = pair.slice(0, index).trim();
    if (name && !(name in cookies)) cookies[name] = pair.slice(index + 1).trim();
  }
  return cookies;
}

function extensionPragma(response: Response): Record<string, unknown> {
  const raw = response.headers.get('Extension-Pragma') ?? response.headers.get('extension-pragma');
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed) ? parsed as Record<string, unknown> : {};
  } catch {
    return {};
  }
}

async function loadJson(response: Response, what: string): Promise<Record<string, unknown>> {
  if (response.status < 200 || response.status >= 300) {
    throw new MiApiError(`${what} failed with HTTP ${response.status}.`);
  }
  let body = (await response.text()).trim();
  if (body.startsWith(SAFE_PREFIX)) body = body.slice(SAFE_PREFIX.length);
  let payload: unknown;
  try {
    payload = JSON.parse(body);
  } catch {
    throw new MiApiError(`${what} returned a body that is not valid JSON.`);
  }
  if (typeof payload !== 'object' || payload === null || Array.isArray(payload)) {
    throw new MiApiError(`${what} returned a JSON value that is not an object.`);
  }
  return payload as Record<string, unknown>;
}

function raiseForCode(payload: Record<string, unknown>, what: string): void {
  const code = toInt(payload['code']);
  if (code === null) throw new MiApiError(`${what} response has no numeric code.`);
  if (code !== 0) {
    const description = text(payload['desc']) || text(payload['description']);
    throw new MiApiError(`${what} was refused (code ${code})` + (description ? `: ${description}` : '.'), code);
  }
}

type LoginResult = {
  pass_token: string;
  c_user_id: string;
  ssecurity: string;
  nonce: string;
  location: string;
  user_id: string;
  region_hint: string | null;
};

/** Parse an account login response the way the app's processLoginContent does. */
async function parseLoginContent(response: Response, what: string, known: Record<string, string>): Promise<LoginResult> {
  const payload = await loadJson(response, what);
  raiseForCode(payload, what);

  if ((toInt(payload['securityStatus']) ?? 0) !== 0) {
    const notificationUrl = text(payload['notificationUrl']);
    if (!notificationUrl) throw new MiApiError(`${what} asked for a security confirmation without saying where.`);
    throw new MiNotificationRequiredError(notificationUrl.startsWith('http') ? notificationUrl : ACCOUNT_DOMAIN + notificationUrl);
  }

  const cookies = responseCookies(response);
  const identity = (name: string): string => text(payload[name]) || text(cookies[name]) || text(known[name]);
  const userId = identity('userId');
  const passToken = identity('passToken');
  const cUserId = identity('cUserId');
  const location = text(payload['location']);
  let ssecurity = text(payload['ssecurity']);
  let nonce = nonceText(payload['nonce']);
  if (!ssecurity || nonce === null) {
    const pragma = extensionPragma(response);
    ssecurity = ssecurity || text(pragma['ssecurity']);
    if (nonce === null) nonce = nonceText(pragma['nonce']);
  }

  const missing = [
    ['userId', Boolean(userId)],
    ['passToken', Boolean(passToken)],
    ['cUserId', Boolean(cUserId)],
    ['ssecurity', Boolean(ssecurity)],
    ['nonce', nonce !== null],
    ['location', Boolean(location)],
  ].filter(([, present]) => !present).map(([name]) => name as string);
  if (missing.length || nonce === null) {
    // Only field names go into the error: the values can be credentials.
    throw new MiApiError(`${what} result did not include: ${missing.join(', ')}.`);
  }

  const hintKeys = ['userRegion', 'user_region', 'region', 'countryCode', 'country'];
  const regionHint = hintKeys.map((key) => text(payload[key])).find((value) => value !== '') ?? null;
  return { pass_token: passToken, c_user_id: cUserId, ssecurity, nonce, location, user_id: userId, region_hint: regionHint };
}

async function clientSign(nonce: string, ssecurity: string): Promise<string> {
  const data = new TextEncoder().encode(`nonce=${nonce}&${ssecurity}`);
  return b64encode(new Uint8Array(await crypto.subtle.digest('SHA-1', data as BufferSource)));
}

function resolveRegion(hint: string | null): string {
  const value = (hint ?? '').trim().toLowerCase();
  return KNOWN_REGIONS.has(value) ? value : 'cn';
}

/** Trade a login result for a service token at the STS URL it names. */
async function exchangeSts(result: LoginResult, fetchImpl: FetchLike, deviceId: string): Promise<MiSession> {
  let target: URL;
  try {
    target = new URL(result.location);
  } catch {
    throw new MiApiError('The STS URL from the login result is not an https URL; refusing to call it.');
  }
  if (target.protocol !== 'https:' || !target.hostname) {
    throw new MiApiError('The STS URL from the login result is not an https URL; refusing to call it.');
  }
  target.searchParams.set('clientSign', await clientSign(result.nonce, result.ssecurity));
  target.searchParams.set('_userIdNeedEncrypt', 'true');
  // Redirects are not followed: the first response carries the token cookie.
  const response = await fetchImpl(target.toString(), {
    method: 'GET',
    redirect: 'manual',
    signal: AbortSignal.timeout(DEFAULT_TIMEOUT_MS),
  });
  if (response.status !== 200 && response.status !== 302) {
    throw new MiApiError(`STS request failed with HTTP ${response.status}.`);
  }
  const cookies = responseCookies(response);
  const sidTokenName = `${SID}_serviceToken`;
  const serviceToken = cookies[sidTokenName] || cookies['serviceToken'];
  if (!serviceToken) throw new MiApiError('STS response did not include a service token cookie.');
  const extraCookies: Record<string, string> = {};
  for (const [name, value] of Object.entries(cookies)) {
    if (name !== sidTokenName && name !== 'serviceToken') extraCookies[name] = value;
  }
  return {
    user_id: result.user_id,
    c_user_id: result.c_user_id,
    service_token: serviceToken,
    ssecurity: result.ssecurity,
    region: resolveRegion(result.region_hint),
    created_at: utcNowIso(),
    extra_cookies: extraCookies,
    pass_token: result.pass_token,
    device_id: deviceId,
  };
}

/** Trade the session's passToken for a new service token, without a QR scan. */
export async function renewSession(session: MiSession, fetchImpl: FetchLike): Promise<MiSession> {
  if (!sessionCanRenew(session)) {
    throw new MiRenewalError('This session has no passToken or user id to renew with.');
  }
  const target = new URL(RENEW_URL);
  target.searchParams.set('sid', SID);
  target.searchParams.set('_json', 'true');
  const cookies: Record<string, string> = { userId: session.user_id, passToken: session.pass_token as string };
  if (session.device_id) cookies['deviceId'] = session.device_id;
  const response = await fetchImpl(target.toString(), {
    method: 'GET',
    headers: { Cookie: cookieHeader(cookies) },
    redirect: 'manual',
    signal: AbortSignal.timeout(DEFAULT_TIMEOUT_MS),
  });
  let result: LoginResult;
  try {
    result = await parseLoginContent(response, 'serviceLogin', {
      userId: session.user_id,
      passToken: session.pass_token as string,
      cUserId: session.c_user_id,
    });
  } catch (error) {
    if (error instanceof MiNotificationRequiredError) {
      throw new MiRenewalError('Xiaomi asked for a security confirmation before it would renew the session.');
    }
    if (error instanceof MiApiError) {
      throw new MiRenewalError(
        error.code !== null ? `Xiaomi refused the stored passToken (code ${error.code}).` : error.message,
        error.code,
      );
    }
    throw error;
  }
  const renewed = await exchangeSts(result, fetchImpl, session.device_id ?? '');
  // The region, the login time and the device id stay those of the original login.
  return {
    ...renewed,
    region: session.region,
    created_at: session.created_at,
    pass_token: result.pass_token,
    renewed_at: utcNowIso(),
  };
}

export type TransportOptions = {
  fetchImpl?: FetchLike;
  delayMs?: number;
  timeoutMs?: number;
  maxRenewals?: number;
  onRenew?: (session: MiSession) => Promise<void>;
};

export class MiTransport {
  session: MiSession;
  fetchImpl: FetchLike;
  delayMs: number;
  timeoutMs: number;
  renewalsLeft: number;
  onRenew: ((session: MiSession) => Promise<void>) | null;

  constructor(session: MiSession, options: TransportOptions = {}) {
    this.session = session;
    this.fetchImpl = options.fetchImpl ?? ((input, init) => fetch(input, init));
    this.delayMs = options.delayMs ?? 1000;
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.renewalsLeft = options.maxRenewals ?? DEFAULT_MAX_RENEWALS;
    this.onRenew = options.onRenew ?? null;
  }

  private headers(): Record<string, string> {
    const cookies: Record<string, string> = {
      serviceToken: this.session.service_token,
      cUserId: this.session.c_user_id,
    };
    if (this.session.user_id) cookies['userId'] = this.session.user_id;
    const extra = this.session.extra_cookies ?? {};
    const locale = extra['locale'] ?? extra['uLocale'];
    if (locale) cookies['locale'] = locale;
    return { Cookie: cookieHeader(cookies), region_tag: this.session.region };
  }

  private async send(
    endpointPath: string,
    dataObj: Record<string, unknown> | null,
    signPath: string | null,
    basePath: string,
  ): Promise<{ response: Response; nonce: string }> {
    const baseUrl = BASE_HOST + basePath + endpointPath;
    const url = regionalize(baseUrl, this.session.region);
    const nonce = generateNonce();
    const plain = dataObj === null ? {} : { data: JSON.stringify(dataObj) };
    const params = await encryptQueryParams({
      method: 'GET',
      path: signaturePathOf(baseUrl),
      params: plain,
      nonce,
      ssecurity: this.session.ssecurity,
      signaturePath: signPath,
    });
    const target = new URL(url);
    for (const [key, value] of Object.entries(params)) target.searchParams.set(key, value);
    if (this.delayMs > 0) await sleep(this.delayMs + Math.random() * JITTER_FRACTION * this.delayMs);
    const response = await this.fetchImpl(target.toString(), {
      method: 'GET',
      headers: this.headers(),
      signal: AbortSignal.timeout(this.timeoutMs),
    });
    return { response, nonce };
  }

  async getJson(
    endpointPath: string,
    dataObj: Record<string, unknown> | null,
    options: { signPath?: string | null; basePath?: string } = {},
  ): Promise<Record<string, unknown>> {
    const basePath = options.basePath ?? BASE_PATH;
    const signPath = options.signPath ?? null;
    let { response, nonce } = await this.send(endpointPath, dataObj, signPath, basePath);

    if (response.status === 401 && this.onRenew !== null && this.renewalsLeft > 0) {
      this.renewalsLeft -= 1;
      const old = this.session;
      let renewed: MiSession;
      try {
        renewed = await renewSession(old, this.fetchImpl);
      } catch (error) {
        if (error instanceof MiRenewalError) {
          throw new MiRenewalError(`Request was rejected with HTTP 401 and the session could not be renewed: ${error.message}`, error.code);
        }
        throw error;
      }
      if (renewed.service_token === old.service_token) {
        this.renewalsLeft = 0;
        throw new MiAuthError('Request was rejected with HTTP 401 and renewing returned the same token.');
      }
      this.session = renewed;
      // The renewed session is persisted before the retry so a rotated passToken is never lost.
      await this.onRenew(renewed);
      ({ response, nonce } = await this.send(endpointPath, dataObj, signPath, basePath));
      if (response.status === 401) {
        this.renewalsLeft = 0;
        throw new MiAuthError('Request was rejected with HTTP 401 again right after the session was renewed.');
      }
    }

    if (response.status === 401) {
      throw new MiAuthError('Request was rejected with HTTP 401 (unauthorized). The session may have expired or been revoked.');
    }
    if (response.status < 200 || response.status >= 300) {
      throw new MiApiError(`Request failed with HTTP ${response.status}.`);
    }

    let payload: Record<string, unknown>;
    try {
      payload = await decryptResponsePayload(await response.text(), nonce, this.session.ssecurity);
    } catch {
      throw new MiApiError('Response body could not be decrypted or parsed as a JSON object.');
    }
    if (payload['code'] !== 0) {
      throw new MiApiError(String(payload['message'] ?? 'API returned an error.'), typeof payload['code'] === 'number' ? payload['code'] : null);
    }
    return payload;
  }

  async getPaged(
    endpointPath: string,
    dataObj: Record<string, unknown>,
    options: { listKey?: string; signPath?: string | null; maxPages?: number | null } = {},
  ): Promise<PagedResult> {
    const listKey = options.listKey ?? 'data_list';
    const maxPages = options.maxPages ?? null;
    const items: Record<string, unknown>[] = [];
    let request: Record<string, unknown> = { ...dataObj };
    let pages = 0;
    let truncated = false;
    let stalled = false;
    while (maxPages === null || pages < maxPages) {
      const payload = await this.getJson(endpointPath, request, { signPath: options.signPath ?? null });
      pages += 1;
      const result = payload['result'];
      const body = typeof result === 'object' && result !== null && !Array.isArray(result)
        ? result as Record<string, unknown>
        : payload;
      const list = body[listKey];
      if (Array.isArray(list)) items.push(...list as Record<string, unknown>[]);
      if (!body['has_more']) break;
      const nextKey = body['next_key'];
      if (!nextKey || nextKey === request['next_key']) {
        // The service has more but gave no cursor to ask for it with.
        stalled = true;
        break;
      }
      request = { ...dataObj, next_key: nextKey };
      truncated = maxPages !== null && pages >= maxPages;
    }
    return { items, truncated, stalled };
  }
}

// --------------------------------------------------------------------------
// day helpers (mifit.domains.days)
// --------------------------------------------------------------------------

function zoneParts(epochMs: number, timeZone: string): Record<string, string> {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  const map: Record<string, string> = {};
  for (const part of formatter.formatToParts(new Date(epochMs))) {
    if (part.type !== 'literal') map[part.type] = part.value;
  }
  return map;
}

/** Minutes east of UTC at `epochMs` in `timeZone`. */
export function offsetMinutesAt(epochMs: number, timeZone: string): number {
  const map = zoneParts(epochMs, timeZone);
  const asUtc = Date.UTC(
    Number(map['year']),
    Number(map['month']) - 1,
    Number(map['day']),
    Number(map['hour']),
    Number(map['minute']),
    Number(map['second']),
  );
  return Math.round((asUtc - Math.floor(epochMs / 1000) * 1000) / 60000);
}

/** The calendar date `epochS` falls on in `timeZone`, as YYYY-MM-DD. */
export function zonedDate(epochS: number, timeZone: string): string {
  const map = zoneParts(epochS * 1000, timeZone);
  return `${map['year']}-${map['month']}-${map['day']}`;
}

/** Unix seconds of `day`'s first instant in `timeZone`. */
export function zonedMidnight(day: string, timeZone: string): number {
  const [year, month, date] = day.split('-').map(Number);
  const guess = Date.UTC(year, month - 1, date);
  let epoch = guess - offsetMinutesAt(guess, timeZone) * 60000;
  epoch = guess - offsetMinutesAt(epoch, timeZone) * 60000;
  return Math.floor(epoch / 1000);
}

export function addDays(day: string, delta: number): string {
  const [year, month, date] = day.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, date + delta)).toISOString().slice(0, 10);
}

function utcMidnight(day: string): number {
  const [year, month, date] = day.split('-').map(Number);
  return Math.floor(Date.UTC(year, month - 1, date) / 1000);
}

/** (start_time, end_time) selecting the daily reports of `first` through `last`. */
export function reportWindow(first: string, last: string): [number, number] {
  return [utcMidnight(addDays(first, -1)), utcMidnight(last)];
}

/** The local date a daily report's `time` stands for: its UTC date. */
export function reportDay(reportTime: number): string {
  return new Date(reportTime * 1000).toISOString().slice(0, 10);
}

// --------------------------------------------------------------------------
// domains
// --------------------------------------------------------------------------

export type WeightRecord = { epoch_s: number; weight_kg: number; bmi: number | null };
export type SleepRecord = {
  date: string;
  asleep_min: number;
  deep_min: number | null;
  light_min: number | null;
  rem_min: number | null;
  awake_min: number | null;
  avg_hr_bpm: number | null;
};
export type HeartRateDailyRecord = {
  date: string;
  avg_bpm: number | null;
  max_bpm: number | null;
  min_bpm: number | null;
  resting_bpm: number | null;
};
export type DomainResult<T> = { records: T[]; raw: Record<string, unknown>[]; notes: string[] };

function stageMinutes(value: Record<string, unknown>, asleepMin: number): [number | null, number | null, number | null, number | null] {
  const minutes = [
    asInt(value['sleep_deep_duration']),
    asInt(value['sleep_light_duration']),
    asInt(value['sleep_rem_duration']),
    asInt(value['sleep_awake_duration']),
  ];
  // Sleep that was never staged reports every stage at 0: those zeros mean "no breakdown".
  if (asleepMin > 0 && !minutes.some((minute) => minute)) return [null, null, null, null];
  return minutes as [number | null, number | null, number | null, number | null];
}

function measured(raw: unknown): number | null {
  const value = asInt(raw);
  return value === 0 ? null : value;
}

/** Every weight record between two Unix-second timestamps, both inclusive. */
export async function fetchWeight(t: MiTransport, startS: number, endS: number): Promise<DomainResult<WeightRecord>> {
  // The service answers bucket by bucket, so the read starts a day early and is filtered.
  const paged = await t.getPaged(RAW_ENDPOINT, {
    key: 'weight',
    start_time: startS - START_MARGIN_S,
    end_time: endS,
    reverse: true,
  });
  const result: DomainResult<WeightRecord> = { records: [], raw: [], notes: [] };
  let unusable = 0;
  for (const entry of paged.items) {
    const epochS = asInt(entry?.['time']);
    if (epochS === null) {
      unusable += 1;
      continue;
    }
    if (epochS < startS || epochS > endS) continue;
    const decoded = decodeValue(entry);
    if (decoded.problem !== null || decoded.value === null) {
      result.notes.push('Skipped a weight row whose value is missing or not valid JSON.');
      continue;
    }
    result.raw.push(decoded.value);
    const weightKg = asPositiveFloat(decoded.value['weight']);
    if (weightKg === null) {
      result.notes.push('Skipped a weight row without a usable weight.');
      continue;
    }
    result.records.push({ epoch_s: epochS, weight_kg: weightKg, bmi: asPositiveFloat(decoded.value['bmi']) });
  }
  if (unusable > 0) result.notes.push(...new Array(unusable).fill('Skipped a weight row without a usable time.'));
  if (paged.stalled) result.notes.push('The service said more weight rows followed but sent no usable cursor.');
  return result;
}

/** The sleep of every local day from start to end, from the daily report. */
export async function fetchSleep(t: MiTransport, startS: number, endS: number, timeZone: string): Promise<DomainResult<SleepRecord>> {
  const first = zonedDate(startS, timeZone);
  const last = zonedDate(endS, timeZone);
  const [startTime, endTime] = reportWindow(first, last);
  const paged = await t.getPaged(AGGREGATED_ENDPOINT, {
    tag: 'daily_report',
    key: 'sleep',
    reverse: true,
    limit: 50,
    start_time: startTime,
    end_time: endTime,
  });
  const result: DomainResult<SleepRecord> = { records: [], raw: [], notes: [] };
  for (const row of paged.items) {
    const decoded = decodeValue(row);
    if (decoded.problem !== null || decoded.value === null) {
      result.notes.push('Skipped a daily sleep row whose value is missing or not valid JSON.');
      continue;
    }
    result.raw.push(decoded.value);
    const reportTime = asInt(row?.['time']);
    const asleepMin = asInt(decoded.value['total_duration']);
    if (reportTime === null || asleepMin === null) {
      result.notes.push('Skipped a daily sleep row without a usable day timestamp or total duration.');
      continue;
    }
    const [deep, light, rem, awake] = stageMinutes(decoded.value, asleepMin);
    result.records.push({
      date: reportDay(reportTime),
      asleep_min: asleepMin,
      deep_min: deep,
      light_min: light,
      rem_min: rem,
      awake_min: awake,
      avg_hr_bpm: measured(decoded.value['avg_hr']),
    });
  }
  if (paged.stalled) result.notes.push('The service said more daily sleep rows followed but sent no usable cursor.');
  return result;
}

/** The daily heart-rate summaries for every local day from start to end. */
export async function fetchHeartRateDaily(t: MiTransport, startS: number, endS: number, timeZone: string): Promise<DomainResult<HeartRateDailyRecord>> {
  const first = zonedDate(startS, timeZone);
  const last = zonedDate(endS, timeZone);
  const [startTime, endTime] = reportWindow(first, last);
  const paged = await t.getPaged(AGGREGATED_ENDPOINT, {
    tag: 'daily_report',
    key: 'heart_rate',
    reverse: true,
    limit: 50,
    start_time: startTime,
    end_time: endTime,
  });
  const result: DomainResult<HeartRateDailyRecord> = { records: [], raw: [], notes: [] };
  for (const entry of paged.items) {
    const decoded = decodeValue(entry);
    if (decoded.problem !== null || decoded.value === null) {
      result.notes.push('Skipped a daily heart-rate row whose value is missing or not valid JSON.');
      continue;
    }
    result.raw.push(decoded.value);
    const reportTime = asInt(entry?.['time']);
    if (reportTime === null) {
      result.notes.push('Skipped a daily heart-rate row without a usable day timestamp.');
      continue;
    }
    result.records.push({
      date: reportDay(reportTime),
      avg_bpm: asPositiveInt(decoded.value['avg_hr']),
      max_bpm: asPositiveInt(decoded.value['max_hr']),
      min_bpm: asPositiveInt(decoded.value['min_hr']),
      resting_bpm: asPositiveInt(decoded.value['avg_rhr']),
    });
  }
  if (paged.stalled) result.notes.push('The service said more daily heart-rate rows followed but sent no usable cursor.');
  return result;
}
