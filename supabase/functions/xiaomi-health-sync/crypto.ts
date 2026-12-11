// Mi Fitness cloud signing and encryption, ported from the `mifit` Python SDK
// (0.4.0, MIT, github.com/Jenwein/mifit — src/mifit/crypto.py). The algorithm is
// fixed; do not alter it without re-verifying against the known-answer vectors in
// tests/isolated/health-edge-contract.mjs.
//
//   signed_nonce = b64( SHA256( b64decode(ssecurity) + b64decode(nonce) ) )
//   RC4 uses the decoded signed nonce (32 bytes) as key and discards the first
//   1024 keystream bytes; the cipher state is continuous within one cipher.
//   signature   = b64( SHA1( "&".join([METHOD, path, *sorted "k=v", signed_nonce]) ) )

const RC4_DISCARD = 1024;
const MINUTE_MS = 60_000;
const encoder = new TextEncoder();
const decoder = new TextDecoder();

export function b64decode(value: string): Uint8Array {
  const binary = atob(value);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

export function b64encode(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

export class Rc4 {
  state: Uint8Array;
  i = 0;
  j = 0;

  constructor(key: Uint8Array) {
    if (key.length === 0) throw new Error('RC4 key must not be empty.');
    const state = new Uint8Array(256);
    for (let index = 0; index < 256; index++) state[index] = index;
    let j = 0;
    for (let index = 0; index < 256; index++) {
      j = (j + state[index] + key[index % key.length]) & 0xff;
      const swap = state[index];
      state[index] = state[j];
      state[j] = swap;
    }
    this.state = state;
    this.apply(new Uint8Array(RC4_DISCARD));
  }

  apply(data: Uint8Array): Uint8Array {
    const state = this.state;
    let i = this.i;
    let j = this.j;
    const out = new Uint8Array(data.length);
    for (let index = 0; index < data.length; index++) {
      i = (i + 1) & 0xff;
      j = (j + state[i]) & 0xff;
      const swap = state[i];
      state[i] = state[j];
      state[j] = swap;
      out[index] = data[index] ^ state[(state[i] + state[j]) & 0xff];
    }
    this.i = i;
    this.j = j;
    return out;
  }
}

/** RC4-encrypt (or decrypt) `data` with a fresh cipher, discarding 1024 bytes first. */
export function rc4Crypt(key: Uint8Array, data: Uint8Array): Uint8Array {
  return new Rc4(key).apply(data);
}

/** A 12-byte nonce: 8 random bytes + big-endian int32 minutes since epoch. */
export function generateNonce(timeDiffMs = 0): string {
  const nowMs = Date.now() + timeDiffMs;
  const payload = new Uint8Array(12);
  crypto.getRandomValues(payload.subarray(0, 8));
  new DataView(payload.buffer).setInt32(8, Math.floor(nowMs / MINUTE_MS), false);
  return b64encode(payload);
}

async function digest(algorithm: 'SHA-1' | 'SHA-256', data: Uint8Array): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest(algorithm, data as BufferSource));
}

function concat(a: Uint8Array, b: Uint8Array): Uint8Array {
  const out = new Uint8Array(a.length + b.length);
  out.set(a, 0);
  out.set(b, a.length);
  return out;
}

/** b64( SHA256( b64decode(ssecurity) + b64decode(nonce) ) ). */
export async function signedNonce(ssecurity: string, nonce: string): Promise<string> {
  return b64encode(await digest('SHA-256', concat(b64decode(ssecurity), b64decode(nonce))));
}

/** The path a signature is built over: the URL's path, never its query. */
export function signaturePathOf(path: string): string {
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(path)) return path;
  return new URL(path).pathname;
}

/** b64( SHA1( METHOD & url-path & sorted k=v ... & signed_nonce ) ). */
export async function buildSignature(
  method: string,
  path: string,
  params: Record<string, string>,
  signedNonceValue: string,
): Promise<string> {
  const parts = [method.toUpperCase(), signaturePathOf(path)];
  for (const key of Object.keys(params).sort()) parts.push(`${key}=${params[key]}`);
  parts.push(signedNonceValue);
  return b64encode(await digest('SHA-1', encoder.encode(parts.join('&'))));
}

export type EncryptOptions = {
  method: string;
  path: string;
  params: Record<string, string>;
  nonce: string;
  ssecurity: string;
  signaturePath?: string | null;
};

/**
 * Sign and RC4-encrypt request parameters. Empty keys/values are dropped.
 * `rc4_hash__` (a signature over the plaintext params) is added, every value
 * (including it) is encrypted in sorted-key order with one continuous cipher,
 * then `signature` (over the encrypted params) and `_nonce` are appended.
 */
export async function encryptQueryParams(options: EncryptOptions): Promise<Record<string, string>> {
  const signedNonceValue = await signedNonce(options.ssecurity, options.nonce);
  const signPath = options.signaturePath ?? options.path;

  const plain: Record<string, string> = {};
  for (const [key, value] of Object.entries(options.params)) {
    if (key && value) plain[key] = value;
  }
  plain['rc4_hash__'] = await buildSignature(options.method, signPath, plain, signedNonceValue);

  const cipher = new Rc4(b64decode(signedNonceValue));
  const encrypted: Record<string, string> = {};
  for (const key of Object.keys(plain).sort()) {
    encrypted[key] = b64encode(cipher.apply(encoder.encode(plain[key])));
  }
  encrypted['signature'] = await buildSignature(options.method, signPath, encrypted, signedNonceValue);
  encrypted['_nonce'] = options.nonce;
  return encrypted;
}

/** Decrypt a response body (b64 -> RC4 -> UTF-8 -> JSON object). */
export async function decryptResponsePayload(
  body: string,
  nonce: string,
  ssecurity: string,
): Promise<Record<string, unknown>> {
  const key = b64decode(await signedNonce(ssecurity, nonce));
  const payload: unknown = JSON.parse(decoder.decode(rc4Crypt(key, b64decode(body))));
  if (typeof payload !== 'object' || payload === null || Array.isArray(payload)) {
    throw new Error('Mi Fitness response payload was not a JSON object.');
  }
  return payload as Record<string, unknown>;
}
