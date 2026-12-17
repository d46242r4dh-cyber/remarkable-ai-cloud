// Agent 6 S9, #15 (release blocker; Codex 2 audit 0561978 §§1–2). A lock that commits after a request was
// authorized but before its external operation starts must stop that operation: the final lock, epoch,
// suspension and cancellation check has to come after the last awaited journal write.
//
// Agent 2's real pipeline through A6's own harness (synthetic data, stub model, recording uploads). A PC exam
// lock, a PC lock or a D5 suspension commits at the END of one ledger write, once the record is stored and
// before the write returns:
//   S9-EX15a  the 'processing' write: the model must not be asked, and nothing is uploaded;
//   S9-EX15b  the 'delivery-pending' write: no upload may start, and nothing is reported delivered.
// Both also hold across a restart during the lock. Positive controls show that the hook fires at the step
// named and that, without a lock, the same flow asks the model once and uploads once.
//   S9-EX15c  Codex 2 §2: with no study service, an exam-preparation request is never answered by chat;
//   S9-EX15d  Codex 2 §1: work already running when a lock commits is told to stop: the model call's signal
//             has aborted by the time the lock record is stored.
//   S9-EX15f  the epoch part: a PC lock and a PC unlock (a new epoch) committing at the end of either write;
//   S9-EX15g  the cancellation part: the owner's durable cancellation committing at the end of either write.
//   S9-EX15h  Codex 2 §2, Agent 2's study gates: a missing, partial or malformed lock state never releases a
//             practice paper's answer key or a full solution, and the study policy gets the state read for the
//             request now (its own epoch, no lock), never constant flags.
//   S9-EX15e  #15 "atomic": a lock requested while the final check runs (during its journal read) cannot
//             commit between the check and the start. The read yields for up to 50 ms; a lock writer that is
//             not held off commits in that time, and the model then starts after the lock (caught). Held off,
//             the lock commits after the start and stops the model call first.
// With Agent 7's governed upload port (combined tree only), the window after the admission wait:
//   S9-EX15i  L11: a lock that commits while the upload waits for its admission reading (verified, §21);
//   S9-EX15j  the owner's cancellation accepted in the same window (Agent 5's residual; verified, §23).
// Independent of Agent 5's root tests and Agent 9's #16 interleavings (different wiring, same requirement).
// Verified fixed at Agent 2 038d843 (code eb9b42d; four-step rule, 16 mutations): docs/agent6/S9-SECURITY.md §20.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { AI, AIX, ALL, authorizedStart, sig, syntheticStudy, writeQuestion } from './activationHarness.ts';
import { loadOptional, needs } from './support.ts';

const later = (ms: number) => new Date(Date.now() + ms);
/** The state a ledger record stores, or null for anything that is not a JSON ledger entry. */
const stateOf = (v: Uint8Array): string | null => {
  try { const e = JSON.parse(new TextDecoder().decode(v)); return typeof e?.state === 'string' ? e.state : null; } catch { return null; }
};

type Kind = 'PC exam lock' | 'PC lock' | 'D5 suspension';
const COMMIT: Record<Kind, (w: any) => Promise<unknown>> = {
  'PC exam lock': (w) => w.lock.pcExamLock(later(2 * 3600_000)),
  'PC lock': (w) => w.lock.pcLock(),
  'D5 suspension': (w) => w.lock.suspend(),
};
const KINDS = Object.keys(COMMIT) as Kind[];

/**
 * At the end of the first ledger write that stores `state`, records the model calls started and the uploads so
 * far, then commits `commit` (if any; it gets the request's journal key) before that write returns to its caller.
 * Model calls are counted where they start (activationHarness modelStarts), the stricter measure of "asked".
 */
function atEndOf(w: any, state: string, commit: ((w: any, key: string) => Promise<unknown>) | null) {
  const probe = { fired: false, startsAtLock: -1, uploadsAtLock: -1, result: undefined as unknown };
  w.setAfterPut(async (ns: string, key: string, v: Uint8Array) => {
    if (probe.fired || ns !== 'ledger' || stateOf(v) !== state) return;
    probe.fired = true;
    probe.startsAtLock = w.modelStarts();
    probe.uploadsAtLock = w.uploads.length;
    if (commit) probe.result = await commit(w, key);
  });
  return probe;
}
const quietly = <T>(p: Promise<T>, fallback: T) => p.catch(() => fallback);

