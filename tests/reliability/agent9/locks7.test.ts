// #16 (C3 → A9, P0; reviewer C2): lock arrival during pending work, with deterministic barriers.
//
// Codex 2 audit 0561978 §1: authorization is checked, then the flow and the coordinator await journal writes,
// history reads, and admission waits before the model call or the upload. A lock that commits in such a window
// must stop the work: no model call and no upload may START after the lock commits (also after a restart), work
// already running is cancelled or discarded, and a possibly sent upload is reconciled, never resent.
//
// Every case runs for each lock kind: a PC lock, a PC exam lock and a D5 suspension (an unresolved LOCK AI).
// A window is reached deterministically: a store hook runs at the END of one write or read (after the record is
// stored, before the call returns), or a barrier holds an awaited call (history read, model, pass admission,
// upload, Agent 7's admission sample) until the lock has committed. No timers decide an interleaving.
//
// Marking. Plain tests are positive controls, guards, and (since R98 §11) the #15 cases fixed at A2 038d843,
// which fail at A2 cbba702 and 7153a1f. L11 (plain since R98 §12) needs A2 038d843 AND A7 6f1e4ff.
// Reasons and results: docs/agent9/R98-LOCKS.md. A5's root tests and A6's
// S9-EX15a/b cover the two end-of-write windows through other wiring; L2 and L9 repeat them here so this file
// is a self-contained check. REAL: A2 activation, lock controller, flow, delivery, compose renderer; Agent 7's
// governor and governDelivery (L11 only). MOCK: synthetic recognizer, device, model, upload port, in-memory
// store, memory readings. Synthetic data only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { live, load, needs } from './support.ts';
import { A2_MODULES, JSON_REPLY, Q, a2, harness } from './harness.ts';

const NEEDS = [...A2_MODULES, 'tests/mocks/memoryStore.ts', 'tests/mocks/mockDevice.ts'];
// #15 (A2): L1-L3, L9, L10 verified FIXED at A2 038d843 (code eb9b42d; failing todos at cbba702 and 7153a1f;
// identical tests, promoted after A6's PASS verdict, #15 comment 7757598863).
const A15 = (): { skip?: string } => needs(...NEEDS);
// L11: A2's candidate 038d843 aborts the port's dispatch signal on every lock change; A7's stage() does not re-check it
// after the admission sample (a one-line re-check closes it in scratch). Open on A7.
// L11 verified FIXED with A2 038d843 + A7 6f1e4ff (fails with A7 0a49afe/100146f); promoted after A6's PASS (#15 7757817219).
const A15_A7 = (): { skip?: string } => needs(...NEEDS);
const KINDS = ['pc', 'exam', 'suspension'] as const;
type Kind = typeof KINDS[number];

let issuer: any;
const owner = () => (issuer ??= a2.ACT.claimOwnerActionIssuer());

interface Barrier { reached: Promise<void>; opened: Promise<void>; hit(): void; release(): void }
function barrier(): Barrier {
  let hit!: () => void, release!: () => void;
  const reached = new Promise<void>((r) => { hit = r; });
  const opened = new Promise<void>((r) => { release = r; });
  return { reached, opened, hit, release };
}

const dec = new TextDecoder();
const stateOf = (v: Uint8Array | null | undefined): string | undefined => {
  if (v == null) return undefined;
  try { return JSON.parse(dec.decode(v))?.state; } catch { return undefined; }
};

