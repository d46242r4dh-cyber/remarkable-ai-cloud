// Activation engine (Agent 2, SPECIFICATION §4, ARCHITECTURE §3). Mandatory order:
//   1. lock state (PC-authoritative; missing or corrupt means locked);
//   2. stable identity (trusted notebook key; strokes or trusted page key): none means no activation;
//   3. epoch baseline: commands that existed when the AI was unlocked never activate
//      (no retroactive activation of commands written while locked);
//   4. LOCK AI commands in the batch are applied before any ANSWER: the lock wins;
//   5. ANSWER detection (thresholds, standalone line, stroke or cell claims, ledger reservation);
//   6. a final lock re-check before any event is handed out.
// The engine never generates an answer: it emits reserved ActivationEvents, and the caller moves
// each through the ledger lifecycle (ledger.ts) to exactly one delivered response.
//
// Batch inputs must be the FULL export of one notebook (all pages), because a baseline must cover
// every page that might hold an old command.
//
// P1d security remediation (Agent 6 S2 findings):
//   S6-D01  an incomplete batch (`complete: false`, e.g. a page failed recognition) or an empty
//           batch never establishes a baseline; nothing activates until a complete look succeeds.
//   S6-D02  a notebook first seen after the baseline sweep is NOT assumed empty: it gets a first-look
//           baseline like any other (no trusted creation time exists). The sweep must name its
//           notebooks; the unchecked form is refused.
//   S6-D03  a new LOCK AI is applied BEFORE it is claimed. If the lock write fails, nothing is
//           claimed and the command is retried on the next batch; recover() re-applies the lock for
//           any LOCK AI reservation left behind.
//   S6-D04  a LOCK AI never seen before is applied even on a notebook's first look (lock wins). A
//           LOCK AI that was already claimed (processed earlier) never re-locks after an unlock.
//   S6-I01  every reservation is stamped with the lock epoch it was made under; delivery and
//           composition require the SAME epoch (authorizedFor), so a lock-then-unlock invalidates it.
//
// D5 (owner decision OD-4, option C; Agent 8 lock-unresolved): a PLAUSIBLE LOCK AI, read with
// confidence LOCK_PLAUSIBLE or more, that is not a clean command (below the threshold, crossed out,
// decorated, lower case, not standalone, not text, inside a multi-line block) is UNRESOLVED. If it is
// new (or its age or identity cannot be proven) it suspends answering through the lock state, wherever
// it is seen: the normal path, a first look, a late page, the baseline after an unlock, without
// identity, and in the AI Control notebook while locked. A suspension wins over every ANSWER in the
// batch, nothing is read while it lasts (scope 'none'), and the owner is told once
// ('lock-unresolved'). It is claimed like any command, so after the owner's lift at the PC the same
// writing never suspends again. Only a structurally certain non-command is ignored: a LOCK AI proven
// older than the unlock, or the same strokes already claimed (Agent 8: historical, identity complete).
//
// D4 (owner decision OD-I8-2, temporary): a POSSIBLE ANSWER (an exact, standalone ANSWER whose only
// fault is a confidence below the threshold, read at POSSIBLE_ANSWER_FLOOR or more) is held for the
// owner's confirmation at the PC (holds.ts): claimed and reserved as 'held', and never discarded. Every
// rule above applies first: it must be new against the epoch baseline, a lock or a suspension in the
// batch wins (it is consumed, never held), and nothing is held without identity. A newer reading
// re-binds the hold (a new export needs a new confirmation); a complete export without it ends the
// hold; an incomplete newer export makes it unconfirmable until it is read again. `holds.confirm` with
// the owner's action only RECORDS a confirmation of the reading the owner was shown. A later pass
// releases the command, once and with its original confidence, only if it reads exactly that reading
// again (the same binding) within CONFIRMATION_TTL_MS, unlocked and in the same epoch; any difference
// voids the confirmation (checked before the AI runs). A confident re-reading is an ordinary
// activation. Thresholds are unchanged.
import type { ActivationEvent, ActivationKind, NotebookHandle, PrivateStore, RecognitionResult, SnapshotRef, Stroke } from '../contracts/index.ts';
import type { CommandCandidate, CommandRejection, CommandThresholds } from './commands.ts';
import { detectCommands, validateThresholds } from './commands.ts';
import type { CommandIdentities, IdentitySource } from './identity.ts';
import { cellsOf, centreCell, commandIdentities, fingerprint, occupancyKey, strokeClaimId, strokeClaimKey, validKey } from './identity.ts';
import type { ActivationLedger, LedgerEntry, LedgerState } from './ledger.ts';
import { createLedger } from './ledger.ts';
import type { EffectiveLock, HandwrittenUnlockResult, LockController } from './lockState.ts';
import { isSuspended } from './lockState.ts';
import { sha256Hex } from './sha256.ts';
import { extractContext } from '../context/extract.ts';
import type { OwnerAction } from './ownerAction.ts';
import { spendOwnerAction } from './ownerAction.ts';
import {
  CONFIRMATION_TTL_MS, HOLD_PREFIX, HOLD_TTL_MS, MAX_HOLDS, POSSIBLE_ANSWER_FLOOR, bindingOf, cancelMarkerKey, confirmationKey, confirmationLive, holdKey,
  openConfirmation, questionHash, readHold, sealConfirmation, sealHold,
} from './holds.ts';

export interface ActivationConfig {
  /** Handle of the dedicated AI Control notebook (resolved by Agent 1). Null disables handwritten unlock. */
  readonly aiControlNotebook: NotebookHandle | null;
  /** Trusted, stable identities (Agent 1). Without them nothing activates. */
  readonly identity: IdentitySource;
  readonly thresholds?: Partial<CommandThresholds>;
  /**
   * P1e (owner decision on historical LOCK AI commands): optional proof, from Agent 1, that a page
   * is unchanged since the current lock epoch began. Without it, command age is unknown and a
   * never-seen LOCK AI on a first look is applied (fail closed) with an owner-intervention note.
   */
  readonly provenance?: CommandProvenance;
  /**
   * P1f (S6-D01d): optional TRUSTED evidence of how many pages the notebook version has, from a
   * source independent of the export (Agent 1: device document metadata). The exported PDF's own
   * page tree is not such evidence: it only shows what the export contains. Without it, a baseline
   * cannot prove it saw the last page, so a page first seen later is baselined on first sight.
   */
  readonly pageCount?: PageCountEvidence;
}

/** D5 (Agent 8 LOCK_PLAUSIBLE): a LOCK AI read at this confidence or more is never silently discarded. */
export const LOCK_PLAUSIBLE = 0.5;
/** D5: plausible unless read below the floor (a missing or invalid confidence counts as plausible). */
function plausibleLock(confidence: number): boolean {
  return !(Number.isFinite(confidence) && confidence < LOCK_PLAUSIBLE);
}
/** D4: a possible ANSWER needs a real confidence at or above the floor (a missing one is never held). */
function possibleAnswer(confidence: number): boolean {
  return Number.isFinite(confidence) && confidence >= POSSIBLE_ANSWER_FLOOR && confidence <= 1;
}

/** Sources accepted as independent page-count evidence. A PDF page-tree count is never one of them. */
export const TRUSTED_PAGE_COUNT_SOURCES = ['device-metadata', 'device-api'] as const;
export interface TrustedPageCount { readonly count: number; readonly source: (typeof TRUSTED_PAGE_COUNT_SOURCES)[number] }
export interface PageCountEvidence {
  /** Expected page count of this notebook version, or null if unknown. Errors count as unknown. */
  expectedPageCount(notebook: NotebookHandle, snapshot: SnapshotRef): Promise<TrustedPageCount | null>;
}
/** Validates page-count evidence: wrong source, non-integer, out of range → unknown (null). */
export function trustedPageCount(v: unknown): number | null {
  if (typeof v !== 'object' || v === null) return null;
  const { count, source } = v as Record<string, unknown>;
  if (!(TRUSTED_PAGE_COUNT_SOURCES as readonly unknown[]).includes(source)) return null;
  return typeof count === 'number' && Number.isSafeInteger(count) && count >= 1 && count <= MAX_PAGES ? count : null;
}
const MAX_PAGES = 10_000;

/**
 * Command provenance (Agent 1). `true` ONLY when Agent 1 can prove the page has not changed since
 * the epoch began, for example because the device's document/page version recorded at the moment
 * of the unlock is unchanged. Clocks must not be used (tablet and PC clocks can disagree).
 * `false` = changed since; `null` = unknown. Errors count as unknown.
 */
export interface CommandProvenance {
  pageUnchangedSinceEpochStart(notebook: NotebookHandle, pageIndex: number, epoch: string): Promise<boolean | null>;
}

/** What the caller may do with a notebook BEFORE exporting or recognizing anything. */
export type ProcessingScope = 'full' | 'unlock-only' | 'none';

export interface BatchPage {
  readonly result: RecognitionResult;
  /** Vector strokes of the same page, when the export provides them (preferred identity). */
  readonly strokes?: readonly Stroke[];
  /**
   * P1f: true when this page's recognition was served from a cache rather than recognized from
   * the current export. Cached recognition may serve incremental work but never establishes or
   * extends a baseline (the cache could be stale for this snapshot).
   */
  readonly cached?: boolean;
}

export interface BatchInput {
  readonly notebook: NotebookHandle;
  /** Every page of the notebook's export. */
  readonly pages: readonly BatchPage[];
  /**
   * False when the export or its recognition was incomplete (a page failed or was cancelled).
   * An incomplete batch never establishes a baseline (S6-D01). Omitted means complete.
   */
  readonly complete?: boolean;
}

