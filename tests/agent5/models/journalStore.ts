// Agent 5 (I7) REFERENCE MODEL, test-only. The delivery journal persisted on the I6 storage model
// (storeContract.ts) and driven by TWO processes with crashes, cancellation, lease expiry, ambiguous
// transport outcomes and an eventually consistent listing (I7-STORAGE-DELIVERY-MODELS.md).
// Not production code, not a contract. It checks, over seeded random schedules, that the I6 journal rules
// (J-1..J-5) on top of compare-and-set storage give:
//   - at most one document per stable reconciliation key (duplicate prevention);
//   - an absent listing never leads to another upload;
//   - a cancelled response is never resumed;
//   - restart recovery never re-uploads an uncertain record.
// Two switches exist ONLY as negative controls: an unsafe claim (read then blind write) and trusting an
// absent listing. The tests require that each switch violates an invariant in some schedule.
import { createHash } from 'node:crypto';
import { ContractStoreModel, SimFs, type RevisionId } from './storeContract.ts';

const sha = (s: string | Uint8Array) => createHash('sha256').update(s).digest('hex');
const enc = new TextEncoder();
const dec = new TextDecoder();

export type JState = 'rendered' | 'claimed' | 'uploading' | 'uncertain' | 'needs-owner' | 'delivered' | 'abandoned' | 'failed';
export interface JRecord {
  requestKey: string; reconKey: string; pdfSha: string; byteLength: number;
  state: JState; holder: string | null; leaseUntil: number; uploadsStarted: number; notSent: number; cancelled: boolean;
  /** I8: why a record went to needs-owner ('pdf-not-derived', 'bytes-not-bound'). */
  reason?: string;
}

/** Stable reconciliation key: derived from durable identity only (request key and bound PDF digest). */
export const reconciliationKeyFor = (requestKey: string, pdfSha: string) => `rk_${sha(`recon-v1|${requestKey}|${pdfSha}`).slice(0, 32)}`;
export const storeKeyFor = (requestKey: string) => `dlv-${sha(`dlv|${requestKey}`).slice(0, 40)}`;

/** Deterministic PRNG (mulberry32) for reproducible schedules. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export class EventualTablet {
  readonly docs: { reconKey: string; sha: string; length: number; visibleAt: number }[] = [];
  private listings = 0;
  readonly rand: () => number;
  constructor(rand: () => number) { this.rand = rand; }
  /** Non-idempotent; outcome chosen by the schedule. */
  upload(reconKey: string, bytes: Uint8Array): 'ok' | 'not-sent' | 'lost-confirmation' {
    const r = this.rand();
    if (r < 0.2) return 'not-sent';
    this.docs.push({ reconKey, sha: sha(bytes), length: bytes.length, visibleAt: this.listings + Math.floor(this.rand() * 3) });
    return r < 0.6 ? 'ok' : 'lost-confirmation';
  }
  /** Listing by reconciliation key; a fresh document may not be visible yet. */
  find(reconKey: string): { sha: string; length: number } | null {
    const n = this.listings++;
    const d = this.docs.find((x) => x.reconKey === reconKey && n >= x.visibleAt);
    return d === undefined ? null : { sha: d.sha, length: d.length };
  }
  count(reconKey: string): number { return this.docs.filter((d) => d.reconKey === reconKey).length; }
}

export interface Switches { unsafeClaim?: boolean; trustAbsent?: boolean }
const LEASE = 10;

export class Coordinator {
  readonly store: ContractStoreModel;
  readonly id: string;
  readonly sw: Switches;
  /** In-memory only (lost on crash). */
  private inflight: { key: string; outcome: 'ok' | 'not-sent' | 'lost-confirmation' } | null = null;
  constructor(store: ContractStoreModel, id: string, sw: Switches = {}) { this.store = store; this.id = id; this.sw = sw; }

  load(requestKey: string): { rec: JRecord; rev: RevisionId } | null {
    const r = this.store.read(storeKeyFor(requestKey));
    return r.status === 'ok' ? { rec: JSON.parse(dec.decode(r.value)) as JRecord, rev: r.id } : null;
  }
  private save(cur: { rec: JRecord; rev: RevisionId }, next: JRecord): boolean {
    return this.store.compareAndSet(storeKeyFor(next.requestKey), 'ledger', cur.rev, enc.encode(JSON.stringify(next))).ok;
  }