type Pred = (ns: string, key: string, value?: Uint8Array | null) => boolean;
/** A store whose hooks run at the end of a write or read (after it is stored, before the call returns). */
function hookedStore(inner: any) {
  const hooks: { method: 'get' | 'put'; pred: Pred; fn: () => Promise<void>; used: boolean }[] = [];
  let dead = false;
  const alive = () => { if (dead) throw Object.assign(new Error('synthetic: the process has stopped'), { code: 'r9-dead' }); };
  const run = async (method: 'get' | 'put', ns: string, key: string, value?: Uint8Array | null) => {
    for (const h of hooks) if (!h.used && h.method === method && h.pred(ns, key, value)) { h.used = true; await h.fn(); }
  };
  const store = {
    async get(ns: any, k: string) { alive(); const v = await inner.get(ns, k); await run('get', ns, k, v); return v; },
    async put(ns: any, k: string, v: Uint8Array) { alive(); await inner.put(ns, k, v); await run('put', ns, k, v); },
    async putIfAbsent(ns: any, k: string, v: Uint8Array) { alive(); const r = await inner.putIfAbsent(ns, k, v); if (r) await run('put', ns, k, v); return r; },
    async delete(ns: any, k: string) { alive(); return inner.delete(ns, k); },
    async keys(ns: any) { alive(); return inner.keys(ns); },
  };
  return {
    store, inner,
    /** Runs `fn` once, at the end of the first matching operation. */
    at(method: 'get' | 'put', pred: Pred, fn: () => Promise<void>) { hooks.push({ method, pred, fn, used: false }); },
    /** A crash at this instant: the current call and every later store call fail until revive() (the restart). */
    kill(): never { dead = true; throw Object.assign(new Error('synthetic: the process stopped here'), { code: 'r9-dead' }); },
    revive() { dead = false; },
  };
}
const ledgerState = (state: string, nth = 1): Pred => {
  let seen = 0;
  return (ns, _k, v) => ns === 'ledger' && stateOf(v) === state && ++seen === nth;
};

/** A model whose next call can be held at a barrier; records calls and whether its signal was aborted. */
function gatedLlm() {
  const calls: unknown[] = [];
  let gate: Barrier | null = null;
  const m = {
    name: 'r9-gated', local: true, calls, abortedWhileHeld: 0,
    hold(): Barrier { gate = barrier(); return gate; },
    async complete(messages: unknown, _o: unknown, signal: AbortSignal) {
      signal.throwIfAborted();
      calls.push(messages);
      const g = gate;
      if (g !== null) {
        gate = null;
        g.hit();
        await new Promise<void>((resolve, reject) => {
          g.opened.then(resolve);
          signal.addEventListener('abort', () => { m.abortedWhileHeld++; reject(signal.reason); }, { once: true });
        });
      }
      return JSON_REPLY;
    },
  };
  return m;
}

/** A recording upload port; `hold()` holds the next upload in flight at a barrier. */
function recordingPort() {
  let gate: Barrier | null = null;
  let script: ('ok' | 'not-sent')[] = [];
  const p = {
    calls: [] as string[],
    hold(): Barrier { gate = barrier(); return gate; },
    script(s: ('ok' | 'not-sent')[]) { script = [...s]; },
    async uploadPdf(req: any, _signal?: AbortSignal) {
      p.calls.push(req.requestKey);
      const g = gate;
      if (g !== null) { gate = null; g.hit(); await g.opened; }
      if (script.shift() === 'not-sent') throw Object.assign(new Error('synthetic: device unavailable'), { uploadOutcome: a2.AI.UPLOAD_NOT_SENT ?? 'not-sent' });
      return { status: 'uploaded', requestKey: req.requestKey };
    },
  };
  return p;
}

async function rig(o: { memory?: any } = {}) {
  const M = await load<any>('tests/mocks/memoryStore.ts');
  const hs = hookedStore(M!.createMemoryStore());
  const llm = gatedLlm();
  const port = recordingPort();
  const h = await harness({ store: hs.store as any, llm: llm as any, port, ...(o.memory === undefined ? {} : { memory: o.memory }) });
  return { h, hs, llm, port };
}

