// Agent 9 R9.3 H and I: answer leakage through model-generated hints (numeric forms, units, words),
// the five learning features that are still not wired into the answer flow, and activation and
// delivery cases that R9.1/R9.2 (activation, recovery, concurrency2, faultInjection) did not cover.
// Requires A2 @ 43cd500 and A3 @ 97f58d7. Mock LLM, mock device and synthetic data only.
//
// Residual limitation (documented, not tested as a defect): the leak guard is a value and
// statement matcher, not paraphrase detection. A hint that gives the answer in words ("x equals
// four") or as a description ("x is the square of 2") is shown. R9.3 asks for this to be documented
// rather than for complete paraphrase resistance to be claimed; see R93-FINDINGS.md CP4.
// R9.4 follow-up: since A2 ddfc903 (S6-G15), number words are also replaced ("x = four", "The roots are two and
// three"). An Agent 9 probe confirmed this; no test was added. Descriptions remain the documented limitation.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { defect, load, needs } from './support.ts';
import { scriptedLlm, scriptedUploadPort } from './faults.ts';
import { A2_MODULES, JSON_REPLY, Q, a2, harness } from './harness.ts';

const SOLVERS = ['src/subjects/math/solver.ts', 'src/subjects/physics/solver.ts'];
const [M, P] = await Promise.all(SOLVERS.map((s) => load<any>(s)));
const NEEDS = [...A2_MODULES, ...SOLVERS, 'tests/mocks/memoryStore.ts', 'tests/mocks/mockDevice.ts'];
const live = () => new AbortController().signal;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const hintReply = (t: string) => JSON.stringify({ sections: [{ role: 'hint', heading: 'Hint', text: t }] });

/** Plain text of the one response to `question` in `mode`, when the model's only section is the hint `hint`. */
async function hinted(question: string, hint: string, mode = 'hint') {
  const h = await harness({ solvers: [M.createMathSolver(), P.createPhysicsSolver()], llm: scriptedLlm([hintReply(hint)]), preferences: { mode, detail: 'adaptive', hintsFirst: true } });
  h.setPage(h.nbA, 0, [{ text: question, line: 0 }, { text: 'ANSWER', line: 1 }]);
  const resp = (await h.handle(h.nbA)).responses[0];
  return { text: a2.COMPOSE.renderPlainText(resp) as string, warnings: (resp?.warnings ?? []) as string[] };
}
const shows = (out: string, hint: string) => out.includes(hint);

const LINEAR = 'Solve 2x + 3 = 11';
const CART = 'A 5 kg cart accelerates at 2 m/s^2. Find the net force.';
const CAR = 'A car accelerates uniformly from rest to 20 m/s in 5 s. Find the acceleration.';

describe('R9.3 H: model hints never state the withheld answer in an equivalent numeric form (maths)', needs(...NEEDS), () => {
  for (const leak of ['x = 4', 'x = 4.0', 'x = 8/2', 'The solution is 4', '| x | 4 |', 'Try x = 4']) {
    test(`hint mode: "${leak}" is replaced by a standard hint and the replacement is announced`, async () => {
      const { text } = await hinted(LINEAR, leak);
      assert.ok(!shows(text, leak), `leaked: ${leak}`);
      assert.match(text, /Hint \(standard\)/);
    });
  }
  test('a hint that names only a method is shown (the guard is not a blanket refusal)', async () => {
    const ok = 'Subtract 3 from both sides first, then halve.';
    assert.ok(shows((await hinted(LINEAR, ok)).text, ok));
  });
});