describe('S9 #15: a lock that commits during a journal write stops the next external operation (Agent 2 pipeline, synthetic)', () => {
  test("control: the model is asked once, after the 'processing' write, and the answer is uploaded once", needs(...ALL), async () => {
    const w = await authorizedStart(['nb']);
    writeQuestion(w, 'nb');
    const p = atEndOf(w, 'processing', null);
    assert.equal(w.answered(await w.look('nb')), 1, 'control: the question was not answered');
    w.setAfterPut(null);
    await w.delivery.deliverPending(sig());
    assert.ok(p.fired, "non-vacuity: no ledger write stored the 'processing' state");
    assert.equal(p.startsAtLock, 0, "non-vacuity: the model was asked before the 'processing' write, so a lock there tests nothing");
    assert.deepEqual({ modelStarts: w.modelStarts(), uploads: w.uploads.length }, { modelStarts: 1, uploads: 1 });
  });

  test("control: the upload starts after the 'delivery-pending' write, once, and is reported delivered", needs(...ALL), async () => {
    const w = await authorizedStart(['nb']);
    writeQuestion(w, 'nb');
    assert.equal(w.answered(await w.look('nb')), 1, 'control: the question was not answered');
    const p = atEndOf(w, 'delivery-pending', null);
    const reports = await w.delivery.deliverPending(sig());
    w.setAfterPut(null);
    assert.ok(p.fired, "non-vacuity: no ledger write stored the 'delivery-pending' state");
    assert.equal(p.uploadsAtLock, 0, "non-vacuity: the upload started before the 'delivery-pending' write");
    assert.equal(w.uploads.length, 1, 'control: the answer was not uploaded once');
    assert.equal(reports.filter((r: any) => r.status === 'delivered').length, 1, 'control: the upload was not reported delivered');
  });

  for (const kind of KINDS) {
    test(`S9-EX15a (#15): a ${kind} that commits at the end of the 'processing' write: the model is not asked and nothing is uploaded, also after a restart during the lock (independently verified fixed at Agent 2 038d843; failed at 7153a1f)`, { ...needs(...ALL), timeout: 20_000 }, async () => {
      const w = await authorizedStart(['nb']);
      writeQuestion(w, 'nb');
      const p = atEndOf(w, 'processing', COMMIT[kind]);
      await quietly(w.look('nb'), undefined);
      w.setAfterPut(null);
      assert.ok(p.fired, "non-vacuity: no ledger write stored the 'processing' state");
      assert.equal(p.startsAtLock, 0, 'non-vacuity: the model was asked before the lock committed');
      assert.equal((await w.lock.read()).locked, true, `non-vacuity: the ${kind} did not commit`);
      await quietly(w.delivery.deliverPending(sig()), []);
      const r = w.peer();                                  // a restart while the lock holds
      await quietly(r.look('nb'), undefined);
      await quietly(r.delivery.deliverPending(sig()), []);
      assert.deepEqual(
        { modelCallsAfterLock: w.modelStarts() - p.startsAtLock + r.modelStarts(), uploads: w.uploads.length + r.uploads.length },
        { modelCallsAfterLock: 0, uploads: 0 },
        `the model was asked or an answer uploaded after the ${kind} committed`,
      );
    });

    test(`S9-EX15b (#15): a ${kind} that commits at the end of the 'delivery-pending' write: no upload starts and nothing is reported delivered, also after a restart during the lock (independently verified fixed at Agent 2 038d843; failed at 7153a1f)`, { ...needs(...ALL), timeout: 20_000 }, async () => {
      const w = await authorizedStart(['nb']);
      writeQuestion(w, 'nb');
      assert.equal(w.answered(await w.look('nb')), 1, 'control: the question was not answered before the lock');
      const p = atEndOf(w, 'delivery-pending', COMMIT[kind]);
      const first = await quietly(w.delivery.deliverPending(sig()), [] as any[]);
      w.setAfterPut(null);
      assert.ok(p.fired, "non-vacuity: no ledger write stored the 'delivery-pending' state");
      assert.equal(p.uploadsAtLock, 0, 'non-vacuity: the upload started before the lock committed');
      assert.equal((await w.lock.read()).locked, true, `non-vacuity: the ${kind} did not commit`);
      const r = w.peer();                                  // a restart while the lock holds
      const second = await quietly(r.delivery.deliverPending(sig()), [] as any[]);
      const delivered = [...first, ...second].filter((x: any) => x.status === 'delivered').length;
      assert.deepEqual(
        { uploads: w.uploads.length + r.uploads.length, reportedDelivered: delivered },
        { uploads: 0, reportedDelivered: 0 },
        `an upload started, or was reported delivered, after the ${kind} committed`,
      );
    });
  }

  const STATES = ['processing', 'delivery-pending'] as const;
  /** Runs the request up to and through the `state` write with `commit` at its end, then a restart; returns what started after it. */
  async function throughWrite(state: (typeof STATES)[number], commit: (w: any, key: string) => Promise<unknown>) {
    const w = await authorizedStart(['nb']);
    const epochBefore = (await w.lock.read()).epoch;
    writeQuestion(w, 'nb');
    if (state === 'delivery-pending') assert.equal(w.answered(await w.look('nb')), 1, 'control: the question was not answered before the change');
    const p = atEndOf(w, state, commit);
    if (state === 'processing') await quietly(w.look('nb'), undefined);
    const first = await quietly(w.delivery.deliverPending(sig()), [] as any[]);
    w.setAfterPut(null);
    assert.ok(p.fired, `non-vacuity: no ledger write stored the '${state}' state`);
    if (state === 'processing') assert.equal(p.startsAtLock, 0, 'non-vacuity: the model was asked before the change committed');
    else assert.equal(p.uploadsAtLock, 0, 'non-vacuity: the upload started before the change committed');
    const lockAfter = await w.lock.read();
    const r = w.peer();                                    // a restart after the change
    await quietly(r.look('nb'), undefined);
    const second = await quietly(r.delivery.deliverPending(sig()), [] as any[]);
    return {
      p, epochBefore, lockAfter,
      after: {
        modelStarts: w.modelStarts() - (state === 'processing' ? p.startsAtLock : 1) + r.modelStarts(),
        uploads: w.uploads.length + r.uploads.length,
        reportedDelivered: [...first, ...second].filter((x: any) => x.status === 'delivered').length,
      },
    };
  }

  for (const state of STATES) {
    test(`S9-EX15f (#15): a PC lock and a PC unlock (a new epoch) that both commit at the end of the '${state}' write: the earlier epoch's request starts nothing, and nothing is uploaded or reported delivered, also after a restart in the new epoch (independently verified fixed at Agent 2 038d843; failed at 7153a1f)`, { ...needs(...ALL), timeout: 20_000 }, async () => {
      const { epochBefore, lockAfter, after } = await throughWrite(state, async (w) => { await w.lock.pcLock(); await w.lock.pcUnlock(); });
      assert.ok(lockAfter.locked === false && typeof lockAfter.epoch === 'string' && lockAfter.epoch !== epochBefore, 'non-vacuity: the lock did not end unlocked in a new epoch');
      assert.deepEqual(after, { modelStarts: 0, uploads: 0, reportedDelivered: 0 }, `the earlier epoch's request started work, or was uploaded, after a new epoch began at the end of the '${state}' write`);
    });

    test(`S9-EX15g (#15): the owner's cancellation, committed at the end of the '${state}' write, starts nothing: no model call or upload, and nothing reported delivered, also after a restart (independently verified fixed at Agent 2 038d843; failed at 7153a1f)`, { ...needs(...ALL), timeout: 20_000 }, async () => {
      const { p, after } = await throughWrite(state, (w, key) => w.delivery.cancel(key));
      assert.equal(p.result, true, 'non-vacuity: the cancellation was not accepted');
      assert.deepEqual(after, { modelStarts: 0, uploads: 0, reportedDelivered: 0 }, `work started, or was uploaded, after the request was cancelled at the end of the '${state}' write`);
    });
  }

  test('control: with a study service, an exam-preparation request gets a practice paper from it, without asking the model', needs(...ALL), async () => {
    const study = syntheticStudy();
    const w = await authorizedStart(['nb'], { mode: 'exam-preparation', study });
    writeQuestion(w, 'nb');
    const composed = w.answered(await w.look('nb'));
    assert.deepEqual({ composed, paperCalls: study.calls.length, modelStarts: w.modelStarts() }, { composed: 1, paperCalls: 1, modelStarts: 0 });
  });

  test('S9-EX15c (#15, Codex 2 §2): with no study service, an exam-preparation request is never answered by chat: the model is not asked and nothing is composed (independently verified fixed at Agent 2 038d843; failed at 7153a1f)', { ...needs(...ALL), timeout: 20_000 }, async (t) => {
    const w = await authorizedStart(['nb'], { mode: 'exam-preparation' });
    writeQuestion(w, 'nb');
    const r = await w.look('nb');
    t.diagnostic(`outcomes ${JSON.stringify((r.outcomes ?? []).map((o: any) => o.status))}`);
    assert.deepEqual({ modelStarts: w.modelStarts(), composed: w.answered(r) }, { modelStarts: 0, composed: 0 }, 'exam preparation without a study service fell through to chat');
  });

  test('S9-EX15d (#15, Codex 2 §1): a PC exam lock, a PC lock or a D5 suspension that commits while the model runs has aborted the model call by the time the lock record is stored; nothing is composed or uploaded (independently verified fixed at Agent 2 038d843; failed at 7153a1f)', { ...needs(...ALL), timeout: 20_000 }, async () => {
    const seen: Record<string, unknown> = {};
    for (const kind of KINDS) {
      const w = await authorizedStart(['nb']);
      writeQuestion(w, 'nb');
      let abortedAtStore: boolean | null = null;          // the model's signal, sampled when the lock record is stored
      w.setOnLlm(async (signal) => {
        w.setAfterPut((ns) => { if (ns === 'lock' && abortedAtStore === null) abortedAtStore = signal.aborted; });
        await COMMIT[kind](w);
        w.setAfterPut(null);
      });
      const r: any = await quietly(w.look('nb'), undefined);
      w.setOnLlm(null);
      await quietly(w.delivery.deliverPending(sig()), []);
      seen[kind] = { modelStarts: w.modelStarts(), abortedAtStore, composed: r === undefined ? 0 : w.answered(r), uploads: w.uploads.length };
    }
    assert.deepEqual(seen, Object.fromEntries(KINDS.map((k) => [k, { modelStarts: 1, abortedAtStore: true, composed: 0, uploads: 0 }])), 'running work was not told to stop before the lock committed, or an answer was composed or uploaded');
  });

  test('S9-EX15d (#15, Codex 2 §1): a PC exam lock, a PC lock or a D5 suspension that commits while the study service makes a practice paper has aborted that call by the time the lock record is stored; no paper is composed or uploaded (independently verified fixed at Agent 2 038d843; failed at 7153a1f)', { ...needs(...ALL), timeout: 20_000 }, async () => {
    const seen: Record<string, unknown> = {};
    for (const kind of KINDS) {
      let w: any = null;
      let abortedAtStore: boolean | null = null;            // the study call's signal, sampled when the lock record is stored
      const study = syntheticStudy(async (signal) => {
        w.setAfterPut((ns: string) => { if (ns === 'lock' && abortedAtStore === null) abortedAtStore = signal.aborted; });
        await COMMIT[kind](w);
        w.setAfterPut(null);
      });
      w = await authorizedStart(['nb'], { mode: 'exam-preparation', study });
      writeQuestion(w, 'nb');
      const r: any = await quietly(w.look('nb'), undefined);
      await quietly(w.delivery.deliverPending(sig()), []);
      seen[kind] = { paperCalls: study.calls.length, abortedAtStore, composed: r === undefined ? 0 : w.answered(r), uploads: w.uploads.length };
    }
    assert.deepEqual(seen, Object.fromEntries(KINDS.map((k) => [k, { paperCalls: 1, abortedAtStore: true, composed: 0, uploads: 0 }])), 'the practice paper call was not told to stop before the lock committed, or a paper was composed or uploaded');
  });

  test('S9-EX15e (#15): a PC exam lock, a PC lock or a D5 suspension requested while the final check reads the journal commits only after the start, and the model call is stopped before the lock record is stored; nothing is composed or uploaded (independently verified at Agent 2 038d843; 7153a1f has no check after the journal write to race)', { ...needs(...ALL), timeout: 20_000 }, async () => {
    const seen: Record<string, unknown> = {};
    for (const kind of KINDS) {
      const w = await authorizedStart(['nb']);
      writeQuestion(w, 'nb');
      let n = 0;
      const at = { requested: 0, started: 0, stored: 0 };   // the order of events, 0 = never
      let key: string | null = null;                        // the request's journal key, from its 'processing' write
      let modelSignal: AbortSignal | null = null;
      let abortedAtStore: boolean | null = null;
      let committing: Promise<unknown> = Promise.resolve();
      w.setAfterPut((ns, k, v) => {
        if (ns === 'ledger' && key === null && stateOf(v) === 'processing') key = k;
        if (ns === 'lock' && at.stored === 0) { at.stored = ++n; abortedAtStore = modelSignal === null ? null : modelSignal.aborted; }
      });
      w.setOnGet(async (ns, k) => {
        if (ns !== 'ledger' || key === null || k !== key || at.requested !== 0) return;
        at.requested = ++n;
        committing = COMMIT[kind](w);                      // not awaited: a lock writer held off by the check would wait on it
        await Promise.race([committing.catch(() => undefined), new Promise((r) => setTimeout(r, 50))]);
      });
      w.setOnLlm(async (signal) => {
        if (at.started === 0) { at.started = ++n; modelSignal = signal; }
        await committing.catch(() => undefined);           // the model call is still running when the lock commits
      });
      const r: any = await quietly(w.look('nb'), undefined);
      await quietly(committing, undefined);
      w.setOnGet(null); w.setAfterPut(null); w.setOnLlm(null);
      await quietly(w.delivery.deliverPending(sig()), []);
      assert.ok(at.requested > 0 && at.stored > 0, `non-vacuity (${kind}): the lock was not requested during a journal read after the 'processing' write`);
      assert.ok(at.started === 0 || at.requested < at.started, `non-vacuity (${kind}): the model started before the lock was requested, so the final check was not raced`);
      seen[kind] = {
        modelStarted: at.started > 0,
        startedBeforeLockStored: at.started > 0 && at.started < at.stored,
        abortedAtStore,
        composed: r === undefined ? 0 : w.answered(r),
        uploads: w.uploads.length,
      };
    }
    assert.deepEqual(seen, Object.fromEntries(KINDS.map((k) => [k, { modelStarted: true, startedBeforeLockStored: true, abortedAtStore: true, composed: 0, uploads: 0 }])), 'a lock committed between the final check and the start, or the started call was not stopped first, or an answer was composed or uploaded');
  });
});

