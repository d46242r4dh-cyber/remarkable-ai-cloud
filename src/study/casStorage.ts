// Compare-and-set storage preparation (Agent 4, batch 4 part A, extended in batch 5 part B).
//
// PREPARATION ONLY. This is the protocol the study engine will use once Agent 1 ships the K-1
// VersionedStore (Agent 5 I2 §1). It runs against the proposed interface (`ProposedVersionedStore`,
// declared locally in contractAdapters.ts) and is exercised only with a synthetic in-memory model
// in tests. It is not wired into the engine and is not a production storage system: durability,
// atomic publication, crash recovery of the bytes and cross-process serialization all belong to
// Agent 1's implementation. S6-G11 / G11b stay OPEN until that implementation passes independent
// cross-process verification. See K1_ADAPTER_PROPOSAL.md.
//
// Protocol (no in-process lock is relied upon):
//   - A global deletion EPOCH (`meta.epoch`) and per-area deletion GENERATIONS (`meta.gens`: one
//     per scope and one per scope part: sessions, deck, profile) are bumped by compare-and-set
//     BEFORE a deletion removes keys. Every record is stamped with the epoch and generations its
//     writer started under. Readers treat a record with an older stamp as deleted and never return
//     it; `recover()` sweeps such records. → A stale writer (any process) that finishes after a
//     deletion cannot restore data, whether everything, one scope or one part was deleted.
//   - Every write is compare-and-set on one key with bounded retries. If the store offers the
//     proposed `compareAndSetGuarded`, the write also requires the meta keys (epoch, settings,
//     generations) to be unchanged, atomically: nothing can land after a concurrent deletion or
//     memory-off. Without it, the writer re-checks after writing and compensates; a process that
//     dies between its write and that check leaves a window that ONLY the epoch/generation stamp
//     closes for deletion, NOT for memory-off (see the K-1 requirement R-K1-3 in the proposal).
//   - Creation uses expected revision "absent", so a tombstoned or existing key is never replaced.
//   - Merges (flashcard additions, profile points) re-read and re-apply the change on conflict,
//     so concurrent additions from several processes are all kept. Removed cards are remembered
//     (bounded) so that a stale merge cannot bring them back.
//   - Card corrections are compare-and-set on the card's own revision: a correction based on an
//     older version is refused ('conflict'), and a removed card is never recreated ('missing').
//   - Retention is applied before anything is returned (`readProfile` needs `today` when a
//     retention limit is set) and `enforceRetention` removes expired points from storage.
//   - Corrupt records are reported (STORAGE_CORRUPT) and never overwritten by an update; a
//     deletion may still tombstone them. Corrupt meta records fail closed (memory off / error).
//   - S6-G11c (batch 5): a deletion first records its INTENT (`meta.intent`), then bumps the
//     epoch or generation. While an intent is pending, the area reads as empty and refuses writes;
//     `recover()` completes it. The epoch record is created when memory is first enabled, so a
//     missing or tombstoned epoch while settings exist is detected ("lost") and fails closed until
//     `recover()` rebuilds it above every stamp it finds. One lost or rolled-back meta key can no
//     longer make deleted records visible.
//   - S6-C05d (batch 5): logical keys stay dotted inside this module and are encoded at the store
//     boundary (`encodeStoreKey`), so every stored key satisfies the proposed ST-10 rule.
//   - Flashcard saving with memory off follows `deckPolicy` (owner decision OD-9 pending):
//     'memory-required' (default; batch 5 proposal: explicit save AND memory on) or
//     'intentional-allowed' (Agent 6 C-S3-4 / S6-G13: intentional cards may be saved with memory off).
//   - R-DEL-6 / G10b: when the store offers the proposed `purgeOlder`, content the user removed
//     (cards, corrections, deletions, expired points) is purged from retained revisions too.

import type { ProposedGuard, ProposedReadResult, ProposedVersionedStore } from './contractAdapters.ts';
import { LOGICAL_KEY_PATTERN, decodeStoreKey, encodeStoreKey } from './contractAdapters.ts';
import { StudyError, checkSignal, invalid } from './errors.ts';
import { isId } from './text.ts';

type Ns = 'study' | 'learning-memory';
export type CasOutcome = 'written' | 'created' | 'disabled' | 'stale' | 'conflict' | 'exists' | 'missing' | 'unchanged';
export type CasPart = 'sessions' | 'deck' | 'profile';
export const CAS_PARTS: readonly CasPart[] = ['sessions', 'deck', 'profile'];

export interface OpToken { readonly epoch: number; readonly gens?: Readonly<Record<string, number>> }