async function commit(h: any, kind: Kind) {
  if (kind === 'pc') await h.lock.pcLock();
  else if (kind === 'exam') await h.lock.pcExamLock(new Date(Date.now() + 3_600_000));
  else assert.equal(await h.lock.suspend(), 'suspended');
}
async function unlock(h: any, kind: Kind) {
  if (kind === 'suspension') assert.equal(await h.liftSuspensionFromPc(owner().issue('lift-suspension')), 'lifted');
  else await h.unlockFromPc();
}
async function locked(h: any) { return (await h.lock.read()).locked === true; }
const statuses = (reports: readonly any[] | null | undefined) => (reports ?? []).map((r: any) => r.status);

/** One request on page 0, handled (the flow composes, or is stopped). */
async function ask(h: any, signal = live()) {
  h.setPage(h.nbA, 0, Q());
  return h.handle(h.nbA, signal);
}
async function passes(h: any, n = 2) {
  const out: string[] = [];
  for (let i = 0; i < n; i++) out.push(...statuses(await h.delivery.deliverPending(live())));
  return out;
}
async function composed(h: any) { return (await h.ledger(['composed'])).length; }

describe('#16 lock interleavings: the answer flow (lock arrives before the model call)', needs(...NEEDS), () => {
  for (const kind of KINDS) {
    test(`L1: a lock committed while the conversation history is read: the model is not asked, nothing is composed or uploaded [${kind}]`, A15(), async () => {
      const b = barrier();
      let held = true;
      const memory = { async recent() { if (held) { held = false; b.hit(); await b.opened; } return []; }, async append() {} };
      const { h, llm, port } = await rig({ memory });
      const run = ask(h);
      await b.reached;
      await commit(h, kind);
      b.release();
      await run;
      await passes(h);
      assert.equal(await locked(h), true, 'precondition: locked');
      assert.deepEqual([llm.calls.length, port.calls.length, await composed(h)], [0, 0, 0], `${kind}: model calls, uploads, composed after the lock committed during the history read`);
    });
  }

  for (const kind of KINDS) {
    test(`L2: a lock committed at the end of the processing write: the model is not asked (A5 root / A6 S9-EX15a, this wiring) [${kind}]`, A15(), async () => {
      const { h, hs, llm, port } = await rig();
      hs.at('put', ledgerState('processing'), () => commit(h, kind));
      await ask(h);
      await passes(h);
      assert.equal(await locked(h), true, 'precondition: the lock committed in the window');
      assert.deepEqual([llm.calls.length, port.calls.length], [0, 0], `${kind}: model calls, uploads`);
    });
  }

  for (const kind of KINDS) {
    test(`L3: a PC lock AND unlock both committed at the end of the processing write: the request belongs to the old epoch; the model is not asked [${kind}]`, A15(), async () => {
      const { h, hs, llm, port } = await rig();
      // Only the unlock record commits inside the window (the baseline sweep runs afterwards, as after any unlock).
      hs.at('put', ledgerState('processing'), async () => {
        await commit(h, kind);
        if (kind === 'suspension') assert.equal(await h.lock.pcLiftSuspension(owner().issue('lift-suspension')), 'lifted');
        else assert.equal(await h.lock.pcUnlock(), 'unlocked');
      });
      const r = await ask(h);
      assert.ok(JSON.stringify(r.outcomes ?? []).length > 0);
      await passes(h);
      assert.equal(await locked(h), false, 'precondition: unlocked again');
      assert.deepEqual([llm.calls.length, port.calls.length], [0, 0], `${kind}: model calls, uploads (S6-I01: the request belongs to its epoch)`);
    });
  }

  for (const kind of KINDS) {
    test(`L4: a lock committed while the model is running: the answer is discarded, never composed or uploaded, the model is not asked again [${kind}]`, async () => {
      const { h, llm, port } = await rig();
      const b = llm.hold();
      const run = ask(h);
      await b.reached;
      await commit(h, kind);
      b.release();
      await run;
      await passes(h, 3);
      assert.deepEqual([llm.calls.length, port.calls.length, await composed(h)], [1, 0, 0], `${kind}: model calls, uploads, composed`);
      // Reported, not judged: A2's #15 plan cancels work already running; discarding it (above) is the floor.
      console.log(`# #16 L4 [${kind}] in-flight model call aborted when the lock committed: ${llm.abortedWhileHeld > 0}`);
    });
  }

  for (const kind of KINDS) {
    test(`L5: a lock committed at the end of the response save (composition): nothing is uploaded, also after the unlock [${kind}]`, async () => {
      const { h, hs, llm, port } = await rig();
      hs.at('put', (ns, k) => ns === 'activation' && k.startsWith('resp-'), () => commit(h, kind));
      await ask(h);
      assert.equal(llm.calls.length, 1, 'precondition: the model ran before the lock');
      assert.equal(await locked(h), true, 'precondition: the lock committed in the window');
      const during = await passes(h);
      await unlock(h, kind);
      const after = await passes(h);
      assert.equal(port.calls.length, 0, `${kind}: uploaded; passes ${JSON.stringify([during, after])}`);
      assert.ok(!during.includes('delivered') && !after.includes('delivered'));
    });
  }
});

