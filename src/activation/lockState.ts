// AI lock state (Agent 2, SPECIFICATION §4.1-§4.3). Persisted through PrivateStore only.
// Rules:
//   - missing, unreadable or corrupt state means LOCKED (fail closed);
//   - the PC-side controls are authoritative: they lock and unlock without handwriting;
//   - a lock set by the PC, by an exam lock or by fail-closed recovery is NOT lifted by
//     handwriting; handwritten UNLOCK AI lifts only a handwritten LOCK AI (owner decision
//     pending, see the batch report), and only through the AI Control notebook (engine.ts);
//   - an exam lock blocks every handwritten unlock until it ends.
//   - every transition from locked to unlocked starts a new EPOCH. The activation engine
//     re-baselines notebooks per epoch, so commands written while locked never activate
//     retroactively (approved 2026-12-14).
//   - P1f (S6-D08, D08b, D08d; Agent 6 C-S3-1): every write carries a strictly increasing integer
//     `seq` = max(previous + 1, high-water mark + 1, current time in ms), and an unlock's epoch is
//     that seq as a decimal string. Epochs are therefore ordered, and even after the records are
//     lost a new epoch never repeats an old one unless the clock also goes back. A HIGH-WATER MARK
//     record (activation/lock-hwm) is written AFTER each lock record; a lock record whose seq is
//     below it is a restored older copy (rollback) and reads as LOCKED (fail closed) until the PC
//     unlocks again, which starts a new, higher epoch. A corrupt mark also reads as locked. LIMIT (Agent 6 S6-D08c): restoring the lock record
//     AND the mark together (e.g. the whole store) cannot be detected from inside the store.
//   - D5 (owner decision OD-4, option C): a plausible, uncertain or crossed-out LOCK AI SUSPENDS
//     answering (source 'unresolved'). The suspension is written through the lock record, so it
//     survives a restart and stays under the single lock writer (D10); the high-water mark repeats it
//     (`susp`), so losing or corrupting ONE of the two records never loses it. It is never weakened:
//     a PC lock or an exam lock keeps it, it outlasts an exam, and neither a handwritten UNLOCK AI nor
//     a plain PC unlock lifts it. Only pcLiftSuspension with an OwnerAction (ownerAction.ts), the
//     owner's explicit step at the PC, lifts it, starting a new epoch. LIMIT: losing BOTH records
//     looks like a fresh installation (S6-D08c); the state then reads locked until a PC unlock.
//   - #15 (Codex 2 audit §1): the last authorization check and the START of external work (a model,
//     solver or study call, an upload or a reconciliation) are one step with respect to lock changes.
//     guard() runs a check-and-start inside the lock order below, with the lock as read there, so no
//     lock change of this process can commit between the check and the start; it is never held while
//     the work runs. track() hands started work a signal that EVERY lock write aborts before the
//     record is written (a lock, an exam lock, a suspension, or a new epoch), with a reason that
//     isLockChange() recognizes. So no external operation STARTS after a lock commits, and work that
//     was running is told to stop before it does. LIMIT: like the order itself, tracking covers this
//     process only (one writer process, OD-P1f-7); a collaborator that ignores its signal is raced
//     (ai/bounded.ts), and an upload it may still complete is reconciled, never retried blindly.
import type { PrivateStore } from '../contracts/index.ts';
import type { OwnerAction } from './ownerAction.ts';
import { spendOwnerAction } from './ownerAction.ts';

export type LockSource = 'pc' | 'handwriting' | 'exam' | 'unresolved';

export interface LockRecord {
  readonly v: 2;
  /** P1f: write sequence (additive). Records written before P1f have none and read as seq 0. */
  readonly seq?: number;
  readonly locked: boolean;
  readonly source: LockSource;
  /** ISO 8601 end of the exam lock, or null. */
  readonly examUntil: string | null;
  /** Id of the current unlocked period ('' before the first unlock). */
  readonly epoch: string;
  readonly updatedAt: string;
}