export const CAS_LIMITS = { retries: 4, deckCards: 2_000, profilePoints: 500, removedCards: 2_000, cardHistory: 3, scopes: 500, retentionDays: [1, 3_650] } as const;
const LM: Ns = 'learning-memory';
const EPOCH_KEY = 'meta.epoch';
const SETTINGS_KEY = 'meta.settings';
const GENS_KEY = 'meta.gens';
const INTENT_KEY = 'meta.intent';
const META_KEYS = new Set([EPOCH_KEY, SETTINGS_KEY, GENS_KEY, INTENT_KEY]);
const ALL = '*';
const SESSION_ID = /^s-[0-9a-f]{16}$/;
const enc = new TextEncoder();
const dec = new TextDecoder();

interface Stamp { readonly scope: string; readonly part: CasPart | null; readonly gen: number; readonly pgen: number }
interface Envelope { readonly v: 1; readonly kind: string; readonly epoch: number; readonly data: unknown; readonly scope?: string; readonly part?: CasPart | null; readonly gen?: number; readonly pgen?: number }

function encode(kind: string, epoch: number, data: unknown, stamp?: Stamp): Uint8Array {
  return enc.encode(JSON.stringify({ v: 1, kind, epoch, data, ...(stamp ?? {}) } satisfies Envelope));
}
function decode(bytes: Uint8Array, kind: string): Envelope {
  let e: Envelope;
  try { e = JSON.parse(dec.decode(bytes)) as Envelope; } catch { throw corrupt(); }
  if (typeof e !== 'object' || e === null || e.v !== 1 || e.kind !== kind || !Number.isSafeInteger(e.epoch) || e.epoch < 0) throw corrupt();
  for (const g of [e.gen, e.pgen]) if (g !== undefined && (!Number.isSafeInteger(g) || g < 0)) throw corrupt();
  return e;
}
function corrupt(): StudyError { return new StudyError('STORAGE_CORRUPT', 'stored study record is unreadable'); }
function key(...parts: string[]): string {
  const k = parts.join('.');
  if (!LOGICAL_KEY_PATTERN.test(k)) throw invalid('store key');
  encodeStoreKey(k); // throws when the encoded key would break the store rule
  return k;
}
function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.byteLength !== b.byteLength) return false;
  for (let i = 0; i < a.byteLength; i++) if (a[i] !== b[i]) return false;
  return true;
}
const area = (scope: string, part: CasPart | null) => (part === null ? scope : `${scope}/${part}`);
const genOf = (gens: Readonly<Record<string, number>> | undefined, a: string) => (gens !== undefined && Object.hasOwn(gens, a) ? gens[a]! : 0);

export interface CardVersion { readonly rev: number; readonly front: string; readonly back: string }
export interface CasCard {
  readonly id: string; readonly front: string; readonly back: string; readonly topicId?: string;
  /** Card revision, raised by every correction (absent = 0). */
  readonly rev?: number;
  /** Earlier versions replaced by corrections, newest last (bounded). */
  readonly history?: readonly CardVersion[];
}
export interface CasProfilePoint { readonly topicId: string; readonly day: number; readonly mastery: number }
export interface CasRetention { readonly maxProfileAgeDays: number }

/** Stored deck: cards plus the ids of removed cards (so stale merges cannot restore them). */
interface DeckData { readonly cards: readonly CasCard[]; readonly removed: readonly string[] }
function deckData(cur: unknown): DeckData {
  if (Array.isArray(cur)) return { cards: cur as CasCard[], removed: [] }; // batch 4 layout
  if (typeof cur === 'object' && cur !== null && Array.isArray((cur as DeckData).cards) && Array.isArray((cur as DeckData).removed)) return cur as DeckData;
  return { cards: [], removed: [] };
}

export type DeckPolicy = 'memory-required' | 'intentional-allowed';

