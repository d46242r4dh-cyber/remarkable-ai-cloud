// R9.7 item 3: T-G1 — memory pressure during delivery (Agent 5 CONTINUOUS-INTEGRATION.md §11.2 and §12.9
// at fcffe28; Agent 7 380963b..0a49afe). Requirement: an undelivered response that meets a memory refusal
// is PRESERVED (not silently deleted), is never delivered twice, and is recovered within the existing retry
// policy (maxAttempts) and memory policy (nothing is rendered or uploaded while the governor refuses).
//
// Two layers:
//  1. A synthetic governor shaped exactly like Agent 7's contract (ports.ts): a refusal is thrown BEFORE the
//     stage runs, is an Error named 'ResourceRefusal' with kind 'no-room', and is marked
//     uploadOutcome = 'not-sent' (Agent 2's UPLOAD_NOT_SENT). Memory is a settable number sampled afresh at
//     each render and each upload, as Agent 7's stages do. A pass is admitted only on a reading taken at
//     its start (Agent 7's governDeliveryPass), so memory can fall INSIDE an admitted pass.
//  2. Agent 7's REAL governor and wrappers, when its runtime is in the tree (else skipped).
// Todos are the T-G1 acceptance tests: they fail at A2 cbba702 (a refused render finishes the entry as
// 'failed' and removes the stored response, delivery.ts finish) and pass once Agent 2 treats a marked render
// error as "not now". Plain tests hold today and must keep holding after the fix (they guard its scope).
// REAL: A2 activation, flow, delivery, compose renderer. MOCK: synthetic recognizer, device, model, upload
// port, in-memory store, memory readings. Synthetic data only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { live, load, needs } from './support.ts';
import { scriptedLlm } from './faults.ts';
import { A2_MODULES, JSON_REPLY, Q, a2, harness } from './harness.ts';

const NEEDS = [...A2_MODULES, 'tests/mocks/memoryStore.ts', 'tests/mocks/mockDevice.ts'];
// R9.7c: T-G1a-e verified FIXED at A2 7153a1f (each failed at cbba702 as a todo; identical tests, promoted).
const TG1 = (): { skip?: string; todo?: string } => needs(...NEEDS);
const FLOOR = 500; // MB: below this every governed stage is refused (synthetic)

/** A refusal shaped like Agent 7's ResourceRefusal after notSent(): thrown before the stage runs. */
function refusal(stage: string) {
  return Object.assign(new Error(`synthetic: no room for ${stage}`), { name: 'ResourceRefusal', kind: 'no-room', uploadOutcome: 'not-sent' });
}

/** Synthetic memory + governor over the harness's render and upload port. */
function pressure() {
  const m = {
    available: 2_000,
    renders: 0, refusedRenders: 0, uploads: 0, refusedUploads: 0, passes: 0, skippedPasses: 0,
    onDevice: [] as { requestKey: string; title: string }[],
    /** Called after each successful upload (to drop memory inside an admitted pass). */
    afterUpload: (_n: number) => {},
  };
  const render = (r: any) => {
    if (m.available < FLOOR) { m.refusedRenders++; throw refusal('render'); }
    m.renders++;
    return a2.COMPOSE.renderResponsePdf(r);
  };
  const port = {
    async uploadPdf(req: any) {
      if (m.available < FLOOR) { m.refusedUploads++; throw refusal('delivery'); }
      m.uploads++;
      m.onDevice.push({ requestKey: req.requestKey, title: req.title });
      m.afterUpload(m.uploads);
      return { status: 'uploaded', requestKey: req.requestKey };
    },
  };
  return { m, render, port };
}