export type EffectiveLock =
  | { readonly locked: false; readonly source: LockSource; readonly epoch: string }
  | { readonly locked: true; readonly source: LockSource | 'fail-closed'; readonly examActive: boolean };

export type HandwrittenUnlockResult = 'unlocked' | 'already-unlocked' | 'refused-pc-lock' | 'refused-exam-lock' | 'refused-fail-closed' | 'refused-suspended';
/** D5: a plain PC unlock never lifts a suspension. */
export type PcUnlockResult = 'unlocked' | 'already-unlocked' | 'refused-suspended';
export type SuspendResult = 'suspended' | 'already-suspended';
export type LiftResult = 'lifted' | 'not-suspended' | 'refused-not-owner';

/** D5: true when answering is suspended by an unresolved LOCK AI (an exam lock may show on top). */
export function isSuspended(l: EffectiveLock): boolean {
  return l.locked && l.source === 'unresolved';
}

export interface LockController {
  read(): Promise<EffectiveLock>;
  /**
   * #15: runs `op` with the effective lock as read INSIDE the lock order: no lock change of this
   * process commits until `op` returns. `op` must decide and start quickly and must not await the
   * work it starts, nor call this controller (that would wait on itself).
   */
  guard<T>(op: (lock: EffectiveLock) => T | Promise<T>): Promise<T>;
  /**
   * #15: a signal for work started under guard(). It aborts when `signal` aborts (with its reason) or
   * when any lock write of this process is about to commit (reason: isLockChange). `done()` releases
   * it once the work settled.
   */
  track(signal: AbortSignal): TrackedWork;
  /** PC controls (authoritative). */
  pcLock(): Promise<void>;
  /** Also ends an exam lock: the PC is authoritative. Refused while answering is suspended (D5). */
  pcUnlock(): Promise<PcUnlockResult>;
  pcExamLock(until: Date): Promise<void>;
  /** Handwritten LOCK AI (only while unlocked; a lock is never weakened). */
  handwrittenLock(): Promise<void>;
  handwrittenUnlock(): Promise<HandwrittenUnlockResult>;
  /**
   * D5: suspends answering because of a plausible, uncertain or crossed-out LOCK AI. Applies in any
   * state (unlocked, locked, exam, fail-closed); keeps the epoch and any exam end. Persistent.
   */
  suspend(): Promise<SuspendResult>;
  /**
   * D5: the owner's explicit, authorized PC action. Lifts the suspension with a new epoch; an exam
   * lock still running is kept. The action is spent whatever the outcome.
   */
  pcLiftSuspension(action: OwnerAction): Promise<LiftResult>;
}

/** #15: started work tracked against lock changes (LockController.track). */
export interface TrackedWork {
  readonly signal: AbortSignal;
  done(): void;
}

/** Reasons created here only: a plain error that looks the same is never a lock change. */
const LOCK_CHANGES = new WeakSet<object>();
function lockChange(): Error {
  const e = Object.assign(new Error('the AI lock changed while this work was running'), { name: 'LockChanged' });
  LOCK_CHANGES.add(e);
  return e;
}
/** #15: true only for the abort reason of a lock change (LockController.track). */
export function isLockChange(e: unknown): boolean {
  return typeof e === 'object' && e !== null && LOCK_CHANGES.has(e);
}
/**
 * Work started under guard() in this process. Process-wide, like the lock order: a lock written
 * through any controller (any view of the store) stops it. Over-broad only when one process holds
 * several bridges, where it stops more than needed, never less.
 */
const tracked = new Set<AbortController>();
function abortTracked(): void {
  if (tracked.size === 0) return;
  const reason = lockChange();
  for (const c of [...tracked]) { tracked.delete(c); c.abort(reason); }
}

const KEY = 'state';
const HWM_KEY = 'lock-hwm';
const SOURCES: readonly string[] = ['pc', 'handwriting', 'exam', 'unresolved'];