  static create(store: ContractStoreModel, requestKey: string, bytes: Uint8Array): void {
    const pdfSha = sha(bytes);
    const rec: JRecord = { requestKey, reconKey: reconciliationKeyFor(requestKey, pdfSha), pdfSha, byteLength: bytes.length, state: 'rendered', holder: null, leaseUntil: 0, uploadsStarted: 0, notSent: 0, cancelled: false };
    const g = store.read(storeKeyFor(requestKey));
    store.putIfAbsent(storeKeyFor(requestKey), 'ledger', g.generation, enc.encode(JSON.stringify(rec)));
  }

  /**
   * I8 (Agent 6 S7 R4 = S6-I04c here): bind only bytes equal to a deterministic re-render of the stored
   * composition; other bytes are recorded as needs-owner with nothing bound, so they are never claimable.
   * An existing record is never replaced ('exists'); a corrupt one throws, as putIfAbsent does.
   * `create` above is unchanged, so the I7 behaviour Agent 6 reported stays reproducible.
   */
  static createVerified(store: ContractStoreModel, requestKey: string, composition: string, bytes: Uint8Array, rerender: (composition: string) => Uint8Array): 'bound' | 'not-derived' | 'exists' {
    const g = store.read(storeKeyFor(requestKey));
    const derived = sha(rerender(composition)) === sha(bytes);
    const pdfSha = derived ? sha(bytes) : '';
    const rec: JRecord = { requestKey, reconKey: derived ? reconciliationKeyFor(requestKey, pdfSha) : '', pdfSha, byteLength: derived ? bytes.length : 0, state: derived ? 'rendered' : 'needs-owner', holder: null, leaseUntil: 0, uploadsStarted: 0, notSent: 0, cancelled: false, ...(derived ? {} : { reason: 'pdf-not-derived' }) };
    if (!store.putIfAbsent(storeKeyFor(requestKey), 'ledger', g.generation, enc.encode(JSON.stringify(rec))).ok) return 'exists';
    return derived ? 'bound' : 'not-derived';
  }

  /** Last record this process read (used ONLY by the unsafe-claim negative control). */
  private seen: JRecord | null = null;

  /** Step 1: claim (CAS rendered → claimed with a lease). */
  claim(requestKey: string, now: number): boolean {
    const cur = this.load(requestKey);
    if (cur === null || this.inflight !== null) return false;
    if (this.sw.unsafeClaim === true) {
      // NEGATIVE CONTROL: the decision uses an earlier (possibly stale) read and blindly overwrites the
      // current record: a lost update, as with read-then-put storage without compare-and-set.
      const decidedOn = this.seen;
      this.seen = cur.rec;
      if (decidedOn === null || decidedOn.state !== 'rendered') return false;
      const r = this.store.compareAndSet(storeKeyFor(requestKey), 'ledger', cur.rev, enc.encode(JSON.stringify({ ...decidedOn, state: 'claimed', holder: this.id, leaseUntil: now + LEASE })));
      return r.ok;
    }
    this.seen = cur.rec;
    if (cur.rec.state !== 'rendered') return false;
    return this.save(cur, { ...cur.rec, state: 'claimed', holder: this.id, leaseUntil: now + LEASE });
  }

  /** Step 2: durable 'uploading' BEFORE the transport, then the transport call (result kept in memory). */
  send(requestKey: string, now: number, tablet: EventualTablet, bytes: Uint8Array): boolean {
    const cur = this.load(requestKey);
    if (cur === null || cur.rec.holder !== this.id || this.inflight !== null) return false;
    if (cur.rec.state !== 'claimed') return false;
    if (cur.rec.cancelled) { this.save(cur, { ...cur.rec, state: 'abandoned', holder: null }); return false; }
    if (now >= cur.rec.leaseUntil) return false;
    // I8 (R3): only exactly the bound bytes are ever sent; anything else goes to the owner, never to the tablet.
    if (sha(bytes) !== cur.rec.pdfSha) { this.save(cur, { ...cur.rec, state: 'needs-owner', holder: null, reason: 'bytes-not-bound' }); return false; }
    if (!this.save(cur, { ...cur.rec, state: 'uploading', uploadsStarted: cur.rec.uploadsStarted + 1 })) return false;
    this.inflight = { key: requestKey, outcome: tablet.upload(cur.rec.reconKey, bytes) };
    return true;
  }

  /** Step 3: record the transport outcome. A failed CAS leaves the record as another process set it. */
  record(requestKey: string): boolean {
    if (this.inflight === null || this.inflight.key !== requestKey) return false;
    const { outcome } = this.inflight;
    this.inflight = null;
    const cur = this.load(requestKey);
    if (cur === null || cur.rec.state !== 'uploading' || cur.rec.holder !== this.id) return false;
    if (outcome === 'ok') return this.save(cur, { ...cur.rec, state: 'delivered', holder: null });
    if (outcome === 'lost-confirmation') return this.save(cur, { ...cur.rec, state: 'uncertain', holder: null });
    const notSent = cur.rec.notSent + 1;
    const state: JState = cur.rec.cancelled ? 'abandoned' : notSent >= 3 ? 'failed' : 'rendered';
    return this.save(cur, { ...cur.rec, state, holder: null, uploadsStarted: cur.rec.uploadsStarted - 1, notSent });
  }

