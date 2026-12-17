// Offline recognition-helper protocol (Agent 2, P1c, section B). Pure types, limits and strict
// validators for messages exchanged with an isolated, short-lived local helper process that
// hosts a recognition model (for example a Python process with TrOCR or TexTeller).
//
// Agent 2 defines and validates the messages. Agent 1 owns the execution boundary: starting and
// stopping the helper, the transport (stdin/stdout JSON lines), OS-level isolation (no network,
// restricted filesystem), resource limits and model files. Nothing here starts a process, opens a
// file or touches the network. Full specification: docs/agent2/RECOGNITION-HELPER-PROTOCOL.md.
import type { BlockKind } from '../../contracts/index.ts';
import type { RegionKind, StrikeKind } from '../regions.ts';

export const PROTOCOL_VERSION = 1;

export const HELPER_LIMITS = Object.freeze({
  /** One request line, UTF-8 bytes (a 2048x2048 8-bit image in base64 is about 5.6 MB). */
  maxRequestBytes: 8 * 1024 * 1024,
  maxResponseBytes: 256 * 1024,
  maxImageWidth: 2_048,
  maxImageHeight: 2_048,
  maxImagePixels: 4_194_304,
  maxStrokes: 5_000,
  maxPoints: 200_000,
  maxCandidates: 5,
  maxContentChars: 2_000,
  minTimeoutMs: 1_000,
  maxTimeoutMs: 60_000,
  maxIdLength: 64,
});

export type ModelId = 'trocr-handwritten' | 'texteller' | 'stroke-native' | 'local-vlm';

export type HelperInput =
  | { readonly kind: 'bitmap'; readonly width: number; readonly height: number; readonly encoding: 'gray8-base64'; readonly data: string }
  | { readonly kind: 'strokes'; readonly strokes: readonly (readonly (readonly [number, number])[])[] };

export interface HelperRequest {
  readonly v: 1;
  readonly id: string;
  readonly task: 'recognize';
  readonly model: ModelId;
  readonly regionKind: RegionKind;
  readonly language: 'en';
  readonly input: HelperInput;
  readonly limits: { readonly timeoutMs: number; readonly maxCandidates: number; readonly maxContentChars: number };
  /**
   * P1d, optional and backward compatible (a helper may ignore it): geometric cues from region
   * classification. Cues only; the helper must still read what is written.
   */
  readonly hints?: HelperHints;
}

export interface HelperHints {
  /** The region was crossed out this way (the original text is still wanted, for provenance). */
  readonly strike?: StrikeKind;
  /** Raised or lowered small strokes were seen (super/subscripts). */
  readonly scripts?: boolean;
  /** Line i of a multi-line equation block (0-based) and the block's line count. */
  readonly blockLine?: number;
  readonly blockLines?: number;
  /** Writing overlaps other writing. */
  readonly overlap?: boolean;
}
const STRIKES: readonly StrikeKind[] = ['horizontal', 'diagonal', 'cross', 'scribble'];

export type HelperErrorCode =
  | 'bad-request' | 'too-large' | 'unsupported-input' | 'model-missing' | 'model-load-failed'
  | 'out-of-memory' | 'timeout' | 'cancelled' | 'internal';

export interface HelperCandidate { readonly content: string; readonly kind: BlockKind; readonly confidence: number }

export type HelperResponse =
  | { readonly v: 1; readonly id: string; readonly status: 'ok'; readonly candidates: readonly HelperCandidate[]; readonly usage?: HelperUsage }
  | { readonly v: 1; readonly id: string; readonly status: 'error'; readonly error: { readonly code: HelperErrorCode; readonly retryable: boolean }; readonly usage?: HelperUsage };

export interface HelperUsage { readonly ms: number; readonly peakMemoryMb?: number; readonly device?: 'cpu' | 'gpu' }

export const HELPER_ERROR_CODES: readonly HelperErrorCode[] = ['bad-request', 'too-large', 'unsupported-input', 'model-missing', 'model-load-failed', 'out-of-memory', 'timeout', 'cancelled', 'internal'];
const MODEL_IDS: readonly ModelId[] = ['trocr-handwritten', 'texteller', 'stroke-native', 'local-vlm'];
const REGION_KINDS: readonly RegionKind[] = ['writing', 'math', 'table', 'graph', 'diagram', 'struck'];
const KINDS: readonly BlockKind[] = ['text', 'math', 'diagram'];
const ID = /^[A-Za-z0-9_-]{1,64}$/;

export class HelperProtocolError extends Error {
  readonly code: 'invalid-request' | 'invalid-response' | 'too-large' | 'id-mismatch';
  constructor(code: HelperProtocolError['code']) { super(`helper protocol: ${code}`); this.name = 'HelperProtocolError'; this.code = code; }
}

