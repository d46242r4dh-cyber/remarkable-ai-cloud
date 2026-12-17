// Response delivery coordination (Agent 2, P1b; hardened in P1c). Composition and delivery are
// separate states. A composed response is persisted (PrivateStore) before delivery, so a crash
// never causes a second generation. The transport is the existing DeviceClient.uploadPdf contract;
// Agent 1 implements it. Agent 2 never talks to the tablet.
//
// P1c (approved rule): "Ambiguous upload outcomes must not be blindly retried against a physical
// device unless duplicate prevention or reconciliation has been established."
//   - Every retry uses the same idempotency key AND the same bytes: the rendered PDF is persisted
//     before the first attempt and reused (never re-rendered) until the request is terminal.
//   - A failure is DEFINITE only when the transport says the upload provably never left the PC
//     (error.uploadOutcome === 'not-sent'). Definite failures are retried (bounded by maxAttempts).
//   - Anything else (timeout, lost connection, cancellation during upload, crash mid-upload) is
//     AMBIGUOUS: the entry moves to 'delivery-unknown' and is retried only if the port declares
//     idempotent uploads as established, or after reconcile() reports the document absent.
//     Otherwise it is held for reconciliation (port.reconcile or resolveUnknown by the owner).
//   - The mock device's idempotency is SIMULATED; the physical device's is NOT established.
//
// P1d remediation (Agent 6 S2 findings; every guarantee below is implemented in THIS coordinator):
//   S6-I01/I01b  authorization is the lock EPOCH the request was reserved under, re-read
//                (engine.authorizedFor) at the start of each entry AND immediately before every
//                transport call. A lock-then-unlock abandons composed responses; unknown ones are held.
//   S6-I05       reconcile() reporting 'absent' is NOT evidence (a listing can lag behind the device):
//                the entry stays unknown and is reported 'needs-owner'. Only the owner's explicit
//                resolveUnknown(key, 'absent') releases a retry, with the same bytes and key.
//   S6-I04/I06   the stored PDF carries a SHA-256 recorded at first save; bytes are verified before
//                every attempt. A mismatch, or bytes missing after an attempt, moves the entry to
//                'needs-owner' (never re-rendered, never uploaded).
//   S6-I07       the transport's result is validated (status and the same requestKey); anything else
//                is an ambiguous outcome.
//   S6-D06       single-owner attempts: before an attempt the coordinator claims an attempt token with
//                PrivateStore.putIfAbsent. A second coordinator over the same store loses the claim and
//                skips. Cross-PROCESS atomicity depends on Agent 5/Agent 1's production store honouring
//                putIfAbsent atomically (K-1); the in-memory store does.
//   S6-I03       if the move to delivery-pending is refused, nothing is uploaded.
//   S6-E01       the transport call is bounded by the signal (a transport that ignores abort cannot
//                hold the pass); the outcome is then unknown.
//
// T-G1 (owner-approved remediation; Agent 5 §10.3/§11.2, Agent 7 RT): a RESOURCE REFUSAL never deletes a
// composed answer. The resource governor (Agent 7) admits a render or an upload only above the owner's
// 300 MB floor plus its reserve and the stage's peak, and only once it is ready; otherwise it throws
// before the renderer or the port runs (isResourceRefusal), so nothing ran and nothing was sent.
//   - A refused RENDER is "not now": no attempt is journaled, the claim is released and the entry stays
//     'composed' for a later pass (the same key and the same bytes).
//   - A refused UPLOAD is a not-sent attempt under the existing policy (at most maxAttempts port calls,
//     the stored bytes, never re-rendered; Agent 9 memory7 guards). If the LAST allowed attempt was
//     refused, the answer is kept for the owner (needs-owner, evidence 'resource-refused'), never deleted.
// Nothing is re-rendered or re-sent within the pass (the governor is never bypassed). A renderer that
// fails by itself, or a transport's own failure at the limit, is unchanged (failed); cancellation, lock
// and epoch still win; a stop DURING an upload is not a refusal (ambiguous, as before).
// #15 (P0; Codex 2 audit §1): an upload or a reconciliation STARTS only through engine.dispatch, AFTER the
// attempt is journaled: the lock (PC, exam, suspension, handwritten), the request's epoch and a durable
// cancellation are checked in the same step as the start, in order with lock changes. Refused there, nothing
// was sent: the answer is abandoned (locked, stale epoch, or cancelled; OD-1). An upload RUNNING when a lock
// commits is told to stop (its signal aborts with a lock-change reason, before the lock is written); the
// coordinator still waits for the port's own outcome, bounded by the pass signal as before (S6-E01), and reports
// what happened: not sent → abandoned; possibly sent → held ('delivery-unknown', 'held-locked') for
// reconciliation, never retried; completed → delivered (it started before the lock; never repeated).
// cancel() writes in the same order, so a cancellation never lands between the check and the start, and (Agent 5,
// 7757946386) it first stops the work already started for that request, as a lock write does (its signal aborts
// with a reason that isCancellation() recognizes): an upload waiting for resource admission is never started by a
// port that re-checks its signal; one running is told to stop and reported as it happened (not sent → abandoned
// as cancelled; possibly sent → kept for reconciliation, never retried). LIMIT: a port that starts the device
// after its own admission wait without re-checking its signal (a resource governor) can still send once after
// the lock or the cancellation; the coordinator reports that outcome and never repeats it. The fix is the port's:
// re-check the signal before starting.
// Guarantees that need other agents: reconciliation by stable response id rather than title
// (S6-I08, Agent 1), atomic cross-process putIfAbsent (K-1, Agent 5/1), physical idempotency (never
// assumed; `guarantees.idempotentUploads` stays false until physically proven).
import type { DeviceClient, PrivateStore, UploadRequest, UploadResult } from '../contracts/index.ts';
import type { ActivationEngine } from '../activation/index.ts';
import { TERMINAL_STATES, cancelMarkerKey, isCancellation, isLockChange } from '../activation/index.ts';
import { sha256 } from '../activation/sha256.ts';
import type { IntegrityProblem } from './recordIntegrity.ts';
import { openRecord, sealRecord } from './recordIntegrity.ts';
import { callBounded } from './bounded.ts';
import type { ComposedResponse } from '../output/compose/index.ts';
import { GENERATED_KINDS } from '../output/compose/index.ts';