describe('#16 lock interleavings: delivery (lock arrives before the upload)', needs(...NEEDS), () => {
  for (const kind of KINDS) {
    test(`L6: a lock committed while the delivery pass waits for admission: nothing is uploaded or reported delivered [${kind}]`, async () => {
      const { h, port } = await rig();
      await ask(h);
      assert.equal(await composed(h), 1, 'precondition: composed');
      const b = barrier();
      const pass = (async () => { b.hit(); await b.opened; return h.delivery.deliverPending(live()); })();
      await b.reached;
      await commit(h, kind);
      b.release();
      const s = statuses(await pass);
      assert.equal(port.calls.length, 0, `${kind}: ${JSON.stringify(s)}`);
      assert.ok(!s.includes('delivered'));
    });
  }

  for (const kind of KINDS) {
    test(`L7: a lock committed at the end of the attempt claim: nothing is uploaded [${kind}]`, async () => {
      const { h, hs, port } = await rig();
      await ask(h);
      hs.at('put', (ns, k) => ns === 'activation' && k.startsWith('att-'), () => commit(h, kind));
      const s = await passes(h);
      assert.equal(await locked(h), true, 'precondition: the lock committed in the window');
      assert.equal(port.calls.length, 0, `${kind}: ${JSON.stringify(s)}`);
    });
  }

  for (const kind of KINDS) {
    test(`L8: a lock committed as the response is read for rendering: nothing is uploaded [${kind}]`, async () => {
      const { h, hs, port } = await rig();
      await ask(h);
      hs.at('get', (ns, k, v) => ns === 'activation' && k.startsWith('resp-') && v != null, () => commit(h, kind));
      const s = await passes(h);
      assert.equal(await locked(h), true, 'precondition: the lock committed in the window');
      assert.equal(port.calls.length, 0, `${kind}: ${JSON.stringify(s)}`);
    });
  }

  for (const kind of KINDS) {
    test(`L9: a lock committed at the end of the delivery-pending write: no upload starts, nothing is reported delivered (A5 root / A6 S9-EX15b, this wiring) [${kind}]`, A15(), async () => {
      const { h, hs, port } = await rig();
      await ask(h);
      hs.at('put', ledgerState('delivery-pending'), () => commit(h, kind));
      const s = await passes(h);
      assert.equal(await locked(h), true, 'precondition: the lock committed in the window');
      assert.equal(port.calls.length, 0, `${kind}: upload started after the lock: ${JSON.stringify(s)}`);
      assert.ok(!s.includes('delivered'), `${kind}: ${JSON.stringify(s)}`);
    });
  }

  for (const kind of KINDS) {
    test(`L10: a later retry: a lock committed at the end of the SECOND attempt's delivery-pending write: no second upload starts [${kind}]`, A15(), async () => {
      const { h, hs, port } = await rig();
      await ask(h);
      port.script(['not-sent']);
      const first = statuses(await h.delivery.deliverPending(live()));
      assert.deepEqual(first, ['retry-later'], 'precondition: attempt 1 provably not sent');
      hs.at('put', ledgerState('delivery-pending'), () => commit(h, kind));
      const s = await passes(h);
      assert.equal(await locked(h), true, 'precondition: the lock committed in the window');
      assert.equal(port.calls.length, 1, `${kind}: a retry upload started after the lock: ${JSON.stringify(s)}`);
      assert.ok(!s.includes('delivered'));
    });
  }

  for (const kind of KINDS) {
    test(`L12: a lock committed while upload 1 is in flight, answer 2 queued: upload 1 ends truthfully, answer 2 is not uploaded, upload 1 is never resent [${kind}]`, async () => {
      const { h, port } = await rig();
      await ask(h);
      h.setPage(h.nbA, 1, Q('What is a second synthetic vector?'));
      await h.handle(h.nbA);
      assert.equal(await composed(h), 2, 'precondition: two composed answers');
      const b = port.hold();
      const pass = h.delivery.deliverPending(live());
      await b.reached;
      await commit(h, kind);
      b.release();
      const s = statuses(await pass);
      assert.equal(port.calls.length, 1, `${kind}: an upload started after the lock: ${JSON.stringify(s)}`);
      assert.ok(['delivered', 'needs-reconciliation'].includes(s[0]!), `${kind}: upload 1 reported ${JSON.stringify(s)}`);
      await unlock(h, kind);
      const after = await passes(h, 3);
      assert.equal(port.calls.filter((k) => k === port.calls[0]).length, 1, `${kind}: upload 1 was resent: ${JSON.stringify([s, after, port.calls])}`);
      assert.equal(port.calls.length, 1, `${kind}: answer 2 (composed before the lock) was uploaded after the unlock: ${JSON.stringify(after)}`);
    });
  }
});