const utf8Length = (s: string) => new TextEncoder().encode(s).length;
const exactKeys = (o: object, keys: readonly string[], optional: readonly string[] = []) =>
  Object.keys(o).every((k) => keys.includes(k) || optional.includes(k)) && keys.every((k) => k in o);
const isInt = (n: unknown, min: number, max: number): n is number => typeof n === 'number' && Number.isInteger(n) && n >= min && n <= max;

/** Validates a request before it is sent. Returns null if valid, or the reason. */
export function requestProblem(r: HelperRequest): string | null {
  if (!exactKeys(r, ['v', 'id', 'task', 'model', 'regionKind', 'language', 'input', 'limits'], ['hints'])) return 'keys';
  if (r.hints !== undefined) {
    const h = r.hints;
    if (typeof h !== 'object' || h === null || !exactKeys(h, [], ['strike', 'scripts', 'blockLine', 'blockLines', 'overlap'])) return 'hints';
    if (h.strike !== undefined && !STRIKES.includes(h.strike)) return 'hints';
    if ((h.scripts !== undefined && typeof h.scripts !== 'boolean') || (h.overlap !== undefined && typeof h.overlap !== 'boolean')) return 'hints';
    if ((h.blockLine !== undefined && !isInt(h.blockLine, 0, 63)) || (h.blockLines !== undefined && !isInt(h.blockLines, 1, 64))) return 'hints';
  }
  if (r.v !== PROTOCOL_VERSION || r.task !== 'recognize' || r.language !== 'en') return 'header';
  if (!ID.test(r.id)) return 'id';
  if (!MODEL_IDS.includes(r.model) || !REGION_KINDS.includes(r.regionKind)) return 'model';
  const L = HELPER_LIMITS;
  if (!exactKeys(r.limits, ['timeoutMs', 'maxCandidates', 'maxContentChars'])) return 'limits';
  if (!isInt(r.limits.timeoutMs, L.minTimeoutMs, L.maxTimeoutMs) || !isInt(r.limits.maxCandidates, 1, L.maxCandidates) || !isInt(r.limits.maxContentChars, 1, L.maxContentChars)) return 'limits';
  const i = r.input;
  if (i.kind === 'bitmap') {
    if (!exactKeys(i, ['kind', 'width', 'height', 'encoding', 'data'])) return 'input';
    if (!isInt(i.width, 1, L.maxImageWidth) || !isInt(i.height, 1, L.maxImageHeight) || i.width * i.height > L.maxImagePixels) return 'image-size';
    if (i.encoding !== 'gray8-base64' || typeof i.data !== 'string' || !/^[A-Za-z0-9+/]*={0,2}$/.test(i.data)) return 'image-data';
    if (Math.floor((i.data.length * 3) / 4) - (i.data.endsWith('==') ? 2 : i.data.endsWith('=') ? 1 : 0) !== i.width * i.height) return 'image-data';
  } else if (i.kind === 'strokes') {
    if (!exactKeys(i, ['kind', 'strokes']) || !Array.isArray(i.strokes) || i.strokes.length > L.maxStrokes) return 'strokes';
    let pts = 0;
    for (const s of i.strokes) {
      if (!Array.isArray(s)) return 'strokes';
      pts += s.length;
      if (pts > L.maxPoints) return 'strokes';
      if (!s.every((p) => Array.isArray(p) && p.length === 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]))) return 'strokes';
    }
  } else return 'input';
  return null;
}

/** Serializes a validated request as one JSON line (the line ends with '\n'). */
export function encodeRequest(r: HelperRequest): string {
  if (requestProblem(r) !== null) throw new HelperProtocolError('invalid-request');
  const line = JSON.stringify(r) + '\n';
  if (utf8Length(line) > HELPER_LIMITS.maxRequestBytes) throw new HelperProtocolError('too-large');
  return line;
}

