// Agent 8 (R8.7): requests and strict response parsing for Agent 2's helper protocol v1 (src/recognition/helper/
// protocol.ts at a7070af), copied structurally so the exchange can run on this branch, plus the session rules that
// the protocol leaves to the caller: several requests in one helper run, every id answered exactly once, nothing
// used unless every line is valid. Agent 2's requestProblem/parseResponse stay the authority.
import type { RegionKind } from './router.ts';
import type { HelperSpec, Runner, RunStatus } from './processRunner.ts';

export type ModelIdV1 = 'trocr-handwritten' | 'texteller' | 'stroke-native' | 'local-vlm';
export type CandidateKind = 'text' | 'math' | 'diagram';
export interface HelperRequestV1 {
  readonly v: 1;
  readonly id: string;
  readonly task: 'recognize';
  readonly model: ModelIdV1;
  readonly regionKind: RegionKind;
  readonly language: 'en';
  readonly input: { readonly kind: 'strokes'; readonly strokes: readonly (readonly (readonly [number, number])[])[] };
  readonly limits: { readonly timeoutMs: number; readonly maxCandidates: number; readonly maxContentChars: number };
}
export interface HelperCandidateV1 { readonly content: string; readonly kind: CandidateKind; readonly confidence: number }
export type HelperErrorCodeV1 = 'bad-request' | 'too-large' | 'unsupported-input' | 'model-missing' | 'model-load-failed' | 'out-of-memory' | 'timeout' | 'cancelled' | 'internal';
export type HelperResponseV1 =
  | { readonly v: 1; readonly id: string; readonly status: 'ok'; readonly candidates: readonly HelperCandidateV1[] }
  | { readonly v: 1; readonly id: string; readonly status: 'error'; readonly error: { readonly code: HelperErrorCodeV1; readonly retryable: boolean } };

/** Agent 2's HELPER_LIMITS (the ones this exchange uses). */
export const HELPER_LIMITS_V1 = Object.freeze({
  maxRequestBytes: 8 * 1024 * 1024, maxResponseBytes: 256 * 1024, maxStrokes: 5_000, maxPoints: 200_000,
  maxCandidates: 5, maxContentChars: 2_000, minTimeoutMs: 1_000, maxTimeoutMs: 60_000,
});
const ID = /^[A-Za-z0-9_-]{1,64}$/;
const CODES: readonly HelperErrorCodeV1[] = ['bad-request', 'too-large', 'unsupported-input', 'model-missing', 'model-load-failed', 'out-of-memory', 'timeout', 'cancelled', 'internal'];
const KINDS: readonly CandidateKind[] = ['text', 'math', 'diagram'];
const keysIn = (o: object, required: readonly string[], optional: readonly string[] = []) =>
  Object.keys(o).every((k) => required.includes(k) || optional.includes(k)) && required.every((k) => k in o);
const plain = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** A strokes request; points are region-local page units, in drawing order. Null when it breaks a protocol limit. */
export function strokesRequest(id: string, model: ModelIdV1, regionKind: RegionKind, strokes: readonly (readonly (readonly [number, number])[])[], timeoutMs: number): HelperRequestV1 | null {
  if (!ID.test(id) || strokes.length > HELPER_LIMITS_V1.maxStrokes) return null;
  if (strokes.reduce((n, s) => n + s.length, 0) > HELPER_LIMITS_V1.maxPoints) return null;
  if (!strokes.every((s) => s.every((p) => Number.isFinite(p[0]) && Number.isFinite(p[1])))) return null;
  const t = Math.min(HELPER_LIMITS_V1.maxTimeoutMs, Math.max(HELPER_LIMITS_V1.minTimeoutMs, Math.round(timeoutMs)));
  return { v: 1, id, task: 'recognize', model, regionKind, language: 'en', input: { kind: 'strokes', strokes }, limits: { timeoutMs: t, maxCandidates: HELPER_LIMITS_V1.maxCandidates, maxContentChars: HELPER_LIMITS_V1.maxContentChars } };
}