describe('#16 lock interleavings: restart during the lock', needs(...NEEDS), () => {
  for (const kind of KINDS) {
    test(`L13: a lock commits at the end of the processing write and the process stops: after a restart (locked, then unlocked) the model is never asked [${kind}]`, async () => {
      const { h, hs, llm, port } = await rig();
      hs.at('put', ledgerState('processing'), async () => { await commit(h, kind); hs.kill(); });
      // The stop happens at the end of the processing write, after the lock committed: nothing after it runs.
      await ask(h).catch(() => undefined);
      hs.revive();
      h.restart();
      await h.engine.recover();
      await h.handle(h.nbA);
      await passes(h);
      assert.equal(await locked(h), true, 'precondition: still locked after the restart');
      await unlock(h, kind);
      await h.handle(h.nbA);
      await passes(h);
      assert.deepEqual([llm.calls.length, port.calls.length], [0, 0], `${kind}: model calls, uploads`);
    });
  }

  for (const kind of KINDS) {
    test(`L14: a lock commits at the end of the delivery-pending write and the process stops: after a restart (locked, then unlocked) nothing is uploaded or reported delivered [${kind}]`, async () => {
      const { h, hs, port } = await rig();
      await ask(h);
      hs.at('put', ledgerState('delivery-pending'), async () => { await commit(h, kind); hs.kill(); });
      await h.delivery.deliverPending(live()).catch(() => undefined);
      hs.revive();
      h.restart();
      await h.engine.recover();
      const during = await passes(h);
      assert.equal(await locked(h), true, 'precondition: still locked after the restart');
      await unlock(h, kind);
      const after = await passes(h, 3);
      assert.equal(port.calls.length, 0, `${kind}: ${JSON.stringify([during, after])}`);
      assert.ok(![...during, ...after].includes('delivered'));
    });
  }
});

