// Agent 5 (I2) REFERENCE MODEL, test-only. Unified response lifecycle (K-3/K-4) and
// response identity and upload safety (K-5/K-6). Not production code, not a contract.
// Owners: states up to 'composed' = Agent 2; 'delivery-*' and 'delivered' = Agent 1
// (transport) with Agent 2's coordinator; 'completed' = Agent 2 after Agent 1 confirms.
import { createHash } from 'node:crypto';

export const STATES = [
  'reserved', 'processing', 'composed', 'delivery-pending', 'delivery-unknown', 'delivered',
  'completed', 'failed', 'abandoned', 'suppressed-by-lock', 'no-op', 'pre-existing', 'needs-owner',
] as const;
export type State = typeof STATES[number];
export const TERMINAL: readonly State[] = ['completed', 'failed', 'abandoned', 'suppressed-by-lock', 'no-op', 'pre-existing'];

/** The only allowed edges. 'needs-owner' is non-terminal: only an explicit owner decision leaves it. */
export const TRANSITIONS: Readonly<Record<State, readonly State[]>> = {
  'reserved': ['processing', 'abandoned', 'suppressed-by-lock', 'no-op', 'pre-existing'],
  'processing': ['composed', 'failed', 'abandoned', 'no-op'],
  'composed': ['delivery-pending', 'abandoned', 'failed', 'needs-owner'],
  // I5 (D-23): a cancelled attempt that demonstrably sent nothing is abandoned, never resumed.
  'delivery-pending': ['delivered', 'composed', 'delivery-unknown', 'failed', 'abandoned'],
  'delivery-unknown': ['delivered', 'needs-owner'],
  'needs-owner': ['composed', 'abandoned'],
  'delivered': ['completed'],
  'completed': [], 'failed': [], 'abandoned': [], 'suppressed-by-lock': [], 'no-op': [], 'pre-existing': [],
};

export const sha = (b: Uint8Array | string) => createHash('sha256').update(b).digest('hex');
/** One durable logical identity per response, derived from the ledger key only (never from PDF bytes). */
export const responseIdFor = (ledgerKey: string) => `rsp_${sha(`response-v1|${ledgerKey}`).slice(0, 32)}`;

export interface Entry {
  readonly ledgerKey: string;
  readonly responseId: string;
  readonly epoch: string;              // lock epoch at reservation
  state: State;
  pdf: Uint8Array | null;              // the verified bytes, stored once
  contentHash: string | null;
  attempts: number;                    // upload attempts that may have reached the tablet
  history: State[];
  reason?: string;
  /** I5 (D-23): set once a delivery pass was cancelled for this entry. Never cleared. */
  cancelled?: boolean;
  /** I5: the original ledger key when this entry is an owner-authorized replacement. */
  replaces?: string;
}

export class TransitionError extends Error {}

export function move(e: Entry, to: State, reason?: string): void {
  if (!TRANSITIONS[e.state].includes(to)) throw new TransitionError(`${e.state} -> ${to} is not allowed`);
  e.state = to;
  e.history.push(to);
  if (reason !== undefined) e.reason = reason;
}

export function reserve(ledgerKey: string, epoch: string): Entry {
  return { ledgerKey, responseId: responseIdFor(ledgerKey), epoch, state: 'reserved', pdf: null, contentHash: null, attempts: 0, history: ['reserved'] };
}

// ---- mock tablet: NOT idempotent, ambiguous outcomes, delayed listing -------

export type UploadMode = 'ok' | 'not-sent' | 'lost-confirmation' | 'ambiguous-not-stored';

export class UploadError extends Error {
  readonly uploadOutcome: 'not-sent' | 'unknown';
  constructor(outcome: 'not-sent' | 'unknown') { super(`upload ${outcome}`); this.uploadOutcome = outcome; }
}

export class NonIdempotentTablet {
  readonly documents: { title: string; bytes: Uint8Array; visibleAfterListings: number }[] = [];
  readonly sent: Uint8Array[] = [];
  next: UploadMode[] = [];
  listingDelay = 0;                    // listings that do not yet show a new document
  /** I5: called at the start of a transport call (used to cancel mid-upload). */
  beforeUpload: (() => void) | null = null;
  upload(title: string, bytes: Uint8Array): void {
    this.beforeUpload?.();
    const mode = this.next.shift() ?? 'ok';
    if (mode === 'not-sent') throw new UploadError('not-sent');
    this.sent.push(bytes.slice());
    if (mode !== 'ambiguous-not-stored') this.documents.push({ title, bytes: bytes.slice(), visibleAfterListings: this.listingDelay });
    if (mode !== 'ok') throw new UploadError('unknown');
  }
  /** One listing. Newly stored documents may not be visible yet. */
  list(): string[] {
    const out: string[] = [];
    for (const d of this.documents) { if (d.visibleAfterListings > 0) d.visibleAfterListings--; else out.push(d.title); }
    return out;
  }
}

// ---- coordinator policy (what the contract requires) ------------------------

export interface Policy {
  /** Becomes true only after B3 establishes physical reconciliation semantics. Default false. */
  readonly verifiedAbsenceEstablished: boolean;
  readonly maxNotSentAttempts: number;
}
export const DEFAULT_POLICY: Policy = { verifiedAbsenceEstablished: false, maxNotSentAttempts: 3 };

export interface LockView { locked: boolean; epoch: string }