describe('R9.3 H: physics hints (alternative units, words, the direct value)', needs(...NEEDS), () => {
  test('control: a hint stating the unknown letter of the question ("a = 4 m/s^2") is replaced', async () => {
    assert.ok(!shows((await hinted(CAR, 'a = 4 m/s^2')).text, 'a = 4 m/s^2'));
    assert.ok(!shows((await hinted(CAR, 'The acceleration is 4 m/s^2.')).text, 'The acceleration is 4'));
  });
  test('control: adaptive mode with hints first replaces "F = 10 N"', async () => {
    assert.ok(!shows((await hinted(CART, 'F = 10 N', 'adaptive')).text, 'F = 10 N'));
  });
  for (const mode of ['hint', 'tutor', 'check-my-work']) {
    for (const leak of ['F = 10 N', 'The net force is 10 N.', 'F = 0.01 kN']) {
      // R9.4 follow-up: verified FIXED at A2 ddfc903 (fix 9f8e9a2: a hint or check stating a value not among the
      // question's own values is refused; it also passes with only A2 updated). Fails at A2 e4d0044 (negative control).
      // The leaking hint is replaced by the labelled standard hint. Method-only hints are still shown. Assertions unchanged.
      test(`R9-L02: ${mode} mode never shows the withheld net force as "${leak}"`, needs(...NEEDS), async () => {
        assert.ok(!shows((await hinted(CART, leak, mode)).text, leak), `the withheld answer was shown in ${mode} mode: ${leak}`);
      });
    }
  }
});

describe('R9.3 H: learning features not yet wired into the answer flow (A2 43cd500)', () => {
  const PENDING = 'PENDING INTEGRATION: A2 answerFlow calls only deps.study.practiceExam (43cd500, answerFlow.ts:123)';
  test('an answer key reaches the tablet only on a separate authorized request', { skip: PENDING }, () => {});
  test('summaries, study guides and flashcards are delivered from the flow', { skip: PENDING }, () => {});
  test('answered questions are recorded (record/weakTopics) only when memory is on', { skip: PENDING }, () => {});
  test('a tutoring session continues across pages without revealing withheld steps', { skip: PENDING }, () => {});
  test('revision plans and goals are generated from stored weaknesses only with consent', { skip: PENDING }, () => {});
});

describe('R9.3 I: cancellation and late provider replies', needs(...NEEDS), () => {
  test('a provider reply that arrives after cancellation is discarded: nothing composed, stored or delivered', async () => {
    const llm = scriptedLlm([{ slowMs: 60, reply: JSON_REPLY }]);
    const port = scriptedUploadPort(['ok']);
    const h = await harness({ llm, port, timeoutMs: 5_000 });
    h.setPage(h.nbA, 0, Q());
    const ac = new AbortController();
    const run = h.handle(h.nbA, ac.signal).catch(() => undefined);
    await wait(10);
    ac.abort();
    await run;
    await wait(80); // the late reply has now "arrived"
    assert.equal((await h.ledger(['composed', 'delivery-pending'])).length, 0);
    assert.deepEqual(await h.delivery.deliverPending(live()), []);
    assert.equal(port.onDevice.length, 0);
    assert.equal((await h.handle(h.nbA)).outcomes.length, 0, 'the cancelled command is not answered again automatically');
  });

  test('a lock applied while composition is in progress (slow provider) discards the late reply', async () => {
    const llm = scriptedLlm([{ slowMs: 40, reply: JSON_REPLY }]);
    const port = scriptedUploadPort(['ok']);
    const h = await harness({ llm, port, timeoutMs: 5_000 });
    h.setPage(h.nbA, 0, Q());
    const run = h.handle(h.nbA);
    await wait(10);
    await h.lock.pcLock();
    await run;
    assert.equal((await h.ledger(['composed'])).length, 0);
    assert.equal(llm.calls.length, 1, 'the provider was called (the lock really landed during composition)');
    assert.deepEqual(await h.delivery.deliverPending(live()), []);
    assert.equal(port.onDevice.length, 0);
  });
});

describe('R9.3 I: missing lock record', needs(...NEEDS), () => {
  // Positive control first, so the refusal below cannot pass merely because the harness answers nothing.
  for (const deleted of [false, true]) {
    test(deleted ? 'a deleted lock record after a restart fails closed: a new command is not answered' : 'control: with the lock record present, the same new command after a restart is answered', async () => {
      const llm = scriptedLlm([JSON_REPLY, JSON_REPLY]);
      const h = await harness({ llm });
      if (deleted) await h.store.delete('lock', 'state');
      h.restart();
      h.setPage(h.nbA, 0, Q('What is a synthetic scalar?'));
      const r = await h.handle(h.nbA);
      assert.equal(r.responses.length, deleted ? 0 : 1, deleted ? 'answered without a lock record' : 'control not answered');
      assert.equal(llm.calls.length, deleted ? 0 : 1);
    });
  }
});