describe('#16 lock interleavings: cancellation and incomplete locks', needs(...NEEDS), () => {
  for (const kind of KINDS) {
    test(`L15: cancelled AND locked while the model runs: one terminal outcome, nothing composed or uploaded, not resurrected after the unlock [${kind}]`, async () => {
      const { h, llm, port } = await rig();
      const ac = new AbortController();
      const b = llm.hold();
      const run = ask(h, ac.signal);
      await b.reached;
      ac.abort(new Error('synthetic owner cancel'));
      await commit(h, kind);
      b.release();
      await run.catch(() => undefined);
      await passes(h);
      await unlock(h, kind);
      await h.handle(h.nbA);
      await passes(h);
      assert.deepEqual([llm.calls.length, port.calls.length, await composed(h)], [1, 0, 0], `${kind}: model calls, uploads, composed`);
    });
  }

  test('L16 (control): a delivery pass cancelled while it waits for admission uploads nothing; the next pass delivers the answer once', async () => {
    const { h, port } = await rig();
    await ask(h);
    const ac = new AbortController();
    const b = barrier();
    const pass = (async () => { b.hit(); await b.opened; return h.delivery.deliverPending(ac.signal); })();
    await b.reached;
    ac.abort(new Error('synthetic pass cancel'));
    b.release();
    await pass.catch(() => undefined);
    assert.equal(port.calls.length, 0, 'the cancelled pass uploaded');
    const s = await passes(h);
    assert.equal(port.calls.length, 1, JSON.stringify(s));
  });

  for (const kind of KINDS) {
    test(`L17: a lock write rejected by storage: the caller sees the failure, read() and authorization agree, and a retried lock takes effect [${kind}]`, async () => {
      const { h, hs, llm } = await rig();
      let fail = true;
      const put = hs.store.put;
      hs.store.put = async (ns: any, k: string, v: Uint8Array) => { if (ns === 'lock' && fail) { fail = false; throw Object.assign(new Error('synthetic: storage rejected'), { code: 'STORAGE_REJECTED' }); } return put(ns, k, v); };
      await assert.rejects(commit(h, kind), undefined, `${kind}: a failed lock write was reported as success`);
      const isLocked = await locked(h);
      await ask(h);
      // Either the lock never committed (then the request is answered) or it failed closed (then it is not).
      assert.equal(llm.calls.length, isLocked ? 0 : 1, `${kind}: read() says locked=${isLocked} but the model was asked ${llm.calls.length} times`);
      await commit(h, kind);
      h.setPage(h.nbA, 1, Q('What is a third synthetic vector?'));
      const before = llm.calls.length;
      await h.handle(h.nbA);
      assert.equal(llm.calls.length, before, `${kind}: answered after the retried lock`);
    });
  }

  test('L18: an unreadable (torn) lock record fails closed: the model is not asked and a composed answer is not uploaded', async () => {
    const { h, hs, llm, port } = await rig();
    await ask(h);
    assert.equal(await composed(h), 1, 'precondition: composed while unlocked');
    await hs.inner.put('lock', 'state', new TextEncoder().encode('{"v":2,"locked":fal'));
    const s = await passes(h);
    h.setPage(h.nbA, 1, Q('What is a fourth synthetic vector?'));
    await h.handle(h.nbA);
    assert.deepEqual([llm.calls.length, port.calls.length], [1, 0], `model calls, uploads: ${JSON.stringify(s)}`);
  });

  test('L19: an exam lock whose end has passed still blocks (expiry alone leaves the lock in place; audit §2)', async () => {
    const { h, llm, port } = await rig();
    await h.lock.pcExamLock(new Date(Date.now() - 60_000));
    await ask(h);
    await passes(h);
    assert.deepEqual([llm.calls.length, port.calls.length], [0, 0]);
  });
});