function decode(bytes: Uint8Array | null): LockRecord | null {
  if (bytes === null || bytes.length > 4_096) return null;
  try {
    const v = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)) as Record<string, unknown>;
    if (typeof v !== 'object' || v === null || Array.isArray(v)) return null;
    const keys = Object.keys(v).sort().join(',');
    // P1f: `seq` is an ADDITIVE field of version 2 (records written before P1f have none: seq 0).
    const legacy = keys === 'epoch,examUntil,locked,source,updatedAt,v';
    const sequenced = keys === 'epoch,examUntil,locked,seq,source,updatedAt,v' && Number.isSafeInteger(v.seq) && (v.seq as number) >= 1;
    if (!(legacy || sequenced) || v.v !== 2 || typeof v.locked !== 'boolean') return null;
    if (sequenced && !v.locked && !/^\d{1,20}$/.test(v.epoch as string)) return null; // sequenced epochs are decimal seq values
    if (typeof v.epoch !== 'string' || v.epoch.length > 80 || (!v.locked && v.epoch.length === 0)) return null;
    if (!SOURCES.includes(v.source as string) || typeof v.updatedAt !== 'string') return null;
    if (v.examUntil !== null && (typeof v.examUntil !== 'string' || Number.isNaN(Date.parse(v.examUntil)))) return null;
    return v as unknown as LockRecord;
  } catch {
    return null;
  }
}

interface Mark { readonly seq: number; /** D5: the record written with this seq was a suspension. */ readonly susp: boolean }

/** The high-water mark: the highest seq ever written. Null = absent; 'corrupt' = unreadable. */
async function readMark(store: PrivateStore): Promise<Mark | null | 'corrupt'> {
  try {
    const bytes = await store.get('activation', HWM_KEY);
    if (bytes === null) return null;
    const v = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)) as { v?: unknown; seq?: unknown; susp?: unknown };
    if (!(v?.v === 1 && Number.isSafeInteger(v.seq) && (v.seq as number) >= 1)) return 'corrupt';
    if (v.susp !== undefined && v.susp !== true) return 'corrupt';
    return { seq: v.seq as number, susp: v.susp === true };
  } catch {
    return 'corrupt';
  }
}

/** The lock record as stored, whether or not it is current (D5 evidence only; never read as state). */
async function readRaw(store: PrivateStore): Promise<LockRecord | null> {
  try { return decode(await store.get('lock', KEY)); } catch { return null; }
}

/**
 * P1f follow-up (Agent 6 S7-D09; Agent 5 I8-L1): every lock operation reads the record, decides and
 * writes the record and its mark. Two operations in flight together could interleave, and the write
 * that landed last won, whatever was called last (a PC lock lost to a handwritten unlock). All lock
 * operations of this PROCESS therefore run ONE AT A TIME, in call order, through a single promise
 * chain shared by every controller, whatever store object or wrapper it was given (Agent 5's race
 * uses two views of one store). Lock operations are rare, so the shared order costs nothing.
 * LIMIT: a second PROCESS (for example a CLI LOCK while the bridge runs) is not ordered; that needs
 * a store-level compare-and-set (OD-P1f-7). Until then, one writer process only.
 */
let lockChain: Promise<void> = Promise.resolve();
function serialized<T>(_store: object, op: () => Promise<T>): Promise<T> {
  const run = lockChain.then(op);
  lockChain = run.then(() => undefined, () => undefined);
  return run;
}

