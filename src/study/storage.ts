// Storage helpers for the study area (Agent 4, batch 2). Persistence is ONLY through the
// approved PrivateStore contract.
//
// What PrivateStore provides today: atomic replace of ONE key (`put`), atomic create
// (`putIfAbsent`), delete and key listing. What it does NOT provide: multi-key transactions,
// compare-and-swap on an existing key, or durability guarantees beyond its implementation.
//
// Consequently:
// - Every study write is a single-key replace of a self-contained, versioned, checksummed
//   record, so a reader sees either the old or the new record, never a mix.
// - All read-modify-write sequences in this process go through `withStoreLock`, keyed by the
//   store object, so separate engine instances sharing one store do not lose updates.
// - Writers in OTHER processes are not coordinated. Agent 1 is asked for compare-and-swap
//   (README §Storage capabilities requested); until then, single-process use is assumed.
// - A record whose checksum, version or shape is wrong is reported as STORAGE_CORRUPT and is
//   never silently overwritten; the user can still delete it.

import type { PrivateStore, StoreNamespace } from '../contracts/index.ts';
import { StudyError } from './errors.ts';
import { fingerprint } from './text.ts';

/**
 * The store operations the study area uses. Every PrivateStore satisfies it. Key creation is never
 * called by name here: the production layout receives it from the integrator (storeLayout.ts).
 */
export type StudyStore = Pick<PrivateStore, 'get' | 'put' | 'delete' | 'keys'>;

const chains = new WeakMap<object, Promise<unknown>>();

/**
 * Runs `fn` under the store lock without risking a deadlock: when a locked section is running
 * (possibly our own caller; the lock is not reentrant), `fn` is queued behind it and not awaited;
 * otherwise it is awaited. Used only for housekeeping that may be deferred (retention purges).
 */
export async function lockedHousekeeping(store: StudyStore, fn: () => Promise<void>): Promise<void> {
  if ((active.get(store) ?? 0) > 0) { void withStoreLock(store, fn).catch(() => undefined); return; }
  await withStoreLock(store, fn);
}

/** Serializes `fn` with every other locked operation on the same store object (this process only). */
const active = new WeakMap<object, number>();

export function withStoreLock<T>(store: StudyStore, fn: () => Promise<T>): Promise<T> {
  const prev = chains.get(store) ?? Promise.resolve();
  const wrapped = async (): Promise<T> => {
    active.set(store, (active.get(store) ?? 0) + 1);
    // The production layout tracks what each locked section read (storeLayout.ts).
    const hooks = layoutHooks.get(store);
    hooks?.begin();
    try { return await fn(); } finally { hooks?.end(); active.set(store, (active.get(store) ?? 1) - 1); }
  };
  const run = prev.then(wrapped, wrapped);
  chains.set(store, run.catch(() => undefined));
  return run;
}

// ---- Production layout hooks and cross-process conflicts (production readiness batch) ----
// The opt-in production layout (storeLayout.ts) registers these on its store object. The plain
// layout registers nothing, so the functions below change nothing for it.

/** Section tracking and delete-all for a store in the production layout. */
export interface LayoutHooks {
  begin(): void;
  end(): void;
  /** Deletes all of Agent 4's learning data at once (a new deletion epoch), then removes the content. */
  purge(signal?: AbortSignal): Promise<{ readonly epoch: number; readonly removed: number }>;
}
const layoutHooks = new WeakMap<object, LayoutHooks>();
export function registerLayoutHooks(store: StudyStore, hooks: LayoutHooks): void { layoutHooks.set(store, hooks); }
export function layoutHooksOf(store: StudyStore): LayoutHooks | undefined { return layoutHooks.get(store); }

/** A write refused because another process changed or deleted the data since this section read it. */
export function storeConflict(): StudyError {
  return new StudyError('CONFLICT', 'learning data changed in another process; nothing was saved (retry)', { field: 'store' });
}
export function isStoreConflict(e: unknown): boolean {
  return e instanceof StudyError && e.code === 'CONFLICT' && e.field === 'store';
}

/**
 * withStoreLock for operations that only add (cards, events, a new session): when another process
 * wrote in between (production layout), `fn` runs again from fresh reads, at most `attempts` times.
 * `fn` must read everything it writes inside the section. Never used for edits of a record the
 * caller loaded earlier (a stale deck handle stays a CONFLICT, S6-G05).
 */
export async function withStoreRetry<T>(store: StudyStore, fn: () => Promise<T>, attempts = 4): Promise<T> {
  for (let i = 1; ; i++) {
    try { return await withStoreLock(store, fn); } catch (e) { if (i >= attempts || !isStoreConflict(e)) throw e; }
  }
}

const enc = new TextEncoder();
const dec = new TextDecoder('utf-8', { fatal: true });
export const MAX_RECORD_BYTES = 4_000_000;

export function corruptRecord(): StudyError {
  return new StudyError('STORAGE_CORRUPT', 'stored study record is unreadable');
}

/** Encodes a record envelope: { v, kind, rev, sum, data }. */
export function encodeRecord(kind: string, rev: number, data: unknown): Uint8Array {
  const body = JSON.stringify(data);
  const bytes = enc.encode(JSON.stringify({ v: 1, kind, rev, sum: fingerprint(`${kind}\u0000${rev}\u0000${body}`), data }));
  if (bytes.length > MAX_RECORD_BYTES) throw new StudyError('LIMIT_EXCEEDED', 'study limit exceeded: record size', { limit: MAX_RECORD_BYTES });
  return bytes;
}