export const titleFor = (e: Entry) => `AI response ${e.responseId.slice(4, 12)}`;

export function storeComposed(e: Entry, pdf: Uint8Array): void {
  if (e.pdf !== null) throw new TransitionError('response bytes are stored once');
  e.pdf = pdf.slice();
  e.contentHash = sha(pdf);
  move(e, 'composed');
}

/** One delivery attempt. Never re-renders; never retries an unknown outcome. */
export function deliver(e: Entry, tablet: NonIdempotentTablet, lock: LockView, policy: Policy = DEFAULT_POLICY, signal?: AbortSignal): void {
  if (e.state !== 'composed') throw new TransitionError(`deliver from ${e.state}`);
  if (lock.locked || lock.epoch !== e.epoch) { move(e, 'abandoned', 'lock-invalidated'); return; }
  if (signal?.aborted) { e.cancelled = true; move(e, 'abandoned', 'cancelled'); return; }
  if (e.pdf === null || sha(e.pdf) !== e.contentHash) {
    // Corrupt stored bytes: re-rendering is allowed only if no attempt could have reached the tablet.
    move(e, e.attempts === 0 ? 'failed' : 'needs-owner', 'stored-bytes-corrupt');
    return;
  }
  move(e, 'delivery-pending');                      // durable BEFORE the transport is called
  e.attempts++;
  try {
    tablet.upload(titleFor(e), e.pdf);
    move(e, 'delivered');
  } catch (err) {
    if (signal?.aborted) e.cancelled = true;
    if (err instanceof UploadError && err.uploadOutcome === 'not-sent') {
      e.attempts--;                                   // definitely never reached the tablet
      // I5 (D-23): a cancelled delivery is never resumed by a later pass.
      if (e.cancelled === true) { move(e, 'abandoned', 'cancelled-not-sent'); return; }
      if (e.history.filter((s) => s === 'delivery-pending').length >= policy.maxNotSentAttempts) move(e, 'failed', 'not-sent-limit');
      else move(e, 'composed', 'not-sent');
    } else {
      move(e, 'delivery-unknown', 'ambiguous');
    }
  }
}

/** Restart: nothing in flight is regenerated, nothing ambiguous is retried. */
export function recover(e: Entry): void {
  if (e.state === 'reserved' || e.state === 'processing') move(e, 'abandoned', 'crash-before-compose');
  else if (e.state === 'delivery-pending') move(e, 'delivery-unknown', 'crash-during-delivery');
}

export type ReconcileEvidence = 'present' | 'absent-immediate-listing' | 'absent-verified' | 'unknown';

export function reconcile(e: Entry, evidence: ReconcileEvidence, policy: Policy = DEFAULT_POLICY): void {
  if (e.state !== 'delivery-unknown') throw new TransitionError(`reconcile from ${e.state}`);
  if (evidence === 'present') { move(e, 'delivered', 'reconciled-present'); return; }
  // An immediate listing that does not show the document is NOT evidence of failure.
  if (evidence === 'absent-verified' && policy.verifiedAbsenceEstablished) { move(e, 'needs-owner', 'verified-absent'); return; }
  // otherwise: stays delivery-unknown
}

/** Only an explicit owner decision may authorize another upload of the ORIGINAL bytes. */
export function ownerDecision(e: Entry, decision: 'retry-original-bytes' | 'abandon'): void {
  // I5 (D-23): after a cancelled delivery even the owner does not resume the old record. The record
  // is left as it is (an unknown outcome stays preserved for reconciliation); a replacement needs a
  // NEW explicit owner-authorized request (replacementRequest below).
  if (decision === 'retry-original-bytes' && e.cancelled === true) throw new TransitionError('cancelled delivery: a replacement needs a new owner-authorized request');
  if (e.state === 'delivery-unknown') move(e, 'needs-owner', 'owner-review');
  if (decision === 'abandon') { move(e, 'abandoned', 'owner'); return; }
  if (e.pdf === null || sha(e.pdf) !== e.contentHash) throw new TransitionError('original bytes unavailable: retry refused');
  move(e, 'composed', 'owner-authorized');           // then deliver(): lock and epoch are re-checked
}

/**
 * I5 (D-23): a replacement response for an entry whose delivery did not happen. Requires an explicit
 * owner authorization id; the replacement key is derived from the original key and that id, so the
 * same authorization can reserve at most one replacement (duplicate prevention through the ledger's
 * reserve-if-absent). Refused while delivery may have occurred (unknown), or once delivered.
 */
export function replacementRequest(original: Entry, ownerAuthorizationId: string, epoch: string): Entry {
  if (!/^[a-z0-9][a-z0-9_-]{7,63}$/.test(ownerAuthorizationId)) throw new TransitionError('owner authorization id required');
  const demonstrablyNotDelivered = original.state === 'abandoned' || original.state === 'failed'
    || (original.state === 'needs-owner' && original.reason === 'verified-absent');
  if (!demonstrablyNotDelivered) throw new TransitionError(`replacement refused while the original is ${original.state}`);
  if (original.state === 'abandoned' && original.attempts > 0) throw new TransitionError('replacement refused: an attempt may have reached the tablet');
  const r = reserve(`${original.ledgerKey}|replacement|${ownerAuthorizationId}`, epoch);
  r.replaces = original.ledgerKey;
  return r;
}

export function complete(e: Entry): void { move(e, 'completed'); }