export interface CasLearningStore {
  /** Captures the epoch and deletion generations for an operation; pass it to every write of that operation. */
  begin(): Promise<OpToken>;
  isEnabled(): Promise<boolean>;
  enable(): Promise<void>;
  /** Turns memory off; with `deleteRecords` also deletes everything (epoch first). */
  disable(options?: { readonly deleteRecords?: boolean }): Promise<void>;
  createSession(scope: string, id: string, data: unknown, token: OpToken): Promise<CasOutcome>;
  updateSession(scope: string, id: string, update: (current: unknown) => unknown, token: OpToken): Promise<CasOutcome>;
  readSession(scope: string, id: string): Promise<unknown | null>;
  listSessions(scope: string): Promise<readonly string[]>;
  /** `intentional`: the learner chose to save these cards (matters only under deckPolicy 'intentional-allowed'). */
  addCards(scope: string, cards: readonly CasCard[], token: OpToken, options?: { readonly restoreRemoved?: boolean; readonly intentional?: boolean }): Promise<CasOutcome>;
  /** Removes cards; their ids are remembered so a stale addition cannot bring them back. */
  removeCards(scope: string, ids: readonly string[], token: OpToken): Promise<CasOutcome>;
  /** Corrects one card if it is still at `expectedRev`; keeps earlier versions (bounded). */
  correctCard(scope: string, id: string, change: { readonly front?: string; readonly back?: string }, expectedRev: number, token: OpToken): Promise<CasOutcome>;
  readDeck(scope: string): Promise<readonly CasCard[]>;
  addProfilePoints(scope: string, points: readonly CasProfilePoint[], token: OpToken): Promise<CasOutcome>;
  /** Points within the retention limit only; `today` is required once a limit is set. */
  readProfile(scope: string, options?: { readonly today?: number }): Promise<readonly CasProfilePoint[]>;
  setRetention(scope: string, retention: CasRetention, token: OpToken): Promise<CasOutcome>;
  /** Removes expired profile points from storage (not only from results). */
  enforceRetention(scope: string, today: number, token: OpToken): Promise<{ readonly outcome: CasOutcome; readonly purged: number }>;
  /** Deletes one scope, or one part of it: bumps its generation first, then tombstones its keys. */
  deleteScope(scope: string, part?: CasPart, signal?: AbortSignal): Promise<{ readonly removed: number; readonly generation: number }>;
  /** Deletes all study and learning records: bumps the epoch first, then tombstones every key. */
  deleteAll(signal?: AbortSignal): Promise<{ readonly removed: number; readonly epoch: number }>;
  /** After a restart: removes records left behind by interrupted writers or interrupted deletions. */
  recover(): Promise<{ readonly swept: number; readonly completedDeletions: number; readonly epochRebuilt: boolean }>;
  /** Whether writes are guarded atomically by the store (proposed K-1 extension). */
  readonly guardedWrites: boolean;
  readonly deckPolicy: DeckPolicy;
}

interface Meta {
  readonly epoch: number;
  readonly enabled: boolean;
  readonly gens: Readonly<Record<string, number>>;
  readonly intents: readonly string[];
  /** The epoch record is missing or tombstoned although memory was set up: fail closed. */
  readonly lost: boolean;
  readonly guards: readonly ProposedGuard[];
}