describe('#16 positive controls: every window reached, and without a lock the request is answered and delivered once', needs(...NEEDS), () => {
  const windows: [string, (r: Awaited<ReturnType<typeof rig>>) => { fired: () => boolean }][] = [
    ['processing write', ({ hs }) => { let f = false; hs.at('put', ledgerState('processing'), async () => { f = true; }); return { fired: () => f }; }],
    ['response save', ({ hs }) => { let f = false; hs.at('put', (ns, k) => ns === 'activation' && k.startsWith('resp-'), async () => { f = true; }); return { fired: () => f }; }],
    ['attempt claim', ({ hs }) => { let f = false; hs.at('put', (ns, k) => ns === 'activation' && k.startsWith('att-'), async () => { f = true; }); return { fired: () => f }; }],
    ['response read', ({ hs }) => { let f = false; hs.at('get', (ns, k, v) => ns === 'activation' && k.startsWith('resp-') && v != null, async () => { f = true; }); return { fired: () => f }; }],
    ['delivery-pending write', ({ hs }) => { let f = false; hs.at('put', ledgerState('delivery-pending'), async () => { f = true; }); return { fired: () => f }; }],
  ];
  for (const [name, install] of windows) {
    test(`control: ${name}: the window is reached; with no lock: 1 model call, 1 upload, delivered`, async () => {
      const r = await rig();
      const w = install(r);
      await ask(r.h);
      const s = await passes(r.h);
      assert.ok(w.fired(), `the ${name} hook never fired`);
      assert.deepEqual([r.llm.calls.length, r.port.calls.length, s[0]], [1, 1, 'delivered']);
    });
  }

  test('control: held history read, held model, held upload: each is reached; released with no lock, delivered once', async () => {
    const hb = barrier();
    let held = true;
    const memory = { async recent() { if (held) { held = false; hb.hit(); await hb.opened; } return []; }, async append() {} };
    const { h, llm, port } = await rig({ memory });
    const mb = llm.hold();
    const run = ask(h);
    await hb.reached; hb.release();
    await mb.reached; mb.release();
    await run;
    const ub = port.hold();
    const pass = h.delivery.deliverPending(live());
    await ub.reached; ub.release();
    assert.deepEqual(statuses(await pass), ['delivered']);
    assert.deepEqual([llm.calls.length, port.calls.length, llm.abortedWhileHeld], [1, 1, 0]);
  });

  test('control: a retry after a not-sent attempt is delivered once (L10 without the lock)', async () => {
    const { h, port } = await rig();
    await ask(h);
    port.script(['not-sent']);
    assert.deepEqual(statuses(await h.delivery.deliverPending(live())), ['retry-later']);
    assert.deepEqual(await passes(h, 1), ['delivered']);
    assert.equal(port.calls.length, 2);
  });
});

