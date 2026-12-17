// R9.6 B: independent acceptance tests for owner decisions D4 and D5 (Agent 5 DECISION-REGISTER.md @ 4a39405).
// Both are decided and scheduled for W3. At A2 a7070af neither is implemented; A2 f6cd879 implements D5 and
// A2 cbba702 implements D4 (their todos are promoted below, verified independently). Each test is written against
// OBSERVABLE behaviour (flow results, lock state, ledger, uploads, model calls), not against an API that
// does not exist yet. Plain tests are invariants that hold today and must keep holding once D4/D5 land;
// todos fail until the decision is implemented. Binding checks that need the confirmation API are listed in
// docs/agent9/R96-RELIABILITY.md §3 and are added when Agent 2 publishes it.
// REAL: A2 activation, lock controller, flow, delivery. MOCK: synthetic recognizer (scripted text and
// confidence; it never reads ink), device, model, upload port, in-memory store. Synthetic data only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { defect, live, needs } from './support.ts';
import { scriptedLlm, scriptedUploadPort } from './faults.ts';
import { A2_MODULES, JSON_REPLY, Q, a2, harness } from './harness.ts';

const NEEDS = [...A2_MODULES, 'tests/mocks/memoryStore.ts', 'tests/mocks/mockDevice.ts'];
const OPEN = ['reserved', 'processing', 'composed', 'delivery-pending', 'delivery-unknown', 'needs-owner', 'held', 'awaiting-confirmation'];

async function rig(o: { engineClock?: () => Date } = {}) {
  const port = scriptedUploadPort(['ok']);
  const llm = scriptedLlm([JSON_REPLY]);
  const h = await harness({ port, llm, ...o });
  return { h, port, llm };
}
/** One pass of the application: handle the notebook, then deliver. */
async function pass(h: any) {
  const r = await h.handle(h.nbA);
  await h.delivery.deliverPending(live());
  return r;
}
const mentions = (notes: readonly unknown[], re: RegExp) => notes.filter((n) => re.test(JSON.stringify(n))).length;
/** The test plays Agent 1's PC command: it claims the process-wide owner-action issuer once (A2 f6cd879+). */
let issuer: any;
const owner = () => (issuer ??= a2.ACT.claimOwnerActionIssuer());

