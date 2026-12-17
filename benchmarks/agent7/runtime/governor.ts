// Agent 7 production runtime integration: the RESOURCE GOVERNOR. It is not an application or a composition root:
// Agent 1's root creates one governor and passes it to the port wrappers in ports.ts, which wrap the ports the root
// already gives Agent 2's answer flow and delivery coordinator (recognition source, solvers, model provider,
// renderer, device port). The application's logic, study policy, lock and exam rules stay where they are.
//
// Owner policy, enforced here (never weakened by an option: the floor and the window can only be RAISED):
//   - 300 MB minimum available; 30 s of observed stability before any resource-intensive stage;
//   - ONE admission rule (agreed with Agent 8, R8.7): available >= 300 MB floor + 50 MB bridge reserve (the bridge's
//     own transient: a page raster, the engine hand-off, margin; RH §2) + the stage's declared peak. The in-stage
//     stop stays at the owner's 300 MB floor;
//   - stop when available memory falls below 300 MB DURING a stage, on unmeasurable readings, or on sustained
//     paging (PIR-2); paging must be measured (PIR-1) unless the owner's acknowledgement is recorded;
//   - one stage at a time (sequential), so one model at a time;
//   - no automatic retry: a resource stop HALTS the governor until an explicit resume(); a failed model or
//     recognizer LATCHES its kind until an explicit clearLatch(); nothing re-runs by itself;
//   - explicit resource ownership: every stage registers what it holds (own()); everything is released, in
//     reverse order, whatever the outcome; a release that fails, throws or is not confirmed in time leaves the
//     governor UNRELEASED, which refuses every later stage until recover() confirms the release.
//   - restart: the journal keeps the halt, the latches and the unreleased resources across a restart, and the
//     30 s window starts again empty. Worker threads die with the process, so their entries clear at start;
//     anything else needs a registered recovery that confirms it (a model: unload and confirm).
import { POLICY } from '../lib/resourcePolicy.ts';
import type { Reading, ReadingSource } from './memoryMonitor.ts';

/** RH §2: one page raster (about 17.5 MiB), the engine hand-off (up to 1 MB) and margin. */
export const BRIDGE_RESERVE_MB = 50;
export type GovernorState = 'observing' | 'ready' | 'halted' | 'unreleased';
export type RefusalKind = 'observing' | 'no-room' | 'halted' | 'unreleased' | 'latched' | 'busy';

/** A stage was not started (nothing was acquired). Not a failure of the stage. */
export class ResourceRefusal extends Error {
  override readonly name = 'ResourceRefusal';
  readonly kind: RefusalKind;
  constructor(kind: RefusalKind, message: string) { super(message); this.kind = kind; }
}
/** A running stage was stopped by the resource rules (memory, measurement, paging). The governor is halted. */
export class ResourceStop extends Error {
  override readonly name = 'ResourceStopError';
  constructor(message: string) { super(message); }
}

export type ResourceKind = 'thread' | 'process' | 'model' | 'memory' | 'other';
export interface OwnedResource {
  readonly name: string;
  readonly kind: ResourceKind;
  /** Releases and CONFIRMS the release: true only when the resource is known to be gone. */
  release(): Promise<boolean>;
}
export interface JournalEntry { readonly name: string; readonly kind: ResourceKind; readonly stage: string; readonly at: string; readonly detail?: string }
export interface JournalState {
  readonly v: 1;
  readonly halted: { readonly reason: string; readonly at: string } | null;
  readonly unreleased: readonly JournalEntry[];
  readonly latches: readonly { readonly name: string; readonly reason: string; readonly at: string }[];
}
/** Persistence across restarts (Agent 1: a file under the private data root). */
export interface Journal { load(): Promise<JournalState | null>; save(s: JournalState): Promise<void> }
export function memoryJournal(initial: JournalState | null = null): Journal & { readonly saved: JournalState | null; readonly writes: number } {
  let s = initial, writes = 0;
  return { async load() { return s; }, async save(n) { s = JSON.parse(JSON.stringify(n)); writes++; }, get saved() { return s; }, get writes() { return writes; } };
}
/** Restores a resource left unreleased by an earlier process; true only when its release is confirmed. */
export type Recovery = (entry: JournalEntry) => Promise<boolean>;