/** Decodes and verifies an envelope; throws STORAGE_CORRUPT on any mismatch. */
export function decodeRecord(bytes: Uint8Array, kind: string): { readonly rev: number; readonly data: unknown } {
  if (bytes.length > MAX_RECORD_BYTES) throw corruptRecord();
  let raw: unknown;
  try { raw = JSON.parse(dec.decode(bytes)); } catch { throw corruptRecord(); }
  if (typeof raw !== 'object' || raw === null) throw corruptRecord();
  const r = raw as Record<string, unknown>;
  if (r.v !== 1 || r.kind !== kind || !Number.isSafeInteger(r.rev) || (r.rev as number) < 0 || typeof r.sum !== 'string') throw corruptRecord();
  if (fingerprint(`${kind}\u0000${r.rev as number}\u0000${JSON.stringify(r.data)}`) !== r.sum) throw corruptRecord();
  return { rev: r.rev as number, data: r.data };
}

export async function readRecord(store: StudyStore, ns: StoreNamespace, key: string, kind: string): Promise<{ readonly rev: number; readonly data: unknown } | null> {
  const bytes = await store.get(ns, key);
  return bytes === null ? null : decodeRecord(bytes, kind);
}

/**
 * Optimistic write: re-reads the current revision and refuses with CONFLICT when it is not the
 * expected one, so the caller reloads instead of overwriting newer state. Call inside
 * withStoreLock (cross-process races still need compare-and-swap from Agent 1).
 */
export async function writeRecord(store: StudyStore, ns: StoreNamespace, key: string, kind: string, expectedRev: number | null, data: unknown): Promise<number> {
  const current = await store.get(ns, key);
  const currentRev = current === null ? null : decodeRecord(current, kind).rev;
  if (currentRev !== expectedRev) throw new StudyError('CONFLICT', 'study record changed since it was read (reload and retry)', { field: 'revision' });
  const rev = (expectedRev ?? 0) + 1;
  await store.put(ns, key, encodeRecord(kind, rev, data));
  return rev;
}

// ---- Learning-memory key layout (all in the 'learning-memory' namespace) ----
// scope.<scope>             events, preferences, goals, priorities, retention (memory.ts)
// profile.<scope>           mastery/misconception/session history (profile.ts)
// session.<scope>.<id>      resumable tutoring session state (session.ts)
// Scope ids may contain '.', so session keys are matched EXACTLY (id pattern), never by prefix
// alone: resetting scope 'a' must not touch scope 'a.b'.

export const SESSION_ID_RE = /^s-[0-9a-f]{16}$/;
export const profileKey = (scope: string): string => `profile.${scope}`;
export const sessionKey = (scope: string, id: string): string => `session.${scope}.${id}`;

/** The session id when `key` is a session key of exactly `scope`, else null. */
export function sessionIdOf(key: string, scope: string): string | null {
  const prefix = `session.${scope}.`;
  if (!key.startsWith(prefix)) return null;
  const id = key.slice(prefix.length);
  return SESSION_ID_RE.test(id) ? id : null;
}

/** All non-scope keys that belong to `scope` (profile history and session state). */
export function auxiliaryKeysOf(keys: readonly string[], scope: string): string[] {
  return keys.filter((k) => k === profileKey(scope) || sessionIdOf(k, scope) !== null);
}

// ---- Study-namespace ownership (batch 3) ----
// Every key Agent 4 writes in the shared 'study' namespace starts with one of these prefixes.
// Keys outside them belong to nobody here and are never touched by study deletion.
export const DECK_PREFIX = 'deck.';
export const USER_CURRICULUM_KEY = 'curriculum.user';
/** Saved study material and selections owned by Agent 4 in the 'study' namespace (removed by delete-all). */
export const STUDY_OWNED_PREFIXES: readonly string[] = [DECK_PREFIX, USER_CURRICULUM_KEY, 'course.'];
export const deckKey = (scope: string): string => `${DECK_PREFIX}${scope}`;
export const isOwnedStudyKey = (key: string): boolean => STUDY_OWNED_PREFIXES.some((p) => key === p || key.startsWith(p));

// ---- Deletion generation and notifications (process-local, batch 3) ----
// Each deletion (topic, scope, reset, all, disable-and-delete) bumps a per-store generation and
// notifies in-process listeners (temporary sessions and working decks) INSIDE the store lock.
// An operation that captured the generation before a deletion refuses to write afterwards, so a
// stale in-flight operation in THIS process cannot restore deleted records. Another process is
// not covered: that needs Agent 1's compare-and-swap (INTEGRATION.md A1).
export type DeletionEvent =
  | { readonly kind: 'all' }
  | { readonly kind: 'scope'; readonly scope: string }
  | { readonly kind: 'reset'; readonly scope: string }
  | { readonly kind: 'topic'; readonly scope: string; readonly topicId: string };

const generations = new WeakMap<object, number>();
const listeners = new WeakMap<object, Set<(e: DeletionEvent) => void>>();

export function generationOf(store: StudyStore): number {
  return generations.get(store) ?? 0;
}

/** Call while holding the store lock. */
export function noteDeletion(store: StudyStore, event: DeletionEvent): void {
  generations.set(store, generationOf(store) + 1);
  for (const l of listeners.get(store) ?? []) {
    try { l(event); } catch { /* listeners only clear in-memory caches; never block deletion */ }
  }
}

export function onDeletion(store: StudyStore, listener: (e: DeletionEvent) => void): () => void {
  const set = listeners.get(store) ?? new Set();
  set.add(listener);
  listeners.set(store, set);
  return () => { set.delete(listener); };
}

export function staleGeneration(): StudyError {
  return new StudyError('CONFLICT', 'learning data was deleted while this operation was running; nothing was saved');
}