async function rig(o: { maxAttempts?: number } = {}) {
  const p = pressure();
  const llm = scriptedLlm([JSON_REPLY, JSON_REPLY, JSON_REPLY, JSON_REPLY]);
  const h = await harness({ llm, port: p.port, render: p.render, ...o });
  /** Agent 7's pass guard: a pass starts only if the reading at its start admits it. */
  async function governedPass() {
    p.m.passes++;
    if (p.m.available < FLOOR) { p.m.skippedPasses++; return null; }
    return h.delivery.deliverPending(live());
  }
  return { h, llm, ...p, governedPass };
}
const OPEN = ['reserved', 'processing', 'composed', 'delivery-pending', 'delivery-unknown', 'needs-owner'];
const dupes = (keys: readonly string[]) => keys.filter((k, i) => keys.indexOf(k) !== i);
const statuses = (reports: readonly any[] | null) => (reports ?? []).map((r) => r.status);

/** Composes `n` answers (one per page) without delivering them. Returns their request keys. */
async function composeAnswers(h: any, n: number): Promise<string[]> {
  // The mock notebook has 2 pages; a page added later is baselined on first sight (its first content is
  // pre-existing), so extra pages are added blank and seen once before anything is written on them.
  if (n > 2) { for (let i = 2; i < n; i++) h.setPage(h.nbA, i, [], `blank${i}`); await h.handle(h.nbA); }
  for (let i = 0; i < n; i++) h.setPage(h.nbA, i, Q(`Synthetic question ${i + 1}?`), `q${i}`);
  const r = await h.handle(h.nbA);
  assert.equal(r.responses.length, n, `precondition: ${n} composed answers, got ${r.responses.length}: ${JSON.stringify(r.notes)}`);
  const keys = (await h.ledger(['composed'])).map((e: any) => e.key);
  assert.equal(keys.length, n, `precondition: ${n} composed entries`);
  return keys;
}

