// Activation ledger and response lifecycle (Agent 2, ARCHITECTURE §4.7 and §5).
// A command is reserved with PrivateStore.putIfAbsent BEFORE any work, so it can never trigger
// twice, even after a crash. Entries hold no notebook text: only kind, state, times, attempts.
//
// ANSWER lifecycle (composition and delivery are separate states, approved 2026-12-14):
//   reserved -> processing -> composed -> delivery-pending -> delivered
//   delivery-pending -> composed            (definite failure: the upload provably never left the PC)
//   delivery-pending -> delivery-unknown    (ambiguous outcome: the document may or may not exist)
//   delivery-pending -> needs-owner         (T-G1: the last allowed attempt was refused by the resource governor
//                                            at admission; nothing was sent and the answer is kept for the owner)
//   delivery-unknown -> delivered | composed (reconciled: present | provably absent)
//   any non-terminal state -> failed | abandoned
// Command-only outcomes: completed (LOCK AI / UNLOCK AI), no-op, suppressed-by-lock, pre-existing.
// D4 (owner decision OD-I8-2): a possible ANSWER read below the threshold is reserved as 'held'. It
// waits for the owner at the PC: held -> reserved (confirmed once, or read confidently) | abandoned
// (declined, cancelled, gone, stale, expired) | failed. It is never answered while held, and crash
// recovery keeps it (activation/holds.ts).
// Crash recovery never regenerates: reserved/processing become abandoned; composed and
// delivery-pending are re-delivered with the same idempotency key (ai/delivery.ts).
//
// P1d:
//   - S6-I01: each entry records the lock epoch it was reserved under (`epoch`). Delivery and
//     composition require the current epoch to match (engine.authorizedFor). Entries without an
//     epoch (older versions, or reserved while locked) are never authorized.
//   - S6-I04/I06: 'needs-owner' holds a response whose stored bytes failed their integrity check
//     or vanished after an attempt. Only an explicit owner decision moves it on.
//   - S6-I02: a malformed record (missing or invalid kind, state, time or attempts) is ignored by
//     list() instead of stopping every other delivery; its presence still blocks re-triggering.
//
// P1f (section J, Agent 7 S-1): list() no longer reads and parses EVERY entry on every pass.
//   - Open-entry markers: a non-terminal reservation first writes `open-<key>` in the 'activation'
//     namespace (one key per entry, so no read-modify-write of a shared index). A transition to a
//     terminal state removes it afterwards. The ledger entry stays the only source of truth: a
//     marker is a hint that is always re-checked against the entry.
//   - A marker is written BEFORE the entry and removed AFTER it becomes terminal, so a crash leaves
//     at most an extra marker (cleaned lazily), never an open entry without one.
//   - The first list() of every ledger instance (every process start) and every `fullScanEvery`-th
//     list() afterwards are full scans that repair missing markers: entries restored from a backup,
//     written before P1f, or written by an older version are never dropped. Lists that ask for
//     terminal states are always full scans.
//   - Nothing is archived or deleted: all history stays (retention is an owner / Agent 5 decision).
//
// R9-F01 (#9; Agent 9 failures6, Agent 6 R-DEL-6, Codex 2 §4, C3 7755555407): a record whose bytes are present
// but cannot be read (malformed, truncated, or failing validation) is never skipped silently. list() still skips
// it, so the others proceed (S6-I02), and unreadable() names it, so delivery quarantines it and reports it to the
// owner. A full scan rebuilds the set; a marker scan updates the keys it visits (a delivered record has no
// marker, so a full scan is what finds or clears it). An absent entry is not unreadable: a reservation may be in
// flight. The record is never rewritten, moved or deleted here, and its presence still blocks re-triggering.
import { sha256 } from './sha256.ts';
import type { ActivationKind, PrivateStore } from '../contracts/index.ts';

export type LedgerState =
  | 'reserved' | 'processing' | 'composed' | 'delivery-pending' | 'delivery-unknown' | 'delivered'
  | 'completed' | 'failed' | 'abandoned' | 'suppressed-by-lock' | 'no-op' | 'pre-existing' | 'needs-owner'
  | 'held';

