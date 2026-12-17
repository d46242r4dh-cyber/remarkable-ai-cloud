// Change detection core (Agent 1, batch B4 foundation). Pure functions only:
// no network, no filesystem, no clock (time is passed in), no tablet
// identifiers or names (notebooks are opaque handles from the device layer).
//
// Principles (ARCHITECTURE §6):
//   - Tablet metadata (modified time, version) is the primary signal; a
//     missing or unparseable value is UNKNOWN, never "unchanged".
//   - Equal metadata is not proof of no change; it only means "no signal".
//   - Page comparison uses stroke data when available, otherwise rendered
//     page bytes, and treats pages that cannot be compared as changed.
//   - Polling is bounded: a fixed minimum interval, exponential back-off on
//     failure, and a cap.

import type { ChangeEvent, NotebookHandle, NotebookPage, SnapshotRef } from '../contracts/index.ts';

export interface NotebookMeta {
  readonly handle: NotebookHandle;
  /** Opaque modification marker from the tablet (for example a timestamp string); null if missing. */
  readonly modified: string | null;
  /** Monotonic version number if the tablet provides one; null if missing. */
  readonly version: number | null;
}

export type NotebookChange = 'added' | 'removed' | 'modified' | 'unknown';

export interface ListingDiff {
  readonly added: readonly NotebookHandle[];
  readonly removed: readonly NotebookHandle[];
  readonly modified: readonly NotebookHandle[];
  /** Present in both listings, but at least one side lacks usable metadata: re-check (treated as possibly changed). */
  readonly unknown: readonly NotebookHandle[];
  readonly unchanged: readonly NotebookHandle[];
}

const MAX_NOTEBOOKS = 10_000;

function usable(meta: NotebookMeta): boolean {
  return (typeof meta.modified === 'string' && meta.modified.length > 0) || (typeof meta.version === 'number' && Number.isSafeInteger(meta.version));
}

function indexByHandle(list: readonly NotebookMeta[], side: string): Map<string, NotebookMeta> {
  if (!Array.isArray(list) || list.length > MAX_NOTEBOOKS) throw new RangeError(`${side} listing is not a bounded list`);
  const map = new Map<string, NotebookMeta>();
  for (const m of list) {
    if (typeof m?.handle !== 'string' || m.handle.length === 0) throw new TypeError(`${side} listing has an invalid handle`);
    if (map.has(m.handle)) throw new TypeError(`${side} listing has a duplicate handle`);
    map.set(m.handle, m);
  }
  return map;
}

/** Compares two metadata listings of watched notebooks. Output lists are sorted for determinism. */
export function diffListings(previous: readonly NotebookMeta[], current: readonly NotebookMeta[]): ListingDiff {
  const before = indexByHandle(previous, 'previous');
  const after = indexByHandle(current, 'current');
  const added: NotebookHandle[] = [];
  const removed: NotebookHandle[] = [];
  const modified: NotebookHandle[] = [];
  const unknown: NotebookHandle[] = [];
  const unchanged: NotebookHandle[] = [];
  for (const [h, now] of after) {
    const was = before.get(h);
    if (was === undefined) { added.push(now.handle); continue; }
    if (!usable(was) || !usable(now)) { unknown.push(now.handle); continue; }
    const versionChanged = was.version !== null && now.version !== null && was.version !== now.version;
    const modifiedChanged = was.modified !== null && now.modified !== null && was.modified !== now.modified;
    const comparable = (was.version !== null && now.version !== null) || (was.modified !== null && now.modified !== null);
    if (!comparable) unknown.push(now.handle);
    else if (versionChanged || modifiedChanged) modified.push(now.handle);
    else unchanged.push(now.handle);
  }
  for (const [h, was] of before) if (!after.has(h)) removed.push(was.handle);
  const sort = (xs: NotebookHandle[]) => Object.freeze(xs.sort());
  return Object.freeze({ added: sort(added), removed: sort(removed), modified: sort(modified), unknown: sort(unknown), unchanged: sort(unchanged) });
}