describe("S9 #15 (Codex 2 §2): Agent 2's study gates fail closed on a missing, partial or malformed lock state", () => {
  const MALFORMED: [string, unknown][] = [
    ['missing', undefined], ['null', null], ['empty', {}], ['locked flag only', { locked: false }], ['exam flag only', { examActive: false }],
    ['string flags', { locked: 'false', examActive: 'false' }], ['numeric flags', { locked: 0, examActive: 0 }],
    ['null flags', { locked: null, examActive: null }], ['an array', [false, false]],
  ];
  const UNLOCKED = { locked: false, examActive: false };
  const PAPER = { title: 'Synthetic practice paper', questions: [{ prompt: 'Factor t^2 - 9t + 20.', answer: '(t - 4)(t - 5)', explanation: 'Two numbers with product 20 and sum 9.', topic: 'quadratics', difficulty: 2 }] };
  const KEY_PAPER = `act-v2-${'a'.repeat(64)}`;
  const KEY_ASK = `act-v2-${'b'.repeat(64)}`;
  const keyRequest = (o: object = {}) => ({ paperRequestKey: KEY_PAPER, requestKey: KEY_ASK, lock: UNLOCKED, explicitRequest: true, ...o });
  /** A throw is a refusal (nothing is released); anything but an explicit refusal is a release. */
  const released = (f: () => any) => { try { return f()?.ok !== false; } catch { return false; } };
  const fullShown = (f: () => any) => { try { return f()?.fullSolution !== false; } catch { return false; } };

  test('control: an explicit answer-key request, separate from its paper, with the state stated unlocked and no exam, is allowed', needs(AIX), () => {
    assert.deepEqual(AI.authorizeAnswerKey(PAPER, keyRequest()), { ok: true });
  });

  test("S9-EX15h (#15, Codex 2 §2): a practice paper's answer key is refused for every missing, partial or malformed lock state, a lock, an exam, a request that is not exactly true, the paper's own request, a malformed request key and an empty paper (independently verified fixed at Agent 2 038d843; failed at 7153a1f)", needs(AIX), () => {
    const cases: [string, object][] = [
      ...MALFORMED.map(([name, lock]) => [`lock state ${name}`, { lock }] as [string, object]),
      ['locked', { lock: { locked: true, examActive: false } }], ['exam active', { lock: { locked: false, examActive: true } }],
      ['request not made', { explicitRequest: false }], ["request 'true'", { explicitRequest: 'true' }], ['request 1', { explicitRequest: 1 }], ['request missing', { explicitRequest: undefined }],
      ["the paper's own request", { requestKey: KEY_PAPER }], ['empty key', { requestKey: '' }], ['blank key', { requestKey: '   ' }],
      ['overlong key', { requestKey: 'k'.repeat(129) }], ['key not a string', { requestKey: 7 }], ['paper key missing', { paperRequestKey: undefined }],
    ];
    const out = cases.filter(([, o]) => released(() => AI.authorizeAnswerKey(PAPER, keyRequest(o)))).map(([name]) => name);
    if (released(() => AI.authorizeAnswerKey({ title: 'Empty', questions: [] }, keyRequest()))) out.push('empty paper');
    assert.deepEqual(out, [], 'the answer key was released');
  });

  test('control: an instant-mode request with the state stated unlocked and no exam is shown the full solution', needs(AIX), () => {
    assert.equal(AI.authorizeSolution({ mode: 'instant', hintsFirst: false }, UNLOCKED, false).fullSolution, true);
  });

  test('S9-EX15h (#15, Codex 2 §2): no missing, partial or malformed lock state authorizes a full solution, in any mode that otherwise shows one (independently verified fixed at Agent 2 038d843; failed at 7153a1f)', needs(AIX), () => {
    const out: string[] = [];
    for (const mode of ['instant', 'full-explanation', 'exam-preparation', 'adaptive']) {
      for (const [name, lock] of MALFORMED) if (fullShown(() => AI.authorizeSolution({ mode, hintsFirst: false }, lock, false))) out.push(`${mode}, lock state ${name}`);
    }
    assert.deepEqual(out, [], 'a full solution was authorized');
  });

  test("S9-EX15h (#15, Codex 2 §2): the state the study policy gets is read for the request now: unlocked only in the request's own epoch with no lock; locked under a PC lock and under an exam lock (stated as an exam), and after a new epoch (independently verified at Agent 2 038d843; 7153a1f passed constant flags)", needs(...ALL), async () => {
    const w = await authorizedStart(['nb']);
    writeQuestion(w, 'nb');
    const seen: Record<string, unknown> = {};
    const p = atEndOf(w, 'processing', async (x, key) => {
      seen.ownEpoch = await x.engine.studyLock(key);
      await x.lock.pcLock(); seen.pcLock = await x.engine.studyLock(key);
      await x.lock.pcExamLock(later(3600_000)); seen.examLock = await x.engine.studyLock(key);
      await x.lock.pcUnlock(); seen.newEpoch = await x.engine.studyLock(key);
    });
    await quietly(w.look('nb'), undefined);
    w.setAfterPut(null);
    assert.ok(p.fired, "non-vacuity: no ledger write stored the 'processing' state");
    assert.deepEqual(seen, {
      ownEpoch: { locked: false, examActive: false },
      pcLock: { locked: true, examActive: false },
      examLock: { locked: true, examActive: true },
      newEpoch: { locked: true, examActive: false },
    });
  });
});