export interface Clock {
  now(): number;
  setInterval(fn: () => void, ms: number): unknown;
  clearInterval(h: unknown): void;
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(h: unknown): void;
}
export const realClock: Clock = {
  now: () => performance.now(),
  setInterval: (f, ms) => setInterval(f, ms),
  clearInterval: (h) => clearInterval(h as ReturnType<typeof setInterval>),
  setTimeout: (f, ms) => setTimeout(f, ms),
  clearTimeout: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
};

export interface StageRecord {
  readonly t: 'stage';
  readonly stage: string;
  readonly declaredPeakMB: number;
  readonly requiredMB: number;
  readonly outcome: 'done' | 'refused' | 'resource-stop' | 'cancelled' | 'failed';
  readonly refusal?: RefusalKind;
  readonly reason?: string;
  readonly ms: number;
  readonly availableAtStartMB: number | null;
  readonly minAvailableMB: number | null;
  readonly samples: number;
  readonly released: readonly { readonly name: string; readonly kind: ResourceKind; readonly ok: boolean; readonly ms: number; readonly detail?: string }[];
  readonly strictness: { readonly extraFloorMB: number; readonly peakOverrideMB: number | null } | null;
  readonly pagingUnobservedAck: boolean;
  readonly retries: 0;
}
export interface StateRecord { readonly t: 'state'; readonly from: GovernorState; readonly to: GovernorState; readonly reason: string }
export type GovernorRecord = StageRecord | StateRecord;

export interface GovernorOptions {
  readonly source: ReadingSource;
  /** Can only raise the owner floor (300 MB). */
  readonly floorMB?: number;
  /** The bridge's own transient, added at admission. Can only be raised above BRIDGE_RESERVE_MB (50). */
  readonly bridgeReserveMB?: number;
  /** Can only lengthen the owner window (30 s). */
  readonly windowMs?: number;
  readonly intervalMs?: number;
  readonly pagingSamples?: number;
  readonly maxPagesPerSecond?: number;
  /** The owner's recorded acknowledgement that paging cannot be measured (S6-H07). Recorded in every record. */
  readonly pagingUnobservedAck?: boolean;
  readonly releaseTimeoutMs?: number;
  readonly journal?: Journal;
  readonly recoveries?: Partial<Record<ResourceKind, Recovery>>;
  readonly clock?: Clock;
  readonly onRecord?: (r: GovernorRecord) => void;
}

export interface StageOptions {
  readonly peakMB: number;
  /** A failure (not a refusal, not the caller's cancellation) latches this name until clearLatch(). */
  readonly latch?: string;
  /** Narrows `latch`: only a failure for which this returns true latches (a refusal while latched still applies). */
  readonly latchIf?: (error: unknown) => boolean;
  /** The caller's signal. Re-checked after the admission reading: a signal fired while admission waited stops fn
   *  from starting (#15 / A9 L11: Agent 2 aborts it on every lock change before the lock is written). */
  readonly signal?: AbortSignal;
  /** Opt-in (A5 #15 precision finding; delivery only). When the CALLER's signal stops fn after it started, wait at
   *  most this long (capped at MAX_CANCEL_GRACE_MS, injected clock) for fn's own answer and settle with it: a value
   *  (it finished) or its own error (e.g. a transport's not-sent marker). The slot stays held while waiting, so no
   *  other stage starts beside it. A resource stop never waits, and one arriving during the wait ends it. Past the
   *  bound the stage settles with the caller's reason, as without this option. */
  readonly cancelGraceMs?: number;
}
export const MAX_CANCEL_GRACE_MS = 5_000;
export interface StageContext { readonly signal: AbortSignal; own(r: OwnedResource): void }

export interface Governor {
  start(): Promise<void>;
  stop(): void;
  readonly state: GovernorState;
  status(): { state: GovernorState; reason: string; windowMs: number; samples: number; lastAvailableMB: number | null; unreleased: readonly JournalEntry[]; latches: readonly string[]; halted: string | null };
  /** Synchronous admission from the observed window (for synchronous ports such as the renderer). */
  admit(peakMB: number): { ok: true } | { ok: false; kind: RefusalKind; reason: string };
  stage<T>(name: string, o: StageOptions, fn: (ctx: StageContext) => Promise<T>): Promise<T>;
  stageSync<T>(name: string, o: StageOptions, fn: () => T): T;
  latched(name: string): boolean;
  /** Owner or operator actions. Each is recorded; none happens by itself. */
  resume(note: string): Promise<void>;
  clearLatch(name: string, note: string): Promise<void>;
  recover(): Promise<{ released: number; remaining: number }>;
  /** Acceptance hook (X-7): can only make admission STRICTER. */
  setStrictness(s: { extraFloorMB?: number; peakOverrideMB?: number | null } | null): void;
  /** Takes one sample now (also driven by the interval). */
  sample(): Promise<void>;
}

