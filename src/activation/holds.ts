// D4 (owner decision OD-I8-2, Agent 2): possible ANSWER commands held for the owner's confirmation
// at the PC. A possible ANSWER is an exact, standalone, single-line "ANSWER" whose only fault is a
// confidence below the threshold, read at POSSIBLE_ANSWER_FLOOR or more. It is held, never answered
// and never discarded, until the owner confirms or declines it at the PC, the source changes, or it
// expires. Thresholds are unchanged and the reading's confidence is never raised.
//
// Binding (register D4): a confirmation names (1) the command occurrence by its ledger identity, (2)
// the question as recognized, by a hash of its text and region, and (3) the document version (the
// export snapshot) the reading came from, plus the notebook, the page, the ANSWER's own confidence and
// the lock epoch. A newer reading of the same command (any new export) re-binds the hold, so a
// confirmation of the earlier reading is refused: a new export needs a new confirmation.
//
// A confirmation answers nothing by itself. It is recorded (owner provenance) and carried out by the
// next pass that reads the command again, and only if that pass reads exactly the reading the owner
// confirmed (the same binding), within CONFIRMATION_TTL_MS, in the same epoch, with nothing locked,
// suspended or cancelled. Any difference voids it: before the AI runs, the flow checks the binding.
//
// Records (namespace 'activation', private store):
//   hold-<ledgerKey>  the reading the owner is shown: the ANSWER's position and confidence and the
//                     question as extracted (bounded). Notebook text, kept to the question only (an
//                     answer is built from the page as read again, never from this record): it is
//                     deleted when the hold ends.
//   hcf-<ledgerKey>   the owner's confirmation and its provenance (action id, time, binding, the
//                     reading's confidence). No content. It is deleted when it is void; once carried
//                     out it stays as the record of the owner's authorization.
//   cxl-<ledgerKey>   the OD-1 cancellation marker, shared with delivery (ai/delivery.ts).
// The ledger entry ('held') stays the only source of truth for the state; a record is checked
// against it and against its own checksum, and anything missing, corrupt or inconsistent fails closed.
import type { BBox, NotebookHandle, PrivateStore, RecognizedBlock, SnapshotRef } from '../contracts/index.ts';
import { isActivationEvent, isRecognitionResult } from '../contracts/index.ts';
import { sha256Hex } from './sha256.ts';

/** D4: an exact ANSWER read at this confidence or more, but below its threshold, is held. */
export const POSSIBLE_ANSWER_FLOOR = 0.3;
/** D4 holds are temporary: counted from the first reading, never extended by a re-reading. */
export const HOLD_TTL_MS = 24 * 60 * 60 * 1000;
/** At most this many commands are held at once (all notebooks); others wait unclaimed. */
export const MAX_HOLDS = 50;
/** Upper bound of one stored reading; a larger one is not held (and never answered). */
export const MAX_HOLD_RECORD_BYTES = 256 * 1024;
/** D4 confirmations are temporary: carried out by a pass within this time of the owner's step, or void. */
export const CONFIRMATION_TTL_MS = 10 * 60 * 1000;

export const HOLD_PREFIX = 'hold-';
export const holdKey = (ledgerKey: string): string => HOLD_PREFIX + ledgerKey;
export const confirmationKey = (ledgerKey: string): string => 'hcf-' + ledgerKey;
/** OD-1 cancellation marker (one definition for activation and delivery). */
export const cancelMarkerKey = (ledgerKey: string): string => 'cxl-' + ledgerKey;

export interface HoldRecord {
  readonly v: 1;
  readonly ledgerKey: string;
  readonly nbKey: string;
  readonly notebook: NotebookHandle;
  readonly pageIndex: number;
  readonly snapshot: SnapshotRef;
  readonly bbox: BBox;
  /** The ANSWER reading's confidence, exactly as the recognizer reported it. */
  readonly confidence: number;
  readonly epoch: string;
  readonly questionHash: string;
  readonly binding: string;
  readonly readAt: string;
  /** The question as extracted from this reading (each block's confidence unchanged). */
  readonly question: readonly RecognizedBlock[];
  /** A newer version of the document was seen but this command could not be read again. */
  readonly stale: boolean;
  /** SHA-256 of every other field (integrity, not authenticity). */
  readonly sum: string;
}

/** Hash of the question as recognized: each block's kind, text and region. */
export function questionHash(question: readonly RecognizedBlock[]): string {
  const r = (n: number) => Math.round(n);
  return sha256Hex(JSON.stringify(['d4-question-v1', ...question.map((b) => [b.kind, b.content, r(b.bbox.x), r(b.bbox.y), r(b.bbox.width), r(b.bbox.height)])]));
}

export interface BindingParts {
  readonly ledgerKey: string;
  readonly nbKey: string;
  readonly pageIndex: number;
  readonly snapshot: string;
  readonly questionHash: string;
  /** The ANSWER reading's confidence: the owner confirms the reading exactly as it was shown. */
  readonly confidence: number;
  readonly epoch: string;
}
export function bindingOf(p: BindingParts): string {
  return sha256Hex(JSON.stringify(['d4-binding-v2', p.ledgerKey, p.nbKey, p.pageIndex, p.snapshot, p.questionHash, p.confidence, p.epoch]));
}