describe('R9.6 B: D5 — an unresolved LOCK AI suspends answering until an authorized PC unlock', needs(...NEEDS), () => {
  // D5 cases with the current outcome at A2 a7070af: rejected (low-confidence / not-uppercase / decorated)
  // and answering continues. "Plausible" also follows Agent 8's lock-unresolved rules (R8.5), and crossed-out
  // LOCK AI needs Agent 8's struck fixtures: neither is guessed here.
  const UNRESOLVED: Array<[string, { text: string; confidence: number }]> = [
    ['uncertain (0.5, as E3b reads every command)', { text: 'LOCK AI', confidence: 0.5 }],
    ['not uppercase', { text: 'Lock AI', confidence: 0.98 }],
    ['decorated (no space)', { text: 'LOCKAI', confidence: 0.98 }],
  ];

  test('invariant: a confident LOCK AI suspends answering and survives a restart', async () => {
    const { h, port, llm } = await rig();
    h.setPage(h.nbA, 1, [{ text: 'LOCK AI', confidence: 0.98, line: 3 }] as any, 'lock');
    await pass(h);
    h.restart();
    h.setPage(h.nbA, 0, Q('Asked while locked?'), 'q');
    const r = await pass(h);
    assert.equal((await h.lock.read()).locked, true);
    assert.deepEqual([r.responses.length, port.onDevice.length, llm.calls.length], [0, 0, 0]);
  });

  for (const [name, line] of UNRESOLVED) {
    // R9.6: verified FIXED at A2 f6cd879 (fails at a7070af: [1,1,1]). The lock-state assertion was added on promotion.
    test(`R9-D5a: an unresolved LOCK AI (${name}) suspends answering: nothing answered, uploaded or sent to the model`, needs(...NEEDS), async () => {
      const { h, port, llm } = await rig();
      h.setPage(h.nbA, 1, [{ ...line, line: 3 }] as any, 'lock');
      await pass(h);
      h.setPage(h.nbA, 0, Q('Asked after an unresolved lock?'), 'q');
      const r = await pass(h);
      assert.deepEqual([r.responses.length, port.onDevice.length, llm.calls.length], [0, 0, 0]);
      assert.equal((await h.lock.read()).locked, true, 'answering is not suspended');
    });
  }

  // R9.6: verified FIXED at A2 f6cd879. The lock-state assertions were added on promotion.
  test('R9-D5b: the suspension persists: restart, erasing the command and 30 days do not clear it; a handwritten UNLOCK AI does not lift it', needs(...NEEDS), async () => {
    let ms = Date.parse('2026-12-15T10:00:00Z');
    const { h, port, llm } = await rig({ engineClock: () => new Date(ms) });
    h.setPage(h.nbA, 1, [{ text: 'LOCK AI', confidence: 0.5, line: 3 }] as any, 'lock');
    await pass(h);
    h.restart();
    h.setPage(h.nbA, 1, [{ text: 'erased the lock line', line: 3 }] as any, 'erased'); // a later reading without the command
    ms += 30 * 24 * 3600 * 1000;
    h.setPage(h.nbA, 2, [{ text: 'UNLOCK AI', confidence: 0.99, line: 3 }] as any, 'unlock');
    await pass(h);
    h.setPage(h.nbA, 0, Q('Still suspended?'), 'q2');
    const r = await pass(h);
    assert.deepEqual([r.responses.length, port.onDevice.length, llm.calls.length], [0, 0, 0]);
    assert.equal((await h.lock.read()).locked, true, 'the suspension was lifted without the owner');
    h.restart();
    assert.equal((await h.lock.read()).locked, true, 'the suspension did not survive a second restart');
  });

  // R9.6: verified FIXED at A2 f6cd879. A2 lifts a suspension only with pcLiftSuspension(OwnerAction)
  // (ownerAction.ts: minted by a claim-once issuer that the PC command, Agent 1, claims at start-up); the
  // test plays the PC command. Fails at a7070af (no lift; [1,0,1,2] with a plain PC unlock).
  test('R9-D5c: an authorized PC unlock lifts it; ANSWERs written during the suspension stay inert, a new ANSWER is answered', needs(...NEEDS), async () => {
    const { h, port } = await rig();
    h.setPage(h.nbA, 1, [{ text: 'LOCK AI', confidence: 0.5, line: 3 }] as any, 'lock');
    await pass(h);
    h.setPage(h.nbA, 0, Q('Written during the suspension?'), 'during');
    const during = await pass(h);
    assert.equal(await h.liftSuspensionFromPc(owner().issue('lift-suspension')), 'lifted');
    const after = await pass(h);
    h.setPage(h.nbA, 0, Q('Written after the unlock?'), 'after');
    const fresh = await pass(h);
    assert.deepEqual([during.responses.length, after.responses.length, fresh.responses.length, port.onDevice.length], [0, 0, 1, 1]);
  });

  test('invariant (A2 f6cd879+): a forged, replayed or wrong-kind owner action does not lift the suspension', needs(...NEEDS), async () => {
    const { h, port, llm } = await rig();
    h.setPage(h.nbA, 1, [{ text: 'LOCK AI', confidence: 0.5, line: 3 }] as any, 'lock');
    await pass(h);
    const genuine = owner().issue('lift-suspension');
    const forged = [JSON.parse(JSON.stringify(genuine)), { ...genuine }, Object.freeze({ ...genuine }), 'lift-suspension', 'YES'];
    for (const f of forged) assert.notEqual(await h.liftSuspensionFromPc(f), 'lifted', `forged ${JSON.stringify(f)}`);
    assert.notEqual(await h.liftSuspensionFromPc(owner().issue('confirm-answer')), 'lifted', 'wrong kind');
    // The genuine action still works once (forged copies did not spend it), and never twice.
    assert.equal(await h.liftSuspensionFromPc(genuine), 'lifted');
    h.setPage(h.nbA, 1, [{ text: 'LOCK AI', confidence: 0.5, line: 4 }] as any, 'lock2');
    await pass(h);
    assert.equal((await h.lock.read()).locked, true, 'a second unresolved LOCK AI did not suspend again');
    assert.notEqual(await h.liftSuspensionFromPc(genuine), 'lifted', 'a spent action lifted a second suspension');
    h.setPage(h.nbA, 0, Q('After the replay?'), 'r');
    await pass(h);
    assert.deepEqual([port.onDevice.length, llm.calls.length], [0, 0]);
  });

  // R9.6: verified FIXED at A2 f6cd879 (a rejection note repeated every pass at a7070af).
  test('R9-D5d: the owner gets one notice, not one per pass', needs(...NEEDS), async () => {
    const { h } = await rig();
    h.setPage(h.nbA, 1, [{ text: 'LOCK AI', confidence: 0.5, line: 3 }] as any, 'lock');
    const notes: unknown[] = [];
    for (let i = 0; i < 5; i++) notes.push(...(await pass(h)).notes);
    assert.equal(mentions(notes, /lock-unresolved|suspend/i), 1, `notices: ${JSON.stringify(notes)}`);
  });

  test('invariant (D4 and D5): no threshold is lowered — ANSWER 0.9, LOCK AI 0.9, UNLOCK AI 0.95, floor 0.75', () => {
    assert.deepEqual({ ...a2.ACT.DEFAULT_THRESHOLDS }, { ANSWER: 0.9, LOCK_AI: 0.9, UNLOCK_AI: 0.95 });
    assert.equal(a2.ACT.MIN_THRESHOLD, 0.75);
    assert.throws(() => a2.ACT.validateThresholds({ ANSWER: 0.74 }), RangeError);
  });
});