const iso = () => new Date().toISOString();
const raceAbort = <T>(p: Promise<T>, signal: AbortSignal): Promise<T> => new Promise<T>((res, rej) => {
  if (signal.aborted) { rej(signal.reason); return; }
  const on = () => rej(signal.reason);
  signal.addEventListener('abort', on, { once: true });
  p.then((v) => { signal.removeEventListener('abort', on); res(v); }, (e) => { signal.removeEventListener('abort', on); rej(e); });
});

export function createGovernor(o: GovernorOptions): Governor {
  const floor = Math.max(POLICY.floorMB, o.floorMB ?? POLICY.floorMB);
  const reserve = Math.max(BRIDGE_RESERVE_MB, o.bridgeReserveMB ?? BRIDGE_RESERVE_MB);
  const windowMs = Math.max(POLICY.settleSeconds * 1000, o.windowMs ?? POLICY.settleSeconds * 1000);
  const intervalMs = o.intervalMs ?? POLICY.sampleMs;
  if (!(intervalMs > 0 && intervalMs <= 1000)) throw new RangeError('intervalMs must be in (0, 1000]: the owner rule samples at least once a second');
  const pagingNeed = Math.max(1, o.pagingSamples ?? 2);
  const maxPages = o.maxPagesPerSecond ?? 0;
  const ack = o.pagingUnobservedAck === true;
  const releaseTimeoutMs = o.releaseTimeoutMs ?? 10_000;
  const clock = o.clock ?? realClock;
  const journal = o.journal ?? memoryJournal();
  const emit = (r: GovernorRecord) => { try { o.onRecord?.(r); } catch { /* telemetry never breaks the governor */ } };

  let samples: { t: number; r: Reading; bad: string | null }[] = [];
  let windowStart = clock.now();
  let timer: unknown = null;
  let sampling = false;
  let pagingRun = 0;
  let prev: Reading | null = null;
  let halted: { reason: string; at: string } | null = null;
  let unreleased: JournalEntry[] = [];
  let latches: { name: string; reason: string; at: string }[] = [];
  let strict: { extraFloorMB: number; peakOverrideMB: number | null } | null = null;
  let busy = false;
  let current: { ac: AbortController; min: number; n: number } | null = null;
  let lastState: GovernorState = 'observing';

  const effFloor = () => floor + (strict?.extraFloorMB ?? 0);
  const required = (peak: number) => effFloor() + reserve + Math.max(peak, strict?.peakOverrideMB ?? 0);

  function computeState(): { state: GovernorState; reason: string } {
    if (unreleased.length > 0) return { state: 'unreleased', reason: `not released: ${unreleased.map((u) => u.name).join(', ')}` };
    if (halted !== null) return { state: 'halted', reason: `halted: ${halted.reason}` };
    const now = clock.now();
    const recent = samples.filter((s) => s.t >= now - windowMs);
    if (now - windowStart < windowMs || recent.length === 0) return { state: 'observing', reason: `stability window ${Math.round((now - windowStart) / 1000)} s of ${windowMs / 1000} s` };
    // contiguous: no gap longer than 2.5 intervals inside the window
    let last = now - windowMs;
    for (const s of recent) { if (s.t - last > 2.5 * intervalMs) return { state: 'observing', reason: 'stability window has a gap in sampling' }; last = s.t; }
    if (now - last > 2.5 * intervalMs) return { state: 'observing', reason: 'sampling stalled' };
    const bad = recent.find((s) => s.bad !== null);
    if (bad) return { state: 'observing', reason: `not stable in the last ${windowMs / 1000} s: ${bad.bad}` };
    return { state: 'ready', reason: 'stable' };
  }
  function noteState(reason?: string) {
    const s = computeState();
    if (s.state !== lastState) { emit({ t: 'state', from: lastState, to: s.state, reason: reason ?? s.reason }); lastState = s.state; }
    return s;
  }
  async function persist(): Promise<void> {
    try { await journal.save({ v: 1, halted, unreleased, latches }); }
    catch { if (halted === null) halted = { reason: 'journal not writable (state cannot survive a restart)', at: iso() }; }
  }

  /** Judges one reading. `stageFloor` applies while a stage runs (the floor; the peak was checked at admission). */
  function judge(r: Reading): string | null {
    if (!Number.isFinite(r.availableMB)) return 'available memory not measurable';
    if (r.availableMB < effFloor()) return `available ${Math.round(r.availableMB)} MB < ${effFloor()} MB floor`;
    if (r.paging === null) { pagingRun = 0; return ack ? null : 'paging not measured (not settled)'; }
    let paging = false;
    if (r.paging.kind === 'rate') paging = r.paging.in > maxPages;
    else if (prev?.paging?.kind === 'cumulative') paging = r.paging.in - prev.paging.in > 0 || r.paging.out - prev.paging.out > 0;
    if (!paging) { pagingRun = 0; return null; }
    pagingRun++;
    return pagingRun >= pagingNeed ? 'sustained paging' : null;
  }

  async function sample(): Promise<void> {
    if (sampling) return;
    sampling = true;
    try {
      let r: Reading;
      try { r = await o.source(); } catch { r = { availableMB: NaN, paging: null }; }
      if (r === null || typeof r !== 'object') r = { availableMB: NaN, paging: null };
      const t = clock.now();
      const bad = judge(r);
      prev = r;
      samples.push({ t, r, bad });
      const keep = t - windowMs - 3 * intervalMs;
      if (samples.length > 0 && samples[0]!.t < keep) samples = samples.filter((s) => s.t >= keep);
      if (current !== null) {
        if (Number.isFinite(r.availableMB)) current.min = Math.min(current.min, r.availableMB);
        current.n++;
        if (bad !== null && !current.ac.signal.aborted) current.ac.abort(new ResourceStop(`resource stop: ${bad}`));
      }
      noteState();
    } finally { sampling = false; }
  }

  async function releaseAll(owned: OwnedResource[], stage: string): Promise<StageRecord['released']> {
    const out: { name: string; kind: ResourceKind; ok: boolean; ms: number; detail?: string }[] = [];
    for (const res of [...owned].reverse()) {
      const t0 = clock.now();
      let ok = false, detail: string | undefined;
      try {
        let h: unknown;
        const timeout = new Promise<boolean>((r) => { h = clock.setTimeout(() => { detail = `not confirmed within ${releaseTimeoutMs} ms`; r(false); }, releaseTimeoutMs); });
        ok = (await Promise.race([res.release().then((v) => v === true, (e) => { detail = `release threw: ${String((e as Error)?.name ?? 'Error')}`; return false; }), timeout])) === true;
        clock.clearTimeout(h);
        if (!ok && detail === undefined) detail = 'release not confirmed';
      } catch { ok = false; detail = 'release threw'; }
      out.push({ name: res.name, kind: res.kind, ok, ms: Math.round(clock.now() - t0), ...(detail === undefined ? {} : { detail }) });
      if (!ok) unreleased.push({ name: res.name, kind: res.kind, stage, at: iso(), ...(detail === undefined ? {} : { detail }) });
    }
    if (out.some((x) => !x.ok)) { await persist(); noteState('release not confirmed'); }
    return out;
  }

  function admit(peakMB: number, holdsSlot = false): { ok: true } | { ok: false; kind: RefusalKind; reason: string } {
    const s = computeState();
    if (s.state !== 'ready') return { ok: false, kind: s.state === 'unreleased' ? 'unreleased' : s.state === 'halted' ? 'halted' : 'observing', reason: s.reason };
    if (busy && !holdsSlot) return { ok: false, kind: 'busy', reason: 'another stage is running (one at a time)' };
    const last = samples[samples.length - 1]!;
    const need = required(peakMB);
    if (!(last.r.availableMB >= need)) return { ok: false, kind: 'no-room', reason: `available ${Math.round(last.r.availableMB)} MB < ${need} MB (floor ${effFloor()} + reserve ${reserve} + peak ${Math.max(peakMB, strict?.peakOverrideMB ?? 0)})` };
    return { ok: true };
  }

  const base = (name: string, peakMB: number) => ({ t: 'stage' as const, stage: name, declaredPeakMB: peakMB, requiredMB: required(peakMB), strictness: strict, pagingUnobservedAck: ack, retries: 0 as const });

  function refuse(name: string, o2: StageOptions, kind: RefusalKind, reason: string): never {
    emit({ ...base(name, o2.peakMB), outcome: 'refused', refusal: kind, reason, ms: 0, availableAtStartMB: samples.at(-1)?.r.availableMB ?? null, minAvailableMB: null, samples: 0, released: [] });
    throw new ResourceRefusal(kind, `${name}: ${reason}`);
  }
  function preCheck(name: string, o2: StageOptions, holdsSlot = false) {
    if (o2.latch !== undefined && latches.some((l) => l.name === o2.latch)) refuse(name, o2, 'latched', `${o2.latch} failed earlier; an explicit clearLatch() is needed (no automatic retry)`);
    const a = admit(o2.peakMB, holdsSlot);
    if (!a.ok) refuse(name, o2, a.kind, a.reason);
  }

  /** fn's own settlement within `ms` on the governor's clock; null at the bound or on a resource stop. */
  function settleWithin<T>(p: Promise<T>, ms: number, stop: AbortSignal): Promise<{ ok: true; value: T } | { ok: false; error: unknown } | null> {
    return new Promise((res) => {
      if (stop.aborted) { res(null); return; }
      const end = (v: { ok: true; value: T } | { ok: false; error: unknown } | null) => { clock.clearTimeout(h); stop.removeEventListener('abort', onStop); res(v); };
      const onStop = () => end(null);
      const h = clock.setTimeout(() => end(null), ms);
      stop.addEventListener('abort', onStop, { once: true });
      p.then((value) => end({ ok: true, value }), (error: unknown) => end({ ok: false, error }));
    });
  }

  async function stage<T>(name: string, o2: StageOptions, fn: (ctx: StageContext) => Promise<T>): Promise<T> {
    o2.signal?.throwIfAborted();
    if (busy) refuse(name, o2, 'busy', 'another stage is running (one at a time)');
    busy = true; // the slot is taken at call time: first come, first served
    try {
      await sample(); // admission on a fresh reading (synchronous ports use the last one, at most 1 s old)
      preCheck(name, o2, true);
      o2.signal?.throwIfAborted(); // #15 / A9 L11: fired during the admission wait (a lock or a cancellation): fn never starts
    } catch (e) { busy = false; throw e; }
    const ac = new AbortController();
    const signal = o2.signal ? AbortSignal.any([o2.signal, ac.signal]) : ac.signal;
    const startMB = samples.at(-1)!.r.availableMB;
    current = { ac, min: startMB, n: 0 };
    const owned: OwnedResource[] = [];
    const t0 = clock.now();
    let outcome: StageRecord['outcome'] = 'done', reason: string | undefined, error: unknown = null, value: T | undefined;
    try {
      // fn starts synchronously here (an async IIFE still turns a synchronous throw into a rejection).
      const work = (async () => fn({ signal, own: (r) => { owned.push(r); } }))();
      work.catch(() => { /* settled through raceAbort or the cancel grace; never an unhandled rejection */ });
      try { value = await raceAbort(work, signal); }
      catch (e) {
        const g = o2.cancelGraceMs ?? 0; // NaN or negative: no wait; anything larger (Infinity included): the cap (A6 nit)
        const grace = Number.isNaN(g) || g <= 0 ? 0 : Math.min(g, MAX_CANCEL_GRACE_MS);
        if (grace === 0 || ac.signal.aborted || o2.signal?.aborted !== true || e !== o2.signal.reason) throw e;
        // the caller stopped fn while it ran: its own answer, if it comes within the bound (slot still held)
        const own = await settleWithin(work, grace, ac.signal);
        if (own === null) throw e;
        if (!own.ok) throw own.error;
        value = own.value; reason = 'finished after the caller cancelled';
      }
    } catch (e) {
      error = e;
      if (ac.signal.aborted) { outcome = 'resource-stop'; reason = String((ac.signal.reason as Error)?.message ?? 'resource stop'); }
      else if (o2.signal?.aborted) { outcome = 'cancelled'; reason = 'caller cancelled'; }
      else { outcome = 'failed'; reason = String((e as Error)?.name ?? 'Error'); }
    }
    const cur = current;
    current = null;
    const released = await releaseAll(owned, name);
    busy = false;
    if (outcome === 'resource-stop') { halted = { reason: `${name}: ${reason}`, at: iso() }; await persist(); noteState(reason); }
    if (outcome === 'failed' && o2.latch !== undefined && (o2.latchIf?.(error) ?? true) && !latches.some((l) => l.name === o2.latch)) { latches.push({ name: o2.latch, reason: `${name} failed: ${reason}`, at: iso() }); await persist(); }
    emit({ ...base(name, o2.peakMB), outcome, ...(reason === undefined ? {} : { reason }), ms: Math.round(clock.now() - t0), availableAtStartMB: startMB, minAvailableMB: cur.min, samples: cur.n, released });
    if (outcome === 'resource-stop') throw new ResourceStop(reason ?? 'resource stop');
    if (outcome !== 'done') throw error;
    return value as T;
  }

  function stageSync<T>(name: string, o2: StageOptions, fn: () => T): T {
    preCheck(name, o2);
    busy = true;
    const t0 = clock.now();
    const startMB = samples.at(-1)!.r.availableMB;
    try {
      const v = fn();
      emit({ ...base(name, o2.peakMB), outcome: 'done', ms: Math.round(clock.now() - t0), availableAtStartMB: startMB, minAvailableMB: null, samples: 0, released: [] });
      return v;
    } catch (e) {
      emit({ ...base(name, o2.peakMB), outcome: 'failed', reason: String((e as Error)?.name ?? 'Error'), ms: Math.round(clock.now() - t0), availableAtStartMB: startMB, minAvailableMB: null, samples: 0, released: [] });
      if (o2.latch !== undefined && (o2.latchIf?.(e) ?? true) && !latches.some((l) => l.name === o2.latch)) { latches.push({ name: o2.latch, reason: `${name} failed`, at: iso() }); void persist(); }
      throw e;
    } finally { busy = false; }
  }

  const gov: Governor = {
    async start() {
      const j = await journal.load().catch(() => null);
      if (j !== null && j.v === 1) {
        halted = j.halted;
        latches = [...j.latches];
        // Worker threads end with the process that started them: a restart releases them by construction.
        unreleased = j.unreleased.filter((u) => u.kind !== 'thread');
        if (unreleased.length !== j.unreleased.length) await persist();
      }
      windowStart = clock.now();
      samples = [];
      if (timer === null) timer = clock.setInterval(() => { void sample(); }, intervalMs);
      await sample();
    },
    stop() { if (timer !== null) { clock.clearInterval(timer); timer = null; } },
    get state() { return computeState().state; },
    status() {
      const s = computeState();
      return { state: s.state, reason: s.reason, windowMs, samples: samples.length, lastAvailableMB: samples.at(-1)?.r.availableMB ?? null, unreleased: [...unreleased], latches: latches.map((l) => l.name), halted: halted?.reason ?? null };
    },
    admit,
    stage,
    stageSync,
    latched: (n) => latches.some((l) => l.name === n),
    async resume(note) {
      if (halted === null) return;
      emit({ t: 'state', from: lastState, to: 'observing', reason: `resumed by operator: ${note}` });
      halted = null; windowStart = clock.now(); lastState = 'observing';
      await persist();
    },
    async clearLatch(name, note) {
      if (!latches.some((l) => l.name === name)) return;
      latches = latches.filter((l) => l.name !== name);
      emit({ t: 'state', from: lastState, to: lastState, reason: `latch ${name} cleared by operator: ${note}` });
      await persist();
    },
    async recover() {
      const still: JournalEntry[] = [];
      for (const u of unreleased) {
        const rec = o.recoveries?.[u.kind];
        let ok = false;
        if (rec !== undefined) { try { ok = (await rec(u)) === true; } catch { ok = false; } }
        if (!ok) still.push(u);
      }
      const released = unreleased.length - still.length;
      unreleased = still;
      if (released > 0) { windowStart = clock.now(); await persist(); }
      noteState(released > 0 ? 'recovered' : undefined);
      return { released, remaining: still.length };
    },
    setStrictness(s) {
      if (s === null) { strict = null; return; }
      const extra = s.extraFloorMB ?? 0;
      if (!(extra >= 0)) throw new RangeError('strictness can only raise the floor');
      const po = s.peakOverrideMB ?? null;
      if (po !== null && !(po >= 0)) throw new RangeError('peak override must be >= 0 (it only raises a stage peak)');
      strict = { extraFloorMB: extra, peakOverrideMB: po };
    },
    sample,
  };
  return gov;
}