export interface ResponseStore {
  save(response: ComposedResponse): Promise<void>;
  load(requestKey: string): Promise<ComposedResponse | null>;
  /**
   * P1f (Agent 7 S-3): why a stored response cannot be loaded, without its content. Records are
   * sealed (recordIntegrity.ts): a truncated, bit-flipped, re-keyed, re-kinded, unsupported or
   * pre-P1f (unverifiable) record is never rendered or uploaded.
   */
  inspect?(requestKey: string): Promise<{ readonly state: 'ok' } | { readonly state: 'missing' } | { readonly state: 'corrupt'; readonly problem: IntegrityProblem; readonly bytes: number }>;
  remove(requestKey: string): Promise<void>;
  /**
   * Rendered bytes of a response, persisted before the first upload attempt (same bytes on every
   * retry) together with their SHA-256 (P1d, S6-I04). Saving never replaces existing bytes.
   */
  savePdf(requestKey: string, pdf: Uint8Array): Promise<void>;
  /** The stored bytes, only if they match their recorded hash; otherwise null. */
  loadPdf(requestKey: string): Promise<Uint8Array | null>;
  /** 'missing' (nothing stored), 'ok', or 'corrupt' (bytes or hash present but not matching). */
  pdfState(requestKey: string): Promise<'missing' | 'ok' | 'corrupt'>;
  /** S6-D06 attempt tokens: atomic claim (PrivateStore.putIfAbsent), read and release. */
  putIfAbsentToken(name: string, value: string): Promise<boolean>;
  readToken(name: string): Promise<string | null>;
  dropToken(name: string): Promise<void>;
  /**
   * P1e (OD-1): durable cancellation marker. Once set it is never cleared while the record can
   * still be delivered: a cancelled response never resumes automatically (restart included).
   */
  markCancelled?(requestKey: string, reason: CancelReason): Promise<void>;
  cancelled?(requestKey: string): Promise<boolean>;
  /** P1e: evidence kept for the owner when a record needs intervention. Hashes and sizes only, never content. */
  recordEvidence?(requestKey: string, evidence: DeliveryEvidence): Promise<void>;
  evidence?(requestKey: string): Promise<DeliveryEvidence | null>;
  /** P1e: hash and size of what is stored now (for evidence; never the bytes). */
  pdfFacts?(requestKey: string): Promise<{ readonly expectedSha256: string | null; readonly actualSha256: string | null; readonly bytes: number | null }>;
}

export type CancelReason = 'before-dispatch' | 'during-upload' | 'during-reconciliation' | 'after-composition' | 'requested';

/** Why a record needs the owner, with integrity facts. Contains no response content or titles. */
export interface DeliveryEvidence {
  readonly v: 1;
  readonly reason: 'pdf-corrupt' | 'pdf-missing-after-attempt' | 'pdf-substituted' | 'stale-attempt' | 'reconcile-absent' | 'response-corrupt' | 'response-missing'
    /** T-G1: the last allowed attempt was refused by the resource governor; nothing was sent, the answer is kept. */
    | 'resource-refused';
  /** P1f: content-free classification of a corrupt response record. */
  readonly problem?: IntegrityProblem;
  readonly at: string;
  readonly attempts: number;
  readonly expectedSha256: string | null;
  readonly actualSha256: string | null;
  readonly bytes: number | null;
}

const respKey = (k: string) => 'resp-' + k;
const pdfKey = (k: string) => 'pdf-' + k;
const hashKey = (k: string) => 'pdfh-' + k;
/**
 * P1e: kept even after the response is removed, so a cancelled key can never be delivered later. One
 * definition with activation (D4: a declined or cancelled held command uses the same marker).
 */
const cancelKey = cancelMarkerKey;
const evKey = (k: string) => 'ev-' + k;
const MAX_STORED_PDF = 4_000_000;
/** Attempt tokens removed with a response (attempts are bounded far below this). */
const MAX_TOKENS = 12;
const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');

/**
 * P1e (Agent 6 S6-I08b): the document title sent to the device carries a short id derived from the
 * response id, so two responses composed for the same page in the same second never share a title
 * and a title-only listing cannot mistake one for the other. Deterministic: every attempt and every
 * reconciliation query use the same title. (A suffix is not proof of content; see contentHash.)
 */
export function deviceTitle(title: string, requestKey: string): string {
  const id = `ref ${hex(sha256(new TextEncoder().encode(requestKey))).slice(0, 10)}`;
  return title.endsWith(id) ? title : `${title} · ${id}`;
}

/**
 * P1f (section E): does a device document title look like one this bridge generated ("AI response
 * · … · ref 0123456789")? For the watcher (Agent 1/5): such documents are never activation input,
 * whatever they contain. A title is user-editable, so this is a filter, not an authorization proof;
 * the durable answer is an origin marker in the device contract (proposal, not implemented here).
 */
export function isGeneratedDocumentTitle(displayName: string): boolean {
  const t = String(displayName).normalize('NFKC').trim();
  return GENERATED_KINDS.some((k) => t.startsWith(k + ' ·')) && /· ref [0-9a-f]{10}$/.test(t);
}