describe('R9.7 T-G1: memory pressure during delivery never loses or duplicates an answer', needs(...NEEDS), () => {
  test('T-G1a: a render refused for memory keeps the answer; it is delivered once when memory returns, without recomposing', TG1(), async () => {
    const { h, llm, m, governedPass } = await rig();
    const [key] = await composeAnswers(h, 1);
    // The pass is admitted on its starting reading; memory falls before the render samples it.
    const first = await (async () => { const pass = governedPass(); m.available = 300; return pass; })();
    assert.equal(m.refusedRenders, 1, 'precondition: the render was refused');
    assert.notDeepEqual(statuses(first), ['failed'], 'a memory refusal finished the answer as failed');
    assert.notEqual(await h.responses.load(key), null, 'the undelivered answer was deleted');
    assert.equal((await h.ledger(OPEN)).length, 1, 'the entry is no longer open');
    m.available = 2_000;
    const second = await governedPass();
    assert.deepEqual(statuses(second), ['delivered']);
    assert.deepEqual([m.uploads, llm.calls.length], [1, 1], 'delivered more than once, or recomposed');
    assert.equal((await h.ledger(OPEN)).length, 0);
  });

  test('T-G1b (Agent 5 §12.9): memory falls INSIDE an admitted pass after the first upload; the next answer is kept and delivered once later', TG1(), async () => {
    const { h, m, governedPass } = await rig();
    const keys = await composeAnswers(h, 2);
    m.afterUpload = (n) => { if (n === 1) m.available = 300; };
    const first = await governedPass();
    assert.deepEqual([m.uploads, m.refusedRenders + m.refusedUploads > 0], [1, true], `precondition: one delivered, then a refusal: ${JSON.stringify(first)}`);
    assert.ok(!statuses(first).includes('failed'), `an answer was finished as failed: ${JSON.stringify(first)}`);
    const kept = keys.filter((k) => !m.onDevice.some((d) => d.requestKey === k));
    assert.equal(kept.length, 1);
    assert.notEqual(await h.responses.load(kept[0]!), null, 'the second answer was deleted');
    m.afterUpload = () => {};
    // Memory stays low: passes are not admitted; nothing changes.
    for (let i = 0; i < 3; i++) assert.equal(await governedPass(), null);
    m.available = 2_000;
    await governedPass();
    await governedPass();
    assert.equal(m.uploads, 2);
    assert.deepEqual(dupes(m.onDevice.map((d) => d.requestKey)), [], 'an answer was delivered twice');
    assert.deepEqual([...m.onDevice.map((d) => d.requestKey)].sort(), [...keys].sort());
  });

  test('T-G1c: refused, then the application restarts: the kept answer is recovered and delivered once', TG1(), async () => {
    const { h, llm, m, governedPass } = await rig();
    const [key] = await composeAnswers(h, 1);
    await (async () => { const pass = governedPass(); m.available = 300; return pass; })();
    h.restart();
    m.available = 2_000;
    await h.handle(h.nbA); // the next poll after the restart
    await governedPass();
    await governedPass();
    assert.deepEqual([m.uploads, llm.calls.length], [1, 1]);
    assert.equal(m.onDevice[0]?.requestKey, key);
  });

  test('T-G1d: render refusals across more passes than maxAttempts never fail or delete the answer, attempt nothing, and cost no upload attempt', TG1(), async () => {
    const { h, m, governedPass } = await rig({ maxAttempts: 3 });
    const [key] = await composeAnswers(h, 1);
    const seen: string[] = [];
    for (let i = 0; i < 6; i++) {
      // Admitted on the reading at its start; memory falls before the render (the narrowed T-G1 window).
      const pass = governedPass();
      m.available = 300;
      seen.push(...statuses(await pass));
      m.available = 2_000;
    }
    assert.ok(!seen.includes('failed'), `finished as failed: ${JSON.stringify(seen)}`);
    assert.equal(m.refusedRenders, 6, 'precondition: every pass met a refused render');
    assert.equal(m.uploads + m.refusedUploads, 0, 'a refused render still reached the transport');
    assert.notEqual(await h.responses.load(key), null, 'deleted');
    // Either kept for automatic delivery (retry-later) or, under a strict reading of the no-retry rule,
    // kept for the owner (needs-owner). Agent 2 decides; both keep the answer.
    if (!seen.includes('needs-owner')) {
      const last = await governedPass();
      assert.deepEqual(statuses(last), ['delivered']);
      const e = (await h.engine.ledger.get(key));
      assert.ok(e === null || e.attempts === undefined || e.attempts <= 1, `render refusals consumed upload attempts: ${JSON.stringify(e)}`);
    }
    assert.ok(m.uploads <= 1);
  });

  test('guard: an UPLOAD refused for memory (not-sent, T-G2) inside an admitted pass is kept and delivered once, never re-rendered (holds at cbba702)', async () => {
    const { h, m, governedPass } = await rig({ maxAttempts: 3 });
    const [key] = await composeAnswers(h, 1);
    // The render is admitted; memory falls before the upload samples it (exactly one refusal).
    const port = h.port as any;
    const up = port.uploadPdf.bind(port);
    let once = true;
    port.uploadPdf = async (req: any) => { if (once) { once = false; m.refusedUploads++; throw refusal('delivery'); } return up(req); };
    const r1 = await governedPass();
    assert.deepEqual(statuses(r1), ['retry-later']);
    assert.notEqual(await h.responses.load(key), null);
    const r2 = await governedPass();
    assert.deepEqual(statuses(r2), ['delivered']);
    assert.equal(m.renders, 1, 'the kept bytes were re-rendered (S6-I04: never re-rendered after an attempt)');
    assert.deepEqual(m.onDevice.map((d) => d.requestKey), [key]);
  });

  test('guard: memory refusals of the upload stay bounded by maxAttempts (existing retry policy) and never duplicate', async () => {
    const { h, m, governedPass } = await rig({ maxAttempts: 3 });
    const [key] = await composeAnswers(h, 1);
    const port = h.port as any;
    const up = port.uploadPdf.bind(port);
    let refuse = true;
    port.uploadPdf = async (req: any) => { if (refuse) { m.refusedUploads++; throw refusal('delivery'); } return up(req); };
    const seen: string[] = [];
    for (let i = 0; i < 5; i++) seen.push(...statuses(await governedPass()));
    refuse = false;
    for (let i = 0; i < 2; i++) seen.push(...statuses(await governedPass()));
    assert.ok(m.refusedUploads <= 3, `more than maxAttempts upload attempts: ${m.refusedUploads}`);
    assert.ok(m.uploads <= 1);
    // Observation for Agent 2's decision (Agent 5 §11.2): what the existing policy does after maxAttempts
    // memory refusals of the upload. Logged, not judged here.
    console.log(`# R9.7 T-G1 upload refusals x${m.refusedUploads}: ${JSON.stringify(seen)}; response kept: ${(await h.responses.load(key)) !== null}`);
  });

  // R9.7c: at cbba702 the run above logs ["retry-later","retry-later","failed"] and the answer is DELETED (the
  // existing policy turns the last refused upload into 'failed' and finish() removes the response). Agent 2
  // 7153a1f keeps it for the owner instead. This pins that: fails at cbba702, holds at 7153a1f.
  test('T-G1f: an upload refused for memory on the LAST allowed attempt keeps the answer for the owner (needs-owner), never deleted, never uploaded again by automation', async () => {
    const { h, m, governedPass } = await rig({ maxAttempts: 3 });
    const [key] = await composeAnswers(h, 1);
    const port = h.port as any;
    const up = port.uploadPdf.bind(port);
    let refuse = true;
    port.uploadPdf = async (req: any) => { if (refuse) { m.refusedUploads++; throw refusal('delivery'); } return up(req); };
    const seen: string[] = [];
    for (let i = 0; i < 4; i++) seen.push(...statuses(await governedPass()));
    assert.equal(m.refusedUploads, 3, `precondition: exactly maxAttempts refused uploads: ${JSON.stringify(seen)}`);
    assert.ok(!seen.includes('failed'), `the answer was finished as failed: ${JSON.stringify(seen)}`);
    assert.equal(seen.at(-1), 'needs-owner', JSON.stringify(seen));
    assert.notEqual(await h.responses.load(key), null, 'the undelivered answer was deleted');
    const ev = await (h.delivery as any).evidence?.(key);
    if (ev !== undefined && ev !== null) assert.equal(ev.reason, 'resource-refused');
    // Memory returns and the application restarts: automation must not spend a fourth attempt (owner decides).
    refuse = false;
    h.restart();
    await h.handle(h.nbA);
    for (let i = 0; i < 3; i++) seen.push(...statuses(await governedPass()));
    assert.equal(m.uploads, 0, `automation uploaded past maxAttempts: ${JSON.stringify(seen)}`);
    assert.equal(m.renders, 1, 'the kept bytes were re-rendered');
    assert.notEqual(await h.responses.load(key), null, 'deleted after restart');
    assert.equal((await h.engine.ledger.get(key))?.state, 'needs-owner');
  });

  test('guard: an UNMARKED render error (a renderer bug, not memory) still fails closed: no upload, no endless retry', async () => {
    const llm = scriptedLlm([JSON_REPLY]);
    let calls = 0;
    const uploads: string[] = [];
    const h = await harness({
      llm,
      render: () => { calls++; throw new TypeError('synthetic renderer bug'); },
      port: { async uploadPdf(req: any) { uploads.push(req.requestKey); return { status: 'uploaded', requestKey: req.requestKey }; } },
    });
    await composeAnswers(h, 1);
    const seen: string[] = [];
    for (let i = 0; i < 4; i++) seen.push(...statuses(await h.delivery.deliverPending(live())));
    assert.deepEqual(uploads, []);
    assert.ok(seen.length >= 1 && seen.every((s) => s === 'failed' || s === 'needs-owner'), JSON.stringify(seen));
    assert.ok(calls <= 2, `a renderer bug was retried ${calls} times`);
  });
});