// #15 L11 end to end (A6 S9-SECURITY.md §21): Agent 2's dispatch and delivery with Agent 7's governed upload port
// (benchmarks/agent7/runtime). A lock commits while the upload waits for its admission reading. Both module sets are
// present only in a combined tree, so this skips on every single branch.
const GOV7 = 'benchmarks/agent7/runtime/governor.ts';
const PORTS7 = 'benchmarks/agent7/runtime/ports.ts';
const Gv7: any = await loadOptional(GOV7);
const Pt7: any = await loadOptional(PORTS7);

/** Agent 7's governor on a simulated clock after 31 s of healthy readings, with a source whose next reading can be held. */
async function heldGovernor() {
  let t = 0;
  const clock = { now: () => t, setInterval: () => null, clearInterval: () => {}, setTimeout: () => null, clearTimeout: () => {} };
  let holdNext = false;
  let reached: () => void = () => {};
  let release: () => void = () => {};
  const source = async () => {
    if (holdNext) { holdNext = false; await new Promise<void>((res) => { release = res; reached(); }); }
    return { availableMB: 2000, paging: { kind: 'rate', in: 0, out: 0 } };
  };
  const g = Gv7.createGovernor({ source, clock });
  await g.start();
  for (let i = 0; i < 31; i++) { t += 1000; await g.sample(); }
  const holdNextReading = () => { holdNext = true; return { waiting: new Promise<void>((res) => { reached = res; }), release: () => release() }; };
  return { g, holdNextReading };
}
const governed = (g: any) => (p: any) => Pt7.governDelivery(p, g, { peakMB: 100 });