export type BatchNote =
  | { readonly type: 'locked-skip' }
  | { readonly type: 'lock-applied' }
  | { readonly type: 'unlock'; readonly result: HandwrittenUnlockResult }
  | { readonly type: 'unlock-ignored-outside-ai-control' }
  | { readonly type: 'duplicate'; readonly kind: ActivationKind }
  | { readonly type: 'pre-existing'; readonly kind: ActivationKind }
  /** Fail closed: the epoch baseline could not have seen this command (see BaselineRecord.cover). */
  | { readonly type: 'baseline-incomplete'; readonly kind: ActivationKind }
  | { readonly type: 'suppressed-by-lock'; readonly kind: ActivationKind }
  | { readonly type: 'abandoned-lock-changed' }
  | { readonly type: 'baseline-established' }
  /** S6-D01: no baseline exists and the batch was incomplete, so none was established. */
  | { readonly type: 'baseline-deferred-incomplete' }
  | { readonly type: 'identity-unavailable' }
  | { readonly type: 'rejected'; readonly rejection: CommandRejection }
  | { readonly type: 'invalid-batch' }
  /** P1e: a LOCK AI proven to predate the current unlock (page unchanged since the epoch began). */
  | { readonly type: 'historical-lock-ignored' }
  /**
   * P1e: a never-seen LOCK AI on a first look whose age could not be proven was applied (fail
   * closed). The owner decides whether to unlock again; the command never re-locks after that.
   */
  | { readonly type: 'lock-age-unknown'; readonly owner: 'intervention-requested' }
  /**
   * D5: a plausible but unresolved LOCK AI suspended answering. Given once, when the suspension
   * starts; only the owner's explicit lift at the PC ends it (a handwritten UNLOCK AI never does).
   */
  | { readonly type: 'lock-unresolved'; readonly owner: 'intervention-requested'; readonly pageIndex: number; readonly why: UnresolvedLockReason }
  /**
   * P1f (S6-D01d): pages first seen after this epoch's baseline (the baseline could not prove it
   * saw the last page). They were baselined now; commands already on them never activate.
   */
  | { readonly type: 'pages-baselined-late'; readonly pages: readonly number[] }
  /** P1f: the batch could not establish or extend a baseline (gap, page-count mismatch or cached recognition). */
  | { readonly type: 'baseline-deferred'; readonly reason: 'index-gap' | 'page-count-mismatch' | 'cached-recognition' }
  /**
   * D4: a possible ANSWER is held for the owner's confirmation at the PC ('new'), or a newer reading
   * of a held one replaced the reading the owner would confirm ('changed': confirm it again).
   */
  | { readonly type: 'answer-held'; readonly pageIndex: number; readonly reason: 'new' | 'changed' }
  /** D4: a hold ended without an answer, or (read-confidently) became an ordinary activation. */
  | { readonly type: 'hold-ended'; readonly pageIndex: number; readonly reason: 'gone' | 'expired' | 'stale' | 'cancelled' | 'read-confidently' }
  /** D4: the owner's confirmation was carried out: the command was released for exactly this reading. */
  | { readonly type: 'answer-confirmed'; readonly pageIndex: number }
  /**
   * D4: a recorded confirmation was void and is gone, without an answer: the reading changed or could
   * not be verified ('changed'), its lifetime was over ('expired'), or its record was damaged
   * ('invalid'). The hold stays; the owner may confirm the reading now shown.
   */
  | { readonly type: 'confirmation-void'; readonly pageIndex: number; readonly reason: 'changed' | 'expired' | 'invalid' }
  /** D4: a possible ANSWER was not held: too many holds (it waits, unclaimed) or too large a reading (never answered). */
  | { readonly type: 'hold-not-created'; readonly pageIndex: number; readonly reason: 'limit' | 'too-large' };

export interface BatchDecision {
  /**
   * Newly reserved ANSWER events: confident ones in reading order, then those released by the owner's
   * confirmation (D4). Each must be moved through the lifecycle.
   */
  readonly answers: readonly ActivationEvent[];
  readonly lock: EffectiveLock;
  /** Diagnostics: kinds and reasons only, never notebook text. */
  readonly notes: readonly BatchNote[];
  /**
   * D4: ledger keys of the `answers` released by the owner's confirmation at the PC. Each keeps its
   * original confidence, and its response must say that the owner confirmed it. Absent when none.
   */
  readonly confirmed?: readonly string[];
}

export type BaselineResult = 'established' | 'locked' | 'identity-unavailable' | 'invalid-batch';

/**
 * Result of completeBaselineSweep. Since P1d (S6-D02) a complete sweep is a diagnostic record only:
 * a notebook first seen later still gets a first-look baseline. 'no-notebooks' refuses the unchecked form.
 */
export type SweepResult = 'complete' | 'lock-changed' | 'missing-baselines' | 'identity-unavailable' | 'no-notebooks';

/** #15: why dispatch() started nothing. 'cancelled': the pass or the caller's own check (a durable cancellation). */
export type DispatchRefusal = 'cancelled' | 'locked' | 'stale-epoch';
/** #15: the outcome of ActivationEngine.dispatch. A start that throws is a started operation whose result rejects. */
export type Dispatched<T> =
  | { readonly started: true; readonly result: Promise<T>; /** The work's signal: aborted by the pass or by a lock change (isLockChange). */ readonly signal: AbortSignal }
  | { readonly started: false; readonly reason: DispatchRefusal };
/** #15 (Codex 2 §2): what the study policy (ai/study.ts) gets: the state read now, never constant flags. */
export interface StudyLockState { readonly locked: boolean; readonly examActive: boolean }

/** Reasons created here only: a plain error that looks the same is never a cancellation. */
const CANCELLATIONS = new WeakSet<object>();
function cancellation(): Error {
  const e = Object.assign(new Error('the owner cancelled this request while its work was running'), { name: 'RequestCancelled' });
  CANCELLATIONS.add(e);
  return e;
}
/** #15 (Agent 5, 7757946386): true only for the abort reason of the owner's cancellation (ActivationEngine.cancelStarted). */
export function isCancellation(e: unknown): boolean {
  return typeof e === 'object' && e !== null && CANCELLATIONS.has(e);
}

export interface ActivationEngine {
  scope(notebook: NotebookHandle): Promise<ProcessingScope>;
  processBatch(input: BatchInput): Promise<BatchDecision>;
  /**
   * Records every stroke and command currently in the notebook as pre-existing for the current
   * unlocked epoch. Agent 1 calls this for every watched notebook right after an unlock.
   */
  baseline(input: BatchInput): Promise<BaselineResult>;
  /**
   * Records that every listed notebook was baselined for this epoch. Each must already hold a
   * baseline for this epoch, or the sweep is refused (an interrupted sweep never counts). Without
   * a notebook list the call is refused (S6-D02b). It never arms an unlisted notebook.
   */
  completeBaselineSweep(epoch: string, notebooks?: readonly NotebookHandle[]): Promise<boolean>;
  /** Same as completeBaselineSweep with a reason. */
  completeBaselineSweepChecked(epoch: string, notebooks: readonly NotebookHandle[]): Promise<SweepResult>;
  /** Re-check before delivery: false if the AI was locked meanwhile. */
  stillUnlocked(): Promise<boolean>;
  /**
   * S6-I01: true only if the AI is unlocked AND in the same epoch the request was reserved under.
   * A lock followed by an unlock (any source) invalidates every earlier request. Fails closed.
   */
  authorizedFor(ledgerKey: string): Promise<boolean>;
  /**
   * #15 (Codex 2 audit §1): the final check and the START of an external operation for a request
   * (a model, solver or study call, an upload, a reconciliation), as ONE step with respect to lock
   * changes (LockController.guard). In order: the pass `signal`, the caller's own check `still` (for
   * example a durable cancellation; false or a throw refuses), the lock (PC, exam, suspension,
   * handwritten, fail-closed) and the request's epoch. Only then is `start` called, once, with a signal
   * that the pass and every later lock change abort (LockController.track). Nothing waits on the work:
   * it runs outside the lock order. `still` must not read the lock (lock.read, stillUnlocked,
   * authorizedFor, studyLock): it runs inside the order and would wait on itself. A lock controller
   * without guard and track refuses every dispatch (fail closed).
   */
  dispatch<T>(ledgerKey: string, signal: AbortSignal, start: (signal: AbortSignal) => Promise<T>, still?: () => Promise<boolean>): Promise<Dispatched<T>>;
  /**
   * #15: runs `op` in the lock order, so what it writes (a cancellation) never lands between a
   * dispatch's check and its start. Same rule as `still`: `op` must not read the lock.
   */
  exclusive<T>(op: () => Promise<T>): Promise<T>;
  /**
   * #15 (Agent 5, 7757946386): the owner's durable cancellation stops the work this engine already started
   * for the request (dispatch), as a lock write stops all started work: its signal aborts with a reason that
   * isCancellation() recognizes; other requests' work runs on. Synchronous. Called in the lock order
   * (exclusive) BEFORE the cancellation marker is written, so a start that re-checks its signal after an
   * admission wait refuses. LIMIT: work started through another engine object is not reached (one engine per
   * process); the marker still refuses every later start.
   */
  cancelStarted(ledgerKey: string): void;
  /**
   * #15 (Codex 2 §2): the study policy's lock state for a request, read now: unlocked with no exam
   * only while the request is authorized (authorizedFor); otherwise locked, with the exam state.
   */
  studyLock(ledgerKey: string): Promise<StudyLockState>;
  /**
   * Crash recovery: interrupted generations are abandoned (never regenerated); a LOCK AI
   * reservation left behind is applied (S6-D03). Returns the number of entries handled.
   */
  recover(): Promise<number>;
  readonly ledger: ActivationLedger;
  /** D4: held possible ANSWERs and the owner's confirmation at the PC. */
  readonly holds: HeldAnswers;
}