describe('R9.3 I: owner-approved retries and stable delivery identifiers', needs(...NEEDS), () => {
  async function ambiguous(script: any[], maxAttempts = 3) {
    const port = scriptedUploadPort(script, { reconcile: 'absent-always' });
    const h = await harness({ port, maxAttempts });
    h.setPage(h.nbA, 0, Q());
    const key = (await h.handle(h.nbA)).responses[0].requestKey as string;
    return { h, port, key };
  }

  test('an "absent" listing after an ambiguous upload never authorizes a re-upload by itself', async () => {
    const { h, port } = await ambiguous(['disconnected-unknown', 'ok']);
    for (let i = 0; i < 4; i++) await h.delivery.deliverPending(live());
    assert.equal(port.attempts, 1, 'a second upload was made without an owner decision');
    assert.equal((await h.ledger(['needs-owner', 'delivery-unknown'])).length, 1);
  });

  test('the owner\'s "absent" decision releases exactly one retry, with the same key and identical bytes', async () => {
    const { h, port, key } = await ambiguous(['disconnected-unknown', 'ok']);
    const seen: any[] = [];
    const orig = port.uploadPdf.bind(port);
    port.uploadPdf = (r: any, s?: AbortSignal) => { seen.push({ key: r.requestKey, bytes: Buffer.from(r.pdf).toString('base64'), title: r.title }); return orig(r, s); };
    await h.delivery.deliverPending(live());
    await h.delivery.deliverPending(live());
    assert.equal(await h.delivery.resolveUnknown(key, 'absent'), true);
    await h.delivery.deliverPending(live());
    await h.delivery.deliverPending(live());
    assert.equal(seen.length, 2, `uploads: ${seen.length}`);
    assert.equal(seen[0].key, key); assert.equal(seen[1].key, key);
    assert.equal(seen[0].bytes, seen[1].bytes, 'the retry re-rendered or changed the document');
    assert.equal(seen[0].title, seen[1].title, 'the document title changed between attempts');
    assert.equal(port.onDevice.filter((d: any) => d.requestKey === key).length, 1);
    assert.equal(await h.delivery.resolveUnknown(key, 'absent'), false, 'a delivered request cannot be re-opened');
  });

  test('the owner\'s "abandon" decision is final: nothing is uploaded afterwards', async () => {
    const { h, port, key } = await ambiguous(['disconnected-unknown', 'ok']);
    await h.delivery.deliverPending(live());
    await h.delivery.deliverPending(live());
    assert.equal(await h.delivery.resolveUnknown(key, 'abandon'), true);
    for (let i = 0; i < 3; i++) await h.delivery.deliverPending(live());
    assert.equal(port.attempts, 1);
    assert.equal(await h.delivery.resolveUnknown(key, 'absent'), false, 'an abandoned request was re-opened');
  });

  test('repeated owner "absent" decisions never exceed maxAttempts uploads', async () => {
    const { h, port, key } = await ambiguous(['disconnected-unknown'], 2);
    for (let i = 0; i < 5; i++) { await h.delivery.deliverPending(live()); await h.delivery.resolveUnknown(key, 'absent'); }
    await h.delivery.deliverPending(live());
    assert.ok(port.attempts <= 2, `attempts ${port.attempts}`);
  });

  test('a lock between an ambiguous outcome and the owner\'s decision: the released retry is not uploaded', async () => {
    const { h, port, key } = await ambiguous(['disconnected-unknown', 'ok']);
    await h.delivery.deliverPending(live());
    await h.delivery.deliverPending(live());
    await h.lock.pcLock();
    await h.delivery.resolveUnknown(key, 'absent');
    await h.delivery.deliverPending(live());
    assert.equal(port.attempts, 1, 'uploaded while locked');
  });
});