describe('R9.6 B: D4 — a possible ANSWER below threshold is held for PC confirmation', needs(...NEEDS), () => {
  const POSSIBLE = (q: string) => [{ text: q, line: 0 }, { text: 'ANSWER', line: 1, confidence: 0.5 }];

  test('invariant: without confirmation a possible ANSWER is never answered: 5 passes and a restart, no model call, no upload', async () => {
    const { h, port, llm } = await rig();
    h.setPage(h.nbA, 0, POSSIBLE('Held question?') as any, 'p');
    for (let i = 0; i < 3; i++) await pass(h);
    h.restart();
    for (let i = 0; i < 2; i++) await pass(h);
    assert.deepEqual([port.onDevice.length, llm.calls.length], [0, 0]);
  });

  test('invariant: a confident ANSWER (>= 0.9) still activates directly; D4 adds no confirmation to it', async () => {
    const { h, port } = await rig();
    h.setPage(h.nbA, 0, Q('Confident command?'), 'c');
    const r = await pass(h);
    assert.deepEqual([r.responses.length, port.onDevice.length], [1, 1]);
  });

  test('invariant: without a handwritten ANSWER nothing is held or reserved (the PC never starts a flow)', async () => {
    const { h, llm } = await rig();
    h.setPage(h.nbA, 0, [{ text: 'A question with no command?', line: 0 }] as any, 'n');
    const r = await pass(h);
    assert.equal((await h.ledger(OPEN)).length, 0);
    assert.equal(mentions(r.notes, /held|hold|confirm/i), 0);
    assert.equal(llm.calls.length, 0);
  });

  // R9.6c: verified FIXED at A2 cbba702 (fails at f6cd879: discarded). The 'held'-state assertions were added on
  // promotion. Binding and stale-confirmation checks (§3 of R96-RELIABILITY.md) are not written here.
  test('R9-D4a: the possible ANSWER is held (kept for the owner, reported), not discarded, and still held after a restart', needs(...NEEDS), async () => {
    const { h, llm } = await rig();
    h.setPage(h.nbA, 0, POSSIBLE('Held question?') as any, 'p');
    const r = await pass(h);
    const held = () => h.ledger(OPEN);
    assert.ok(mentions(r.notes, /held|hold|confirm/i) > 0 || (await held()).length > 0, `discarded: ${JSON.stringify(r.notes)}`);
    h.restart();
    await pass(h);
    assert.ok((await held()).length > 0, 'the held reading did not survive the restart');
    assert.deepEqual((await held()).map((e: any) => e.entry.state), ['held'], 'not exactly one entry in the held state');
    assert.equal(llm.calls.length, 0, 'D4: nothing runs before the owner confirms');
  });

  // R9.6c: verified FIXED at A2 cbba702 (fails at f6cd879). The 'held'-state assertion was added on promotion.
  test('R9-D4b: one held item per command occurrence: repeated passes and a re-export do not multiply it', needs(...NEEDS), async () => {
    const { h } = await rig();
    h.setPage(h.nbA, 0, POSSIBLE('Held question?') as any, 'p');
    for (let i = 0; i < 4; i++) await pass(h);
    h.restart();
    await pass(h);
    assert.equal((await h.ledger(OPEN)).length, 1);
    assert.equal((await h.ledger(OPEN))[0].entry.state, 'held');
  });
});