const RESPONSE_KIND = 'ai-response';
const STYLES: readonly unknown[] = ['concise', 'detailed', 'tutoring'];
const isStr = (x: unknown, max: number) => typeof x === 'string' && x.length <= max;
/** Strict schema check of a stored composed response (after its envelope was verified). */
export function validComposedResponse(v: unknown, key: string): v is ComposedResponse {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false;
  const r = v as Record<string, unknown>;
  if (Object.keys(r).sort().join(',') !== 'blocks,provenance,requestKey,style,title,v,warnings') return false;
  if (r.v !== 1 || r.requestKey !== key || !isStr(r.title, 300) || !STYLES.includes(r.style)) return false;
  if (!Array.isArray(r.warnings) || r.warnings.length > 200 || !r.warnings.every((w) => isStr(w, 2_000))) return false;
  const p = r.provenance as Record<string, unknown> | null;
  if (typeof p !== 'object' || p === null || Object.keys(p).sort().join(',') !== 'llm,recognition,recognizer,verified') return false;
  if (!isStr(p.recognizer, 200) || (p.recognition !== 'mock' && p.recognition !== 'real') || !(p.llm === null || isStr(p.llm, 200)) || typeof p.verified !== 'boolean') return false;
  if (!Array.isArray(r.blocks) || r.blocks.length > 5_000) return false;
  return r.blocks.every((b) => {
    if (typeof b !== 'object' || b === null) return false;
    const x = b as Record<string, unknown>;
    switch (x.type) {
      case 'heading': case 'paragraph': case 'notice': return isStr(x.text, 100_000);
      case 'latex': return isStr(x.latex, 100_000);
      case 'source': return isStr(x.source, 100) && isStr(x.label, 1_000);
      case 'plot': return typeof x.plot === 'object' && x.plot !== null;
      case 'figure': return typeof x.figure === 'object' && x.figure !== null;
      case 'transcript': return Array.isArray(x.lines) && x.lines.every((l) => typeof l === 'object' && l !== null && isStr((l as { text?: unknown }).text, 100_000) && typeof (l as { uncertain?: unknown }).uncertain === 'boolean');
      default: return false;
    }
  });
}

export function createResponseStore(store: PrivateStore): ResponseStore {
  async function opened(k: string): Promise<{ ok: true; value: ComposedResponse } | { ok: false; problem: IntegrityProblem; bytes: number }> {
    let bytes: Uint8Array | null;
    try { bytes = await store.get('activation', respKey(k)); } catch { return { ok: false, problem: 'missing', bytes: 0 }; }
    const r = openRecord(bytes, RESPONSE_KIND, respKey(k));
    if (!r.ok) return { ok: false, problem: r.problem, bytes: bytes?.length ?? 0 };
    return validComposedResponse(r.value, k) ? { ok: true, value: r.value } : { ok: false, problem: 'schema', bytes: bytes!.length };
  }
  return {
    // P1f (S-3): sealed with a checksummed envelope; see recordIntegrity.ts for what it does not cover.
    async save(r) {
      if (!validComposedResponse(r, r.requestKey)) throw new TypeError('refusing to store an invalid response record');
      await store.put('activation', respKey(r.requestKey), sealRecord(RESPONSE_KIND, respKey(r.requestKey), r));
    },
    async load(k) {
      const r = await opened(k);
      return r.ok ? r.value : null;
    },
    async inspect(k) {
      const r = await opened(k);
      if (r.ok) return { state: 'ok' };
      return r.problem === 'missing' ? { state: 'missing' } : { state: 'corrupt', problem: r.problem, bytes: r.bytes };
    },
    // Delivered responses are deleted: the private store keeps no more than it needs.
    async remove(k) {
      await store.delete('activation', respKey(k)); await store.delete('activation', pdfKey(k)); await store.delete('activation', hashKey(k));
      for (let n = 1; n <= MAX_TOKENS; n++) await store.delete('activation', `att-${n}-${k}`);
      await store.delete('activation', evKey(k));
    },
    async markCancelled(k, reason) {
      await store.putIfAbsent('activation', cancelKey(k), new TextEncoder().encode(reason));
    },
    async cancelled(k) {
      try { return (await store.get('activation', cancelKey(k))) !== null; } catch { return true; } // unreadable: fail closed
    },
    async recordEvidence(k, ev) {
      // The first evidence is kept: later passes never overwrite what was found first.
      await store.putIfAbsent('activation', evKey(k), new TextEncoder().encode(JSON.stringify(ev)));
    },
    async evidence(k) {
      try {
        const b = await store.get('activation', evKey(k));
        if (b === null) return null;
        const v = JSON.parse(new TextDecoder().decode(b)) as DeliveryEvidence;
        return v.v === 1 && typeof v.reason === 'string' ? v : null;
      } catch { return null; }
    },
    async pdfFacts(k) {
      const [b, h] = [await store.get('activation', pdfKey(k)), await store.get('activation', hashKey(k))];
      const expected = h === null ? null : new TextDecoder().decode(h).slice(0, 64);
      return { expectedSha256: expected !== null && /^[0-9a-f]{64}$/.test(expected) ? expected : null, actualSha256: b === null ? null : hex(sha256(b)), bytes: b === null ? null : b.length };
    },
    putIfAbsentToken: (name, value) => store.putIfAbsent('activation', name, new TextEncoder().encode(value.slice(0, 40))),
    async readToken(name) {
      const b = await store.get('activation', name);
      return b === null ? null : new TextDecoder().decode(b).slice(0, 40);
    },
    dropToken: (name) => store.delete('activation', name),
    async savePdf(k, pdf) {
      // The hash is written first and never replaced, so the first bytes stay the reference.
      const fresh = await store.putIfAbsent('activation', hashKey(k), new TextEncoder().encode(hex(sha256(pdf))));
      if (fresh) await store.put('activation', pdfKey(k), pdf);
    },
    async loadPdf(k) {
      return (await check(k)).bytes;
    },
    async pdfState(k) {
      return (await check(k)).state;
    },
  };
  async function check(k: string): Promise<{ state: 'missing' | 'ok' | 'corrupt'; bytes: Uint8Array | null }> {
    const [b, h] = [await store.get('activation', pdfKey(k)), await store.get('activation', hashKey(k))];
    if (b === null && h === null) return { state: 'missing', bytes: null };
    if (b === null || h === null || b.length < 8 || b.length > MAX_STORED_PDF) return { state: 'corrupt', bytes: null };
    if (String.fromCharCode(...b.subarray(0, 5)) !== '%PDF-' || new TextDecoder().decode(h) !== hex(sha256(b))) return { state: 'corrupt', bytes: null };
    return { state: 'ok', bytes: b };
  }
}

