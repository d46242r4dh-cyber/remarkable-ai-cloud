// Local AI transport READINESS (Agent 2, P1f section L; Agent 6 S6-E10). Requirements as pure,
// testable checks. This is NOT a connector: it performs no network access, holds no socket and
// never runs a model. The production transport belongs to Agent 1's network guard (which does not
// permit the local model endpoint in Stage 1B); these checks are what that transport must satisfy
// before the chatbot may treat a provider as local.
//
// Requirements:
//   R1 Loopback only, by LITERAL address (127.0.0.1 or [::1]); host names, including "localhost",
//      are refused (name resolution can point elsewhere). Exact port and exact endpoint path.
//   R2 No credentials, query or fragment; plain HTTP to loopback only.
//   R3 Redirects are errors (never followed); no proxy for loopback.
//   R4 Request and response size limits are enforced before decoding; a timeout is mandatory.
//   R5 The model NAME is pinned and checked on every reply (a reply naming another model is refused).
//      The configured content digest is checked for form only: nothing compares it with the model the
//      server actually serves, which needs a read-only metadata call the allowed paths exclude
//      (Agent 6 note R5; proposal OD-P1f-9). Do not claim more than a pinned name.
//   R6 Model-management endpoints (pull, push, create, delete, copy) are never callable: no
//      unapproved downloads.
//   R7 Cancellation is final: a response arriving after cancellation, timeout or a newer request is
//      discarded (late-response guard).
//   R8 Malformed or partial output fails closed with a content-free code.
//   R9 Diagnostics carry codes and sizes only, never prompt or response text.
//   R10 `local: true` declared by a provider is not proof. Only evidence ISSUED to the network guard
//      (claimLocalEvidenceIssuer, checked by identity) for a checked endpoint counts.
//   Model output stays untrusted text: it still passes output policy, conformance and generated-
//   command neutralization (compose/commandSafety.ts) after this layer.

export interface LocalEndpointConfig {
  readonly url: string;
  readonly redirect: 'error' | 'follow' | 'manual';
  readonly proxy: 'none' | 'system';
  readonly timeoutMs: number;
  readonly maxRequestBytes: number;
  readonly maxResponseBytes: number;
  readonly model: { readonly name: string; readonly digest: string };
}
export const ALLOWED_PATHS: readonly string[] = ['/api/chat', '/api/generate'];
export const FORBIDDEN_PATHS: readonly string[] = ['/api/pull', '/api/push', '/api/create', '/api/delete', '/api/copy', '/api/blobs'];
export const TRANSPORT_LIMITS = Object.freeze({ maxTimeoutMs: 600_000, maxRequestBytes: 1_000_000, maxResponseBytes: 2_000_000, port: 11434 });

export type EndpointProblem =
  | 'url-invalid' | 'not-http' | 'not-loopback-literal' | 'wrong-port' | 'path-not-allowed' | 'model-management-path'
  | 'credentials' | 'query-or-fragment' | 'redirects-followed' | 'proxy-enabled' | 'timeout-missing' | 'limits-invalid' | 'model-unpinned'
  | 'url-not-canonical';

/** Every problem with a proposed endpoint configuration (empty = acceptable). Pure. */
export function checkLocalEndpoint(c: LocalEndpointConfig): EndpointProblem[] {
  const p: EndpointProblem[] = [];
  let u: URL;
  try { u = new URL(c.url); } catch { return ['url-invalid']; }
  // P1f follow-up (Agent 6 S6-E10b): the URL must be written exactly as it serializes. The parser
  // reads 127.1, 2130706433, 0x7f000001, 0177.0.0.1 and a trailing dot as 127.0.0.1; another layer may not.
  if (c.url !== u.href) p.push('url-not-canonical');
  if (u.protocol !== 'http:') p.push('not-http');
  if (u.hostname !== '127.0.0.1' && u.hostname !== '[::1]') p.push('not-loopback-literal');
  if (u.port !== String(TRANSPORT_LIMITS.port)) p.push('wrong-port');
  if (FORBIDDEN_PATHS.some((f) => u.pathname === f || u.pathname.startsWith(f + '/'))) p.push('model-management-path');
  else if (!ALLOWED_PATHS.includes(u.pathname)) p.push('path-not-allowed');
  if (u.username !== '' || u.password !== '') p.push('credentials');
  if (u.search !== '' || u.hash !== '' || c.url.includes('?') || c.url.includes('#')) p.push('query-or-fragment');
  if (c.redirect !== 'error') p.push('redirects-followed');
  if (c.proxy !== 'none') p.push('proxy-enabled');
  if (!(Number.isSafeInteger(c.timeoutMs) && c.timeoutMs > 0 && c.timeoutMs <= TRANSPORT_LIMITS.maxTimeoutMs)) p.push('timeout-missing');
  if (!(Number.isSafeInteger(c.maxRequestBytes) && c.maxRequestBytes > 0 && c.maxRequestBytes <= TRANSPORT_LIMITS.maxRequestBytes
    && Number.isSafeInteger(c.maxResponseBytes) && c.maxResponseBytes > 0 && c.maxResponseBytes <= TRANSPORT_LIMITS.maxResponseBytes)) p.push('limits-invalid');
  if (!(typeof c.model?.name === 'string' && /^[a-z0-9][a-z0-9._:-]{0,99}$/i.test(c.model.name) && /^sha256:[0-9a-f]{64}$/.test(c.model?.digest ?? ''))) p.push('model-unpinned');
  return p;
}

