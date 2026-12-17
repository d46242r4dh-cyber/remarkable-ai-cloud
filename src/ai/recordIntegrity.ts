// Integrity envelope for persisted records (Agent 2, P1f section F; Agent 7 S-3).
//
// Layout (UTF-8): one header line, '\n', then the payload bytes exactly as serialized.
//   {"env":1,"kind":"<kind>","key":"<record key>","len":<payload bytes>,"sha256":"<hex>"}\n<payload>
// On read, every check must pass: the header parses with exactly these fields, the envelope version
// is supported, the kind and key are the ones requested, the payload length matches (a truncated or
// interrupted write fails here), and the SHA-256 of the payload matches. Only then is the payload
// parsed and schema-validated by the caller.
//
// WHAT THIS PROTECTS AGAINST: accidental corruption (bit flips, truncation, interrupted writes,
// a record copied under another key, a swapped record of another kind). WHAT IT DOES NOT: a
// malicious writer with access to the store can recompute the hash. Tamper resistance would need a
// keyed MAC whose key is held OUTSIDE this store (an owner / Agent 1 decision; not implemented).
import { sha256 } from '../activation/sha256.ts';

export const ENVELOPE_VERSION = 1;
export type IntegrityProblem = 'missing' | 'truncated' | 'header' | 'unsupported-version' | 'kind' | 'identity' | 'checksum' | 'payload-json' | 'schema' | 'legacy-unverified';

const HEX = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
const MAX_HEADER = 512;

export function sealRecord(kind: string, key: string, payload: unknown): Uint8Array {
  const body = new TextEncoder().encode(JSON.stringify(payload));
  const header = new TextEncoder().encode(JSON.stringify({ env: ENVELOPE_VERSION, kind, key, len: body.length, sha256: HEX(sha256(body)) }) + '\n');
  const out = new Uint8Array(header.length + body.length);
  out.set(header, 0); out.set(body, header.length);
  return out;
}

/** Opens a sealed record. Never throws; content-free problem codes only. */
export function openRecord(bytes: Uint8Array | null, kind: string, key: string): { ok: true; value: unknown } | { ok: false; problem: IntegrityProblem } {
  if (bytes === null) return { ok: false, problem: 'missing' };
  const nl = bytes.subarray(0, MAX_HEADER).indexOf(0x0a);
  if (nl < 0) {
    // A record that starts like plain JSON was written before P1f: it has no checksum to verify.
    return { ok: false, problem: bytes.length > 0 && bytes[0] === 0x7b && !startsWithEnvelope(bytes) ? 'legacy-unverified' : bytes.length < MAX_HEADER ? 'truncated' : 'header' };
  }
  let h: Record<string, unknown>;
  try {
    h = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, nl))) as Record<string, unknown>;
  } catch { return { ok: false, problem: 'header' }; }
  if (typeof h !== 'object' || h === null || Array.isArray(h) || Object.keys(h).sort().join(',') !== 'env,key,kind,len,sha256') return { ok: false, problem: 'header' };
  if (h.env !== ENVELOPE_VERSION) return { ok: false, problem: 'unsupported-version' };
  if (h.kind !== kind) return { ok: false, problem: 'kind' };
  if (h.key !== key) return { ok: false, problem: 'identity' };
  const body = bytes.subarray(nl + 1);
  if (!Number.isSafeInteger(h.len) || h.len !== body.length) return { ok: false, problem: 'truncated' };
  if (typeof h.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(h.sha256) || h.sha256 !== HEX(sha256(body))) return { ok: false, problem: 'checksum' };
  try {
    return { ok: true, value: JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(body)) };
  } catch { return { ok: false, problem: 'payload-json' }; }
}
function startsWithEnvelope(b: Uint8Array): boolean {
  return new TextDecoder().decode(b.subarray(0, 8)) === '{"env":1';
}