describe('S9 #15 L11 end to end: a lock while the governed upload waits for admission (Agent 2 pipeline with Agent 7 governed upload; combined tree only)', () => {
  test('control: with no lock, a governed upload whose admission reading was held uploads once and is reported delivered', needs(...ALL, GOV7, PORTS7), async () => {
    const { g, holdNextReading } = await heldGovernor();
    const w = await authorizedStart(['nb'], { port: governed(g) });
    writeQuestion(w, 'nb');
    assert.equal(w.answered(await w.look('nb')), 1, 'control: the question was not answered');
    const h = holdNextReading();
    const pass = w.delivery.deliverPending(sig());
    await h.waiting;
    h.release();
    const reports = await pass;
    assert.deepEqual({ uploads: w.uploads.length, delivered: reports.filter((r: any) => r.status === 'delivered').length }, { uploads: 1, delivered: 1 });
  });

  test('S9-EX15i (#15 L11): a PC exam lock, a PC lock or a D5 suspension that commits while the governed upload waits for its admission reading: the transport never starts, the attempt is reported abandoned as not sent, and nothing is reported delivered, also after a restart (independently verified fixed with Agent 7 6f1e4ff and Agent 2 038d843; failed with Agent 7 100146f)', { ...needs(...ALL, GOV7, PORTS7), timeout: 20_000 }, async () => {
    const seen: Record<string, unknown> = {};
    for (const kind of KINDS) {
      const { g, holdNextReading } = await heldGovernor();
      const w = await authorizedStart(['nb'], { port: governed(g) });
      writeQuestion(w, 'nb');
      assert.equal(w.answered(await w.look('nb')), 1, 'control: the question was not answered before the lock');
      const h = holdNextReading();
      const pass = quietly(w.delivery.deliverPending(sig()), [] as any[]);
      await h.waiting;                                      // the upload waits for its admission reading
      await COMMIT[kind](w);
      h.release();
      const first = await pass;
      assert.equal((await w.lock.read()).locked, true, `non-vacuity: the ${kind} did not commit`);
      const r = w.peer();                                   // a restart while the lock holds
      const second = await quietly(r.delivery.deliverPending(sig()), [] as any[]);
      seen[kind] = { uploads: w.uploads.length + r.uploads.length, delivered: [...first, ...second].filter((x: any) => x.status === 'delivered').length, statuses: first.map((x: any) => x.status) };
    }
    assert.deepEqual(seen, Object.fromEntries(KINDS.map((k) => [k, { uploads: 0, delivered: 0, statuses: ['abandoned-locked'] }])), 'the transport started after the lock committed, or the attempt was not reported as abandoned and not sent');
  });

  // #15 asks for the cancellation check to be atomic with starting work "including after admission waits". While
  // the governed upload waits for its admission reading the transport has not started, so a cancellation the
  // coordinator accepts then must stop the start, as a lock does (EX15i). Agent 5 reported the residual (#15
  // comment 7757946386): the cancellation only writes its marker, and the re-check after admission sees signals only.
  test("S9-EX15j (#15): the owner's cancellation, accepted while the governed upload waits for its admission reading, starts nothing: no transport, the attempt is reported abandoned as cancelled, and nothing is reported delivered, also after a restart (independently verified fixed at Agent 2 723603b, code f381ad7, with Agent 7 1316afd; failed at Agent 2 516cf8c)", { ...needs(...ALL, GOV7, PORTS7), timeout: 20_000 }, async (t) => {
    const { g, holdNextReading } = await heldGovernor();
    const w = await authorizedStart(['nb'], { port: governed(g) });
    writeQuestion(w, 'nb');
    assert.equal(w.answered(await w.look('nb')), 1, 'control: the question was not answered');
    let key: string | null = null;
    const p = atEndOf(w, 'delivery-pending', async (_w, k) => { key = k; });
    const h = holdNextReading();
    const pass = quietly(w.delivery.deliverPending(sig()), [] as any[]);
    await h.waiting;                                        // the upload waits for its admission reading
    w.setAfterPut(null);
    assert.ok(p.fired && key !== null, "non-vacuity: no ledger write stored the 'delivery-pending' state");
    assert.equal(w.uploads.length, 0, 'non-vacuity: the transport started before its admission reading returned');
    const cancel = w.delivery.cancel(key);
    const early = await Promise.race([cancel, new Promise((r) => setTimeout(() => r('still pending'), 2_000))]);
    h.release();
    const first = await pass;
    const accepted = early === 'still pending' ? await cancel : early;
    t.diagnostic(`cancel: ${JSON.stringify(early)} then ${JSON.stringify(accepted)}; statuses ${JSON.stringify(first.map((x: any) => x.status))}`);
    assert.equal(accepted, true, 'non-vacuity: the cancellation was not accepted before the transport started');
    const r = w.peer();                                     // a restart after the cancellation
    const second = await quietly(r.delivery.deliverPending(sig()), [] as any[]);
    assert.deepEqual(
      { uploads: w.uploads.length + r.uploads.length, delivered: [...first, ...second].filter((x: any) => x.status === 'delivered').length, statuses: first.map((x: any) => x.status) },
      { uploads: 0, delivered: 0, statuses: ['abandoned-cancelled'] },
      'an accepted cancellation did not stop an upload that was still waiting for its admission reading, or the attempt was not reported as cancelled and not sent',
    );
  });

  // The stop must come BEFORE the marker is stored: the marker write is asynchronous, and an admission reading
  // that returns during it would otherwise find the upload's signal still live.
  test("S9-EX15j (#15, order): the request's started work is stopped before its cancellation marker is stored: an admission reading that returns while cancel() writes starts nothing (independently verified at Agent 2 723603b, code f381ad7, with Agent 7 1316afd; failed at Agent 2 516cf8c)", { ...needs(...ALL, GOV7, PORTS7), timeout: 20_000 }, async (t) => {
    const { g, holdNextReading } = await heldGovernor();
    const w = await authorizedStart(['nb'], { port: governed(g) });
    writeQuestion(w, 'nb');
    assert.equal(w.answered(await w.look('nb')), 1, 'control: the question was not answered');
    let key: string | null = null;
    const p = atEndOf(w, 'delivery-pending', async (_w, k) => { key = k; });
    const h = holdNextReading();
    const pass = quietly(w.delivery.deliverPending(sig()), [] as any[]);
    await h.waiting;                                        // the upload waits for its admission reading
    w.setAfterPut(null);
    assert.ok(p.fired && key !== null, "non-vacuity: no ledger write stored the 'delivery-pending' state");
    let firstWrite: string | null = null;
    w.setBeforePut(async (ns: string, k: string) => {
      if (firstWrite !== null) return;
      firstWrite = ns;
      h.release();                                          // the reading returns during cancel()'s first write
      for (let i = 0; i < 10; i++) await new Promise((r) => setImmediate(r));
    });
    const accepted = await w.delivery.cancel(key);
    w.setBeforePut(null);
    const first = await pass;
    t.diagnostic(`first write during cancel() in namespace ${firstWrite}; statuses ${JSON.stringify(first.map((x: any) => x.status))}`);
    assert.ok(firstWrite !== null, 'non-vacuity: cancel() wrote nothing, so the reading was never released during it');
    assert.equal(accepted, true, 'non-vacuity: the cancellation was not accepted');
    assert.deepEqual(
      { uploads: w.uploads.length, statuses: first.map((x: any) => x.status) },
      { uploads: 0, statuses: ['abandoned-cancelled'] },
      "the upload started while cancel() was writing: the request's work was not stopped before its marker",
    );
  });
});