export interface LedgerEntry {
  readonly v: 2;
  readonly kind: ActivationKind;
  readonly state: LedgerState;
  readonly at: string;
  /** Delivery attempts so far. */
  readonly attempts: number;
  /** Lock epoch at reservation (P1d, S6-I01). Absent: never authorized for composition or delivery. */
  readonly epoch?: string;
  /** P1e: revision for compare-and-set (absent = 0, for entries written before P1e). */
  readonly rev?: number;
}

export const TERMINAL_STATES: readonly LedgerState[] = ['delivered', 'completed', 'failed', 'abandoned', 'suppressed-by-lock', 'no-op', 'pre-existing'];

const TRANSITIONS: Readonly<Record<LedgerState, readonly LedgerState[]>> = {
  'held': ['reserved', 'failed', 'abandoned'],
  'reserved': ['processing', 'completed', 'failed', 'abandoned'],
  'processing': ['composed', 'failed', 'abandoned'],
  'composed': ['delivery-pending', 'needs-owner', 'failed', 'abandoned'],
  'delivery-pending': ['delivery-pending', 'composed', 'delivery-unknown', 'delivered', 'needs-owner', 'failed', 'abandoned'],
  'delivery-unknown': ['composed', 'delivered', 'needs-owner', 'failed', 'abandoned'],
  'needs-owner': ['composed', 'delivered', 'failed', 'abandoned'],
  'delivered': [], 'completed': [], 'failed': [], 'abandoned': [], 'suppressed-by-lock': [], 'no-op': [], 'pre-existing': [],
};
const STATES = Object.keys(TRANSITIONS);
const KINDS: readonly string[] = ['ANSWER', 'LOCK_AI', 'UNLOCK_AI'];
const ENTRY_PREFIX = 'act-v2-';
const OPEN_PREFIX = 'open-';
const MARKER = new TextEncoder().encode('{"open":1}');
export const DEFAULT_FULL_SCAN_EVERY = 64;
const isTerminal = (s: LedgerState) => TERMINAL_STATES.includes(s);

export function canTransition(from: LedgerState, to: LedgerState): boolean {
  return TRANSITIONS[from].includes(to);
}

export interface ActivationLedger {
  /** True only for the first reservation of this key, ever. */
  reserve(key: string, kind: ActivationKind, state?: 'reserved' | 'held' | 'suppressed-by-lock' | 'no-op' | 'pre-existing'): Promise<boolean>;
  /** Moves an entry along the lifecycle. False (and no change) for an unknown key or an illegal step. */
  advance(key: string, to: LedgerState): Promise<boolean>;
  get(key: string): Promise<LedgerEntry | null>;
  /** Entries currently in one of the given states, oldest first. */
  list(states: readonly LedgerState[]): Promise<readonly { readonly key: string; readonly entry: LedgerEntry }[]>;
  /**
   * R9-F01: keys whose record is present but cannot be read, as of the last list() (sorted). Before the first
   * list() of this instance, runs that first full scan itself. Optional for other implementations.
   */
  unreadable?(): Promise<readonly string[]>;
}

/**
 * `epochNow` returns the current unlocked epoch (null while locked); each reservation is stamped
 * with it. Without it, entries carry no epoch and are never authorized for delivery.
 */
export interface LedgerOptions {
  /** Every Nth list() is a full, marker-repairing scan (the first one always is). Default 64. */
  readonly fullScanEvery?: number;
}