export function createCasLearningStore(vs: ProposedVersionedStore, options: { readonly retries?: number; readonly useGuardedWrites?: boolean; readonly deckPolicy?: DeckPolicy } = {}): CasLearningStore {
  const retries = Math.max(0, Math.min(options.retries ?? CAS_LIMITS.retries, 10));
  const deckPolicy: DeckPolicy = options.deckPolicy ?? 'memory-required';
  if (deckPolicy !== 'memory-required' && deckPolicy !== 'intentional-allowed') throw invalid('deckPolicy');
  const rev = (r: ProposedReadResult) => (r.status === 'absent' ? 0 : r.revision);
  // Logical (dotted) keys inside; encoded store keys outside (S6-C05d).
  const read = (ns: Ns, k: string) => vs.read(ns, encodeStoreKey(k));
  const cas = (ns: Ns, k: string, expected: number, value: Uint8Array | null) => vs.compareAndSet(ns, encodeStoreKey(k), expected, value);
  const guardedCas = options.useGuardedWrites === false || vs.compareAndSetGuarded === undefined ? undefined
    : (ns: Ns, k: string, expected: number, value: Uint8Array | null, guards: readonly ProposedGuard[]) => vs.compareAndSetGuarded!(ns, encodeStoreKey(k), expected, value, guards.map((g) => ({ ...g, key: encodeStoreKey(g.key) })));
  const keysOf = async (ns: Ns) => (await vs.keys(ns)).map(decodeStoreKey).filter((k): k is string => k !== null);
  const purge = async (ns: Ns, k: string, keep: number) => { if (vs.purgeOlder !== undefined) await vs.purgeOlder(ns, encodeStoreKey(k), keep); };

  async function meta(): Promise<Meta> {
    const [e, s, g, n] = [await read(LM, EPOCH_KEY), await read(LM, SETTINGS_KEY), await read(LM, GENS_KEY), await read(LM, INTENT_KEY)];
    if (e.status === 'corrupt' || g.status === 'corrupt' || n.status === 'corrupt') throw corrupt();
    const epoch = e.status === 'ok' ? decode(e.value, 'study.epoch').epoch : 0;
    // Memory was set up (settings exist) but the epoch record is gone: S6-G11c, fail closed.
    const lost = e.status !== 'ok' && s.status !== 'absent';
    let enabled = false; // absent, deleted or corrupt settings → off (fail closed)
    if (s.status === 'ok' && !lost) { try { enabled = (decode(s.value, 'study.settings').data as { enabled?: unknown }).enabled === true; } catch { enabled = false; } }
    let gens: Record<string, number> = {};
    if (g.status === 'ok') {
      const d = decode(g.value, 'study.gens').data;
      if (typeof d !== 'object' || d === null || Array.isArray(d) || Object.values(d).some((v) => !Number.isSafeInteger(v) || (v as number) < 0)) throw corrupt();
      gens = d as Record<string, number>;
    }
    let intents: string[] = [];
    if (n.status === 'ok') {
      const d = decode(n.value, 'study.intent').data;
      if (!Array.isArray(d) || d.some((x) => typeof x !== 'string')) throw corrupt();
      intents = d as string[];
    }
    return { epoch, enabled, gens, intents, lost, guards: [EPOCH_KEY, SETTINGS_KEY, GENS_KEY, INTENT_KEY].map((key, i) => ({ ns: LM, key, revision: rev([e, s, g, n][i]!) })) };
  }
  /** Is this area hidden by a lost epoch or a pending deletion? */
  const hidden = (m: Meta, scope: string, part: CasPart | null) =>
    m.lost || m.intents.includes(ALL) || m.intents.includes(area(scope, null)) || (part !== null && m.intents.includes(area(scope, part)));
  async function setEnabled(enabled: boolean): Promise<void> {
    for (let i = 0; i <= retries; i++) {
      const m = await meta();
      if (enabled && m.lost) throw new StudyError('STORAGE_CORRUPT', 'the deletion record is missing; run recovery before turning memory on');
      if (enabled) {
        const e = await read(LM, EPOCH_KEY);
        // The epoch record exists before settings do (S6-G11c), starting at 1.
        if (e.status === 'absent' && !(await cas(LM, EPOCH_KEY, 0, encode('study.epoch', 1, null)))) continue;
      }
      const r = await read(LM, SETTINGS_KEY);
      const { epoch } = await meta();
      if (await cas(LM, SETTINGS_KEY, rev(r), encode('study.settings', epoch, { enabled }))) return;
    }
    throw new StudyError('CONFLICT', 'the learning-memory setting changed concurrently; try again');
  }
  async function setEpoch(next: (current: number) => number): Promise<number> {
    for (let i = 0; i <= retries + 4; i++) {
      const r = await read(LM, EPOCH_KEY);
      if (r.status === 'corrupt') throw corrupt();
      const epoch = r.status === 'ok' ? decode(r.value, 'study.epoch').epoch : 0;
      const value = next(epoch);
      if (await cas(LM, EPOCH_KEY, rev(r), encode('study.epoch', value, null))) return value;
    }
    throw new StudyError('CONFLICT', 'could not start the deletion; try again');
  }
  async function changeIntent(a: string, add: boolean): Promise<void> {
    for (let i = 0; i <= retries + 4; i++) {
      const r = await read(LM, INTENT_KEY);
      if (r.status === 'corrupt') throw corrupt();
      const cur = r.status === 'ok' ? (decode(r.value, 'study.intent').data as string[]) : [];
      if (add ? cur.includes(a) : !cur.includes(a)) return;
      const nextList = add ? [...cur, a] : cur.filter((x) => x !== a);
      if (nextList.length > CAS_LIMITS.scopes) throw new StudyError('LIMIT_EXCEEDED', 'study limit exceeded: pending deletions', { limit: CAS_LIMITS.scopes });
      if (await cas(LM, INTENT_KEY, rev(r), nextList.length === 0 ? null : encode('study.intent', 0, nextList))) return;
    }
    throw new StudyError('CONFLICT', 'could not record the deletion; try again');
  }
  async function bumpGen(a: string): Promise<number> {
    for (let i = 0; i <= retries + 4; i++) {
      const r = await read(LM, GENS_KEY);
      const m = await meta();
      if (!Object.hasOwn(m.gens, a) && Object.keys(m.gens).length >= CAS_LIMITS.scopes * (CAS_PARTS.length + 1)) throw new StudyError('LIMIT_EXCEEDED', 'study limit exceeded: deletion generations', { limit: CAS_LIMITS.scopes });
      const next = genOf(m.gens, a) + 1;
      if (await cas(LM, GENS_KEY, rev(r), encode('study.gens', m.epoch, { ...m.gens, [a]: next }))) return next;
    }
    throw new StudyError('CONFLICT', 'could not start the deletion; try again');
  }
  const stampFor = (gens: Readonly<Record<string, number>> | undefined, scope: string, part: CasPart | null): Stamp =>
    ({ scope, part, gen: genOf(gens, area(scope, null)), pgen: part === null ? 0 : genOf(gens, area(scope, part)) });
  const sameStamp = (a: Stamp, e: Envelope) => e.scope === a.scope && (e.part ?? null) === a.part && (e.gen ?? 0) === a.gen && (e.pgen ?? 0) === a.pgen;
  /** Is the token still valid for this scope part (same epoch and generations, nothing pending, memory on)? */
  function still(token: OpToken, m: Meta, scope: string, part: CasPart | null, allowDisabled: boolean): 'ok' | 'stale' | 'disabled' {
    if (m.epoch !== token.epoch || hidden(m, scope, part)) return 'stale';
    const now = stampFor(m.gens, scope, part);
    const then = stampFor(token.gens, scope, part);
    if (now.gen !== then.gen || now.pgen !== then.pgen) return 'stale';
    if (!m.enabled && !allowDisabled) return 'disabled';
    return 'ok';
  }
  /** Reads a live record: null when absent, deleted, hidden, of another scope, or stamped before the latest deletion; corrupt → error. */
  async function readLive(ns: Ns, k: string, kind: string, scope: string, part: CasPart | null): Promise<{ data: unknown; revision: number } | null> {
    const m = await meta();
    if (hidden(m, scope, part)) return null;
    const r = await read(ns, k);
    if (r.status === 'absent' || r.status === 'deleted') return null;
    if (r.status === 'corrupt') throw corrupt();
    const e = decode(r.value, kind);
    if (e.epoch !== m.epoch || !sameStamp(stampFor(m.gens, scope, part), e)) return null;
    return { data: e.data, revision: r.revision };
  }
  type Next = { readonly data: unknown } | { readonly outcome: CasOutcome };
  /**
   * Guarded compare-and-set with bounded retries and post-write verification.
   * `next(current, exists)` returns the new data, or an outcome to stop with (for example "exists").
   */
  async function guarded(ns: Ns, k: string, kind: string, token: OpToken, scope: string, part: CasPart | null, next: (current: unknown | null, exists: boolean) => Next, o: { readonly createOnly?: boolean; readonly allowDisabled?: boolean; readonly purgeAfter?: boolean } = {}): Promise<CasOutcome> {
    const stamp = stampFor(token.gens, scope, part);
    const allowDisabled = o.allowDisabled === true;
    for (let attempt = 0; attempt <= retries; attempt++) {
      const m = await meta();
      const pre = still(token, m, scope, part, allowDisabled);
      if (pre !== 'ok') return pre;
      const r = await read(ns, k);
      if (r.status === 'corrupt') throw corrupt();
      let current: unknown | null = null;
      let liveExists = false;
      if (r.status === 'ok') {
        const e = decode(r.value, kind);
        if (e.epoch === token.epoch && sameStamp(stamp, e)) { current = e.data; liveExists = true; }
      }
      if (o.createOnly === true && r.status !== 'absent') return liveExists ? 'exists' : 'stale';
      const n = next(current, liveExists);
      if ('outcome' in n) return n.outcome;
      const expected = rev(r);
      const bytes = encode(kind, token.epoch, n.data, stamp);
      // Revisions are opaque: after writing, find our own revision by reading it back (bytes equal).
      const ours = async (): Promise<number | null> => { const now = await read(ns, k); return now.status === 'ok' && sameBytes(now.value, bytes) ? now.revision : null; };
      const done = async () => {
        if (o.purgeAfter === true) { const mine = await ours(); if (mine !== null) await purge(ns, k, mine); }
        return o.createOnly === true ? 'created' as const : 'written' as const;
      };
      if (guardedCas !== undefined) {
        // Atomic: the write lands only if epoch, settings, generations and intents are exactly as checked.
        if (await guardedCas(ns, k, expected, bytes, m.guards)) return done();
        continue;
      }
      if (!(await cas(ns, k, expected, bytes))) continue; // conflict: retry
      const post = still(token, await meta(), scope, part, allowDisabled);
      if (post !== 'ok') {
        // Compensation: put back the previous bytes if nobody replaced ours. After a deletion they
        // are stale-stamped and stay hidden; after memory-off the earlier data is kept, unchanged.
        // A process that dies right here leaves its write in place: see R-K1-3 (guarded writes).
        const mine = await ours().catch(() => null);
        if (mine !== null && (await cas(ns, k, mine, r.status === 'ok' ? r.value : null).catch(() => false))) {
          const back = await read(ns, k).catch(() => null);
          if (back !== null && back.status !== 'absent') await purge(ns, k, back.revision).catch(() => undefined);
        }
        return post;
      }
      return done();
    }
    return 'conflict';
  }
  const checkScope = (scope: string) => { if (!isId(scope)) throw invalid('scope'); return scope; };
  const checkId = (id: string) => { if (!SESSION_ID.test(id)) throw invalid('session id'); return id; };
  const checkDay = (d: unknown, f: string) => { if (!Number.isSafeInteger(d) || (d as number) < 0) throw invalid(f); return d as number; };
  const checkCard = (c: CasCard) => {
    if (typeof c !== 'object' || c === null || !isId(c.id) || typeof c.front !== 'string' || typeof c.back !== 'string' || c.front.length > 2_000 || c.back.length > 2_000) throw invalid('card');
    if (c.rev !== undefined && (!Number.isSafeInteger(c.rev) || c.rev < 0)) throw invalid('card.rev');
  };
  const deckIntentional = deckPolicy === 'intentional-allowed';
  /** Keys owned by a scope (exact match: scope "a" never matches the keys of scope "a.b"). */
  function keyBelongs(k: string, scope: string, part: CasPart | null): boolean {
    const session = k.startsWith(`session.${scope}.`) && SESSION_ID.test(k.slice(`session.${scope}.`.length));
    if (part === 'sessions') return session;
    if (part === 'deck') return k === `deck.${scope}`;
    if (part === 'profile') return k === `profile.${scope}`;
    return session || k === `deck.${scope}` || k === `profile.${scope}` || k === `retention.${scope}`;
  }
  async function readRetention(scope: string): Promise<CasRetention | null> {
    const d = (await readLive(LM, key('retention', scope), 'study.retention', scope, null))?.data as CasRetention | undefined;
    return d === undefined ? null : d;
  }
  async function tombstone(match: (ns: Ns, k: string) => boolean, signal?: AbortSignal): Promise<number> {
    let removed = 0;
    for (const ns of [LM, 'study'] as const) {
      for (const k of await keysOf(ns)) {
        if ((ns === LM && META_KEYS.has(k)) || !match(ns, k)) continue;
        checkSignal(signal);
        for (let i = 0; i <= retries; i++) {
          const r = await read(ns, k);
          if (r.status === 'absent' || r.status === 'deleted') break;
          if (await cas(ns, k, r.revision, null)) { removed++; const t = await read(ns, k); if (t.status === 'deleted') await purge(ns, k, t.revision); break; }
        }
      }
    }
    return removed;
  }
  async function deleteArea(a: string, match: (ns: Ns, k: string) => boolean, signal?: AbortSignal): Promise<{ removed: number; generation: number }> {
    await changeIntent(a, true); // 1. intent first: from here the area reads as empty
    const generation = await bumpGen(a); // 2. older records of this area are stale
    const removed = await tombstone(match, signal); // 3. remove them
    await changeIntent(a, false); // 4. done
    return { removed, generation };
  }
  async function deleteEverything(signal?: AbortSignal): Promise<{ removed: number; epoch: number }> {
    checkSignal(signal);
    await changeIntent(ALL, true);
    const epoch = await setEpoch((e) => e + 1); // every older record is invisible
    const removed = await tombstone(() => true, signal);
    // The generation map names scopes; after the epoch bump every older stamp is stale anyway.
    for (let i = 0; i <= retries; i++) {
      const r = await read(LM, GENS_KEY);
      if (r.status === 'absent' || r.status === 'deleted' || (await cas(LM, GENS_KEY, r.revision, null))) break;
    }
    await setEnabled(false);
    await changeIntent(ALL, false);
    return { removed, epoch };
  }

  const store: CasLearningStore = {
    guardedWrites: guardedCas !== undefined,
    deckPolicy,
    async begin() { const m = await meta(); return { epoch: m.epoch, gens: { ...m.gens } }; },
    async isEnabled() { return (await meta()).enabled; },
    enable: () => setEnabled(true),
    async disable(o = {}) {
      await setEnabled(false);
      if (o.deleteRecords === true) await store.deleteAll();
    },
    async createSession(scope, id, data, token) {
      return guarded(LM, key('session', checkScope(scope), checkId(id)), 'study.session', token, scope, 'sessions', () => ({ data }), { createOnly: true });
    },
    async updateSession(scope, id, update, token) {
      return guarded(LM, key('session', checkScope(scope), checkId(id)), 'study.session', token, scope, 'sessions', (cur, exists) => (exists ? { data: update(cur) } : { outcome: 'exists' }));
    },
    async readSession(scope, id) {
      return (await readLive(LM, key('session', checkScope(scope), checkId(id)), 'study.session', scope, 'sessions'))?.data ?? null;
    },
    async listSessions(scope) {
      checkScope(scope);
      const out: string[] = [];
      for (const k of await keysOf(LM)) {
        if (!keyBelongs(k, scope, 'sessions')) continue;
        const live = await readLive(LM, k, 'study.session', scope, 'sessions').catch(() => null);
        if (live !== null) out.push(k.slice(`session.${scope}.`.length));
      }
      return out;
    },
    async addCards(scope, cards, token, o = {}) {
      if (!Array.isArray(cards) || cards.length > CAS_LIMITS.deckCards) throw invalid('cards');
      cards.forEach(checkCard);
      return guarded('study', key('deck', checkScope(scope)), 'study.deck', token, scope, 'deck', (cur) => {
        const d = deckData(cur);
        const ids = new Set(d.cards.map((c) => c.id));
        const removed = new Set(d.removed);
        const fresh = cards.filter((c) => !ids.has(c.id) && (o.restoreRemoved === true || !removed.has(c.id)));
        if (fresh.length === 0) return { outcome: 'unchanged' };
        const merged = [...d.cards, ...fresh];
        if (merged.length > CAS_LIMITS.deckCards) throw new StudyError('LIMIT_EXCEEDED', 'study limit exceeded: cards', { limit: CAS_LIMITS.deckCards });
        return { data: { cards: merged, removed: o.restoreRemoved === true ? d.removed.filter((id) => !fresh.some((c) => c.id === id)) : d.removed } satisfies DeckData };
      }, { allowDisabled: deckIntentional && o.intentional === true });
    },
    async removeCards(scope, ids, token) {
      if (!Array.isArray(ids) || ids.length > CAS_LIMITS.deckCards || !ids.every(isId)) throw invalid('ids');
      return guarded('study', key('deck', checkScope(scope)), 'study.deck', token, scope, 'deck', (cur) => {
        const d = deckData(cur);
        const drop = new Set(ids);
        const removed = [...new Set([...d.removed, ...ids])].slice(-CAS_LIMITS.removedCards);
        return { data: { cards: d.cards.filter((c) => !drop.has(c.id)), removed } satisfies DeckData };
      }, { allowDisabled: deckIntentional, purgeAfter: true });
    },
    async correctCard(scope, id, change, expectedRev, token) {
      if (!isId(id) || !Number.isSafeInteger(expectedRev) || expectedRev < 0) throw invalid('card');
      if (typeof change !== 'object' || change === null || (change.front === undefined && change.back === undefined)) throw invalid('change');
      return guarded('study', key('deck', checkScope(scope)), 'study.deck', token, scope, 'deck', (cur) => {
        const d = deckData(cur);
        const card = d.cards.find((c) => c.id === id);
        if (card === undefined) return { outcome: 'missing' };
        if ((card.rev ?? 0) !== expectedRev) return { outcome: 'conflict' };
        const fixed: CasCard = { ...card, front: change.front ?? card.front, back: change.back ?? card.back, rev: expectedRev + 1, history: [...(card.history ?? []), { rev: expectedRev, front: card.front, back: card.back }].slice(-CAS_LIMITS.cardHistory) };
        checkCard(fixed);
        return { data: { cards: d.cards.map((c) => (c.id === id ? fixed : c)), removed: d.removed } satisfies DeckData };
      }, { allowDisabled: deckIntentional });
    },
    async readDeck(scope) {
      return deckData((await readLive('study', key('deck', checkScope(scope)), 'study.deck', scope, 'deck'))?.data).cards;
    },
    async addProfilePoints(scope, points, token) {
      if (!Array.isArray(points) || points.length > CAS_LIMITS.profilePoints) throw invalid('points');
      for (const p of points) if (typeof p !== 'object' || p === null || typeof p.topicId !== 'string' || !/^[A-Za-z0-9._-]{1,128}$/.test(p.topicId) || !Number.isSafeInteger(p.day) || p.day < 0 || typeof p.mastery !== 'number' || !(p.mastery >= 0 && p.mastery <= 1)) throw invalid('point');
      return guarded(LM, key('profile', checkScope(scope)), 'study.profile', token, scope, 'profile', (cur) => {
        const existing = Array.isArray(cur) ? (cur as CasProfilePoint[]) : [];
        const k = (p: CasProfilePoint) => `${p.topicId}@${p.day}`;
        const map = new Map(existing.map((p) => [k(p), p]));
        for (const p of points) map.set(k(p), p);
        return { data: [...map.values()].slice(-CAS_LIMITS.profilePoints) };
      });
    },
    async readProfile(scope, o = {}) {
      checkScope(scope);
      const retention = await readRetention(scope);
      const d = (await readLive(LM, key('profile', scope), 'study.profile', scope, 'profile'))?.data;
      const points = Array.isArray(d) ? (d as CasProfilePoint[]) : [];
      if (retention === null) return points;
      if (o.today === undefined) throw invalid('today (a retention limit applies)');
      const today = checkDay(o.today, 'today');
      return points.filter((p) => p.day >= today - retention.maxProfileAgeDays);
    },
    async setRetention(scope, retention, token) {
      const [lo, hi] = CAS_LIMITS.retentionDays;
      if (typeof retention !== 'object' || retention === null || Object.keys(retention).some((k) => k !== 'maxProfileAgeDays') || !Number.isSafeInteger(retention.maxProfileAgeDays) || retention.maxProfileAgeDays < lo || retention.maxProfileAgeDays > hi) throw invalid('retention');
      return guarded(LM, key('retention', checkScope(scope)), 'study.retention', token, scope, null, () => ({ data: { maxProfileAgeDays: retention.maxProfileAgeDays } }));
    },
    async enforceRetention(scope, today, token) {
      checkDay(today, 'today');
      const retention = await readRetention(checkScope(scope));
      if (retention === null) return { outcome: 'unchanged', purged: 0 };
      let purged = 0;
      const outcome = await guarded(LM, key('profile', scope), 'study.profile', token, scope, 'profile', (cur) => {
        const existing = Array.isArray(cur) ? (cur as CasProfilePoint[]) : [];
        const kept = existing.filter((p) => p.day >= today - retention.maxProfileAgeDays);
        purged = existing.length - kept.length;
        return purged === 0 ? { outcome: 'unchanged' } : { data: kept };
      }, { purgeAfter: true });
      return { outcome, purged: outcome === 'written' ? purged : 0 };
    },
    async deleteScope(scope, part, signal) {
      checkScope(scope);
      if (part !== undefined && !CAS_PARTS.includes(part)) throw invalid('part');
      checkSignal(signal);
      return deleteArea(area(scope, part ?? null), (_ns, k) => keyBelongs(k, scope, part ?? null), signal);
    },
    deleteAll: (signal) => deleteEverything(signal),
    async recover() {
      let m = await meta();
      let epochRebuilt = false;
      if (m.lost) {
        // Rebuild the epoch ABOVE every stamp still present: everything older stays hidden and is swept.
        let max = 0;
        for (const ns of [LM, 'study'] as const) {
          for (const k of await keysOf(ns)) {
            const r = await read(ns, k);
            if (r.status !== 'ok') continue;
            try { const e = JSON.parse(dec.decode(r.value)) as Envelope; if (Number.isSafeInteger(e.epoch)) max = Math.max(max, e.epoch); } catch { /* corrupt: reported by readers */ }
          }
        }
        await setEpoch(() => max + 1);
        epochRebuilt = true;
        m = await meta();
      }
      let completedDeletions = 0;
      let swept = 0;
      for (const a of m.intents) {
        if (a === ALL) swept += (await deleteEverything()).removed;
        else {
          const [scope, part] = a.split('/') as [string, CasPart | undefined];
          swept += (await deleteArea(a, (_ns, k) => keyBelongs(k, scope, part ?? null))).removed;
        }
        completedDeletions++;
      }
      m = await meta();
      for (const ns of [LM, 'study'] as const) {
        for (const k of await keysOf(ns)) {
          if (ns === LM && META_KEYS.has(k)) continue;
          const r = await read(ns, k);
          if (r.status !== 'ok') continue; // corrupt records are reported by readers, not silently swept
          let e: Envelope;
          try { e = JSON.parse(dec.decode(r.value)) as Envelope; } catch { continue; }
          if (typeof e !== 'object' || e === null || !Number.isSafeInteger(e.epoch)) continue;
          const genStale = typeof e.scope === 'string' && ((e.gen ?? 0) < genOf(m.gens, area(e.scope, null)) || (e.part != null && (e.pgen ?? 0) < genOf(m.gens, area(e.scope, e.part))));
          if ((e.epoch < m.epoch || genStale) && (await cas(ns, k, r.revision, null))) { swept++; const t = await read(ns, k); if (t.status === 'deleted') await purge(ns, k, t.revision); }
        }
      }
      return { swept, completedDeletions, epochRebuilt };
    },
  };
  return store;
}