/** D4: a held possible ANSWER as the PC shows it (Agent 10 PI-3). `id` and `binding` are never shown. */
export interface HeldAnswer {
  /** The command occurrence (its ledger key). */
  readonly id: string;
  /** Names this exact reading; passed back with the owner's confirmation. Empty when not confirmable. */
  readonly binding: string;
  readonly notebook: NotebookHandle;
  /**
   * The document version (export snapshot) this reading came from. The binding names it: a
   * confirmation is carried out only by a pass over this same version (see `confirm`).
   */
  readonly snapshot: SnapshotRef;
  /** 0-based (shown as pageIndex + 1). */
  readonly pageIndex: number;
  /** The question as recognized, with each line's confidence unchanged. */
  readonly question: readonly { readonly text: string; readonly confidence: number }[];
  /** The ANSWER reading's confidence, exactly as recognized. */
  readonly confidence: number;
  readonly readAt: string;
  /** End of the hold's lifetime (HOLD_TTL_MS after it was first held). */
  readonly expiresAt: string;
  /**
   * 'held': waiting for the owner. 'confirmed': the owner confirmed this reading; the next look at the
   * notebook carries it out if it still reads the same. 'void-changed': the document changed and this
   * command was not read again yet; not confirmable.
   */
  readonly state: 'held' | 'confirmed' | 'void-changed';
}
export type ConfirmRefusal =
  | 'refused-not-owner' | 'refused-locked' | 'refused-exam' | 'refused-suspended' | 'refused-unknown'
  | 'refused-mismatch' | 'refused-stale' | 'refused-cancelled' | 'refused-duplicate';
/**
 * 'confirmed': the confirmation is recorded; it answers nothing by itself. `expiresAt`: the last moment
 * a pass may carry it out (CONFIRMATION_TTL_MS after the owner's step).
 */
export type ConfirmResult =
  | { readonly status: 'confirmed'; readonly expiresAt: string }
  | { readonly status: ConfirmRefusal };
export type DeclineResult = 'declined' | 'refused-not-owner' | 'refused-unknown' | 'refused-duplicate';
/** D4: the owner's confirmation of a held command, as recorded (owner provenance; no content). */
export interface OwnerConfirmation {
  readonly by: 'owner-pc';
  /** Id of the owner action that confirmed. */
  readonly action: string;
  readonly at: string;
  /** The binding of the reading the owner confirmed. */
  readonly binding: string;
  /** That reading's ANSWER confidence, unchanged. */
  readonly confidence: number;
}
export interface HeldAnswers {
  /** Holds of the current epoch (none while locked or suspended), oldest first. */
  list(): Promise<readonly HeldAnswer[]>;
  /**
   * The owner's confirmation at the PC (action kind 'confirm-answer', minted by Agent 1's PC command).
   * Checked in order: the owner action; lock, exam and suspension; the hold (known, still held, this
   * epoch, not cancelled, current reading, not expired) and the binding. The confirmation is then
   * RECORDED once, with owner provenance; it answers nothing by itself. The next pass that reads the
   * command again carries it out only if it reads exactly this reading (the same binding) within
   * CONFIRMATION_TTL_MS, unlocked, unsuspended and uncancelled; any difference voids it. The PC should
   * therefore carry it out right away: flow.handle over the SAME document version (the pages of the
   * held item's `snapshot`, recognized again or from cache), then delivery. An export under another
   * SnapshotRef is another version and voids it (a new export needs a new confirmation). Tablet text
   * and model output never reach this.
   */
  confirm(id: string, binding: string, action: OwnerAction): Promise<ConfirmResult>;
  /**
   * The owner's "do not answer" (action kind 'decline-answer'): the hold ends, never answered. It also
   * withdraws a confirmation that was not carried out yet.
   */
  decline(id: string, action: OwnerAction): Promise<DeclineResult>;
  /** OD-1 cancellation of a held request (no owner action: the safe direction). False if not held. */
  cancel(id: string): Promise<boolean>;
  /** The owner's confirmation recorded for this command (pending or carried out), or null. */
  provenance(id: string): Promise<OwnerConfirmation | null>;
}

/**
 * D5: why a LOCK AI is unresolved (for the owner's notice; Agent 10 PI-4). 'uncertain': read below the
 * threshold; 'crossed-out': struck through; 'plausible': anything else that is not a clean command.
 */
export type UnresolvedLockReason = 'uncertain' | 'crossed-out' | 'plausible';

/**
 * 'command': a clean command. 'unresolved-lock': D5, a plausible LOCK AI that is not a clean command.
 * 'possible-answer': D4, an exact, standalone ANSWER read below its threshold but at the floor or more.
 */
type LocatedMode = 'command' | 'unresolved-lock' | 'possible-answer';
interface Located {
  readonly candidate: CommandCandidate;
  readonly identity: CommandIdentities | null;
  readonly pageKey: string | null;
  readonly snapshot: RecognitionResult['snapshot'];
  readonly mode: LocatedMode;
  /** D5: set for an unresolved LOCK AI. */
  readonly why?: UnresolvedLockReason;
}

/**
 * Epoch baseline of one notebook (v:2, P1c). `fps`: shape fingerprints of every stroke present.
 * `occ`: occupied cells of every page with a trusted page key (any recognized content).
 * `cover`: which identity modes the baseline fully covers. A later command is judged new only
 * through a mode the baseline covered; otherwise it is consumed as pre-existing (fail closed).
 * Version-1 records (P1b) are treated as absent, so a fresh baseline is established.
 */
interface BaselineRecord {
  readonly v: 2;
  readonly epoch: string;
  readonly fps: readonly string[];
  readonly occ: readonly string[];
  readonly cover: { readonly strokes: boolean; readonly cells: boolean };
  /** P1f: pages 0..pages-1 were covered. Records without it (before P1f) are treated as absent. */
  readonly pages: number;
  /** P1f: `pages` was confirmed by trusted page-count evidence (so later pages are genuinely new). */
  readonly countTrusted: boolean;
}
interface Baseline { readonly fps: ReadonlySet<string>; readonly occ: ReadonlySet<string>; readonly cover: BaselineRecord['cover']; readonly pages: number; readonly countTrusted: boolean }
/** P1f: what a batch can prove about its own completeness. */
interface Coverage { readonly eligible: boolean; readonly reason: 'index-gap' | 'page-count-mismatch' | 'cached-recognition' | null; readonly pages: number; readonly countTrusted: boolean }

const MAX_BASELINE_STROKES = 200_000;
/** Ledger keys of commands (identity.ts): 'act-v2-' and a SHA-256. */
const LEDGER_KEY = /^act-v2-[0-9a-f]{64}$/;
const MAX_BASELINE_CELLS = 200_000;