export function createLedger(store: PrivateStore, now: () => Date = () => new Date(), epochNow?: () => Promise<string | null>, options: LedgerOptions = {}): ActivationLedger & Required<Pick<ActivationLedger, 'unreadable'>> {
  const fullScanEvery = Number.isSafeInteger(options.fullScanEvery) && options.fullScanEvery! >= 1 ? options.fullScanEvery! : DEFAULT_FULL_SCAN_EVERY;
  let listsSinceFullScan = -1; // -1: no full scan yet in this instance
  const encode = (e: LedgerEntry) => new TextEncoder().encode(JSON.stringify(e));
  function validEntry(v: LedgerEntry): boolean {
    return typeof v === 'object' && v !== null && v.v === 2 && STATES.includes(v.state) && KINDS.includes(v.kind)
      && typeof v.at === 'string' && v.at.length <= 40 && Number.isSafeInteger(v.attempts) && v.attempts >= 0
      && (v.epoch === undefined || (typeof v.epoch === 'string' && v.epoch.length <= 80))
      && (v.rev === undefined || (Number.isSafeInteger(v.rev) && v.rev >= 0));
  }
  function parse(bytes: Uint8Array): LedgerEntry | null {
    try {
      const v = JSON.parse(new TextDecoder().decode(bytes)) as LedgerEntry;
      return validEntry(v) ? v : null;
    } catch {
      return null;
    }
  }
  async function get(key: string): Promise<LedgerEntry | null> {
    const bytes = await store.get('ledger', key);
    return bytes === null ? null : parse(bytes);
  }
  /** R9-F01: like get(), but tells an absent record (null) from one that is present and cannot be read. */
  async function read(key: string): Promise<LedgerEntry | null | 'unreadable'> {
    const bytes = await store.get('ledger', key);
    return bytes === null ? null : (parse(bytes) ?? 'unreadable');
  }
  /** R9-F01: as of the last scan. A full scan replaces it only once it has finished. */
  let unreadableKeys = new Set<string>();
  const sameBytes = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((x, i) => x === b[i]);
  const toHex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  // P1f (section K): transition tokens live in the 'activation' namespace (never in 'ledger', so
  // nothing that enumerates the ledger mistakes one for an entry) and are WRAPPED ({cas:1,…}), so
  // even a direct read never parses one as a LedgerEntry. The token key binds the exact bytes of the
  // entry being replaced (sha-256 prefix), not only its revision: after a deletion and fresh
  // reservation, or a restored older record at the same revision, the old token does not apply.
  const casKey = (key: string, rev: number, from: Uint8Array) => `cas-${rev}-${toHex(sha256(from)).slice(0, 32)}-${key}`;
  interface CasToken { readonly cas: 1; readonly entry: LedgerEntry }
  /** Completes a transition whose token exists but whose entry was not written yet. */
  async function rollForward(key: string, from: Uint8Array, token: string): Promise<void> {
    try {
      const current = await store.get('ledger', key);
      if (current === null || !sameBytes(current, from)) return; // already written, gone or replaced
      const bytes = await store.get('activation', token);
      if (bytes === null) return;
      const t = JSON.parse(new TextDecoder().decode(bytes)) as CasToken;
      const before = JSON.parse(new TextDecoder().decode(from)) as LedgerEntry;
      const intended = t?.cas === 1 ? t.entry : null;
      if (intended !== null && validEntry(intended) && intended.rev === (before.rev ?? 0) + 1 && canTransition(before.state, intended.state)) {
        await store.put('ledger', key, encode(intended));
      }
    } catch { /* a corrupt token is left; the entry stays as it is (fail closed) */ }
  }
  return {
    async reserve(key, kind, state = 'reserved') {
      let epoch: string | null = null;
      try { epoch = epochNow === undefined ? null : await epochNow(); } catch { epoch = null; }
      const entry: LedgerEntry = epoch === null ? { v: 2, kind, state, at: now().toISOString(), attempts: 0 } : { v: 2, kind, state, at: now().toISOString(), attempts: 0, epoch };
      // J: the marker comes first; if it cannot be written, nothing is reserved.
      if (!isTerminal(state)) await store.put('activation', OPEN_PREFIX + key, MARKER);
      return store.putIfAbsent('ledger', key, encode(entry));
    },
    async advance(key, to) {
      const fromBytes = await store.get('ledger', key);
      const existing = fromBytes === null ? null : parse(fromBytes);
      // An unknown or corrupt entry is left untouched: its presence alone blocks re-triggering.
      if (fromBytes === null || existing === null || !canTransition(existing.state, to)) return false;
      const attempts = to === 'delivery-pending' ? existing.attempts + 1 : existing.attempts;
      const rev = existing.rev ?? 0;
      const next: LedgerEntry = { ...existing, state: to, attempts, at: now().toISOString(), rev: rev + 1 };
      // P1e (Agent 5 readiness: compare-and-set across processes). PrivateStore offers atomic create
      // only, so each exact entry state has ONE transition token: the first advance creates it, any
      // concurrent advance from the same state loses. The token holds the exact new entry, so a loser
      // (or a later caller after a crash between token and write) rolls the write forward: writing
      // the same bytes twice is idempotent, and the entry never stays stuck.
      // SIMULATED atomicity: this is only as strong as the real store's putIfAbsent (Agent 1, C-S3-5).
      const token = casKey(key, rev, fromBytes);
      if (!(await store.putIfAbsent('activation', token, new TextEncoder().encode(JSON.stringify({ cas: 1, entry: next }))))) {
        await rollForward(key, fromBytes, token);
        return false;
      }
      try {
        await store.put('ledger', key, encode(next));
      } catch (e) {
        // The transition did not happen: withdraw its token so a later caller does not roll it
        // forward (S6-I03: a refused delivery-pending must not reappear). If even this fails, a
        // roll-forward later is still safe: delivery-pending is demoted, never re-sent blindly.
        await store.delete('activation', token).catch(() => undefined);
        throw e;
      }
      // J: the entry is terminal now; its marker is no longer needed (a failure here only leaves
      // an extra marker, which list() re-checks and removes).
      if (isTerminal(to)) await store.delete('activation', OPEN_PREFIX + key).catch(() => undefined);
      return true;
    },
    get,
    list,
    async unreadable() {
      if (listsSinceFullScan < 0) await list([]);
      return [...unreadableKeys].sort();
    },
  };

  async function list(states: readonly LedgerState[]): Promise<readonly { readonly key: string; readonly entry: LedgerEntry }[]> {
    const out: { key: string; entry: LedgerEntry }[] = [];
    const full = listsSinceFullScan < 0 || listsSinceFullScan + 1 >= fullScanEvery || states.some(isTerminal);
    if (full) {
      const found = new Set<string>();
      for (const key of await store.keys('ledger')) {
        if (!key.startsWith(ENTRY_PREFIX)) continue;
        const entry = await read(key);
        if (entry === null) continue;
        // R9-F01: skipped here, so the others proceed, but named in unreadable().
        if (entry === 'unreadable') { found.add(key); continue; }
        // Repair: an open entry without a marker (restored, legacy, or interrupted) gets one.
        if (!isTerminal(entry.state)) await store.putIfAbsent('activation', OPEN_PREFIX + key, MARKER);
        if (states.includes(entry.state)) out.push({ key, entry });
      }
      unreadableKeys = found;
      listsSinceFullScan = 0;
    } else {
      listsSinceFullScan++;
      for (const marker of await store.keys('activation')) {
        if (!marker.startsWith(OPEN_PREFIX + ENTRY_PREFIX)) continue;
        const key = marker.slice(OPEN_PREFIX.length);
        const entry = await read(key);
        // An absent entry: skip (a reservation may be in flight). An unreadable one: skip, but name it
        // (R9-F01). A terminal entry: its marker is stale, remove it.
        if (entry === null) { unreadableKeys.delete(key); continue; }
        if (entry === 'unreadable') { unreadableKeys.add(key); continue; }
        unreadableKeys.delete(key);
        if (isTerminal(entry.state)) { await store.delete('activation', marker).catch(() => undefined); continue; }
        if (states.includes(entry.state)) out.push({ key, entry });
      }
    }
    return out.sort((a, b) => a.entry.at.localeCompare(b.entry.at));
  }
}