export interface ReconcileRequest extends Pick<UploadRequest, 'requestKey' | 'title'> {
  /** Stable response id: equal to requestKey, named explicitly for listings keyed by response. */
  readonly responseId: string;
  /** SHA-256 (hex) of the stored bytes that were attempted, or null when they cannot be read. */
  readonly contentHash: string | null;
}

/** What the transport guarantees. Declared by Agent 1; never assumed. */
export interface DeliveryGuarantees {
  /**
   * True only when duplicate prevention for a repeated requestKey is ESTABLISHED for this
   * transport (e.g. a durable upload journal plus a device-side check). The physical reMarkable
   * is not known to support idempotent uploads; the mock device's idempotency is simulated.
   */
  readonly idempotentUploads: boolean;
}

const ISSUED_GUARANTEES = new WeakSet<object>();
let guaranteeIssuerClaimed = false;
/**
 * P1f follow-up (Agent 6 S6-I05c; Agent 5 J-3): a port's own `idempotentUploads: true` is NOT
 * trusted. Guarantees count only when issued by the one issuer of this process, which Agent 1's
 * transport claims at start-up once duplicate safety is established for the device (recorded
 * evidence, contract C-S3-6). Issued guarantees are frozen and recognized by object identity; a
 * second claim throws. LIMIT: in one process this is not a boundary against code that runs before
 * the transport claims the issuer.
 */
export function claimUploadGuaranteeIssuer(): (g: DeliveryGuarantees) => DeliveryGuarantees {
  if (guaranteeIssuerClaimed) throw new Error('upload-guarantee-issuer-already-claimed');
  guaranteeIssuerClaimed = true;
  return (g) => {
    const issued: DeliveryGuarantees = Object.freeze({ idempotentUploads: g.idempotentUploads === true });
    ISSUED_GUARANTEES.add(issued);
    return issued;
  };
}
/** True only for guarantees issued by the issuer (never a field the port sets itself). */
export function establishedIdempotent(g: DeliveryGuarantees | undefined): boolean {
  return g !== undefined && g !== null && ISSUED_GUARANTEES.has(g) && g.idempotentUploads === true;
}

export type ReconcileResult = 'present' | 'absent' | 'unknown';

/** Agent 1's transport as used by delivery (UploadRequest/uploadPdf from the shared contract). */
export interface DeliveryPort extends Pick<DeviceClient, 'uploadPdf'> {
  /** Omitted, or not issued by claimUploadGuaranteeIssuer, means nothing is guaranteed (fail closed). */
  readonly guarantees?: DeliveryGuarantees;
  /** Read-only check whether the document for a request exists on the device. Optional. */
  /**
   * P1e (Agent 6 S6-I08): besides the human title, the request carries the stable response id (the
   * idempotency key) and the SHA-256 of the exact bytes attempted, so a listing need not match on a
   * title that two responses can share. Both are optional to read; implementations may ignore them.
   */
  reconcile?(request: ReconcileRequest, signal: AbortSignal): Promise<ReconcileResult>;
}

/** Marker a transport sets on an error when the upload provably never left the PC. */
export const UPLOAD_NOT_SENT = 'not-sent';
export function isDefinitelyNotSent(e: unknown): boolean {
  return typeof e === 'object' && e !== null && (e as { uploadOutcome?: unknown }).uploadOutcome === UPLOAD_NOT_SENT;
}
/**
 * T-G1: a resource governor refused the stage at admission, before the renderer or the port ran: an
 * error named 'ResourceRefusal' AND marked not-sent. That is what Agent 7's governed ports throw
 * (governRender, governDelivery: governor.ts ResourceRefusal, marked by ports.ts); a composition root
 * must wrap with those ports, not call the governor's stages directly. Never a permanent failure: a
 * refused render is "not now"; a refused upload is a not-sent attempt that, at the limit, keeps the
 * answer for the owner. A transport's own not-sent failure is not a refusal: at the limit it still fails.
 */
export function isResourceRefusal(e: unknown): boolean {
  return isDefinitelyNotSent(e) && (e as { name?: unknown }).name === 'ResourceRefusal';
}

export type DeliveryStatus =
  | 'delivered' | 'already-present' | 'retry-later' | 'failed' | 'abandoned-locked'
  /** S6-I01: reserved under an earlier lock epoch; abandoned (composed) or held (unknown). */
  | 'abandoned-stale-epoch' | 'held-stale-epoch'
  /** S6-I04/I05/I06: an explicit owner decision is required (resolveUnknown); nothing is uploaded. */
  | 'needs-owner'
  /** S6-D06: another coordinator owns this attempt. */
  | 'owned-elsewhere'
  /** Ambiguous outcome held: no retry until reconciled. */
  | 'needs-reconciliation'
  /** Ambiguous outcome seen while the AI is locked: nothing is uploaded or reconciled. */
  | 'held-locked'
  /** P1e (OD-1): cancelled before anything could be sent; never resumed. */
  | 'abandoned-cancelled';