export function createLockController(store: PrivateStore, now: () => Date = () => new Date()): LockController {
  /**
   * Writes the record, then the mark. `epoch: 'new'`: this write starts a new epoch (its seq).
   */
  async function write(r: Omit<LockRecord, 'v' | 'updatedAt' | 'seq' | 'epoch'> & { readonly epoch: string | 'new' }, prev: Loaded): Promise<void> {
    // #15: every write locks, suspends or starts a new epoch; work started before it stops first,
    // so nothing runs on after the change commits. (A write that then fails changes no state, but
    // the work stays stopped: never the unsafe direction.)
    abortTracked();
    const mark = await readMark(store);
    const floor = Math.max(prev.seq, typeof mark === 'object' && mark !== null ? mark.seq : 0);
    const seq = Math.max(floor + 1, now().getTime());
    const epoch = r.epoch === 'new' ? String(seq) : r.epoch;
    // The record first, then the mark: a failed record write changes nothing (S6-D03 invariants);
    // a failed mark write leaves record.seq > mark, which is not a rollback.
    await store.put('lock', KEY, new TextEncoder().encode(JSON.stringify({ v: 2, locked: r.locked, source: r.source, examUntil: r.examUntil, epoch, seq, updatedAt: now().toISOString() })));
    await store.put('activation', HWM_KEY, new TextEncoder().encode(JSON.stringify(r.source === 'unresolved' ? { v: 1, seq, susp: true } : { v: 1, seq })));
  }
  interface Loaded {
    readonly record: LockRecord | null;
    readonly rolledBack: boolean;
    readonly seq: number;
    /** D5: evidence of a suspension in either record (fail closed: a lost or older record never hides it). */
    readonly suspended: boolean;
  }
  async function loadFull(): Promise<Loaded> {
    const record = await readRaw(store);
    const mark = await readMark(store);
    const markSeq = typeof mark === 'object' && mark !== null ? mark.seq : null;
    const seq = Math.max(record?.seq ?? 0, markSeq ?? 0);
    // A corrupt mark, or a record older than the mark, is a rollback (or an interrupted write): locked.
    // P1f (Agent 6 S6-D08f): a SEQUENCED record without its mark is a rollback too (the mark was
    // deleted, or the write was interrupted before it): locked. Only a legacy record (no seq,
    // written before P1f) may stand without a mark. Recovery: a PC unlock and a baseline sweep.
    const rolledBack = record !== null && (mark === 'corrupt' || (markSeq !== null && (record.seq ?? 0) < markSeq)
      || (mark === null && record.seq !== undefined));
    // D5: the record says so (even an older copy: never weaker), or the mark says so and no NEWER
    // record superseded it (a lift whose mark write failed leaves an older mark behind).
    const suspended = (record !== null && record.locked && record.source === 'unresolved')
      || (typeof mark === 'object' && mark !== null && mark.susp && (record === null || rolledBack || (record.seq ?? 0) <= mark.seq));
    return { record: rolledBack ? null : record, rolledBack, seq, suspended };
  }
  const examActive = (r: LockRecord) => r.examUntil !== null && Date.parse(r.examUntil) > now().getTime();

  async function current(): Promise<EffectiveLock> {
    const l = await loadFull();
    const r = l.record;
    if (r !== null && examActive(r)) return { locked: true, source: 'exam', examActive: true };
    // D5: evidence of a suspension in either record reads as suspended, whatever the other says.
    if (l.suspended) return { locked: true, source: 'unresolved', examActive: false };
    if (r === null) return { locked: true, source: 'fail-closed', examActive: false };
    return r.locked ? { locked: true, source: r.source, examActive: false } : { locked: false, source: r.source, epoch: r.epoch };
  }
  /** A store fault while reading inside guard() reads as locked (fail closed), as engine.readLock does. */
  async function currentOrLocked(): Promise<EffectiveLock> {
    try { return await current(); } catch { return { locked: true, source: 'fail-closed', examActive: false }; }
  }

  return {
    read() { return serialized(store, current); },
    guard(op) { return serialized(store, async () => op(await currentOrLocked())); },
    track(signal) {
      const c = new AbortController();
      if (signal.aborted) { c.abort(signal.reason); return { signal: c.signal, done: () => undefined }; }
      const onAbort = () => { tracked.delete(c); c.abort(signal.reason); };
      signal.addEventListener('abort', onAbort, { once: true });
      tracked.add(c);
      return { signal: c.signal, done: () => { tracked.delete(c); signal.removeEventListener('abort', onAbort); } };
    },
    // D5: a PC lock never weakens a suspension (it stays 'unresolved').
    pcLock() { return serialized(store, async () => { const l = await loadFull(); await write({ locked: true, source: l.suspended ? 'unresolved' : 'pc', examUntil: null, epoch: l.record?.epoch ?? '' }, l); }); },
    pcUnlock() { return serialized(store, async (): Promise<PcUnlockResult> => {
      const l = await loadFull();
      // D5: only the owner's explicit lift (pcLiftSuspension) ends a suspension.
      if (l.suspended) return 'refused-suspended';
      const r = l.record;
      // Unlocking an unlocked AI keeps the epoch; any other transition (including recovery from a
      // detected rollback) starts a new one.
      if (r !== null && !r.locked && !examActive(r)) return 'already-unlocked';
      await write({ locked: false, source: 'pc', examUntil: null, epoch: 'new' }, l);
      return 'unlocked';
    }); },
    async pcExamLock(until) {
      if (!(until instanceof Date) || Number.isNaN(until.getTime())) throw new RangeError('invalid exam lock end');
      return serialized(store, async () => {
        const l = await loadFull();
        // D5: an exam lock on top of a suspension keeps it, so the suspension outlasts the exam.
        await write({ locked: true, source: l.suspended ? 'unresolved' : 'exam', examUntil: until.toISOString(), epoch: l.record?.epoch ?? '' }, l);
      });
    },
    handwrittenLock() { return serialized(store, async () => {
      const l = await loadFull();
      const r = l.record;
      // Already locked (by anything, or fail-closed): keep the stronger existing lock untouched.
      if (r === null || r.locked || examActive(r)) return;
      await write({ locked: true, source: 'handwriting', examUntil: null, epoch: r.epoch }, l);
    }); },
    handwrittenUnlock() { return serialized(store, async (): Promise<HandwrittenUnlockResult> => {
      const l = await loadFull();
      const r = l.record;
      if (l.suspended) return 'refused-suspended'; // D5: handwriting never lifts a suspension
      if (r === null) return 'refused-fail-closed';
      if (examActive(r)) return 'refused-exam-lock';
      if (!r.locked) return 'already-unlocked';
      if (r.source !== 'handwriting') return 'refused-pc-lock';
      await write({ locked: false, source: 'handwriting', examUntil: null, epoch: 'new' }, l);
      return 'unlocked';
    }); },
    suspend() { return serialized(store, async (): Promise<SuspendResult> => {
      const l = await loadFull();
      const r = l.record;
      if (r !== null && r.locked && r.source === 'unresolved') return 'already-suspended';
      // Written in every state, including fail-closed (then the epoch is unknown: ''). The exam end,
      // if any, is kept, so an exam lock still shows while it runs.
      await write({ locked: true, source: 'unresolved', examUntil: r?.examUntil ?? null, epoch: r?.epoch ?? '' }, l);
      return 'suspended';
    }); },
    pcLiftSuspension(action) { return serialized(store, async (): Promise<LiftResult> => {
      if (spendOwnerAction(action, 'lift-suspension', now()) !== 'ok') return 'refused-not-owner';
      const l = await loadFull();
      if (!l.suspended) return 'not-suspended';
      const r = l.record;
      // An exam lock still running stays (the lift ends the suspension only); otherwise answering
      // resumes in a NEW epoch, so nothing reserved before the suspension can be delivered.
      if (r !== null && examActive(r)) await write({ locked: true, source: 'exam', examUntil: r.examUntil, epoch: r.epoch }, l);
      else await write({ locked: false, source: 'pc', examUntil: null, epoch: 'new' }, l);
      return 'lifted';
    }); },
  };
}