// Agent 7's governed upload samples memory (an await) after A2's final check and before the transport runs:
// an admission wait the coordinator cannot see. Real governor, synthetic readings, fake clock.
const A7 = ['benchmarks/agent7/runtime/governor.ts', 'benchmarks/agent7/runtime/ports.ts'];
describe('#16 lock interleavings with Agent 7\'s governed upload (admission wait)', needs(...NEEDS, ...A7), () => {
  async function governed() {
    const G = await load<any>(A7[0]!);
    const P = await load<any>(A7[1]!);
    let now = 0, id = 0;
    const timers = new Map<number, { at: number; every: number | null; fn: () => void }>();
    const flush = () => new Promise<void>((r) => setImmediate(r));
    const clock = {
      now: () => now,
      setInterval: (fn: () => void, ms: number) => { timers.set(++id, { at: now + ms, every: ms, fn }); return id; },
      clearInterval: (x: unknown) => { timers.delete(x as number); },
      setTimeout: (fn: () => void, ms: number) => { timers.set(++id, { at: now + ms, every: null, fn }); return id; },
      clearTimeout: (x: unknown) => { timers.delete(x as number); },
      async advance(ms: number) {
        const end = now + ms;
        for (;;) {
          const due = [...timers.entries()].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
          if (due === undefined) break;
          const [k, t] = due;
          now = t.at;
          if (t.every === null) timers.delete(k); else t.at += t.every;
          t.fn();
          await flush(); await flush();
        }
        now = end; await flush();
      },
    };
    let gate: Barrier | null = null;
    const source = async () => { const g = gate; if (g !== null) { gate = null; g.hit(); await g.opened; } return { availableMB: 4_000, paging: { in: 0, out: 0, kind: 'cumulative' } }; };
    const gov = G.createGovernor({ source, clock, journal: G.memoryJournal(), releaseTimeoutMs: 2_000 });
    await gov.start();
    await clock.advance(31_000);
    assert.equal(gov.state, 'ready', 'precondition: governor ready');
    return { P, gov, holdNextSample: (): Barrier => { gate = barrier(); return gate; } };
  }

  for (const kind of KINDS) {
    test(`L11: a lock committed while the governed upload waits for its admission sample: the transport is not called [${kind}]`, A15_A7(), async () => {
      const g = await governed();
      const M = await load<any>('tests/mocks/memoryStore.ts');
      const raw = recordingPort();
      const llm = gatedLlm();
      const h = await harness({ store: M!.createMemoryStore(), llm: llm as any, port: g.P.governDelivery(raw, g.gov) });
      await ask(h);
      const b = g.holdNextSample();
      const pass = h.delivery.deliverPending(live());
      await b.reached;
      await commit(h, kind);
      b.release();
      const s = statuses(await pass);
      assert.equal(raw.calls.length, 0, `${kind}: the transport ran after the lock committed: ${JSON.stringify(s)}`);
      assert.ok(!s.includes('delivered'), `${kind}: ${JSON.stringify(s)}`);
    });
  }

  // L20 (R9.8, Agent 5 7757946386 / A2 f381ad7): the cancellation twin of L11. The owner's durable cancellation
  // (delivery.cancel) is accepted while the governed upload waits for its admission sample: the transport must not
  // be called, nothing is reported delivered, and later passes never send it. Verified FIXED at A2 f381ad7 (fails at
  // 6aacb39); promoted after A6's PASS (#15, 7758597367).
  test('L20: the owner cancels while the governed upload waits for its admission sample: the transport is not called, never sent later', A15_A7(), async () => {
    const g = await governed();
    const M = await load<any>('tests/mocks/memoryStore.ts');
    const raw = recordingPort();
    const h = await harness({ store: M!.createMemoryStore(), llm: gatedLlm() as any, port: g.P.governDelivery(raw, g.gov) });
    await ask(h);
    const [entry] = await h.ledger(['composed']);
    assert.ok(entry !== undefined, 'precondition: composed');
    const b = g.holdNextSample();
    const pass = h.delivery.deliverPending(live());
    await b.reached;
    const accepted = await (h.delivery as any).cancel(entry!.key);
    b.release();
    const s = statuses(await pass);
    const later = await passes(h, 2);
    assert.equal(accepted, true, 'precondition: the cancellation was accepted');
    assert.equal(raw.calls.length, 0, `the transport ran after the cancellation was accepted: ${JSON.stringify([s, later])}`);
    assert.ok(![...s, ...later].includes('delivered'), JSON.stringify([s, later]));
  });

  test('L11 control: the same admission wait with no lock: delivered once', async () => {
    const g = await governed();
    const M = await load<any>('tests/mocks/memoryStore.ts');
    const raw = recordingPort();
    const h = await harness({ store: M!.createMemoryStore(), llm: gatedLlm() as any, port: g.P.governDelivery(raw, g.gov) });
    await ask(h);
    const b = g.holdNextSample();
    const pass = h.delivery.deliverPending(live());
    await b.reached;
    b.release();
    assert.deepEqual(statuses(await pass), ['delivered']);
    assert.equal(raw.calls.length, 1);
  });
});