export type ResponseProblem = 'too-large' | 'not-utf8' | 'not-json' | 'schema' | 'model-mismatch' | 'incomplete' | 'empty';

/** Parses one non-streaming chat response. Size is checked before decoding. Content-free errors. */
export function parseLocalResponse(bytes: Uint8Array, expectedModel: string, maxBytes: number): { ok: true; content: string } | { ok: false; problem: ResponseProblem; bytes: number } {
  const fail = (problem: ResponseProblem) => ({ ok: false as const, problem, bytes: bytes.length });
  if (bytes.length > maxBytes) return fail('too-large');
  let text: string;
  try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { return fail('not-utf8'); }
  let v: unknown;
  try { v = JSON.parse(text); } catch { return fail('not-json'); }
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return fail('schema');
  const r = v as { model?: unknown; done?: unknown; message?: { role?: unknown; content?: unknown } };
  if (typeof r.model !== 'string' || typeof r.done !== 'boolean' || typeof r.message !== 'object' || r.message === null
    || r.message.role !== 'assistant' || typeof r.message.content !== 'string') return fail('schema');
  if (r.model !== expectedModel) return fail('model-mismatch');
  if (r.done !== true) return fail('incomplete');
  if (r.message.content.trim() === '') return fail('empty');
  return { ok: true, content: r.message.content };
}

/**
 * Late-response guard: each request gets a ticket; only the newest live ticket may deliver. A
 * response for a cancelled, timed-out or superseded request is discarded, never shown.
 */
export function createLateResponseGuard() {
  let current = 0;
  const closed = new Set<number>();
  return {
    begin(): number { current++; return current; },
    close(ticket: number): void { closed.add(ticket); },
    accept(ticket: number): boolean { return ticket === current && !closed.has(ticket); },
  };
}

/** Content-free diagnostic line (codes and sizes only). */
export function transportDiagnostic(stage: 'endpoint' | 'response' | 'late' | 'timeout' | 'cancelled', detail: { readonly problem?: string; readonly bytes?: number } = {}): string {
  const safe = (s: string | undefined) => (s !== undefined && /^[a-z-]{1,40}$/.test(s) ? s : 'other');
  return `local-ai ${stage}${detail.problem === undefined ? '' : ' ' + safe(detail.problem)}${detail.bytes === undefined ? '' : ' bytes=' + Math.max(0, Math.floor(detail.bytes))}`;
}

/**
 * Evidence that a provider really is local. Guard evidence counts only when it was ISSUED by the
 * issuer (checked by object identity, never by the `verifiedBy` field; Agent 6 S6-E10c).
 */
export interface LocalTransportEvidence {
  readonly verifiedBy: 'network-guard' | 'self-declared';
  readonly endpoint: LocalEndpointConfig;
}
export type LocalAssessment = { readonly status: 'verified-local' } | { readonly status: 'unverified'; readonly problems: readonly (EndpointProblem | 'self-declared-only' | 'evidence-not-issued' | 'no-evidence')[] };

const ISSUED = new WeakSet<object>();
let issuerClaimed = false;
/**
 * The one evidence issuer of this process (R10, S6-E10c). The network guard claims it at start-up,
 * checks the endpoint it actually enforces, and issues frozen evidence for it; a second claim
 * throws, so nothing else can issue once the guard holds it. LIMIT: in one process this is not a
 * security boundary against code that runs before the guard (the guard must claim first, at
 * bootstrap). Evidence from another copy of this module is not recognized (fails closed).
 */
export function claimLocalEvidenceIssuer(): (endpoint: LocalEndpointConfig) => LocalTransportEvidence {
  if (issuerClaimed) throw new Error('local-evidence-issuer-already-claimed');
  issuerClaimed = true;
  return (endpoint) => {
    const e: LocalTransportEvidence = Object.freeze({ verifiedBy: 'network-guard' as const, endpoint: Object.freeze({ ...endpoint, model: Object.freeze({ ...endpoint.model }) }) });
    ISSUED.add(e);
    return e;
  };
}

/** R10: a provider's own `local: true` never suffices. */
export function assessLocalTransport(provider: { readonly local: boolean }, evidence: LocalTransportEvidence | null): LocalAssessment {
  if (evidence === null) return { status: 'unverified', problems: ['no-evidence'] };
  const problems: (EndpointProblem | 'self-declared-only' | 'evidence-not-issued')[] = [...checkLocalEndpoint(evidence.endpoint)];
  if (evidence.verifiedBy !== 'network-guard') problems.push('self-declared-only');
  else if (!ISSUED.has(evidence)) problems.push('evidence-not-issued');
  if (provider.local !== true) problems.push('not-loopback-literal');
  return problems.length === 0 ? { status: 'verified-local' } : { status: 'unverified', problems };
}