// Layer 2: Agent 7's real governor and wrappers (benchmarks/agent7/runtime), when present.
const A7 = ['benchmarks/agent7/runtime/governor.ts', 'benchmarks/agent7/runtime/ports.ts'];
describe('R9.7 T-G1 with Agent 7\'s real governor (governRender, governDelivery, governDeliveryPass)', needs(...NEEDS, ...A7), () => {
  async function realRig() {
    const G = await load<any>(A7[0]!);
    const P = await load<any>(A7[1]!);
    let now = 0, id = 0;
    const timers = new Map<number, { at: number; every: number | null; fn: () => void }>();
    const flush = () => new Promise<void>((r) => setImmediate(r));
    const clock = {
      now: () => now,
      setInterval: (fn: () => void, ms: number) => { timers.set(++id, { at: now + ms, every: ms, fn }); return id; },
      clearInterval: (h: unknown) => { timers.delete(h as number); },
      setTimeout: (fn: () => void, ms: number) => { timers.set(++id, { at: now + ms, every: null, fn }); return id; },
      clearTimeout: (h: unknown) => { timers.delete(h as number); },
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
    const s = { avail: 2_000 };
    const gov = G.createGovernor({ source: () => ({ availableMB: s.avail, paging: { in: 0, out: 0, kind: 'cumulative' } }), clock, journal: G.memoryJournal(), releaseTimeoutMs: 2_000 });
    await gov.start();
    await clock.advance(31_000);
    assert.equal(gov.state, 'ready', 'precondition: governor ready');
    const onDevice: string[] = [];
    let afterUpload = () => {};
    const rawPort = { async uploadPdf(req: any) { onDevice.push(req.requestKey); afterUpload(); return { status: 'uploaded', requestKey: req.requestKey }; } };
    const llm = scriptedLlm([JSON_REPLY, JSON_REPLY]);
    const h = await harness({ llm, port: P.governDelivery(rawPort, gov), render: P.governRender(a2.COMPOSE.renderResponsePdf, gov) });
    const pass = P.governDeliveryPass(h.delivery, gov);
    return { h, gov, s, clock, onDevice, pass, setAfterUpload: (f: () => void) => { afterUpload = f; } };
  }

  // Agent 7's render stage is synchronous and decides on the governor's last reading; an upload samples
  // afresh. So: answer 1 is delivered, memory falls, answer 2 renders on the old reading and its upload is
  // refused on a fresh one (T-G2: retry-later), and answer 3's render is refused on THAT reading (T-G1).
  test('T-G1e: memory falls inside an admitted pass (Agent 5\'s [root, governed, T-G1 guard]); every undelivered answer is kept and delivered once', TG1(), async () => {
    const { h, gov, s, clock, onDevice, pass, setAfterUpload } = await realRig();
    const keys = await composeAnswers(h, 3);
    setAfterUpload(() => { s.avail = 200; });
    const r1 = await pass.deliverPending(live());
    assert.equal(r1.skipped, null, 'precondition: the pass was admitted');
    assert.equal(onDevice.length, 1, `precondition: ${JSON.stringify(r1)}`);
    console.log(`# R9.7 T-G1e real governor, first pass: ${JSON.stringify(statuses(r1.reports))}`);
    assert.ok(!statuses(r1.reports).includes('failed'), `a memory refusal failed an answer: ${JSON.stringify(r1.reports)}`);
    for (const k of keys.filter((k) => !onDevice.includes(k))) assert.notEqual(await h.responses.load(k), null, 'an undelivered answer was deleted');
    setAfterUpload(() => {});
    s.avail = 2_000;
    await clock.advance(31_000);
    assert.equal(gov.state, 'ready');
    for (let i = 0; i < 3; i++) await pass.deliverPending(live());
    assert.deepEqual([...onDevice].sort(), [...keys].sort(), 'not every answer was delivered exactly once');
  });

  test('guard: the pass guard starts no pass while memory is low, so nothing is rendered, uploaded or deleted (holds at 380963b+)', async () => {
    const { h, s, clock, onDevice, pass } = await realRig();
    const [key] = await composeAnswers(h, 1);
    s.avail = 200;
    await clock.advance(2_000); // the guard decides on the monitor's last reading
    const r = await pass.deliverPending(live());
    assert.notEqual(r.skipped, null);
    assert.deepEqual(onDevice, []);
    assert.notEqual(await h.responses.load(key), null);
    s.avail = 2_000;
    await clock.advance(31_000);
    await pass.deliverPending(live());
    assert.deepEqual(onDevice, [key]);
  });
});