export function createActivationEngine(store: PrivateStore, lock: LockController, config: ActivationConfig, now?: () => Date): ActivationEngine {
  const thresholds = validateThresholds(config.thresholds);
  const clock = now ?? (() => new Date());
  const ledger = createLedger(store, now, async () => { const l = await readLock(); return l.locked ? null : l.epoch; });
  const isControl = (n: NotebookHandle) => config.aiControlNotebook !== null && n === config.aiControlNotebook;
  const baselineKey = (nbKey: string) => 'base-' + sha256Hex(nbKey);
  /** #15 (Agent 5): work started by dispatch and not yet settled, by request (cancelStarted). */
  const startedFor = new Map<string, Set<AbortController>>();

  async function readLock(): Promise<EffectiveLock> {
    try { return await lock.read(); } catch { return { locked: true, source: 'fail-closed', examActive: false }; }
  }
  async function notebookKey(n: NotebookHandle): Promise<string | null> {
    try { const k = await config.identity.notebookKey(n); return validKey(k) ? k : null; } catch { return null; }
  }
  function validBatch(input: BatchInput): boolean {
    // S6-D01: an empty export is never a valid batch (it would baseline nothing as "complete").
    if (input.pages.length === 0) return false;
    const snapshots = new Set(input.pages.map((p) => p.result.snapshot));
    const indexes = new Set(input.pages.map((p) => p.result.pageIndex));
    return snapshots.size <= 1 && indexes.size === input.pages.length;
  }

  /**
   * P1f (S6-D01d): can this batch establish a baseline? Page indexes must be exactly 0..n-1 (a
   * missing first or middle page is a gap); trusted page-count evidence, when present, must equal n
   * (a missing LAST page is only detectable this way); and no page may come from cached recognition.
   */
  async function coverage(input: BatchInput): Promise<Coverage> {
    const n = input.pages.length;
    const contiguous = input.pages.every((p) => Number.isSafeInteger(p.result.pageIndex) && p.result.pageIndex >= 0 && p.result.pageIndex < n);
    let trusted: number | null = null;
    if (config.pageCount !== undefined) {
      try { trusted = trustedPageCount(await config.pageCount.expectedPageCount(input.notebook, input.pages[0]!.result.snapshot)); } catch { trusted = null; }
    }
    const base = { pages: n, countTrusted: trusted !== null && trusted === n };
    if (!contiguous) return { eligible: false, reason: 'index-gap', ...base };
    if (trusted !== null && trusted !== n) return { eligible: false, reason: 'page-count-mismatch', ...base };
    if (input.pages.some((p) => p.cached === true)) return { eligible: false, reason: 'cached-recognition', ...base };
    return { eligible: input.complete !== false, reason: null, ...base };
  }

  async function pageKeyOf(notebook: NotebookHandle, r: RecognitionResult): Promise<string | null> {
    try { const k = await config.identity.pageKey(notebook, r.snapshot, r.pageIndex); return validKey(k) ? k : null; } catch { return null; }
  }

  async function locate(input: BatchInput, nbKey: string | null, notes: BatchNote[]): Promise<Located[]> {
    const out: Located[] = [];
    for (const page of input.pages) {
      const { commands, rejections } = detectCommands(page.result, thresholds);
      const items: { readonly candidate: CommandCandidate; readonly mode: LocatedMode; readonly why?: UnresolvedLockReason }[] = commands.map((c) => ({ candidate: c, mode: 'command' }));
      for (const r of rejections) {
        notes.push({ type: 'rejected', rejection: r });
        // D5: a plausible LOCK AI is never discarded. Rejected as a command, it is unresolved.
        const block = page.result.blocks[r.blockIndex];
        if (r.kind === 'LOCK_AI' && block !== undefined && plausibleLock(block.confidence)) {
          const why: UnresolvedLockReason = r.reason === 'low-confidence' ? 'uncertain' : /^~~[\s\S]*~~$/.test(block.content.trim()) ? 'crossed-out' : 'plausible';
          items.push({ candidate: { kind: 'LOCK_AI', pageIndex: r.pageIndex, blockIndex: r.blockIndex, bbox: block.bbox, confidence: block.confidence }, mode: 'unresolved-lock', why });
        } else if (r.kind === 'ANSWER' && r.reason === 'low-confidence' && block !== undefined && possibleAnswer(block.confidence)) {
          // D4: 'low-confidence' is reported only for an exact, standalone, single-line text ANSWER.
          items.push({ candidate: { kind: 'ANSWER', pageIndex: r.pageIndex, blockIndex: r.blockIndex, bbox: block.bbox, confidence: block.confidence }, mode: 'possible-answer' });
        }
      }
      if (items.length === 0) continue;
      // Every available identity is computed, so a claim through one blocks the others.
      const pageKey = nbKey === null ? null : await pageKeyOf(input.notebook, page.result);
      for (const { candidate: c, mode, why } of items) {
        const identity = nbKey === null ? null : commandIdentities(nbKey, c.kind, c.bbox, page.strokes, pageKey);
        if (identity === null) notes.push({ type: 'identity-unavailable' });
        out.push({ candidate: c, identity, pageKey, snapshot: page.result.snapshot, mode, ...(why === undefined ? {} : { why }) });
      }
    }
    return out;
  }

  type ClaimOutcome = 'new' | 'duplicate' | 'pre-existing' | 'baseline-incomplete' | 'no-identity';
  const enc = (k: string) => new TextEncoder().encode(k);

  /** True if any identity of the command was claimed before (by any mode). */
  async function seen(nbKey: string, ids: CommandIdentities): Promise<boolean> {
    for (const s of ids.strokes?.strokes ?? []) if ((await store.get('ledger', strokeClaimKey(nbKey, s))) !== null) return true;
    for (const c of ids.cell?.cells ?? []) if ((await store.get('ledger', c)) !== null) return true;
    return false;
  }
  /** Claims every identity of the command (strokes first, then the cell). */
  async function claimAll(nbKey: string, ids: CommandIdentities): Promise<void> {
    for (const s of ids.strokes?.strokes ?? []) await store.putIfAbsent('ledger', strokeClaimKey(nbKey, s), enc(ids.primary.key));
    if (ids.cell !== null) await store.putIfAbsent('ledger', ids.cell.ownCell, enc(ids.primary.key));
  }

  /** Side-effect-free: would this command be new? (Used to apply a LOCK AI before claiming it.) */
  async function wouldBeNew(nbKey: string, loc: Located, base: Baseline | null): Promise<boolean> {
    const ids = loc.identity;
    if (ids === null) return false;
    if (base !== null) {
      const strokeOld = ids.strokes !== null && ids.strokes.strokes.some((s) => base.fps.has(fingerprint(s)));
      let cellOld = false;
      if (ids.strokes === null && ids.cell !== null && loc.pageKey !== null) {
        const [cx, cy] = centreCell(loc.candidate.bbox);
        cellOld = base.occ.has(occupancyKey(nbKey, loc.pageKey, cx, cy));
      }
      const covered = (ids.strokes !== null && base.cover.strokes) || (ids.cell !== null && base.cover.cells);
      if (strokeOld || cellOld || !covered) return false;
    }
    if (await seen(nbKey, ids)) return false;
    return (await ledger.get(ids.primary.key)) === null;
  }

  /**
   * S6-D03/S6-D04: applies the lock for every LOCK AI that was never seen before, BEFORE claiming.
   * `base` null means a first look: a never-claimed LOCK AI is still applied (the safe direction).
   * A LOCK AI without identity is applied too (approved: a new LOCK AI is honoured without identity).
   * D5: if any of them is unresolved, answering is SUSPENDED instead (the stronger of the two); the
   * note is given only when the suspension starts (once). `nbKey` null: nothing can be proven old.
   * Throws if the lock cannot be written; nothing is claimed then, so the next batch retries.
   */
  async function applyNewLocks(nbKey: string | null, locks: readonly Located[], base: Baseline | null, notes: BatchNote[]): Promise<'none' | 'locked' | 'suspended'> {
    let clean = false;
    let unresolved: Located | null = null;
    for (const l of locks) {
      if (l.identity === null || nbKey === null || (await wouldBeNew(nbKey, l, base))) {
        if (l.mode === 'unresolved-lock') unresolved ??= l; else clean = true;
      }
    }
    if (unresolved !== null) {
      if ((await lock.suspend()) === 'suspended') notes.push({ type: 'lock-unresolved', owner: 'intervention-requested', pageIndex: unresolved.candidate.pageIndex, why: unresolved.why ?? 'plausible' });
      return 'suspended';
    }
    if (clean) { await lock.handwrittenLock(); return 'locked'; }
    return 'none';
  }

  /** P1e: true only when Agent 1 proves the command's page is unchanged since the epoch began. */
  async function provenAge(notebook: NotebookHandle, l: Located, epoch: string): Promise<boolean> {
    if (l.identity === null || config.provenance === undefined) return false;
    try { return (await config.provenance.pageUnchangedSinceEpochStart(notebook, l.candidate.pageIndex, epoch)) === true; } catch { return false; }
  }

  /** Checks a command against the baseline and claims; claims it and reserves its key if new. */
  async function claim(nbKey: string, loc: Located, base: Baseline | null, state: 'reserved' | 'held' | 'suppressed-by-lock' | 'no-op' | 'pre-existing'): Promise<ClaimOutcome> {
    const ids = loc.identity;
    if (ids === null) return 'no-identity';
    const kind = loc.candidate.kind;
    if (base !== null) {
      const strokeOld = ids.strokes !== null && ids.strokes.strokes.some((s) => base.fps.has(fingerprint(s)));
      let cellOld = false;
      if (ids.strokes === null && ids.cell !== null && loc.pageKey !== null) {
        const [cx, cy] = centreCell(loc.candidate.bbox);
        cellOld = base.occ.has(occupancyKey(nbKey, loc.pageKey, cx, cy));
      }
      const covered = (ids.strokes !== null && base.cover.strokes) || (ids.cell !== null && base.cover.cells);
      if (strokeOld || cellOld || !covered) {
        await claimAll(nbKey, ids);
        await ledger.reserve(ids.primary.key, kind, 'pre-existing');
        return strokeOld || cellOld ? 'pre-existing' : 'baseline-incomplete';
      }
    }
    if (await seen(nbKey, ids)) return 'duplicate';
    // Claims first, then the reservation: a crash in between suppresses (never duplicates).
    await claimAll(nbKey, ids);
    return (await ledger.reserve(ids.primary.key, kind, state)) ? 'new' : 'duplicate';
  }

  async function consume(nbKey: string | null, items: readonly Located[], state: 'suppressed-by-lock' | 'no-op' | 'pre-existing', fps: Baseline | null, notes: BatchNote[], note: BatchNote | null): Promise<void> {
    if (nbKey === null) return;
    for (const item of items) if ((await claim(nbKey, item, fps, state)) === 'new' && note !== null) notes.push(note);
  }

  // ---------------------------------------------------------------------------------------------
  // D4: held possible ANSWERs (owner decision OD-I8-2; records in holds.ts).

  /** End of a hold's lifetime: from its reservation, never extended by a re-reading. */
  function expiryOf(entryAt: string): number {
    const t = Date.parse(entryAt);
    return Number.isNaN(t) ? Number.NEGATIVE_INFINITY : t + HOLD_TTL_MS;
  }
  /** Fail closed: an unreadable reservation time counts as expired. */
  const expired = (entryAt: string) => !(expiryOf(entryAt) >= clock().getTime());
  async function cancelledHold(key: string): Promise<boolean> {
    try { return (await store.get('activation', cancelMarkerKey(key))) !== null; } catch { return true; } // unreadable: fail closed
  }
  /** The raw confirmation record. An unreadable one counts as present (and invalid): never carried out. */
  async function confirmationBytes(key: string): Promise<Uint8Array | null> {
    try { return await store.get('activation', confirmationKey(key)); } catch { return new Uint8Array(0); }
  }
  async function dropConfirmation(key: string): Promise<void> {
    await store.delete('activation', confirmationKey(key)).catch(() => undefined);
  }
  /**
   * Ends a hold without an answer. The stored reading (notebook text) is deleted once it is not held,
   * and a confirmation that was never carried out is void with it.
   */
  async function endHold(key: string, reason: 'gone' | 'expired' | 'stale' | 'cancelled', pageIndex: number, notes: BatchNote[] | null): Promise<void> {
    if (await ledger.advance(key, 'abandoned')) notes?.push({ type: 'hold-ended', pageIndex, reason });
    const state = (await ledger.get(key))?.state;
    if (state !== 'held') await store.delete('activation', holdKey(key)).catch(() => undefined);
    if (state === 'abandoned' || state === 'failed') await dropConfirmation(key);
  }

  /**
   * A confident reading of a command held in this epoch is an ordinary activation (thresholds
   * unchanged): the hold is released once (compare-and-set) and its stored reading deleted. An
   * expired or stale hold is ended instead, and a cancelled one is never released.
   */
  async function releaseConfident(key: string, epoch: string, pageIndex: number, notes: BatchNote[]): Promise<boolean> {
    const entry = await ledger.get(key);
    if (entry === null || entry.state !== 'held' || entry.kind !== 'ANSWER') return false;
    if (entry.epoch !== epoch) { await endHold(key, 'stale', pageIndex, notes); return false; }
    if (expired(entry.at)) { await endHold(key, 'expired', pageIndex, notes); return false; }
    if (await cancelledHold(key)) return false;
    if (!(await ledger.advance(key, 'reserved'))) return false;
    await store.delete('activation', holdKey(key)).catch(() => undefined);
    // Read confidently: an ordinary activation, not an owner-confirmed one.
    await dropConfirmation(key);
    return true;
  }

  /**
   * Holds a possible ANSWER, renews the hold with this newer reading, or carries out the owner's
   * confirmation of it. Only an unlocked batch with no lock or suspension in it gets here. A new one
   * must pass the same checks as any command (baseline, claims, identity); the limit and size checks
   * come BEFORE claiming, so a refusal for the limit claims nothing (it is held once there is room).
   * The stored reading is written after the reservation: a crash in between leaves a hold without a
   * reading, which is never confirmable and is renewed by the next reading or ended by crash recovery.
   * Returns the released event when the owner's confirmation applies to exactly this reading.
   */
  async function holdPossible(nbKey: string, p: Located, input: BatchInput, base: Baseline, epoch: string, notes: BatchNote[]): Promise<ActivationEvent | null> {
    const key = p.identity!.primary.key;
    const pageIndex = p.candidate.pageIndex;
    // Only the question is kept (what the owner is shown and the binding names); an answer is built
    // from the page as read again by the pass that carries a confirmation out.
    const { question } = extractContext(
      { kind: 'ANSWER', notebook: input.notebook, snapshot: p.snapshot, pageIndex, bbox: p.candidate.bbox, confidence: p.candidate.confidence, ledgerKey: key },
      input.pages.map((x) => x.result),
    );
    const seal = () => sealHold({
      ledgerKey: key, nbKey, notebook: input.notebook, pageIndex, snapshot: p.snapshot, bbox: p.candidate.bbox,
      confidence: p.candidate.confidence, epoch, readAt: clock().toISOString(), question, stale: false,
    });
    const entry = await ledger.get(key);
    if (entry !== null) {
      // Claimed before: only a hold of this epoch is renewed or released. A new export needs a new confirmation.
      if (entry.state !== 'held' || entry.kind !== 'ANSWER') return null;
      if (entry.epoch !== epoch) { await endHold(key, 'stale', pageIndex, notes); return null; }
      if (expired(entry.at)) { await endHold(key, 'expired', pageIndex, notes); return null; }
      const binding = bindingOf({ ledgerKey: key, nbKey, pageIndex, snapshot: p.snapshot, questionHash: questionHash(question), confidence: p.candidate.confidence, epoch });
      const current = await readHold(store, key);
      const same = current !== null && !current.stale && current.binding === binding;
      const raw = await confirmationBytes(key);
      if (raw !== null) {
        // D4: the owner's confirmation is carried out only for the very reading it named, checked here,
        // before the AI runs: the command, the question (text and region), the version and the epoch.
        const c = openConfirmation(raw, key);
        const live = c !== null && confirmationLive(c, clock());
        if (same && live && c.binding === binding) {
          if (await cancelledHold(key)) { await endHold(key, 'cancelled', pageIndex, notes); return null; }
          // Released once: concurrent passes (any process) race on the ledger's compare-and-set.
          if (!(await ledger.advance(key, 'reserved'))) return null;
          await store.delete('activation', holdKey(key)).catch(() => undefined);
          notes.push({ type: 'answer-confirmed', pageIndex });
          return Object.freeze({ kind: 'ANSWER', notebook: input.notebook, snapshot: p.snapshot, pageIndex, bbox: p.candidate.bbox, confidence: p.candidate.confidence, ledgerKey: key });
        }
        await dropConfirmation(key);
        notes.push({ type: 'confirmation-void', pageIndex, reason: c === null ? 'invalid' : live ? 'changed' : 'expired' });
      }
      if (same) return null; // the same reading, still waiting for the owner
      const bytes = seal();
      if (bytes === null) { await endHold(key, 'stale', pageIndex, notes); return null; }
      await store.put('activation', holdKey(key), bytes);
      notes.push({ type: 'answer-held', pageIndex, reason: 'changed' });
      return null;
    }
    if (!(await wouldBeNew(nbKey, p, base))) {
      // Older than the unlock, not covered by the baseline, or already claimed: consumed, never held.
      const c = await claim(nbKey, p, base, 'no-op');
      if (c === 'duplicate' || c === 'pre-existing' || c === 'baseline-incomplete') notes.push({ type: c, kind: 'ANSWER' });
      return null;
    }
    if ((await heldKeys()).length >= MAX_HOLDS) { notes.push({ type: 'hold-not-created', pageIndex, reason: 'limit' }); return null; }
    const bytes = seal();
    if (bytes === null) {
      if ((await claim(nbKey, p, base, 'no-op')) === 'new') notes.push({ type: 'hold-not-created', pageIndex, reason: 'too-large' });
      return null;
    }
    const c = await claim(nbKey, p, base, 'held');
    if (c !== 'new') {
      if (c === 'duplicate' || c === 'pre-existing' || c === 'baseline-incomplete') notes.push({ type: c, kind: 'ANSWER' });
      return null;
    }
    // A new key cannot have a confirmation yet: a record found under it (restored from elsewhere) is never honoured.
    await dropConfirmation(key);
    await store.put('activation', holdKey(key), bytes);
    notes.push({ type: 'answer-held', pageIndex, reason: 'new' });
    return null;
  }

  /**
   * Ledger keys of the stored readings of held commands: one key listing per batch, without listing
   * the ledger (so the ledger's own full-scan cadence is unchanged by D4).
   */
  async function heldKeys(): Promise<string[]> {
    return (await store.keys('activation')).filter((k) => k.startsWith(HOLD_PREFIX)).map((k) => k.slice(HOLD_PREFIX.length));
  }

  /**
   * Holds of this notebook that the batch did not read again. A complete export without the command
   * ends its hold ('gone'). An incomplete export of a newer version makes it unconfirmable until the
   * command is read again: the version changed, but the command's absence is not proven. A stored
   * reading whose command is no longer held is deleted (retention).
   */
  async function sweepHolds(nbKey: string, input: BatchInput, reread: ReadonlySet<string>, epoch: string, notes: BatchNote[]): Promise<void> {
    const snapshot = input.pages[0]!.result.snapshot;
    for (const key of await heldKeys()) {
      if (reread.has(key)) continue;
      const rec = await readHold(store, key);
      if (rec === null || rec.nbKey !== nbKey) continue;
      const entry = await ledger.get(key);
      if (entry === null || entry.state !== 'held') { await store.delete('activation', holdKey(key)).catch(() => undefined); continue; }
      if (entry.epoch !== epoch) await endHold(key, 'stale', rec.pageIndex, notes);
      else if (expired(entry.at)) await endHold(key, 'expired', rec.pageIndex, notes);
      else if (input.complete !== false) await endHold(key, 'gone', rec.pageIndex, notes);
      else if (rec.snapshot !== snapshot && !rec.stale) {
        const bytes = sealHold({ ...rec, stale: true });
        if (bytes !== null) await store.put('activation', holdKey(key), bytes);
        // The version changed under a recorded confirmation: it is void.
        if ((await confirmationBytes(key)) !== null) {
          await dropConfirmation(key);
          notes.push({ type: 'confirmation-void', pageIndex: rec.pageIndex, reason: 'changed' });
        }
      }
    }
  }

  /** Ledger states a held command never reaches (a key in one of them was never held). */
  const NEVER_HELD: readonly LedgerState[] = ['pre-existing', 'suppressed-by-lock', 'no-op', 'completed'];
  /** A held command's id is its ledger key. Anything else from the PC is unknown, before any store access. */
  const holdId = (id: unknown): id is string => typeof id === 'string' && LEDGER_KEY.test(id);
  /** Why a key that is not (or no longer) held cannot be confirmed; null while it is held. */
  async function notHeld(id: unknown): Promise<ConfirmRefusal | null> {
    const entry = holdId(id) ? await ledger.get(id) : null;
    if (entry === null || entry.kind !== 'ANSWER' || NEVER_HELD.includes(entry.state)) return 'refused-unknown';
    if (entry.state === 'abandoned') return (await cancelledHold(id as string)) ? 'refused-cancelled' : 'refused-stale';
    return entry.state === 'held' ? null : 'refused-duplicate';
  }
  const holds: HeldAnswers = {
    async list() {
      const l = await readLock();
      if (l.locked) return [];
      const out: HeldAnswer[] = [];
      for (const key of await heldKeys()) {
        const entry = await ledger.get(key);
        if (entry === null || entry.state !== 'held' || entry.kind !== 'ANSWER' || entry.epoch !== l.epoch || expired(entry.at)) continue;
        const rec = await readHold(store, key);
        if (rec === null || rec.epoch !== l.epoch || (await cancelledHold(key))) continue;
        const c = rec.stale ? null : openConfirmation(await confirmationBytes(key), key);
        const confirmed = c !== null && c.binding === rec.binding && confirmationLive(c, clock());
        out.push(Object.freeze({
          id: key, binding: rec.stale ? '' : rec.binding, notebook: rec.notebook, snapshot: rec.snapshot, pageIndex: rec.pageIndex,
          question: Object.freeze(rec.question.map((b) => Object.freeze({ text: b.content, confidence: b.confidence }))),
          confidence: rec.confidence, readAt: rec.readAt, expiresAt: new Date(expiryOf(entry.at)).toISOString(),
          state: rec.stale ? 'void-changed' : confirmed ? 'confirmed' : 'held',
        }));
      }
      // Oldest first (the expiry follows the reservation), then by id: a stable order for the PC.
      return out.sort((a, b) => a.expiresAt.localeCompare(b.expiresAt) || a.id.localeCompare(b.id));
    },

    async confirm(id, binding, action) {
      // The owner action first: a forged or spent one learns nothing about the holds.
      if (spendOwnerAction(action, 'confirm-answer', clock()) !== 'ok') return { status: 'refused-not-owner' };
      // D5 and the lock win over every pending confirmation.
      const l = await readLock();
      if (isSuspended(l)) return { status: 'refused-suspended' };
      if (l.locked) return { status: l.examActive ? 'refused-exam' : 'refused-locked' };
      const entry = holdId(id) ? await ledger.get(id) : null;
      if (entry === null || entry.state !== 'held' || entry.kind !== 'ANSWER') return { status: (await notHeld(id)) ?? 'refused-unknown' };
      // Held under an earlier epoch: a lock (or a D5 lift) happened since; it can never be released.
      if (entry.epoch !== l.epoch) { await endHold(id, 'stale', -1, null); return { status: 'refused-stale' }; }
      if (await cancelledHold(id)) { await endHold(id, 'cancelled', -1, null); return { status: 'refused-cancelled' }; }
      const rec = await readHold(store, id);
      // No stored reading: released or ended meanwhile (say which), or never confirmable (fail closed).
      if (rec === null) return { status: (await notHeld(id)) ?? 'refused-stale' };
      if (rec.stale || rec.epoch !== l.epoch) return { status: 'refused-stale' };
      if (expired(entry.at)) { await endHold(id, 'expired', rec.pageIndex, null); return { status: 'refused-stale' }; }
      // The binding names the exact reading the owner saw: the command, the question (text and region),
      // the ANSWER's confidence, the document version, the page and the epoch.
      if (typeof binding !== 'string' || binding !== rec.binding) return { status: 'refused-mismatch' };
      // One confirmation at a time: a pending confirmation of this reading makes another a duplicate.
      // A record left from an earlier reading, an expired one or a damaged one is void: it is replaced.
      const existing = await confirmationBytes(id);
      if (existing !== null) {
        const c = openConfirmation(existing, id);
        if (c !== null && c.binding === rec.binding && confirmationLive(c, clock())) return { status: 'refused-duplicate' };
        await dropConfirmation(id);
      }
      // Recorded once (concurrent confirmations, in any process, race on the atomic create), with owner
      // provenance kept apart from the reading's confidence, which is never changed. Nothing is released
      // here: the next pass carries it out if it reads exactly this reading again.
      const at = clock();
      const record = sealConfirmation({ ledgerKey: id, action: action.id, at: at.toISOString(), binding: rec.binding, confidence: rec.confidence });
      if (!(await store.putIfAbsent('activation', confirmationKey(id), record))) return { status: 'refused-duplicate' };
      return { status: 'confirmed', expiresAt: new Date(at.getTime() + CONFIRMATION_TTL_MS).toISOString() };
    },

    async decline(id, action) {
      if (spendOwnerAction(action, 'decline-answer', clock()) !== 'ok') return 'refused-not-owner';
      const entry = holdId(id) ? await ledger.get(id) : null;
      if (entry === null || entry.kind !== 'ANSWER' || NEVER_HELD.includes(entry.state)) return 'refused-unknown';
      if (entry.state !== 'held') return 'refused-duplicate';
      // The marker first: a confirmation racing this one is then refused, or its answer is never kept.
      await store.putIfAbsent('activation', cancelMarkerKey(id), enc('requested'));
      if (!(await ledger.advance(id, 'abandoned'))) return 'refused-duplicate';
      await store.delete('activation', holdKey(id)).catch(() => undefined);
      await dropConfirmation(id);
      return 'declined';
    },

    async cancel(id) {
      const entry = holdId(id) ? await ledger.get(id) : null;
      if (entry === null || entry.state !== 'held') return false;
      await store.putIfAbsent('activation', cancelMarkerKey(id), enc('requested'));
      if (!(await ledger.advance(id, 'abandoned'))) return false;
      await store.delete('activation', holdKey(id)).catch(() => undefined);
      await dropConfirmation(id);
      return true;
    },

    async provenance(id) {
      if (!holdId(id)) return null;
      const c = openConfirmation(await confirmationBytes(id), id);
      return c === null ? null : Object.freeze({ by: c.by, action: c.action, at: c.at, binding: c.binding, confidence: c.confidence });
    },
  };

  async function readBaseline(nbKey: string): Promise<BaselineRecord | null> {
    try {
      const bytes = await store.get('activation', baselineKey(nbKey));
      if (bytes === null) return null;
      const v = JSON.parse(new TextDecoder().decode(bytes)) as BaselineRecord;
      return v.v === 2 && typeof v.epoch === 'string' && Array.isArray(v.fps) && Array.isArray(v.occ)
        && typeof v.cover === 'object' && v.cover !== null && typeof v.cover.strokes === 'boolean' && typeof v.cover.cells === 'boolean'
        && Number.isSafeInteger(v.pages) && v.pages >= 1 && v.pages <= MAX_PAGES && typeof v.countTrusted === 'boolean' ? v : null;
    } catch {
      return null;
    }
  }

  async function writeBaseline(nbKey: string, rec: BaselineRecord): Promise<void> {
    await store.put('activation', baselineKey(nbKey), new TextEncoder().encode(JSON.stringify(rec)));
  }

  /**
   * Records the whole notebook as pre-existing for `epoch`, consuming every command found under
   * ALL of its identities. Coverage is recorded honestly: strokes count as covered only if every
   * page with content came with strokes; cells only if every such page had a trusted page key.
   * The record is written last, so an interrupted baseline leaves no record (and the next batch
   * establishes one again, answering nothing).
   */
  async function establish(nbKey: string, epoch: string, input: BatchInput, found: readonly Located[], cov: Coverage, prior?: BaselineRecord): Promise<ClaimOutcome[]> {
    const fps = new Set<string>(prior?.fps ?? []);
    const occ = new Set<string>(prior?.occ ?? []);
    let strokesCovered = prior?.cover.strokes ?? true, cellsCovered = prior?.cover.cells ?? true;
    for (const p of input.pages) {
      const hasContent = p.result.blocks.length > 0 || (p.strokes?.length ?? 0) > 0;
      if (!hasContent) continue;
      if ((p.strokes?.length ?? 0) === 0) strokesCovered = false;
      for (const st of p.strokes ?? []) {
        if (fps.size >= MAX_BASELINE_STROKES) { strokesCovered = false; break; }
        fps.add(fingerprint(strokeClaimId(st)));
      }
      const pageKey = await pageKeyOf(input.notebook, p.result);
      if (pageKey === null) { cellsCovered = false; continue; }
      for (const b of p.result.blocks) {
        for (const [x, y] of cellsOf(b.bbox)) {
          if (occ.size >= MAX_BASELINE_CELLS) { cellsCovered = false; break; }
          occ.add(occupancyKey(nbKey, pageKey, x, y));
        }
      }
    }
    const outcomes: ClaimOutcome[] = [];
    for (const f of found) outcomes.push(await claim(nbKey, f, null, 'pre-existing'));
    const pages = Math.max(prior?.pages ?? 0, ...input.pages.map((p) => p.result.pageIndex + 1));
    await writeBaseline(nbKey, { v: 2, epoch, fps: [...fps].sort(), occ: [...occ].sort(), cover: { strokes: strokesCovered, cells: cellsCovered }, pages, countTrusted: prior?.countTrusted ?? cov.countTrusted });
    return outcomes;
  }

  /**
   * Baseline for the current epoch, or null if one must be established. S6-D02: a notebook first
   * seen after the sweep is never assumed empty (a listing can miss a notebook created while
   * locked); it gets a first-look baseline like any other.
   */
  async function currentBaseline(nbKey: string, epoch: string): Promise<Baseline | null> {
    const rec = await readBaseline(nbKey);
    if (rec !== null && rec.epoch === epoch) return { fps: new Set(rec.fps), occ: new Set(rec.occ), cover: rec.cover, pages: rec.pages, countTrusted: rec.countTrusted };
    return null;
  }

  async function sweep(epoch: string, notebooks: readonly NotebookHandle[] | undefined): Promise<SweepResult> {
    const l = await readLock();
    if (l.locked || l.epoch !== epoch) return 'lock-changed'; // the AI was locked or re-unlocked meanwhile
    if (notebooks === undefined || notebooks.length === 0) return 'no-notebooks'; // S6-D02b
    for (const n of notebooks) {
      const k = await notebookKey(n);
      if (k === null) return 'identity-unavailable';
      const rec = await readBaseline(k);
      if (rec === null || rec.epoch !== epoch) return 'missing-baselines';
    }
    await store.put('activation', 'sweep', new TextEncoder().encode(JSON.stringify({ epoch })));
    return 'complete';
  }

  return {
    ledger,
    holds,
    async scope(notebook) {
      const l = await readLock();
      if (!l.locked) return 'full';
      // D5: while answering is suspended nothing is read: handwriting cannot lift a suspension.
      if (isSuspended(l)) return 'none';
      // While locked, only the AI Control notebook may be read, and only for UNLOCK AI.
      return isControl(notebook) && !l.examActive ? 'unlock-only' : 'none';
    },

    async processBatch(input) {
      const notes: BatchNote[] = [];
      if (!validBatch(input)) return { answers: [], lock: await readLock(), notes: [{ type: 'invalid-batch' }] };
      const before = await readLock();

      if (before.locked) {
        if (!isControl(input.notebook) || before.examActive || isSuspended(before)) return { answers: [], lock: before, notes: [{ type: 'locked-skip' }] };
        const nbKey = await notebookKey(input.notebook);
        const found = await locate(input, nbKey, notes);
        const of = (k: ActivationKind) => found.filter((f) => f.mode === 'command' && f.candidate.kind === k);
        const unresolved = found.filter((f) => f.mode === 'unresolved-lock');
        /** D4: a possible ANSWER written while locked is consumed like any ANSWER (never held later). */
        const possible = found.filter((f) => f.mode === 'possible-answer');
        // D5: a new unresolved LOCK AI escalates any lock to a suspension, from any batch (even an
        // incomplete one or one without identity: the safe direction). Everything else is consumed.
        if ((await applyNewLocks(nbKey, unresolved, null, notes)) === 'suspended') {
          await consume(nbKey, [...of('LOCK_AI'), ...unresolved], 'no-op', null, notes, null);
          await consume(nbKey, [...of('UNLOCK_AI'), ...of('ANSWER'), ...possible], 'suppressed-by-lock', null, notes, null);
          return { answers: [], lock: await readLock(), notes };
        }
        if (nbKey === null) return { answers: [], lock: before, notes: [...notes, { type: 'identity-unavailable' }] };
        // S6-D01: an UNLOCK AI read from an incomplete export would baseline only part of the notebook.
        const cov = await coverage(input);
        if (!cov.eligible) return { answers: [], lock: before, notes: [...notes, cov.reason === null ? { type: 'baseline-deferred-incomplete' } : { type: 'baseline-deferred', reason: cov.reason }] };
        // UNLOCK AI never generates an answer: ANSWERs written alongside are consumed unanswered.
        await consume(nbKey, [...of('ANSWER'), ...possible], 'suppressed-by-lock', null, notes, { type: 'suppressed-by-lock', kind: 'ANSWER' });
        if (of('LOCK_AI').length > 0) {
          // LOCK AI and UNLOCK AI in one batch: the lock wins; both are consumed.
          await consume(nbKey, of('LOCK_AI'), 'no-op', null, notes, null);
          await consume(nbKey, of('UNLOCK_AI'), 'suppressed-by-lock', null, notes, { type: 'suppressed-by-lock', kind: 'UNLOCK_AI' });
          return { answers: [], lock: await readLock(), notes };
        }
        for (const u of of('UNLOCK_AI')) {
          const c = await claim(nbKey, u, null, 'reserved');
          if (c !== 'new') { if (c === 'duplicate') notes.push({ type: 'duplicate', kind: 'UNLOCK_AI' }); continue; }
          const result = await lock.handwrittenUnlock().catch((): HandwrittenUnlockResult => 'refused-fail-closed');
          await ledger.advance(u.identity!.primary.key, result === 'unlocked' ? 'completed' : 'failed');
          notes.push({ type: 'unlock', result });
          if (result === 'unlocked') {
            const after = await readLock();
            if (!after.locked) { await establish(nbKey, after.epoch, input, found, cov); notes.push({ type: 'baseline-established' }); }
            break;
          }
        }
        return { answers: [], lock: await readLock(), notes };
      }

      const nbKey = await notebookKey(input.notebook);
      const found = await locate(input, nbKey, notes);
      const of = (k: ActivationKind) => found.filter((f) => f.mode === 'command' && f.candidate.kind === k);
      /** Every LOCK AI, clean or unresolved (D5). */
      const locks = found.filter((f) => f.candidate.kind === 'LOCK_AI');
      /** D4: possible ANSWERs, held for the owner unless a lock or suspension in the batch wins. */
      const possible = found.filter((f) => f.mode === 'possible-answer');
      const epoch = before.epoch;

      if (nbKey === null) {
        // No trusted identity: nothing can be activated. A LOCK AI is still honoured (the safe
        // direction); without a ledger it re-applies whenever the page is processed again. D5: an
        // unresolved one suspends answering.
        if ((await applyNewLocks(null, locks, null, notes)) === 'locked') notes.push({ type: 'lock-applied' });
        notes.push({ type: 'identity-unavailable' });
        return { answers: [], lock: await readLock(), notes };
      }

      // Epoch baseline: the first look at a notebook after an unlock records what already exists.
      const fps = await currentBaseline(nbKey, before.epoch);
      if (fps === null) {
        // P1e: a LOCK AI proven older than this unlock is historical and never re-locks.
        const historical: Located[] = [], pending: Located[] = [];
        for (const l of locks) ((await provenAge(input.notebook, l, before.epoch)) ? historical : pending).push(l);
        for (const h of historical) if ((await claim(nbKey, h, null, 'pre-existing')) === 'new') notes.push({ type: 'historical-lock-ignored' });
        // S6-D04: a LOCK AI never seen before is honoured on a first look too (lock wins). Its age
        // is unknown, so the owner is asked to confirm (fail closed). D5: an unresolved one suspends.
        const applied = await applyNewLocks(nbKey, pending, null, notes);
        if (applied !== 'none') {
          if (applied === 'locked') {
            notes.push({ type: 'lock-applied' });
            notes.push({ type: 'lock-age-unknown', owner: 'intervention-requested' });
          }
          await consume(nbKey, locks, 'no-op', null, notes, null);
          await consume(nbKey, [...of('ANSWER'), ...possible], 'suppressed-by-lock', null, notes, null);
          return { answers: [], lock: await readLock(), notes };
        }
        // S6-D01: never establish from an incomplete export; nothing activates until a complete look.
        const cov = await coverage(input);
        if (!cov.eligible) {
          notes.push(cov.reason === null ? { type: 'baseline-deferred-incomplete' } : { type: 'baseline-deferred', reason: cov.reason });
          return { answers: [], lock: await readLock(), notes };
        }
        await establish(nbKey, before.epoch, input, found, cov);
        notes.push({ type: 'baseline-established' });
        return { answers: [], lock: await readLock(), notes };
      }

      // P1f (S6-D01d): pages the baseline never covered. With trusted page-count evidence the baseline
      // saw every page, so a later page is genuinely new. Without it, the baseline cannot prove it saw
      // the LAST page (an export can silently miss it), so such a page is baselined on first sight:
      // a LOCK AI on it is honoured as on a first look (fail closed); every other command on it is
      // consumed as pre-existing. Cached recognition never extends a baseline: its commands wait.
      if (!fps.countTrusted) {
        const late = input.pages.filter((p) => p.result.pageIndex >= fps.pages);
        if (late.length > 0) {
          const lateIdx = new Set(late.map((p) => p.result.pageIndex));
          const onLate = (f: Located) => lateIdx.has(f.candidate.pageIndex);
          if (late.some((p) => p.cached === true) || input.complete === false) {
            notes.push({ type: 'baseline-deferred', reason: late.some((p) => p.cached === true) ? 'cached-recognition' : 'index-gap' });
            return { answers: [], lock: await readLock(), notes };
          }
          const lateLocks = locks.filter(onLate);
          const pendingLocks: Located[] = [];
          for (const l of lateLocks) {
            if (await provenAge(input.notebook, l, before.epoch)) { if ((await claim(nbKey, l, null, 'pre-existing')) === 'new') notes.push({ type: 'historical-lock-ignored' }); }
            else pendingLocks.push(l);
          }
          const applied = await applyNewLocks(nbKey, pendingLocks, fps, notes);
          if (applied !== 'none') {
            if (applied === 'locked') {
              notes.push({ type: 'lock-applied' });
              notes.push({ type: 'lock-age-unknown', owner: 'intervention-requested' });
            }
            await consume(nbKey, locks, 'no-op', fps, notes, null);
            await consume(nbKey, [...of('ANSWER'), ...possible], 'suppressed-by-lock', fps, notes, null);
            return { answers: [], lock: await readLock(), notes };
          }
          const rec = await readBaseline(nbKey);
          if (rec === null || rec.epoch !== before.epoch) return { answers: [], lock: await readLock(), notes: [...notes, { type: 'baseline-deferred-incomplete' }] };
          const lateFound = found.filter(onLate);
          const outcomes = await establish(nbKey, before.epoch, { ...input, pages: late }, lateFound, { eligible: true, reason: null, pages: rec.pages, countTrusted: false }, rec);
          lateFound.forEach((f, i) => { if (outcomes[i] === 'duplicate') notes.push({ type: 'duplicate', kind: f.candidate.kind }); });
          notes.push({ type: 'pages-baselined-late', pages: [...lateIdx].sort((a, b) => a - b) });
          const ext = await currentBaseline(nbKey, before.epoch);
          if (ext === null) return { answers: [], lock: await readLock(), notes };
          return continueWith(ext);
        }
      }
      return continueWith(fps);

      // eslint-disable-next-line no-inner-declarations
      async function continueWith(fps: Baseline): Promise<BatchDecision> {
      // New LOCK AI commands first. The lock wins over every ANSWER in the batch.
      // S6-D03: the lock is written BEFORE the command is claimed (a failed write claims nothing).
      // D5: an unresolved LOCK AI suspends answering instead; it is claimed too (never re-suspends).
      const lockedNow = await applyNewLocks(nbKey, locks, fps, notes);
      for (const l of of('LOCK_AI')) {
        const c = await claim(nbKey, l, fps, 'reserved');
        if (c === 'new') await ledger.advance(l.identity!.primary.key, 'completed');
        else if (c === 'duplicate' || c === 'pre-existing' || c === 'baseline-incomplete') notes.push({ type: c, kind: 'LOCK_AI' });
      }
      await consume(nbKey, locks.filter((l) => l.mode === 'unresolved-lock'), 'no-op', fps, notes, null);
      if (lockedNow !== 'none') {
        if (lockedNow === 'locked') notes.push({ type: 'lock-applied' });
        await consume(nbKey, [...of('ANSWER'), ...possible], 'suppressed-by-lock', fps, notes, { type: 'suppressed-by-lock', kind: 'ANSWER' });
        await consume(nbKey, of('UNLOCK_AI'), 'suppressed-by-lock', fps, notes, null);
        return { answers: [], lock: await readLock(), notes };
      }

      // UNLOCK AI while unlocked does nothing. Outside AI Control it is not even recorded.
      if (isControl(input.notebook)) await consume(nbKey, of('UNLOCK_AI'), 'no-op', fps, notes, null);
      else if (of('UNLOCK_AI').length > 0) notes.push({ type: 'unlock-ignored-outside-ai-control' });

      const events: ActivationEvent[] = [];
      /** D4: command occurrences read in this batch (a hold not among them was not read again). */
      const reread = new Set<string>();
      for (const a of of('ANSWER')) {
        if (a.identity !== null) reread.add(a.identity.primary.key);
        const c = await claim(nbKey, a, fps, 'reserved');
        if (c === 'duplicate' && (await releaseConfident(a.identity!.primary.key, epoch, a.candidate.pageIndex, notes))) {
          // D4: a confident reading of a held command is an ordinary activation; the hold ends.
          notes.push({ type: 'hold-ended', pageIndex: a.candidate.pageIndex, reason: 'read-confidently' });
        } else if (c !== 'new') {
          if (c === 'duplicate' || c === 'pre-existing' || c === 'baseline-incomplete') notes.push({ type: c, kind: 'ANSWER' });
          continue;
        }
        events.push(Object.freeze({
          kind: 'ANSWER', notebook: input.notebook, snapshot: a.snapshot, pageIndex: a.candidate.pageIndex,
          bbox: a.candidate.bbox, confidence: a.candidate.confidence, ledgerKey: a.identity!.primary.key,
        }));
      }
      // D4: possible ANSWERs are held for the owner, or released when the owner confirmed exactly this
      // reading; then holds of this notebook that were not read again are ended (complete export) or
      // made unconfirmable (incomplete one), which voids their confirmations.
      const confirmed: string[] = [];
      for (const p of possible) {
        if (p.identity === null) continue;
        reread.add(p.identity.primary.key);
        const released = await holdPossible(nbKey, p, input, fps, epoch, notes);
        if (released !== null) { events.push(released); confirmed.push(released.ledgerKey); }
      }
      await sweepHolds(nbKey, input, reread, epoch, notes);

      // The PC may have locked meanwhile. Reserved events are abandoned, never answered.
      const after = await readLock();
      if (after.locked && events.length > 0) {
        for (const e of events) await ledger.advance(e.ledgerKey, 'abandoned');
        notes.push({ type: 'abandoned-lock-changed' });
        return { answers: [], lock: after, notes };
      }
      return confirmed.length > 0 ? { answers: events, lock: after, notes, confirmed } : { answers: events, lock: after, notes };
      }
    },

    async baseline(input) {
      if (!validBatch(input) || input.complete === false) return 'invalid-batch';
      const l = await readLock();
      if (l.locked) return 'locked';
      const nbKey = await notebookKey(input.notebook);
      if (nbKey === null) return 'identity-unavailable';
      const found = await locate(input, nbKey, []);
      // P1e (Agent 6 S6-D04b): a LOCK AI found by the baseline is treated as on a first look. Proven
      // older than this unlock → historical, never re-locks; otherwise its age is unknown, so the
      // lock applies (fail closed) and every command found is consumed, so a later unlock is final.
      // D5: an unresolved LOCK AI of unknown age suspends answering.
      const locks = found.filter((f) => f.candidate.kind === 'LOCK_AI');
      const pending: Located[] = [];
      for (const lk of locks) if (!(await provenAge(input.notebook, lk, l.epoch))) pending.push(lk);
      const cov = await coverage(input);
      const ignored: BatchNote[] = [];
      if ((await applyNewLocks(nbKey, pending, null, ignored)) !== 'none') {
        await consume(nbKey, locks, 'no-op', null, ignored, null);
        await consume(nbKey, found.filter((f) => f.candidate.kind === 'ANSWER'), 'suppressed-by-lock', null, ignored, null);
        return 'locked';
      }
      if (!cov.eligible) return 'invalid-batch';
      await establish(nbKey, l.epoch, input, found, cov);
      return 'established';
    },

    async completeBaselineSweep(epoch, notebooks) {
      return (await sweep(epoch, notebooks)) === 'complete';
    },
    completeBaselineSweepChecked: (epoch, notebooks) => sweep(epoch, notebooks),

    async stillUnlocked() {
      return !(await readLock()).locked;
    },

    async authorizedFor(ledgerKey) {
      try {
        const l = await readLock();
        if (l.locked) return false;
        const entry = await ledger.get(ledgerKey);
        return entry !== null && typeof entry.epoch === 'string' && entry.epoch === l.epoch;
      } catch {
        return false;
      }
    },

    async dispatch<T>(ledgerKey: string, signal: AbortSignal, start: (signal: AbortSignal) => Promise<T>, still?: () => Promise<boolean>): Promise<Dispatched<T>> {
      // Fail closed: without the guard nothing can be started in order with lock changes.
      if (typeof lock.guard !== 'function' || typeof lock.track !== 'function') return { started: false, reason: 'locked' };
      return lock.guard(async (l): Promise<Dispatched<T>> => {
        if (signal.aborted) return { started: false, reason: 'cancelled' };
        if (still !== undefined) {
          let ok = false;
          try { ok = (await still()) === true; } catch { ok = false; }
          if (!ok || signal.aborted) return { started: false, reason: 'cancelled' };
        }
        if (l.locked) return { started: false, reason: 'locked' };
        let entry: LedgerEntry | null = null;
        try { entry = await ledger.get(ledgerKey); } catch { entry = null; }
        if (entry === null || typeof entry.epoch !== 'string' || entry.epoch !== l.epoch) return { started: false, reason: 'stale-epoch' };
        if (signal.aborted) return { started: false, reason: 'cancelled' };
        // The work is also registered under its request: the owner's cancellation (cancelStarted) stops it
        // with its own reason. The pass still aborts it with the pass's reason; a lock change, through track.
        const own = new AbortController();
        const mine = startedFor.get(ledgerKey) ?? new Set<AbortController>();
        startedFor.set(ledgerKey, mine);
        mine.add(own);
        const forget = () => { mine.delete(own); if (mine.size === 0 && startedFor.get(ledgerKey) === mine) startedFor.delete(ledgerKey); };
        const onPass = () => { forget(); own.abort(signal.reason); };
        signal.addEventListener('abort', onPass, { once: true });
        const t = lock.track(own.signal);
        const release = () => { t.done(); signal.removeEventListener('abort', onPass); forget(); };
        let result: Promise<T>;
        try { result = Promise.resolve(start(t.signal)); } catch (e) { result = Promise.reject(e); }
        result.then(release, release);
        return { started: true, result, signal: t.signal };
      });
    },

    exclusive<T>(op: () => Promise<T>): Promise<T> {
      return typeof lock.guard === 'function' ? lock.guard(() => op()) : op();
    },

    cancelStarted(ledgerKey) {
      const mine = startedFor.get(ledgerKey);
      if (mine === undefined) return;
      startedFor.delete(ledgerKey);
      const reason = cancellation();
      for (const c of [...mine]) { mine.delete(c); c.abort(reason); }
    },

    async studyLock(ledgerKey) {
      const l = await readLock();
      if (l.locked) return { locked: true, examActive: l.examActive === true };
      try {
        const entry = await ledger.get(ledgerKey);
        if (entry !== null && typeof entry.epoch === 'string' && entry.epoch === l.epoch) return { locked: false, examActive: false };
      } catch { /* fail closed */ }
      return { locked: true, examActive: false };
    },

    async recover() {
      const stale = await ledger.list(['reserved', 'processing']);
      for (const { key, entry } of stale) {
        // S6-D03: a LOCK AI reserved but never completed is applied now (the safe direction).
        if (entry.kind === 'LOCK_AI') {
          try { await lock.handwrittenLock(); await ledger.advance(key, 'completed'); continue; } catch { /* stays reserved; retried next time */ continue; }
        }
        await ledger.advance(key, 'abandoned');
      }
      // D4: a hold survives a restart. One without a valid stored reading, from an earlier epoch,
      // expired, or cancelled (a crash between the marker and the transition) ends without an answer.
      const l = await readLock();
      let ended = 0;
      for (const { key, entry } of await ledger.list(['held'])) {
        const rec = await readHold(store, key);
        if (rec === null || (!l.locked && entry.epoch !== l.epoch) || expired(entry.at) || (await cancelledHold(key))) {
          await endHold(key, 'stale', -1, null);
          ended++;
        }
      }
      return stale.length + ended;
    },
  };
}