export interface DeliveryReport {
  readonly requestKey: string;
  readonly status: DeliveryStatus;
  readonly attempts: number;
  /**
   * R9-F01: on a 'needs-owner' report, the request's ledger record is present but cannot be read. It is
   * quarantined: never rendered, uploaded or regenerated, and reported on every pass until the owner restores it.
   * `attempts` is 0 because the count cannot be read.
   */
  readonly reason?: 'unreadable-record';
}

export interface DeliveryOptions {
  readonly engine: ActivationEngine;
  readonly responses: ResponseStore;
  readonly port: DeliveryPort;
  /** Deterministic renderer: the same response always gives the same bytes. */
  readonly render: (response: ComposedResponse) => Uint8Array;
  readonly maxAttempts?: number;
  /** An attempt token older than this with no recorded attempt means a crashed owner (default 10 min). */
  readonly attemptLeaseMs?: number;
  readonly now?: () => Date;
}

export type Resolution = 'present' | 'absent' | 'abandon';

export interface DeliveryCoordinator {
  /** Delivers every pending response, oldest first, one at a time. */
  deliverPending(signal: AbortSignal): Promise<readonly DeliveryReport[]>;
  /**
   * Records an outcome established outside the coordinator (for example the owner confirmed in
   * the PC app whether the document exists). Only for entries in 'delivery-unknown' or
   * 'needs-owner'. 'absent' releases ONE more attempt with the same bytes and key (never beyond
   * maxAttempts, never under a different lock epoch).
   */
  resolveUnknown(requestKey: string, resolution: Resolution): Promise<boolean>;
  /**
   * P1e (OD-1): cancels a response durably. Not yet dispatched → abandoned. Possibly sent
   * (delivery-pending, delivery-unknown, needs-owner) → kept for reconciliation, never retried,
   * and an owner 'absent' release is refused. Generation in progress → the flow abandons it before
   * it is stored. Held for the owner's confirmation (D4) → abandoned, never answered. Returns false
   * for unknown or finished records.
   */
  cancel(requestKey: string): Promise<boolean>;
  /** P1e: the evidence recorded when a record needed the owner (hashes and sizes only). */
  evidence(requestKey: string): Promise<DeliveryEvidence | null>;
}