  /** Recovery by ANY process: expired leases. 'uploading' → uncertain (never re-claimable). */
  recover(requestKey: string, now: number): void {
    const cur = this.load(requestKey);
    if (cur === null || now < cur.rec.leaseUntil) return;
    if (cur.rec.state === 'uploading') this.save(cur, { ...cur.rec, state: 'uncertain', holder: null });
    else if (cur.rec.state === 'claimed') this.save(cur, { ...cur.rec, state: cur.rec.cancelled ? 'abandoned' : 'rendered', holder: null });
  }

  /** Reconcile an uncertain record by positive identity (J-1, J-4). */
  reconcile(requestKey: string, tablet: EventualTablet): void {
    const cur = this.load(requestKey);
    if (cur === null || cur.rec.state !== 'uncertain') return;
    const found = tablet.find(cur.rec.reconKey);
    if (found !== null && found.sha === cur.rec.pdfSha && found.length === cur.rec.byteLength) { this.save(cur, { ...cur.rec, state: 'delivered' }); return; }
    if (found !== null) { this.save(cur, { ...cur.rec, state: 'needs-owner' }); return; }
    // absent: NEVER an upload. NEGATIVE CONTROL trustAbsent: treats absence as not sent.
    this.save(cur, { ...cur.rec, state: this.sw.trustAbsent === true ? 'rendered' : 'needs-owner' });
  }

  /** Owner cancellation: durable flag; an unsent record is abandoned, an uncertain one stays for reconciliation. */
  cancel(requestKey: string): void {
    const cur = this.load(requestKey);
    if (cur === null || cur.rec.cancelled) return;
    const state: JState = cur.rec.state === 'rendered' ? 'abandoned' : cur.rec.state;
    this.save(cur, { ...cur.rec, cancelled: true, state });
  }

  crash(): void { this.inflight = null; }
}

export interface RunResult { tablet: EventualTablet; final: JRecord; uploadsAfterCancel: number; violations: string[] }

/** One seeded schedule of two processes over one response. */
export function runSchedule(seed: number, sw: Switches = {}, steps = 60): RunResult {
  const rand = rng(seed);
  const fs = new SimFs();
  const a = new Coordinator(new ContractStoreModel(fs, 'proc-a'), 'proc-a', sw);
  const b = new Coordinator(new ContractStoreModel(fs, 'proc-b'), 'proc-b', sw);
  const tablet = new EventualTablet(rand);
  const KEY = 'req-synthetic-1';
  const bytes = enc.encode('%PDF-synthetic response bytes');
  Coordinator.create(a.store, KEY, bytes);
  let now = 0;
  let cancelledAtUploads = -1;
  const violations: string[] = [];
  for (let i = 0; i < steps; i++) {
    const p = rand() < 0.5 ? a : b;
    const r = rand();
    now += rand() < 0.3 ? LEASE : 1;
    if (r < 0.25) p.claim(KEY, now);
    else if (r < 0.45) p.send(KEY, now, tablet, bytes);
    else if (r < 0.62) p.record(KEY);
    else if (r < 0.74) p.recover(KEY, now);
    else if (r < 0.86) p.reconcile(KEY, tablet);
    else if (r < 0.95) p.crash();
    else if (cancelledAtUploads < 0) { p.cancel(KEY); const rec = a.load(KEY)!.rec; if (rec.cancelled) cancelledAtUploads = tablet.count(rec.reconKey); }
    const rec = a.load(KEY)!.rec;
    if (tablet.count(rec.reconKey) > 1) violations.push(`duplicate at step ${i}`);
    if (rec.state === 'delivered' && tablet.count(rec.reconKey) === 0) violations.push(`delivered without a document at step ${i}`);
    if ((rec.state === 'rendered' || rec.state === 'claimed') && tablet.count(rec.reconKey) > 0) violations.push(`re-uploadable while a document exists at step ${i}`);
  }
  const final = a.load(KEY)!.rec;
  const uploadsAfterCancel = cancelledAtUploads < 0 ? 0 : tablet.count(final.reconKey) - cancelledAtUploads;
  return { tablet, final, uploadsAfterCancel, violations: [...new Set(violations)] };
}