/** Builds a sealed hold record, or null when it would exceed MAX_HOLD_RECORD_BYTES. */
export function sealHold(fields: Omit<HoldRecord, 'v' | 'questionHash' | 'binding' | 'sum'>): Uint8Array | null {
  const qh = questionHash(fields.question);
  const body = {
    v: 1 as const, ledgerKey: fields.ledgerKey, nbKey: fields.nbKey, notebook: fields.notebook, pageIndex: fields.pageIndex,
    snapshot: fields.snapshot, bbox: fields.bbox, confidence: fields.confidence, epoch: fields.epoch, questionHash: qh,
    binding: bindingOf({ ...fields, questionHash: qh }), readAt: fields.readAt, question: fields.question, stale: fields.stale,
  };
  const bytes = new TextEncoder().encode(JSON.stringify({ ...body, sum: sha256Hex(JSON.stringify(body)) }));
  return bytes.length <= MAX_HOLD_RECORD_BYTES ? bytes : null;
}

const HEX64 = /^[0-9a-f]{64}$/;
const blocksValid = (snapshot: string, blocks: unknown): blocks is RecognizedBlock[] => Array.isArray(blocks) && isRecognitionResult({ snapshot, pageIndex: 0, blocks });

/**
 * Decodes and verifies a hold record: shape, checksum, question hash and binding must all agree, and
 * it must belong to `ledgerKey`. Anything else is null (fail closed: not listed, not confirmable).
 */
export function openHold(bytes: Uint8Array | null, ledgerKey: string): HoldRecord | null {
  if (bytes === null) return null;
  let v: HoldRecord;
  try { v = JSON.parse(new TextDecoder().decode(bytes)) as HoldRecord; } catch { return null; }
  if (typeof v !== 'object' || v === null || v.v !== 1 || v.ledgerKey !== ledgerKey) return null;
  const { sum, ...body } = v;
  if (typeof sum !== 'string' || !HEX64.test(sum) || sha256Hex(JSON.stringify(body)) !== sum) return null;
  const event = { kind: 'ANSWER', notebook: v.notebook, snapshot: v.snapshot, pageIndex: v.pageIndex, bbox: v.bbox, confidence: v.confidence, ledgerKey: v.ledgerKey };
  if (!isActivationEvent(event) || typeof v.nbKey !== 'string' || v.nbKey.length === 0 || v.nbKey.length > 512) return null;
  if (typeof v.epoch !== 'string' || v.epoch.length > 80 || typeof v.readAt !== 'string' || Number.isNaN(Date.parse(v.readAt)) || typeof v.stale !== 'boolean') return null;
  if (!blocksValid(v.snapshot, v.question)) return null;
  if (v.questionHash !== questionHash(v.question) || v.binding !== bindingOf(v)) return null;
  return v;
}

export async function readHold(store: PrivateStore, ledgerKey: string): Promise<HoldRecord | null> {
  try { return openHold(await store.get('activation', holdKey(ledgerKey)), ledgerKey); } catch { return null; }
}

/** The owner's confirmation of one held reading (record hcf-<ledgerKey>). */
export interface ConfirmationRecord {
  readonly v: 1;
  readonly ledgerKey: string;
  readonly by: 'owner-pc';
  /** Id of the owner action that confirmed (activation/ownerAction.ts). */
  readonly action: string;
  readonly at: string;
  /** The binding of the reading the owner confirmed. */
  readonly binding: string;
  /** That reading's ANSWER confidence, unchanged (the confirmation is a separate authorization). */
  readonly confidence: number;
  readonly sum: string;
}

export function sealConfirmation(fields: Omit<ConfirmationRecord, 'v' | 'by' | 'sum'>): Uint8Array {
  const body = { v: 1 as const, ledgerKey: fields.ledgerKey, by: 'owner-pc' as const, action: fields.action, at: fields.at, binding: fields.binding, confidence: fields.confidence };
  return new TextEncoder().encode(JSON.stringify({ ...body, sum: sha256Hex(JSON.stringify(body)) }));
}

/** Decodes and verifies a confirmation record of `ledgerKey`; anything else is null (never carried out). */
export function openConfirmation(bytes: Uint8Array | null, ledgerKey: string): ConfirmationRecord | null {
  if (bytes === null) return null;
  let v: ConfirmationRecord;
  try { v = JSON.parse(new TextDecoder().decode(bytes)) as ConfirmationRecord; } catch { return null; }
  if (typeof v !== 'object' || v === null || v.v !== 1 || v.ledgerKey !== ledgerKey || v.by !== 'owner-pc') return null;
  const { sum, ...body } = v;
  if (typeof sum !== 'string' || !HEX64.test(sum) || sha256Hex(JSON.stringify(body)) !== sum) return null;
  if (typeof v.action !== 'string' || !/^[0-9a-f]{32}$/.test(v.action) || typeof v.binding !== 'string' || !HEX64.test(v.binding)) return null;
  if (typeof v.at !== 'string' || Number.isNaN(Date.parse(v.at)) || typeof v.confidence !== 'number' || !Number.isFinite(v.confidence)) return null;
  return v;
}

/** True while `now` is within the confirmation's lifetime. A clock before the confirmation fails closed. */
export function confirmationLive(c: ConfirmationRecord, now: Date): boolean {
  const at = Date.parse(c.at);
  const t = now.getTime();
  return at <= t && t < at + CONFIRMATION_TTL_MS;
}