export function createDeliveryCoordinator(options: DeliveryOptions): DeliveryCoordinator {
  const { engine, responses, port, render } = options;
  const maxAttempts = Math.max(1, Math.min(options.maxAttempts ?? 3, 10));
  const leaseMs = options.attemptLeaseMs ?? 600_000;
  const now = options.now ?? (() => new Date());
  const idempotent = establishedIdempotent(port.guarantees); // S6-I05c: self-declared guarantees are ignored
  const ledger = engine.ledger;
  const store = options.responses;
  let running = false;

  const isCancelled = async (key: string) => (await store.cancelled?.(key)) === true;
  /** #15 (Agent 5): stops the request's started work (an engine without it keeps the marker-only behaviour). */
  const stopStarted = (key: string) => { if (typeof engine.cancelStarted === 'function') engine.cancelStarted(key); };
  const markCancelled = async (key: string, reason: CancelReason) => { await store.markCancelled?.(key, reason); };
  async function needsOwner(key: string, reason: DeliveryEvidence['reason'], attempts: number, override?: Pick<DeliveryEvidence, 'expectedSha256' | 'actualSha256' | 'bytes'>, problem?: IntegrityProblem): Promise<DeliveryReport> {
    const facts = override ?? (await store.pdfFacts?.(key)) ?? { expectedSha256: null, actualSha256: null, bytes: null };
    await store.recordEvidence?.(key, { v: 1, reason, at: now().toISOString(), attempts, ...facts, ...(problem === undefined ? {} : { problem }) });
    await ledger.advance(key, 'needs-owner');
    return { requestKey: key, status: 'needs-owner', attempts };
  }
  async function abandonCancelled(key: string, attempts: number, reason: CancelReason): Promise<DeliveryReport> {
    await markCancelled(key, reason);
    await finish(key, 'abandoned');
    return { requestKey: key, status: 'abandoned-cancelled', attempts };
  }

  async function finish(key: string, state: 'delivered' | 'failed' | 'abandoned'): Promise<void> {
    // R9-F01: the response, its rendered bytes, attempt tokens and evidence are removed only once the ledger shows
    // that the request has ended: this advance ended it, or an earlier one did (rolled forward here, or another
    // coordinator's). A record that cannot be read, or that another coordinator moved on, keeps them: an uncertain
    // request is never deleted, and its tokens still stop a second send after a restore.
    if (await ledger.advance(key, state)) { await store.remove(key); return; }
    const now = await ledger.get(key);
    if (now !== null && TERMINAL_STATES.includes(now.state)) await store.remove(key);
  }

  /** T-G1: a render refused by the resource governor is "not now"; any other render error is a failure. */
  const renderFailure = (e: unknown): 'not-now' | 'failed' => (isResourceRefusal(e) ? 'not-now' : 'failed');

  /** S6-I04/I06: verified bytes, or a reason the owner must decide. Never re-rendered after an attempt. */
  async function bytesFor(key: string, response: ComposedResponse, attempts: number): Promise<Uint8Array | 'pdf-corrupt' | 'pdf-missing-after-attempt' | 'failed' | 'not-now' | { substituted: { expectedSha256: string; actualSha256: string; bytes: number } }> {
    const state = await responses.pdfState(key);
    if (state === 'ok') {
      const stored = await responses.loadPdf(key);
      if (stored === null) return 'pdf-corrupt';
      // P1e (Agent 6 S6-I04b): before ANY attempt nothing has reached the tablet, so the stored bytes
      // are checked against the composed response (rendering is deterministic). Bytes written by
      // another writer are never uploaded: the owner decides (no silent overwrite, no upload).
      if (attempts === 0) {
        let fresh: Uint8Array;
        try { fresh = render(response); } catch (e) { return renderFailure(e); }
        const [e, a] = [hex(sha256(fresh)), hex(sha256(stored))];
        if (e !== a) return { substituted: { expectedSha256: e, actualSha256: a, bytes: stored.length } };
      }
      return stored;
    }
    if (state === 'corrupt') return 'pdf-corrupt';
    if (attempts > 0) return 'pdf-missing-after-attempt';
    let pdf: Uint8Array;
    try { pdf = render(response); } catch (e) { return renderFailure(e); }
    await responses.savePdf(key, pdf);
    return (await responses.loadPdf(key)) ?? 'pdf-corrupt';
  }

  /** S6-I07: only a well-formed result for THIS request counts as delivered. */
  function validResult(r: unknown, key: string): r is UploadResult {
    return typeof r === 'object' && r !== null && ((r as UploadResult).status === 'uploaded' || (r as UploadResult).status === 'already-present')
      && (r as UploadResult).requestKey === key;
  }

  /** Decides what to do with an ambiguous entry: 'upload' it again, or a final report status. */
  async function settleUnknown(key: string, attempts: number, signal: AbortSignal): Promise<'upload' | DeliveryStatus> {
    const cancelledBefore = await isCancelled(key);
    let r: ReconcileResult = 'unknown';
    if (port.reconcile !== undefined) {
      let request: ReconcileRequest | null = null;
      try {
        const facts = await store.pdfFacts?.(key);
        const contentHash = facts?.actualSha256 !== null && facts?.actualSha256 === facts?.expectedSha256 ? facts!.actualSha256 : null;
        request = { requestKey: key, title: deviceTitle((await responses.load(key))?.title ?? '', key), responseId: key, contentHash };
      } catch { request = null; }
      if (request !== null) {
        const query = request;
        // #15: the device is queried only with the lock and epoch checked in the same step as the start.
        const d = await engine.dispatch(key, signal, (s) => callBounded(() => port.reconcile!(query, s), s));
        if (!d.started) {
          // OD-1: a pass cancelled before the query never resumes this record automatically.
          if (d.reason === 'cancelled') { await markCancelled(key, 'during-reconciliation'); return 'needs-reconciliation'; }
          return d.reason === 'locked' ? 'held-locked' : 'held-stale-epoch';
        }
        try { r = await d.result; } catch {
          if (isLockChange(d.signal.reason)) return 'held-locked';
          // #15 (Agent 5): the owner's cancellation stopped the query: kept for reconciliation, never uploaded again.
          if (isCancellation(d.signal.reason)) return 'needs-reconciliation';
          r = 'unknown';
        }
      }
      if (r !== 'present' && r !== 'absent') r = 'unknown';
    }
    if (r === 'present') { await finish(key, 'delivered'); return 'already-present'; }
    // P1e (OD-1): a pass cancelled during reconciliation never resumes this record automatically.
    if (signal.aborted) { await markCancelled(key, 'during-reconciliation'); return 'needs-reconciliation'; }
    // S6-I05: 'absent' is not evidence (the listing can lag behind the device). The owner decides.
    if (r === 'absent') { await store.recordEvidence?.(key, { v: 1, reason: 'reconcile-absent', at: now().toISOString(), attempts, expectedSha256: null, actualSha256: null, bytes: null }); return 'needs-owner'; }
    // Unknown: only a transport that DECLARES established idempotency may be asked again, and
    // never for a cancelled record (OD-1: cancelled responses are not retried).
    if (idempotent && !cancelledBefore) {
      if (attempts >= maxAttempts) return 'needs-reconciliation';
      await ledger.advance(key, 'composed');
      return 'upload';
    }
    return 'needs-reconciliation';
  }

  const tokenKey = (key: string, n: number) => `att-${n}-${key}`;
  /** S6-D06: claims attempt `n` for this coordinator; false if another coordinator holds it. */
  async function claimAttempt(key: string, n: number): Promise<'claimed' | 'owned-elsewhere' | 'stale'> {
    const at = now().toISOString();
    if (await store.putIfAbsentToken(tokenKey(key, n), at)) return 'claimed';
    const other = await store.readToken(tokenKey(key, n));
    const age = other === null ? Number.POSITIVE_INFINITY : now().getTime() - Date.parse(other);
    return Number.isFinite(age) && age < leaseMs ? 'owned-elsewhere' : 'stale';
  }

  async function upload(key: string, signal: AbortSignal): Promise<DeliveryReport> {
    const entry = await ledger.get(key);
    const attemptsBefore = entry?.attempts ?? 0;
    if (entry === null || entry.state !== 'composed') return { requestKey: key, status: 'owned-elsewhere', attempts: attemptsBefore };
    const claim = await claimAttempt(key, attemptsBefore + 1);
    if (claim === 'owned-elsewhere') return { requestKey: key, status: 'owned-elsewhere', attempts: attemptsBefore };
    if (claim === 'stale') {
      // A coordinator claimed this attempt and stopped before recording it: the owner decides.
      return needsOwner(key, 'stale-attempt', attemptsBefore);
    }
    // P1e (OD-1): a durable cancellation wins before anything is loaded or rendered.
    if (await isCancelled(key)) { await store.dropToken(tokenKey(key, attemptsBefore + 1)); return abandonCancelled(key, attemptsBefore, 'requested'); }
    const response = await responses.load(key);
    if (response === null) {
      // P1f (S-3): a missing or corrupt record is never rendered or uploaded. Its content-free
      // evidence is kept and the owner decides (needs-owner); the record itself is not deleted.
      const i = (await responses.inspect?.(key)) ?? { state: 'missing' as const };
      if (i.state === 'ok') return { requestKey: key, status: 'owned-elsewhere', attempts: attemptsBefore }; // replaced meanwhile: next pass
      return needsOwner(key, i.state === 'missing' ? 'response-missing' : 'response-corrupt', attemptsBefore,
        { expectedSha256: null, actualSha256: null, bytes: i.state === 'corrupt' ? i.bytes : null }, i.state === 'corrupt' ? i.problem : 'missing');
    }
    const pdf = await bytesFor(key, response, attemptsBefore);
    if (pdf === 'failed') { await finish(key, 'failed'); return { requestKey: key, status: 'failed', attempts: attemptsBefore }; }
    // T-G1: the render was refused by the resource governor: not now. No attempt was journaled; the
    // claim is released and the answer stays composed for a later pass. A cancellation still wins.
    if (pdf === 'not-now') {
      await store.dropToken(tokenKey(key, attemptsBefore + 1));
      if (signal.aborted || (await isCancelled(key))) return abandonCancelled(key, attemptsBefore, signal.aborted ? 'before-dispatch' : 'requested');
      return { requestKey: key, status: 'retry-later', attempts: attemptsBefore };
    }
    // P1e: corrupt or missing bytes are terminal for automation (needs-owner), with evidence.
    if (pdf === 'pdf-corrupt' || pdf === 'pdf-missing-after-attempt') return needsOwner(key, pdf, attemptsBefore);
    if ('substituted' in pdf) return needsOwner(key, 'pdf-substituted', attemptsBefore, pdf.substituted);
    // Immediately before dispatch: cancellation (OD-1: abandoned, never resumed), lock and epoch (S6-I01b).
    if (signal.aborted || (await isCancelled(key))) {
      await store.dropToken(tokenKey(key, attemptsBefore + 1));
      return abandonCancelled(key, attemptsBefore, signal.aborted ? 'before-dispatch' : 'requested');
    }
    if (!(await engine.authorizedFor(key))) {
      if (await engine.stillUnlocked()) { await finish(key, 'abandoned'); return { requestKey: key, status: 'abandoned-stale-epoch', attempts: attemptsBefore }; }
      await finish(key, 'abandoned');
      return { requestKey: key, status: 'abandoned-locked', attempts: attemptsBefore };
    }
    // Journal semantics: the attempt is recorded BEFORE the transport is called (S6-I03).
    if (!(await ledger.advance(key, 'delivery-pending'))) return { requestKey: key, status: 'owned-elsewhere', attempts: attemptsBefore };
    const attempts = attemptsBefore + 1;
    const upload = { pdf, title: deviceTitle(response.title, key), requestKey: key };
    // #15: after the journal write, the lock, epoch and a durable cancellation are re-checked in the SAME step
    // as the start (engine.dispatch). Refused there, nothing was sent; the journaled attempt stays counted.
    // The port gets the dispatch signal (a lock change tells it to stop); the wait is bounded by the pass
    // signal only, so the port's real outcome is known and reported.
    const d = await engine.dispatch(key, signal, (s) => callBounded(() => port.uploadPdf(upload, s), signal), async () => !(await isCancelled(key)));
    if (!d.started) {
      if (d.reason === 'cancelled') return abandonCancelled(key, attempts, signal.aborted ? 'before-dispatch' : 'requested');
      await finish(key, 'abandoned');
      return { requestKey: key, status: d.reason === 'locked' ? 'abandoned-locked' : 'abandoned-stale-epoch', attempts };
    }
    let result: unknown;
    try {
      result = await d.result;
    } catch (e) {
      // #15: a lock committed while the upload ran and the port stopped. Not sent: abandoned, as a refused
      // start. Otherwise it may have reached the device: held for reconciliation under the existing rules
      // (never retried blindly; never resumed in another epoch without the owner). A pass cancellation that
      // came too is handled below (OD-1).
      if (isLockChange(d.signal.reason) && !signal.aborted) {
        const unlockedAgain = await engine.stillUnlocked();
        if (isDefinitelyNotSent(e)) {
          await finish(key, 'abandoned');
          return { requestKey: key, status: unlockedAgain ? 'abandoned-stale-epoch' : 'abandoned-locked', attempts };
        }
        await ledger.advance(key, 'delivery-unknown');
        return { requestKey: key, status: unlockedAgain ? 'held-stale-epoch' : 'held-locked', attempts };
      }
      // #15 (Agent 5, 7757946386): the owner's cancellation (cancel(), in the lock order) stopped the upload, also
      // one waiting for resource admission. Handled as a pass cancellation (OD-1): not sent → abandoned as
      // cancelled; otherwise kept for reconciliation, never retried.
      const ownerCancelled = isCancellation(d.signal.reason);
      if (isDefinitelyNotSent(e)) {
        // OD-1: cancelled and provably not sent → abandoned; never resumed.
        if (ownerCancelled) return abandonCancelled(key, attempts, 'requested');
        if (signal.aborted) return abandonCancelled(key, attempts, 'before-dispatch');
        if (attempts >= maxAttempts) {
          // T-G1: an upload refused by the resource governor at admission is a not-sent attempt under the
          // existing policy (at most maxAttempts port calls). If the LAST allowed attempt was refused, the
          // answer is kept for the owner, never deleted; a transport's own definite failure still fails it.
          if (isResourceRefusal(e)) return needsOwner(key, 'resource-refused', attempts);
          await finish(key, 'failed');
          return { requestKey: key, status: 'failed', attempts };
        }
        await ledger.advance(key, 'composed');
        return { requestKey: key, status: 'retry-later', attempts };
      }
      // Ambiguous (including cancellation mid-upload): the document may exist on the device.
      // OD-1: a cancelled one is kept for reconciliation and never retried.
      if (signal.aborted || ownerCancelled) await markCancelled(key, 'during-upload');
      await ledger.advance(key, 'delivery-unknown');
      return { requestKey: key, status: idempotent && attempts < maxAttempts && !signal.aborted && !ownerCancelled ? 'retry-later' : 'needs-reconciliation', attempts };
    }
    if (!validResult(result, key)) {
      await ledger.advance(key, 'delivery-unknown');
      return { requestKey: key, status: 'needs-reconciliation', attempts };
    }
    await finish(key, 'delivered');
    return { requestKey: key, status: result.status === 'already-present' ? 'already-present' : 'delivered', attempts };
  }

  return {
    async deliverPending(signal) {
      if (running) return []; // one delivery pass at a time (per coordinator; see S6-D06 tokens)
      running = true;
      try {
        const reports: DeliveryReport[] = [];
        const pending = await ledger.list(['composed', 'delivery-pending', 'delivery-unknown', 'needs-owner']);
        // R9-F01 (Agent 6 R-DEL-6, Codex 2 §4): a record that cannot be read is reported to the owner on every pass,
        // before anything is dispatched, and never dispatched itself. The others proceed (S6-I02).
        for (const key of (await ledger.unreadable?.()) ?? []) reports.push({ requestKey: key, status: 'needs-owner', attempts: 0, reason: 'unreadable-record' });
        for (const { key, entry } of pending) {
          if (signal.aborted) break;
          let state = entry.state;
          // P1e (OD-1): a cancelled record that was never dispatched is abandoned (restart included).
          if (state === 'composed' && (await isCancelled(key))) { reports.push(await abandonCancelled(key, entry.attempts, 'requested')); continue; }
          if (state === 'needs-owner') { reports.push({ requestKey: key, status: 'needs-owner', attempts: entry.attempts }); continue; }
          // Found in delivery-pending at the start of a pass: a previous upload was interrupted
          // (crash or lost confirmation). Its outcome is unknown.
          if (state === 'delivery-pending') {
            // P1e: a crashed owner and a live one look the same from here (no process identity in
            // the store), so the conservative demotion stays: never re-sent, reconciled instead.
            await ledger.advance(key, 'delivery-unknown'); state = 'delivery-unknown';
          }

          // A lock applied before delivery wins: nothing is uploaded or reconciled.
          if (!(await engine.stillUnlocked())) {
            if (state === 'composed') {
              await finish(key, 'abandoned');
              reports.push({ requestKey: key, status: 'abandoned-locked', attempts: entry.attempts });
            } else {
              reports.push({ requestKey: key, status: 'held-locked', attempts: entry.attempts });
            }
            continue;
          }
          // S6-I01: reserved under an earlier epoch (a lock and unlock happened since).
          if (!(await engine.authorizedFor(key))) {
            if (state === 'composed') {
              await finish(key, 'abandoned');
              reports.push({ requestKey: key, status: 'abandoned-stale-epoch', attempts: entry.attempts });
            } else {
              reports.push({ requestKey: key, status: 'held-stale-epoch', attempts: entry.attempts });
            }
            continue;
          }
          if (state === 'delivery-unknown') {
            const next = await settleUnknown(key, entry.attempts, signal);
            if (next !== 'upload') { reports.push({ requestKey: key, status: next, attempts: entry.attempts }); continue; }
          }
          reports.push(await upload(key, signal));
        }
        return reports;
      } finally {
        running = false;
      }
    },

    async resolveUnknown(key, resolution) {
      const entry = await ledger.get(key);
      if (entry === null || (entry.state !== 'delivery-unknown' && entry.state !== 'needs-owner')) return false;
      if (resolution === 'present') { await finish(key, 'delivered'); return true; }
      if (resolution === 'abandon') { await finish(key, 'abandoned'); return true; }
      // OD-1: after a cancellation, even the owner's "send the original bytes again" is refused.
      if (await isCancelled(key)) return false;
      if (entry.attempts >= maxAttempts) { await finish(key, 'failed'); return true; }
      return ledger.advance(key, 'composed');
    },

    // #15: in the lock order (engine.exclusive), so the marker never lands between a dispatch check and its start.
    // Agent 5 (7757946386): work already started for the request (a model or study call, an upload, also one
    // waiting for resource admission, a reconciliation) is told to stop BEFORE the marker is written, as a lock
    // write does; a start that re-checks its signal after an admission wait then refuses.
    cancel(key) { return engine.exclusive(async () => {
      const entry = await ledger.get(key);
      if (entry === null) return false;
      switch (entry.state) {
        case 'held':
          // D4: a command held for the owner's confirmation ends unanswered (marker, then abandoned). Nothing started.
          return engine.holds.cancel(key);
        case 'reserved': case 'processing':
          stopStarted(key);
          await markCancelled(key, 'requested');
          return true;
        case 'composed':
          // Nothing runs here: an upload starts only after 'delivery-pending' is journaled.
          await markCancelled(key, 'after-composition');
          // A concurrent coordinator re-checks the marker before dispatch, and the ledger refuses
          // composed → delivery-pending once this has moved the entry to abandoned.
          await finish(key, 'abandoned');
          return true;
        case 'delivery-pending': case 'delivery-unknown': case 'needs-owner':
          stopStarted(key);
          await markCancelled(key, 'requested');
          return true;
        default:
          return false;
      }
    }); },

    async evidence(key) {
      return (await store.evidence?.(key)) ?? null;
    },
  };
}