/** Strictly parses one response line (Agent 2's parseResponse rules). Null when anything is wrong. */
export function parseResponseV1(line: string): HelperResponseV1 | null {
  if (Buffer.byteLength(line) > HELPER_LIMITS_V1.maxResponseBytes) return null;
  let v: unknown;
  try { v = JSON.parse(line); } catch { return null; }
  if (!plain(v) || v.v !== 1 || typeof v.id !== 'string' || !ID.test(v.id)) return null;
  if (v.usage !== undefined) {
    const u = v.usage;
    if (!plain(u) || !keysIn(u, ['ms'], ['peakMemoryMb', 'device'])) return null;
    if (!(Number.isInteger(u.ms) && (u.ms as number) >= 0 && (u.ms as number) <= 3_600_000)) return null;
    if (u.peakMemoryMb !== undefined && !(Number.isInteger(u.peakMemoryMb) && (u.peakMemoryMb as number) >= 0 && (u.peakMemoryMb as number) <= 1_000_000)) return null;
    if (u.device !== undefined && u.device !== 'cpu' && u.device !== 'gpu') return null;
  }
  if (v.status === 'ok') {
    if (!keysIn(v, ['v', 'id', 'status', 'candidates'], ['usage']) || !Array.isArray(v.candidates) || v.candidates.length > HELPER_LIMITS_V1.maxCandidates) return null;
    for (const c of v.candidates as unknown[]) {
      if (!plain(c) || !keysIn(c, ['content', 'kind', 'confidence'])) return null;
      if (typeof c.content !== 'string' || c.content.length > HELPER_LIMITS_V1.maxContentChars || !KINDS.includes(c.kind as CandidateKind)) return null;
      if (typeof c.confidence !== 'number' || !Number.isFinite(c.confidence) || c.confidence < 0 || c.confidence > 1) return null;
    }
    return { v: 1, id: v.id, status: 'ok', candidates: (v.candidates as HelperCandidateV1[]).map((c) => ({ content: c.content, kind: c.kind, confidence: c.confidence })) };
  }
  if (v.status === 'error') {
    const e = v.error;
    if (!keysIn(v, ['v', 'id', 'status', 'error'], ['usage']) || !plain(e) || !keysIn(e, ['code', 'retryable'])) return null;
    if (!CODES.includes(e.code as HelperErrorCodeV1) || typeof e.retryable !== 'boolean') return null;
    return { v: 1, id: v.id, status: 'error', error: { code: e.code as HelperErrorCodeV1, retryable: e.retryable } };
  }
  return null;
}

export type ExchangeResult =
  | { readonly status: 'ok'; readonly responses: ReadonlyMap<string, HelperResponseV1>; readonly ms: number }
  | { readonly status: Exclude<RunStatus, 'ok'>; readonly ms: number; readonly detail?: string };

/**
 * One helper run for several requests (one per line, all sent at once; the helper answers each id once, in any
 * order). All or nothing: a malformed line, a missing, unknown or repeated id fails the whole exchange.
 */
export async function exchangeV1(runner: Runner, spec: HelperSpec, requests: readonly HelperRequestV1[], timeoutMs: number, signal?: AbortSignal): Promise<ExchangeResult> {
  const lines = requests.map((r) => `${JSON.stringify(r)}\n`);
  if (lines.some((l) => Buffer.byteLength(l) > HELPER_LIMITS_V1.maxRequestBytes)) return { status: 'refused', ms: 0, detail: 'request too large' };
  const ids = new Set(requests.map((r) => r.id));
  if (ids.size !== requests.length) return { status: 'refused', ms: 0, detail: 'duplicate request id' };
  const run = await runner.run(spec, lines, { timeoutMs, maxStdoutBytes: Math.max(1, requests.length) * HELPER_LIMITS_V1.maxResponseBytes, maxLines: Math.max(1, requests.length) }, signal);
  if (run.status !== 'ok') return { status: run.status, ms: run.ms, ...(run.detail === undefined ? {} : { detail: run.detail }) };
  const responses = new Map<string, HelperResponseV1>();
  for (const l of run.lines) {
    const r = parseResponseV1(l);
    if (r === null || !ids.has(r.id) || responses.has(r.id)) return { status: 'invalid', ms: run.ms, detail: 'malformed or unexpected response line' };
    responses.set(r.id, r);
  }
  if (responses.size !== ids.size) return { status: 'invalid', ms: run.ms, detail: 'a request was not answered' };
  return { status: 'ok', responses, ms: run.ms };
}