/** Notebooks whose pages must be exported and compared next (fail toward checking). */
export function notebooksToCheck(diff: ListingDiff): readonly NotebookHandle[] {
  return Object.freeze([...diff.added, ...diff.modified, ...diff.unknown].sort());
}

/** Canonical fingerprint of one page's content, or null when the page carries nothing comparable. */
export function pageFingerprint(page: NotebookPage): string | null {
  if (page.strokes !== undefined) {
    return 's:' + page.strokes.map((s) => s.points.map((p) => `${p.x},${p.y},${p.pressure ?? ''}`).join(';')).join('|');
  }
  if (page.image !== undefined && page.image.length > 0) {
    // Byte-exact comparison of rendered pages: a signal, not proof (rendering may embed metadata).
    let h1 = 0x811c9dc5, h2 = 0x01000193;
    for (const b of page.image) { h1 = Math.imul(h1 ^ b, 0x01000193) >>> 0; h2 = Math.imul(h2 ^ b, 0x5bd1e995) >>> 0; }
    return `i:${page.image.length}:${h1.toString(16)}:${h2.toString(16)}`;
  }
  return null;
}

/** Page indexes that changed between two exports of the same notebook (sorted). Uncomparable pages count as changed. */
export function diffPages(previous: readonly NotebookPage[] | null, current: readonly NotebookPage[]): readonly number[] {
  const changed = new Set<number>();
  const before = new Map<number, string | null>();
  for (const p of previous ?? []) before.set(p.pageIndex, pageFingerprint(p));
  for (const p of current) {
    if (!Number.isSafeInteger(p.pageIndex) || p.pageIndex < 0) throw new TypeError('invalid page index');
    const now = pageFingerprint(p);
    const was = before.get(p.pageIndex);
    if (previous === null || was === undefined || was === null || now === null || was !== now) changed.add(p.pageIndex);
  }
  return Object.freeze([...changed].sort((a, b) => a - b));
}

/** Builds the shared-contract event, or null when nothing changed. */
export function changeEventFor(
  notebook: NotebookHandle, snapshot: SnapshotRef, previousSnapshot: SnapshotRef | null, changedPages: readonly number[], now: Date,
): ChangeEvent | null {
  if (changedPages.length === 0) return null;
  return Object.freeze({ notebook, snapshot, previousSnapshot, changedPages: Object.freeze([...changedPages]), detectedAt: now.toISOString() });
}

// ---- bounded polling --------------------------------------------------------

export const POLL_MIN_INTERVAL_MS = 15_000;
export const POLL_MAX_INTERVAL_MS = 10 * 60_000;
/** After this many consecutive failures the watcher stops and reports instead of retrying. */
export const POLL_MAX_CONSECUTIVE_FAILURES = 5;

export interface PollState { readonly consecutiveFailures: number; readonly stopped: boolean }

export const INITIAL_POLL_STATE: PollState = Object.freeze({ consecutiveFailures: 0, stopped: false });

/** Next polling state and delay. Success resets to the minimum interval; failures back off exponentially up to the cap, then stop. */
export function nextPoll(state: PollState, outcome: 'ok' | 'failed', intervalMs = POLL_MIN_INTERVAL_MS): { readonly state: PollState; readonly delayMs: number | null } {
  if (state.stopped) return { state, delayMs: null };
  const base = Math.min(Math.max(intervalMs, POLL_MIN_INTERVAL_MS), POLL_MAX_INTERVAL_MS);
  if (outcome === 'ok') return { state: INITIAL_POLL_STATE, delayMs: base };
  const failures = state.consecutiveFailures + 1;
  if (failures >= POLL_MAX_CONSECUTIVE_FAILURES) return { state: Object.freeze({ consecutiveFailures: failures, stopped: true }), delayMs: null };
  return { state: Object.freeze({ consecutiveFailures: failures, stopped: false }), delayMs: Math.min(base * 2 ** failures, POLL_MAX_INTERVAL_MS) };
}