/** Strictly parses one response line for the given request id. Throws HelperProtocolError. */
export function parseResponse(line: string, expectedId: string, maxCandidates: number = HELPER_LIMITS.maxCandidates, maxContentChars: number = HELPER_LIMITS.maxContentChars): HelperResponse {
  if (typeof line !== 'string' || utf8Length(line) > HELPER_LIMITS.maxResponseBytes) throw new HelperProtocolError('too-large');
  let v: unknown;
  try { v = JSON.parse(line); } catch { throw new HelperProtocolError('invalid-response'); }
  if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new HelperProtocolError('invalid-response');
  const o = v as Record<string, unknown>;
  if (o.v !== PROTOCOL_VERSION || typeof o.id !== 'string') throw new HelperProtocolError('invalid-response');
  if (o.id !== expectedId) throw new HelperProtocolError('id-mismatch');
  const usage = o.usage;
  if (usage !== undefined) {
    if (typeof usage !== 'object' || usage === null || !exactKeys(usage, ['ms'], ['peakMemoryMb', 'device'])) throw new HelperProtocolError('invalid-response');
    const u = usage as Record<string, unknown>;
    if (!isInt(u.ms, 0, 3_600_000) || (u.peakMemoryMb !== undefined && !isInt(u.peakMemoryMb, 0, 1_000_000)) || (u.device !== undefined && u.device !== 'cpu' && u.device !== 'gpu')) throw new HelperProtocolError('invalid-response');
  }
  if (o.status === 'ok') {
    if (!exactKeys(o, ['v', 'id', 'status', 'candidates'], ['usage']) || !Array.isArray(o.candidates) || o.candidates.length > maxCandidates) throw new HelperProtocolError('invalid-response');
    for (const c of o.candidates as unknown[]) {
      if (typeof c !== 'object' || c === null || !exactKeys(c, ['content', 'kind', 'confidence'])) throw new HelperProtocolError('invalid-response');
      const { content, kind, confidence } = c as Record<string, unknown>;
      if (typeof content !== 'string' || content.length > maxContentChars || !KINDS.includes(kind as BlockKind)) throw new HelperProtocolError('invalid-response');
      if (typeof confidence !== 'number' || !Number.isFinite(confidence) || confidence < 0 || confidence > 1) throw new HelperProtocolError('invalid-response');
    }
    return o as unknown as HelperResponse;
  }
  if (o.status === 'error') {
    const e = o.error as Record<string, unknown> | undefined;
    if (!exactKeys(o, ['v', 'id', 'status', 'error'], ['usage']) || typeof e !== 'object' || e === null || !exactKeys(e, ['code', 'retryable'])) throw new HelperProtocolError('invalid-response');
    if (!HELPER_ERROR_CODES.includes(e.code as HelperErrorCode) || typeof e.retryable !== 'boolean') throw new HelperProtocolError('invalid-response');
    return o as unknown as HelperResponse;
  }
  throw new HelperProtocolError('invalid-response');
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const B64_CODES = Uint8Array.from(B64, (c) => c.charCodeAt(0));
const ASCII = new TextDecoder('ascii');

/**
 * Dependency-free base64 encoder for bitmap payloads (standard alphabet, '=' padding).
 * P1f (Agent 7 H-1): the output is written into ONE preallocated ASCII byte array (4·⌈n/3⌉ bytes)
 * and decoded once, instead of growing a string three characters at a time. Output is byte-for-byte
 * identical to the previous encoder. Memory is bounded: the input is never copied; the result is
 * one byte array and one flat string of the encoded length; `maxBytes` refuses oversize input
 * BEFORE allocating. With `signal`, a cancelled request is refused before any work; the encoder is
 * synchronous (a JavaScript loop cannot observe an abort while it runs), so its worst case is
 * bounded instead: about 18 ms for the maximum 2048×2048 image in the cloud measurement.
 */
export function base64(bytes: Uint8Array, options: { readonly signal?: AbortSignal; readonly maxBytes?: number } = {}): string {
  if (!(bytes instanceof Uint8Array)) throw new TypeError('base64 expects a Uint8Array');
  if (options.maxBytes !== undefined && bytes.length > options.maxBytes) throw new RangeError('base64 input exceeds the permitted size');
  options.signal?.throwIfAborted();
  const n = bytes.length;
  const out = new Uint8Array(Math.ceil(n / 3) * 4);
  const whole = n - (n % 3);
  let o = 0;
  for (let i = 0; i < whole; i += 3) {
    const v = (bytes[i]! << 16) | (bytes[i + 1]! << 8) | bytes[i + 2]!;
    out[o++] = B64_CODES[v >>> 18]!; out[o++] = B64_CODES[(v >>> 12) & 63]!; out[o++] = B64_CODES[(v >>> 6) & 63]!; out[o++] = B64_CODES[v & 63]!;
  }
  const rest = n - whole;
  if (rest > 0) {
    const a = bytes[whole]!, b = rest === 2 ? bytes[whole + 1]! : 0;
    out[o++] = B64_CODES[a >> 2]!; out[o++] = B64_CODES[((a & 3) << 4) | (b >> 4)]!;
    out[o++] = rest === 2 ? B64_CODES[(b & 15) << 2]! : 61; out[o++] = 61; // '='
  }
  return ASCII.decode(out);
}
